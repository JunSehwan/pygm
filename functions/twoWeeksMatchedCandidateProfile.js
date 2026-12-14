const {sanitizePublicCandidate} = require("./twoWeeksPublicProfilePolicy");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { assertApplicationOwner } = require("./twoWeeksCallerAuth");
const { getTwoWeeksFeedbacks } = require("./twoWeeksFeedbackPrivateStore");
const { currentPairPointerMatches } = require("./twoWeeksProposalDecisionPolicy");
const { canReadMatchedProfile } = require("./twoWeeksFeedbackProfileAccess");

if (!admin.apps.length) {
  admin.initializeApp();
}

function safeString(value = "") {
  return String(value || "").trim();
}

function sanitizePhoto(photo = {}) {
  const url = safeString(typeof photo === "string" ? photo : photo?.url || photo?.downloadURL || photo?.originalUrl || "");

  if (!url) {
    return {
      url: "",
      proposalVisible: true,
      originalMissing: true,
      originalRedacted: false,
    };
  }

  return {
    url,
    name: safeString(photo?.name || ""),
    type: safeString(photo?.type || "image/jpeg"),
    size: Number(photo?.size || 0),
    proposalVisible: true,
    originalRedacted: false,
  };
}

function normalizeArray(value) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function buildCandidate(candidate = {}) {
  const basic = candidate?.basic || {};
  const identity = candidate?.identity || {};
  const matchingPreferences = candidate?.matchingPreferences || basic?.matchingPreferences || {};


  return {
    id: safeString(candidate?.id || ""),
    roundId: safeString(candidate?.roundId || ""),
    roundLabel: safeString(candidate?.roundLabel || ""),
    status: safeString(candidate?.status || ""),
    reviewStatus: safeString(candidate?.reviewStatus || ""),
    matchingStatus: safeString(candidate?.matchingStatus || ""),
    photoRevealStatus: "proposal_visible",
    basic: {
      gender: safeString(basic?.gender || ""),
      nickname: safeString(basic?.nickname || ""),
      birthYear: basic?.birthYear || null,
      age: basic?.age || null,
      ageType: safeString(basic?.ageType || "full_age"),
      activityAreas: normalizeArray(basic?.activityAreas),
      preferredArea: safeString(basic?.preferredArea || ""),
      availableTimeSlots: normalizeArray(basic?.availableTimeSlots),
      height: basic?.height || null,
      introduction: safeString(basic?.introduction || ""),
      maritalStatus: safeString(basic?.maritalStatus || ""),
    },
    identity: {
      jobCategory: safeString(identity?.jobCategory || ""),
      companyScale: safeString(identity?.companyScale || ""),
      educationLevel: safeString(identity?.educationLevel || ""),
      schoolName: "",
      organizationName: "",
      representativePhoto: sanitizePhoto(identity?.representativePhoto),
      additionalPhotos: normalizeArray(identity?.additionalPhotos).map(sanitizePhoto).filter(Boolean),
      verificationDocument: null,
    },
    profileTraits: {
      mbti: safeString(candidate?.profileTraits?.mbti || ""),
      interests: normalizeArray(candidate?.profileTraits?.interests).slice(0, 10).map((value) => safeString(value)),
    },
    matchingPreferences: {
      marriagePlan: safeString(matchingPreferences?.marriagePlan || ""),
      childrenPlan: safeString(matchingPreferences?.childrenPlan || ""),
      religion: candidate?.consents?.religionSensitive === true ? safeString(matchingPreferences?.religion || "") : "",
      religionPreference: candidate?.consents?.religionSensitive === true ? safeString(matchingPreferences?.religionPreference || "") : "",
      smoking: safeString(matchingPreferences?.smoking || ""),
      smokingPreference: safeString(matchingPreferences?.smokingPreference || ""),
      drinkingFrequency: safeString(matchingPreferences?.drinkingFrequency || ""),
    },
    disclosure: {
      proposalPhotosVisible: true,
      originalPhotoRedacted: false,
      sanitizedForDashboard: true,
      source: "matched_candidate_clear_v1",
      profileDetailsVersion: "v2",
    },
  };
}

