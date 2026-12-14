import { useEffect, useMemo, useState } from "react";
import { ActionButton, FieldRow, InfoBox, Section, StatCard, StatusBadge } from "./AdminCommon";
import { formatDate, getScheduleReminderTargetIds } from "./utils";
import { isTerminalProposalStatus } from "../TwoWeeksProposal/proposalLifecycle";
import {
  getProposalResponseDueAtClient,
  getScheduleStageDueAtClient,
} from "../TwoWeeksShared/schedulePolicy";

function getScheduleStatus(match = {}) {
  if (isTerminalProposalStatus(match?.status)) return match.status;
  return match.scheduleStatus || match?.schedule?.status || match.status || "not_started";
}

function getStatusTone(status = "") {
  if (["confirmed", "schedule_confirmed"].includes(status)) return "good";
  if (["place_pending", "deposit_pending", "ready", "needs_first_choice", "waiting_counterpart", "needs_final_choice"].includes(status)) return "warn";
  if (["cancelled", "canceled", "failed", "declined", "expired", "proposal_expired", "schedule_expired", "counterpart_expired"].includes(status)) return "bad";
  if (["mutualAccepted"].includes(status)) return "good";
  return "default";
}

function getStatusLabel(status = "") {
  const labels = {
    proposed: "후보 응답 대기",
    accepted: "일부 수락",
    declined: "거절 발생",
    proposal_expired: "제안 기한 종료",
    schedule_expired: "일정 기한 종료",
    counterpart_expired: "상대 선택 기한 종료",
    expired: "기한 종료",
    cancelled: "취소",
    canceled: "취소",
    failed: "종료",
    mutualAccepted: "양쪽 수락",
    ready: "일정 선택 대기",
    needs_first_choice: "일정 선택 대기",
    waiting_counterpart: "상대 선택 대기",
    needs_final_choice: "상대 선택 대기",
    place_pending: "일정 선택 마무리 중",
    deposit_pending: "일정조율 전 보증금 확인",
    confirmed: "확정 완료",
    not_started: "대기",
  };

  return labels[status] || status || "-";
}

function getFinalChoice(match = {}) {
  return match?.schedule?.finalChoice || match?.schedule?.selectedChoice || match?.finalMeeting || {};
}

function formatChoice(choice = {}) {
  return [choice.dateLabel, choice.timeLabel, choice.area].filter(Boolean).join(" · ") || "-";
}

function getDueAt(match = {}) {
  const status = getScheduleStatus(match);
  const schedule = match.schedule || {};

  if (status === "place_pending") return schedule.placeConfirmDueAtClient || "";
  if (status === "confirmed") return "";
  if (status === "deposit_pending") return match?.paymentGate?.dueAtClient || "";

  return getScheduleStageDueAtClient(schedule, status);
}

function getMeetingWindowLabel(match = {}) {
  const policy = match?.schedulePolicy || {};
  const start = String(policy.windowStartDateKey || "").replaceAll("-", ".");
  const end = String(policy.windowEndDateKey || "").replaceAll("-", ".");

  if (start && end) return `${start} ~ ${end}`;
  return "기존 매칭";
}

function isExpired(value) {
  if (!value) return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed) && parsed <= Date.now();
}

function getFinalSmsSummary(match) {
  const sms = match.finalMeetingSms || {};
  const retries = Array.isArray(sms.resendResults) ? sms.resendResults : [];
  const labels = { sent: "발송 완료", failed: "발송 실패", skipped: "발송 제외", test_skipped: "테스트 제외" };
  const people = [
    [match.maleApplicationId, match.maleName || "남성", sms.male],
    [match.femaleApplicationId, match.femaleName || "여성", sms.female],
  ];
  return people.flatMap(([id, name, original]) => {
    const status = retries.find((result) => result?.applicationId === id)?.status || original?.status;
    return status ? [`${name} ${labels[status] || "확인 필요"}`] : [];
  }).join(" · ");
}

function getMatchName(match = {}) {
  return `${match.maleName || match.maleApplicationId || "남성"} ↔ ${match.femaleName || match.femaleApplicationId || "여성"}`;
}

