const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const code = fs.readFileSync(path.join(__dirname, '../twoWeeksMeetingDepositGate.js'),'utf8');
function fakeApp(id,gender,balance=0) {return {id,basic:{gender},testMode:true,uid:`qa_${id}`,status:'approved',reviewStatus:'approved',currentProposal:{matchId:'match1'},deposit:{status:balance?'confirmed':'pending',balance,history:[],totalDeposited:balance}};}
function deepClone(obj){return JSON.parse(JSON.stringify(obj));}
function makeDb(maleBalance=0){
  const male=fakeApp('male','male',maleBalance),female=fakeApp('female','female');
  const map=new Map([['twoweeksApplications/male',male],['twoweeksApplications/female',female]]);
  const match={maleApplicationId:'male',femaleApplicationId:'female',status:'mutualAccepted',scheduleStatus:'deposit_pending',paymentGate:{phase:'before_schedule',status:'pending',members:{male:{requiredBalance:20000,balanceAtRequest:maleBalance,amountDue:20000-maleBalance,status:maleBalance>=20000?'confirmed':'pending'},female:{requiredBalance:0,balanceAtRequest:0,amountDue:0,status:'confirmed'}}}};
  map.set('twoweeksMatches/match1',match);
  const patch=(obj,payload,merge=false)=>{
    for(const [key,value] of Object.entries(payload)){
      if(key.includes('.')){const parts=key.split('.');let target=obj;for(const p of parts.slice(0,-1)) target=target[p]||(target[p]={});target[parts.at(-1)]=value;}
      else if(merge && value && typeof value==='object' && !Array.isArray(value)) obj[key]={...(obj[key]||{}),...value};
      else obj[key]=value;
    }
  };
  const db={
    collection(name){return {doc(id){const key=`${name}/${id}`;return {key,id, async get(){const value=map.get(key);return {id,exists:!!value,data:()=>deepClone(value)};},async set(payload,options={}){const value=map.get(key)||{};patch(value,payload,options.merge);map.set(key,value);}};}};},
    async runTransaction(cb){let operations=[];const tx={
      async get(ref){const value=map.get(ref.key);return {id:ref.id,exists:!!value,data:()=>deepClone(value)};},
      update(ref,payload){operations.push(()=>{const value=map.get(ref.key);assert.ok(value);patch(value,payload);});},
      set(ref,payload,options={}){operations.push(()=>{const value=map.get(ref.key)||{};patch(value,payload,options.merge);map.set(ref.key,value);});},
    };const result=await cb(tx);for(const apply of operations)apply();return result;},
  };return {db,map};
}
function load(){
  const testModule={exports:{}};
  const stubs={
    'firebase-functions/v2/https':{onCall:(_config,fn)=>fn,HttpsError:class HttpsError extends Error {}},
    'firebase-admin':{firestore:Object.assign(()=>({}),{FieldValue:{serverTimestamp:()=>({serverTimestamp:true})}})},
    './twoWeeksCallerAuth':{isAdminUid:async uid=>uid==='admin',assertApplicationOwner:async req=>{assert.equal(req.auth.uid,'member');}},
    './twoWeeksScheduleSubmission':{buildScheduleOpeningPatch:()=>({scheduleStatus:'ready',schedule:{status:'ready'}})},
    './twoWeeksDepositPolicy':{getBalance:deposit=>Number(deposit.balance||0)},
    './twoWeeksTestAuth':{isReservedTwoWeeksTestPhone:()=>true},
    './twoWeeksMutualAcceptedNotification':{sendOnce:async()=>{throw Error('QA SMS should be skipped');},sendNcpLms:async()=>{throw Error('QA SMS should be skipped');},getPhone:()=> '01000000001',getDashboardUrl:()=>'/2weeks/proposal/dashboard'},
    './twoWeeksBillingLifecycle': require('../twoWeeksBillingLifecycle'),
    './twoWeeksBillingPolicy': require('../twoWeeksBillingPolicy'),
  };
  new Function('require','module','exports',code)((name)=>{if(!(name in stubs))throw Error(name);return stubs[name];},testModule,testModule.exports);
  return testModule.exports;
}
test('고객 입금 신고는 원장을 변경하지 않고 일정도 열지 않는다',async()=>{
  const api=load(),{db,map}=makeDb();const result=await api.manageMeetingDeposit({auth:{uid:'member'},data:{action:'report_paid',matchId:'match1',applicationId:'male'}},db);
  assert.equal(result.reported,true);assert.equal(map.get('twoweeksMatches/match1').scheduleStatus,'deposit_pending');
  assert.equal(map.get('twoweeksMatches/match1').paymentGate.members.male.status,'reported');
  assert.equal(map.get('twoweeksApplications/male').deposit.balance,0);
});
test('관리자만 입금 확인하며 남성 20,000원 확인 후 양쪽 일정 조율이 열리고 원장 1회 기록',async()=>{
  const api=load(),{db,map}=makeDb();const req={auth:{uid:'admin'},data:{action:'confirm_payment',matchId:'match1',applicationId:'male'}};
  const result=await api.manageMeetingDeposit(req,db);
  assert.equal(result.scheduleOpened,true);assert.equal(map.get('twoweeksMatches/match1').scheduleStatus,'ready');
  assert.equal(map.get('twoweeksApplications/male').deposit.balance,20000);
  assert.equal(map.get('twoweeksApplications/female').deposit.balance,0);
  assert.equal(map.get('twoweeksApplications/male').deposit.history.length,1);
  assert.equal(map.get('twoweeksApplications/female').scheduleStatus,'ready');
  const second=await api.manageMeetingDeposit(req,db);
  assert.equal(second.alreadyConfirmed,true);
  assert.equal(map.get('twoweeksApplications/male').deposit.balance,20000);
  assert.equal(map.get('twoweeksApplications/male').deposit.history.length,1);
});
test('비관리자 입금 승인·여성 임의 승인 차단',async()=>{
  const api=load(),{db}=makeDb();
  await assert.rejects(()=>api.manageMeetingDeposit({auth:{uid:'member'},data:{action:'confirm_payment',matchId:'match1',applicationId:'male'}},db),/permission-denied/);
  const female=await api.manageMeetingDeposit({auth:{uid:'admin'},data:{action:'confirm_payment',matchId:'match1',applicationId:'female'}},db);
  assert.equal(female.alreadyConfirmed,true);
});

