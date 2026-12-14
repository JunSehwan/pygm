const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
function loadRules() {
  const source = fs.readFileSync(path.join(root, 'components/TwoWeeksShared/registrationRules.js'), 'utf8');
  const code = source.replace(/export (const|function) /g, '$1 ');
  const ctx = vm.createContext({Date, Array, Number, String, Math});
  vm.runInContext(`${code}\nthis.eligibleBirthYears=eligibleBirthYears;this.birthYearError=birthYearError;this.introCharacterCount=introCharacterCount`,ctx);
  return ctx;
}
test('male 1987~1999 options inclusive', () => {
 const {eligibleBirthYears,birthYearError}=loadRules();
 const years=eligibleBirthYears('male',2026);
 assert.equal(years[0],1999);assert.equal(years[years.length-1],1987);
 assert.equal(birthYearError('male',1998,2026),'');
 assert.match(birthYearError('male',1985,2026),/1987/);
 assert.match(birthYearError('male',2000,2026),/1999/);
});
test('adult women available independent of male cohort',()=>{
 const {eligibleBirthYears,birthYearError}=loadRules();
 assert.equal(eligibleBirthYears('female',2026)[0],2008);
 assert.equal(birthYearError('female',1982,2026),'');
 assert.equal(birthYearError('female',1990,2026),'');
 assert.ok(birthYearError('female',2010,2026));
});
test('intro codepoint counting supports Korean text',()=>{
 const {introCharacterCount}=loadRules();
 assert.equal(introCharacterCount('  반갑습니다.  '),6);
 assert.equal(introCharacterCount('안녕하세요 😀'),7);
});
test('landing references pricing module and new review-only cafe candidates remain paused',()=>{
 const landing=fs.readFileSync(path.join(root,'components/TwoWeeksLanding/ConversionLanding.js'),'utf8');
 const admin=fs.readFileSync(path.join(root,'components/TwoWeeksAdmin/adminService.js'),'utf8');
 assert.match(landing,/CostsAndTrust/);
 assert.match(landing,/constants\/pricing/);
 assert.match(admin,/index < 15 \? "active" : "paused"/);
});