function PlaceForm({ match, onConfirm, busyId }) {
  const finalChoice = getFinalChoice(match);
  const [form, setForm] = useState({
    placeName: match?.finalMeeting?.placeName || "",
    address: match?.finalMeeting?.address || "",
    mapUrl: match?.finalMeeting?.mapUrl || "",
    memo: match?.finalMeeting?.memo || "각자 음료 주문 후 60분 정도 가볍게 대화해주세요.",
  });

  const disabled = busyId === `confirmSchedule:${match.id}` || !finalChoice?.id || !form.placeName.trim();

  return (
    <div className="grid gap-3 border border-orange-200 bg-orange-50 p-4">
      <div>
        <div className="text-xs font-bold text-orange-700">선택된 일정</div>
        <div className="mt-1 text-base font-bold tracking-[-0.03em] text-zinc-950">
          {formatChoice(finalChoice)}
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        <input
          value={form.placeName}
          onChange={(event) => setForm((prev) => ({ ...prev, placeName: event.target.value }))}
          placeholder="장소명 예: 강남역 카페 OOO"
          className="h-10 border border-zinc-200 bg-white px-3 text-sm font-bold outline-none focus:border-zinc-950"
        />
        <input
          value={form.address}
          onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))}
          placeholder="주소"
          className="h-10 border border-zinc-200 bg-white px-3 text-sm font-bold outline-none focus:border-zinc-950"
        />
        <input
          value={form.mapUrl}
          onChange={(event) => setForm((prev) => ({ ...prev, mapUrl: event.target.value }))}
          placeholder="지도 링크"
          className="h-10 border border-zinc-200 bg-white px-3 text-sm font-bold outline-none focus:border-zinc-950 md:col-span-2"
        />
        <textarea
          value={form.memo}
          onChange={(event) => setForm((prev) => ({ ...prev, memo: event.target.value }))}
          placeholder="안내 메모"
          rows={3}
          className="border border-zinc-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:border-zinc-950 md:col-span-2"
        />
      </div>

      <div className="flex justify-end">
        <ActionButton
          tone="good"
          disabled={disabled}
          onClick={() => onConfirm(match, form)}
        >
          일정·장소 최종 확정
        </ActionButton>
      </div>
    </div>
  );
}

