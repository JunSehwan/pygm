const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {getBalance,getRequiredBalance,isDepositWaived,isParticipationEligible,DEFAULT_DEPOSIT_AMOUNT} = require('../twoWeeksDepositPolicy');

const toPlain = (v) => structuredClone(v);
const DELETE = '__FIRESTORE_DELETE_FOR_TEST__';
function deepMerge(target, patch) {
  for (const [key, val] of Object.entries(patch)) {
    if (val === DELETE) delete target[key];
    else if (val && typeof val === 'object' && !Array.isArray(val) && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      deepMerge(target[key], val);
    } else target[key] = toPlain(val);
  }
}
function createHarness({stale = false, adminSmsFails = false, sameDay = false,
  paidPolicy = false, pausedCounterpart = false, failReadsAfterCommit = false} = {}) {
  const nowMs = Date.now();
  const ids = {male:'test-male', female:'test-female', match:'match-1'};
  const data = {
    'twoweeksApplications/test-male': {
      status:'approved', reviewStatus:'approved', basic:{phone:'01000000001',name:'QA남',gender:'male'},
      currentProposal:{matchId: stale ? 'newer-match' : ids.match},
      matchingStatus:'accepted', matchingAvailability:'active',
      deposit:{status:'confirmed',requiredBalance:20000,balance:20000,totalDeposited:20000,totalDeducted:0,history:[]},
    },
    'twoweeksApplications/test-female': {
      status:'approved',reviewStatus:'approved', basic:{phone:'01000000002',name:'QA여',gender:'female'},
      currentProposal:{matchId:ids.match}, matchingStatus:'accepted',
      matchingAvailability:pausedCounterpart ? 'paused' : 'active',
      ...(pausedCounterpart ? {nextRoundStatus:'ready',matchingPauseReason:'admin_override'} : {}),
      deposit:{status:'waived',policy:'waived',requiredBalance:0,balance:0,history:[]},
    },
    'twoweeksMatches/match-1': {
      status:sameDay ? 'confirmed' : 'mutualAccepted', scheduleStatus:sameDay ? 'confirmed' : 'ready',
      maleApplicationId: ids.male, femaleApplicationId: ids.female,
      ...(paidPolicy ? {pricingPolicySnapshot:{version:require('../twoWeeksBillingPolicy').POLICY_VERSION,
        members:{'test-male':{gender:'male',depositRequired:20000,depositWaived:false},
          'test-female':{gender:'female',depositRequired:0,depositWaived:true}}}} : {}),
      ...(sameDay ? { finalMeeting:{startAtClient:new Date(nowMs+3*3600_000).toISOString()} } : {}),
    },
  };
  let committedWrites=0; let noticesSent=0;
  const snapshots=(key)=>({exists:Object.hasOwn(data,key),id:key.split('/')[1],data:()=>toPlain(data[key])});
  const makeRef=(key)=>({
    key,
    get:async()=>{
      if (failReadsAfterCommit && committedWrites > 0) throw new Error('transient Firestore reload outage');
      return snapshots(key);
    },
    set:async(patch,{merge}={})=>{
      if (merge) deepMerge(data[key] ||= {},patch);
      else data[key]=toPlain(patch);
      committedWrites++;
    },
  });
  const db={
    collection:(name)=>({doc:(id)=>makeRef(`${name}/${id}`)}),
    runTransaction:async(fn)=>{
      const pending=[];
      const tx={
        get:async(ref)=>snapshots(ref.key),
        set:(ref,patch,opts)=>pending.push({ref,patch,opts}),
      };
      const result=await fn(tx);
      for(const op of pending) await op.ref.set(op.patch,op.opts);
      return result;
    },
  };
  function firestore(){return db;}
  firestore.FieldValue={delete:()=>DELETE,serverTimestamp:()=>new Date().toISOString()};
  firestore.Timestamp={fromMillis:(ms)=>({seconds:ms/1000})};
  const admin={apps:[{}],firestore};
  class HttpsError extends Error { constructor(code,message) {super(message);this.code=code;} }
  const deps={
    'firebase-functions/v2/https':{onCall:(_,callback)=>callback,HttpsError},
    'firebase-admin':admin,
    'axios':{post:async()=>({data:{requestId:'stub'}})},
    'crypto-js':{algo:{HMAC:{create:()=>({update:()=>{},finalize:()=>({toString:()=> 'stub'})})},SHA256:{},},enc:{Base64:{}}},
    './twoWeeksAdminSms':{sendTwoWeeksAdminSms:async()=>{
      noticesSent++;
      if (adminSmsFails) throw new Error('SMS provider unavailable');
      return {status:'sent'};
    }},
    './twoWeeksCallerAuth':{assertApplicationOwner:async()=>{}},
    './twoWeeksTestAuth':{isReservedTwoWeeksTestPhone:(phone)=>/^0100000000[1-9]$/.test(String(phone))},
    './twoWeeksDepositPolicy':{getBalance,getRequiredBalance,isDepositWaived,isParticipationEligible,DEFAULT_DEPOSIT_AMOUNT},
    './twoWeeksSanctionPolicy':{recommendSanction:()=>null},
    './twoWeeksBillingPolicy':require('../twoWeeksBillingPolicy'),
    './twoWeeksBillingLifecycle':require('../twoWeeksBillingLifecycle'),
  };
  const source=fs.readFileSync(path.join(__dirname,'..','twoWeeksMatchCancellation.js'),'utf8');
  const testModule={exports:{}};
  vm.runInNewContext(source,{module:testModule,exports:testModule.exports,require(id){if(!(id in deps))throw Error(id);return deps[id];},
    Date,console,process:{env:{}},Promise},{filename:'twoWeeksMatchCancellation.js'});
  const call=()=>testModule.exports.cancelTwoWeeksMatch({auth:{uid:'qa-owner'},data:{viewerApplicationId:ids.male,matchId:ids.match}});
  return {call,data,ids,stats:()=>({committedWrites,noticesSent})};
}