const PAID_POLICY_VERSION = 'twoweeks_billing_2026_11_v1';
function makePaidGateDb(maleBalance=0, femaleBalance=0) {
  const {db,map}=makeDb(maleBalance);
  const male=map.get('twoweeksApplications/male');
  const female=map.get('twoweeksApplications/female');
  female.deposit.balance=femaleBalance;
  male.billingBenefits={unusedFeeBalance:0,feeHistory:[],reservedFeeMatchId:'match1',reservedFeeSource:'new_payment'};
  female.billingBenefits={unusedFeeBalance:0,feeHistory:[],reservedFeeMatchId:'match1',reservedFeeSource:'new_payment'};
  const mk=(depositRequired,balance)=>({policyVersion:PAID_POLICY_VERSION,fee:5000,feeDue:5000,
    feeSource:'new_payment',depositDue:Math.max(0,depositRequired-balance),requiredBalance:depositRequired,
    balanceAtRequest:balance,amountDue:Math.max(0,depositRequired-balance)+5000,status:'pending'});
  const match=map.get('twoweeksMatches/match1');
  match.paymentGate.members={male:mk(20000,maleBalance),female:mk(10000,femaleBalance)};
  return {db,map};
}
test('신규 남녀 실입금 승인 시 이용료 5천원과 보증금 2만/1만원은 서로 다른 원장에 기록',async()=>{
  const api=load(),{db,map}=makePaidGateDb();
  const req=id=>({auth:{uid:'admin'},data:{action:'confirm_payment',matchId:'match1',applicationId:id}});
  const one=await api.manageMeetingDeposit(req('male'),db);
  assert.equal(one.scheduleOpened,false);
  let male=map.get('twoweeksApplications/male');
  assert.equal(male.deposit.balance,20000);
  assert.equal(male.deposit.totalDeposited,20000);
  assert.equal(male.deposit.history[0].amount,20000);
  assert.equal(male.billingBenefits.unusedFeeBalance,5000);
  assert.equal(male.billingBenefits.feeHistory[0].amount,5000);
  assert.equal(map.get('twoweeksMatches/match1').scheduleStatus,'deposit_pending');
  const same=await api.manageMeetingDeposit(req('male'),db);
  assert.equal(same.alreadyConfirmed,true);
  assert.equal(map.get('twoweeksApplications/male').billingBenefits.unusedFeeBalance,5000);
  const two=await api.manageMeetingDeposit(req('female'),db);
  assert.equal(two.scheduleOpened,true);
  const woman=map.get('twoweeksApplications/female');
  assert.equal(woman.deposit.balance,10000);
  assert.equal(woman.deposit.history[0].amount,10000);
  assert.equal(woman.billingBenefits.unusedFeeBalance,5000);
  assert.equal(woman.billingBenefits.feeHistory[0].amount,5000);
  assert.equal(map.get('twoweeksMatches/match1').scheduleStatus,'ready');
});
test('신규 정책 기존 보증금 재사용 시 부족분과 이용료만 받고 원장 분리',async()=>{
  const api=load(),{db,map}=makePaidGateDb(15000,7000);
  const req=id=>({auth:{uid:'admin'},data:{action:'confirm_payment',matchId:'match1',applicationId:id}});
  await api.manageMeetingDeposit(req('male'),db);
  const male=map.get('twoweeksApplications/male');
  assert.equal(male.deposit.balance,20000);
  assert.equal(male.deposit.totalDeposited,20000);
  assert.equal(male.deposit.history[0].amount,5000);
  assert.equal(male.billingBenefits.unusedFeeBalance,5000);
  await api.manageMeetingDeposit(req('female'),db);
  const woman=map.get('twoweeksApplications/female');
  assert.equal(woman.deposit.balance,10000);
  assert.equal(woman.deposit.history[0].amount,3000);
  assert.equal(woman.billingBenefits.unusedFeeBalance,5000);
});
