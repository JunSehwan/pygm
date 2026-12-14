// Shared pure policy for the admin matching board and its final Firestore write.
// A repeated real-member pair is never allowed unless a reserved, positively
// identified QA application was explicitly authorized by the reset Callable.
const ARCHIVED_MATCH_STATUSES = new Set(["completed", "cancelled", "canceled", "declined", "expired"]);

function getQaPhone(application = {}) {
  const numbers = [application.basic?.phoneNormalized, application.basic?.phone, application.phoneIdentityVerification?.phone]
    .map((value) => String(value || "").replace(/\D/g, ""))
    .map((value) => value.startsWith("8210") ? `0${value.slice(2)}` : value)
    .filter(Boolean);
  return numbers.find((value) => /^0100000000[1-9]$/.test(value)) || numbers[0] || "";
}

function isMarkedQaApplication(application = {}) {
  const phone = getQaPhone(application);
  if (!/^0100000000[1-9]$/.test(phone)) return false;
  const provider = String(application.phoneIdentityVerification?.provider || "").toUpperCase();
  return application.testMode === true || provider === "TEST_OTP" ||
    String(application.uid || "") === `twqa_${phone}` ||
    String(application.applicantAuthProvider || "").toLowerCase().includes("test");
}

function getPairKey(maleId = "", femaleId = "") {
  return `${maleId}__${femaleId}`;
}

function isClosedMatch(match = {}) {
  return ARCHIVED_MATCH_STATUSES.has(String(match.status || "").toLowerCase());
}

function getQaReplayParticipantId(male = {}, female = {}, previousMatches = []) {
  if (!male?.id || !female?.id || !previousMatches.length) return "";
  if (!previousMatches.every((match) =>
    match.maleApplicationId === male.id && match.femaleApplicationId === female.id && isClosedMatch(match)
  )) return "";
  if (isMarkedQaApplication(male) && Array.isArray(male.qaReplayAllowedCounterpartIds) && male.qaReplayAllowedCounterpartIds.includes(female.id)) return male.id;
  if (isMarkedQaApplication(female) && Array.isArray(female.qaReplayAllowedCounterpartIds) && female.qaReplayAllowedCounterpartIds.includes(male.id)) return female.id;
  return "";
}

function buildBlockedPairKeys(matches = [], applications = []) {
  const applicationMap = new Map(applications.map((item) => [item.id, item]));
  const pairs = new Map();
  for (const match of matches) {
    if (match?.proposalDispatch === "recalled" && match?.status === "cancelled") continue;
    if (!match?.maleApplicationId || !match?.femaleApplicationId) continue;
    const key = getPairKey(match.maleApplicationId, match.femaleApplicationId);
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(match);
  }
  const blocked = new Set();
  for (const [key, history] of pairs) {
    const { maleApplicationId, femaleApplicationId } = history[0];
    if (!getQaReplayParticipantId(applicationMap.get(maleApplicationId), applicationMap.get(femaleApplicationId), history)) {
      blocked.add(key);
    }
  }
  return blocked;
}

module.exports = { getPairKey, isClosedMatch, isMarkedQaApplication, getQaReplayParticipantId, buildBlockedPairKeys };
