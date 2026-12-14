// Read-only admin view: fee-waiver grants and externally paid first meeting are distinct.
const validCount = (v) => Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : 0;
export function summarizeBillingBenefits(application = {}) {
  const benefit = application.billingBenefits || {};
  const waiver = benefit.feeWaivers || {};
  const feeHistory = Array.isArray(benefit.feeHistory) ? benefit.feeHistory : [];
  const external = benefit.externalFirstMeeting || {};
  const externalLabels = {
    approved: '결제 확인 · 첫 만남 미사용', reserved: '첫 만남에 적용 중',
    used: '첫 만남 사용 완료', revoked: '외부 결제 취소',
  };
  return {
    waivedAvailable: validCount(waiver.available),
    waivedUsed: validCount(waiver.used),
    waivedGranted: waiver.granted === undefined ? null : validCount(waiver.granted),
    externalStatus: external.revokedForFuture ? `외부 결제 취소 · 향후 재사용 제한 (${externalLabels[external.status] || '기록 유지'})` : externalLabels[external.status] || '미승인',
    externalApproved: ['approved','reserved','used'].includes(external.status),
    reservedSource: benefit.reservedFeeSource || '',
    paymentCount: feeHistory.filter(x => x.type === 'bank_payment').length,
    usedFeeCount: feeHistory.filter(x => x.type === 'consumed').length,
    feeHistory: feeHistory.slice(-6).reverse().map(row => ({
      id:String(row.id || ''), type: row.type || '', amount:validCount(row.amount),
      source:row.source || '', matchId:row.matchId || '',
      at: row.atClient || row.createdAtClient || '',
    })),
  };
}
