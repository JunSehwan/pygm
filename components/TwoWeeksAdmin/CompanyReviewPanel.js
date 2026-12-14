import { useEffect, useRef, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";

const labels = {confirmed: "확인 완료", not_applicable: "재직 회사 해당 없음", missing: "입력 없음", pending: "확인 보류", unconfirmed: "확인 필요"};

async function call(name, payload) {
  const result = await httpsCallable(getFunctions(undefined, "asia-northeast3"), name)(payload);
  return result.data;
}

function errorText(error, saving = false) {
  const code = String(error?.code || "").replace(/^functions\//, "");
  if (code === "permission-denied" || code === "unauthenticated") return "회사 정보를 확인할 관리자 권한이 필요합니다. 로그인 상태를 확인해주세요.";
  if (["aborted", "invalid-argument", "already-exists", "not-found"].includes(code)) return error.message;
  return saving ? "저장 결과를 확인할 수 없습니다. 다시 조회해 처리 상태를 확인해주세요." :
    "회사 확인 기록을 불러오지 못했습니다. 다시 조회해주세요.";
}

export default function CompanyReviewPanel({ application }) {
  if (!application?.id) return null;
  return <CompanyReviewForm key={JSON.stringify([application.id, application.identity?.organizationName || ""])} application={application} />;
}

function CompanyReviewForm({ application }) {
  const [data, setData] = useState(null);
  const [name, setName] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [aliases, setAliases] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const saving = useRef(false);
  const applicationId = application.id;

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const record = await call("getTwoWeeksCompanyReview", { applicationId });
        if (!current) return;
        if (!record?.resolved || !Array.isArray(record.companies)) throw new Error("invalid company review");
        setData(record);
        setCompanyId(record.resolved.companyId || "");
        const master = record.companies.find(company => company.id === record.resolved.companyId);
        setName(record.review?.standardName || master?.standardName || record.input || "");
      } catch (error) {
        if (current) setLoadError(errorText(error));
      }
    }
    load();
    return () => { current = false; };
  }, [applicationId, revision]);

  function reload() {
    setData(null);
    setLoadError("");
    setRevision(value => value + 1);
  }

  async function save(action) {
    if (!data || saving.current || !memo.trim()) return;
    saving.current = true;
    setBusy(true);
    setMessage("");
    try {
      await call("reviewTwoWeeksCompany", {applicationId, action, companyId: action === "confirm" ? companyId : "",
        standardName: name, aliases: aliases.split(/[,\n]/).map(item => item.trim()).filter(Boolean),
        memo, expectedInputKey: data.inputKey});
      setMessage("회사 확인 결과를 저장했어요.");
      setMemo("");
      setAliases("");
      reload();
    } catch (error) {
      const text = errorText(error, true);
      if (["functions/invalid-argument", "functions/already-exists"].includes(error?.code)) setMessage(text);
      else { setData(null); setLoadError(text); }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const input = data ? data.input : application.identity?.organizationName;
  const query = String(input || "").trim().toLowerCase();
  const similar = query && data ? data.companies.filter(company =>
    company.standardName?.toLowerCase().includes(query.slice(0, 2)) ||
    company.aliases?.some(alias => String(alias).toLowerCase().includes(query))).slice(0, 8) : [];
  return <section aria-label="회사명 확인" className="my-4 space-y-3 rounded-xl border border-solid border-zinc-200 bg-white p-4">
    <h3 className="font-bold">회사명 확인 · 비공개</h3>
    <p className="text-sm text-zinc-700">입력 회사명: {input || "미입력"}</p>
    {loadError ? <div role="alert" className="text-sm text-amber-900"><p>{loadError}</p>
      <button type="button" onClick={reload} className="mt-2 rounded border border-zinc-300 px-3 py-2 font-bold">다시 조회</button>
    </div> : !data ? <p role="status" className="text-sm text-zinc-500">회사 확인 기록을 불러오는 중입니다.</p> : null}
    {data ? <><p className="text-sm text-zinc-600">처리 상태: {labels[data.resolved.status] || "확인 필요"}</p>
      <p className="text-xs text-zinc-500">정리한 이름: {data.inputKey || "없음"}{similar.length ? ` · 유사 항목: ${similar.map(company => company.standardName).join(", ")}` : ""}</p>
      <label className="block text-xs">기존 표준 회사<select aria-label="기존 표준 회사" value={companyId} onChange={e=>{setCompanyId(e.target.value);const c=data.companies.find(c=>c.id===e.target.value);if(c)setName(c.standardName);}} className="mt-1 h-11 w-full rounded border border-solid border-zinc-300 bg-white px-3"><option value="">새 회사로 등록</option>{data.companies.map(c=><option key={c.id} value={c.id}>{c.standardName}{c.legalEntity?` · ${c.legalEntity}`:''}</option>)}</select></label>
      <input aria-label="표준 회사명" placeholder="표준 회사명" value={name} onChange={e=>setName(e.target.value)} maxLength={100} className="h-11 w-full rounded border border-solid border-zinc-300 px-3 text-sm"/>
      <input aria-label="회사 별칭" placeholder="같은 법인 별칭 · 쉼표로 구분" value={aliases} onChange={e=>setAliases(e.target.value)} maxLength={1000} className="h-11 w-full rounded border border-solid border-zinc-300 px-3 text-sm"/>
      <textarea aria-label="회사 확인 근거" placeholder="확인 근거·별도 법인 또는 지점 구분 메모" value={memo} onChange={e=>setMemo(e.target.value)} rows={2} maxLength={500} className="w-full rounded border border-solid border-zinc-300 p-3 text-sm"/>
      <p className="text-xs leading-5 text-zinc-500">유사한 문자열과 계열사를 자동으로 합치지 않습니다. 별도 법인이면 ‘다른 회사로 구분’, 회사가 없는 직업이면 ‘해당 없음’을 사용하세요. 확인 근거가 이력에 남습니다.</p>
      <div className="flex flex-wrap gap-2">{[['confirm','동일 회사 확정'],['separate','다른 회사로 구분'],['pending','확인 보류'],['not_applicable','해당 없음']].map(([v,l])=><button type="button" key={v} disabled={busy||!memo.trim()} onClick={()=>save(v)} className="min-h-10 rounded border border-solid border-zinc-300 px-3 text-xs font-bold disabled:opacity-40">{l}</button>)}</div></>:null}
    {message && <p role="status" className="text-sm text-zinc-600">{message}</p>}
  </section>;
}
