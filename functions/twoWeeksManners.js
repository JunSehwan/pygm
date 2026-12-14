const admin = require("firebase-admin");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { HttpsError } = require("firebase-functions/v2/https");
const { isTestMember } = require("./shared/twoWeeksExperience");
const region = "asia-northeast3";
function votesFor(match = {}, feedbacks = {}, apps = [], matchId = "") {
  if (
    !match.finalMeeting ||
    !["completed", "confirmed"].includes(match.status) ||
    (match.status !== "completed" && match.feedbackStatus !== "completed") ||
    match.testMode ||
    match.isTest ||
    (match.paidOutcomeReview?.decision &&
      match.paidOutcomeReview.decision !== "met") ||
    apps.length !== 2 ||
    apps.some((a) => !a || isTestMember(a))
  )
    return [];
  const ids = [match.maleApplicationId, match.femaleApplicationId];
  if (
    ids.some(
      (id) =>
        feedbacks[id]?.meetingResult !== "met" ||
        feedbacks[id].testMode ||
        feedbacks[id].isTest,
    )
  )
    return [];
  return ids.flatMap((r, i) => {
    const score = feedbacks[r].mannerScore;
    return Number.isInteger(score) && score >= 1 && score <= 5
      ? [
          {
            matchId,
            rater: r,
            target: ids[1 - i],
            score,
            at: feedbacks[r].submittedAtClient || "",
          },
        ]
      : [];
  });
}
function summarize(rows, blocked = false, decision = "") {
  // One most recent valid vote per distinct counterpart.
  const unique = new Map();
  for (const row of rows.sort(
    (a, b) =>
      String(a.at).localeCompare(String(b.at)) ||
      a.matchId.localeCompare(b.matchId),
  ))
    unique.set(row.rater, row.score);
  const n = unique.size,
    sum = [...unique.values()].reduce((a, b) => a + b, 0);
  return {
    count: n,
    sum,
    status:
      decision === "revoke"
        ? "revoked"
        : decision === "hold" || blocked
          ? "held"
          : n >= 5 && sum >= 4.5 * n
            ? "approved"
            : "unverified",
  };
}
async function recalculate(db, id) {
  if (!id) return;
  const ref = db.collection("twoweeksApplications").doc(id);
  await db.runTransaction(async (tx) => {
    const [a, v, r] = await Promise.all([
      tx.get(ref),
      tx.get(db.collection("twoweeksMannerVotes").where("target", "==", id)),
      tx.get(
        db
          .collection("twoweeksSafetyReports")
          .where("targetApplicationId", "==", id),
      ),
    ]);
    if (!a.exists || a.data().status === "withdrawn") return;
    const held = r.docs.some((x) => {
      const d = x.data();
      return (
        (d.urgent || d.reason === "threat") &&
        !["resolved", "closed"].includes(d.status)
      );
    });
    const next = summarize(
      v.docs.map((x) => x.data()),
      held,
      a.data().mannerDecision?.decision,
    );
    const old = a.data().trustPass?.manners;
    if (
      old?.status !== next.status ||
      old?.sum !== next.sum ||
      old?.count !== next.count
    )
      tx.update(ref, { "trustPass.manners": next });
  });
}
async function rebuild(db, matchId) {
  const ref = db.collection("twoweeksMatches").doc(matchId);
  const affected = await db.runTransaction(async (tx) => {
    const [m, p, old] = await Promise.all([
      tx.get(ref),
      tx.get(db.collection("twoweeksFeedbackPrivate").doc(matchId)),
      tx.get(
        db.collection("twoweeksMannerVotes").where("matchId", "==", matchId),
      ),
    ]);
    const match = m.data() || {},
      ids = [match.maleApplicationId, match.femaleApplicationId].filter(
        Boolean,
      );
    const apps = await Promise.all(
      ids.map((id) => tx.get(db.collection("twoweeksApplications").doc(id))),
    );
    const votes = votesFor(
      match,
      { ...(match.feedbacks || {}), ...(p.data()?.feedbacks || {}) },
      apps.map((x) => x.data()),
      matchId,
    );
    for (const d of old.docs)
      if (!votes.some((v) => v.target === d.data().target)) tx.delete(d.ref);
    for (const row of votes)
      tx.set(
        db.collection("twoweeksMannerVotes").doc(matchId + "~" + row.target),
        row,
      );
    return [...new Set([...ids, ...old.docs.map((x) => x.data().target)])];
  });
  await Promise.all(affected.map((id) => recalculate(db, id)));
}
async function correctRating(request, db) {
  const { applicationId, matchId, score, reason } = request.data;
  if (
    !/^[\w-]{1,320}$/.test(matchId) ||
    !String(reason || "").trim() ||
    !(score === null || (Number.isInteger(score) && score >= 1 && score <= 5))
  )
    throw new HttpsError(
      "invalid-argument",
      "매칭 번호와 점수·정정 사유를 확인해주세요.",
    );
  const ref = db.collection("twoweeksFeedbackPrivate").doc(matchId);
  await db.runTransaction(async (tx) => {
    const [p, m] = await Promise.all([
      tx.get(ref),
      tx.get(db.collection("twoweeksMatches").doc(matchId)),
    ]);
    const ids = [m.data()?.maleApplicationId, m.data()?.femaleApplicationId],
      rater = ids.find((id) => id !== applicationId);
    const old = p.data()?.feedbacks?.[rater];
    if (
      !ids.includes(applicationId) ||
      !rater ||
      !old ||
      !Object.hasOwn(old, "mannerScore") ||
      old.meetingResult !== "met"
    )
      throw new HttpsError(
        "failed-precondition",
        "정정할 기존 매너 평가가 없습니다.",
      );
    tx.update(ref, { ["feedbacks." + rater + ".mannerScore"]: score });
    tx.create(db.collection("twoweeksExperienceAudit").doc(), {
      applicationId,
      matchId,
      action: "correctRating",
      uid: request.auth.uid,
      before: old.mannerScore,
      after: score,
      reason: String(reason).slice(0, 240),
      at: new Date().toISOString(),
    });
  });
  await rebuild(db, matchId);
  return { ok: true };
}
const trigger = (document, handler) =>
  onDocumentWritten({ document, region, retry: true }, handler);
function relevant(m = {}) {
  return JSON.stringify([
    m.status,
    m.feedbackStatus,
    !!m.finalMeeting,
    m.paidOutcomeReview?.decision,
    m.testMode,
    m.isTest,
    m.maleApplicationId,
    m.femaleApplicationId,
    m.feedbacks,
  ]);
}
module.exports = {
  votesFor,
  summarize,
  recalculate,
  rebuild,
  correctRating,
  syncTwoWeeksMannerMatch: trigger("twoweeksMatches/{id}", (e) => {
    if (relevant(e.data?.before.data()) !== relevant(e.data?.after.data()))
      return rebuild(admin.firestore(), e.params.id);
  }),
  syncTwoWeeksMannerFeedback: trigger("twoweeksFeedbackPrivate/{id}", (e) => {
    if (
      JSON.stringify(e.data?.before.data()?.feedbacks) !==
      JSON.stringify(e.data?.after.data()?.feedbacks)
    )
      return rebuild(admin.firestore(), e.params.id);
  }),
  syncTwoWeeksMannerReport: trigger("twoweeksSafetyReports/{id}", (e) =>
    Promise.all(
      [
        ...new Set(
          [
            e.data?.before.data()?.targetApplicationId,
            e.data?.after.data()?.targetApplicationId,
          ].filter(Boolean),
        ),
      ].map((id) => recalculate(admin.firestore(), id)),
    ),
  ),
};
