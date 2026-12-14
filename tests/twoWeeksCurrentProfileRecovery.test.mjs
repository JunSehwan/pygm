import test from "node:test";
import assert from "node:assert/strict";
import { recoverCurrentProfile } from "../components/TwoWeeksProposal/currentProfileRecovery.mjs";
const viewer = {id:"viewer", currentProposal:{matchId:"current"}};
const candidate = {id:"partner", basic:{nickname:"봄"}, disclosure:{profilePrivacyVersion:"private_org_v1"}};
const context = {id:"current", maleApplicationId:"viewer", femaleApplicationId:"partner", status:"proposed"};
const run = (result, overrides={}) => recoverCurrentProfile(viewer, "current", "partner", {
  loadProfile:async () => result, loadMatch:async (_,match,data) => ({match, candidate:data.candidate}), ...overrides,
});
test("unreadable current document recovers only the verified current pair and active proposal", async () => {
  const result = await run({candidate, proposalView:context});
  assert.equal(result.candidate, candidate); assert.equal(result.match, context);
});
test("absent profile, mismatched ID, old privacy version, and ID-only preview cannot render an introduction", async () => {
  for (const bad of [null, {...candidate,id:"other"}, {...candidate,disclosure:{}}, {...candidate,basic:{}}]) {
    const result = await run({candidate:bad,proposalView:context});
    assert.equal(result.candidate,null); assert.equal(result.match,null);
  }
});
test("profile-only recovery does not open response actions on stale, missing or non-proposal context", async () => {
  for (const bad of [null,{...context,id:"prior"},{...context,status:"confirmed"},{...context,femaleApplicationId:"other"}]) {
    const result = await run({candidate,proposalView:bad});
    assert.equal(result.source,"current_profile_unavailable"); assert.equal(result.match,null);
  }
});
test("empty or stale match links never call the server", async () => {
  for(const id of ["","old"]) {
    const result = await recoverCurrentProfile(viewer,id,"partner",{loadProfile:assert.fail,loadMatch:assert.fail});
    assert.equal(result.candidate,null);
  }
});

test("only a server-bound match can fill an absent partner ID", async () => {
  const recover = result => recoverCurrentProfile(viewer,"current","",{
    loadProfile:async () => result, loadMatch:async (_,match,data) => ({match,candidate:data.candidate}),
  });
  assert.equal((await recover({candidate, proposalView:context,profileMatchId:"current"})).candidate.id,"partner");
  assert.equal((await recover({candidate, proposalView:context,profileMatchId:"wrong"})).candidate,null);
  assert.equal((await recover({candidate, proposalView:{...context,id:"old"},profileMatchId:"current"})).candidate,null);
});
