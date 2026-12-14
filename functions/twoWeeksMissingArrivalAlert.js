const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const axios = require("axios");
const CryptoJS = require("crypto-js");
const { assertApplicationOwner, isAdminUid } = require("./twoWeeksCallerAuth");
const { sendTwoWeeksAdminSms } = require("./twoWeeksAdminSms");

if (!admin.apps.length) {
  admin.initializeApp();
}

const ALERT_DELAY_MS = 5 * 60 * 1000;
const ALERT_WINDOW_MS = 6 * 60 * 60 * 1000;
const NOTIFICATION_LOCK_STALE_MS = 2 * 60 * 1000;

function onlyDigits(value = "") {
  return String(value || "").replace(/[^0-9]/g, "");
}

function getPhone(application = {}) {
  return onlyDigits(
    application?.basic?.phoneNormalized ||
      application?.basic?.phone ||
      application?.phoneIdentityVerification?.phone ||
      application?.phone
  );
}

function appendTab(url = "", tab = "schedule") {
  const fallback = "https://charmingsoup.com/2weeks/proposal/dashboard";
  const raw = String(url || fallback).trim() || fallback;

  try {
    const parsed = new URL(raw, "https://charmingsoup.com");
    parsed.searchParams.set("tab", tab);
    return parsed.toString();
  } catch {
    return `${fallback}?tab=${encodeURIComponent(tab)}`;
  }
}

function getDashboardUrl(application = {}) {
  const base =
    application?.dashboardAccess?.url ||
    (application?.dashboardAccess?.path
      ? `https://charmingsoup.com${application.dashboardAccess.path}`
      : "https://charmingsoup.com/2weeks/proposal/dashboard");

  return appendTab(base, "schedule");
}

function getMeetingStartAtClient(match = {}) {
  const candidates = [
    match?.finalMeeting?.startAtClient,
    match?.finalMeeting?.finalTimeChoice?.startAtClient,
    match?.finalMeeting?.timeChoice?.startAtClient,
    match?.schedule?.finalMeeting?.startAtClient,
    match?.schedule?.finalMeeting?.finalTimeChoice?.startAtClient,
    match?.schedule?.finalTimeChoice?.startAtClient,
    match?.schedule?.finalChoice?.timeChoice?.startAtClient,
    match?.schedule?.selectedChoice?.timeChoice?.startAtClient,
  ];

  return candidates.find(Boolean) || "";
}

function getMeetingStartMs(match = {}) {
  const value = getMeetingStartAtClient(match);
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function isFreshSendingLock(lock = {}, nowMs = Date.now()) {
  if (String(lock?.status || "") !== "sending") return false;
  const attemptMs = Date.parse(
    lock?.attemptAtClient || lock?.requestedAtClient || ""
  );
  return (
    Number.isFinite(attemptMs) &&
    attemptMs > nowMs - NOTIFICATION_LOCK_STALE_MS
  );
}

function buildMessage(application = {}) {
  return [
    "[투윅스] 상대방이 기다리고 있습니다",
    "",
    "상대방이 현재 약속 장소에서 기다리고 있습니다.",
    "늦고 계신다면 가능한 빨리 약속 장소로 이동해주세요.",
    "이미 도착하셨다면 신청현황에서 현장사진을 업로드해 도착 확인을 완료해주세요.",
    "참석이 어려운 경우 투윅스에 알려주세요.",
    "",
    "신청현황 확인:",
    getDashboardUrl(application),
  ].join("\n");
}

function buildArrivalConfirmationMessage(application = {}) {
  return [
    "[투윅스] 상대방이 도착했어요",
    "",
    "상대방이 현장사진과 함께 도착 확인을 완료했습니다.",
    "신청현황에서 상대 현장사진과 만남 전 한마디를 확인해 서로를 찾아주세요.",
    "",
    "신청현황 확인:",
    getDashboardUrl(application),
  ].join("\n");
}

async function sendNcpMessage(to, message) {
  const serviceId = process.env.NEXT_PUBLIC_NCP_SERVICE_ID;
  const accessKey = process.env.NEXT_PUBLIC_NCP_KEY;
  const secretKey = process.env.NEXT_PUBLIC_NCP_SECRET_KEY;
  const from = onlyDigits(process.env.NEXT_PUBLIC_MY_NUM);
  const recipient = onlyDigits(to);

  if (!serviceId || !accessKey || !secretKey || !from || !recipient) {
    throw new Error("NCP SMS 환경변수 또는 수신번호가 없습니다.");
  }

  const method = "POST";
  const urlPath = `/sms/v2/services/${serviceId}/messages`;
  const url = `https://sens.apigw.ntruss.com${urlPath}`;
  const timestamp = Date.now().toString();

  const hmac = CryptoJS.algo.HMAC.create(CryptoJS.algo.SHA256, secretKey);
  hmac.update(method);
  hmac.update(" ");
  hmac.update(urlPath);
  hmac.update("\n");
  hmac.update(timestamp);
  hmac.update("\n");
  hmac.update(accessKey);
  const signature = hmac.finalize().toString(CryptoJS.enc.Base64);

  const cleanMessage = String(message || "").replace(/([\uD800-\uDBFF][\uDC00-\uDFFF])/g, "");
  const type = Buffer.byteLength(cleanMessage, "utf8") > 90 ? "LMS" : "SMS";

  const response = await axios.post(
    url,
    {
      type,
      countryCode: "82",
      from,
      content: cleanMessage,
      messages: [{ to: recipient }],
      ...(type === "LMS" ? { subject: "투윅스 도착 확인" } : {}),
    },
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "x-ncp-iam-access-key": accessKey,
        "x-ncp-apigw-timestamp": timestamp,
        "x-ncp-apigw-signature-v2": signature,
      },
    }
  );

  return response?.data || {};
}

