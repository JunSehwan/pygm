// Expected duplicate responses are a navigation outcome, never a fatal form error.
export function existingRegistrationReason(error = {}) {
  const details = error?.details || {};
  if (details.duplicateKind === 'identity') return 'identity';
  if (details.duplicateKind === 'phone') return 'phone';
  const message = String(error?.message || '');
  const duplicate = error?.existingApplication === true || String(error?.code || '').includes('already-exists') ||
    /이미 가입|기존 신청|등록된 신청|등록된 본인인증/.test(message);
  if (!duplicate) return '';
  // The generic phrase "연락처 또는 본인인증 정보" is not proof of a changed phone.
  return /동일한 본인|동일인|연락처를 변경|연락처가 변경/.test(message) ? 'identity' : 'phone';
}
