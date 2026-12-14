const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { isAdminUid } = require("./twoWeeksCallerAuth");
const { isReservedTwoWeeksTestPhone, normalizeTwoWeeksPhone } = require("./twoWeeksTestAuth");
const { parseQaKstDateTime, buildQaMeetingTimePatch, hasMeetingSideEffects } = require("./twoWeeksQaMeetingTimePolicy");

if (!admin.apps.length) admin.initializeApp();

// Only this PortOne-verified admin-owned real account may join a QA meeting.
// Never add this number to global test-OTP lists or change its testMode flag.
const QA_OWNER_PHONE = "01075781252";

function assertQaParticipant(application = {}, adminUid = "") {
  const phone = normalizeTwoWeeksPhone(application.basic?.phoneNormalized || application.basic?.phone || application.phone || "");
  if (application.testMode === true && isReservedTwoWeeksTestPhone(phone)) return "qa";

  const verifiedIdentity = application.phoneIdentityVerification || {};
  const isAuthorizedOwner = Boolean(
    adminUid &&
    application.testMode === false &&
    phone === QA_OWNER_PHONE &&
    String(application.uid || "") === String(adminUid) &&
    application.applicantAuthProvider === "firebase_auth" &&
    application.basic?.phoneVerified === true &&
    verifiedIdentity.verified === true &&
    verifiedIdentity.provider === "PORTONE" &&
    normalizeTwoWeeksPhone(verifiedIdentity.phone || "") === QA_OWNER_PHONE
  );
  if (isAuthorizedOwner) return "admin_owner";
  throw new HttpsError("failed-precondition", "예약된 QA 계정 또는 본인인증된 관리자 본인 계정만 QA 일정 변경에 참여할 수 있습니다.");
}

async function setQaMeetingTime(request, db = admin.firestore(), nowMs = Date.now()) {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "관리자 로그인이 필요합니다.");
  if (!await isAdminUid(request.auth.uid)) throw new HttpsError("permission-denied", "관리자 전용 기능입니다.");
  const matchId = String(request.data?.matchId || "").trim();
  if (!matchId || matchId.includes("/") || matchId.length > 300) throw new HttpsError("invalid-argument", "매칭 ID가 올바르지 않습니다.");
  let parsed;
  try { parsed = parseQaKstDateTime(request.data?.kstDateTime, nowMs); }
  catch (error) { throw new HttpsError("invalid-argument", error.message); }

  const mRef = db.collection("twoweeksMatches").doc(matchId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(mRef);
    if (!snap.exists) throw new HttpsError("not-found", "매칭을 찾을 수 없습니다.");
    const match = snap.data() || {};
    if (match.status !== "confirmed" || match.scheduleStatus !== "confirmed" || match.schedule?.status !== "confirmed") {
      throw new HttpsError("failed-precondition", "만남이 최종 확정된 QA 매칭만 변경할 수 있습니다.");
    }
    const ids = [match.maleApplicationId, match.femaleApplicationId];
    if (ids.some((id) => !id || typeof id !== "string" || id.includes("/")) || ids[0] === ids[1]) {
      throw new HttpsError("failed-precondition", "참여자 정보가 올바르지 않습니다.");
    }
    const refs = ids.map((id) => db.collection("twoweeksApplications").doc(id));
    const participants = await Promise.all(refs.map((ref) => tx.get(ref)));
    const participantTypes = participants.map((participant) => {
      if (!participant.exists) throw new HttpsError("failed-precondition", "매칭 참여자 정보가 없습니다.");
      const data = participant.data() || {};
      const participantType = assertQaParticipant(data, request.auth.uid);
      if (data.currentProposal?.matchId !== matchId || data.status !== "approved" || data.withdrawal?.status === "completed") {
        throw new HttpsError("failed-precondition", "현재 진행 중인 테스트 매칭이 아닙니다.");
      }
      return participantType;
    });
    // Two real accounts (including two applications of the owner) are never a QA-only match.
    if (!participantTypes.includes("qa")) {
      throw new HttpsError("failed-precondition", "QA 일정 변경에는 0001~0009 테스트 계정이 최소 1명 포함되어야 합니다.");
    }
    if (hasMeetingSideEffects(match)) {
      throw new HttpsError("failed-precondition", "이미 리마인드·도착확인·피드백이 시작된 매칭입니다. 새 테스트 매칭에서 진행해주세요.");
    }
    const previousStartAtClient = String(match?.finalMeeting?.startAtClient || match?.finalMeeting?.finalTimeChoice?.startAtClient || "");
    if (previousStartAtClient === parsed.iso) return { ok: true, unchanged: true, matchId, startAtClient: parsed.iso };
    const next = buildQaMeetingTimePatch(match, parsed.iso);
    const nowIso = new Date(nowMs).toISOString();
    const history = Array.isArray(match.qaMeetingTimeHistory) ? match.qaMeetingTimeHistory.slice(-19) : [];
    tx.update(mRef, {
      finalMeeting: next.finalMeeting,
      schedule: next.schedule,
      qaMeetingTimeHistory: [...history, { previousStartAtClient, startAtClient: parsed.iso, changedAtClient: nowIso, changedByUid: request.auth.uid }],
      qaMeetingTimeOverride: { startAtClient: parsed.iso, changedAtClient: nowIso, changedByUid: request.auth.uid },
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    for (const ref of refs) {
      tx.update(ref, {
        "schedule.finalMeeting": next.finalMeeting,
        "schedule.finalTimeChoice": next.timeChoice,
        "schedule.finalChoice": next.finalChoice,
        "schedule.selectedChoice": next.schedule.selectedChoice,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    return { ok: true, unchanged: false, matchId, startAtClient: parsed.iso, dateLabel: next.dateLabel, timeLabel: next.timeLabel };
  });
}

const setTwoWeeksQaMeetingTime = onCall({ region: "asia-northeast3", timeoutSeconds: 60 }, request => setQaMeetingTime(request));
module.exports = { setTwoWeeksQaMeetingTime, setQaMeetingTime, assertQaParticipant };
