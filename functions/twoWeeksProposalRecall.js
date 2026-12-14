const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { isAdminUid } = require("./twoWeeksCallerAuth");
function restriction(m, apps, responses) {
  if (
    m.status !== "proposed" ||
    m.proposalStatus !== "proposed" ||
    m.scheduleStatus !== "not_started" ||
    m.finalMeeting ||
    m.mutualAcceptedAt ||
    m.pricingPolicySnapshot ||
    m.paymentGate ||
    m.schedule?.finalMeeting ||
    m.meetingFee ||
    m.meetingBilling
  )
    return "일정·수락·정산 상태를 운영자가 확인해주세요.";
  if (
    responses.some(
      (r) =>
        r?.matchId === m.id && ["accepted", "declined"].includes(r.response),
    ) ||
    Object.values(m.proposalResponseSummary || {}).some((r) =>
      ["accepted", "declined"].includes(r?.response),
    )
  )
    return "회원 응답이 있어 개별 안내가 필요합니다.";
  if (
    apps.some(
      (a) =>
        !a ||
        a.currentProposal?.matchId !== m.id ||
        a.matchingStatus !== "proposed" ||
        !["pending", ""].includes(a.currentProposal?.response || ""),
    )
  )
    return "회원 진행 상태가 달라졌습니다.";
  const sms = m.proposalSms;
  if (
    m.proposalDispatch !== "pending" &&
    !(
      m.proposalDispatch === "finished" &&
      sms?.male?.status === "skipped" &&
      sms?.female?.status === "skipped"
    )
  )
    return "문자 발송이 시작됐거나 여부가 불확실합니다. 회원 안내 후 별도로 처리해주세요.";
  return "";
}
async function control(request, db = admin.firestore()) {
  const { matchId, action } = request.data || {};
  if (!request.auth?.uid || !(await isAdminUid(request.auth.uid)))
    throw new HttpsError("permission-denied", "관리자 권한이 필요합니다.");
  if (
    !matchId ||
    typeof matchId !== "string" ||
    matchId.includes("/") ||
    !["claim", "finish", "recall", "review"].includes(action)
  )
    throw new HttpsError("invalid-argument", "제안 정보를 확인해주세요.");
  const ref = db.collection("twoweeksMatches").doc(matchId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists)
      throw new HttpsError("not-found", "소개 기록이 없습니다.");
    const m = { ...snap.data(), id: matchId };
    if (action === "claim") {
      if (m.proposalDispatch !== "pending" || m.status !== "proposed")
        return { claimed: false };
      tx.update(ref, { proposalDispatch: "sending" });
      return { claimed: true };
    }
    const ids = [m.maleApplicationId, m.femaleApplicationId];
    const refs = ids.map((id) => db.collection("twoweeksApplications").doc(id));
    if (action === "finish") {
      if (m.proposalDispatch === "finished") return { ok: true };
      if (m.proposalDispatch !== "sending")
        throw new HttpsError(
          "failed-precondition",
          "현재 제안 상태를 확인해주세요.",
        );
      const apps = await Promise.all(refs.map((r) => tx.get(r)));
      const sms = {};
      for (const [i, side] of ["male", "female"].entries()) {
        const result = request.data.results?.[side],
          app = apps[i].data() || {};
        if (!["sent", "skipped", "failed"].includes(result?.status))
          throw new HttpsError(
            "invalid-argument",
            "문자 처리 결과를 확인해주세요.",
          );
        const allowedSkip =
          require("./shared/twoWeeksExperience").isTestMember(app) ||
          ![
            app.basic?.phoneNormalized,
            app.basic?.phone,
            app.phoneIdentityVerification?.phone,
            app.phone,
          ].some(Boolean);
        sms[side] = {
          status:
            result.status === "skipped" && !allowedSkip
              ? "unknown"
              : result.status,
        };
        if (app.currentProposal?.matchId === matchId)
          tx.update(refs[i], {
            "currentProposal.notificationStatus": sms[side].status,
            "currentProposal.notificationUpdatedAt":
              admin.firestore.FieldValue.serverTimestamp(),
          });
      }
      tx.update(ref, {
        proposalDispatch: "finished",
        proposalSms: sms,
        proposalSmsUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { ok: true };
    }
    const responses = ids.map((id, i) =>
      db.collection("twoweeksProposalResponses").doc(id + "_" + ids[1 - i]),
    );
    const snapshots = await Promise.all(
      [...refs, ...responses].map((r) => tx.get(r)),
    );
    if (m.proposalDispatch === "recalled") return { ok: true, recalled: true };
    const reason = restriction(
      m,
      snapshots.slice(0, 2).map((s) => s.data()),
      snapshots.slice(2).map((s) => s.data()),
    );
    if (action === "review") return { ok: true, reason };
    if (reason) throw new HttpsError("failed-precondition", reason);
    const now = new Date().toISOString();
    tx.update(ref, {
      status: "cancelled",
      proposalStatus: "cancelled",
      proposalDispatch: "recalled",
      recalledAtClient: now,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    for (const r of refs)
      tx.update(r, {
        currentProposal: null,
        matchingStatus: "not_started",
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    tx.create(db.collection("twoweeksExperienceAudit").doc(), {
      action: "recall",
      matchId,
      applicationIds: ids,
      uid: request.auth.uid,
      at: now,
    });
    return { ok: true, recalled: true };
  });
}
module.exports = {
  restriction,
  control,
  controlTwoWeeksProposalDispatch: onCall({ region: "asia-northeast3" }, (r) =>
    control(r),
  ),
};