test('pre-schedule cancellation atomically ends matching, keeps record, and prevents repeated sends',async()=>{
  const ctx=createHarness();
  const one=await ctx.call();
  assert.equal(one.ok,true);
  assert.equal(one.deductionAmount,0);
  assert.equal(one.notificationWarning,false);
  const man=ctx.data['twoweeksApplications/test-male'];
  const woman=ctx.data['twoweeksApplications/test-female'];
  const match=ctx.data['twoweeksMatches/match-1'];
  assert.equal(match.status,'cancelled');
  assert.equal(match.cancellation.status,'completed');
  assert.equal(man.matchingStatus,'not_started');
  assert.equal(woman.matchingStatus,'not_started');
  assert.equal(man.currentProposal,undefined);
  assert.equal(woman.currentProposal,undefined);
  assert.equal(man.deposit.balance,20000);
  assert.equal(match.cancellationSms.viewer.status,'test_skipped');
  assert.equal(match.cancellationSms.counterpart.status,'test_skipped');
  const writes=ctx.stats().committedWrites;
  const twice=await ctx.call();
  assert.equal(twice.alreadyCancelled,true);
  assert.equal(ctx.stats().committedWrites,writes);
  assert.equal(ctx.stats().noticesSent,1);
});

test('a stale cancellation cannot overwrite a more recent match on a member',async()=>{
  const ctx=createHarness({stale:true});
  await assert.rejects(ctx.call(), /현재 진행 중인 만남이 변경/);
  assert.equal(ctx.data['twoweeksMatches/match-1'].status,'mutualAccepted');
  assert.equal(ctx.data['twoweeksApplications/test-female'].currentProposal.matchId,'match-1');
  assert.equal(ctx.stats().committedWrites,0);
});

test('notification failure after commit reports warning, not a false cancellation failure',async()=>{
  const ctx=createHarness({adminSmsFails:true});
  const result=await ctx.call();
  assert.equal(result.ok,true);
  assert.equal(result.notificationWarning,true);
  assert.equal(ctx.data['twoweeksMatches/match-1'].status,'cancelled');
  assert.equal(ctx.data['twoweeksMatches/match-1'].cancellationSms.admin.status,'failed');
});

test('within 24 hours, deduction occurs once and does not exceed available balance',async()=>{
  const ctx=createHarness({sameDay:true});
  const result=await ctx.call();
  assert.equal(result.ok,true);
  assert.equal(result.deductionAmount,10000);
  const male=ctx.data['twoweeksApplications/test-male'];
  assert.equal(male.deposit.balance,10000);
  assert.equal(male.deposit.totalDeducted,10000);
  assert.equal(male.deposit.history.filter(item=>item.matchId==='match-1').length,1);
  assert.equal((await ctx.call()).alreadyCancelled,true);
  assert.equal(male.deposit.totalDeducted,10000);
});


test('a manually paused counterpart remains paused and does not inherit a false ready status',async()=>{
  const ctx=createHarness({pausedCounterpart:true});
  const result=await ctx.call();
  assert.equal(result.ok,true);
  const female=ctx.data['twoweeksApplications/test-female'];
  assert.equal(female.matchingStatus,'paused');
  assert.equal(female.matchingAvailability,'paused');
  assert.equal(female.nextRoundStatus,'user_paused');
});

test('post-commit read outage must not turn a committed cancellation into failure',async()=>{
  const ctx=createHarness({failReadsAfterCommit:true});
  const result=await ctx.call();
  assert.equal(result.ok,true);
  assert.equal(ctx.data['twoweeksMatches/match-1'].status,'cancelled');
});

test('future billed cancellation holds funds for admin review without auto-debit',async()=>{
  const ctx=createHarness({sameDay:true,paidPolicy:true});
  const result=await ctx.call();
  assert.equal(result.reviewPending,true);
  assert.equal(result.deductionAmount,0);
  assert.equal(result.policyAmount,10000);
  const male=ctx.data['twoweeksApplications/test-male'];
  const match=ctx.data['twoweeksMatches/match-1'];
  assert.equal(male.deposit.balance,20000);
  assert.equal(male.deposit.totalDeducted,0);
  assert.equal(male.deposit.reviewHoldAmount,10000);
  assert.equal(male.matchingPauseReason,'cancellation_review');
  assert.equal(match.cancellation.reviewStatus,'pending');
  assert.equal(match.cancellation.potentialDeduction,10000);
  assert.equal(ctx.data['twoweeksApplications/test-female'].nextRoundStatus,'ready');
  const times=ctx.stats().committedWrites;
  assert.equal((await ctx.call()).alreadyCancelled,true);
  assert.equal(ctx.stats().committedWrites,times);
});
test('future billed pre-schedule cancellation does not hold or deduct deposit',async()=>{
  const ctx=createHarness({paidPolicy:true});
  const result=await ctx.call();
  assert.equal(result.reviewPending,true);
  assert.equal(result.policyAmount,0);
  assert.equal(ctx.data['twoweeksApplications/test-male'].deposit.reviewHoldAmount,0);
});
