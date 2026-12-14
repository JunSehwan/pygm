const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const code = fs.readFileSync(path.join(__dirname, '../components/TwoWeeksProposal/partnerProfileAccess.js'), 'utf8');
const fn = new Function(code.replace('export function', 'function') + '\nreturn canOpenSchedulePartnerProfile;')();
const base = { activeSection: 'intro', phase: 'schedule_action', matchId: 'new-match', currentMatchId: 'new-match', hasCandidate: true, scheduleOpen: true };
test('view while scheduling, confirmed, and on the meeting day', () => {
  for (const phase of ['schedule_action', 'schedule_wait', 'confirmed', 'meeting_tomorrow', 'meeting_soon', 'meeting_day']) assert.equal(fn({...base,phase}),true,phase);
  assert.equal(fn({...base,phase:'mutual',scheduleOpen:false}),true);
});
test('no modal for old matches, missing candidate, ended, or outside intro', () => {
  for (const change of [
    {matchId:'old-match'}, {currentMatchId:''}, {hasCandidate:false},
    {activeSection:'my'}, {activeSection:'home'}, {phase:'candidate'},
    {phase:'ended'}, {phase:'result'}, {phase:'waiting'},
    {scheduleOpen:false},
  ]) assert.equal(fn({...base,...change}),false,JSON.stringify(change));
});
