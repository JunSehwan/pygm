import {MatchInspection,RecallList} from "./MatchInspection";
import {buildIntroHistory} from "./introHistoryModel.mjs";
import CompanyReviewPanel from "./CompanyReviewPanel";
import useMatchingCompanyAliases from "./useMatchingCompanyAliases";
import ActiveCouplesBoard from "./ActiveCouplesBoard";
import RecentClosedIntros from "./RecentClosedIntros";
import { resolveClosedMatchForReentry } from "./reentryMatchSelector.mjs";
import { getCustomerMatchingReasons } from "../TwoWeeksProposal/matchingReasonDisplay.mjs";
import { useEffect, useMemo, useState } from "react";
import { buildMatchingWaitSummaries } from "./matchingWaitModel.mjs";
import { getMatchingCandidateSelection } from "./matchingCandidateSelection.mjs";
import { ActionButton, FieldRow, InfoBox, Section } from "./AdminCommon";
import qaReplayPolicy from "../../lib/twoWeeksQaReplayPolicy";
import {
  buildHighScorePairs,
  cx,
  formatAgeBirth,
  formatBirthYear,
  getAdvisoryMatchingConflicts,
  getAdminMatchingMeta,
  getApplicationName,
  getHardMatchingBlockers,
  getMatchingAvailabilityBlockReason,
  getBasic,
  getIdentity,
  getPairScore,
  getProfilePhoto,
  getRoundId,
  isFemale,
  isMale,
  isMatchAvailableApplication,
  isApprovedApplication,
  getSameCompanyConflict,
  normalizeArray,
} from "./utils";

function formatAgeGap(score = {}) {
  if (!Number.isFinite(Number(score?.ageDiff))) return "나이차 확인 필요";
  const signed = Number(score?.ageDiff);
  if (signed === 0) return "동갑";
  return `나이차 ${Math.abs(signed)}세`;
}


function getCandidatePhotos(application = {}) {
  const identity = getIdentity(application);
  const sources = [identity.representativePhoto,
    ...(Array.isArray(identity.additionalPhotos) ? identity.additionalPhotos : []),
    ...(Array.isArray(identity.photos) ? identity.photos : []),
    ...(Array.isArray(application.profilePhotos) ? application.profilePhotos : [])];
  return [...new Set(sources.map((photo) => typeof photo === "string" ? photo : photo?.url || photo?.downloadURL || photo?.originalUrl || photo?.src || "").filter(Boolean))];
}

