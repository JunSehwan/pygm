const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

// Load UI-only business state in Node without installing the Next.js bundle.
function loadJourney() {
  const base = path.resolve(__dirname, "../../components/TwoWeeksProposal");
  const lifecycle = fs.readFileSync(path.join(base, "proposalLifecycle.js"), "utf8")
    .replace(/\bexport\s+/g, "") + "\nthis.__lifecycle = getProposalLifecycleState;";
  const context = vm.createContext({ Date, Intl, Set, Math, String, Number, Array, Object, Boolean });
  vm.runInContext(lifecycle, context, { filename: "proposalLifecycle.js" });
  context.getProposalLifecycleState = context.__lifecycle;
  const journey = fs.readFileSync(path.join(base, "introJourneyState.js"), "utf8")
    .replace('import { getProposalLifecycleState } from "./proposalLifecycle";', "")
    .replace(/\bexport\s+/g, "") + "\nthis.__journey = resolveIntroJourney;";
  vm.runInContext(journey, context, { filename: "introJourneyState.js" });
  return context.__journey;
}

test("completed feedback request stays visible even when matching is paused", () => {
  const f = loadJourney();
  const result = f({ application: { id: "a1", reviewStatus: "approved", matchingStatus: "paused", lastCompletedMatchId: "m1" }, bestMatch: { matchId: "m1", match: { id: "m1", status: "completed", feedbackStatus: "requested" } }, feedbackReady: true });
  assert.equal(result.phase, "feedback");
});

test("after both feedbacks, a mutually connected member sees the outcome rather than only pause status", () => {
  const f = loadJourney();
  const result = f({ application: { id: "a1", reviewStatus: "approved", matchingStatus: "paused", nextRoundStatus: "contact_connected", lastCompletedMatchId: "m1" }, bestMatch: { matchId: "m1", match: { id: "m1", status: "completed", feedbackStatus: "completed" } } });
  assert.equal(result.phase, "result");
});

test("new current matches are not replaced by a previous completed result", () => {
  const f = loadJourney();
  const result = f({ application: { id: "a1", reviewStatus: "approved", matchingStatus: "proposed", lastCompletedMatchId: "m1", currentProposal: { matchId: "m2", response: "pending" } }, bestMatch: { matchId: "m2", candidate: { id: "b2" }, match: { id: "m2", status: "proposed", proposalStatus: "proposed" } } });
  assert.notEqual(result.phase, "result");
});
