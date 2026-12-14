import { useEffect, useState } from "react";
import { FiBriefcase, FiHeart, FiPause, FiPlay } from "react-icons/fi";

function isValidItem(item) {
  return [item?.ageGroup, item?.gender, item?.job, item?.area, item?.status].every(
    (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 40
  ) && ["승인완료", "매칭대기", "매칭진행", "만남확정"].includes(item.status);
}

function MemberCard({ item }) {
  const values = Array.isArray(item.values)
    ? item.values.filter((value) => typeof value === "string" && value.trim() && value.length <= 40).slice(0, 2)
    : [];
  return (
    <li className="tw-member-card">
      <div className="flex items-center gap-3.5">
        <span className={item.gender === "여성" ? "tw-member-avatar is-woman" : "tw-member-avatar"} aria-hidden="true">
          <img
            src={item.gender === "여성" ? "/images/twoweeks/members/member-woman-clay.webp" : "/images/twoweeks/members/member-man-clay.webp"}
            alt="" width="88" height="88" loading="lazy" decoding="async"
          />
        </span>
        <div>
          <h3 className="text-[20px] font-extrabold tracking-[-.04em] text-[#193853]">{item.ageGroup}</h3>
          <p className="mt-1 text-[12px] font-semibold text-[#8593a5]">{item.gender} · {item.area}</p>
        </div>
      </div>
      <div className="mt-5 flex items-center gap-2 text-[15px] font-bold text-[#355775]">
        <FiBriefcase className="shrink-0 text-[#7c98b6]" aria-hidden="true" />
        {item.job.includes("회사원") || item.job === "공기업·공공기관 재직" ? "회사원" : item.job}
      </div>
      {values.length ? (
        <div className="tw-member-values">
          {values.map((value) => <p key={value}>{value}</p>)}
        </div>
      ) : null}
      <p className="tw-member-feature">
        <FiHeart className="mt-1 shrink-0 text-[#c887a8]" aria-hidden="true" />
        {typeof item.feature === "string" && item.feature.trim() && item.feature.length <= 40
          ? item.feature : item.area + "에서 만날 수 있어요"}
      </p>
    </li>
  );
}

function MemberGroup({ items, hidden = false }) {
  return (
    <ul className="tw-member-group" aria-hidden={hidden || undefined}>
      {items.map((item, index) => <MemberCard key={index} item={item} />)}
    </ul>
  );
}

export default function ActivityTicker() {
  const [items, setItems] = useState([]);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECTID;
    const endpoint = process.env.NEXT_PUBLIC_TWOWEEKS_ACTIVITY_FEED_URL ||
      (projectId ? "https://asia-northeast3-" + projectId + ".cloudfunctions.net/getTwoWeeksActivityFeed" : "");
    if (!endpoint) {
      return undefined;
    }

    let alive = true;
    let controller;
    const load = () => {
      controller?.abort();
      const requestController = new AbortController();
      controller = requestController;
      fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: requestController.signal,
      })
        .then((response) => {
          if (!response.ok) throw new Error("Member feed unavailable");
          return response.json();
        })
        .then((data) => {
          if (!alive || requestController.signal.aborted) return;
          setItems(Array.isArray(data?.items) ? data.items.filter(isValidItem).slice(0, 14) : []);
        })
        .catch((error) => {
          if (!alive || error?.name === "AbortError") return;
          setItems([]);
        });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") load();
    };
    load();
    const interval = window.setInterval(load, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive = false;
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  if (!items.length) return null;
  const moving = items.length > 3;

  return (
    <section id="members" className="tw-screen-section tw-members-section" aria-labelledby="tw-members-title">
      <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="tw-members-title" className="tw-heading">지금, 이런 분들이 함께해요.</h2>
            <p className="tw-members-lead mt-4 break-keep text-[16px] leading-7">재직이 증명된 능력 있는 남성,<br className="sm:hidden"/> 아름다운 여성분들이 함께해요!</p>
          </div>
          {moving ? (
            <button
              type="button"
              className="tw-member-motion"
              aria-label={paused ? "회원 카드 흐름 재생" : "회원 카드 흐름 일시정지"}
              aria-pressed={paused}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? <FiPlay aria-hidden="true" /> : <FiPause aria-hidden="true" />}
            </button>
          ) : null}
        </div>
      </div>

        <div className={moving ? "tw-member-window is-moving" : "tw-member-window"}>
          <div
            className="tw-member-track"
            style={{
              "--tw-member-duration": Math.max(32, items.length * 7) + "s",
              animationPlayState: paused ? "paused" : "running",
            }}
          >
            <MemberGroup items={items} />
            {moving ? <MemberGroup items={items} hidden /> : null}
          </div>
        </div>

    </section>
  );
}
