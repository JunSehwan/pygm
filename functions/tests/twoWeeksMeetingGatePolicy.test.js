const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGate, fullyPaid, MALE_REQUIRED, getPaymentMessage } = require('../twoWeeksMeetingDepositGate');
const { buildInitialDeposit } = require('../twoWeeksInitialDepositPolicy');
const { isReservedTwoWeeksTestPhone } = require('../twoWeeksTestAuth');
const male = (deposit) => ({id:'m',basic:{gender:'male'},deposit});
const female = (deposit={}) => ({id:'f',basic:{gender:'female'},deposit});
test('과거 버전 매칭은 종전 청구를 유지하며 신규 유료 흐름과 구분한다',()=>{
  const g=buildGate(male(buildInitialDeposit({gender:'male'})),female(buildInitialDeposit({gender:'female'})),'2026-10-29T00:00:00.000Z');
  assert.equal(MALE_REQUIRED,20000);
  assert.equal(g.members.m.amountDue,20000);
  assert.equal(g.members.m.status,'pending');
  assert.equal(g.members.f.amountDue,0);
  assert.equal(g.members.f.status,'confirmed');
  assert.equal(fullyPaid(g),false);
  assert.match(getPaymentMessage(female(),g),/10,000원 → 0원/);
});
test('기존 남성 3만원 원장 입금은 유지하고 추가 요청하지 않는다',()=>{
  const g=buildGate(male({status:'confirmed',balance:30000,requiredBalance:30000}),female());
  assert.equal(g.members.m.amountDue,0);
  assert.equal(fullyPaid(g),true);
});
test('과거 차감 잔액 1만원이면 남성은 부족분 1만원만 요청한다',()=>{
  const g=buildGate(male({status:'topup_required',balance:10000,requiredBalance:30000}),female());
  assert.equal(g.members.m.amountDue,10000);
  assert.equal(fullyPaid(g),false);
});
test('신규 여성 가입 데이터에는 보증금 면제 대신 1만원을 기록',()=>{
  const dep=buildInitialDeposit({gender:'female',roundId:'future_cohort'});
  assert.equal(dep.requiredBalance,10000);
  assert.equal(dep.status,'pending');
});
test('QA 관리자 승인 번호 0001~0009 범위만 식별',()=>{
  for(let i=1;i<=9;i++) assert.equal(isReservedTwoWeeksTestPhone(`0100000000${i}`),true);
  assert.equal(isReservedTwoWeeksTestPhone('01000000010'),false);
});

test('입금 안내 문자는 신한은행 계좌를 사용하며 구 계좌를 안내하지 않는다', () => {
  const gate = buildGate(male(buildInitialDeposit({gender:'male'})), female(), '2026-11-11T00:00:00.000Z');
  const message = getPaymentMessage(male(), gate);
  assert.match(message, /신한은행 110-650-812563 \(예금주 전세환\)/);
  assert.doesNotMatch(message, /100-035-565657|112-891138-99107|하나은행/);
  assert.match(message, /일정 조율이 완료되지 않으면 만남이 성사되지 않을 수 있어요/);
});

test('신규 유료정책 첫 만남은 남녀별 입금액이 구분되고 승인 전 일정이 잠긴다', () => {
  const version = 'twoweeks_billing_2026_11_v1';
  const billingPair = {prepared: [
    {quote: {policyVersion:version, fee:5000, feeDue:5000, feeSource:'new_payment',depositRequired:20000,depositDue:20000}},
    {quote: {policyVersion:version, fee:5000, feeDue:5000, feeSource:'new_payment',depositRequired:10000,depositDue:10000}},
  ]};
  const gate = buildGate(male(), female(), '2026-11-11T00:00:00.000Z', billingPair);
  assert.equal(gate.members.m.amountDue,25000);
  assert.equal(gate.members.f.amountDue,15000);
  assert.equal(fullyPaid(gate), false);
  assert.match(getPaymentMessage(female(), gate), /15,000원/);
  assert.match(getPaymentMessage(female(), gate), /신한은행 110-650-812563/);
});

test('외부 결제 승인된 첫 만남은 보증금 면제와 선결제를 안내한다', () => {
  const version = 'twoweeks_billing_2026_11_v1';
  const billingPair = {prepared: [
    {quote: {policyVersion:version,fee:5000,feeDue:0,feeSource:'external_paid',depositRequired:0,depositDue:0,externalFirstMeeting:true}},
    {quote: {policyVersion:version,fee:5000,feeDue:0,feeSource:'external_paid',depositRequired:0,depositDue:0,externalFirstMeeting:true}},
  ]};
  const gate = buildGate(male(),female(),'2026-11-11T00:00:00.000Z',billingPair);
  assert.equal(fullyPaid(gate),true);
  assert.match(getPaymentMessage(male(),gate),/20,000원 → 0원/);
  assert.match(getPaymentMessage(female(),gate),/10,000원 → 0원/);
  assert.match(getPaymentMessage(male(),gate),/별도 플랫폼 결제 확인 완료/);
});
