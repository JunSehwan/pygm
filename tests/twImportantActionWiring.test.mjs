import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const dashboard = readFileSync(new URL('../components/TwoWeeksProposal/ProposalDashboard.js', import.meta.url), 'utf8');
const index = readFileSync(new URL('../components/TwoWeeksProposal/index.js', import.meta.url), 'utf8');
const feedback = readFileSync(new URL('../components/TwoWeeksFeedback/FeedbackPage.js', import.meta.url), 'utf8');
const dialog = readFileSync(new URL('../components/TwoWeeksShared/ImportantActionDialog.js', import.meta.url), 'utf8');

test('3+3 proposal and 1+1 final buttons open review; only confirmed action sends submission', () => {
  assert.match(dashboard, /onClick=\{\(\) => openScheduleReview\("first"\)\}/);
  assert.match(dashboard, /onClick=\{\(\) => openScheduleReview\("final"\)\}/);
  assert.match(dashboard, /result = await onSaveScheduleChoices\?\.\(/);
  assert.match(dashboard, /result = await onSaveFinalScheduleChoice\?\.\(/);
  assert.doesNotMatch(dashboard, /onClick=\{submitChoices\}|onClick=\{submitFinalChoice\}/);
  assert.match(dashboard, /sameScheduleReviewSelection\(action.review, fresh\)/);
  assert.match(dashboard, /scheduleExpired/);
});

test('meeting support, alerts, cancellation, arrival photo, refund require review', () => {
  for (const type of ['arrival', 'missing_arrival', 'cancel']) {
    assert.match(dashboard, new RegExp(`openSimpleReview\\("${type}"\\)`));
  }
  assert.match(dashboard, /openSimpleReview\("support", "need_help"\)/);
  assert.match(dashboard, /onClick=\{openRefundReview\}/);
  assert.match(dashboard, /open=\{Boolean\(pendingRefund\)\}/);
  assert.match(index, /return submitted;/);
});

test('final feedback must show review after validation and before the submission write', () => {
  assert.match(feedback, /onClick=\{openFeedbackReview\}/);
  assert.match(feedback, /setFeedbackReviewOpen\(true\)/);
  assert.match(feedback, /onConfirm=\{handleSubmit\}/);
  assert.match(feedback, /제출 후 수정할 수 없습니다/);
});

test('dialog traps focus, handles escape, has two distinct confirmation actions and saving state', () => {
  assert.match(dialog, /aria-modal="true"/);
  assert.match(dialog, /event.key === "Escape"/);
  assert.match(dialog, /event.key !== "Tab"/);
  assert.match(dialog, /document.body.style.overflow = "hidden"/);
  assert.match(dialog, /disabled=\{busy\}/);
  assert.match(dialog, /onClick=\{onConfirm\}/);
  assert.match(dialog, /onClick=\{onClose\}/);
});
