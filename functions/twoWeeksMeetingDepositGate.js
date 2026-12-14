// Deposit gate: triggered after mutual acceptance, before selecting a meeting time.
// User-reported transfers NEVER count as paid; admin verifies bank transfer manually.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { assertApplicationOwner, isAdminUid } = require('./twoWeeksCallerAuth');
const { buildScheduleOpeningPatch } = require('./twoWeeksScheduleSubmission');
const { getBalance } = require('./twoWeeksDepositPolicy');
const isPaidMember = member => member?.policyVersion === 'twoweeks_billing_2026_11_v1';
const { isReservedTwoWeeksTestPhone } = require('./twoWeeksTestAuth');
const { sendOnce, sendNcpLms, getPhone, getDashboardUrl } = require('./twoWeeksMutualAcceptedNotification');

const MALE_REQUIRED = 20000;
const PAYMENT_ACCOUNT = Object.freeze({ bank: '신한은행', number: '110-650-812563', holder: '전세환' });
const paymentAccountLine = () => `${PAYMENT_ACCOUNT.bank} ${PAYMENT_ACCOUNT.number} (예금주 ${PAYMENT_ACCOUNT.holder})`;
const CLOSED = new Set(['declined','expired','proposal_expired','cancelled','canceled','completed','withdrawn','failed','schedule_expired']);
const nowIso = () => new Date().toISOString();
const isQa = (app = {}) => app.testMode === true || app.phoneIdentityVerification?.provider === 'TEST_OTP' || isReservedTwoWeeksTestPhone(getPhone(app));
const {getLegacyMeetingDeposit, isAdminDepositWaived} = require('./twoWeeksBillingPolicy');
function buildGate(male = {}, female = {}, opened = nowIso(), billingPair = null) {
  const members = {};
  for (const [index,app] of [male,female].entries()) {
    const paid=billingPair?.prepared?.[index]?.quote || null;
    const target = paid ? paid.depositRequired : getLegacyMeetingDeposit(app);
    const balance = Math.max(0, getBalance(app.deposit || {}));
    const depositDue = paid ? paid.depositDue : Math.max(0, target - balance);
    const feeDue = paid ? paid.feeDue : 0;
    const due=depositDue+feeDue;
    members[app.id] = {
      policyVersion:paid?.policyVersion || 'legacy',fee:paid?.fee || 0,
      feeDue,feeSource:paid?.feeSource || 'none',depositDue,
      requiredBalance:target, balanceAtRequest: balance, amountDue: due,
      status: due === 0 ? 'confirmed' : 'pending',
      method: due>0 ? 'bank_transfer' : paid?.externalFirstMeeting ? 'external_first_meeting' :
        target === 0 ? (isAdminDepositWaived(app) ? 'admin_deposit_waiver' : 'female_default_waiver') : 'existing_balance',
    };
  }
  return { phase:'before_schedule', status:'pending', openedAtClient:opened, dueAtClient: new Date(Date.parse(opened) + 86400000).toISOString(), members };
}
function fullyPaid(gate = {}) {
  const values = Object.values(gate.members || {});
  return values.length === 2 && values.every((v)=>v.status === 'confirmed');
}
function getPaymentMessage(app = {}, gate = {}) {
  const entry = gate.members?.[app.id] || {};
  const due = Number(entry.amountDue || 0);
  const url = getDashboardUrl(app, 'schedule');
  if (isPaidMember(entry)) {
    if (due <= 0) {
      const exempt = Number(entry.requiredBalance) === 0;
      const standard = app.basic?.gender === 'female' ? 10000 : 20000;
      return ['[투윅스] 만남 준비 안내',
        exempt ? `만남 보증금: ${standard.toLocaleString()}원 → 0원 (이번 만남 면제)` : '이번 만남 보증금 확인이 완료됐어요.',
        entry.feeSource === 'external_paid' ? '만남 이용료: 별도 플랫폼 결제 확인 완료' : '이번 만남 이용료 확인이 완료됐어요.',
        '상대방의 입금 확인 및 일정 조율이 끝나지 않으면 만남이 진행되지 않을 수 있어요.',
        '상대방의 확인 후 일정 조율이 시작됩니다.',url].join('\n');
    }
    return ['[투윅스] 만남 입금 안내','',
      `이번 만남 이용료: ${Number(entry.feeDue||0).toLocaleString()}원`,
      `보증금 부족분: ${Number(entry.depositDue||0).toLocaleString()}원`,
      `추가 입금 필요액: ${due.toLocaleString()}원`,
      paymentAccountLine(),
      '입금 후 신청현황의 「입금했어요」를 눌러주세요. 운영자가 확인한 뒤 일정 조율이 시작됩니다.',
      '입금·일정 조율이 완료되지 않으면 만남이 성사되지 않을 수 있어요.',url].join('\n');
  }
  return due > 0 ? [
    '[투윅스] 만남 보증금 안내', '',
    '서로 만남을 희망해주셨어요. 일정 조율 전에 보증금 입금을 부탁드려요.',
    `입금 필요액: ${due.toLocaleString()}원`,
    paymentAccountLine(),
    '입금 후 신청현황의 「입금했어요」를 눌러주세요. 운영자가 계좌 확인 후 일정을 열어드립니다.',
    '입금·일정 조율이 완료되지 않으면 만남이 성사되지 않을 수 있어요.',
    '입금 안내 후 24시간이 지나도 자동 차감되지는 않으며 운영자가 연락드릴 수 있어요.',url,
  ].join('\n') : [
    '[투윅스] 두 분의 만남 의사가 확인됐어요', '',
    entry.method === 'admin_deposit_waiver' ? '이번 만남 보증금이 면제됐어요.' :
      app.basic?.gender === 'female' ? '만남 보증금: 10,000원 → 0원 (기존 여성 면제 정책)' : '추가 입금할 보증금은 없어요.',
    '상대방의 입금 확인 및 일정 조율이 완료되지 않으면 만남이 성사되지 않을 수 있어요.',
    '별도 입금 없이 상대방의 확인 후 일정 조율이 시작됩니다.', url,
  ].join('\n');
}

