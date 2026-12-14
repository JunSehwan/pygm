const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeCompanyName,companyPairDecision,isSafetyHeld}=require('../twoWeeksCompanyPolicy');
const {redactText,sanitizePublicCandidate}=require('../twoWeeksPublicProfilePolicy');
const {sanitizeDraft}=require('../twoWeeksRegistrationDraft');
const {buildActionPatch}=require('../twoWeeksBillingAdmin');
const {isApprovedExternalBenefit}=require('../twoWeeksBillingPolicy');
const {publicPricing}=require('../twoWeeksPublicPricing');
const app=(name,id,status='confirmed')=>({identity:{organizationName:name,schoolName:'서울대학교'},companyMatching:{status,inputKey:normalizeCompanyName(name),companyId:id},basic:{introduction:'저는 삼성전자와 서울대학교 이야기를 해요.'}});
test('public standard price stays 5000 / 20000 / 10000 independently of historical configuration',()=>{
  assert.deepEqual(publicPricing({},Date.parse('2026-11-24T00:00:00Z')),{source:'server_quote_v1',policyVersion:'twoweeks_billing_2026_11_v1',fee:5000,maleDeposit:20000,femaleDeposit:10000});
  const p=publicPricing({enabled:true,version:'twoweeks_billing_2026_11_v1',effectiveAtClient:'2026-11-23T00:00:00Z'},Date.parse('2026-11-24T00:00:00Z'));
  assert.equal(p.fee,5000);assert.equal(p.femaleDeposit,10000);assert.equal(p.maleDeposit,20000);
});
test('legal-company notation, case, whitespace and explicit Korean/English aliases normalize consistently',()=>{
  assert.equal(normalizeCompanyName('삼성전자 주식회사'),normalizeCompanyName('삼성전자(주)'));
  assert.equal(normalizeCompanyName(' NAVER '),normalizeCompanyName('네이버(주)'));
  assert.equal(normalizeCompanyName('Kakao'),normalizeCompanyName('(주)카카오'));
  assert.notEqual(normalizeCompanyName('삼성전자'),normalizeCompanyName('삼성디스플레이'));
});
test('unknown company data is distinct from confirmed unrelated legal entities',()=>{
  assert.equal(companyPairDecision(app('삼성전자','samsung'),app('삼성전자(주)','samsung')).code,'SAME_COMPANY');
  assert.equal(companyPairDecision(app('삼성전자','samsung'),app('삼성디스플레이','display')).blocked,false);
  assert.equal(companyPairDecision(app('네이버','naver'),{identity:{organizationName:''}}).code,'COMPANY_REVIEW_REQUIRED');
  assert.equal(companyPairDecision(app('가나','branch-one'),app('가나','branch-two')).blocked,false);
});
test('public profiles strip employer/school/documents and screen free text even after mutual acceptance',()=>{
  const source=app('삼성전자','samsung');
  const result=sanitizePublicCandidate({...source,identity:{...source.identity,verificationDocument:{url:'secret'}},status:'confirmed',profileTraits:{interests:['삼성전자 소모임']}});
  assert.equal(result.identity.organizationName,'');assert.equal(result.identity.schoolName,'');assert.equal(result.identity.verificationDocument,null);
  assert.ok(!JSON.stringify(result).includes('삼성전자'));assert.ok(!JSON.stringify(result).includes('서울대학교'));
  assert.equal(redactText('N A V E R에서 일해요',[app('네이버','naver')]),'[비공개]에서 일해요');
});
test('drafts cannot persist files, CI/DI, fabricated identity, or religion without separate consent',()=>{
  const draft=sanitizeDraft({name:'작성자',phone:'01012345678',religion:'christian',consents:{religionSensitive:false},phoneVerified:true,identityVerifiedData:{ci:'SECRET',di:'SECRET'},verificationDocument:{url:'secret'}});
  assert.equal(draft.name,'작성자');assert.equal(draft.religion,'');assert.equal(draft.phoneVerified,false);assert.equal(draft.identityVerifiedData,null);assert.ok(!JSON.stringify(draft).includes('SECRET'));assert.ok(!draft.verificationDocument);
});
test('public preference allowlist preserves separately consented religion and rejects private extra fields',()=>{
  const source={...app('삼성전자','samsung'),consents:{religionSensitive:true},matchingPreferences:{religion:'christian',religionPreference:'respect_any',privateCompany:'삼성전자'}};
  const result=sanitizePublicCandidate(source);
  assert.equal(result.matchingPreferences.religion,'christian');assert.equal(result.disclosure.religionConsentVerified,true);
  assert.equal(result.matchingPreferences.privateCompany,undefined);
  const withdrawn=sanitizePublicCandidate({...source,consents:{religionSensitive:false}});assert.equal(withdrawn.matchingPreferences.religion,'');
});
test('holds expire independently of match, deposit and fee state',()=>{
  const a={safetyHold:{active:true,untilMs:100},deposit:{balance:20000},currentProposal:{matchId:'existing'}};
  assert.equal(isSafetyHeld(a,99),true);assert.equal(isSafetyHeld(a,100),false);assert.equal(a.deposit.balance,20000);assert.equal(a.currentProposal.matchId,'existing');
});
test('external cancellation recall preserves an active meeting reservation and prevents later reuse',()=>{
  const a={status:'approved',reviewStatus:'approved',currentProposal:{matchId:'current'},billingBenefits:{externalFirstMeeting:{platform:'frip',status:'reserved',reservedMatchId:'current',paymentVerified:true,verifiedByUid:'admin',usedMatchId:''}}};
  const result=buildActionPatch({app:a,input:{action:'recall_external',memo:'결제 취소 확인'},adminUid:'admin',timestamp:'2026-11-24T00:00:00Z'});
  const benefit=result.patch['billingBenefits.externalFirstMeeting'];assert.equal(benefit.status,'reserved');assert.equal(benefit.paymentVerified,true);assert.equal(benefit.revokedForFuture,true);assert.equal(isApprovedExternalBenefit({...a,billingBenefits:{externalFirstMeeting:{...benefit,status:'approved',reservedMatchId:''}}}),false);
  assert.ok(!Object.keys(result.patch).some(k=>k.startsWith('deposit')||k==='matchingStatus'));
});

