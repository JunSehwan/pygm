const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const crypto = require("crypto");
const { isAdminUid } = require("./twoWeeksCallerAuth");
const { TWO_WEEKS_TEST_PHONES, isReservedTwoWeeksTestPhone } = require("./twoWeeksTestAuth");
const { getPhone, classifyTestApplication, isSafeTestApplication, isArchivedOwnerMatch, isProtectedOwnerApplication } = require("./twoWeeksTestResetEligibility");

if (!admin.apps.length) admin.initializeApp();
const MAX_APPS = 16;
const MAX_DOCS = 160;
const REFUND_COLLECTIONS = ["twoweeksDepositRefundPrivate", "twoweeksWithdrawalPrivate", "twoweeksWithdrawalLogs"];
const ONLY_TEST = "예약된 테스트번호와 QA 인증 표시를 확인할 수 없거나 환급·차감 기록이 있어 초기화할 수 없습니다.";
const db = () => admin.firestore();
const fieldDelete = () => admin.firestore.FieldValue.delete();

function ensureNoMoney(row = {}, mode = "registration") {
  const deposit = row.deposit || {};
  const amounts = [deposit.balance, deposit.totalDeposited, deposit.totalDeducted, deposit.refundAmount, deposit.totalRefunded];
  // Matching-only QA cleanup preserves the deposit ledger as-is.
  const verifiedQa = isReservedTwoWeeksTestPhone(getPhone(row)) && isSafeTestApplication(row, "matching");
  const refundOrDeduction = [deposit.totalDeducted, deposit.refundAmount, deposit.totalRefunded]
    .some((value) => Number(value || 0) !== 0);
  if (refundOrDeduction || (amounts.some((value) => Number(value || 0) !== 0) && !(mode === "matching" && verifiedQa))) {
    throw new HttpsError("failed-precondition", ONLY_TEST);
  }
  if (deposit.refundRequest?.status || row.withdrawal?.status || row.status === "withdrawn") {
    throw new HttpsError("failed-precondition", "환불 또는 탈퇴 이력이 있는 테스트 신청서는 자동 초기화하지 않습니다.");
  }
}
function requireAllTestParticipants(match, selectedIds) {
  if (!selectedIds.has(String(match.maleApplicationId || "")) ||
      !selectedIds.has(String(match.femaleApplicationId || ""))) {
    throw new HttpsError("failed-precondition", "다른 계정과 연결된 매칭은 초기화할 수 없습니다. 관련 테스트 번호 전체를 선택하거나 기록을 확인해주세요.");
  }
}
function collectStoragePaths(node, prefix, collected = new Set(), depth = 0) {
  if (!node || typeof node !== "object" || depth > 8) return collected;
  if (Array.isArray(node)) { node.forEach((value) => collectStoragePaths(value, prefix, collected, depth + 1)); return collected; }
  const path = String(node.path || "");
  if (path.startsWith(prefix) && !path.includes("..")) collected.add(path);
  Object.values(node).forEach((value) => collectStoragePaths(value, prefix, collected, depth + 1));
  return collected;
}
function distinctDocuments(snapshots = []) {
  return [...new Map(snapshots.flatMap((snap) => snap.docs || []).map((snap) => [snap.ref.path, snap])).values()];
}

