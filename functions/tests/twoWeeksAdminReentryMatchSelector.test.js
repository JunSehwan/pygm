const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const helperFile = path.join(__dirname, '../../components/TwoWeeksAdmin/reentryMatchSelector.mjs');
const helper = import(pathToFileURL(helperFile).href);
const male = 'm1';
const female = 'f1';
const other = 'f2';
const match = (id, status, createdAt, femaleId = female) => ({
  id, status, createdAt, maleApplicationId: male, femaleApplicationId: femaleId,
});

test('selects currentProposal match even when an older completed match ID exists', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, matchingStatus: 'declined',
    currentProposal: { matchId: 'recent', response: 'declined' }, lastCompletedMatchId: 'old' }, [
    match('recent', 'declined', '2026-11-09T03:00:00Z'), match('old', 'completed', '2026-10-01T03:00:00Z'),
  ]);
  assert.equal(result.match?.id, 'recent');
  assert.equal(result.warning, '');
});

test('never selects oldest via reversed recent-first list', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, matchingStatus: 'declined' }, [
    match('recent', 'declined', '2026-11-09T03:00:00Z'), match('old', 'completed', '2026-10-01T03:00:00Z'),
  ]);
  assert.equal(result.match?.id, 'recent');
});

test('prefers newest match over old lastCompletedMatchId when no currentProposal link', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, lastCompletedMatchId: 'old' }, [
    match('old', 'completed', '2026-10-01T03:00:00Z'), match('new', 'declined', '2026-11-09T03:00:00Z'),
  ]);
  assert.equal(result.match?.id, 'new');
});

test('blocks reentry rather than substituting a different record if current link is missing', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, currentProposal: { matchId: 'unavailable' } }, [
    match('old', 'declined', '2026-11-07T03:00:00Z'),
  ]);
  assert.equal(result.match, null);
  assert.match(result.warning, /현재 소개 ID/);
});

test('blocks reentry if current linked match is not terminal', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, currentProposal: { matchId: 'active' } }, [
    match('active', 'proposed', '2026-11-09T03:00:00Z'),
  ]);
  assert.equal(result.match, null);
  assert.match(result.warning, /종료되지/);
});

test('blocks reentry if another active match exists', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, currentProposal: { matchId: 'old' } }, [
    match('old', 'declined', '2026-10-01T03:00:00Z'), match('new', 'proposed', '2026-11-09T03:00:00Z'),
  ]);
  assert.equal(result.match, null);
  assert.match(result.warning, /진행 중/);
});

test('uses proposalStatus as fallback terminal status in existing records', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, currentProposal: { matchId: 'm' } }, [
    { ...match('m', 'proposed', '2026-11-09T03:00:00Z'), proposalStatus: 'declined' },
  ]);
  assert.equal(result.match?.id, 'm');
});

test('refuses unrelated match IDs even if both are ended', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female, currentProposal: { matchId: 'other' } }, [
    match('other', 'declined', '2026-11-09T03:00:00Z', other),
    match('own', 'declined', '2026-11-08T03:00:00Z'),
  ]);
  assert.equal(result.match, null);
});

test('returns warning if no closed match exists', async () => {
  const { resolveClosedMatchForReentry } = await helper;
  const result = resolveClosedMatchForReentry({ id: female }, []);
  assert.equal(result.match, null);
  assert.match(result.warning, /종료된 매칭/);
});
