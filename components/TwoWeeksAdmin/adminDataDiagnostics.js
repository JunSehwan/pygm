// Read-only consistency checks across the admin's subscribed applications and matches.
// Never migrate, modify, or delete documents based on these heuristics.
const getText = (value) => String(value || "").trim();

export function inspectTwoWeeksAdminData(applications = [], matches = []) {
  const applicationRows = Array.isArray(applications) ? applications.filter(Boolean) : [];
  const matchRows = Array.isArray(matches) ? matches.filter(Boolean) : [];
  const byId = new Map(applicationRows.filter((row) => row.id).map((row) => [row.id, row]));
  const issues = [];
  const push = (kind, label, description, refs) => {
    issues.push({ kind, label, description, refs });
  };
  const pairCounts = new Map();
  const activeByApplication = new Map();
  const matchesById = new Map(matchRows.filter((row) => row.id).map((row) => [String(row.id), row]));
  const closedMatches = new Set(["completed", "cancelled", "canceled", "declined", "failed", "proposal_expired", "schedule_expired", "expired", "withdrawn", "counterpart_expired"]);
  const isActive = (match) => !closedMatches.has(getText(match.status));

  for (const match of matchRows) {
    const maleId = getText(match.maleApplicationId);
    const femaleId = getText(match.femaleApplicationId);
    const matchId = getText(match.id) || "(ID 없음)";
    if (!maleId || !femaleId) {
      push("match_party_missing", "매칭 문서 상대방 ID 누락", "신청자 참조 필드가 비어 있는 매칭입니다.", matchId);
      continue;
    }
    if (maleId === femaleId) {
      push("same_member_match", "자기 자신과 매칭", "남녀 신청자 ID가 동일합니다.", matchId);
    }
    const missing = [maleId, femaleId].filter((id) => !byId.has(id));
    if (missing.length) {
      push("orphan_match", "신청서 참조 누락", "매칭은 있지만 현재 신청서 목록에서 연결 회원을 찾을 수 없습니다. 탈퇴·이전 데이터인지 확인해주세요.", matchId);
    }
    const male = byId.get(maleId);
    const female = byId.get(femaleId);
    if ((male && male.basic?.gender !== "male") || (female && female.basic?.gender !== "female")) {
      push("gender_mismatch", "매칭 상대 성별 불일치", "매칭 문서의 남녀 구분과 현재 신청서의 성별이 다릅니다.", matchId);
    }
    const pairKey = `${maleId}__${femaleId}`;
    pairCounts.set(pairKey, [...(pairCounts.get(pairKey) || []), matchId]);
    if (isActive(match)) {
      for (const applicationId of [maleId, femaleId]) {
        activeByApplication.set(applicationId, [...(activeByApplication.get(applicationId) || []), matchId]);
      }
    }
    if (match.paymentGate?.status === "cleared" && Object.values(match.paymentGate.members || {}).some((entry) => entry.status !== "confirmed")) {
      push("payment_gate_conflict", "입금 승인·일정 진행 상태 충돌", "결제 확인이 완료됐지만 참여자별 승인 상태가 다릅니다.", matchId);
    }
    if (match.pricingPolicySnapshot?.version === "twoweeks_billing_2026_11_v1" &&
        !match.paymentGate?.members && isActive(match) && match.scheduleStatus !== "not_started") {
      push("missing_billing_gate", "신규 요금정책 결제 게이트 누락", "신규 정책을 적용한 매칭이지만 결제 확인 데이터가 없습니다.", matchId);
    }
  }

  for (const [id, matchIds] of activeByApplication.entries()) {
    if (matchIds.length > 1) push("duplicate_active_match", "진행 중 매칭 중복", "동일 신청자가 동시에 여러 활성 매칭에 연결돼 있습니다.", `${id}: ${matchIds.join(", ")}`);
  }
  // Past completed pairs are expected history; do not flag them as duplicates.
  for (const matchIds of pairCounts.values()) {
    if (matchIds.length > 1 && matchIds.filter((id) => isActive(matchesById.get(id) || {})).length > 1) {
      push("repeated_active_pair", "동일 남녀 진행 중 매칭 중복", "동일 조합으로 진행 중인 매칭이 복수 존재합니다.", matchIds.join(", "));
    }
  }

  for (const application of applicationRows) {
    const status = getText(application.matchingStatus);
    const currentId = getText(application.currentProposal?.matchId);
    const currentMatch = matchesById.get(currentId);
    const activeIds = activeByApplication.get(getText(application.id)) || [];
    if (currentId && !currentMatch) {
      push("orphan_current_proposal", "현재 소개 매칭 문서 없음", "신청서가 참조하는 매칭 문서가 현재 조회 목록에 없습니다. 조회 필터·권한도 확인해주세요.", getText(application.id));
    } else if (currentMatch && ![currentMatch.maleApplicationId, currentMatch.femaleApplicationId].includes(application.id)) {
      push("proposal_match_party_mismatch", "현재 소개 상대방 참조 오류", "현재 매칭 ID에 연결된 참여자와 신청서가 다릅니다.", getText(application.id));
    } else if (currentMatch && !isActive(currentMatch) && ["proposed", "accepted", "mutualAccepted", "confirmed"].includes(status)) {
      push("closed_match_still_active", "종료된 매칭이 현재 소개로 남음", "신청서의 진행 상태가 종료된 매칭을 참조하고 있습니다.", getText(application.id));
    }
    if (activeIds.length && currentId && !activeIds.includes(currentId)) {
      push("current_match_not_active", "신청서·매칭 상태 불일치", "현재 소개 ID와 활성 매칭의 ID가 다릅니다.", getText(application.id));
    }
    const deposit = application.deposit || {};
    if (["requested", "pending", "reviewing", "processing"].includes(deposit.refundRequest?.status) &&
        getText(application.nextRoundStatus) === "ready" && getText(application.matchingAvailability) === "active") {
      push("refund_active_matching", "환불 진행 중 매칭 참여", "반환 보류 금액을 신규 매칭에 사용하지 않도록 검토해주세요.", getText(application.id));
    }
    if (Number(deposit.balance) < 0) {
      push("negative_deposit", "보증금 음수 잔액", "가용 예치금 잔액을 확인해주세요.", getText(application.id));
    }
    if (application.billingBenefits?.externalFirstMeeting?.status === "approved" &&
        !application.billingBenefits.externalFirstMeeting.verifiedByUid) {
      push("unverified_external_payment", "외부 결제 확인 근거 누락", "관리자 승인 정보 없이 외부 결제 혜택이 활성화돼 있습니다.", getText(application.id));
    }
    // Read-only checks: never auto-apply a billing fix based on heuristics.
    const benefits = application.billingBenefits || {};
    const availableWaivers = benefits.feeWaivers?.available;
    if (availableWaivers !== undefined && (!Number.isSafeInteger(Number(availableWaivers)) || Number(availableWaivers) < 0)) {
      push("invalid_fee_waiver_balance", "이용료 면제권 수량 오류", "면제권 잔여 횟수를 확인해주세요. 자동 보정하지 않습니다.", getText(application.id));
    }
    const unusedFee = benefits.unusedFeeBalance;
    if (unusedFee !== undefined && (!Number.isSafeInteger(Number(unusedFee)) || Number(unusedFee) < 0)) {
      push("invalid_unused_fee_balance", "미사용 이용료 잔액 오류", "이용료 잔액이 정상 금액인지 확인해주세요.", getText(application.id));
    }
    const reviewHold = Number(deposit.pendingDeductionAmount || deposit.reviewHoldAmount || 0);
    if (reviewHold < 0 || !Number.isFinite(reviewHold) || reviewHold > Math.max(0, Number(deposit.balance || 0))) {
      push("deposit_hold_conflict", "보증금 차감 검토 금액 충돌", "차감 보류액이 현재 보증금 잔액보다 큰지 확인해주세요.", getText(application.id));
    }
    const external = benefits.externalFirstMeeting || {};
    if (external.status === "reserved" && !external.reservedMatchId) {
      push("external_reservation_missing_match", "외부 혜택 예약 매칭 누락", "혜택이 예약 상태지만 매칭 ID가 없어 중복 사용될 수 있습니다.", getText(application.id));
    }
    if (external.status === "used" && !external.usedMatchId) {
      push("external_benefit_used_without_match", "외부 혜택 사용 근거 누락", "첫 만남 혜택이 소진됐지만 해당 매칭 ID가 없습니다.", getText(application.id));
    }
    const proposal = application.currentProposal || {};
    const proposalStatus = getText(proposal.status || proposal.response);
    const hasCurrentProposal = Boolean(proposal.candidateApplicationId) &&
      !["expired", "declined", "cancelled", "canceled", "completed"].includes(proposalStatus);
    if (status === "not_started" && hasCurrentProposal) {
      push("ready_with_active_proposal", "매칭 대기·진행 제안 상태 충돌", "신청서는 매칭 대기 중이지만 진행 중인 제안 상대가 있습니다.", getText(application.id));
    }
    if (status === "not_started" && application.matchingAvailability === "paused") {
      push("ready_but_paused", "매칭 대기·일시정지 상태 충돌", "기본 상태는 대기 중이지만 참여 가능 상태가 일시정지입니다. 현재 후보 목록에서는 제외합니다.", getText(application.id));
    }
    if (application.reviewStatus === "approved" && application.status === "rejected") {
      push("approval_conflict", "승인·반려 상태 충돌", "리뷰와 신청 상태가 서로 다릅니다.", getText(application.id));
    }
  }

  return {
    applications: applicationRows.length,
    matches: matchRows.length,
    issueCount: issues.length,
    categories: [...new Set(issues.map((issue) => issue.kind))].length,
    issues,
  };
}
