const KEY = "twoweeks_utm_attribution_v1";
const FIELDS = ["source", "medium", "campaign", "content", "term"];
export function sanitizeUtm(input = {}) {
  return Object.fromEntries(FIELDS.flatMap(key => typeof input?.[key] === "string" && input[key].trim()
    ? [[key, input[key].trim().replace(/[\u0000-\u001f<>]/g, "").slice(0, 160)]] : []));
}
export function readTwoWeeksUtm() {
  if (typeof window === "undefined") return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || "{}");
    return { first: sanitizeUtm(saved.first), last: sanitizeUtm(saved.last) };
  } catch { return {}; }
}
export function captureTwoWeeksUtm(search = "") {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(search || window.location.search);
  const current = sanitizeUtm(Object.fromEntries(FIELDS.map(key => [key, params.get(`utm_${key}`)])));
  const previous = readTwoWeeksUtm();
  if (!Object.keys(current).length) return previous;
  const next = { first: Object.keys(previous.first || {}).length ? previous.first : current, last: current };
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Storage restrictions do not block registration. */ }
  return next;
}
