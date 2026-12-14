// A decline is final only after both independent decisions are recorded.
// Older matches continue using the legacy immediate-decline behavior.
function getDeclineDecision({ independentDecision = false, response = "", otherResponse = "" } = {}) {
  const hasDecline = response === "declined" || otherResponse === "declined";
  return { finalized: Boolean(independentDecision && hasDecline && ["accepted", "declined"].includes(otherResponse)),
    waiting: Boolean(independentDecision && response === "declined" && !otherResponse) };
}
// A legacy application may store only the match ID. Callers must also verify
// the actual match participants and both current match IDs before any response.
function currentPairPointerMatches(application, matchId, partnerId) {
  const proposal = application?.currentProposal;
  return Boolean(matchId && partnerId && proposal?.matchId === matchId &&
    [proposal.candidateApplicationId, proposal.candidateId].every(id => !id || id === partnerId));
}
function hasOpenProposalPointer(proposal = {}) {
  const hasLink = proposal.matchId || proposal.candidateApplicationId || proposal.candidateId;
  return Boolean(hasLink && !["expired", "declined", "cancelled", "canceled", "completed"].includes(proposal.status || proposal.response));
}
module.exports = { getDeclineDecision, currentPairPointerMatches, hasOpenProposalPointer };
