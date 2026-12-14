const {test} = require('node:test');
const assert = require('node:assert/strict');
const {hasPendingDepositReview} = require('../twoWeeksDepositRefund');

test('blocks both request and completion while cancellation review is pending',()=>{
  assert.equal(hasPendingDepositReview({nextRoundStatus:'admin_review',deposit:{balance:20000}}),true);
  assert.equal(hasPendingDepositReview({nextRoundStatus:'ready',deposit:{balance:20000,reviewHoldAmount:5000}}),true);
  assert.equal(hasPendingDepositReview({nextRoundStatus:'ready',deposit:{balance:20000,pendingDeductionAmount:10000}}),true);
});
test('does not block completed review with released hold',()=>{
  assert.equal(hasPendingDepositReview({nextRoundStatus:'ready',deposit:{balance:15000,reviewHoldAmount:0}}),false);
  assert.equal(hasPendingDepositReview({nextRoundStatus:'ready',deposit:{}}),false);
});