const getTwoWeeksMatchedCandidateProfile = onCall(
  { region: "asia-northeast3" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
    }

    const data = request.data || {};
    const viewerApplicationId = safeString(data?.viewerApplicationId || "");
    const matchId = safeString(data?.matchId || "");
    if (!viewerApplicationId || !matchId) {
      throw new HttpsError("invalid-argument", "신청현황 접근 정보가 필요합니다.");
    }

    await assertApplicationOwner(request, viewerApplicationId, { allowAdmin: false, allowQaAdmin: true });

    const db = admin.firestore();
    const [viewerSnap, matchSnap] = await Promise.all([
      db.collection("twoweeksApplications").doc(viewerApplicationId).get(),
      db.collection("twoweeksMatches").doc(matchId).get(),
    ]);

    if (!viewerSnap.exists || !matchSnap.exists) {
      throw new HttpsError("not-found", "매칭 또는 신청 정보를 찾을 수 없습니다.");
    }

    const match = { ...matchSnap.data(), id: matchSnap.id };
    const viewer = viewerSnap.data() || {};
    const maleApplicationId = safeString(match?.maleApplicationId || "");
    const femaleApplicationId = safeString(match?.femaleApplicationId || "");
    const participantIds = [maleApplicationId, femaleApplicationId].filter(Boolean);
    if (new Set(participantIds).size !== 2 || !participantIds.includes(viewerApplicationId)) {
      throw new HttpsError("permission-denied", "해당 매칭의 참여자가 아닙니다.");
    }

    const feedbacks = match.status === "completed" ? await getTwoWeeksFeedbacks(db, matchId, match) : {};
    if (!canReadMatchedProfile({ viewer, match, viewerFeedback: feedbacks?.[viewerApplicationId] || null })) {
      throw new HttpsError("permission-denied", "현재 소개 또는 미완료 피드백의 상대 프로필만 확인할 수 있습니다.");
    }

    const candidateApplicationId =
      viewerApplicationId === maleApplicationId ? femaleApplicationId : maleApplicationId;
    const candidateSnap = await db
      .collection("twoweeksApplications")
      .doc(candidateApplicationId)
      .get();

    if (!candidateSnap.exists) {
      throw new HttpsError("not-found", "후보 정보를 찾을 수 없습니다.");
    }

    const source = {...candidateSnap.data(), id:candidateSnap.id};
    if (source.status === "withdrawn" || source.withdrawal?.status === "completed") {
      throw new HttpsError("not-found", "현재 소개 프로필을 확인할 수 없습니다.");
    }
    if (match.status !== "completed" && !currentPairPointerMatches(viewer, matchId, candidateApplicationId)) {
      throw new HttpsError("failed-precondition", "현재 소개 정보가 바뀌었습니다. 다시 확인해주세요.");
    }
    if (match.status === "proposed" && source.currentProposal?.matchId &&
        !currentPairPointerMatches(source, matchId, viewerApplicationId)) {
      throw new HttpsError("failed-precondition", "현재 소개가 변경되었습니다. 신청현황을 다시 확인해주세요.");
    }
    const candidate = sanitizePublicCandidate(buildCandidate(source),[source]);
    candidate.publicExperience = require("./twoWeeksMemberExperience").publicExtras(source);

    // An unversioned match stays private. Only return the fields needed for an
    // initial proposal, after confirming that this is the viewer's current pair.
    const currentProposal = match.status === "proposed" &&
      (!match.proposalStatus || match.proposalStatus === "proposed") &&
      (!match.scheduleStatus || match.scheduleStatus === "not_started") &&
      !match.finalMeeting && !match.schedule?.finalMeeting &&
      currentPairPointerMatches(source, matchId, viewerApplicationId) &&
      viewer.roundId === source.roundId && (!match.roundId || match.roundId === viewer.roundId) &&
      viewer.reviewStatus === "approved" && source.reviewStatus === "approved";
    const proposalView = currentProposal ? {
      id: matchId, maleApplicationId, femaleApplicationId, status: "proposed",
      proposalStatus: "proposed", scheduleStatus: "not_started",
      proposalDecisionPolicy: match.proposalDecisionPolicy === "independent_until_both_or_deadline_v1"
        ? "independent_until_both_or_deadline_v1" : "",
      responseDueAtClient: safeString(match.responseDueAtClient),
    } : null;
    return {
      ok: true,
      candidate,
      proposalView,
      profileMatchId: matchId,
      photoPolicy: "proposal_clear_v1",
    };
  }
);

module.exports = { getTwoWeeksMatchedCandidateProfile, buildCandidate };
