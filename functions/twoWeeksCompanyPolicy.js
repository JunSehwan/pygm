// Pure policy shared by the administrator UI and the authoritative match writer.
const KNOWN_ALIASES = Object.freeze({naver: '네이버', 네이버: '네이버', kakao: '카카오', 카카오: '카카오'});
function normalizeCompanyName(value = '') {
  const key = String(value || '').normalize('NFKC').toLowerCase().trim()
    .replace(/\(\s*주\s*\)|㈜|주식회사|유한회사|합자회사|합명회사|사단법인|재단법인|의료법인|학교법인/g, '')
    .replace(/[^a-z0-9가-힣]/g, '');
  return Object.hasOwn(KNOWN_ALIASES, key) ? KNOWN_ALIASES[key] : key;
}
const NON_COMPANY_INPUTS = new Set(['없음', '해당없음', '미입력', '비공개', '회사원', '공무원', '프리랜서', '개인사업자', '중견기업', '대기업', '중소기업', '무직']);
function isCompanyPlaceholder(key) { return NON_COMPANY_INPUTS.has(key); }
function companyInput(app = {}) { return String(app.identity?.organizationName || '').trim(); }
function resolveCompany(app = {}, alias = null) {
  const key = normalizeCompanyName(companyInput(app));
  const review = app.companyMatching || {};
  if (review.inputKey === key && review.status === 'not_applicable') return {status:'not_applicable', key:'', companyId:''};
  if (!key) return {status:'missing', key:'', companyId:''};
  // A generic job or a withheld name cannot establish a shared employer.
  // A documented per-member decision still identifies their actual legal entity.
  if (isCompanyPlaceholder(key)) {
    if (review.inputKey === key && review.status === 'confirmed' && review.companyId &&
        review.standardName && !isCompanyPlaceholder(normalizeCompanyName(review.standardName))) {
      return {status:'confirmed', key:'', companyId:review.companyId};
    }
    return {status:'pending', key:'', companyId:''};
  }
  if (review.inputKey === key && review.status === 'pending' && (review.reviewedByUid || review.reviewedAtClient)) return {status:'pending', key, companyId:''};
  if (review.inputKey === key && review.status === 'confirmed' && review.companyId) {
    return {status:'confirmed', key, companyId:review.companyId};
  }
  if (alias?.companyId && alias.status === 'confirmed') return {status:'confirmed', key, companyId:alias.companyId};
  return {status:review.inputKey === key && review.status === 'pending' ? 'pending' : 'unconfirmed', key, companyId:''};
}
// Shared words produce an operator warning, never a merged company record.
const COMMON_COMPANY_WORDS = new Set(['한국', '대한', '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종',
  '경기', '강원', '제주', '법인', '그룹', '전자', '산업', '기술', '정보', '서비스', '시스템', '코리아',
  'company', 'corporation', 'corp', 'co', 'ltd', 'inc', 'group', 'korea', 'tech', 'services']);
function companyNamesOverlap(left, right) {
  const a = normalizeCompanyName(left), b = normalizeCompanyName(right);
  if (!a || !b) return false;
  const meaningful = value => value.length >= (/^[a-z0-9]+$/.test(value) ? 3 : 2) && !COMMON_COMPANY_WORDS.has(value);
  if ((a.includes(b) && meaningful(b)) || (b.includes(a) && meaningful(a))) return true;
  const tokens = value => String(value || '').split(/[\s()（）,./&_-]+/).map(normalizeCompanyName).filter(meaningful);
  const rightTokens = new Set(tokens(right));
  if (tokens(left).some(word => rightTokens.has(word))) return true;
  let prefix = '';
  for (let index = 0; index < Math.min(a.length, b.length) && a[index] === b[index]; index++) prefix += a[index];
  return meaningful(prefix);
}
function companyPairDecision(left = {}, right = {}, aliases = {}) {
  const a = resolveCompany(left, aliases[normalizeCompanyName(companyInput(left))]);
  const b = resolveCompany(right, aliases[normalizeCompanyName(companyInput(right))]);
  const result = {blocked:false, requiresConfirmation:false, code:'', message:'', left:a, right:b};
  // A recorded separate legal entity takes precedence over similar display names.
  if (a.status === 'not_applicable' || b.status === 'not_applicable') return result;
  if (a.companyId && b.companyId && a.companyId !== b.companyId) return result;
  const nameA = a.companyId ? left.companyMatching?.standardName || aliases[normalizeCompanyName(companyInput(left))]?.standardName || companyInput(left) : companyInput(left);
  const nameB = b.companyId ? right.companyMatching?.standardName || aliases[normalizeCompanyName(companyInput(right))]?.standardName || companyInput(right) : companyInput(right);
  const keyA = a.key || (a.companyId ? normalizeCompanyName(nameA) : '');
  const keyB = b.key || (b.companyId ? normalizeCompanyName(nameB) : '');
  if ((a.companyId && a.companyId === b.companyId) || (keyA && keyA === keyB) ||
      (keyA && keyB && normalizeCompanyName(nameA) === normalizeCompanyName(nameB))) {
    return {...result, blocked:true, code:'SAME_COMPANY', message:'동일 회사 재직자는 매칭할 수 없습니다.'};
  }
  const explicitlyPending = (app, resolved) => resolved.status === 'pending' &&
    Boolean(app.companyMatching?.reviewedByUid || app.companyMatching?.reviewedAtClient);
  let code = '', message = '';
  if (!keyA || !keyB || explicitlyPending(left, a) || explicitlyPending(right, b)) {
    code = 'COMPANY_REVIEW_REQUIRED';
    message = '회사 정보가 부족하거나 확인 보류 상태입니다. 자료를 확인한 뒤 이번 조합을 제안할지 결정해주세요.';
  } else if (companyNamesOverlap(nameA, nameB)) {
    code = 'COMPANY_NAME_SIMILAR';
    message = '회사명에 겹치는 표현이 있습니다. 서로 다른 법인인지 확인한 뒤 이번 조합을 제안해주세요.';
  }
  if (!code) return result;
  // Bound an acknowledgement to this pair's current input and operator decisions.
  // This value is only exchanged with the authorized administrator.
  const confirmationKey = JSON.stringify([left.id || '', right.id || '', companyInput(left), companyInput(right),
    nameA, nameB, a, b]);
  return {...result, requiresConfirmation:true, code, message, confirmationKey};
}
function isSafetyHeld(app = {}, now = Date.now()) {
  const hold = app.safetyHold || {};
  return hold.active === true && (!hold.untilMs || Number(hold.untilMs) > now);
}
module.exports = {normalizeCompanyName, isCompanyPlaceholder, companyInput, resolveCompany, companyPairDecision, isSafetyHeld};
