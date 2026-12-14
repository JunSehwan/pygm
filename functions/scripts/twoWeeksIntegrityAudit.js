/**
 * Read-only QA check of TwoWeeks application/match references and deposit states.
 * Never writes, repairs or removes documents. Requires a trusted local
 * Firebase Admin application-default credential (NOT a client API key).
 *
 * Run explicitly from the project root: node functions/scripts/twoWeeksIntegrityAudit.js
 */
const CLOSED = new Set([
  'cancelled', 'canceled', 'declined', 'expired', 'proposal_expired',
  'schedule_expired', 'counterpart_expired', 'failed', 'withdrawn',
]);
const ACTIVE = new Set(['proposed', 'mutualAccepted', 'confirmed']);
const SCHEDULE_ACTIVE = new Set(['deposit_pending', 'ready', 'needs_first_choice',
  'waiting_counterpart', 'needs_final_choice', 'place_pending', 'confirmed']);

function inspectTwoWeeksIntegrity(applications = [], matches = []) {
  const apps = new Map(applications.filter(x => x?.id).map(x => [x.id, x]));
  const matchMap = new Map(matches.filter(x => x?.id).map(x => [x.id, x]));
  const issues = [];
  const warn = (type, applicationId, matchId, description) =>
    issues.push({ type, applicationId: applicationId || '', matchId: matchId || '', description });
  const activeLinks = new Map();

  for (const match of matches) {
    if (!match?.id) continue;
    const status = String(match.status || '');
    const active = !CLOSED.has(status) && status !== 'completed' &&
      (ACTIVE.has(status) || SCHEDULE_ACTIVE.has(String(match.scheduleStatus || '')));
    if (!active) continue;
    const participantIds = [match.maleApplicationId, match.femaleApplicationId];
    if (!participantIds[0] || !participantIds[1] || participantIds[0] === participantIds[1]) {
      warn('INVALID_PARTICIPANTS', '', match.id, '진행 중인 매칭의 남녀 참가자 ID가 유효하지 않음');
      continue;
    }
    for (const id of participantIds) {
      activeLinks.set(id, [...(activeLinks.get(id) || []), match.id]);
      const app = apps.get(id);
      if (!app) warn('MISSING_PARTICIPANT', id, match.id, '진행 중 매칭 참가자의 신청서가 없음');
      else if (String(app.currentProposal?.matchId || '') !== match.id) {
        warn('ACTIVE_LINK_MISMATCH', id, match.id, '진행 중 매칭과 신청서 currentProposal이 다름');
      }
    }
  }
  for (const [applicationId, linkedIds] of activeLinks) {
    if (linkedIds.length > 1) warn('MULTIPLE_ACTIVE_MATCHES', applicationId, linkedIds.join(','), '한 신청자가 진행 중인 매칭 여러 건에 포함됨');
  }
  for (const app of applications) {
    if (!app?.id) continue;
    const linkedId = String(app.currentProposal?.matchId || '');
    const match = linkedId ? matchMap.get(linkedId) : null;
    if (linkedId && !match) {
      warn('MISSING_MATCH', app.id, linkedId, '신청서가 존재하지 않는 매칭을 참조함');
    } else if (match && CLOSED.has(String(match.status || ''))) {
      warn('TERMINAL_MATCH_LINK', app.id, linkedId, '취소·거절·종료된 매칭이 현재 소개로 연결돼 있음');
    }
    if (linkedId && app.matchingStatus === 'not_started') {
      warn('WAITING_WITH_CURRENT_MATCH', app.id, linkedId, '매칭 대기 상태인데 현재 소개 참조가 남음');
    }
    const deposit = app.deposit || {};
    const balance = Number(deposit.balance);
    const required = Number(deposit.requiredBalance ?? deposit.amount);
    const waived = deposit.waived === true || deposit.policy === 'waived' || deposit.status === 'waived';
    if (Number.isFinite(balance) && balance < 0) {
      warn('NEGATIVE_BALANCE', app.id, '', '만남 보증금 잔액이 음수');
    }
    if (!waived && deposit.status === 'confirmed' && Number.isFinite(balance) &&
        Number.isFinite(required) && required > 0 && balance < required) {
      warn('CONFIRMED_INSUFFICIENT_BALANCE', app.id, '', '보증금 확인 상태인데 잔액이 기준액 미만');
    }
    if (app.withdrawal?.status === 'completed' && linkedId && match && !CLOSED.has(String(match.status || '')) && match.status !== 'completed') {
      warn('WITHDRAWN_ACTIVE_MATCH', app.id, linkedId, '탈퇴 완료 신청서가 진행 중 매칭에 남아 있음');
    }
  }
  return { applicationCount: applications.length, matchCount: matches.length,
    issues, counts: issues.reduce((tot, {type}) => ({...tot, [type]:(tot[type] || 0)+1}), {}) };
}

async function main() {
  const admin = require('firebase-admin');
  if (!admin.apps.length) admin.initializeApp();
  const db = admin.firestore();
  const maxDocs = 5000;
  const [appSnap, matchSnap] = await Promise.all([
    db.collection('twoweeksApplications').limit(maxDocs + 1).get(),
    db.collection('twoweeksMatches').limit(maxDocs + 1).get(),
  ]);
  if (appSnap.size > maxDocs || matchSnap.size > maxDocs) {
    throw new Error('안전을 위해 최대 5,000건까지만 점검합니다. 범위 지정 후 재실행하세요.');
  }
  const result = inspectTwoWeeksIntegrity(
    appSnap.docs.map(doc => ({id:doc.id, ...doc.data()})),
    matchSnap.docs.map(doc => ({id:doc.id, ...doc.data()})),
  );
  console.log('투윅스 READ ONLY 정합성 점검 (DB 수정/삭제 없음)');
  console.log(JSON.stringify({applications:result.applicationCount, matches:result.matchCount,
    issues:result.issues.length, types:result.counts}, null, 2));
  if (result.issues.length) console.table(result.issues.slice(0, 30));
  if (result.issues.length > 30) console.log(`추가 ${result.issues.length-30}건은 출력 생략`);
  // Issues are review candidates; no automatic changes are made.
}
module.exports = { inspectTwoWeeksIntegrity };
if (require.main === module) {
  main().catch(error => { console.error('[TwoWeeksIntegrityAudit] 점검 실패:', error.message); process.exitCode = 1; });
}
