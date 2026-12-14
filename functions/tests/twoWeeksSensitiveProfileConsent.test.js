const test = require('node:test');
const assert = require('node:assert/strict');
const {sanitizeReligionPreferences} = require('../twoWeeksSensitiveProfilePolicy');
test('ordinary consent is insufficient to persist religious beliefs', () => {
  const fields = {religion:'buddhist',religionPreference:'same_only'};
  assert.deepEqual(sanitizeReligionPreferences(fields, {privacy:true}), {religion:'',religionPreference:''});
  assert.deepEqual(sanitizeReligionPreferences(fields, {}), {religion:'',religionPreference:''});
  assert.deepEqual(sanitizeReligionPreferences(fields, {religionSensitive:'true'}), {religion:'',religionPreference:''});
});
test('separate consent permits only approved religious fields', () => {
  const consent = {religionSensitive:true};
  assert.deepEqual(sanitizeReligionPreferences({religion:'buddhist',religionPreference:'same_only'}, consent),
    {religion:'buddhist',religionPreference:'same_only'});
  assert.deepEqual(sanitizeReligionPreferences({religion:'admin_only',religionPreference:'other'}, consent),
    {religion:'',religionPreference:''});
});
test('undefined and null sensitive data are safely omitted', () => {
  assert.deepEqual(sanitizeReligionPreferences(null, null), {religion:'',religionPreference:''});
  assert.deepEqual(sanitizeReligionPreferences({religion:null}, {religionSensitive:true}), {religion:'',religionPreference:''});
});
