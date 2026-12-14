import { inspectTwoWeeksAdminData } from "./adminDataDiagnostics.js";
import { isCurrentNoResponseAdminReview } from "./noResponseReviewModel.mjs";

const CLOSED = new Set(["cancelled", "canceled", "completed", "declined", "proposal_expired", "schedule_expired", "expired", "failed", "withdrawn"]);

export function getAdminTodoCounts(applications = [], matches = []) {
  const apps = Array.isArray(applications) ? applications : [];
  const rows = Array.isArray(matches) ? matches : [];
  const review = apps.filter((a) => !a.testMode && ["pending", "reviewing", ""].includes(String(a.reviewStatus || ""))).length;
  const incomplete = apps.filter((a) => !a.testMode && a.reviewStatus === "incomplete").length;
  const payment = rows.filter((m) => !CLOSED.has(m.status) && m.scheduleStatus === "deposit_pending" && Object.values(m.paymentGate?.members || {}).some((entry) => ["pending", "reported"].includes(entry?.status))).length;
  const schedule = rows.filter((m) => !CLOSED.has(m.status) && ["ready", "needs_first_choice", "waiting_counterpart", "needs_final_choice"].includes(m.scheduleStatus)).length;
  const meeting = rows.filter((m) => !CLOSED.has(m.status) && m.scheduleStatus === "confirmed" && ["support_requested", "no_show_reported"].includes(m.meetingStatus)).length;
  const refund = apps.filter((a) => a.deposit?.refundRequest?.status === "requested").length;
  const noShow = rows.filter((m) => ["pending", "reported", "needs_review"].includes(m.noShowReviewStatus)).length;
  const noResponseReview = apps.filter((a) => !a.testMode && !a.isDummy && isCurrentNoResponseAdminReview(a)).length;
  const cancellationReview = rows.filter((m) => m.status === 'cancelled' && m.cancellation?.reviewStatus === 'pending').length;
  const feeRefund = apps.filter(a=>a.billingBenefits?.feeRefundRequest?.status==='requested').length;
  const paidOutcomeReview = rows.filter(m=>m.feedbackStatus==='paid_review_pending').length;
  const giftVoucher = apps.filter(a => a.billingBenefits?.giftVoucher?.status === 'pending').length;
  const diagnostic = inspectTwoWeeksAdminData(apps, rows).issueCount;
  return { review, incomplete, payment, schedule, meeting, refund, noShow, noResponseReview, cancellationReview, paidOutcomeReview, feeRefund, giftVoucher, diagnostic };
}

