// The same compact, customer-visible explanation is used in both proposal and
// partner-profile views. Never infer a compatibility claim from admin rankings.
const TOPICS = [
  { topic: "age", pattern: /나이|연령|출생/ },
  { topic: "location", pattern: /지역|생활권|거리|거주|동네|동선|근처/ },
  { topic: "time", pattern: /시간|일정|주말|요일|금요일|토요일|일요일|평일/ },
  { topic: "interest", pattern: /관심사|취미|공통 소재|대화 소재|취향/ },
  { topic: "values", pattern: /결혼|자녀|가치관/ },
  { topic: "lifestyle", pattern: /흡연|음주|생활 습관|생활습관/ },
];

function topicsFor(text = "") {
  return TOPICS.filter(({ pattern }) => pattern.test(text)).map(({ topic }) => topic);
}

const SENSITIVE_OR_CONTACT = /종교|기독교|천주교|불교|무교|가톨릭|https?:\/\/|www\.|@[\w.-]+|01[016789][ -]?\d{3,4}[ -]?\d{4}/i;

export function getCustomerMatchingReasons(score = {}) {
  // Historical snapshots may contain fields that should no longer be shown.
  const rawNote = String(score?.operatorNote || "").trim();
  const note = SENSITIVE_OR_CONTACT.test(rawNote) ? "" : rawNote;
  const result = note ? [note] : [];
  const reasons = Array.isArray(score?.reasons) ? score.reasons.filter((value) => typeof value === "string") : [];
  const usedTopics = new Set(note ? topicsFor(note) : []);
  for (const reason of reasons) {
    const text = reason.trim();
    if (!text || SENSITIVE_OR_CONTACT.test(text) || result.includes(text) || result.length >= 3) continue;
    const matchedTopics = topicsFor(text);
    // A manager may already have explained an area or preference: avoid echoing it.
    if (matchedTopics.length && matchedTopics.some((topic) => usedTopics.has(topic))) continue;
    result.push(text);
    matchedTopics.forEach((topic) => usedTopics.add(topic));
  }
  return result;
}
