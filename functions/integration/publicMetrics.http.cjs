const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const express = require('express');

if (!process.env.GCLOUD_PROJECT?.startsWith('demo-') ||
    !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
  throw new Error('Use local demo Firestore only.');
}
// A separate demo namespace keeps this cumulative-metric fixture isolated.
admin.initializeApp({projectId:process.env.GCLOUD_PROJECT+'-metric'});
const db=admin.firestore();
const {getTwoWeeksMatchingMetrics,countTwoWeeksMatchingProposal,__testables}=require('../twoWeeksPublicMatchingMetrics');
let server, url;
test.before(async () => {
  await Promise.all([
    db.doc('twoweeksApplications/real_m').set({uid:'real_m'}),
    db.doc('twoweeksApplications/real_f').set({uid:'real_f'}),
    db.doc('twoweeksApplications/test_f').set({uid:'twqa_01000000001',testMode:true}),
  ]);
  for (let index=0;index<20;index++) {
    const status=['proposed','mutualAccepted','declined','completed'][index%4];
    await db.doc('twoweeksMatches/old_'+String(index).padStart(2,'0')).set({
      status,proposalStatus:status,maleApplicationId:'real_m',femaleApplicationId:'real_f',
    });
  }
  await db.doc('twoweeksMatches/draft').set({status:'draft',maleApplicationId:'real_m',femaleApplicationId:'real_f'});
  await db.doc('twoweeksMatches/test').set({status:'proposed',maleApplicationId:'real_m',femaleApplicationId:'test_f'});
  const first=await db.doc('twoweeksMatches/old_00').get();
  await __testables.recordMatchingProposal(db,first.id,first.data(),'already-counted');
  assert.equal((await db.doc('twoweeksPublicMetrics/matchingProposals').get()).data().proposalCount,1);
  const app=express();app.all('/metrics',getTwoWeeksMatchingMetrics);
  server=await new Promise(resolve=>{const socket=app.listen(0,'127.0.0.1',()=>resolve(socket));});
  url='http://127.0.0.1:'+server.address().port+'/metrics';
});
test.after(async () => {
  if(server) await new Promise(resolve=>server.close(resolve));
  await admin.app().delete();
});
test('80 baseline plus all 20 previous proposals yields 100 through the actual HTTP endpoint', async () => {
  const results=await Promise.all([fetch(url),fetch(url)]);
  for(const result of results) {
    assert.equal(result.status,200);
    assert.deepEqual(await result.json(),{proposalCount:20,baseProposalCount:80,totalProposalCount:100});
  }
  const events=await db.collection('twoweeksPublicMetricEvents').get();
  assert.equal(events.size,20);
  assert.equal((await db.doc('twoweeksPublicMetrics/matchingProposals').get()).data().historicalBackfillVersion,'all_proposals_v1');
});
test('future proposal and trigger retries count once, regardless of later decline', async () => {
  const ref=db.doc('twoweeksMatches/new_proposal');
  await ref.set({status:'proposed',maleApplicationId:'real_m',femaleApplicationId:'real_f'});
  const event={params:{matchId:ref.id},data:await ref.get(),id:'new-event'};
  await countTwoWeeksMatchingProposal.run(event);
  await countTwoWeeksMatchingProposal.run(event);
  assert.deepEqual(await (await fetch(url)).json(),{proposalCount:21,baseProposalCount:80,totalProposalCount:101});
  await ref.update({status:'declined'});
  await __testables.backfillMatchingProposals(db);
  assert.equal((await (await fetch(url)).json()).totalProposalCount,101);
  const post=await fetch(url,{method:'POST'});
  assert.equal(post.status,405);
});
test('historical reconciliation paginates past 200 documents without recounting existing events', async () => {
  const batch=db.batch();
  for(let index=0;index<201;index++) batch.set(db.doc('twoweeksMatches/page_'+String(index).padStart(3,'0')),{
    status:'completed',maleApplicationId:'real_m',femaleApplicationId:'real_f',
  });
  await batch.commit();
  await db.doc('twoweeksPublicMetrics/matchingProposals').update({
    historicalBackfillVersion:admin.firestore.FieldValue.delete(),
  });
  assert.deepEqual(await (await fetch(url)).json(),{proposalCount:222,baseProposalCount:80,totalProposalCount:302});
  assert.equal((await db.collection('twoweeksPublicMetricEvents').get()).size,222);
});
