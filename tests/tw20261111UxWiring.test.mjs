import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
test('dashboard service home is labelled clearly, without changing its route', () => {
  const header = read('components/TwoWeeksProposal/ProposalHeader.js');
  assert.match(header, /TWOWEEKS_LANDING_PATH/);
  assert.match(header, />서비스 홈<\/Link>/);
});
test('landing uses verified dashboard session as a navigation hint, not account authorization', () => {
  const navigation = read('components/TwoWeeksLanding/NavBar.js');
  const hero = read('components/TwoWeeksLanding/ConversionLanding.js');
  const applyLink = read('components/TwoWeeksLanding/ApplyLink.js');
  assert.match(hero, /<ApplyLink /);
  const register = read('components/TwoWeeksRegister/index.js');
  for (const source of [navigation, applyLink, register]) assert.match(source, /useTwoWeeksDashboardSessionHint/);
  assert.match(register, /checkExistingTwoWeeksApplication/);
});
test('proposal response status is acknowledged only after the server call', () => {
  const source = read('components/TwoWeeksProposal/index.js');
  const handler = source.slice(source.indexOf('const handleRespond = async'), source.indexOf('const handleSaveScheduleChoices ='));
  assert.ok(handler.indexOf('await saveProposalResponse(') < handler.indexOf('toast.success('));
  assert.match(handler, /response saved, dashboard refresh unavailable/);
});
test('profile photos preserve aspect ratio, support expansion, and keep the upload preview consistent', () => {
  const dashboard = read('components/TwoWeeksProposal/ProposalDashboard.js');
  const gallery = read('components/TwoWeeksProposal/PhotoGallery.js');
  const upload = read('components/TwoWeeksRegister/PhotoUploadGrid.js');
  assert.match(dashboard, /ProfilePhotoLightbox photos=\{safePhotos\}/);
  assert.match(dashboard, /cursor-zoom-in object-contain/);
  assert.match(gallery, /ProfilePhotoLightbox photos=\{safePhotos\}/);
  assert.match(upload, /h-full w-full object-contain/);
});
