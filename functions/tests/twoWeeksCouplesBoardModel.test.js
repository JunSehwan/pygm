const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const modelUrl = pathToFileURL(path.resolve(__dirname,'../../components/TwoWeeksAdmin/couplesBoardModel.mjs')).href;
const members=[
  {id:'man',basic:{nickname:'남성'}},
  {id:'woman',basic:{nickname:'여성'}},
  {id:'qa',testMode:true,basic:{nickname:'QA'}}
];
const match=(id,status,more={})=>({id,maleApplicationId:'man',femaleApplicationId:'woman',status,...more});
test('couple view separates proposal / deposit / schedule / confirmed and excludes ended records',async()=>{
  const {buildActiveCouples}=await import(modelUrl);
  const all=[match('p','proposed'),match('pay','mutualAccepted',{scheduleStatus:'deposit_pending'}),match('sc','mutualAccepted',{scheduleStatus:'needs_final_choice'}),match('ok','confirmed',{scheduleStatus:'confirmed'}),match('no','declined'),match('cancel','cancelled'),match('done','completed')];
  const rows=buildActiveCouples(all,members,[]);
  assert.equal(rows.length,4);
  assert.deepEqual(new Set(rows.map(x=>x.stage.key)),new Set(['proposal','payment','schedule','meeting']));
});
test('proposal responses must belong to this match rather than an old pairing',async()=>{
  const {buildActiveCouples}=await import(modelUrl);
  const data=[{matchId:'old',viewerApplicationId:'man',candidateApplicationId:'woman',response:'accepted'},{matchId:'p',viewerApplicationId:'woman',candidateApplicationId:'man',response:'accepted'}];
  const [row]=buildActiveCouples([match('p','proposed')],members,data);
  assert.equal(row.maleResponse,'대기');
  assert.equal(row.femaleResponse,'수락');
});
test('QA pair stays hidden unless explicitly requested',async()=>{
  const {buildActiveCouples}=await import(modelUrl);
  const m={id:'qa-m',maleApplicationId:'man',femaleApplicationId:'qa',status:'proposed'};
  assert.equal(buildActiveCouples([m],members,[]).length,0);
  assert.equal(buildActiveCouples([m],members,[],{includeQa:true}).length,1);
});