async function sendGateNotice({db, matchId, app, gate, force = false}) {
  const entry = gate.members?.[app.id];
  const unpaid = ['pending', 'reported'].includes(entry?.status) && Number(entry?.amountDue) > 0;
  const confirmedWithBalance = entry?.status === 'confirmed' && Number(entry.requiredBalance) > 0;
  if (!entry || (force ? !unpaid : confirmedWithBalance)) return {applicationId:app.id,status:'not_needed'};
  const lock = db.collection('twoweeksNotificationLocks').doc(`depositGate_${matchId}_${app.id}`);
  const decision = await db.runTransaction(async tx => {
    const snap = await tx.get(lock);
    const prev = snap.exists ? snap.data() : {};
    const elapsed = Date.now() - Date.parse(prev?.attemptAtClient || '');
    if (!force && prev?.status === 'sent') return false;
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 300000 && prev?.status === 'sending') return false;
    tx.set(lock,{status:'sending',attemptAtClient:nowIso(),matchId,applicationId:app.id},{merge:true});
    return true;
  });
  if (!decision) return {applicationId:app.id,status:'already_sent'};
  let result;
  try {
    const phone = getPhone(app);
    if (isQa(app)) result = {status:'test_skipped',reason:'QA_ACCOUNT'};
    else if (!phone) result = {status:'skipped',reason:'NO_PHONE'};
    else {await sendNcpLms(phone,getPaymentMessage(app,gate),'투윅스 보증금 안내');result={status:'sent'};}
  }catch(error){result={status:'failed',reason:'SMS_SEND_FAILED'};console.error('[TwoWeeksGate] notice failed',matchId,app.id,error?.message);}
  await lock.set({...result,updatedAtClient:nowIso()},{merge:true});
  return {applicationId:app.id,...result};
}

