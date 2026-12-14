const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const actual = require('../twoWeeksTestResetEligibility');
const auth = require('../twoWeeksTestAuth');
const MODULE = path.join(__dirname, '../twoWeeksTestDataReset.js');
function factory({matchStatus='completed', includedExternal=true, verifiedAdminOwner=false, unmarkedQa=false, conflictingPhone=false} = {}) {
 const docs = new Map();
 const make = (collection,id,data)=> {
   const ref = {path:`${collection}/${id}`,id,get:async()=>snap(ref)};
   const record={id,ref,data:()=>data,exists:true};docs.set(ref.path,record);return record;
 };
 make('twoweeksApplications','qa1',{
   basic:{phone:'010-0000-0001',gender:'female',phoneVerified:true,...(conflictingPhone ? {phoneNormalized:'01012345678'} : {})},...(unmarkedQa ? {} : {testMode:true}),reviewStatus:'approved',
   deposit:{status:'confirmed',balance:30000,amount:30000},matchingStatus:'completed',nextRoundStatus:'ready',
 });
 if(includedExternal)make('twoweeksApplications','real-other',{basic:{phone:'01099999999'},testMode:false,uid:'administrator',verifiedAdminOwner});
 make('twoweeksMatches','old-match',{maleApplicationId:'real-other',femaleApplicationId:'qa1',status:matchStatus});
 const snap=(ref)=> docs.get(ref.path) || {ref,id:ref.id,exists:false,data:()=>null};
 const query=(collection,conditions=[])=>({
   where(field,op,value){return query(collection,[...conditions,[field,op,value]]);},
   limit(){return this;},
   async get(){const rows=[...docs.values()].filter(v=>v.ref.path.startsWith(collection+'/')).filter(v=>conditions.every(([field,op,value])=>{
     const actual=field.split('.').reduce((o,k)=>o?.[k],v.data());
     return op==='in'?value.includes(actual):actual===value;
   }));return {docs:rows,size:rows.length,empty:!rows.length};}
 });
 const writes=[];
 const db={collection(c){return {...query(c),doc(id){const ref={path:`${c}/${id}`,id,async get(){return snap(ref);}};return ref;}}},
  async runTransaction(cb){const tx={get:async ref=>snap(ref),update(ref,patch){writes.push({kind:'update',path:ref.path,patch});},delete(ref){writes.push({kind:'delete',path:ref.path});},set(ref,patch){writes.push({kind:'set',path:ref.path,patch});}};return await cb(tx);}};
 const firestore=()=>db;
 firestore.FieldValue={delete:()=>({__delete:true}),serverTimestamp:()=>({__time:true})};
 const admin={apps:[{}],initializeApp(){},firestore};
 class HttpsError extends Error {constructor(code,message){super(message);this.code=code;}}
 const dependencies={
  'firebase-functions/v2/https':{onCall:(_,cb)=>cb,HttpsError},
  'firebase-admin':admin,
  './twoWeeksCallerAuth':{isAdminUid:async()=>true},
  './twoWeeksTestAuth':auth,
  './twoWeeksTestResetEligibility':{...actual,isProtectedOwnerApplication:(row,uid)=>row.verifiedAdminOwner===true && row.uid===uid},
 };
 const mockModule={exports:{}};
 vm.runInNewContext(fs.readFileSync(MODULE,'utf8'),{require:n=>dependencies[n]||require(n),module:mockModule,exports:mockModule.exports,console,Date}, {filename:MODULE});
 return {handler:mockModule.exports.resetTwoWeeksTestData,writes};
}
const request=(execute)=>({auth:{uid:'administrator'},data:{mode:'matching',phone:'01000000001',execute}});
test('archive linked to a non-test counterpart is preserved, QA reset succeeds',async()=>{
 const {handler,writes}=factory();
 const preview=await handler(request(false));
 assert.equal(preview.applications.length,1);
 assert.equal(preview.preservedOwnerMatches,1);
 const result=await handler(request(true));
 assert.equal(result.ok,true);
 assert.ok(writes.some(x=>x.kind==='update' && x.path==='twoweeksApplications/qa1' && x.patch.matchingStatus==='not_started'));
 assert.ok(!writes.some(x=>x.kind==='delete' && x.path==='twoweeksMatches/old-match'));
 assert.ok(!writes.some(x=>x.path==='twoweeksApplications/real-other' && x.kind!=='read'));
});
test('in-progress match cannot be reset and explains why',async()=>{
 const {handler,writes}=factory({matchStatus:'proposed'});
 await assert.rejects(handler(request(false)), /old-match.*proposed/);
 assert.equal(writes.length,0);
});

test('verified admin owner pair can be replayed after reset without deleting real history',async()=>{
 const {handler,writes}=factory({verifiedAdminOwner:true});
 const result=await handler(request(true));
 assert.equal(result.ok,true);
 assert.equal(result.replayableOwnerPairs,1);
 const qa= writes.find(x=>x.kind==='update' && x.path==='twoweeksApplications/qa1');
 assert.ok(qa);
 assert.deepEqual(Array.from(qa.patch.qaReplayAllowedCounterpartIds),['real-other']);
 assert.ok(!writes.some(x=>x.kind==='delete' && x.path==='twoweeksMatches/old-match'));
});
test('non-owner real counterpart never gains QA replay authorization',async()=>{
 const {handler,writes}=factory();
 const result=await handler(request(true));
 assert.equal(result.replayableOwnerPairs,0);
 const qa=writes.find(x=>x.kind==='update' && x.path==='twoweeksApplications/qa1');
 assert.equal(qa.patch.qaReplayAllowedCounterpartIds.__delete,true);
});

test('unmarked legacy phone is skipped without modifying even matching state',async()=>{
  const {handler,writes}=factory({unmarkedQa:true});
  const result=await handler(request(true));
  assert.equal(result.applications.length,0);
  assert.ok(result.skipped.some(item=>item.phone==='01000000001'));
  assert.equal(writes.length,0);
});
test('conflicting verified phone data is excluded from destructive QA reset',async()=>{
  const {handler,writes}=factory({conflictingPhone:true});
  const result=await handler(request(true));
  assert.equal(result.applications.length,0);
  assert.ok(result.skipped.length>0);
  assert.equal(writes.length,0);
});
