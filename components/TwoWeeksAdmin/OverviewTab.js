import ApplicationsTable from "./ApplicationsTable";
import { ActionButton, Section, StatCard } from "./AdminCommon";
import { TWOWEEKS_TEST_PHONES } from "../TwoWeeksShared/testAuth";
import { TEST_PHONE_FORMATTED } from "./constants";
import { makeStats } from "./utils";
import { inspectTwoWeeksAdminData } from "./adminDataDiagnostics";

export default function OverviewTab({
  applications,
  responses,
  matches,
  onCreateDummy,
  onDeleteDummy,
  creatingDummy,
  deletingDummy,
  resettingTests,
  onResetDedicatedTests,
  testResetPhone,
  onChangeTestResetPhone,
  onStartQaSignup,
  onFindQaApplication,
  qaSignupPhone,
  firestoreProjectId,
  startingQaSignup,
  qaSignupError,
}) {
  const stats = makeStats(applications, responses, matches);
  const dataCheck = inspectTwoWeeksAdminData(applications, matches);
  const recent = applications.slice(0, 6);
  const dummyCount = applications.filter((item) => item.isDummy || item.source === "twoweeks_admin_dummy").length;

  return (
    <div className="grid gap-4">
      <Section
        title="운영 테스트"
        desc={`더미 신청자 ${dummyCount}명 · 더미 번호는 ${TEST_PHONE_FORMATTED}로 통일됩니다.`}
        action={
          <div className="flex flex-wrap gap-2">
            <ActionButton onClick={onCreateDummy} disabled={creatingDummy} tone="dark">
              {creatingDummy ? "생성 중..." : "더미 신청자 5명 생성"}
            </ActionButton>
            <ActionButton onClick={onDeleteDummy} disabled={deletingDummy || dummyCount === 0} tone="bad">
              {deletingDummy ? "삭제 중..." : "더미데이터 삭제"}
            </ActionButton>
          </div>
        }
      >
        <div className="text-sm font-semibold leading-6 text-zinc-500">
          관리자 화면, 문자 발송, 매칭보드 테스트용입니다.
        </div>
      </Section>

      <Section
        title="실제 테스트 계정 반복 검증"
        desc="0001~0009 전용 테스트 계정은 매칭 초기화할 수 있습니다. 별도로 선택할 수 있는 기존 실명 인증 계정은 이력을 삭제하지 않고 다음 회차로 복귀시킵니다."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="초기화할 테스트 번호" value={testResetPhone || "all"} onChange={(event) => onChangeTestResetPhone?.(event.target.value)} disabled={resettingTests} className="h-9 rounded-md border border-solid border-zinc-300 bg-white px-2 text-xs font-semibold text-zinc-900">
              <option value="all">테스트 번호 전체</option>
              {TWOWEEKS_TEST_PHONES.map((phone) => <option value={phone} key={phone}>{phone}</option>)}
              <option value="verified_owner">내 실명인증 계정 · 매칭풀 복귀</option>
            </select>
            <ActionButton onClick={() => onResetDedicatedTests?.("matching")} disabled={resettingTests} tone="light">
              {resettingTests ? "확인 중..." : testResetPhone === "verified_owner" ? "내 계정 매칭풀 복귀" : "테스트 매칭 초기화"}
            </ActionButton>
            <ActionButton onClick={() => onResetDedicatedTests?.("registration")} disabled={resettingTests || testResetPhone === "verified_owner"} tone="bad">
              {resettingTests ? "확인 중..." : "테스트 가입부터 초기화"}
            </ActionButton>
          </div>
        }
      >
        <p className="text-sm leading-6 text-zinc-600">
          테스트 가입을 끝까지 제출하면 신청자 목록에 저장됩니다. 신청서를 열고 ‘테스트 프로필 승인 · 문자 없음’을 누르세요.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onStartQaSignup} disabled={startingQaSignup || testResetPhone === "verified_owner"} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-solid border-blue-400 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-700 hover:bg-blue-100 disabled:cursor-wait disabled:opacity-60">
            {startingQaSignup ? "관리자 인증 확인 중..." : `${qaSignupPhone} 테스트 가입 시작 →`}
          </button>
          <ActionButton tone="light" disabled={testResetPhone === "verified_owner"} onClick={onFindQaApplication}>
            {qaSignupPhone} 신청서 찾기
          </ActionButton>
        </div>
        <p className="mt-2 break-all text-xs text-zinc-600">Firebase 프로젝트 {firestoreProjectId || "미설정"} · 신청서 컬렉션 <code>twoweeksApplications</code></p>
        {qaSignupError ? (
          <div role="alert" className="mt-3 rounded-lg border border-solid border-rose-300 bg-rose-50 p-3 text-sm font-semibold text-rose-700">
            {qaSignupError}
            <p className="mt-2 text-xs font-medium">서버 함수 미배포·관리자 권한·Firebase 토큰 발급 오류를 코드로 확인할 수 있습니다. 문제를 해결하기 전에는 일반 가입 데이터를 변경하지 마세요.</p>
          </div>
        ) : null}
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          {testResetPhone === "verified_owner"
            ? "실제 본인인증 계정입니다. 기존 매칭·만남 보증금·상대방 기록을 삭제하거나 QA 인증을 발급하지 않습니다. 기존 완료 매칭을 보존하고 관리자 검사를 거쳐 다음 회차로 복귀하는 용도로만 사용합니다."
            : "초기화 전 대상과 매칭 건수를 확인하세요. 0001~0003의 과거 만남 보증금 기록은 보존합니다. 다른 테스트 번호와 진행 중인 매칭을 정리하려면 해당 번호를 모두 선택해야 합니다. 종료된 과거 연결 매칭과 가입정보·만남 보증금 원장은 보존합니다."}
        </p>
      </Section>

      <Section title="운영 데이터 정합성 점검" desc="현재 관리자 화면에서 읽은 신청서·매칭 기록의 참조와 상태를 점검합니다. 읽기 전용이며 데이터를 수정하지 않습니다.">
        <div className="grid grid-cols-3 gap-2 sm:max-w-xl">
          <div className="bg-zinc-50 px-3 py-3"><p className="text-[11px] font-bold text-zinc-500">신청서</p><p className="text-lg font-black">{dataCheck.applications}건</p></div>
          <div className="bg-zinc-50 px-3 py-3"><p className="text-[11px] font-bold text-zinc-500">매칭 기록</p><p className="text-lg font-black">{dataCheck.matches}건</p></div>
          <div className="bg-zinc-50 px-3 py-3"><p className="text-[11px] font-bold text-zinc-500">점검 필요 항목</p><p className={`text-lg font-black ${dataCheck.issueCount ? "text-rose-700" : "text-emerald-700"}`}>{dataCheck.issueCount}건</p></div>
        </div>
        {dataCheck.issues.length ? (
          <div className="mt-3 grid gap-2">
            {dataCheck.issues.slice(0, 12).map((issue, index) => (
              <div key={`${issue.kind}-${issue.refs}-${index}`} className="border border-solid border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5">
                <div className="font-black text-amber-950">{issue.label} · {issue.refs}</div>
                <p className="mt-1 text-amber-900">{issue.description}</p>
              </div>
            ))}
            {dataCheck.issueCount > 12 ? <p className="text-xs text-zinc-600">외 {dataCheck.issueCount - 12}건은 점검 대상 목록에 포함돼 있습니다.</p> : null}
          </div>
        ) : <p className="mt-3 text-xs font-semibold text-zinc-600">현재 조회한 자료에서 주요 참조·상태 이상은 감지되지 않았습니다.</p>}
        <p className="mt-3 text-[11px] leading-5 text-zinc-500">실시간 Firestore 구독이 완료된 자료만 검사합니다. 모든 운영정책·서버 함수·개인정보 저장 상태를 보증하는 전체 감사 기능은 아닙니다. 의심 항목은 직접 확인 후 처리해주세요.</p>
      </Section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="전체 신청" value={stats.total} sub={`남 ${stats.male} / 여 ${stats.female}`} />
        <StatCard label="승인" value={stats.approved} sub={`검토대기 ${stats.pendingReview}`} />
        <StatCard label="입금 확인" value={stats.depositConfirmed} sub="만남 보증금 기준" />
        <StatCard label="매칭 확정" value={stats.confirmed} sub={`제안 ${stats.proposed}`} />
      </div>

      <Section title="최근 신청자" desc="최근 접수된 투윅스 신청자입니다.">
        <ApplicationsTable applications={recent} selectedId="" onSelect={() => {}} />
      </Section>
    </div>
  );
}
