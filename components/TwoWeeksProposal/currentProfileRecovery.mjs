function hasPublicProfileDetails(candidate) {
  return Boolean(candidate?.basic?.nickname || candidate?.basic?.birthYear || candidate?.basic?.age ||
    candidate?.identity?.jobCategory || candidate?.identity?.educationLevel);
}

export function isVerifiedPreview(candidate, counterpartId) {
  return candidate?.id === counterpartId &&
    candidate?.disclosure?.profilePrivacyVersion === "private_org_v1" && hasPublicProfileDetails(candidate);
}

// A legacy match can be protected by the newer privacy rule. Recover only a
// profile the server authorizes for this viewer, current match and counterpart.
export async function recoverCurrentProfile(viewer, matchId, counterpartId, { loadProfile, loadMatch }) {
  const unavailable = {candidate:null, matchId, match:null, source:"current_profile_unavailable"};
  if (!viewer?.id || !matchId || viewer.currentProposal?.matchId !== matchId) return unavailable;
  const result = await loadProfile(viewer, matchId);
  const candidate = result?.candidate;
  const partnerId = counterpartId || (result?.profileMatchId === matchId && candidate?.id);
  if (!partnerId || partnerId === viewer.id || !isVerifiedPreview(candidate, partnerId)) return unavailable;
  const context = result.proposalView;
  const matchesPair = (context?.maleApplicationId === viewer.id && context?.femaleApplicationId === partnerId) ||
    (context?.femaleApplicationId === viewer.id && context?.maleApplicationId === partnerId);
  if (context?.id === matchId && context.status === "proposed" && matchesPair) {
    return loadMatch(viewer, context, result);
  }
  return context ? unavailable : {...unavailable, candidate};
}
