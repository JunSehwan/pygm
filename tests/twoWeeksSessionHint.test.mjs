import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasRecentTwoWeeksDashboardSession,
  TWO_WEEKS_DASHBOARD_SESSION_KEY,
  TWO_WEEKS_DASHBOARD_SESSION_TTL_MS,
} from '../components/TwoWeeksShared/dashboardSessionHint.mjs';

const now = Date.parse('2026-11-11T10:00:00Z');
const verifiedSession = { savedAt: now - 1000, profile: { verified: true, phone: '010-1234-5678', method: 'sms_code' } };

test('only an existing, recent OTP verified dashboard session changes the landing CTA', () => {
  assert.equal(hasRecentTwoWeeksDashboardSession(JSON.stringify(verifiedSession), now), true);
  assert.equal(hasRecentTwoWeeksDashboardSession(JSON.stringify({...verifiedSession, profile: { verified: false, phone: '010-1234-5678'}}), now), false);
  assert.equal(hasRecentTwoWeeksDashboardSession(JSON.stringify({...verifiedSession, profile: { verified: true, phone: ''}}), now), false);
});
test('stale, future, invalid and missing sessions do not trigger an existing member shortcut', () => {
  assert.equal(hasRecentTwoWeeksDashboardSession('', now), false);
  assert.equal(hasRecentTwoWeeksDashboardSession('not-json', now), false);
  assert.equal(hasRecentTwoWeeksDashboardSession(JSON.stringify({...verifiedSession,savedAt:now+1}), now), false);
  assert.equal(hasRecentTwoWeeksDashboardSession(JSON.stringify({...verifiedSession,savedAt:now - TWO_WEEKS_DASHBOARD_SESSION_TTL_MS}), now), false);
  assert.equal(hasRecentTwoWeeksDashboardSession(JSON.stringify({...verifiedSession,savedAt:0}), now), false);
});
test('session key matches the existing proposal dashboard key', () => {
  assert.equal(TWO_WEEKS_DASHBOARD_SESSION_KEY, 'twoweeks_proposal_verified_session_v1');
});
