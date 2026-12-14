const test = require('node:test');
const assert = require('node:assert/strict');
const { HttpsError } = require('firebase-functions/v2/https');
const { buildActionPatch, assertActionRequest, orderKey } = require('../twoWeeksBillingAdmin');
const app = (extra={}) => ({status:'approved', reviewStatus:'approved', basic:{gender:'female'}, ...extra});
const input = (action, extra={}) => ({action,applicationId:'application_0001',operationId:'twbenefit_abcd1234',count:1,reason:'event',platform:'frip',orderId:'ORDER123456',...extra});
const apply = (a,i) => buildActionPatch({app:a,input:i,adminUid:'operator_1',timestamp:'2026-11-06T09:00:00.000Z'}).patch;
const rejectCode=(fn,code)=>assert.throws(fn,e=>e instanceof HttpsError && e.code === code);

test('one to three waivers added without touching deposit, existing balance or third party payment',()=>{
 const p=apply(app({deposit:{balance:14000}, billingBenefits:{unusedFeeBalance:5000,feeWaivers:{available:2,granted:2}}}),input('grant_fee_waivers',{count:3}));
 assert.equal(p['billingBenefits.feeWaivers'].available,5);
 assert.equal(p['billingBenefits.feeWaivers'].granted,5);
 assert.equal(Object.hasOwn(p,'deposit'),false);
 assert.equal(Object.hasOwn(p,'billingBenefits.unusedFeeBalance'),false);
});
test('reject invalid waiver counts, reason and ambiguous job identifiers',()=>{
 for(const count of [0,-1,1.5,4]) rejectCode(()=>assertActionRequest(input('grant_fee_waivers',{count})),'invalid-argument');
 rejectCode(()=>assertActionRequest(input('grant_fee_waivers',{reason:'hacked'})),'invalid-argument');
 rejectCode(()=>assertActionRequest(input('approve_external',{orderId:'-'})),'invalid-argument');
});
test('waiver count is bounded and refuses tampered negative balance',()=>{
 rejectCode(()=>apply(app({billingBenefits:{feeWaivers:{available:1000000}}}),input('grant_fee_waivers',{count:2})),'failed-precondition');
 rejectCode(()=>apply(app({billingBenefits:{feeWaivers:{available:-2}}}),input('grant_fee_waivers')),'failed-precondition');
});
test('external payment approval is distinct from fee waiver and does not waive base deposit',()=>{
 const p=apply(app(),input('approve_external'));
 assert.equal(p['billingBenefits.externalFirstMeeting'].paymentVerified,true);
 assert.equal(p['billingBenefits.externalFirstMeeting'].paidAmount,5000);
 assert.equal(p['billingBenefits.externalFirstMeeting'].usedMatchId,'');
 assert.equal(p['billingBenefits.externalFirstMeeting'].depositWaived,true);
 assert.equal(Object.hasOwn(p,'deposit'),false);
 assert.equal(Object.hasOwn(p,'billingBenefits.feeWaivers'),false);
});
test('no benefit for withdrawn or unapproved accounts',()=>{
 for(const state of [{status:'withdrawn'},{reviewStatus:'pending'},{withdrawal:{status:'completed'}}])
  rejectCode(()=>apply(app(state),input('grant_fee_waivers')),'failed-precondition');
});
test('external order cannot be approved for completed first meeting or active proposal',()=>{
 rejectCode(()=>apply(app({lastCompletedMatchId:'some_match'}),input('approve_external')),'failed-precondition');
 rejectCode(()=>apply(app({currentProposal:{matchId:'live'},matchingStatus:'mutualAccepted'}),input('approve_external')),'failed-precondition');
});
test('cannot approve the already approved or already used external benefit',()=>{
 for(const externalFirstMeeting of [{status:'approved',usedMatchId:''},{status:'used',usedMatchId:'m123'}])
  rejectCode(()=>apply(app({billingBenefits:{externalFirstMeeting}}),input('approve_external')),'already-exists');
});
test('refund revoke allowed only for unused approved benefit without live match',()=>{
 const benefit={status:'approved',paymentVerified:true,orderId:'ORDER123456',usedMatchId:'',reservedMatchId:''};
 const p=apply(app({billingBenefits:{externalFirstMeeting:benefit}}),input('revoke_external'));
 assert.equal(p['billingBenefits.externalFirstMeeting'].status,'revoked');
 assert.equal(p['billingBenefits.externalFirstMeeting'].paymentVerified,false);
 assert.equal(p['billingBenefits.externalFirstMeeting'].refunded,true);
 rejectCode(()=>apply(app({billingBenefits:{externalFirstMeeting:{...benefit,reservedMatchId:'active'}}}),input('revoke_external')),'failed-precondition');
 rejectCode(()=>apply(app({billingBenefits:{externalFirstMeeting:benefit},currentProposal:{matchId:'live'},matchingStatus:'confirmed'}),input('revoke_external')),'failed-precondition');
});
test('order index is stable, platform specific and opaque',()=>{
 assert.equal(orderKey('frip','ORDER1'),orderKey('frip','ORDER1'));
 assert.notEqual(orderKey('frip','ORDER1'),orderKey('other','ORDER1'));
 assert.equal(orderKey('frip','ORDER1').length,64);
});

