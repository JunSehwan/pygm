import { TABS } from "./constants";
import { cx } from "./utils";

const GROUPS = [
  { label: "오늘 할 일", ids: ["overview"] },
  { label: "회원관리", ids: ["applications", "review", "experienceReview", "safetyReports"] },
  { label: "매칭관리", ids: ["matching"] },
  { label: "만남관리", ids: ["schedule", "results"] },
  { label: "정산관리", ids: ["deposit"] },
  { label: "기타", ids: ["marketingStories", "marketingAttribution", "exitAnalysis", "regionDemand", "homeContent", "referralRewards", "rounds", "cafes", "tools"] },
];

export default function AdminHeader({ activeTab, onChangeTab }) {
  const group = GROUPS.find((g) => g.ids.includes(activeTab)) || GROUPS[0];
  return (
    <header className="sticky top-0 z-30 border-b border-solid border-zinc-200 bg-[#f4f1eb]/95 backdrop-blur">
      <div className="mx-auto w-full max-w-[1440px] px-3 py-3 sm:px-5 lg:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo/2weeks_logo.png" alt="2WEEKS" className="h-8 w-[110px] object-contain" draggable={false} />
            <span className="rounded bg-zinc-900 px-2 py-1 text-[11px] font-bold text-white">운영관리</span>
          </div>
          <nav aria-label="운영관리 주요 메뉴" className="flex gap-1 overflow-x-auto pb-1">
            {GROUPS.map((item) => (
              <button key={item.label} type="button" onClick={() => onChangeTab(item.ids[0])}
                className={cx("shrink-0 rounded-lg border border-solid px-3 py-2.5 text-sm font-bold transition",
                  group.label === item.label ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-600 hover:text-zinc-900")}
              >{item.label}</button>
            ))}
          </nav>
        </div>
        {group.ids.length > 1 ? (
          <nav aria-label={`${group.label} 세부 메뉴`} className="mt-3 flex flex-wrap gap-2">
            {group.ids.map((id) => {
              const tab = TABS.find((item) => item.id === id);
              return <button key={id} type="button" onClick={() => onChangeTab(id)}
                className={cx("rounded-md px-3 py-1.5 text-xs font-bold", activeTab === id ? "bg-blue-100 text-blue-800" : "text-zinc-500 hover:bg-white")}>{tab?.label || id}</button>;
            })}
          </nav>
        ) : null}
      </div>
    </header>
  );
}