function MeetingDepositAdminPanel({match,onConfirmDeposit,onResendDeposit,busyId}) {
  const gate=match.paymentGate||{};
  const rows=[[match.maleApplicationId,match.maleName||"남성"],[match.femaleApplicationId,match.femaleName||"여성"]];
  const overdue=gate.dueAtClient && Date.parse(gate.dueAtClient)<Date.now();
  return <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
    <div className="text-[15px] font-extrabold text-amber-950">{gate.phase === "before_schedule" ? "양쪽 수락 · 일정조율 전 보증금 확인" : "일정 잠정 합의 · 보증금 확인"}</div>
    <p className="mt-1 text-xs font-medium leading-5 text-amber-900">은행 입금 내역을 확인한 뒤 승인해주세요. 회원별 적용 정책에 따라 이용료·보증금 부족분을 확인합니다.</p>
    <div className="mt-2 text-xs font-semibold text-amber-900">입금 권장 기한: {gate.dueAtClient?formatDate(gate.dueAtClient):"확인 필요"} {overdue?"· 기한 초과: 운영자 연락 및 재조율 필요":""}</div>
    <div className="mt-3 grid gap-2">
      {rows.map(([id,name])=>{
        const member=gate.members?.[id]||{};
        const paid=member.status==="confirmed";
        const female=id===match.femaleApplicationId;
        const due=Number(member.amountDue||0);
        return <div key={id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white px-3 py-3">
          <div className="min-w-0 text-sm font-bold text-zinc-800">{name} · {member.policyVersion === "twoweeks_billing_2026_11_v1" ?
            <span>이용료 {Number(member.feeDue||0).toLocaleString()}원 · 보증금 부족분 {Number(member.depositDue||0).toLocaleString()}원 · {due ? `입금 필요 ${due.toLocaleString()}원` : "추가 입금 없음"}</span> :
            female ? <span className="text-blue-700">기존 여성 보증금 면제</span> :
            <span>{Number(member.requiredBalance||20000).toLocaleString()}원 · {due ? `입금 필요 ${due.toLocaleString()}원` : "기존 잔액 충족"}</span>} {paid?"· 확인 완료":member.status==="reported"?"· 입금 알림 접수":"· 입금 대기"}</div>
          {!paid && due > 0 && (member.policyVersion === "twoweeks_billing_2026_11_v1" || !female) && <button type="button" disabled={Boolean(busyId)} onClick={()=>onConfirmDeposit?.(match,id,due)} className="min-h-[42px] rounded-lg bg-[#2456a6] px-4 text-xs font-bold text-white disabled:opacity-50">은행 확인 후 입금 승인</button>}
        </div>;
      })}
    </div>
    <button type="button" disabled={Boolean(busyId)} onClick={()=>onResendDeposit?.(match)} className="mt-3 min-h-[42px] rounded-lg border border-amber-300 bg-white px-4 text-xs font-bold text-amber-950 disabled:opacity-50">미입금자 입금 안내 재발송</button>
  </div>;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
function toKstInputValue(value = "") {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 16) : "";
}

function isQaApplication(application = {}) {
  const phone = String(application?.basic?.phoneNormalized || application?.basic?.phone || "").replace(/\D/g, "");
  return application?.testMode === true && /^0100000000[1-9]$/.test(phone);
}

// Display gate only. The Cloud Function additionally verifies the exact owner
// phone, PortOne identity, admin UID and current match before writing anything.
function isQaOwnerApplication(application = {}, adminUid = "") {
  const phone = String(application?.basic?.phoneNormalized || application?.basic?.phone || "").replace(/\D/g, "");
  return Boolean(
    adminUid && application?.uid === adminUid &&
    application?.testMode === false &&
    phone.endsWith("1252") &&
    application?.applicantAuthProvider === "firebase_auth" &&
    application?.basic?.phoneVerified === true &&
    application?.phoneIdentityVerification?.verified === true &&
    application?.phoneIdentityVerification?.provider === "PORTONE"
  );
}

function QaMeetingTimePanel({ match, onSetQaMeetingTime, busyId }) {
  const initial = match?.finalMeeting?.startAtClient || match?.finalMeeting?.finalTimeChoice?.startAtClient || "";
  const [value, setValue] = useState(() => toKstInputValue(initial));
  useEffect(() => { setValue(toKstInputValue(initial)); }, [initial]);
  const busy = Boolean(busyId);
  const quickSet = (offsetMinutes) => setValue(toKstInputValue(new Date(Date.now() + offsetMinutes * 60000).toISOString()));
  return (
    <div className="mt-4 rounded-xl border border-dashed border-indigo-300 bg-indigo-50 p-4">
      <div className="text-sm font-extrabold text-indigo-950">QA 전용 · 만남 일시 직접 설정</div>
      <p className="mt-1 text-xs leading-5 text-indigo-800">한국시간(KST) 기준. 테스트 회원 2명 또는 테스트 회원 1명과 본인인증된 관리자 본인 계정으로 구성된 확정 매칭만 변경할 수 있습니다. 다른 실회원과 알림·도착·피드백이 시작된 매칭은 변경할 수 없습니다.</p>
      <label className="mt-3 block text-xs font-bold text-indigo-950" htmlFor={`qa-meeting-${match.id}`}>테스트할 만남 날짜와 시간</label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input id={`qa-meeting-${match.id}`} type="datetime-local" step="60" value={value} onChange={(event) => setValue(event.target.value)} className="min-h-[44px] min-w-[230px] flex-1 rounded-lg border border-indigo-200 bg-white px-3 text-sm font-semibold text-zinc-900" />
        <button type="button" disabled={!value || busy} onClick={() => onSetQaMeetingTime?.(match, value)} className="min-h-[44px] rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white disabled:opacity-50">{busyId === `qaMeetingTime:${match.id}` ? "저장 중..." : "테스트 일정 저장"}</button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[["10분 뒤", 10], ["5분 전", -5], ["70분 전", -70]].map(([label, minutes]) => <button key={label} type="button" disabled={busy} onClick={() => quickSet(minutes)} className="rounded-full border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 disabled:opacity-50">{label}</button>)}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-indigo-700">현재 시각 기준 2시간 전 ~ 14일 뒤. 저장은 매칭·양쪽 회원 DB에 동시에 반영됩니다. 자동 문자 발송은 하지 않지만, 새 시각에 도달하면 기존 스케줄러의 QA 시나리오가 실행될 수 있습니다.</p>
    </div>
  );
}