function createFakeDb(initial = {}) {
 const docs = new Map(Object.entries(initial));
 const collection = (name) => ({ doc: (id) => ({path:`${name}/${id}`}) });
 const snap = (ref) => ({exists:docs.has(ref.path),data:()=>docs.get(ref.path),id:ref.path.split('/').pop()});
 const db = {
   collection,
   docs,
   runTransaction: async (callback) => {
     const writes=[];
     const tx={
       get:async ref=>snap(ref),
       update:(ref,patch)=>writes.push(['update',ref,patch]),
       create:(ref,data)=>writes.push(['create',ref,data]),
     };
     const result=await callback(tx);
     for(const [kind,ref,patch] of writes) {
       if(kind==='create' && docs.has(ref.path)) throw new Error(`Duplicate: ${ref.path}`);
       const previous=kind==='create'?{}:{...(docs.get(ref.path)||{})};
       for(const [key,value] of Object.entries(patch)) {
         const segments=key.split('.');let target=previous;
         for(let i=0;i<segments.length-1;i++) {target[segments[i]]={...(target[segments[i]]||{})};target=target[segments[i]];}
         target[segments.at(-1)]=value;
       }
       docs.set(ref.path,previous);
     }
     return result;
   },
 };
 return db;
}

test('admin callable refuses unprivileged requests without writing applications',async()=>{
 const {manageBillingBenefit}=require('../twoWeeksBillingAdmin');
 const db=createFakeDb({'twoweeksApplications/application_0001':app()});
 await assert.rejects(manageBillingBenefit({auth:{uid:'any_user'},data:input('grant_fee_waivers')},db,async()=>false),e=>e.code==='permission-denied');
 assert.equal(db.docs.get('twoweeksApplications/application_0001').billingBenefits,undefined);
});
test('admin grant is transactional and a repeated identical operation returns once',async()=>{
 const {manageBillingBenefit}=require('../twoWeeksBillingAdmin');
 const db=createFakeDb({'twoweeksApplications/application_0001':app()});
 const req={auth:{uid:'admin_1'},data:input('grant_fee_waivers',{count:2})};
 const r1=await manageBillingBenefit(req,db,async()=>true);
 const r2=await manageBillingBenefit(req,db,async()=>true);
 assert.equal(r1.alreadyProcessed,false);
 assert.equal(r2.alreadyProcessed,true);
 assert.equal(db.docs.get('twoweeksApplications/application_0001').billingBenefits.feeWaivers.available,2);
 await assert.rejects(manageBillingBenefit({...req,data:{...req.data,count:3}},db,async()=>true),e=>e.code==='already-exists');
});
test('external order cannot be reused across distinct member accounts',async()=>{
 const {manageBillingBenefit}=require('../twoWeeksBillingAdmin');
 const db=createFakeDb({'twoweeksApplications/application_0001':app(), 'twoweeksApplications/application_0002':app()});
 const req={auth:{uid:'admin_1'},data:input('approve_external')};
 await manageBillingBenefit(req,db,async()=>true);
 const second={auth:{uid:'admin_1'},data:input('approve_external',{applicationId:'application_0002',operationId:'twbenefit_second_009'})};
 await assert.rejects(manageBillingBenefit(second,db,async()=>true),e=>e.code==='already-exists');
 assert.equal(db.docs.get('twoweeksApplications/application_0002').billingBenefits,undefined);
});
test('revoked external order remains blocked from reuse; no actual deposit policy touched',async()=>{
 const {manageBillingBenefit}=require('../twoWeeksBillingAdmin');
 const db=createFakeDb({'twoweeksApplications/application_0001':app()});
 await manageBillingBenefit({auth:{uid:'admin'},data:input('approve_external')},db,async()=>true);
 await manageBillingBenefit({auth:{uid:'admin'},data:input('revoke_external',{operationId:'twbenefit_revoke_001'})},db,async()=>true);
 const after=db.docs.get('twoweeksApplications/application_0001');
 assert.equal(after.billingBenefits.externalFirstMeeting.status,'revoked');
 assert.equal(after.deposit,undefined);
 const otherOrder={auth:{uid:'admin'},data:input('approve_external',{operationId:'twbenefit_new_002',applicationId:'application_0001'})};
 await assert.rejects(manageBillingBenefit(otherOrder,db,async()=>true),e=>e.code==='already-exists');
});

test('Frip checkbox records a single administrator-confirmed prepayment, without a separate fee waiver', async () => {
  const {manageBillingBenefit} = require('../twoWeeksBillingAdmin');
  const memberPath = 'twoweeksApplications/application_0001';
  const db = createFakeDb({[memberPath]: app({deposit: {balance: 14000}})});
  const request = {auth: {uid: 'admin'}, data: input('approve_frip', {orderId: '', platform: ''})};

  await manageBillingBenefit(request, db, async () => true);
  const member = db.docs.get(memberPath);
  assert.equal(member.billingBenefits.externalFirstMeeting.platform, 'frip');
  assert.equal(member.billingBenefits.externalFirstMeeting.paidAmount, 5000);
  assert.equal(member.billingBenefits.externalFirstMeeting.depositWaived, true);
  assert.equal(member.billingBenefits.feeWaivers, undefined);
  assert.equal(member.deposit.balance, 14000);
  assert.equal((await manageBillingBenefit(request, db, async () => true)).alreadyProcessed, true);
  await assert.rejects(manageBillingBenefit({
    ...request, data: {...request.data, operationId: 'twbenefit_duplicate_frip'},
  }, db, async () => true), error => error.code === 'already-exists');
});