test('confirmed aliases resolve registration defaults but preserve explicit operator holds and overrides', () => {
  const a = {identity:{organizationName:'법인A'},companyMatching:{status:'pending',inputKey:'법인a'}};
  const b = app('법인B','other');
  const aliases = {'법인a':{companyId:'known',status:'confirmed'}};
  assert.equal(companyPairDecision(a,b).requiresConfirmation,false);
  assert.equal(companyPairDecision(a,b,aliases).blocked,false);
  assert.equal(companyPairDecision(a,app('법인B','known'),aliases).code,'SAME_COMPANY');
  assert.equal(companyPairDecision({...a,companyMatching:{...a.companyMatching,reviewedByUid:'operator'}},b,aliases).code,'COMPANY_REVIEW_REQUIRED');
  assert.equal(companyPairDecision(app('법인A','separate'),app('법인B','known'),aliases).blocked,false);
});
test('legacy profile photos keep only display URLs and can promote an additional photo', () => {
  const data=sanitizePublicCandidate({identity:{representativePhoto:null,additionalPhotos:['https://example.test/a.jpg',{downloadURL:'https://example.test/b.jpg',name:'비공개',path:'private'}]}});
  assert.equal(data.identity.representativePhoto.url,'https://example.test/a.jpg');
  assert.equal(data.identity.additionalPhotos[0].url,'https://example.test/b.jpg');
  assert.ok(!JSON.stringify(data).includes('비공개'));assert.ok(!JSON.stringify(data).includes('"path"'));
});

test('generic job labels never prove a shared employer or inherit a global alias', () => {
  const basic = {identity:{organizationName:'회사원'}};
  const aliases = {'회사원':{status:'confirmed', companyId:'bad-old-alias'}};
  assert.equal(companyPairDecision(basic, basic, aliases).code, 'COMPANY_REVIEW_REQUIRED');
  const reviewed = (companyId, standardName) => ({...basic, companyMatching:{inputKey:'회사원', status:'confirmed', companyId, standardName}});
  assert.equal(companyPairDecision(reviewed('a','법인하나'), reviewed('b','법인둘'), aliases).blocked, false);
  assert.equal(companyPairDecision(reviewed('a','법인하나'), reviewed('a','법인하나'), aliases).code, 'SAME_COMPANY');
  assert.equal(companyPairDecision(reviewed('bad','회사원'), basic, aliases).code, 'COMPANY_REVIEW_REQUIRED');
});

test('a live match-only or legacy alias pointer still reserves the member', () => {
  const {hasOpenProposalPointer} = require('../twoWeeksProposalDecisionPolicy');
  assert.equal(hasOpenProposalPointer({matchId:'live'}),true);
  assert.equal(hasOpenProposalPointer({candidateId:'partner'}),true);
  assert.equal(hasOpenProposalPointer({matchId:'done',status:'completed'}),false);
  assert.equal(hasOpenProposalPointer({}),false);
});

test('distinct input names are eligible by default without creating confirmed company data', () => {
  const pair=(left,right)=>companyPairDecision({identity:{organizationName:left}},{identity:{organizationName:right}});
  assert.equal(pair('파란연구소','초록컴퍼니').requiresConfirmation,false);
  assert.equal(pair('회사원','회사원').requiresConfirmation,true);
  assert.equal(pair('삼성전자','삼성전자 주식회사').blocked,true);
  assert.equal(pair('NAVER','네이버(주)').blocked,true);
  assert.equal(pair('별빛테크','별빛시스템').code,'COMPANY_NAME_SIMILAR');
  assert.equal(pair('삼성전자','삼성디스플레이').code,'COMPANY_NAME_SIMILAR');
  assert.equal(pair('서울소프트','서울커피').requiresConfirmation,false);
  assert.equal(pair('LG전자','삼성전자').requiresConfirmation,false);
});