function MatchScheduleCard({ match, isQaMatch, onSetQaMeetingTime, onConfirmSchedule, onSendReminder, onResolveSupport, onConfirmDeposit, onResendDeposit, onResendFinal, busyId }) {
  const status = getScheduleStatus(match);
  const finalChoice = getFinalChoice(match);
  const firstChoices = Array.isArray(match?.schedule?.firstChoices) ? match.schedule.firstChoices : [];
  const dueAt = getDueAt(match);
  const responseDueAt = getProposalResponseDueAtClient(match);
  const expired = status !== "deposit_pending" && isExpired(dueAt);
  const reminderBusy = busyId === `scheduleReminder:${match.id}`;
  const smsSummary = status === "confirmed" ? getFinalSmsSummary(match) : "";

  return (
    <div className="border border-zinc-200 bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-base font-bold tracking-[-0.035em] text-zinc-950">
            {getMatchName(match)}
          </div>
          <div className="mt-1 text-xs font-bold text-zinc-400">
            {match.roundId || "-"} · 생성 {formatDate(match.createdAt)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {expired ? <StatusBadge value="기한 초과" tone="bad" /> : null}
          <StatusBadge value={getStatusLabel(status)} tone={getStatusTone(status)} />
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <InfoBox label="응답 기한" value={responseDueAt ? formatDate(responseDueAt) : "2일 내"} />
        <InfoBox label="현재 단계 기한" value={dueAt ? formatDate(dueAt) : "24시간 내"} />
        <InfoBox label="만남 후보 주말" value={getMeetingWindowLabel(match)} />
        <InfoBox label="사진 공개" value="제안 단계부터 선명하게 공개" />
      </div>

      <div className="mt-4 border border-zinc-200 px-4">
        <FieldRow label="남성" value={match.maleName || match.maleApplicationId || "-"} />
        <FieldRow label="여성" value={match.femaleName || match.femaleApplicationId || "-"} />
        <FieldRow label="1차 후보" value={firstChoices.length ? firstChoices.map(formatChoice).join(" / ") : "-"} />
        <FieldRow label="최종 일정" value={formatChoice(finalChoice)} />
        <FieldRow label={status === "deposit_pending" ? "진행 장소" : "확정 장소"} value={match?.finalMeeting?.placeName || match?.schedule?.finalMeeting?.placeName || match?.tentativeMeeting?.placeName || match?.schedule?.tentativeMeeting?.placeName || "-"} />
      </div>

      {match?.meetingSupportReports && Object.keys(match.meetingSupportReports).length > 0 ? (
        <div className="mt-4 border border-solid border-rose-300 bg-rose-50 p-4">
          <div className="text-sm font-extrabold text-rose-900">만남 당일 지원 요청</div>
          {Object.entries(match.meetingSupportReports).filter(([,report])=>report?.type).map(([key,report])=><div key={key} className="mt-2 flex flex-wrap justify-between gap-2 border-t border-rose-200 pt-2 text-xs text-rose-900">
            <span><strong>{report.label || report.type}</strong> · 요청자 {String(report.reporterApplicationId || "").slice(-8)}</span>
            <span className="flex items-center gap-3">{report.requestedAtClient ? formatDate(report.requestedAtClient) : ""} · 문자 {report.adminSms?.status === "sent" ? "발송" : report.adminSms?.status === "skipped" ? "미발송" : report.status || "확인 중"}{report.resolved ? <span className="font-extrabold text-emerald-800">확인 완료</span> : <button type="button" disabled={Boolean(busyId)} onClick={()=>onResolveSupport?.(match.id,key)} className="rounded-lg border border-solid border-rose-400 bg-white px-3 py-1.5 font-extrabold text-rose-900 disabled:opacity-50">{busyId === `resolveSupport:${match.id}:${key}` ? "처리 중..." : "대응 완료 표시"}</button>}</span>
          </div>)}
          <p className="mt-3 text-[11px] text-rose-800">문자 발송 여부와 무관하게 접수 기록을 확인하고 운영자가 직접 대응해주세요.</p>
        </div>
      ) : null}

      {getScheduleReminderTargetIds(match).length ? (
        <div className="mt-4 flex justify-end">
          <ActionButton
            tone="default"
            disabled={reminderBusy}
            onClick={() => onSendReminder?.(match)}
          >
            일정 리마인드 문자
          </ActionButton>
        </div>
      ) : null}

      {status === "deposit_pending" ? <MeetingDepositAdminPanel match={match} onConfirmDeposit={onConfirmDeposit} onResendDeposit={onResendDeposit} busyId={busyId}/> : null}

      {status === "place_pending" ? (
        <div className="mt-4">
          <PlaceForm match={match} onConfirm={onConfirmSchedule} busyId={busyId} />
        </div>
      ) : null}

      {status === "confirmed" && isQaMatch ? <QaMeetingTimePanel match={match} onSetQaMeetingTime={onSetQaMeetingTime} busyId={busyId} /> : null}

      {status === "confirmed" ? (
        <div className="mt-4 border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold leading-6 text-emerald-800">
          만남이 최종 확정되었습니다. 만남 전날·2시간 전 안내와 도착확인 단계가 이어집니다.
          {smsSummary ? <div className="mt-1 text-xs">최근 확정 문자 · {smsSummary}</div> : null}
          <button type="button" disabled={Boolean(busyId)} onClick={() => onResendFinal?.(match)} className="mt-3 min-h-[42px] rounded-lg border border-emerald-300 bg-white px-4 text-xs font-bold text-emerald-950 disabled:opacity-50">만남 확정 안내 재발송</button>
        </div>
      ) : null}
    </div>
  );
}

export default function ScheduleTab({ matches, focusMatchId = "", applications = [], adminUid = "", onSetQaMeetingTime, onConfirmSchedule, onSendReminder, onResolveSupport, onConfirmDeposit, onResendDeposit, onResendFinal, busyId }) {
  const scheduleMatches = useMemo(() => {
    return matches.filter((match) => {
      if (isTerminalProposalStatus(match?.status) || isTerminalProposalStatus(match?.scheduleStatus || match?.schedule?.status)) {
        return false;
      }
      const status = getScheduleStatus(match);
      return (
        match.status === "mutualAccepted" ||
        match.status === "confirmed" ||
        ["ready", "needs_first_choice", "waiting_counterpart", "needs_final_choice", "place_pending", "deposit_pending", "confirmed"].includes(status)
      );
    });
  }, [matches]);

  const qaApplicationIds = useMemo(() => new Set(applications.filter(isQaApplication).map((item) => item.id)), [applications]);
  const qaOwnerApplicationIds = useMemo(() => new Set(applications.filter((item) => isQaOwnerApplication(item, adminUid)).map((item) => item.id)), [applications, adminUid]);
  const isQaEligiblePair = (match) => {
    const maleQa = qaApplicationIds.has(match.maleApplicationId);
    const femaleQa = qaApplicationIds.has(match.femaleApplicationId);
    return (maleQa && femaleQa) ||
      (maleQa && qaOwnerApplicationIds.has(match.femaleApplicationId)) ||
      (femaleQa && qaOwnerApplicationIds.has(match.maleApplicationId));
  };

  const stats = useMemo(() => {
    const ready = scheduleMatches.filter((item) => ["ready", "needs_first_choice", "mutualAccepted"].includes(getScheduleStatus(item)) || item.status === "mutualAccepted").length;
    const waiting = scheduleMatches.filter((item) => ["waiting_counterpart", "needs_final_choice"].includes(getScheduleStatus(item))).length;
    const placePending = scheduleMatches.filter((item) => getScheduleStatus(item) === "place_pending").length;
    const pendingDeposit = scheduleMatches.filter((item)=>getScheduleStatus(item)==="deposit_pending").length;
    const confirmed = scheduleMatches.filter((item) => getScheduleStatus(item) === "confirmed" || item.status === "confirmed").length;

    return {
      ready,
      waiting,
      placePending,
      pendingDeposit,
      confirmed,
    };
  }, [scheduleMatches]);

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="일정 선택 대기" value={stats.ready} />
        <StatCard label="상대 선택 대기" value={stats.waiting} />
        <StatCard label="보증금 확인 대기" value={stats.pendingDeposit} />
        <StatCard label="확정 완료" value={stats.confirmed} />
      </div>

      <Section
        title="일정관리"
        desc="양쪽 모두 만남 진행 의사를 선택한 매칭의 일시/장소 선택 상태를 관리합니다. 후선택자가 일시와 장소를 선택하면 잠정 일정이 정해지고, 필요 시 보증금 확인 후에만 최종 확정 안내가 발송됩니다."
      >
        <div className="mb-4 border border-orange-200 bg-orange-50 p-4 text-sm font-bold leading-6 text-orange-800">
          제안 응답은 48시간, 일정조율은 1차·후선택자 각 24시간(총 48시간) 기준입니다. 만남 후보일은 매칭 생성일 기준 다음 주 금·토·일로 고정됩니다.
        </div>

        <div className="grid gap-3">
          {[...scheduleMatches].sort((a,b)=>Number(b.id===focusMatchId)-Number(a.id===focusMatchId)).map((match) => (
            <div key={match.id} className={match.id === focusMatchId ? "rounded-lg ring-2 ring-blue-300" : ""}>
            <MatchScheduleCard
              match={match}
              isQaMatch={isQaEligiblePair(match)}
              onSetQaMeetingTime={onSetQaMeetingTime}
              onConfirmSchedule={onConfirmSchedule}
              onConfirmDeposit={onConfirmDeposit}
              onResendDeposit={onResendDeposit}
              onResendFinal={onResendFinal}
              onSendReminder={onSendReminder}
              onResolveSupport={onResolveSupport}
              busyId={busyId}
            />
            </div>
          ))}

          {!scheduleMatches.length ? (
            <div className="bg-zinc-50 p-8 text-center text-sm font-bold text-zinc-400">
              아직 일정 조율 단계의 매칭이 없습니다.
            </div>
          ) : null}
        </div>
      </Section>
    </div>
  );
}
