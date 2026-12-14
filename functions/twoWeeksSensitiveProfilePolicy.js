// A religion answer may reveal belief. Never persist it from registration
// without a separate explicit consent, regardless of what the client sends.
const RELIGIONS = new Set(['none', 'christian', 'catholic', 'buddhist', 'other']);
const PREFERENCES = new Set(['same_only', 'respect_any', 'no_matter', 'low_activity']);
function sanitizeReligionPreferences(preferences = {}, consents = {}) {
  if (consents?.religionSensitive !== true) return { religion: '', religionPreference: '' };
  const religion = String(preferences?.religion || '').trim();
  const religionPreference = String(preferences?.religionPreference || '').trim();
  return {
    religion: RELIGIONS.has(religion) ? religion : '',
    religionPreference: PREFERENCES.has(religionPreference) ? religionPreference : '',
  };
}
module.exports = {sanitizeReligionPreferences};
