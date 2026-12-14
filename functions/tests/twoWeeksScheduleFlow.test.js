const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function createEnvironment({ staleMale=false, accepted=true }={}) {
  const matchId='round_m_f';
  const docMap=new Map();
  const put=(c,id,data)=>docMap.set(`${c}/${id}`,structuredClone(data));
  const options=[1,2,3].map((n)=>({id:`future_${n}`,startAtClient:new Date(Date.now()+7*86400000+n*3600000).toISOString()}));
  const places=[1,2,3].map((n)=>({id:`cafe_${n}`,status:'active',name:`Cafe ${n}`,area:'강남구'}));
  put('twoweeksMatches',matchId,{roundId:'round',maleApplicationId:'m',femaleApplicationId:'f',status:'mutualAccepted',scheduleStatus:'ready',schedule:{status:'ready',openedAtClient:new Date().toISOString()},schedulePolicy:{timeOptions:options}});
  put('twoweeksApplications','m',{uid:'male-uid',status:'approved',reviewStatus:'approved',matchingStatus:staleMale?'completed':'mutualAccepted',currentProposal:{matchId:staleMale?'old_match':matchId,candidateApplicationId:'f'}});
  put('twoweeksApplications','f',{uid:'female-uid',status:'approved',reviewStatus:'approved',matchingStatus:'mutualAccepted',currentProposal:{matchId,candidateApplicationId:'m'}});
  if(accepted){put('twoweeksProposalResponses','m_f',{matchId,response:'accepted'});put('twoweeksProposalResponses','f_m',{matchId,response:'accepted'});}
  for(const place of places) put('twoweeksCafeCandidates',place.id,place);
  const db={
    collection(c){return {doc(id){return {id,path:`${c}/${id}`};}};},
    async runTransaction(callback){
      const writes=[];
      const tx={
        async get(ref){const data=docMap.get(ref.path);return {id:ref.id,exists:!!data,data:()=>data};},
        update(ref,patch){writes.push({ref,patch,merge:true});},
        set(ref,patch,options){writes.push({ref,patch,merge:options?.merge===true});},
      };
      const result=await callback(tx);
      for(const {ref,patch,merge} of writes){const value=merge?{...docMap.get(ref.path)}:{};for(const [k,v] of Object.entries(patch)){let obj=value;const segments=k.split('.');for(const s of segments.slice(0,-1)) obj=obj[s] ||= {};obj[segments.at(-1)]=v;}docMap.set(ref.path,value);}
      return result;
    },
  };
  const firestore=()=>db;
  firestore.FieldValue={serverTimestamp:()=>({timestamp:true})};
  const admin={apps:[{}],firestore};
  class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
  const deps={
    'firebase-functions/v2/https':{onCall:(_,cb)=>cb,HttpsError},
    'firebase-admin':admin,
    './twoWeeksCallerAuth':{assertApplicationOwner:async()=>{},isAdminUid:async()=>true},
    './shared/twoWeeksExperience':require('../shared/twoWeeksExperience'),
    './twoWeeksSchedulePolicy':{
      getMatchSchedulePolicy:(m)=>m.schedulePolicy,
      getScheduleStageDueMs:()=>Date.now()+86400000,
      addHoursClient:(hours,date)=>new Date(Date.parse(date)+hours*3600000).toISOString(),
      toMillis:(value)=>Date.parse(value||'')||0,
    },
  };
  const source=fs.readFileSync(path.join(__dirname,'../twoWeeksScheduleSubmission.js'),'utf8');
  const isolatedModule={exports:{}};
  vm.runInNewContext(source,{module:isolatedModule,exports:isolatedModule.exports,require:(id)=>{if(!(id in deps))throw Error(id);return deps[id];},Date,console},{filename:'twoWeeksScheduleSubmission.js'});
  const submit=(mode,data={},viewer='f',counterpart='m')=>isolatedModule.exports.recordTwoWeeksSchedule({data:{matchId,mode,viewerApplicationId:viewer,candidateApplicationId:counterpart,...data},auth:{uid:'female-uid'}},db);
  return {submit,docMap,matchId,options,places};
}

test('female proposes 3 times + 3 cafes; male picks one; meeting is confirmed',async()=>{
  const e=createEnvironment();
  const first=await e.submit('first',{timeIds:e.options.map(x=>x.id),placeIds:e.places.map(x=>x.id)});
  assert.equal(first.ok,true);
  assert.equal(e.docMap.get(`twoweeksMatches/${e.matchId}`).scheduleStatus,'waiting_counterpart');
  const final=await e.submit('final',{timeId:e.options[0].id,placeId:e.places[0].id},'m','f');
  assert.equal(final.ok,true);
  const match=e.docMap.get(`twoweeksMatches/${e.matchId}`);
  assert.equal(match.status,'confirmed');
  assert.equal(match.scheduleStatus,'confirmed');
  assert.equal(match.finalMeeting.placeName,'Cafe 1');
  assert.equal(e.docMap.get('twoweeksApplications/m').matchingStatus,'confirmed');
  assert.equal(e.docMap.get('twoweeksApplications/f').matchingStatus,'confirmed');
});

test('schedule is blocked without both accepted responses',async()=>{
  const e=createEnvironment({accepted:false});
  await assert.rejects(e.submit('first',{timeIds:e.options.map(x=>x.id),placeIds:e.places.map(x=>x.id)}),/양쪽 모두 소개를 수락/);
});

test('old match calendar cannot modify currently proposed member',async()=>{
  const e=createEnvironment({staleMale:true});
  await assert.rejects(e.submit('first',{timeIds:e.options.map(x=>x.id),placeIds:e.places.map(x=>x.id)}),/현재 진행 중인 소개/);
});
