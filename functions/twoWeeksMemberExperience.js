const admin = require("firebase-admin");
const crypto = require("node:crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { assertApplicationOwner, isAdminUid } = require("./twoWeeksCallerAuth");
const {
  storyProfile,
  COURSE_TYPES,
  COURSE_LIMITS,
  BADGES,
  PROOFS,
  isTestMember,
  basicBadge,
} = require("./shared/twoWeeksExperience");
const { redactText } = require("./twoWeeksPublicProfilePolicy");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const region = "asia-northeast3",
  day = 86400000,
  stamp = () => new Date().toISOString();
function fail(message, code = "invalid-argument") {
  throw new HttpsError(code, message);
}
function validId(value) {
  return typeof value === "string" && /^[\w-]{1,160}$/.test(value);
}
function clean(x, n) {
  return typeof x === "string" ? x.trim().slice(0, n) : "";
}
function ownerActive(app) {
  if (
    !app ||
    app.status === "withdrawn" ||
    app.withdrawal?.status === "completed"
  )
    fail("사용할 수 없는 신청서입니다.", "failed-precondition");
}
function assertRevision(expected, current) {
  if ((expected || "") !== (current?.revision || ""))
    fail("다른 화면에서 변경됐어요. 다시 열어 확인해주세요.", "aborted");
}
function assertPrivateText(text, app) {
  if (
    redactText(text, [app]) !== text ||
    /(?:카톡|카카오톡|인스타|텔레그램|오픈채팅)\s*[:：@]|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(
      text,
    )
  )
    fail("연락처·계정·회사명·학교명을 지워주세요.");
}
function courseValue(data, app) {
  const legacy = data.formatVersion !== 2 &&
    ["duration", "cost", "reservation"].some((key) => Object.hasOwn(data, key));
  const limits = legacy ? { ...COURSE_LIMITS, name: 45, description: 180 } : COURSE_LIMITS;
  const course = { type: clean(data.type, 20) };
  for (const [key, limit] of Object.entries(limits)) {
    const value = typeof data[key] === "string" ? data[key].trim() : "";
    if (!value || value.length > limit)
      fail(`코스 이름(${limits.name}자), 만날 위치(${limits.venue}자), 주소(${limits.address}자), 코스 소개(${limits.description}자)를 확인해주세요.`);
    course[key] = value;
  }
  if (!COURSE_TYPES.includes(course.type)) fail("데이트 유형을 골라주세요.");
  const text = [course.name, course.venue, course.address, course.description].join(" ");
  assertPrivateText(text, app);
  if (/모텔|숙박|자택|우리\s*집|자취방|호텔\s*객실|[0-9]+동\s*[0-9]+호/.test(text)) fail("첫 만남은 공개 영업시설이나 공공장소에서만 가능해요.");

  if (!legacy) return { ...course, formatVersion: 2 };

  const duration = Number(data.duration);
  const cost = Number(data.cost);
  if (!Number.isInteger(duration) || duration < 10 || duration > 60 ||
    data.cost == null || data.cost === "" || !Number.isInteger(cost) ||
    cost < 0 || cost > 1000000 || typeof data.reservation !== "boolean")
    fail("기존 코스의 소요시간, 예상 비용과 예약 여부를 확인해주세요.");
  return { ...course, duration, cost, reservation: data.reservation };
}
function evidenceBytes(file = {}) {
  const type = file.type,
    s = file.base64;
  if (
    typeof s !== "string" ||
    !s.length ||
    s.length > 5600000 ||
    !/^[a-z\d+/]+=*$/i.test(s)
  )
    fail("4MB 이하 PDF·JPG·PNG·WEBP 파일을 선택해주세요.");
  const b = Buffer.from(s, "base64");
  const signatures = {
    "application/pdf": b.subarray(0, 5).toString() === "%PDF-",
    "image/jpeg": b[0] === 255 && b[1] === 216 && b[2] === 255,
    "image/png": b
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    "image/webp":
      b.subarray(0, 4).toString() === "RIFF" &&
      b.subarray(8, 12).toString() === "WEBP",
  };
  if (
    !Object.hasOwn(signatures, type) ||
    !signatures[type] ||
    b.length > 4 * 1024 * 1024
  )
    fail("파일 형식 또는 크기를 확인해주세요.");
  return { bytes: b, type };
}
function visibleBadges(app, now = Date.now()) {
  if (
    app.reviewStatus !== "approved" ||
    app.status !== "approved" ||
    isTestMember(app)
  )
    return [];
  const list = [];
  if (basicBadge(app)) list.push({ key: "basic", label: BADGES.basic });
  for (const key of [...Object.keys(PROOFS), "manners"]) {
    const v = app.trustPass?.[key];
    if (
      v?.status !== "approved" ||
      (v.expiresAt && Date.parse(v.expiresAt) <= now)
    )
      continue;
    if (key === "education" && v.basis !== educationBasis(app)) continue;
    list.push({
      key,
      label: BADGES[key],
      ...(key === "marriage" ? { asOf: v.asOf || "" } : {}),
    });
  }
  return list;
}
function educationBasis(app) {
  return JSON.stringify([
    app.identity?.educationLevel || "",
    app.identity?.schoolName || "",
  ]);
}
function publicExtras(app) {
  const p = storyProfile(app.communityProfile || {}),
    approved =
      app.storyReview?.status === "approved" &&
      app.storyReview.revision === app.communityProfile?.revision;
  return {
    types: p.types,
    stories: approved
      ? Object.fromEntries(
          Object.entries(p.stories).map(([k, v]) => [k, redactText(v, [app])]),
        )
      : {},
    badges: visibleBadges(app),
  };
}
function audit(tx, db, uid, applicationId, action, details = {}) {
  tx.create(db.collection("twoweeksExperienceAudit").doc(), {
    uid,
    applicationId,
    action,
    ...details,
    at: stamp(),
  });
}
async function manage(request, db = admin.firestore()) {
  const d = request.data || {},
    id = d.applicationId,
    action = d.action,
    uid = request.auth?.uid;
  if (!validId(id)) fail("회원 정보를 확인해주세요.");
  const adminActions = [
    "reviewStory",
    "reviewCourse",
    "reviewProof",
    "readProof",
    "mannerHold",
    "correctRating",
    "history",
  ];
  if (adminActions.includes(action)) {
    if (!uid || !(await isAdminUid(uid)))
      fail("관리자 권한이 필요합니다.", "permission-denied");
  } else await assertApplicationOwner(request, id, { allowAdmin: false });
  const ref = db.collection("twoweeksApplications").doc(id);
  if (action === "history") {
    const rows = await db
      .collection("twoweeksExperienceAudit")
      .where("applicationId", "==", id)
      .get();
    return {
      items: rows.docs
        .map((s) => s.data())
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 100),
    };
  }
  if (action === "correctRating")
    return require("./twoWeeksManners").correctRating(request, db);
  const type = d.type,
    proofAction = [
      "submitProof",
      "cancelProof",
      "reviewProof",
      "readProof",
    ].includes(action);
  if (proofAction && !Object.hasOwn(PROOFS, type))
    fail("신청 가능한 인증 항목을 선택해주세요.");
  const proofRef = proofAction
    ? db.collection("twoweeksTrustRequests").doc(id + "~" + type)
    : null;
  const rev = crypto.randomUUID(),
    reason = clean(d.reason, 240);
  if (action === "readProof") {
    const row = await db.runTransaction(async (tx) => {
      const snap = await tx.get(proofRef),
        p = snap.data();
      assertRevision(d.revision, p);
      if (!p?.path || p.status !== "pending" || p.purgeAt <= Date.now())
        fail("열람 가능한 심사 자료가 없습니다.", "not-found");
      audit(tx, db, uid, id, action, { type, revision: p.revision });
      return p;
    });
    const [bytes] = await admin.storage().bucket().file(row.path).download();
    await db.runTransaction(async (tx) => {
      const current = (await tx.get(proofRef)).data();
      assertRevision(d.revision, current);
      tx.update(proofRef, {
        readers: admin.firestore.FieldValue.arrayUnion(uid),
      });
    });
    return { type: row.mime, base64: bytes.toString("base64") };
  }
  let upload;
  if (action === "submitProof") {
    if (d.consent !== true) fail("선택 인증 자료 제출에 동의해주세요.");
    const file = evidenceBytes(d.file);
    const path = "twoweeksTrustEvidence/" + id + "/" + rev;
    const gc = db.collection("twoweeksEvidenceCleanup").doc(rev);
    // Schedule cleanup before uploading so an interrupted request cannot strand a file.
    await gc.set({
      path,
      applicationId: id,
      proofId: proofRef.id,
      purgeAt: Date.now() + 3600000,
    });
    await admin
      .storage()
      .bucket()
      .file(path)
      .save(file.bytes, {
        resumable: false,
        metadata: {
          contentType: file.type,
          cacheControl: "private,no-store",
          metadata: {},
        },
      });
    upload = {
      path,
      mime: file.type,
      fileId: rev,
      purgeAt: Date.now() + 14 * day,
    };
  }
  const result = await db.runTransaction(async (tx) => {
    const app = (await tx.get(ref)).data();
    ownerActive(app);
    const old = proofRef ? (await tx.get(proofRef)).data() : null;
    if (action === "dismiss") {
      tx.update(ref, { "experienceHint.dismissed": true });
      return { ok: true };
    }
    if (action === "story") {
      assertRevision(d.revision, app.communityProfile);
      const value = storyProfile(d.profile || {});
      if (
        value.required.includes("연령 범위") &&
        !app.matchingPreferences?.preferredAgeRange
      )
        fail("내 취향에서 희망 연령을 먼저 저장해주세요.");
      Object.values(value.stories).forEach((v) => assertPrivateText(v, app));
      const prior = storyProfile(app.communityProfile || {});
      const changed =
        JSON.stringify(value.stories) !== JSON.stringify(prior.stories);
      const status = !Object.keys(value.stories).length
        ? "empty"
        : changed
          ? "pending"
          : app.storyReview?.status || "pending";
      tx.update(ref, {
        communityProfile: { ...value, revision: rev },
        storyReview: { status, revision: rev },
      });
    } else if (action === "course" || action === "removeCourse") {
      assertRevision(d.revision, app.dateCourse);
      const next =
        action === "course"
          ? {
              ...courseValue(d.course || {}, app),
              ownerId: id,
              revision: rev,
              status: "pending",
            }
          : null;
      tx.update(ref, { dateCourse: next });
    } else if (action === "reviewCourse" || action === "reviewStory") {
      const course = action === "reviewCourse",
        prev = course ? app.dateCourse : app.communityProfile;
      assertRevision(d.revision, prev);
      if (
        !prev ||
        !["approved", "rejected", "disabled"].includes(d.status) ||
        (!reason && d.status !== "approved")
      )
        fail("심사 결과와 사유를 확인해주세요.");
      if (course && d.status === "approved") courseValue(prev, app);
      else if (!course && d.status === "approved")
        Object.values(storyProfile(prev).stories).forEach((v) =>
          assertPrivateText(v, app),
        );
      if (course)
        tx.update(ref, {
          "dateCourse.status": d.status,
          "dateCourse.reason": reason,
          "dateCourse.reviewedAt": stamp(),
        });
      else
        tx.update(ref, {
          storyReview: { revision: prev.revision, status: d.status, reason },
        });
      audit(tx, db, uid, id, action, {
        status: d.status,
        reason,
        revision: prev.revision,
      });
    } else if (action === "mannerHold") {
      if (!["hold", "revoke", "release"].includes(d.decision) || !reason)
        fail("조치와 사유를 입력해주세요.");
      const status =
        d.decision === "release"
          ? "reviewing"
          : d.decision === "hold"
            ? "held"
            : "revoked";
      tx.update(ref, {
        mannerDecision: { decision: d.decision, reason },
        "trustPass.manners.status": status,
      });
      audit(tx, db, uid, id, action, { status, reason });
    } else if (proofAction) {
      assertRevision(d.revision, old);
      if (action !== "submitProof" && !old) fail("인증 요청이 없습니다.");
      let status,
        detail = {};
      if (action === "submitProof") {
        status = "pending";
        detail = {
          ...upload,
          consentVersion: "proof_v1",
          submittedAt: stamp(),
        };
      } else if (action === "cancelProof") {
        status = "cancelled";
      } else {
        status = d.status;
        if (
          !["approved", "supplement", "rejected", "revoked"].includes(status) ||
          (status !== "approved" && !reason)
        )
          fail("심사 결과와 사유를 확인해주세요.");
        if (
          status === "revoked"
            ? old.status !== "approved"
            : old.status !== "pending" || !old.path || old.purgeAt <= Date.now()
        )
          fail("심사 상태가 변경되었습니다.", "failed-precondition");
        if (
          status === "approved" &&
          (d.checked !== true ||
            !old.readers?.includes(uid) ||
            isTestMember(app))
        )
          fail("실제 증빙과 확인 기준을 검토해주세요.");
        if (
          status === "approved" &&
          type === "marriage" &&
          (!require("./shared/twoWeeksExperience").validDate(d.asOf) ||
            Date.parse(d.asOf) > Date.now())
        )
          fail("증명서 발급일을 확인해주세요.");
        if (
          d.expiresAt &&
          (!require("./shared/twoWeeksExperience").validDate(d.expiresAt) ||
            Date.parse(d.expiresAt + "T23:59:59+09:00") <= Date.now())
        )
          fail("미래의 유효기간을 입력해주세요.");
        detail = { reviewedAt: stamp(), reviewedBy: uid };
      }
      const summary = {
        status,
        revision: rev,
        reason: action === "reviewProof" ? reason : "",
        asOf: status === "approved" && type === "marriage" ? d.asOf : "",
        expiresAt:
          status === "approved" && d.expiresAt
            ? d.expiresAt + "T23:59:59+09:00"
            : "",
        ...(type === "education" && status === "approved"
          ? { basis: educationBasis(app) }
          : {}),
      };
      tx.set(proofRef, { applicationId: id, type, ...summary, ...detail });
      tx.update(ref, { ["trustPass." + type]: summary });
      if (upload)
        tx.update(db.collection("twoweeksEvidenceCleanup").doc(upload.fileId), {
          purgeAt: upload.purgeAt,
        });
      if (old?.fileId)
        tx.set(
          db.collection("twoweeksEvidenceCleanup").doc(old.fileId),
          { purgeAt: Date.now() },
          { merge: true },
        );
      audit(tx, db, uid, id, action, { type, status, reason, revision: rev });
      return { ok: true, oldFile: old?.fileId || "" };
    } else fail("요청을 확인해주세요.");
    return { ok: true };
  });
  if (result.oldFile)
    await purgeOne(
      db,
      db.collection("twoweeksEvidenceCleanup").doc(result.oldFile),
    ).catch(() => {});
  if (action === "mannerHold" && d.decision === "release")
    await require("./twoWeeksManners").recalculate(db, id);
  return { ok: true };
}
async function purgeOne(db, ref) {
  const entry = await db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    if (!data || data.purgeAt > Date.now()) return null;
    const proof = db.collection("twoweeksTrustRequests").doc(data.proofId),
      app = db.collection("twoweeksApplications").doc(data.applicationId);
    const [p, a] = await Promise.all([tx.get(proof), tx.get(app)]);
    if (p.data()?.fileId === ref.id) {
      const status = {
        status: "supplement",
        revision: crypto.randomUUID(),
        reason: "보관기간 만료로 자료가 삭제됐어요. 다시 제출해주세요.",
      };
      tx.set(proof, { applicationId: app.id, type: p.data().type, ...status });
      if (a.exists && a.data().status !== "withdrawn")
        tx.update(app, { ["trustPass." + p.data().type]: status });
    }
    return data;
  });
  if (!entry) return;
  await admin
    .storage()
    .bucket()
    .file(entry.path)
    .delete({ ignoreNotFound: true });
  await ref.delete();
}
async function cleanup() {
  const db = admin.firestore();
  let page;
  do {
    page = await db
      .collection("twoweeksEvidenceCleanup")
      .where("purgeAt", "<=", Date.now())
      .limit(100)
      .get();
    for (const doc of page.docs) await purgeOne(db, doc.ref);
  } while (page.size === 100);
}
module.exports = {
  manage,
  publicExtras,
  visibleBadges,
  courseValue,
  evidenceBytes,
  manageTwoWeeksMemberExperience: onCall({ region, timeoutSeconds: 90 }, (r) =>
    manage(r),
  ),
  cleanupTwoWeeksTrustEvidence: onSchedule(
    { region, schedule: "every 60 minutes" },
    cleanup,
  ),
};
