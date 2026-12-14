import test from 'node:test';
import assert from 'node:assert/strict';
import {getMyMatchingControl} from '../myPageModel.mjs';
const base={status:'approved',reviewStatus:'approved',nextRoundStatus:'ready',matchingAvailability:'active'};
test('completed with active toggle still needs actual reentry',()=>{
 const ui=getMyMatchingControl({...base,matchingStatus:'completed',currentProposal:{matchId:'old',candidateApplicationId:'other'}});
 assert.equal(ui.active,false);assert.equal(ui.action,'resume');assert.equal(ui.needsReentry,true);
});
test('server returned not_started shows ready and can pause',()=>{
 const ui=getMyMatchingControl({...base,matchingStatus:'not_started'});
 assert.equal(ui.active,true);assert.equal(ui.action,'pause');assert.equal(ui.needsReentry,false);
});
test('ongoing proposal cannot be resumed',()=>{
 const ui=getMyMatchingControl({...base,matchingStatus:'proposed',currentProposal:{matchId:'live'}});
 assert.equal(ui.active,true);assert.equal(ui.action,'');
});
