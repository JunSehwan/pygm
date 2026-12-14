import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareFirstScheduleReview, prepareFinalScheduleReview, sameScheduleReviewSelection } from '../components/TwoWeeksShared/importantActionReview.mjs';

const options = [
  { id: 'f1', dateLabel: '11월 7일', timeLabel: '14:00' },
  { id: 'f2', dateLabel: '11월 8일', timeLabel: '19:00' },
  { id: 'f3', dateLabel: '11월 14일', timeLabel: '14:00' },
];
const places = [
  { placeId: 'c1', area: '강남구', cafeName: '카페 A' },
  { cafeId: 'c2', area: '서초구', cafeName: '카페 B' },
  { id: 'c3', area: '동작구', cafeName: '카페 C' },
];
const first = (patch = {}) => prepareFirstScheduleReview({ selectedTimeIds: ['f1','f2','f3'], options, selectedPlaces: places, ...patch });
const final = (patch = {}) => prepareFinalScheduleReview({ finalTimeId: 'f2', finalPlaceId: 'c3', timeChoices: options, placeChoices: places, ...patch });

test('first schedule review contains exactly the three real selected time and place IDs', () => {
  const preview = first();
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.timeIds, ['f1','f2','f3']);
  assert.deepEqual(preview.placeIds, ['c1','c2','c3']);
  assert.equal(preview.timeChoices[1].timeLabel, '19:00');
  assert.equal(preview.placeChoices[2].cafeName, '카페 C');
});

test('first schedule review rejects missing choices, duplicates and unknown IDs', () => {
  assert.equal(first({ selectedTimeIds: ['f1','f2'] }).ok, false);
  assert.equal(first({ selectedPlaces: places.slice(0, 2) }).ok, false);
  assert.equal(first({ selectedTimeIds: ['f1','f1','f3'] }).ok, false);
  assert.equal(first({ selectedPlaces: [places[0], places[0], places[2]] }).ok, false);
  assert.equal(first({ selectedTimeIds: ['f1','f2','missing'] }).ok, false);
  assert.equal(first({ selectedPlaces: [{}, places[1], places[2]] }).ok, false);
  assert.equal(first({ selectedTimeIds: ['f1','f2','bad/id'] }).ok, false);
  assert.equal(first({ selectedPlaces: [{ placeId: 'bad/id' }, places[1], places[2]] }).ok, false);
});

test('final schedule review contains only a valid proposed time and place', () => {
  const preview = final();
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.timeIds, ['f2']);
  assert.deepEqual(preview.placeIds, ['c3']);
  assert.equal(preview.timeChoice.timeLabel, '19:00');
  assert.equal(preview.placeChoice.cafeName, '카페 C');
  assert.equal(final({ finalTimeId: 'other' }).ok, false);
  assert.equal(final({ finalPlaceId: 'other' }).ok, false);
  assert.equal(final({ finalTimeId: '' }).ok, false);
  assert.equal(final({ finalPlaceId: '' }).ok, false);
  assert.equal(final({ finalPlaceId: 'c/3', placeChoices: [{ placeId: 'c/3' }] }).ok, false);
});

test('confirmation is invalidated if user changes the selection before saving', () => {
  const originalFirst = first();
  assert.equal(sameScheduleReviewSelection(originalFirst, first()), true);
  assert.equal(sameScheduleReviewSelection(originalFirst, first({ selectedTimeIds: ['f3','f1','f2'] })), false);
  assert.equal(sameScheduleReviewSelection(originalFirst, first({ selectedPlaces: [places[1], places[0], places[2]] })), false);
  const originalFinal = final();
  assert.equal(sameScheduleReviewSelection(originalFinal, final()), true);
  assert.equal(sameScheduleReviewSelection(originalFinal, final({ finalPlaceId: 'c1' })), false);
  assert.equal(sameScheduleReviewSelection(originalFirst, originalFinal), false);
  assert.equal(sameScheduleReviewSelection(originalFinal, { ok: false }), false);
});

test('review snapshots do not change when the original selected place is edited', () => {
  const selected = places.map((place) => ({ ...place }));
  const preview = first({ selectedPlaces: selected });
  selected[0].cafeName = 'new name';
  assert.equal(preview.placeChoices[0].cafeName, '카페 A');
});
