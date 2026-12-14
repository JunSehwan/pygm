const admin = require("firebase-admin");
const crypto = require("node:crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { isAdminUid } = require("./twoWeeksCallerAuth");
const {
  normalizeExitReason,
  validDate,
} = require("./shared/twoWeeksExperience");
const region = "asia-northeast3";
const digest = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");
const month = 30 * 86400000;
async function record(request, db = admin.firestore()) {
  const {
    surface,
    reason,
    visitor,
    eventId,
    stage,
    device,
    comment = "",
    test = false,
  } = request.data || {};
  if (
    !normalizeExitReason(surface, reason) ||
    ![visitor, eventId].every(
      (x) => typeof x === "string" && /^[\w-]{16,80}$/.test(x),
    ) ||
    !["mobile", "desktop"].includes(device) ||
    typeof comment !== "string" ||
    comment.length > 300
  )
    throw new HttpsError("invalid-argument", "선택한 사유를 확인해주세요.");
  const now = Date.now(),
    visitorKey = digest(visitor),
    ref = db
      .collection("twoweeksExitResponses")
      .doc(digest(visitor + ":" + eventId));
  const limit = db
    .collection("twoweeksSecurityRateLimits")
    .doc("exit_" + visitorKey);
  return db.runTransaction(async (tx) => {
    const [event, previous] = await Promise.all([tx.get(ref), tx.get(limit)]);
    if (event.exists) return { saved: true, duplicate: true };
    const dates = (previous.data()?.dates || []).filter((t) => t > now - month);
    if (dates.length >= 2) return { saved: false, limited: true };
    const safeStage =
      surface === "landing"
        ? "landing"
        : /^[a-z_]{1,32}$/.test(stage)
          ? stage
          : "register";
    tx.create(ref, {
      surface,
      reason,
      stage: safeStage,
      device,
      comment: comment
        .trim()
        .replace(
          /01[016789][ -]?\d{3,4}[ -]?\d{4}|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,
          "[비공개]",
        ),
      test: test === true || request.auth?.token?.twoweeksQa === true,
      repeat: dates.length > 0,
      createdAtMs: now,
    });
    tx.set(limit, { dates: [...dates, now] });
    return { saved: true };
  });
}
async function manage(request, db = admin.firestore()) {
  if (!request.auth?.uid || !(await isAdminUid(request.auth.uid)))
    throw new HttpsError("permission-denied", "관리자 로그인이 필요합니다.");
  const data = request.data || {};
  if (data.action === "deadline") {
    if (!validDate(data.endDate))
      throw new HttpsError("invalid-argument", "종료 날짜를 확인해주세요.");
    await db
      .doc("twoweeksPublicConfig/recruitment")
      .set({ endDate: data.endDate });
    return { ok: true };
  }
  if (!validDate(data.from) || !validDate(data.to))
    throw new HttpsError("invalid-argument", "조회 기간을 확인해주세요.");
  const from = Date.parse(data.from + "T00:00:00+09:00"),
    end = Date.parse(data.to + "T00:00:00+09:00") + 86400000;
  if (end <= from || end - from > 93 * 86400000)
    throw new HttpsError("invalid-argument", "최대 93일씩 조회해주세요.");
  const query = db
    .collection("twoweeksExitResponses")
    .where("createdAtMs", ">=", from)
    .where("createdAtMs", "<", end)
    .orderBy("createdAtMs", "desc");
  const groups = {},
    comments = [],
    totals = { landing: 0, register: 0 };
  let repeats = 0,
    tests = 0,
    cursor;
  do {
    const page = await (cursor ? query.startAfter(cursor) : query)
      .limit(250)
      .get();
    for (const doc of page.docs) {
      const row = doc.data();
      if (row.test) tests++;
      if (row.test && !data.includeTest) continue;
      totals[row.surface]++;
      if (row.repeat) repeats++;
      const key = JSON.stringify([
        row.surface,
        normalizeExitReason(row.surface, row.reason) || row.reason,
        row.stage,
        row.device,
      ]);
      groups[key] = (groups[key] || 0) + 1;
      if (row.comment && comments.length < 100)
        comments.push({
          surface: row.surface,
          comment: row.comment,
          at: row.createdAtMs,
        });
    }
    cursor = page.size === 250 ? page.docs[249] : null;
  } while (cursor);
  return { totals, groups, comments, repeats, tests };
}
module.exports = {
  record,
  manage,
  recordTwoWeeksExitSurvey: onCall({ region, maxInstances: 8 }, (r) =>
    record(r),
  ),
  manageTwoWeeksExitSurvey: onCall({ region }, (r) => manage(r)),
};