function CandidateMiniCard({ application, selected, onClick, onZoom, onDetail, waitLabel = "", companyLabel = "", disabled = false }) {
  const basic = getBasic(application);
  const identity = getIdentity(application);
  const adminMeta = getAdminMatchingMeta(application);
  const photoUrl = getProfilePhoto(application);
  const attribution = application.marketingAttribution || {};
  const fripMember = [attribution.firstSource, attribution.lastSource, attribution.selfReportedSource,
    application.selfReportedSource, application.billingBenefits?.externalFirstMeeting?.platform]
    .some(source => String(source || "").trim().toLowerCase() === "frip");
  const companyName = String(identity.organizationName || "").trim();

  return (
    <div className={cx(
      "relative border border-solid transition",
      selected ? "border-zinc-950 bg-zinc-950 text-white" :
        fripMember ? "border-rose-200 bg-rose-50 text-zinc-950 hover:border-rose-400" :
          "border-zinc-200 bg-slate-100 text-zinc-950 hover:border-zinc-950"
    )}>
      <button type="button" disabled={disabled} onClick={() => onClick(application)}
        className="w-full p-3 text-left disabled:cursor-not-allowed disabled:opacity-35"
        aria-label={`${basic.name || basic.nickname || "회원"} 매칭 후보 선택`}>
        <div className="flex gap-3">
          <div className="h-20 w-20 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-black">{basic.name || basic.nickname || "-"}{basic.nickname && basic.nickname!==basic.name ? " · "+basic.nickname : ""}</span>
              {fripMember && <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">프립 회원</span>}
            </div>
            <div className={cx("mt-1 text-xs font-semibold", selected ? "text-white/70" : "text-zinc-500")}>
              {formatAgeBirth(application)} · {identity.jobCategory || "-"}
            </div>
            <div title={companyName || "회사명 미입력"} className={cx("mt-1 break-words text-[11px] leading-4", selected ? "text-white/80" : "text-zinc-600")}>
              회사 · {companyName || "미입력"}
            </div>
            <div className={cx("mt-1 truncate text-xs font-semibold", selected ? "text-white/70" : "text-zinc-400")}>
              {normalizeArray(basic.activityAreas).join(" · ") || "-"}
            </div>
            <div className={cx("mt-1 text-[11px] font-bold", selected ? "text-blue-100" : "text-blue-700")}>
              {waitLabel}
            </div>
            {companyLabel && <div className="mt-1 text-xs font-bold">{companyLabel}</div>}
            <div className={cx("mt-1 text-[11px] font-black", selected ? "text-orange-200" : "text-orange-600")}>
              평가 · 프로필 {adminMeta.profileAppeal} · 조건 {adminMeta.conditionCompetitiveness} · 신뢰도 {adminMeta.matchingReliability}
            </div>
          </div>
        </div>
      </button>
      <button type="button" onClick={()=>onDetail(application)} aria-label={(basic.nickname||basic.name)+" 상세보기"} className="absolute bottom-1 right-1 rounded bg-white px-2 py-1 text-xs text-slate-700">ⓘ 상세</button>
      {photoUrl ? <button type="button" onClick={() => onZoom({ photos: getCandidatePhotos(application), index: 0, name: basic.name || basic.nickname || "회원" })}
        className="absolute left-3 top-3 h-20 w-20 overflow-hidden border border-solid border-white/60 bg-zinc-100"
        aria-label={`${basic.name || basic.nickname || "회원"} 프로필 사진 크게 보기`} title="사진 크게 보기">
        <img src={photoUrl} alt="" className="h-full w-full object-cover" />
        <span className="absolute bottom-0 inset-x-0 bg-black/60 py-0.5 text-center text-[10px] font-bold text-white">확대 보기</span>
      </button> : <div className="absolute left-3 top-3 flex h-20 w-20 items-center justify-center bg-zinc-200 text-xs text-zinc-500">사진 없음</div>}
    </div>
  );
}

function ExcludedMembers({ rows, include, visible, anchor }) {
  const shownIds = new Set(visible.map(member => member.id));
  const hidden = rows.filter(member => include(member) && !shownIds.has(member.id) &&
    (!anchor || getRoundId(member) === getRoundId(anchor)));
  if (!hidden.length) return null;
  return <details className="mt-3 border-t border-zinc-200 pt-3 text-xs">
    <summary className="cursor-pointer font-bold text-zinc-700">제안 제외 회원 {hidden.length}명 · 사유 보기</summary>
    <ul className="mt-2 space-y-1">
      {hidden.map(member => <li key={member.id}>
        {member.status === "withdrawn" ? "탈퇴 회원" : getApplicationName(member)} · {getMatchingAvailabilityBlockReason(member) || "선택한 회원과 기존 매칭 이력 있음"}
      </li>)}
    </ul>
  </details>;
}

const { getPairKey, buildBlockedPairKeys } = qaReplayPolicy;

export default function MatchingTab({ applications = [], matches = [], responses = [], declineReasons = [], onOpenMatch, focusMatchId = "", rounds = [], roundFilter = "all", onRoundFilterChange, onCreateMatch, onBulkCreateMatches, onPrepareNextRound, busyId }) {
  // Match both sexes from the same round; unrelated application-list search or
  // gender filters must not silently empty the opposite candidate pool.
  const [review,setReview]=useState(null);
  const history=useMemo(()=>buildIntroHistory(matches,applications,responses,declineReasons),[matches,applications,responses,declineReasons]);
  const roundApplications = useMemo(() => applications.filter(
    (item) => roundFilter === "all" || getRoundId(item) === roundFilter
  ), [applications, roundFilter]);
  const eligibleApplications = useMemo(() => roundApplications.filter(isMatchAvailableApplication), [roundApplications]);
  const { aliases, error: aliasError } = useMatchingCompanyAliases(eligibleApplications);
  const blockedApprovedApplications = roundApplications
    .filter(isApprovedApplication)
    .filter((item) => !isMatchAvailableApplication(item))
    .map((item) => ({ item, reason: getMatchingAvailabilityBlockReason(item) }))
    .filter((entry) => entry.reason);
  // A past completed match is history, not a permanent exclusion.
  // Show a guarded, explicit "next round" action; never erase history automatically.
  const completedForReentry = blockedApprovedApplications
    .filter(({ item }) => ["completed", "declined"].includes(String(item.matchingStatus || "")))
    .map(({ item, reason }) => {
      const { match, warning } = resolveClosedMatchForReentry(item, matches);
      return { item, reason, lastMatch: match, recoveryWarning: warning };
    });
  const blockedReasonSummary = blockedApprovedApplications.reduce((acc, entry) => {
    acc[entry.reason] = (acc[entry.reason] || 0) + 1;
    return acc;
  }, {});
  const males = eligibleApplications.filter(isMale);
  const females = eligibleApplications.filter(isFemale);
  const existingPairSet = useMemo(() => buildBlockedPairKeys(matches, applications), [matches, applications]);
  const highScorePairs = useMemo(
    () => buildHighScorePairs(eligibleApplications, 999, { excludedPairKeys: existingPairSet, aliases }),
    [eligibleApplications, existingPairSet, aliases]
  );

  const waitSummaries = useMemo(() => buildMatchingWaitSummaries(applications, matches), [applications, matches]);
  const [photoViewer, setPhotoViewer] = useState(null);
  useEffect(() => {
    if (!photoViewer) return undefined;
    const closeOnEsc = (event) => { if (event.key === "Escape") setPhotoViewer(null); };
    window.addEventListener("keydown", closeOnEsc);
    return () => window.removeEventListener("keydown", closeOnEsc);
  }, [photoViewer]);
  const [reviewIds, setReviewIds] = useState({});
  const [selectedSide, setSelectedSide] = useState("male");
  const [selectedMaleId, setSelectedMaleId] = useState("");
  const [selectedFemaleId, setSelectedFemaleId] = useState("");
  const [recommendationDraft, setRecommendationDraft] = useState({ pairKey: "", note: "" });

  // Always resolve selected records from the latest Firebase snapshot.
  // Keeping old application objects in state can display stale eligibility.
  const canPair = (candidateMale, candidateFemale) => (
    getRoundId(candidateMale) === getRoundId(candidateFemale) &&
    !existingPairSet.has(getPairKey(candidateMale.id, candidateFemale.id))
  );
  const { anchorSide, male, female, visibleMales, visibleFemales } = getMatchingCandidateSelection({
    males, females, selectedSide, selectedMaleId, selectedFemaleId, canPair,
    preferPair: (m, f) => { const decision = getSameCompanyConflict(m, f, aliases); return !decision.blocked && !decision.requiresConfirmation; },
  });
  const anchor = anchorSide === "female" ? female : male;
  const oppositeGender = anchorSide === "female" ? "male" : "female";
  const sameRoundOpposite = anchor ? roundApplications.filter((item) =>
    (oppositeGender === "male" ? isMale(item) : isFemale(item)) && getRoundId(item) === getRoundId(anchor)
  ) : [];
  const unavailableOppositeCount = sameRoundOpposite.filter((item) => !isMatchAvailableApplication(item)).length;
  const eligibleOpposite = anchorSide === "female" ? males : females;
  const historicalPairCount = anchor ? eligibleOpposite.filter((item) =>
    getRoundId(item) === getRoundId(anchor) && existingPairSet.has(
      getPairKey(anchorSide === "female" ? item.id : anchor.id, anchorSide === "female" ? anchor.id : item.id)
    )).length : 0;
  const reviewableOpposite = anchor ? eligibleOpposite.filter((item) =>
    getRoundId(item) === getRoundId(anchor) &&
    !existingPairSet.has(getPairKey(anchorSide === "female" ? item.id : anchor.id, anchorSide === "female" ? anchor.id : item.id))
  ) : [];
  const companyDecisions = new Map(reviewableOpposite.map((item) => [item.id, getSameCompanyConflict(anchor, item, aliases).code]));
  const companyLabels = { SAME_COMPANY: "동일 회사 · 제안 불가", COMPANY_REVIEW_REQUIRED: "회사 정보 확인 후 제안", COMPANY_NAME_SIMILAR: "회사명 유사 · 제안 전 확인" };
  const companyCounts = [...companyDecisions.values()];
  const sameCount = companyCounts.filter((code) => code === "SAME_COMPANY").length;
  const reviewCount = companyCounts.filter((code) => ["COMPANY_REVIEW_REQUIRED", "COMPANY_NAME_SIMILAR"].includes(code)).length;
  const score = male && female ? getPairScore(male, female, aliases) : null;
  const activePairKey = `${male?.id || ""}:${female?.id || ""}`;
  const operatorNote = recommendationDraft.pairKey === activePairKey ? recommendationDraft.note : "";
  const previewReasons = getCustomerMatchingReasons({ ...score, operatorNote });
  const compatibilityConflicts = getAdvisoryMatchingConflicts(score);
  const hardBlockers = getHardMatchingBlockers(score);
  const duplicatePair = Boolean(male?.id && female?.id && existingPairSet.has(getPairKey(male.id, female.id)));
  const busy = busyId === "match" || busyId === "bulkMatch";

  return (
    <div className="grid gap-4">
      {review && <MatchInspection review={review} history={history} onClose={()=>setReview(null)} onConfirm={()=>review.mode==="automatic"?onBulkCreateMatches(review.pairs):onCreateMatch(review.pairs[0].male,review.pairs[0].female,review.pairs[0].score,review.note)}/>}
      {photoViewer ? <div role="presentation" onMouseDown={() => setPhotoViewer(null)}
        className="fixed inset-0 z-[10020] flex items-center justify-center bg-black/85 p-4">
        <div role="dialog" aria-modal="true" aria-label={`${photoViewer.name} 프로필 사진 확대`}
          onMouseDown={(event) => event.stopPropagation()} className="relative flex max-h-[94vh] max-w-[94vw] flex-col items-center gap-3">
          <button type="button" autoFocus onClick={() => setPhotoViewer(null)}
            className="self-end rounded-md bg-white px-4 py-2 text-sm font-black text-zinc-900">닫기</button>
          <img src={photoViewer.photos[photoViewer.index]} alt={`${photoViewer.name} 프로필 사진 ${photoViewer.index + 1}`}
            className="max-h-[76vh] max-w-[92vw] object-contain" />
          {photoViewer.photos.length > 1 ? <div className="flex items-center gap-4 text-sm font-bold text-white">
            <button type="button" onClick={() => setPhotoViewer((v) => ({ ...v, index:(v.index + v.photos.length - 1) % v.photos.length }))}
              className="rounded-md border border-solid border-white/60 px-4 py-2">이전</button>
            <span>{photoViewer.index + 1} / {photoViewer.photos.length}</span>
            <button type="button" onClick={() => setPhotoViewer((v) => ({ ...v, index:(v.index + 1) % v.photos.length }))}
              className="rounded-md border border-solid border-white/60 px-4 py-2">다음</button>
          </div> : null}
        </div>
      </div> : null}
      <ActiveCouplesBoard applications={applications} matches={matches} responses={responses} onNavigate={onOpenMatch} focusMatchId={focusMatchId} />
      <RecallList matches={matches}/>
      <RecentClosedIntros matches={matches} applications={applications} responses={responses} declineReasons={declineReasons} onOpenHistory={onOpenMatch} />
      <div className="flex flex-wrap items-center justify-between gap-3 border border-solid border-zinc-200 bg-white px-4 py-3">
        <div className="text-xs font-semibold leading-5 text-zinc-600">매칭은 남녀 전체 후보를 함께 조회합니다. 신청자 목록의 성별·검색 필터와 별도로 동작해요.</div>
        <label className="flex items-center gap-2 text-xs font-bold text-zinc-700">
          매칭 회차
          <select aria-label="매칭 회차 선택" value={roundFilter} onChange={(event) => onRoundFilterChange?.(event.target.value)} className="min-h-9 border border-solid border-zinc-300 bg-white px-2 text-sm">
            <option value="all">전체 회차</option>
            {rounds.map((round) => <option key={round} value={round}>{round}</option>)}
          </select>
        </label>
      </div>
      <Section
        title="자동 매칭"
        desc={`승인 + 매칭 참여 가능 회원 중 충돌 없는 후보 기준 · 기존 매칭 이력·동일 회사·회사명 유사·회사 정보 부족 조합 제외 (관리자가 초기화한 본인-테스트 계정의 종료 매칭은 재검증 가능) · 구성 가능 ${highScorePairs.length}쌍`}
        action={
          <ActionButton
            disabled={!highScorePairs.length || busy}
            onClick={()=>setReview({mode:"automatic",pairs:highScorePairs})}
            tone="dark"
          >
            고득점 일괄 매칭+문자
          </ActionButton>
        }
      >
        {Object.keys(blockedReasonSummary).length ? (
          <div className="mb-4 border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold leading-6 text-amber-900">
            <div className="font-black">승인자 중 매칭 후보 제외 사유</div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {Object.entries(blockedReasonSummary).map(([reason, count]) => (
                <span key={reason}>{reason} {count}명</span>
              ))}
            </div>
          </div>
        ) : null}
        {highScorePairs.length ? (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {highScorePairs.slice(0, 6).map((pair) => (
              <div key={`${pair.male.id}_${pair.female.id}`} className="border border-zinc-200 bg-zinc-50 p-3">
                <div className="text-sm font-black text-zinc-950">
                  {getApplicationName(pair.male)} ↔ {getApplicationName(pair.female)}
                </div>
                <div className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-black ${Math.abs(Number(pair.score?.ageDiff || 0)) >= 8 ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"}`}>
                  {formatAgeGap(pair.score)}
                </div>
                <div className="mt-1 text-xs font-semibold text-zinc-500">
                  {pair.score.complete ? `기본 ${pair.score.total}점 · 추천 ${pair.score.rankingScore}점` : "추가정보 필요"} · 내부보정 {pair.score.internalAdjustment >= 0 ? "+" : ""}{pair.score.internalAdjustment || 0} · 지역 {(pair.score?.areaOverlap || []).join(" · ") || "-"} · 시간 {(pair.score?.timeOverlap || []).join(" · ") || "-"}
                </div>
                {pair.score?.reasons?.length ? (
                  <div className="mt-2 border-t border-zinc-200 pt-2 text-[11px] font-bold leading-5 text-zinc-700">
                    상대 공개 이유 · {(pair.score?.reasons || []).join(" / ")}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-zinc-50 p-6 text-center text-sm font-bold text-zinc-400">
            자동 매칭 가능한 승인 회원이 없습니다. 신규 회원은 선입금 없이 매칭풀에 참여할 수 있습니다.
          </div>
        )}
      </Section>

      {completedForReentry.length ? (
        <Section title="종료된 매칭 · 복귀 검토" desc="기존 데이터에 거절/완료 상태로 남아 있는 회원만 표시합니다. 기록·제재·진행 중인 소개를 확인한 뒤 복귀하세요.">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {completedForReentry.map(({ item, reason, lastMatch, recoveryWarning }) => (
              <div key={item.id} className="border border-zinc-200 bg-zinc-50 p-3">
                <p className="text-sm font-black text-zinc-900">{getApplicationName(item)} <span className="ml-1 text-xs font-semibold text-zinc-500">{getBasic(item).gender === "male" ? "남" : "여"}</span></p>
                <p className="mt-1 text-xs leading-5 text-amber-800">{reason}</p>
                {recoveryWarning ? <p className="mt-1 text-xs leading-5 text-red-700">{recoveryWarning}</p> : null}
                <ActionButton tone="light" disabled={busy || !lastMatch || busyId?.startsWith("nextRound:")} onClick={() => onPrepareNextRound?.({ applicationId: item.id, match: lastMatch, mode: "ready" })}>
                  {lastMatch ? "확인 후 매칭풀 복귀" : "매칭 기록 확인 필요"}
                </ActionButton>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      <div className="border border-solid border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900">
        {anchor ? `${anchorSide === "female" ? "여성" : "남성"} ${getApplicationName(anchor)} 기준 · 같은 회차 ${sameRoundOpposite.length}명 · 참여 상태 제외 ${unavailableOppositeCount}명 · 기존 이력 제외 ${historicalPairCount}명 · ${anchorSide === "female" ? "남성" : "여성"} ${anchorSide === "female" ? visibleMales.length : visibleFemales.length}명 표시 (동일 회사 ${sameCount}명 · 제안 전 회사 확인 ${reviewCount}명)` : "남녀 후보를 선택해주세요."}
        {aliasError && <span role="alert">회사 별칭을 불러오지 못했습니다. 새로고침 후 확인해주세요.</span>}
        <span className="ml-2 text-blue-700">어느 쪽을 선택해도 반대쪽 후보가 다시 표시됩니다.</span>
      </div>
      <div className="grid gap-4 xl:grid-cols-[0.85fr_0.85fr_1fr]">
        <Section title="남성 후보" desc="승인 후 매칭에 참여할 수 있는 남성 회원입니다.">
          <div className="grid max-h-[640px] gap-2 overflow-y-auto pr-1">
            {!visibleMales.length ? <div className="bg-zinc-50 p-5 text-center text-sm font-semibold text-zinc-500">
              {anchorSide === "female" && female
                ? `매칭 가능한 남성이 없습니다. 동일 회차 ${sameRoundOpposite.length}명 · 참여 상태 제외 ${unavailableOppositeCount}명 · 기존 매칭 이력 ${historicalPairCount}명`
                : "현재 회차에 매칭 가능한 남성 후보가 없습니다."}
            </div> : null}
            {visibleMales.map((item) => (
              <CandidateMiniCard
                key={item.id}
                application={item}
                selected={male?.id === item.id}
                companyLabel={anchorSide === "female" ? companyLabels[companyDecisions.get(item.id)] : ""}
                onClick={(item) => { setSelectedMaleId(item.id); setSelectedFemaleId(female?.id || ""); setSelectedSide("male"); }}
                onDetail={a=>setReview({mode:"detail",pairs:[{male:a}]})}
                onZoom={setPhotoViewer}
                waitLabel={waitSummaries.get(item.id)?.label || ""}
              />
            ))}
          </div>
          <ExcludedMembers rows={roundApplications} include={isMale} visible={visibleMales} anchor={anchorSide === "female" ? anchor : null} />
        </Section>

        <Section title="여성 후보" desc="승인 후 매칭에 참여할 수 있는 여성 회원입니다.">
          <div className="grid max-h-[640px] gap-2 overflow-y-auto pr-1">
            {visibleFemales.map((item) => (
              <CandidateMiniCard
                key={item.id}
                application={item}
                selected={female?.id === item.id}
                companyLabel={anchorSide === "male" ? companyLabels[companyDecisions.get(item.id)] : ""}
                onClick={(item) => { setSelectedFemaleId(item.id); setSelectedMaleId(male?.id || ""); setSelectedSide("female"); }}
                onDetail={a=>setReview({mode:"detail",pairs:[{male:a}]})}
                onZoom={setPhotoViewer}
                waitLabel={waitSummaries.get(item.id)?.label || ""}
              />
            ))}
            {!visibleFemales.length ? (
              <div className="border border-zinc-200 bg-zinc-50 p-5 text-center text-xs font-bold text-zinc-400">
                {male
                  && anchorSide === "male" ? `매칭 가능한 여성이 없습니다. 동일 회차 ${sameRoundOpposite.length}명 · 참여 상태 제외 ${unavailableOppositeCount}명 · 기존 매칭 이력 ${historicalPairCount}명`
                  : "현재 회차에 매칭 가능한 여성 후보가 없습니다."}
              </div>
            ) : null}
          </div>
          <ExcludedMembers rows={roundApplications} include={isFemale} visible={visibleFemales} anchor={anchorSide === "male" ? anchor : null} />
        </Section>

        <Section
          title="수동 매칭 검토"
          desc="핵심 조건이 충돌해도 경고 내용을 확인한 뒤 관리자가 수동으로 매칭할 수 있습니다."
          action={
            <ActionButton
              disabled={!male || !female || duplicatePair || busy || !score?.complete || !score?.manualEligible}
              onClick={()=>setReview({mode:"manual",pairs:[{male,female,score}],note:operatorNote})}
              tone={compatibilityConflicts.length ? "warn" : "dark"}
            >
              {compatibilityConflicts.length ? "충돌 확인 후 제안 저장+문자" : "후보 제안 저장+문자"}
            </ActionButton>
          }
        >
          {male && female ? (
            <div className="grid gap-4"><button className="rounded border p-2 font-bold" onClick={()=>setReview({mode:"compare",pairs:[{male,female,score}]})}>두 프로필 나란히 보기</button>
              <div className="grid gap-3 sm:grid-cols-4">
                <InfoBox label="기본 적합도" value={score ? (score.complete ? `${score.total}점` : "추가정보 필요") : "-"} tone="dark" />
                <InfoBox label="관리자 추천순위" value={score?.complete ? `${score.rankingScore}점 (${score.internalAdjustment >= 0 ? "+" : ""}${score.internalAdjustment || 0})` : "-"} />
                <InfoBox label="나이 차이" value={formatAgeGap(score)} tone={Math.abs(Number(score?.ageDiff || 0)) >= 8 ? "warn" : "dark"} />
                <InfoBox label="공통지역" value={score?.areaOverlap?.join(" · ") || "-"} />
              </div>

              {compatibilityConflicts.length ? (
                <div className="border border-amber-300 bg-amber-50 p-3 text-sm font-bold leading-6 text-amber-900">
                  <div>제안 전 확인 사항: {compatibilityConflicts.map((item) => item.label).join(" · ")}</div>
                  <div className="mt-1 text-xs font-semibold text-amber-700">
                    {hardBlockers.length ? "매칭 불가 사유를 먼저 확인해주세요." : "자동 매칭에서 제외됩니다. 위 내용을 확인하고 수동으로 제안할 수 있습니다."}
                  </div>
                </div>
              ) : null}

              {hardBlockers.length ? (
                <div className="border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">
                  매칭 불가: {hardBlockers.map((item) => item.label).join(" · ")}
                </div>
              ) : null}

              {score?.sameCompany?.requiresConfirmation && <p className="text-sm text-amber-900">입력 회사명 · {male.identity?.organizationName || "미입력"} / {female.identity?.organizationName || "미입력"}<br/>이번 조합만 확인하고 제안할 수 있습니다. 회사 기록을 정리하려면 아래에서 수정하세요.</p>}
              {score?.sameCompany?.requiresConfirmation && [male, female].map((item, index) => {
                const resolved = index === 0 ? score.sameCompany.left : score.sameCompany.right;
                if (["confirmed", "not_applicable"].includes(resolved.status)) return null;
                return <details key={item.id} className="rounded border border-amber-200 p-3"
                  onToggle={(event) => { const open = event.currentTarget.open; setReviewIds((prev) => ({...prev, [item.id]:open})); }}>
                  <summary className="cursor-pointer text-sm font-bold">{getApplicationName(item)} 회사 확인하기</summary>
                  {reviewIds[item.id] && <CompanyReviewPanel application={item} />}
                </details>;
              })}
              {score?.complete ? (
                <div className="grid gap-2">
                  <div className="border border-blue-200 bg-blue-50 p-3 text-xs font-semibold leading-6 text-blue-950">
                    <div className="font-black">상대 프로필에 표시할 소개 이유 (미리보기)</div>
                    {previewReasons.length ? (
                      <ul className="mt-1 grid gap-1">
                        {previewReasons.map((reason) => (
                          <li key={reason}>· {reason}</li>
                        ))}
                      </ul>
                    ) : (
                      <div className="mt-1 text-blue-700">공개 가능한 긍정 이유를 계산 중입니다.</div>
                    )}
                  </div>
                  <div className="border border-zinc-200 bg-zinc-50 p-3 text-xs font-semibold leading-6 text-zinc-600">
                    세부점수 · 지역 {score.breakdown?.area}/20 · 시간 {score.breakdown?.time}/20 · 나이 {score.breakdown?.age}/15 · 결혼 {score.breakdown?.marriage}/12 · 자녀 {score.breakdown?.children}/10 · 흡연 {score.breakdown?.smoking}/6 · 종교 {score.breakdown?.religion}/4 · 음주 {score.breakdown?.drinking}/3 · 관심사 {score.breakdown?.interests}/5 · 직업선호 {score.breakdown?.jobs}/3 · 음주선호 {score.breakdown?.preferredDrinking}/2
                  </div>
                  <div className="border border-orange-200 bg-orange-50 p-3 text-xs font-semibold leading-6 text-orange-900">
                    내부 밸런스 보정 · 프로필 {score.adminRanking?.profileAdjustment >= 0 ? "+" : ""}{score.adminRanking?.profileAdjustment || 0} · 조건 {score.adminRanking?.conditionAdjustment >= 0 ? "+" : ""}{score.adminRanking?.conditionAdjustment || 0} · 신뢰도 {score.adminRanking?.reliabilityAdjustment >= 0 ? "+" : ""}{score.adminRanking?.reliabilityAdjustment || 0} · 총 {score.internalAdjustment >= 0 ? "+" : ""}{score.internalAdjustment || 0}
                    <div className="mt-1 font-medium text-orange-700">내부평가는 후보를 탈락시키지 않고 자동 추천 순서에만 작게 반영됩니다.</div>
                  </div>
                </div>
              ) : null}

              <label className="block text-xs font-bold text-zinc-700">
                매칭매니저 추천 이유 (선택 · 고객 공개)
                <textarea
                  value={operatorNote}
                  onChange={(event) => setRecommendationDraft({ pairKey: activePairKey, note: event.target.value.slice(0, 160) })}
                  maxLength={160}
                  rows={2}
                  placeholder="예: 활동지역과 관심사가 겹쳐 자연스럽게 이야기하기 좋을 것 같아요."
                  className="mt-2 w-full rounded-lg border border-solid border-zinc-300 bg-white px-3 py-2 text-sm font-medium"
                />
                <span className="mt-1 block font-normal text-zinc-500">상대방의 민감한 정보·연락처는 작성하지 마세요. 두 회원에게 동일하게 공개됩니다.</span>
              </label>
              {duplicatePair ? (
                <div className="border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">
                  이미 같은 상대와 매칭 이력이 있습니다. 중복 매칭은 생성할 수 없습니다.
                </div>
              ) : null}

              <div className="border border-zinc-200 px-4">
                <FieldRow label="남성" value={`${getApplicationName(male)} · ${formatAgeBirth(male)} · ${getIdentity(male).jobCategory || "-"}`} />
                <FieldRow label="여성" value={`${getApplicationName(female)} · ${formatAgeBirth(female)} · ${getIdentity(female).jobCategory || "-"}`} />
                <FieldRow label="시간" value={score?.timeOverlap?.join(" · ") || "-"} />
                <FieldRow label="지역" value={score?.areaOverlap?.join(" · ") || "-"} />
              </div>
            </div>
          ) : (
            <div className="bg-zinc-50 p-8 text-center text-sm font-bold text-zinc-400">
              현재 회차의 남성·여성 회원가 필요합니다.
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
