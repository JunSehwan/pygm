const {normalizeCompanyName} = require('./twoWeeksCompanyPolicy');
function privateNames(app = {}) {
  const names = [app.identity?.organizationName, app.identity?.schoolName];
  const company = normalizeCompanyName(app.identity?.organizationName);
  if (company === '네이버') names.push('NAVER', '네이버');
  if (company === '카카오') names.push('Kakao', '카카오');
  names.push(app.companyMatching?.standardName);
  names.push(...(Array.isArray(app.companyMatching?.aliases)?app.companyMatching.aliases:[]));
  return [...new Set(names.map(x => String(x || '').trim()).filter(x => x.length >= 2))];
}
function redactText(value, apps = []) {
  let text = String(value || '');
  for (const name of apps.flatMap(privateNames)) {
    const parts = String(name).normalize('NFKC').replace(/\(주\)|㈜|주식회사/g,'').replace(/\s/g,'');
    if (parts.length < 2) continue;
    const pattern = [...parts].map(c => c.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s*');
    text = text.replace(new RegExp(pattern, 'gi'), '[비공개]');
  }
  return text.replace(/(?:https?:\/\/|www\.)\S+|@[a-z0-9_.]+|01[016789][ -]?\d{3,4}[ -]?\d{4}/gi, '[비공개]');
}
function publicPhoto(photo) {
  const url = typeof photo === 'string' ? photo : photo?.url || photo?.downloadURL || photo?.originalUrl;
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) return null;
  return {url:url.trim(), name:'프로필 사진', proposalVisible:true, originalRedacted:false};
}
function publicProfilePhotos(identity = {}) {
  return [identity.representativePhoto, ...(Array.isArray(identity.additionalPhotos) ? identity.additionalPhotos : [])]
    .map(publicPhoto).filter(Boolean).slice(0,5);
}
function proposalProfileIssue(app = {}) {
  if (!publicProfilePhotos(app.identity || {}).length) return '소개에 표시할 프로필 사진 확인 필요';
  if (!(app.basic?.nickname || app.basic?.birthYear || app.basic?.age || app.identity?.jobCategory || app.identity?.educationLevel)) {
    return '소개에 표시할 프로필 정보 확인 필요';
  }
  return '';
}
function sanitizePublicCandidate(candidate = {}, sources = [candidate]) {
  const value = {...candidate, basic:{...(candidate.basic || {})}, identity:{...(candidate.identity || {})},
    disclosure:{...(candidate.disclosure || {}), organizationNeverVisible:true, profilePrivacyVersion:'private_org_v1'}};
  value.identity.schoolName = '';
  value.identity.organizationName = '';
  value.identity.verificationDocument = null;
  value.basic.introduction = redactText(value.basic.introduction, sources);
  value.basic.nickname = redactText(value.basic.nickname, sources);
  delete value.basic.birthDate;
  value.profileTraits={mbti:redactText(candidate.profileTraits?.mbti || '',sources),interests:(Array.isArray(candidate.profileTraits?.interests)?candidate.profileTraits.interests:[]).slice(0,10).map(x=>redactText(x,sources))};
  const photos = publicProfilePhotos(value.identity);
  value.identity.representativePhoto = photos[0] || null;
  value.identity.additionalPhotos = photos.slice(1,5);
  const basicAllowed=['gender','nickname','birthYear','age','ageType','activityAreas','preferredArea','availableTimeSlots','height','introduction','maritalStatus'];
  for(const key of Object.keys(value.basic))if(!basicAllowed.includes(key))delete value.basic[key];
  const preferenceKeys=['marriagePlan','childrenPlan','religion','religionPreference','smoking','smokingPreference','drinkingFrequency'];
  const preferences=candidate.matchingPreferences || {};
  value.matchingPreferences=Object.fromEntries(preferenceKeys.filter(key=>key in preferences).map(key=>[key,redactText(preferences[key],sources)]));
  const religionConsented=sources.some(source=>source.consents?.religionSensitive===true);
  value.disclosure.religionConsentVerified=religionConsented;
  if(!religionConsented){value.matchingPreferences.religion='';value.matchingPreferences.religionPreference='';}

  // An allowlist prevents newly added private fields from leaking in snapshots.
  const allowed = ['id','roundId','roundLabel','status','reviewStatus','matchingStatus','photoRevealStatus','basic','identity','profileTraits','matchingPreferences','disclosure'];
  for (const key of Object.keys(value)) if (!allowed.includes(key)) delete value[key];
  for (const key of Object.keys(value.identity)) if (!['jobCategory','companyScale','educationLevel','schoolName','organizationName','verificationDocument','representativePhoto','additionalPhotos'].includes(key)) delete value.identity[key];
  return value;
}
module.exports = {privateNames, redactText, sanitizePublicCandidate, publicProfilePhotos, proposalProfileIssue};