const sendTwoWeeksMissingArrivalAlert = onCall(
  { region: "asia-northeast3" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
    }

    const matchId = String(request.data?.matchId || "").trim();
    const reporterApplicationId = String(request.data?.reporterApplicationId || "").trim();

    if (!matchId || !reporterApplicationId) {
      throw new HttpsError("invalid-argument", "매칭 정보가 필요합니다.");
    }

    const db = admin.firestore();
    const matchRef = db.collection("twoweeksMatches").doc(matchId);
    const matchSnap = await matchRef.get();

    if (!matchSnap.exists) {
      throw new HttpsError("not-found", "매칭 정보를 찾을 수 없습니다.");
    }

    const match = matchSnap.data() || {};
    const maleApplicationId = String(match.maleApplicationId || "");
    const femaleApplicationId = String(match.femaleApplicationId || "");
    const participantIds = [maleApplicationId, femaleApplicationId].filter(Boolean);

    if (participantIds.length !== 2 || !participantIds.includes(reporterApplicationId)) {
      throw new HttpsError("permission-denied", "해당 매칭의 참여자가 아닙니다.");
    }

    await assertApplicationOwner(request, reporterApplicationId);

    const counterpartApplicationId =
      reporterApplicationId === maleApplicationId ? femaleApplicationId : maleApplicationId;

    const reporterArrival = match?.meetingArrival?.[reporterApplicationId];
    const counterpartArrival = match?.meetingArrival?.[counterpartApplicationId];

    if (reporterArrival?.status !== "arrived") {
      throw new HttpsError("failed-precondition", "먼저 현장사진을 업로드해 도착 확인을 완료해주세요.");
    }

    if (counterpartArrival?.status === "arrived") {
      throw new HttpsError("failed-precondition", "상대방도 이미 도착 확인을 완료했습니다.");
    }

    const meetingStartMs = getMeetingStartMs(match);
    if (!meetingStartMs) {
      throw new HttpsError("failed-precondition", "확정된 약속시간을 확인할 수 없습니다.");
    }

    const nowMs = Date.now();
    const availableAtMs = meetingStartMs + ALERT_DELAY_MS;

    if (nowMs < availableAtMs) {
      throw new HttpsError(
        "failed-precondition",
        "아직 상대방에게 도착 확인을 요청할 수 없습니다. 잠시 후 다시 확인해주세요.",
        { availableAtClient: new Date(availableAtMs).toISOString() }
      );
    }

    if (nowMs > meetingStartMs + ALERT_WINDOW_MS) {
      throw new HttpsError("failed-precondition", "도착 확인을 요청할 수 있는 시간이 지났습니다.");
    }

    const startedAtClient = new Date().toISOString();
    const lockResult = await db.runTransaction(async (transaction) => {
      const freshSnap = await transaction.get(matchRef);
      if (!freshSnap.exists) {
        throw new HttpsError("not-found", "매칭 정보를 찾을 수 없습니다.");
      }

      const freshMatch = freshSnap.data() || {};
      const freshReporterArrival = freshMatch?.meetingArrival?.[reporterApplicationId];
      const freshCounterpartArrival = freshMatch?.meetingArrival?.[counterpartApplicationId];
      const freshExistingAlert = freshMatch?.missingArrivalAlerts?.[reporterApplicationId];
      const freshMeetingStartMs = getMeetingStartMs(freshMatch);
      const freshNowMs = Date.now();

      if (freshReporterArrival?.status !== "arrived") {
        throw new HttpsError("failed-precondition", "먼저 현장사진을 업로드해 도착 확인을 완료해주세요.");
      }

      if (freshCounterpartArrival?.status === "arrived") {
        throw new HttpsError("failed-precondition", "상대방도 이미 도착 확인을 완료했습니다.");
      }

      if (!freshMeetingStartMs || freshNowMs < freshMeetingStartMs + ALERT_DELAY_MS) {
        throw new HttpsError("failed-precondition", "아직 상대방에게 도착 확인을 요청할 수 없습니다. 잠시 후 다시 확인해주세요.");
      }

      if (freshNowMs > freshMeetingStartMs + ALERT_WINDOW_MS) {
        throw new HttpsError("failed-precondition", "도착 확인을 요청할 수 있는 시간이 지났습니다.");
      }

      if (freshExistingAlert?.status === "sent") {
        return {
          status: "already_sent",
          sent: true,
          sentAtClient: freshExistingAlert.sentAtClient || "",
        };
      }

      if (isFreshSendingLock(freshExistingAlert, freshNowMs)) {
        return { status: "processing", sent: false };
      }

      transaction.set(
        matchRef,
        {
          missingArrivalAlerts: {
            [reporterApplicationId]: {
              status: "sending",
              reporterApplicationId,
              counterpartApplicationId,
              attemptCount: Number(freshExistingAlert?.attemptCount || 0) + 1,
              attemptAt: admin.firestore.FieldValue.serverTimestamp(),
              attemptAtClient: startedAtClient,
              requestedAt: admin.firestore.FieldValue.serverTimestamp(),
              requestedAtClient: startedAtClient,
              meetingStartAtClient: getMeetingStartAtClient(freshMatch),
            },
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { status: "locked", sent: false };
    });

    if (lockResult.status !== "locked") {
      return lockResult;
    }

    const counterpartSnap = await db
      .collection("twoweeksApplications")
      .doc(counterpartApplicationId)
      .get();

    if (!counterpartSnap.exists) {
      await matchRef.set(
        {
          missingArrivalAlerts: {
            [reporterApplicationId]: {
              status: "failed",
              errorMessage: "상대방 신청 정보를 찾을 수 없습니다.",
              failedAtClient: new Date().toISOString(),
            },
          },
        },
        { merge: true }
      );
      throw new HttpsError("not-found", "상대방 신청 정보를 찾을 수 없습니다.");
    }

    const counterpartApplication = { id: counterpartSnap.id, ...counterpartSnap.data() };
    const counterpartPhone = getPhone(counterpartApplication);

    if (!counterpartPhone) {
      await matchRef.set(
        {
          missingArrivalAlerts: {
            [reporterApplicationId]: {
              status: "failed",
              errorMessage: "상대방 연락처를 확인할 수 없습니다.",
              failedAtClient: new Date().toISOString(),
            },
          },
        },
        { merge: true }
      );
      throw new HttpsError("failed-precondition", "상대방 연락처를 확인할 수 없습니다.");
    }

    try {
      const providerResult = await sendNcpMessage(
        counterpartPhone,
        buildMessage(counterpartApplication)
      );
      const sentAtClient = new Date().toISOString();

      await matchRef.set(
        {
          missingArrivalAlerts: {
            [reporterApplicationId]: {
              status: "sent",
              reporterApplicationId,
              counterpartApplicationId,
              sentAt: admin.firestore.FieldValue.serverTimestamp(),
              sentAtClient,
              meetingStartAtClient: getMeetingStartAtClient(match),
              providerRequestId: providerResult?.requestId || "",
              phoneLast4: counterpartPhone.slice(-4),
            },
          },
          missingArrivalAlertStatus: "sent",
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const adminSms = await sendTwoWeeksAdminSms({
        subject: "투윅스 상대 미도착 확인",
        message: [
          "[투윅스 운영] 약속시간 +5분 상대 미도착 알림",
          `매칭: ${match.maleName || maleApplicationId} ↔ ${match.femaleName || femaleApplicationId}`,
          `도착 확인 회원: ${reporterApplicationId}`,
          `미도착 회원: ${counterpartApplicationId}`,
          `매칭 ID: ${matchId}`,
          "관리자 페이지에서 도착 상태를 확인해주세요.",
        ].join("\n"),
      });

      await matchRef.set(
        {
          missingArrivalAlerts: {
            [reporterApplicationId]: {
              adminNotification: adminSms,
            },
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { status: "sent", sent: true, sentAtClient };
    } catch (error) {
      console.error(
        "[sendTwoWeeksMissingArrivalAlert] sms failed:",
        error?.response?.data || error?.message || error
      );

      await matchRef.set(
        {
          missingArrivalAlerts: {
            [reporterApplicationId]: {
              status: "failed",
              reporterApplicationId,
              counterpartApplicationId,
              errorMessage: error?.message || String(error),
              failedAtClient: new Date().toISOString(),
            },
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      throw new HttpsError("internal", "문자 발송 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    }
  }
);


const sendTwoWeeksArrivalConfirmation = onCall(
  { region: "asia-northeast3" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
    }

    const matchId = String(request.data?.matchId || "").trim();
    const reporterApplicationId = String(request.data?.reporterApplicationId || "").trim();

    if (!matchId || !reporterApplicationId) {
      throw new HttpsError("invalid-argument", "매칭 정보가 필요합니다.");
    }

    const db = admin.firestore();
    const matchRef = db.collection("twoweeksMatches").doc(matchId);
    const matchSnap = await matchRef.get();

    if (!matchSnap.exists) {
      throw new HttpsError("not-found", "매칭 정보를 찾을 수 없습니다.");
    }

    const match = matchSnap.data() || {};
    const maleApplicationId = String(match.maleApplicationId || "");
    const femaleApplicationId = String(match.femaleApplicationId || "");
    const participantIds = [maleApplicationId, femaleApplicationId].filter(Boolean);

    if (participantIds.length !== 2 || !participantIds.includes(reporterApplicationId)) {
      throw new HttpsError("permission-denied", "해당 매칭의 참여자가 아닙니다.");
    }

    await assertApplicationOwner(request, reporterApplicationId);

    const counterpartApplicationId =
      reporterApplicationId === maleApplicationId ? femaleApplicationId : maleApplicationId;

    const reporterArrival = match?.meetingArrival?.[reporterApplicationId];
    const reporterProof = match?.meetingProofs?.[reporterApplicationId];

    if (reporterArrival?.status !== "arrived" || !reporterProof?.photo?.url) {
      throw new HttpsError(
        "failed-precondition",
        "현장사진 업로드와 도착 확인이 완료된 뒤 상대방에게 안내할 수 있습니다."
      );
    }

    const existingNotification = match?.arrivalNotificationSms?.[reporterApplicationId];
    if (["sent", "test_skipped"].includes(existingNotification?.status)) {
      return {
        status: existingNotification.status === "test_skipped" ? "test_skipped" : "already_sent",
        sent: existingNotification.status === "sent",
        sentAtClient: existingNotification.sentAtClient || "",
      };
    }

    const lockAtClient = new Date().toISOString();
    const lockResult = await db.runTransaction(async (transaction) => {
      const freshSnap = await transaction.get(matchRef);
      if (!freshSnap.exists) {
        throw new HttpsError("not-found", "매칭 정보를 찾을 수 없습니다.");
      }

      const freshMatch = freshSnap.data() || {};
      const freshArrival = freshMatch?.meetingArrival?.[reporterApplicationId];
      const freshProof = freshMatch?.meetingProofs?.[reporterApplicationId];
      const freshNotification = freshMatch?.arrivalNotificationSms?.[reporterApplicationId];

      if (freshArrival?.status !== "arrived" || !freshProof?.photo?.url) {
        throw new HttpsError(
          "failed-precondition",
          "현장사진 업로드와 도착 확인이 완료된 뒤 상대방에게 안내할 수 있습니다."
        );
      }

      if (["sent", "test_skipped"].includes(freshNotification?.status)) {
        return {
          status: freshNotification.status === "test_skipped" ? "test_skipped" : "already_sent",
          sent: freshNotification.status === "sent",
          sentAtClient: freshNotification.sentAtClient || "",
        };
      }

      if (isFreshSendingLock(freshNotification)) {
        return { status: "processing", sent: false };
      }

      transaction.set(
        matchRef,
        {
          arrivalNotificationSms: {
            [reporterApplicationId]: {
              status: "sending",
              reporterApplicationId,
              counterpartApplicationId,
              attemptCount: Number(freshNotification?.attemptCount || 0) + 1,
              attemptAt: admin.firestore.FieldValue.serverTimestamp(),
              attemptAtClient: lockAtClient,
              requestedAt: admin.firestore.FieldValue.serverTimestamp(),
              requestedAtClient: lockAtClient,
            },
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { status: "locked", sent: false };
    });

    if (lockResult.status !== "locked") {
      return lockResult;
    }

    const counterpartSnap = await db
      .collection("twoweeksApplications")
      .doc(counterpartApplicationId)
      .get();

    if (!counterpartSnap.exists) {
      await matchRef.set(
        {
          arrivalNotificationSms: {
            [reporterApplicationId]: {
              status: "failed",
              errorMessage: "상대방 신청 정보를 찾을 수 없습니다.",
              failedAtClient: new Date().toISOString(),
            },
          },
        },
        { merge: true }
      );
      throw new HttpsError("not-found", "상대방 신청 정보를 찾을 수 없습니다.");
    }

    const counterpartApplication = { id: counterpartSnap.id, ...counterpartSnap.data() };
    const counterpartPhone = getPhone(counterpartApplication);
    const reporterSnap = await db.collection("twoweeksApplications").doc(reporterApplicationId).get();
    const reporterApplication = reporterSnap.data() || {};
    const qaParticipant = [reporterApplication, counterpartApplication].some((entry) =>
      entry.testMode === true || /^0100000000[1-9]$/.test(getPhone(entry))
    );
    if (qaParticipant) {
      const recordedAtClient = new Date().toISOString();
      await matchRef.set({
        arrivalNotificationSms: {
          [reporterApplicationId]: {
            status: "test_skipped",
            reporterApplicationId,
            counterpartApplicationId,
            recordedAtClient,
            reason: "QA_PARTICIPANT",
          },
        },
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      return { status: "test_skipped", sent: false, recorded: true };
    }

    if (!counterpartPhone) {
      await matchRef.set(
        {
          arrivalNotificationSms: {
            [reporterApplicationId]: {
              status: "failed",
              errorMessage: "상대방 연락처를 확인할 수 없습니다.",
              failedAtClient: new Date().toISOString(),
            },
          },
        },
        { merge: true }
      );
      throw new HttpsError("failed-precondition", "상대방 연락처를 확인할 수 없습니다.");
    }

    try {
      const providerResult = await sendNcpMessage(
        counterpartPhone,
        buildArrivalConfirmationMessage(counterpartApplication)
      );
      const sentAtClient = new Date().toISOString();

      await matchRef.set(
        {
          arrivalNotificationSms: {
            [reporterApplicationId]: {
              status: "sent",
              reporterApplicationId,
              counterpartApplicationId,
              sentAt: admin.firestore.FieldValue.serverTimestamp(),
              sentAtClient,
              providerRequestId: providerResult?.requestId || "",
              phoneLast4: counterpartPhone.slice(-4),
            },
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { status: "sent", sent: true, sentAtClient };
    } catch (error) {
      console.error(
        "[sendTwoWeeksArrivalConfirmation] sms failed:",
        error?.response?.data || error?.message || error
      );

      await matchRef.set(
        {
          arrivalNotificationSms: {
            [reporterApplicationId]: {
              status: "failed",
              reporterApplicationId,
              counterpartApplicationId,
              errorMessage: error?.message || String(error),
              failedAtClient: new Date().toISOString(),
            },
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      throw new HttpsError("internal", "도착 안내 문자 발송 중 오류가 발생했습니다.");
    }
  }
);


// 만남 당일 서로를 찾을 수 있도록 보내는 짧은 알림. 입력 문구는 서버에서만 결정합니다.
// 지원 신고와 분리하여 정상적인 위치·지각 문자가 운영자 신고로 쌓이지 않게 합니다.
const QUICK_MESSAGE_TYPES = Object.freeze({
  at_entrance: "카페 입구에서 기다리고 있어요.",
  inside_cafe: "카페 안에서 기다리고 있어요. 현장사진을 확인해주세요.",
  cannot_find: "카페에 도착했는데 서로 찾기 어려워요. 현장사진과 한마디를 확인해주세요.",
  late_5: "약 5분 정도 늦을 것 같아요. 기다려주셔서 감사합니다.",
  late_10: "약 10분 정도 늦을 것 같아요. 기다려주셔서 감사합니다.",
  photo_updated: "기다리는 자리 사진을 새로 등록했어요. 신청현황에서 확인해주세요.",
});
const QUICK_MESSAGE_MIN_GAP_MS = 60 * 1000;
const QUICK_MESSAGE_SAME_GAP_MS = 5 * 60 * 1000;
const QUICK_MESSAGE_MAX_PER_MATCH = 6;
const QUICK_MESSAGE_LOCK_MS = 2 * 60 * 1000;

const sendTwoWeeksMeetingQuickMessage = onCall({region: "asia-northeast3"}, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
  const matchId = String(request.data?.matchId || "").trim();
  const reporterApplicationId = String(request.data?.reporterApplicationId || "").trim();
  const type = String(request.data?.type || "").trim();
  if (!/^[\w-]{1,200}$/.test(matchId) || !/^[\w-]{1,200}$/.test(reporterApplicationId) ||
      !Object.prototype.hasOwnProperty.call(QUICK_MESSAGE_TYPES, type)) {
    throw new HttpsError("invalid-argument", "알림 유형 또는 만남 정보를 확인해주세요.");
  }
  // 관리자 권한만으로 다른 회원 명의의 메시지를 보내지 못합니다.
  await assertApplicationOwner(request, reporterApplicationId, {allowAdmin: false});
  const db = admin.firestore();
  const matchRef = db.collection("twoweeksMatches").doc(matchId);
  const now = Date.now();
  const attemptAtClient = new Date(now).toISOString();
  const reservation = await db.runTransaction(async (tx) => {
    const snap = await tx.get(matchRef);
    if (!snap.exists) throw new HttpsError("not-found", "현재 만남을 찾지 못했습니다.");
    const match = snap.data() || {};
    const participants = [String(match.maleApplicationId || ""), String(match.femaleApplicationId || "")];
    if (participants.some((id) => !id) || !participants.includes(reporterApplicationId)) {
      throw new HttpsError("permission-denied", "해당 만남 참여자가 아닙니다.");
    }
    if (match.status !== "confirmed" ||
        ["cancelled", "canceled", "completed", "failed"].includes(String(match.scheduleStatus || ""))) {
      throw new HttpsError("failed-precondition", "진행 중인 확정 만남에서만 알림을 보낼 수 있어요.");
    }
    const start = getMeetingStartMs(match);
    if (!start || seoulDateKey(now) !== seoulDateKey(start) ||
        now < start - 2 * 60 * 60 * 1000 || now > start + 6 * 60 * 60 * 1000) {
      throw new HttpsError("failed-precondition", "만남 당일, 약속 전후에만 사용할 수 있어요.");
    }
    if (type === "photo_updated" &&
        (!match.meetingArrival?.[reporterApplicationId] ||
         match.meetingArrival[reporterApplicationId].status !== "arrived" ||
         !match.meetingProofs?.[reporterApplicationId]?.photo?.url ||
         !(match.meetingProofs?.[reporterApplicationId]?.previousPhotos || []).length)) {
      throw new HttpsError("failed-precondition", "현장사진이 등록된 뒤에만 변경 알림을 보낼 수 있어요.");
    }
    const state = match.meetingQuickMessages?.[reporterApplicationId] || {};
    const attempted = Date.parse(String(state.lastAttemptAtClient || ""));
    const lastSuccessful = Date.parse(String(state.lastSentAtClient || ""));
    if (state.status === "sending" && Number.isFinite(attempted) && now - attempted < QUICK_MESSAGE_LOCK_MS) {
      return {status: "processing", sent: false};
    }
    if (Number.isFinite(attempted) && now - attempted < QUICK_MESSAGE_MIN_GAP_MS) {
      return {status: "cooldown", secondsRemaining: Math.ceil((QUICK_MESSAGE_MIN_GAP_MS - now + attempted) / 1000)};
    }
    if (state.lastType === type && Number.isFinite(lastSuccessful) && now - lastSuccessful < QUICK_MESSAGE_SAME_GAP_MS) {
      return {status: "cooldown", secondsRemaining: Math.ceil((QUICK_MESSAGE_SAME_GAP_MS - now + lastSuccessful) / 1000)};
    }
    const count = Number(state.attemptCount || 0);
    if (count >= QUICK_MESSAGE_MAX_PER_MATCH) return {status: "limit_reached"};
    const counterpartApplicationId = participants.find((id) => id !== reporterApplicationId);
    tx.set(matchRef, {meetingQuickMessages: {[reporterApplicationId]: {
      status: "sending", type, lastAttemptAtClient: attemptAtClient,
      attemptCount: count + 1, counterpartApplicationId,
      requestedAt: admin.firestore.FieldValue.serverTimestamp(),
    }}, updatedAt: admin.firestore.FieldValue.serverTimestamp()}, {merge: true});
    return {status: "locked", counterpartApplicationId};
  });
  if (reservation.status !== "locked") return reservation;

  let result = {status: "failed", sent: false};
  try {
    const [reporterSnap, counterpartSnap] = await Promise.all([
      db.collection("twoweeksApplications").doc(reporterApplicationId).get(),
      db.collection("twoweeksApplications").doc(reservation.counterpartApplicationId).get(),
    ]);
    if (!reporterSnap.exists || !counterpartSnap.exists) throw new Error("만남 참여자 정보를 찾지 못했습니다.");
    const reporter = reporterSnap.data() || {};
    const counterpart = counterpartSnap.data() || {};
    // 닫힌 매칭의 과거 화면이나 이미 새 소개로 넘어간 신청자는 전송하지 않습니다.
    const activeIds = [reporter.currentProposal?.matchId, counterpart.currentProposal?.matchId]
      .filter(Boolean).map(String);
    if (activeIds.some((id) => id !== matchId)) {
      throw new Error("현재 연결된 만남이 변경됐습니다.");
    }
    const phone = getPhone(counterpart);
    const isTest = [reporter, counterpart].some((entry) =>
      entry.testMode === true || /^0100000000[1-9]$/.test(getPhone(entry))
    );
    if (isTest) {
      result = {status: "test_skipped", sent: false, recorded: true};
    } else {
      if (!/^01[0-9]{8,9}$/.test(phone)) throw new Error("상대방 연락처를 확인할 수 없습니다.");
      const message = [
        "[투윅스] 상대방이 현장에서 알림을 보냈어요",
        QUICK_MESSAGE_TYPES[type],
        `신청현황: ${getDashboardUrl(counterpart)}`,
      ].join("\n");
      const response = await sendNcpMessage(phone, message);
      result = {status: "sent", sent: true, providerRequestId: response?.requestId || ""};
    }
  } catch (error) {
    console.error("[sendTwoWeeksMeetingQuickMessage] failed", error?.message || error);
    result = {status: "failed", sent: false};
  }
  const finishedAtClient = new Date().toISOString();
  try {
    await matchRef.set({meetingQuickMessages: {[reporterApplicationId]: {
      status: result.status, lastType: type,
      ...(result.status === "sent" || result.status === "test_skipped" ? {lastSentAtClient: finishedAtClient} : {}),
      finishedAtClient,
      ...(result.providerRequestId ? {providerRequestId: result.providerRequestId} : {}),
    }}, updatedAt: admin.firestore.FieldValue.serverTimestamp()}, {merge: true});
  } catch (error) {
    console.error("[sendTwoWeeksMeetingQuickMessage] status persist failed", error?.message || error);
    // 문자 전송 자체는 성공했을 수 있습니다. 재발송을 유도하지 않고 결과를 반환합니다.
    if (result.sent) return {status: "sent", sent: true, statusPersisted: false};
    throw new HttpsError("internal", "알림 결과 저장에 실패했습니다. 신청현황을 새로고침해주세요.");
  }
  if (result.status === "failed") throw new HttpsError("internal", "문자를 보내지 못했습니다. 잠시 뒤 다시 시도해주세요.");
  return result;
});

// 운영 지원 요청: 단순 버튼에서 끝나지 않도록 서버가 당일·참여자·중복요청을 검증합니다.
const MEETING_SUPPORT_TYPES = Object.freeze({
  late: "약 5분 늦어요",
  cannot_find: "상대방을 못 찾겠어요",
  need_help: "도움이 필요해요",
});
const SUPPORT_COOLDOWN_MS = 15 * 60 * 1000;
const SUPPORT_LOCK_MS = 2 * 60 * 1000;
const TEST_PHONE_REGEX = /^0100000000[1-9]$/;
const MEETING_TERMINAL_STATUSES = new Set(["cancelled", "canceled", "declined", "expired", "proposal_expired", "schedule_expired", "counterpart_expired"]);

function seoulDateKey(timestampMs) {
  return new Date(timestampMs + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const reportTwoWeeksMeetingIssue = onCall({ region: "asia-northeast3" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
  const matchId = String(request.data?.matchId || "").trim().slice(0, 200);
  const reporterApplicationId = String(request.data?.reporterApplicationId || "").trim().slice(0, 200);
  const issueType = String(request.data?.issueType || "").trim();
  if (!matchId || !reporterApplicationId || !Object.prototype.hasOwnProperty.call(MEETING_SUPPORT_TYPES, issueType)) {
    throw new HttpsError("invalid-argument", "지원 요청 정보를 확인해주세요.");
  }
  await assertApplicationOwner(request, reporterApplicationId);
  const db = admin.firestore();
  const ref = db.collection("twoweeksMatches").doc(matchId);
  const reporterRef = db.collection("twoweeksApplications").doc(reporterApplicationId);
  const reportKey = `${reporterApplicationId}_${issueType}`;
  const now = Date.now();
  const pendingAt = new Date(now).toISOString();

  const locked = await db.runTransaction(async (tx) => {
    const matchSnap = await tx.get(ref);
    if (!matchSnap.exists) throw new HttpsError("not-found", "만남 기록을 찾지 못했습니다.");
    const match = matchSnap.data() || {};
    const ids = [match.maleApplicationId, match.femaleApplicationId].map(v => String(v || ""));
    if (ids.some(v => !v) || !ids.includes(reporterApplicationId)) throw new HttpsError("permission-denied", "해당 만남의 참여자가 아닙니다.");
    if (MEETING_TERMINAL_STATUSES.has(String(match.status || "")) || MEETING_TERMINAL_STATUSES.has(String(match.scheduleStatus || ""))) {
      throw new HttpsError("failed-precondition", "종료되거나 취소된 만남에서는 요청할 수 없습니다.");
    }
    const start = getMeetingStartMs(match);
    if (!start || seoulDateKey(now) !== seoulDateKey(start) || now < start - 2 * 60 * 60 * 1000 || now > start + 6 * 60 * 60 * 1000) {
      throw new HttpsError("failed-precondition", "만남 당일, 약속 시간 전후에 사용할 수 있어요.");
    }
    const old = match?.meetingSupportReports?.[reportKey] || {};
    const last = Date.parse(old?.requestedAtClient || "");
    if (old?.status === "sending" && Number.isFinite(last) && now - last < SUPPORT_LOCK_MS) {
      return {status:"processing", reportKey};
    }
    if (Number.isFinite(last) && now - last < SUPPORT_COOLDOWN_MS && ["sent", "test_recorded"].includes(old?.status)) {
      return { status: "already_reported", sent: old.status === "sent", adminSms:old.adminSms || {}, counterpartSms:old.counterpartSms || {}, reportKey };
    }
    if (old?.status === "failed" && Number.isFinite(last) && now - last < 60 * 1000) {
      return {status:"failed", recorded:true, reportKey};
    }
    tx.set(ref, {
      meetingSupportReports: { [reportKey]: {
        type: issueType, label: MEETING_SUPPORT_TYPES[issueType], reporterApplicationId,
        counterpartApplicationId: ids.find(id=>id!==reporterApplicationId),
        status:"sending", requestedAtClient:pendingAt,
        requestedAt:admin.firestore.FieldValue.serverTimestamp(),
        attemptCount:Number(old.attemptCount || 0)+1,
      }},
      updatedAt:admin.firestore.FieldValue.serverTimestamp(),
    }, {merge:true});
    return {status:"locked", counterpartApplicationId:ids.find(id=>id!==reporterApplicationId),reportKey};
  });
  if (locked.status !== "locked") return locked;

  const reporterSnap = await reporterRef.get();
  const counterpartSnap = await db.collection("twoweeksApplications").doc(locked.counterpartApplicationId).get();
  const reporter = reporterSnap.data() || {};
  const counterpart = counterpartSnap.data() || {};
  // 지정 테스트 회원은 실제 운영자·상대에게 SMS가 나가지 않도록 합니다.
  const testMode = Boolean(reporter.testMode || counterpart.testMode || TEST_PHONE_REGEX.test(getPhone(reporter)) || TEST_PHONE_REGEX.test(getPhone(counterpart)));
  const label = MEETING_SUPPORT_TYPES[issueType];
  const adminMessage = [
    `[투윅스] 만남 당일 지원 요청: ${label}`,
    `매칭: ${matchId}`,
    `요청자 번호 끝자리: ${getPhone(reporter).slice(-4) || "확인 필요"}`,
    "관리자 매칭·일정 관리에서 접수 내역을 확인하고 조치해주세요.",
  ].join("\n");
  let adminSms = {status:"skipped",reason:"TEST_ACCOUNT"};
  let counterpartSms = {status:"skipped",reason:"ADMIN_ONLY"};
  if (!testMode) {
    adminSms = await sendTwoWeeksAdminSms({message:adminMessage,subject:"투윅스 만남 당일 지원"});
    if (["late", "cannot_find"].includes(issueType) && getPhone(counterpart)) {
      try {
        const lines = issueType === "late"
          ? ["[투윅스] 상대방이 약 5분 늦는다고 알려왔어요.", "예상 도착시간은 달라질 수 있습니다. 도움이 필요하면 운영자에게 문의해주세요."]
          : ["[투윅스] 상대방이 약속 장소에서 서로 찾기 어렵다고 알려왔어요.", "신청현황의 현장사진과 만남 전 한마디를 확인해주세요."];
        const resp = await sendNcpMessage(getPhone(counterpart), [
          ...lines,
          `신청현황: ${getDashboardUrl(counterpart)}`,
        ].join("\n"));
        counterpartSms = {status:"sent",requestId:resp?.requestId || ""};
      } catch (e) {
        console.error("[TwoWeeksMeetingSupport] counterpart notification failed",e?.message || e);
        counterpartSms = {status:"failed"};
      }
    } else if(["late", "cannot_find"].includes(issueType)) counterpartSms = {status:"failed",reason:"CONTACT_MISSING"};
  }
  const accepted = testMode || adminSms.status === "sent";
  const status = accepted ? (testMode ? "test_recorded" : "sent") : "failed";
  await ref.set({meetingSupportReports:{[reportKey]:{
    status, adminSms, counterpartSms, resolved:false,
    completedAt:admin.firestore.FieldValue.serverTimestamp(), completedAtClient:new Date().toISOString(),
  }}, updatedAt:admin.firestore.FieldValue.serverTimestamp()}, {merge:true});
  return {status,adminSms,counterpartSms,recorded:true};
});

// 운영자 확인 버튼은 별도 서버 인증을 거쳐서만 접수 상태를 바꿉니다.
const resolveTwoWeeksMeetingSupport = onCall({ region: "asia-northeast3" }, async (request) => {
  if (!request.auth || !(await isAdminUid(request.auth.uid))) {
    throw new HttpsError("permission-denied", "관리자만 처리할 수 있습니다.");
  }
  const matchId = String(request.data?.matchId || "").trim();
  const reportKey = String(request.data?.reportKey || "").trim();
  if (!/^[a-zA-Z0-9_-]{2,250}$/.test(matchId) || !/^[a-zA-Z0-9_-]{2,260}$/.test(reportKey)) {
    throw new HttpsError("invalid-argument", "지원 요청을 확인할 수 없습니다.");
  }
  const ref = admin.firestore().collection("twoweeksMatches").doc(matchId);
  await admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "매칭을 찾을 수 없습니다.");
    const report = snap.data()?.meetingSupportReports?.[reportKey];
    if (!report?.type) throw new HttpsError("not-found", "지원 요청이 없습니다.");
    if (report.resolved === true) return;
    tx.update(ref, {
      [`meetingSupportReports.${reportKey}.resolved`]: true,
      [`meetingSupportReports.${reportKey}.resolvedBy`]: request.auth.uid,
      [`meetingSupportReports.${reportKey}.resolvedAt`]: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return {ok:true};
});

module.exports = {
  resolveTwoWeeksMeetingSupport,
  reportTwoWeeksMeetingIssue,
  sendTwoWeeksMissingArrivalAlert,
  sendTwoWeeksArrivalConfirmation,
  sendTwoWeeksMeetingQuickMessage,
};