async function manageMeetingDeposit(request, db = admin.firestore()) {
  const {action='',matchId='',applicationId=''} = request.data || {};
  if (!request.auth?.uid) throw new HttpsError('unauthenticated','로그인이 필요합니다.');
  if (!matchId || !['report_paid','confirm_payment','resend_notice','resend_final'].includes(action)) throw new HttpsError('invalid-argument','요청 정보를 확인해주세요.');
  const isAdmin = action !== 'report_paid';
  if (isAdmin && !(await isAdminUid(request.auth.uid))) throw new HttpsError('permission-denied','관리자만 처리할 수 있습니다.');
  if (!isAdmin) await assertApplicationOwner(request,applicationId,{allowAdmin:false});
  const mRef = db.collection('twoweeksMatches').doc(matchId);
  const processed = await db.runTransaction(async tx => {
    const mSnap = await tx.get(mRef);
    if (!mSnap.exists) throw new HttpsError('not-found','매칭을 찾지 못했습니다.');
    const match = mSnap.data() || {};
    if (CLOSED.has(match.status)) throw new HttpsError('failed-precondition','이미 종료된 소개입니다.');
    const ids = [match.maleApplicationId,match.femaleApplicationId];
    if (!ids[0] || !ids[1] || ids[0]===ids[1]) throw new HttpsError('failed-precondition','매칭 참여자를 확인해주세요.');
    if (action === 'resend_final') {
      if (match.status !== 'confirmed' || match.scheduleStatus !== 'confirmed') throw new HttpsError('failed-precondition','확정된 만남만 재안내할 수 있습니다.');
      return {resendFinal:true,ids,meeting:match.finalMeeting || match.schedule?.finalMeeting || {}};
    }
    if (action === 'confirm_payment' && match.paymentGate?.phase === 'before_schedule' &&
        match.paymentGate?.members?.[applicationId]?.status === 'confirmed' &&
        ['ready','needs_first_choice','waiting_counterpart','needs_final_choice','confirmed'].includes(match.scheduleStatus)) {
      return {alreadyConfirmed:true,ids,gate:match.paymentGate};
    }
    if (match.scheduleStatus !== 'deposit_pending' || match.paymentGate?.phase !== 'before_schedule') {
      throw new HttpsError('failed-precondition','현재 매칭은 일정 조율 전 보증금 확인 단계가 아닙니다.');
    }
    const gate = match.paymentGate || {};
    const entries = gate.members || {};
    // Never open schedule for a stale match or a withdrawn/unapproved participant.
    // All reads precede writes, so Firestore can retry the transaction safely.
    if (action === 'confirm_payment' || action === 'report_paid') {
      const participantSnaps = await Promise.all(ids.map(id=>tx.get(db.collection('twoweeksApplications').doc(id))));
      if (participantSnaps.some(snap=>!snap.exists || snap.data()?.currentProposal?.matchId !== matchId ||
            snap.data()?.status !== 'approved' || snap.data()?.reviewStatus !== 'approved' ||
            snap.data()?.withdrawal?.status === 'completed')) {
        throw new HttpsError('failed-precondition','현재 매칭 참여자 상태가 달라 입금 확인을 중단했습니다.');
      }
    }
    if (action === 'resend_notice') {
      if (applicationId && !ids.includes(applicationId)) throw new HttpsError('invalid-argument','해당 회원은 매칭 참여자가 아닙니다.');
      return {resend:true,ids:applicationId ? [applicationId] : ids,gate};
    }
    if (!ids.includes(applicationId)) throw new HttpsError('permission-denied','해당 회원은 매칭 참여자가 아닙니다.');
    const entry = entries[applicationId];
    if (!entry) throw new HttpsError('failed-precondition','보증금 요청 내역이 없습니다.');
    if (entry.status === 'confirmed') return {alreadyConfirmed:true,ids,gate};
    if (action === 'report_paid') {
      tx.update(mRef,{[`paymentGate.members.${applicationId}.status`]:'reported',[`paymentGate.members.${applicationId}.reportedAtClient`]:nowIso(),updatedAt:admin.firestore.FieldValue.serverTimestamp()});
      return {reported:true,ids};
    }
    const aRef=db.collection('twoweeksApplications').doc(applicationId);
    const aSnap=await tx.get(aRef);
    if (!aSnap.exists || aSnap.data()?.currentProposal?.matchId !== matchId) throw new HttpsError('failed-precondition','현재 소개의 회원정보가 아닙니다.');
    const app=aSnap.data();
    const due=Number(entry.amountDue||0);
    if (isPaidMember(entry) ? (due <= 0 || due > 25000 || due !== Number(entry.feeDue||0)+Number(entry.depositDue||0)) : (app.basic?.gender !== 'male' || due <= 0 || due > MALE_REQUIRED)) throw new HttpsError('failed-precondition','입금 확인 대상 금액이 올바르지 않습니다.');
    const before = Math.max(0,getBalance(app.deposit || {}));
    // Do not write to a previous match's ledger; this action is idempotent via paymentGate status.
    const after = before + due;
    const history=Array.isArray(app.deposit?.history)?app.deposit.history:[];
    const entryId=`meeting_deposit_${matchId}_${applicationId}`;
    if(history.some(h=>h?.id===entryId)) throw new HttpsError('already-exists','이미 처리된 입금 내역입니다.');
    const nextMembers={...entries,[applicationId]:{...entry,status:'confirmed',confirmedAtClient:nowIso(),confirmedByUid:request.auth.uid}};
    const nextGate={...gate,members:nextMembers};
    const opened=fullyPaid(nextGate);
    tx.update(aRef, isPaidMember(entry) ? {
      ...require('./twoWeeksBillingLifecycle').paymentApprovalFields({...app,id:applicationId},{...entry,depositRequired:entry.requiredBalance ?? entry.depositRequired},matchId,request.auth.uid,nowIso()),
      updatedAt:admin.firestore.FieldValue.serverTimestamp(),
    } : {
      'deposit.status':'confirmed','deposit.policy':'required','deposit.waived':false,
      'deposit.requiredBalance':MALE_REQUIRED,'deposit.amount':MALE_REQUIRED,
      'deposit.balance':after,'deposit.topUpRequiredAmount':Math.max(0,MALE_REQUIRED-after),
      'deposit.participationEligible':after>=MALE_REQUIRED,
      'deposit.totalDeposited':Number(app.deposit?.totalDeposited||0)+due,
      'deposit.history':[...history,{id:entryId,type:before>0?'top_up':'initial_deposit',reason:'meeting_after_mutual_accept',matchId,amount:due,balanceAfter:after,adminUid:request.auth.uid,createdAtClient:nowIso()}],
      updatedAt:admin.firestore.FieldValue.serverTimestamp(),
    });
    if(opened){
      const patch=buildScheduleOpeningPatch(match);
      tx.set(mRef,{...patch,paymentGate:{...nextGate,status:'cleared',clearedAtClient:nowIso()},updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
      for (const id of ids) tx.update(db.collection('twoweeksApplications').doc(id),{scheduleStatus:'ready',updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    }else tx.update(mRef,{paymentGate:nextGate,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    return {confirmed:true,opened,ids,gate:nextGate};
  });
  if (processed.reported || processed.alreadyConfirmed) return {ok:true,...processed};
  const apps=await Promise.all(processed.ids.map(async id=>{const snap=await db.collection('twoweeksApplications').doc(id).get();return snap.exists?{id:snap.id,...snap.data()}:null;}));
  if (processed.resend) {
    const notices=await Promise.all(apps.filter(Boolean).map(app => {
      if (app.currentProposal?.matchId !== matchId || app.status !== 'approved' || app.reviewStatus !== 'approved' || app.withdrawal?.status === 'completed') {
        return {applicationId:app.id,status:'not_needed'};
      }
      return sendGateNotice({db,matchId,app,gate:processed.gate,force:true});
    }));
    return {ok:true,notices};
  }
  if (processed.resendFinal) {
    const when=processed.meeting.finalTimeChoice?.dateLabel || processed.meeting.dateLabel || '';
    const time=processed.meeting.finalTimeChoice?.timeLabel || processed.meeting.timeLabel || '';
    const place=processed.meeting.placeName || processed.meeting.finalPlaceChoice?.cafeName || '';
    const notifications=[];
    for (const app of apps.filter(Boolean)){
      const phone=getPhone(app);
      if (isQa(app)) notifications.push({applicationId:app.id,status:'test_skipped'});
      else if(!phone) notifications.push({applicationId:app.id,status:'skipped'});
      else try {await sendNcpLms(phone,`[투윅스] 만남 확정 안내\n${when} ${time}\n${place}\n${processed.meeting.mapUrl||''}\n신청현황: ${getDashboardUrl(app,'schedule')}`);notifications.push({applicationId:app.id,status:'sent'});}catch(error){notifications.push({applicationId:app.id,status:'failed'});}
    }
    await mRef.set({finalMeetingSms:{resendResults:notifications},updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
    return {ok:true,notifications};
  }
  if(processed.opened){
    const notifications=[];
    for (const app of apps.filter(Boolean)){
      if(isQa(app)){notifications.push({applicationId:app.id,status:'test_skipped'});continue;}
      try { notifications.push(await sendOnce({db,matchId,application:app})); }
      catch(error){notifications.push({applicationId:app.id,status:'failed'});}
    }
    await mRef.set({scheduleOpeningNotification:{results:notifications,updatedAtClient:nowIso()}},{merge:true});
    return {ok:true,meetingConfirmed:false,scheduleOpened:true,notifications};
  }
  return {ok:true,confirmed:true,scheduleOpened:false};
}
const manageTwoWeeksMeetingDeposit=onCall({region:'asia-northeast3',timeoutSeconds:60},request=>manageMeetingDeposit(request));
module.exports={MALE_REQUIRED,buildGate,fullyPaid,getPaymentMessage,manageMeetingDeposit,manageTwoWeeksMeetingDeposit,sendGateNotice};
