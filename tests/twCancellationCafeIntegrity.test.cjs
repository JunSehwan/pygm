const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const file = fs.readFileSync('components/TwoWeeksProposal/ProposalDashboard.js', 'utf8');
function extract(start, end) { return file.slice(file.indexOf(start), file.indexOf(end, file.indexOf(start))); }
const scope = { getTimeMs: value => value ? Date.parse(value) : 0, Date, normalizeArray: values => Array.isArray(values) ? values : [] };
vm.runInNewContext(extract('function getMatchCancellationPreview(', '\n// The baseline is informational') + extract('function normalizeManagedCafe(', '\nfunction getCafeMapUrl(').replace(/\nfunction getCafeById\([\s\S]*/, '') + '\nthis.preview=getMatchCancellationPreview;this.cafes=getCafeOptions;', scope);
const start = Date.now() + 23 * 3600000;
function match(member, date=start, status='confirmed') {
 return { match: { status, scheduleStatus:status, finalMeeting: { startAtClient:new Date(date).toISOString() }, pricingPolicySnapshot: { members: { person: member } } } };
}
test('paid woman: 24h-late cancellation preview is 50% of 10000, pending review', () => {
 const result = scope.preview(match({policyVersion:'twoweeks_billing_2026_11_v1', depositRequired:10000}), {id:'person',deposit:{balance:10000}});
 assert.equal(result.amount,5000); assert.equal(result.reviewRequired,true);
});
test('paid man: 24h-late cancellation preview is 10000', () => {
 assert.equal(scope.preview(match({policyVersion:'twoweeks_billing_2026_11_v1', depositRequired:20000}),{id:'person'}).amount,10000);
});
test('external paid first meeting: deposit waived means 0 potential deduction', () => {
 assert.equal(scope.preview(match({policyVersion:'twoweeks_billing_2026_11_v1', depositRequired:0, depositWaived:true}),{id:'person',deposit:{requiredBalance:20000}}).amount,0);
});
test('cancellation exactly 24h before start remains free', () => {
 const delta=24*3600000;
 const realNow=Date.now;
 try { const now=Date.now(); Date.now=()=>now; assert.equal(scope.preview(match({policyVersion:'twoweeks_billing_2026_11_v1', depositRequired:10000},now+delta),{id:'person'}).amount,0); }
 finally {Date.now=realNow;}
});
test('operator-paused cafes are never resurrected from hardcoded old suggestions', () => {
 assert.equal(scope.cafes('강남구',[{id:'p1',area:'강남구',name:'closed',status:'paused'}]).length,0);
 assert.equal(scope.cafes('강남구',[]).length,0);
});
