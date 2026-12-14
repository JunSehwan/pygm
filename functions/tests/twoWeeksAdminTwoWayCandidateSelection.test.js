const test = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

const source = pathToFileURL(path.resolve(__dirname, "../../components/TwoWeeksAdmin/matchingCandidateSelection.mjs")).href;
const load = () => import(source);
const males = [{id:"m1",round:"a",company:"A"}, {id:"m2",round:"a",company:"B"}, {id:"m3",round:"b",company:"B"}];
const females = [{id:"f1",round:"a",company:"C"}, {id:"f2",round:"a",company:"B"}, {id:"f3",round:"b",company:"C"}];
const history = new Set(["m1:f2"]);
const canPair = (m,f) => m.round===f.round && m.company!==f.company && !history.has(`${m.id}:${f.id}`);

test("initial selection retains the existing male-to-female filtered view",async()=>{
 const {getMatchingCandidateSelection}=await load();
 const r=getMatchingCandidateSelection({males,females,canPair});
 assert.equal(r.anchorSide,"male"); assert.equal(r.male.id,"m1");
 assert.deepEqual(r.visibleFemales.map(x=>x.id),["f1"]);
 assert.equal(r.female.id,"f1");
});

test("selecting a woman lists all compatible men, without the former male restriction",async()=>{
 const {getMatchingCandidateSelection}=await load();
 const r=getMatchingCandidateSelection({males,females,selectedSide:"female",selectedMaleId:"m1",selectedFemaleId:"f1",canPair});
 assert.equal(r.anchorSide,"female");
 assert.deepEqual(r.visibleMales.map(x=>x.id),["m1","m2"]);
 assert.equal(r.male.id,"m1");assert.equal(r.female.id,"f1");
});

test("when choosing a different woman, incompatible previously selected man is replaced",async()=>{
 const {getMatchingCandidateSelection}=await load();
 const r=getMatchingCandidateSelection({males,females,selectedSide:"female",selectedMaleId:"m2",selectedFemaleId:"f2",canPair});
 assert.equal(r.female.id,"f2");
 assert.deepEqual(r.visibleMales.map(x=>x.id),[]);
 assert.equal(r.male,null);
});

test("switching back to a man recomputes only women compatible with him",async()=>{
 const {getMatchingCandidateSelection}=await load();
 const r=getMatchingCandidateSelection({males,females,selectedSide:"male",selectedMaleId:"m2",selectedFemaleId:"f1",canPair});
 assert.equal(r.male.id,"m2");
 assert.deepEqual(r.visibleFemales.map(x=>x.id),["f1"]);
});

test("same-round, company and historical pairing restrictions are symmetric",async()=>{
 const {getMatchingCandidateSelection}=await load();
 const r=getMatchingCandidateSelection({males,females,selectedSide:"female",selectedFemaleId:"f2",canPair});
 assert.deepEqual(r.visibleMales,[]);
 assert.equal(r.male,null);
 assert.equal(r.female.id,"f2");
});

test("an ineligible previous anchor is discarded on live DB refresh",async()=>{
 const {getMatchingCandidateSelection}=await load();
 const r=getMatchingCandidateSelection({males, females:females.filter(x=>x.id!=="f1"),selectedSide:"female",selectedFemaleId:"f1",canPair});
 assert.equal(r.anchorSide,"male");
 assert.equal(r.male.id,"m1");
 assert.equal(r.female,null);
});

test("empty or partially empty candidate pools never invent a pair",async()=>{
 const {getMatchingCandidateSelection}=await load();
 assert.equal(getMatchingCandidateSelection({males:[],females:[],canPair}).male,null);
 const r=getMatchingCandidateSelection({males:[],females,canPair});
 assert.equal(r.anchorSide,"female");
 assert.equal(r.female.id,"f1");
 assert.equal(r.male,null);
});

test("the most recently selected candidate remains selected when compatible",async()=>{
 const {getMatchingCandidateSelection}=await load();
 const r=getMatchingCandidateSelection({males,females,selectedSide:"female",selectedMaleId:"m2",selectedFemaleId:"f1",canPair});
 assert.equal(r.male.id,"m2");assert.equal(r.female.id,"f1");
});
