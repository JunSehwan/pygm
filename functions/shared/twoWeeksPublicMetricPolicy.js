const BASE_PROPOSAL_COUNT = 80;

function publicProposalCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function totalProposalCount(value) {
  return Math.min(Number.MAX_SAFE_INTEGER - BASE_PROPOSAL_COUNT, publicProposalCount(value)) + BASE_PROPOSAL_COUNT;
}

module.exports = {BASE_PROPOSAL_COUNT, publicProposalCount, totalProposalCount};
