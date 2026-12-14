const admin = require("firebase-admin");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onRequest } = require("firebase-functions/v2/https");
const { isReservedTwoWeeksTestPhone } = require("./twoWeeksTestAuth");

if (!admin.apps.length) admin.initializeApp();

const {BASE_PROPOSAL_COUNT, publicProposalCount, totalProposalCount} = require("./shared/twoWeeksPublicMetricPolicy");
const BACKFILL_VERSION = "all_proposals_v1";

const METRIC_COLLECTION = "twoweeksPublicMetrics";
const METRIC_DOCUMENT = "matchingProposals";
const EVENT_COLLECTION = "twoweeksPublicMetricEvents";

function isQaApplication(application = {}) {
  return application.testMode === true || application.isTest === true ||
    application.phoneIdentityVerification?.provider === "TEST_OTP" ||
    (typeof application.uid === "string" && application.uid.startsWith("twqa_")) ||
    [application.basic?.phoneNormalized, application.basic?.phone,
      application.phoneIdentityVerification?.phone, application.phone]
      .some((phone) => isReservedTwoWeeksTestPhone(phone));
}

const INTRODUCED_STATUSES = new Set(["proposed", "accepted", "mutualAccepted", "confirmed", "completed",
  "declined", "expired", "proposal_expired", "schedule_expired", "counterpart_expired", "cancelled", "canceled", "failed", "withdrawn"]);

function proposalParticipantIds(match = {}, includeHistorical = false) {
  const introduced = includeHistorical
    ? INTRODUCED_STATUSES.has(match.status) && match.proposalStatus !== "draft"
    : match.status === "proposed" && (!match.proposalStatus || match.proposalStatus === "proposed");
  if (!introduced ||
      match.testMode === true || match.isTest === true) return null;
  const ids = [match.maleApplicationId, match.femaleApplicationId];
  if (ids.some((id) => typeof id !== "string" || !id.trim() || id.includes("/")) || ids[0] === ids[1]) return null;
  return ids;
}

// A match is one pair, never two participants or two SMS deliveries.
// A durable ledger keyed by match ID makes trigger retries and document
// recreation idempotent. Existing documents do not fire on first deployment.
async function recordMatchingProposal(db, matchId, match, eventId = "", includeHistorical = false) {
  const ids = proposalParticipantIds(match, includeHistorical);
  if (!ids) return false;
  const ledgerRef = db.collection(EVENT_COLLECTION).doc(matchId);
  const metricRef = db.collection(METRIC_COLLECTION).doc(METRIC_DOCUMENT);
  return db.runTransaction(async (transaction) => {
    if ((await transaction.get(ledgerRef)).exists) return false;
    const participants = await Promise.all(ids.map((id) =>
      transaction.get(db.collection("twoweeksApplications").doc(id))));
    if (participants.some((item) => !item.exists || isQaApplication(item.data()))) return false;
    const counter = await transaction.get(metricRef);
    const count = publicProposalCount(counter.data()?.proposalCount);
    if (count === Number.MAX_SAFE_INTEGER) throw new Error("Matching proposal counter overflow");
    const updatedAt = admin.firestore.FieldValue.serverTimestamp();
    transaction.create(ledgerRef, { eventId: String(eventId), countedAt: updatedAt });
    transaction.set(metricRef, { proposalCount: count + 1, updatedAt }, { merge: true });
    return true;
  });
}

exports.countTwoWeeksMatchingProposal = onDocumentCreated({
  document: "twoweeksMatches/{matchId}", region: "asia-northeast3",
  retry: true, maxInstances: 10,
}, async (event) => {
  if (!event.data) return;
  await recordMatchingProposal(admin.firestore(), event.params.matchId, event.data.data(), event.id);
});

// The first public read reconciles older introductions with the same durable
// per-match ledger used by new triggers. Concurrent calls and partial retries
// can safely revisit already counted records.
async function backfillMatchingProposals(db) {
  const metricRef = db.collection(METRIC_COLLECTION).doc(METRIC_DOCUMENT);
  const state = await metricRef.get();
  if (state.data()?.historicalBackfillVersion === BACKFILL_VERSION) return;
  let cursor = "";
  let page;
  do {
    let query = db.collection("twoweeksMatches").orderBy(admin.firestore.FieldPath.documentId()).limit(200);
    if (cursor) query = query.startAfter(cursor);
    page = await query.get();
    for (const snapshot of page.docs) {
      await recordMatchingProposal(db, snapshot.id, snapshot.data(), "historical_backfill_v1", true);
    }
    cursor = page.docs[page.docs.length - 1]?.id || "";
  } while (page.size === 200);
  await metricRef.set({historicalBackfillVersion:BACKFILL_VERSION,
    historicalBackfilledAt:admin.firestore.FieldValue.serverTimestamp()}, {merge:true});
}

async function serveMatchingMetrics(request, response, db = admin.firestore()) {
  response.set("Access-Control-Allow-Origin", "*");
  response.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  response.set("Access-Control-Allow-Headers", "Content-Type");
  if (request.method === "OPTIONS") return response.status(204).send("");
  if (request.method !== "GET") return response.status(405).json({ error: "Method not allowed" });
  try {
    await backfillMatchingProposals(db);
    const metric = await db.collection(METRIC_COLLECTION).doc(METRIC_DOCUMENT).get();
    response.set("Cache-Control", "public, max-age=30, s-maxage=60");
    // Public response contains only an aggregate. No member or match IDs.
    const count = publicProposalCount(metric.data()?.proposalCount);
    return response.status(200).json({proposalCount:count, baseProposalCount:BASE_PROPOSAL_COUNT,
      totalProposalCount:totalProposalCount(count)});
  } catch (error) {
    console.error("[getTwoWeeksMatchingMetrics] failed", error);
    response.set("Cache-Control", "no-store");
    return response.status(503).json({ error: "Matching metrics unavailable" });
  }
}

exports.getTwoWeeksMatchingMetrics = onRequest({
  region: "asia-northeast3", cors: true, maxInstances: 10, timeoutSeconds:120,
}, (request, response) => serveMatchingMetrics(request, response));

exports.__testables = { isQaApplication, proposalParticipantIds, publicProposalCount,
  recordMatchingProposal, backfillMatchingProposals, serveMatchingMetrics };
