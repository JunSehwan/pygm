"use strict";
const crypto = require("crypto");
const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { isAdminUid } = require("./twoWeeksCallerAuth");
if (!admin.apps.length) admin.initializeApp();
const COLLECTION = "twoweeksRegionDemand";
const REGION = "asia-northeast3";
const PROVINCES = new Set("서울 경기 인천 부산 대구 대전 광주 울산 세종 강원 충북 충남 전북 전남 경북 경남 제주".split(" "));
const sha = value => crypto.createHash("sha256").update(value).digest("hex");
function safeAreas(data) {
  const areas = data?.areas;
  if (!Array.isArray(areas) || !areas.length || areas.length > 3) throw new HttpsError("invalid-argument", "희망지역은 1~3곳 선택해주세요.");
  const out = []; const unique = new Set();
  for (const row of areas) {
    const province = String(row?.province || "").trim();
    const district = String(row?.district || "").trim();
    if (!PROVINCES.has(province) || !/^[가-힣a-zA-Z0-9()\s·.-]{2,40}$/.test(district)) throw new HttpsError("invalid-argument", "지역 선택을 확인해주세요.");
    const key = `${province}:${district}`;
    if (unique.has(key)) throw new HttpsError("invalid-argument", "같은 지역은 중복할 수 없어요.");
    unique.add(key); out.push({ province, district });
  }
  return out;
}
exports.submitTwoWeeksRegionDemand = onCall({ region:REGION, maxInstances:4 }, async request => {
  const areas = safeAreas(request.data);
  const token = String(request.data?.clientToken || "");
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(token)) throw new HttpsError("invalid-argument", "접수 정보를 확인해주세요. 새로고침 후 다시 시도해주세요.");
  const today = new Date().toISOString().slice(0,10);
  const rawIp = String(request.rawRequest?.ip || request.rawRequest?.headers?.["x-forwarded-for"] || "unknown").slice(0,150);
  const ua = String(request.rawRequest?.headers?.["user-agent"] || "").slice(0,250);
  const id = sha(`${today}|${rawIp}|${ua}|${token}`);
  const db = admin.firestore();
  const doc = db.collection(COLLECTION).doc(id);
  const throttleDoc = db.collection("twoweeksRegionDemandLimits").doc(sha(`${today}|${rawIp}`));
  await db.runTransaction(async tx => {
    const [prior, countSnap] = await Promise.all([tx.get(doc),tx.get(throttleDoc)]);
    if (prior.exists) throw new HttpsError("already-exists", "오늘은 이미 의견을 보내셨어요. 감사합니다!");
    if (Number(countSnap.data()?.count || 0) >= 10) throw new HttpsError("resource-exhausted", "오늘의 응답 수가 많아요. 내일 다시 참여해주세요.");
    tx.create(doc, { areas, submittedAt:admin.firestore.FieldValue.serverTimestamp(), date:today });
    tx.set(throttleDoc, {count:Number(countSnap.data()?.count || 0)+1,date:today}, {merge:true});
  });
  return {ok:true};
});
exports.listTwoWeeksRegionDemandAdmin = onCall({region:REGION}, async request => {
  if (!request.auth?.uid || !(await isAdminUid(request.auth.uid))) throw new HttpsError("permission-denied", "관리자만 조회할 수 있어요.");
  const snap = await admin.firestore().collection(COLLECTION).orderBy("submittedAt","desc").limit(1000).get();
  const totals = {}; const districts = {}; const daily = {};
  snap.docs.forEach(d => { const data=d.data(); const date=String(data.date||"");daily[date]=(daily[date]||0)+1; (data.areas||[]).forEach(a=>{totals[a.province]=(totals[a.province]||0)+1;const k=`${a.province} ${a.district}`;districts[k]=(districts[k]||0)+1;}); });
  return { responses:snap.size, limited:snap.size===1000, byProvince:Object.entries(totals).sort((a,b)=>b[1]-a[1]), byDistrict:Object.entries(districts).sort((a,b)=>b[1]-a[1]).slice(0,100), byDate:Object.entries(daily).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,30) };
});
exports._private = {safeAreas};
