const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function scenario({ holdDecliner = false, repeatNonResponse = false } = {}) {
  const id = 'pair_trial';
  const deadline = Date.now() - 1000;
  const store = new Map();
  const initial = (c, key, value) => store.set(`${c}/${key}`, JSON.parse(JSON.stringify(value)));
  initial('twoweeksMatches', id, { id, maleApplicationId:'m', femaleApplicationId:'f', roundId:'r', status:'proposed', proposalStatus:'proposed', proposalDecisionPolicy:'independent_until_both_or_deadline_v1', responseDueAtClient: new Date(deadline).toISOString() });
  const base = (member, response, phone) => ({ id:member, roundId:'r', status:'approved', reviewStatus:'approved', matchingStatus:'proposed', matchingAvailability:'active', nextRoundStatus:'ready', testMode:true, basic:{phone}, currentProposal:{matchId:id,response,status:'proposed'}, penaltyStats:{} });
  initial('twoweeksApplications', 'm', base('m','declined','01000000005'));
  initial('twoweeksApplications', 'f', base('f','pending','01000000006'));
  if (holdDecliner) {
    const member = store.get('twoweeksApplications/m');
    member.matchingAvailability='paused'; member.nextRoundStatus='user_paused';
  }
  if (repeatNonResponse) store.get('twoweeksApplications/f').penaltyStats.proposalNoResponseCount=1;
  const FieldValue = { serverTimestamp:()=>({__serverTime:1}), increment:(n)=>({__increment:n}), delete:()=>({__delete:1}) };
  const mergeInto = (item, patch) => {
    for (const [key,val] of Object.entries(patch)) {
      const pieces = key.split('.'); let target=item;
      for (const piece of pieces.slice(0,-1)) target=target[piece] ||= {};
      const last=pieces.at(-1);
      if (val && typeof val==='object' && val.__delete) delete target[last];
      else if (val && typeof val==='object' && '__increment' in val) target[last]=(target[last]||0)+val.__increment;
      else target[last]=val;
    }
    return item;
  };
  const deepMerge = (a,b)=>{
    const out={...a};
    for(const [k,v] of Object.entries(b)) {
      if(v && typeof v==='object' && !Array.isArray(v) && !Object.keys(v).some(x=>x.startsWith('__')))
        out[k]=deepMerge(out[k] && typeof out[k]==='object' ? out[k] : {},v);
      else out[k]=v;
    }
    return out;
  };
  const db = {
    collection(coll) {
      return {
        doc(key) {
          return {
            id:key, path:`${coll}/${key}`,
            async set(patch, option={}) {
              const item=option.merge ? {...store.get(`${coll}/${key}`)} : {};
              store.set(`${coll}/${key}`,mergeInto(item, option.merge ? deepMerge(item,patch) : patch));
            },
            async get() {
              const data=store.get(`${coll}/${key}`);
              return {id:key,exists:!!data,data:()=>data};
            },
          };
        },
      };
    },
    async runTransaction(run){const write=[];const tx={async get(ref){const data=store.get(ref.path);return {id:ref.id,exists:!!data,data:()=>data};},set(ref,patch,opt){write.push(['set',ref,patch,opt]);},update(ref,patch){write.push(['update',ref,patch]);}};
      const result=await run(tx);
      for(const [op,ref,patch,opt] of write){const prev=op==='set'&&!opt?.merge ? {} : {...store.get(ref.path)};store.set(ref.path,mergeInto(prev, op==='set' && opt?.merge ? deepMerge(prev,patch) : patch));}
      return result;
    },
  };
  const firestore = ()=>db;firestore.FieldValue=FieldValue;
  const mocks={
    'firebase-admin': {apps:[{}],firestore},
    'firebase-functions/v2/scheduler': {onSchedule:(_options,handler)=>handler},
    'firebase-functions/logger':{info(){},error(){},warn(){}},
    'axios':{post:async()=>{throw Error('network must not be used');}},
    'crypto-js':{},
    './twoWeeksSchedulePolicy':{getProposalResponseDueMs:(match)=>Date.parse(match.responseDueAtClient || ''),getScheduleStageDueMs:()=>0},
    './twoWeeksDeclineReentry':require('../twoWeeksDeclineReentry'),
    './twoWeeksBillingLifecycle': require('../twoWeeksBillingLifecycle'),
  };
  const mod={exports:{}};
  const source=fs.readFileSync(path.join(__dirname,'../twoWeeksDeadlineExpirations.js'),'utf8');
  vm.runInNewContext(source,{require:(name)=>{if(!(name in mocks)) throw Error('missing mock '+name); return mocks[name];},module:mod,exports:mod.exports,console,Date,Set,Number,String,Boolean,Object,Math,process:{env:{}},URL},{filename:'twoWeeksDeadlineExpirations.js'});
  return {expire: mod.exports.expireProposalMatch, store, db,id};
}

test('first decline + other timeout ends match only at deadline and penalizes only nonresponder', async()=>{
  const {expire,store,db,id}=scenario();
  const result=await expire({db,match:{id},nowMs:Date.now()});
  assert.equal(result.nonResponders[0],'f');
  assert.equal(store.get(`twoweeksMatches/${id}`).status,'proposal_expired');
  assert.equal(store.get(`twoweeksApplications/m`).matchingStatus,'not_started');
  assert.equal(store.get(`twoweeksApplications/m`).nextRoundStatus,'ready');
  assert.equal(store.get(`twoweeksApplications/m`).penaltyStats.totalNoResponseCount,undefined);
  assert.equal(store.get(`twoweeksApplications/f`).penaltyStats.totalNoResponseCount,1);
  assert.equal(store.get(`twoweeksMatches/${id}`).expiration.declinedApplicationIds[0],'m');
  assert.equal((await expire({db,match:{id},nowMs:Date.now()})),null);
});

test('deadline preserves intentional pause and repeated nonresponse is reviewed',async()=>{
  const {expire,store,db,id}=scenario({holdDecliner:true,repeatNonResponse:true});
  await expire({db,match:{id},nowMs:Date.now()});
  assert.equal(store.get(`twoweeksApplications/m`).matchingAvailability,'paused');
  assert.equal(store.get(`twoweeksApplications/m`).matchingStatus,'paused');
  assert.equal(store.get(`twoweeksApplications/f`).matchingStatus,'paused');
  assert.equal(store.get(`twoweeksApplications/f`).nextRoundStatus,'admin_review');
});
