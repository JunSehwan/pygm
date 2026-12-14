// Read-only matching recency derived from existing match documents.
// Missing dates are never replaced by updatedAt (unrelated admin edits).
export function matchingDateMs(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  const n = typeof value === 'number' ? value : Date.parse(String(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function buildMatchingWaitSummaries(applications = [], matches = [], nowMs = Date.now()) {
  const indexed = new Map();
  for (const match of matches || []) {
    if (!match || !match.id) continue;
    const at = matchingDateMs(match.createdAt) || matchingDateMs(match.createdAtClient) || matchingDateMs(match.proposedAtClient);
    const memberIds = new Set([match.maleApplicationId, match.femaleApplicationId].filter(Boolean));
    for (const id of memberIds) {
      const current = indexed.get(id) || { count: 0, lastMs: 0 };
      current.count += 1;
      current.lastMs = Math.max(current.lastMs, at);
      indexed.set(id, current);
    }
  }
  const result = new Map();
  const days = (time) => Math.max(0, Math.floor((nowMs - time) / 86400000));
  for (const app of applications || []) {
    if (!app?.id) continue;
    const intro = indexed.get(app.id);
    if (intro?.count) {
      result.set(app.id, {count:intro.count, lastMs:intro.lastMs,
        label:intro.lastMs ? `마지막 소개 ${days(intro.lastMs)}일 전 · 누적 ${intro.count}회` : `소개 ${intro.count}회 · 날짜 확인 필요`});
    } else {
      const joined = matchingDateMs(app.submittedAt) || matchingDateMs(app.createdAt) || matchingDateMs(app.completedAtClient);
      result.set(app.id, {count:0, lastMs:0,
        label: joined ? `가입 ${days(joined)}일 경과 · 소개 이력 없음` : '소개 이력 없음'});
    }
  }
  return result;
}
