const test = require('node:test');
const assert = require('node:assert/strict');
const {getQaReplayParticipantId,buildBlockedPairKeys} = require('../lib/twoWeeksQaReplayPolicy');

const qa = {id:'qa',testMode:true,basic:{gender:'female',phone:'010-0000-0001'},qaReplayAllowedCounterpartIds:['owner']};
const owner = {id:'owner',testMode:false,basic:{gender:'male',phone:'01012345678'}};
const past = {id:'old',maleApplicationId:'owner',femaleApplicationId:'qa',status:'cancelled'};

test('reset-authorized archived QA↔owner pair becomes selectable without deleting history',()=>{
 assert.equal(getQaReplayParticipantId(owner,qa,[past]),'qa');
 assert.equal(buildBlockedPairKeys([past],[owner,qa]).size,0);
});
test('without reset authorization, historical pair stays blocked',()=>{
 assert.equal(getQaReplayParticipantId(owner,{...qa,qaReplayAllowedCounterpartIds:[]},[past]),'');
 assert.equal(buildBlockedPairKeys([past],[owner,{...qa,qaReplayAllowedCounterpartIds:[]}]).size,1);
});
test('a still-active match is never replayable even if QA reset authorization remains',()=>{
 const active={...past,status:'proposed'};
 assert.equal(getQaReplayParticipantId(owner,qa,[active]),'');
 assert.equal(buildBlockedPairKeys([active],[owner,qa]).size,1);
});
test('if any historical match remains active, pair stays blocked',()=>{
 const active={...past,id:'second',status:'mutualAccepted'};
 assert.equal(getQaReplayParticipantId(owner,qa,[past,active]),'');
 assert.equal(buildBlockedPairKeys([past,active],[owner,qa]).size,1);
});
test('normal-vs-normal pairing is never replay authorized by the QA flag',()=>{
 const realFemale={...qa,testMode:false,basic:{gender:'female',phone:'01099999999'}};
 assert.equal(getQaReplayParticipantId(owner,realFemale,[past]),'');
 assert.equal(buildBlockedPairKeys([past],[owner,realFemale]).size,1);
});
test('fake QA testMode on an ordinary phone cannot unlock a replay',()=>{
 const forged={...qa,basic:{phone:'01055551111'}};
 assert.equal(getQaReplayParticipantId(owner,forged,[past]),'');
});
test('QA grant for another owner never unlocks this pair',()=>{
 const other={...qa,qaReplayAllowedCounterpartIds:['someone-else']};
 assert.equal(getQaReplayParticipantId(owner,other,[past]),'');
});
test('matches with missing participating applications remain excluded',()=>{
 assert.equal(buildBlockedPairKeys([past],[]).size,1);
});