async function discover(mode, phone) {
  const store = db();
  // Old QA documents often lack `testMode`, or only store a formatted phone.
  // Query all known shapes without pulling all ordinary members into the reset.
  const phones = [...TWO_WEEKS_TEST_PHONES];
  const formatted = phones.map((number) => `${number.slice(0, 3)}-${number.slice(3, 7)}-${number.slice(7)}`);
  const queries = [
    store.collection("twoweeksApplications").where("testMode", "==", true),
    store.collection("twoweeksApplications").where("basic.phoneNormalized", "in", phones),
    store.collection("twoweeksApplications").where("basic.phone", "in", [...phones, ...formatted]),
    store.collection("twoweeksApplications").where("phoneIdentityVerification.phone", "in", [...phones, ...formatted]),
  ];
  const snapshots = await Promise.all(queries.map((query) => query.limit(MAX_DOCS + 1).get()));
  if (snapshots.some((snap) => snap.size > MAX_DOCS)) throw new HttpsError("resource-exhausted", "검색 대상이 너무 많아 테스트 초기화를 중단했습니다.");
  const discovered = distinctDocuments(snapshots)
    .filter((doc) => isReservedTwoWeeksTestPhone(getPhone(doc.data() || {})))
    .filter((doc) => phone === "all" || getPhone(doc.data()) === phone);
  if (discovered.length > MAX_APPS) throw new HttpsError("resource-exhausted", "테스트 번호 신청서가 너무 많습니다. 관리자에게 문의해주세요.");
  const applications = discovered.filter((doc) => isSafeTestApplication(doc.data() || {}, mode));
  const skipped = discovered.filter((doc) => !isSafeTestApplication(doc.data() || {}, mode))
    .map((doc) => ({ phone: getPhone(doc.data()), reason: classifyTestApplication(doc.data() || {}, mode).reason }));
  const legacy = applications.filter((doc) => classifyTestApplication(doc.data() || {}, mode).legacy).map((doc) => getPhone(doc.data()));
  const ids = new Set(applications.map((doc) => doc.id));
  if (!ids.size) return { applications, skipped, legacy, discoveredPhones: discovered.map((doc) => getPhone(doc.data())), matches: [], preservedOwnerMatches: [], preservedResponses: [], protectedOwners: [], responses: [], ancillary: [], stored: [], sessions: [] };

  const discoveredMatches = distinctDocuments((await Promise.all([...ids].flatMap((id) => [
    store.collection("twoweeksMatches").where("maleApplicationId", "==", id).limit(MAX_DOCS).get(),
    store.collection("twoweeksMatches").where("femaleApplicationId", "==", id).limit(MAX_DOCS).get(),
  ]))));
  // 매칭 초기화는 QA 신청서의 현재 상태만 정리합니다. 과거에 다른 회원과
  // 연결된 "종료 매칭"은 상대가 누구든 기록 자체를 보존합니다.
  // 단, 아직 제안·일정·만남이 진행 중인 연결은 절대 초기화하지 않습니다.
  const preservedCounterpartMap = new Map();
  const preservedOwnerMatches = [];
  const allMatches = [];
  for (const match of discoveredMatches) {
    const record = match.data() || {};
    const male = String(record.maleApplicationId || "");
    const female = String(record.femaleApplicationId || "");
    if (ids.has(male) && ids.has(female)) { allMatches.push(match); continue; }
    const otherId = ids.has(male) && !ids.has(female) ? female : ids.has(female) && !ids.has(male) ? male : "";
    if (mode !== "matching" || !otherId) {
      throw new HttpsError("failed-precondition", `매칭 ${match.id}에 선택하지 않은 참여자가 포함돼 있습니다. 테스트 번호 전체를 선택하거나 기록을 확인해주세요.`);
    }
    if (!isArchivedOwnerMatch(record)) {
      const status = String(record.status || "확인 불가");
      throw new HttpsError("failed-precondition", `테스트번호와 연결된 매칭 ${match.id}의 상태(${status})가 종료로 확인되지 않습니다. 해당 매칭을 먼저 완료·종료 처리해주세요. 상대방 데이터는 변경하지 않았습니다.`);
    }
    let counterpart = preservedCounterpartMap.get(otherId);
    if (!counterpart) {
      counterpart = await store.collection("twoweeksApplications").doc(otherId).get();
      if (!counterpart.exists) {
        throw new HttpsError("failed-precondition", `매칭 ${match.id}의 연결 상대 신청서가 없어 안전한 초기화가 불가능합니다.`);
      }
      preservedCounterpartMap.set(otherId, counterpart);
    }
    preservedOwnerMatches.push(match);
  }
  const discoveredResponses = distinctDocuments((await Promise.all([...ids].flatMap((id) => [
    store.collection("twoweeksProposalResponses").where("viewerApplicationId", "==", id).limit(MAX_DOCS).get(),
    store.collection("twoweeksProposalResponses").where("candidateApplicationId", "==", id).limit(MAX_DOCS).get(),
  ]))));
  const responses = [];
  const preservedResponses = [];
  for (const response of discoveredResponses) {
    const record = response.data() || {};
    const viewer = String(record.viewerApplicationId || "");
    const candidate = String(record.candidateApplicationId || "");
    if (ids.has(viewer) && ids.has(candidate)) { responses.push(response); continue; }
    const ownerId = ids.has(viewer) && !ids.has(candidate) ? candidate : ids.has(candidate) && !ids.has(viewer) ? viewer : "";
    // 선택 대상 밖의 신청서와 연결된 응답은 종료된 과거 매칭과
    // 동일한 두 당사자일 때만 기록으로 보존합니다.
    const linkedToPreserved = preservedOwnerMatches.some((match) => {
      const m = match.data() || {};
      return (String(m.maleApplicationId) === viewer && String(m.femaleApplicationId) === candidate) ||
        (String(m.maleApplicationId) === candidate && String(m.femaleApplicationId) === viewer);
    });
    if (!ownerId || !preservedCounterpartMap.has(ownerId) || !linkedToPreserved) {
      throw new HttpsError("failed-precondition", ONLY_TEST);
    }
    preservedResponses.push(response);
  }
  // 되풀이 테스트에서 과거 접근 토큰·피드백이 새 동일 pair matchId에 연결되지 않도록 제거.
  const ancillary = [];
  for (const match of allMatches) {
    ancillary.push(store.collection("twoweeksFeedbackPrivate").doc(match.id));
    for (const id of ids) ancillary.push(store.collection("twoweeksProposalDeclineReasons").doc(`${match.id}_${id}`));
    for (const coll of ["twoweeksFeedbackAccess", "twoweeksReviews", "twoweeksSuccessStories"]) {
      const snap = await store.collection(coll).where("matchId", "==", match.id).limit(MAX_DOCS).get();
      if (coll === "twoweeksSuccessStories" && !snap.empty) {
        throw new HttpsError("failed-precondition", "공개된 만남 후기 콘텐츠가 있어 자동 초기화할 수 없습니다.");
      }
      ancillary.push(...snap.docs.map((doc) => doc.ref));
    }
  }
  for (const app of applications) {
    const data = app.data() || {};
    ensureNoMoney(data, mode);
    for (const coll of REFUND_COLLECTIONS) {
      if ((await store.collection(coll).doc(app.id).get()).exists) {
        throw new HttpsError("failed-precondition", "금전·탈퇴 관련 기록이 있어 자동 초기화할 수 없습니다.");
      }
    }
    const sanctions = await store.collection("twoweeksSanctions").where("applicationId", "==", app.id).limit(MAX_DOCS).get();
    // Keep the historical sanction ledger for matching-only resets. It is an
    // audit trail; test matching replay must not erase real operator decisions.
    if (mode === "registration") ancillary.push(...sanctions.docs.map((doc) => doc.ref));
  }
  const stored = mode === "registration" ? applications.flatMap((app) => {
    const phone = getPhone(app.data());
    const hash = crypto.createHash("sha256").update(`phone:${phone}`).digest("hex");
    const claim = store.collection("twoweeksIdentityClaims").doc(`phone_${hash}`);
    return [
      store.collection("twoweeksApplicationPrivate").doc(app.id),
      store.collection("twoweeksApplicationAdminMeta").doc(app.id),
      store.collection("twoweeksDashboardAccess").doc(app.id),
      claim,
    ];
  }) : [];
  const sessions = mode === "registration" ? applications.map((app) => store.collection("twoweeksDashboardSessions").doc(String(app.data()?.uid || ""))).filter((ref) => ref.id) : [];
  const refs = [...new Set([...applications.map((doc) => doc.ref.path), ...allMatches.map((doc) => doc.ref.path),
    ...responses.map((doc) => doc.ref.path), ...preservedOwnerMatches.map((doc) => doc.ref.path),
    ...preservedResponses.map((doc) => doc.ref.path), ...[...preservedCounterpartMap.values()].map((doc) => doc.ref.path),
    ...ancillary.map((ref) => ref.path), ...stored.map((ref) => ref.path), ...sessions.map((ref) => ref.path)])];
  if (refs.length > MAX_DOCS) throw new HttpsError("resource-exhausted", "초기화 대상이 너무 많아 자동 처리를 중단했습니다.");
  return { applications, skipped, legacy, discoveredPhones: discovered.map((doc) => getPhone(doc.data())), matches: allMatches,
    preservedOwnerMatches, preservedResponses, protectedOwners: [...preservedCounterpartMap.values()], responses, ancillary: [...new Map(ancillary.map((ref) => [ref.path, ref])).values()],
    stored, sessions: [...new Map(sessions.map((ref) => [ref.path, ref])).values()] };
}

