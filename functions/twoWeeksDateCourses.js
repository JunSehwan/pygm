const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { assertApplicationOwner } = require("./twoWeeksCallerAuth");
const { redactText } = require("./twoWeeksPublicProfilePolicy");
const { COURSE_TYPES, courseMapUrl } = require("./shared/twoWeeksExperience");
function makeCourseOption(app) {
  const c = app?.dateCourse;
  if (
    !c ||
    c.status !== "approved" ||
    c.ownerId !== app.id ||
    !c.revision ||
    !COURSE_TYPES.includes(c.type) ||
    app.status === "withdrawn" || app.withdrawal?.status === "completed"
  )
    return null;
  const id = "twcourse-" + c.ownerId + "-" + c.revision;
  const safe = (s) => redactText(s, [app]);
  const name = safe(c.name);
  const venue = safe(c.venue);
  const address = safe(c.address);
  if (!name || !venue || !address || venue !== c.venue || address !== c.address) return null;
  const updatedFormat = c.formatVersion === 2;
  return {
    id,
    placeId: id,
    cafeId: id,
    kind: "course",
    ownerId: c.ownerId,
    revision: c.revision,
    cafeName: updatedFormat ? name : name + " · " + venue,
    courseName: name,
    meetingPoint: venue,
    address,
    cafeReason: safe(c.description),
    ...(updatedFormat ? { formatVersion: 2 } : {
      ...(Number.isFinite(c.duration) ? { duration: c.duration } : {}),
      ...(Number.isFinite(c.cost) ? { cost: c.cost } : {}),
      ...(typeof c.reservation === "boolean" ? { reservation: c.reservation } : {}),
    }),
    type: c.type,
    cafeMapUrl: courseMapUrl(address),
  };
}
async function getOptions(request, db = admin.firestore()) {
  const { applicationId, matchId } = request.data || {};
  if (
    ![matchId, applicationId].every(
      (s) =>
        typeof s === "string" && s.length && s.length < 500 && !s.includes("/"),
    )
  )
    throw new HttpsError("invalid-argument", "매칭 정보를 확인해주세요.");
  await assertApplicationOwner(request, applicationId, { allowAdmin: false });
  return db.runTransaction(async (tx) => {
    const m = (
        await tx.get(db.collection("twoweeksMatches").doc(matchId))
      ).data(),
      ids = [m?.maleApplicationId, m?.femaleApplicationId];
    if (
      !m ||
      !ids.includes(applicationId) ||
      m.status !== "mutualAccepted" ||
      (m.paymentGate?.phase === "before_schedule" &&
        m.paymentGate?.status !== "cleared")
    )
      throw new HttpsError(
        "failed-precondition",
        "일정 선택 단계에서 확인할 수 있어요.",
      );
    const members = await Promise.all(
      ids.map((id) => tx.get(db.collection("twoweeksApplications").doc(id))),
    );
    if (members.some((s) => s.data()?.currentProposal?.matchId !== matchId))
      throw new HttpsError("permission-denied", "현재 소개가 변경됐어요.");
    return {
      options: members
        .map((s) => makeCourseOption({ ...s.data(), id: s.id }))
        .filter(Boolean),
    };
  });
}
module.exports = {
  makeCourseOption,
  getOptions,
  getTwoWeeksDateCourseOptions: onCall({ region: "asia-northeast3" }, (r) =>
    getOptions(r),
  ),
};