exports.resetTwoWeeksTestData = onCall({ region: "asia-northeast3", timeoutSeconds: 180, memory: "512MiB" }, async (request) => {
  if (!request.auth?.uid || !(await isAdminUid(request.auth.uid))) {
    throw new HttpsError("permission-denied", "투윅스 관리자만 테스트 초기화를 할 수 있습니다.");
  }
  const mode = String(request.data?.mode || "matching");
  const phone = String(request.data?.phone || "all");
  const execute = request.data?.execute === true;
  if (!["matching", "registration"].includes(mode) || (phone !== "all" && !isReservedTwoWeeksTestPhone(phone))) {
    throw new HttpsError("invalid-argument", "초기화 범위가 올바르지 않습니다.");
  }
  const result = await discover(mode, phone);
  const applications = result.applications.map((doc) => ({ id: doc.id, phone: getPhone(doc.data()), gender: doc.data()?.basic?.gender || "" }));
  const positivelyMarkedQaIds = new Set(result.applications.filter((doc) => !classifyTestApplication(doc.data(), "matching").legacy).map((doc) => doc.id));
  const verifiedOwnerIds = new Set(result.protectedOwners.filter((doc) => isProtectedOwnerApplication(doc.data(), request.auth.uid)).map((doc) => doc.id));
  const replayableOwnerPairs = new Set(result.preservedOwnerMatches.flatMap((match) => {
    const { maleApplicationId: maleId, femaleApplicationId: femaleId } = match.data() || {};
    if (positivelyMarkedQaIds.has(maleId) && verifiedOwnerIds.has(femaleId)) return [`${maleId}__${femaleId}`];
    if (positivelyMarkedQaIds.has(femaleId) && verifiedOwnerIds.has(maleId)) return [`${maleId}__${femaleId}`];
    return [];
  })).size;
  const preview = { ok: true, mode, applications, matches: result.matches.length, replayableOwnerPairs,
    // preserve legacy property for client compatibility, now counts ALL archived external links.
    preservedOwnerMatches: result.preservedOwnerMatches.length, preservedOwnerResponses: result.preservedResponses.length, legacyPhones: result.legacy, skipped: result.skipped, missingPhones: [...TWO_WEEKS_TEST_PHONES].filter((number) => (phone === "all" || phone === number) && !(result.discoveredPhones || []).includes(number)) };
  if (!execute || !applications.length) return preview;
  const store = db();
  const paths = new Set();
  const logRef = store.collection("twoweeksTestResetLogs").doc(crypto.randomBytes(12).toString("hex"));
  const refs = [...new Map([
    ...result.applications.map((doc) => doc.ref), ...result.matches.map((doc) => doc.ref), ...result.responses.map((doc) => doc.ref),
    ...result.ancillary, ...result.stored, ...result.sessions,
    ...result.preservedOwnerMatches.map((doc) => doc.ref), ...result.preservedResponses.map((doc) => doc.ref),
    ...result.protectedOwners.map((doc) => doc.ref),
  ].map((ref) => [ref.path, ref])).values()];
  const snapshots = await store.runTransaction(async (tx) => {
    // 모든 문서를 현재 상태로 재조회하고 실제 기록 변경 전에 먼저 검증합니다.
    const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
    const fresh = new Map(snapshots.filter((s) => s.exists).map((s) => [s.ref.path, s]));
    const selected = new Set(result.applications.map((doc) => doc.id));
    const matchedIds = new Set([...result.matches, ...result.preservedOwnerMatches].map((match) => match.id));
    for (const counterpart of result.protectedOwners) {
      const current = fresh.get(counterpart.ref.path);
      if (!current) {
        throw new HttpsError("failed-precondition", "보존할 기존 매칭의 상대 신청서가 변경돼 초기화를 중단했습니다.");
      }
    }
    for (const match of result.preservedOwnerMatches) {
      const current = fresh.get(match.ref.path);
      if (!current || !isArchivedOwnerMatch(current.data())) {
        throw new HttpsError("failed-precondition", "보존할 매칭의 종료 상태가 변경돼 초기화를 중단했습니다.");
      }
    }
    for (const app of result.applications) {
      const snap = fresh.get(app.ref.path);
      if (!snap || !isSafeTestApplication(snap.data(), mode)) throw new HttpsError("failed-precondition", ONLY_TEST);
      if (phone !== "all" && getPhone(snap.data()) !== phone) throw new HttpsError("failed-precondition", ONLY_TEST);
      ensureNoMoney(snap.data(), mode);
      const activeMatchId = String(snap.data().currentProposal?.matchId || "");
      if (activeMatchId && !matchedIds.has(activeMatchId)) {
        throw new HttpsError("failed-precondition", "연결된 매칭 기록이 일치하지 않습니다. 자동 초기화를 중단했습니다.");
      }
    }
    for (const match of result.matches) {
      const snap = fresh.get(match.ref.path);
      if (snap) requireAllTestParticipants(snap.data(), selected);
    }
    for (const response of result.responses) {
      const snap = fresh.get(response.ref.path);
      if (!snap) continue;
      if (!selected.has(String(snap.data().viewerApplicationId || "")) || !selected.has(String(snap.data().candidateApplicationId || ""))) {
        throw new HttpsError("failed-precondition", ONLY_TEST);
      }
    }
    if (mode === "registration") {
      for (const app of result.applications) {
        const hash = crypto.createHash("sha256").update(`phone:${getPhone(app.data())}`).digest("hex");
        const claimRef = store.collection("twoweeksIdentityClaims").doc(`phone_${hash}`);
        const claimSnap = fresh.get(claimRef.path);
        if (claimSnap && String(claimSnap.data().applicationId || "") !== app.id) {
          throw new HttpsError("failed-precondition", "연락처 소유권 기록이 다른 신청자와 연결되어 있습니다. 자동 초기화를 중단합니다.");
        }
      }
    }
    for (const sessionRef of result.sessions) {
      const snap = fresh.get(sessionRef.path);
      // 관리자 UID를 다른 신청서의 OTP 세션에 사용 중이라면 절대 취소하지 않습니다.
      if (snap && selected.has(String(snap.data().applicationId || ""))) {
        tx.update(sessionRef, { revoked: true, revokedAt: admin.firestore.FieldValue.serverTimestamp() });
      }
    }
    for (const ref of [...result.matches.map((s) => s.ref), ...result.responses.map((s) => s.ref), ...result.ancillary]) {
      tx.delete(ref);
    }
    if (mode === "registration") {
      for (const app of result.applications) {
        const row = fresh.get(app.ref.path)?.data() || {};
        const prefix = `twoweeksApplications/${app.id}/${row.uid}/`;
        collectStoragePaths(row, prefix, paths);
        const privateRef = store.collection("twoweeksApplicationPrivate").doc(app.id);
        collectStoragePaths(fresh.get(privateRef.path)?.data() || {}, prefix, paths);
        tx.delete(app.ref);
      }
      for (const ref of result.stored) tx.delete(ref);
      tx.set(logRef, { mode, targetIds: [...selected], paths: [...paths], status: "pending", createdAt: admin.firestore.FieldValue.serverTimestamp(), adminUid: request.auth.uid });
    } else {
      for (const app of result.applications) {
        const row = fresh.get(app.ref.path).data();
        const approved = row.reviewStatus === "approved";
        // Only the verified owner of this admin session can replay an archived
        // match with a real account. Never clear the real account's history.
        const replayAllowedCounterpartIds = result.preservedOwnerMatches.flatMap((match) => {
          const record = fresh.get(match.ref.path)?.data() || {};
          const maleId = String(record.maleApplicationId || "");
          const femaleId = String(record.femaleApplicationId || "");
          const counterpartId = maleId === app.id ? femaleId : femaleId === app.id ? maleId : "";
          if (!counterpartId) return [];
          const counterpart = fresh.get(`twoweeksApplications/${counterpartId}`);
          return counterpart && isProtectedOwnerApplication(counterpart.data(), request.auth.uid)
            ? [counterpartId] : [];
        });
        const markedQa = classifyTestApplication(row, "matching").legacy !== true;
        tx.update(app.ref, {
          qaReplayAllowedCounterpartIds: markedQa && replayAllowedCounterpartIds.length
            ? [...new Set(replayAllowedCounterpartIds)] : fieldDelete(),
          matchingStatus: approved ? "not_started" : "not_ready",
          nextRoundStatus: approved ? "ready" : "not_ready",
          matchingAvailability: approved ? "active" : "paused",
          matchingPauseReason: fieldDelete(),
          currentProposal: fieldDelete(), schedule: fieldDelete(), scheduleStatus: "not_started",
          meetingStatus: "not_started", photoRevealStatus: "hidden", contactOpenStatus: "hidden",
          lastCompletedMatchId: fieldDelete(), lastMutualContactMatchId: fieldDelete(), lastClosedContactMatchId: fieldDelete(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    }
    return snapshots.length;
  });
  if (mode === "registration" && paths.size) {
    const failures = [];
    for (const path of paths) {
      try { await admin.storage().bucket().file(path).delete({ ignoreNotFound: true }); }
      catch (error) { failures.push(path); }
    }
    await logRef.set({ status: failures.length ? "storage_cleanup_failed" : "completed", failedPaths: failures,
      completedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    if (failures.length) return { ...preview, ok: false, storageError: "가입 데이터는 정리했지만 일부 테스트 사진 삭제에 실패했습니다. 운영자 로그를 확인해주세요." };
  } else if (mode === "registration") {
    await logRef.set({ status: "completed", completedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  }
  return { ...preview, updatedDocuments: snapshots };
});
