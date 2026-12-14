import Link from "next/link";
import Image from "next/image";
import {
  FiArrowRight,
  FiBriefcase,
  FiCamera,
  FiClock,
  FiHeart,
  FiMapPin,
  FiShield,
  FiUser,
} from "react-icons/fi";
import { trackTwoWeeksEvent } from "lib/gtag";
import { REGISTER_URL } from "./constants";

// 모든 프로필 정보와 사진은 가상의 홍보 예시입니다.
// 실제 회원 데이터나 Firestore 문서를 읽지 않습니다.
const sampleProfile = {
  nickname: "민준",
  age: "만 34세",
  gender: "남성",
  basic: [
    { label: "키", value: "178cm" },
    { label: "직업군", value: "회사원" },
    { label: "학력", value: "4년제 대학 졸업" },
    { label: "회사 유형", value: "중견기업" },
  ],
  lifestyle: [
    { label: "활동지역", value: "강남 · 서초 · 관악" },
    { label: "가능한 시간", value: "토요일 저녁 · 일요일 낮" },
    { label: "MBTI", value: "ENFJ" },
    { label: "관심사", value: "전시회 · 러닝 · 재즈" },
  ],
  values: [
    { label: "결혼 의향", value: "좋은 사람과 진지하게" },
    { label: "자녀 계획", value: "서로 이야기해보고 싶어요" },
    { label: "종교", value: "무교" },
    { label: "흡연", value: "비흡연" },
    { label: "음주", value: "주 1~2회" },
  ],
  introduction: "대화가 잘 통하고, 평범한 일상도 즐겁게 나눌 수 있는 인연을 만나고 싶어요.",
};

const sampleImages = [
  "/images/twoweeks/landing/profile-example-man-1.webp",
  "/images/twoweeks/landing/profile-example-man-2.webp",
  "/images/twoweeks/landing/profile-example-man-3.webp",
];

function ProfileInfoGroup({ title, icon: Icon, items, columns = 2 }) {
  return (
    <div className="border-t border-[#e9eef5] py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="mb-3 flex items-center gap-2 text-[13px] font-extrabold text-[#254669]">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#edf4ff] text-[#3068d9]">
          <Icon size={15} aria-hidden="true" />
        </span>
        {title}
      </div>
      <dl className={`grid gap-x-2 gap-y-2 ${columns === 3 ? "sm:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2"}`}>
        {items.map(({ label, value }) => (
          <div key={label} className="min-w-0 p-2 rounded-md border border-solid border-slate-200 ">
            <dt className="mb-0.5 text-[11px] font-semibold text-[#8293a7]">{label}</dt>
            <dd className="break-keep text-[13px] font-bold leading-[1.5] text-[#24405c]">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function MatchingProfilePreviewSection() {
  return (
    <section
      id="profile-preview"
      aria-labelledby="tw-profile-preview-title"
      className="tw-screen-section bg-white"
    >
      <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
        <div className="mx-auto max-w-[760px] text-center">
          {/* <p className="text-[12px] font-extrabold tracking-[0.13em] text-[#3068d9]">
            소개받기 전에 확인할 수 있어요
          </p> */}
          <h2 id="tw-profile-preview-title" className="tw-heading mt-4">
            상대방과의 <span className="text-[#3068d9]">공감대</span>를 확인해보세요.
          </h2>
          <p className="tw-lead mt-4">
            한 사람의 첫인상부터 생활습관, 가치관까지 살펴본 뒤 만남을 결정하세요.
          </p>
        </div>

        {/* PC용 가로형 예시 카드 한 개. 하단에 같은 항목을 설명하는 목록은 두지 않습니다. */}
        <article className="mx-auto mt-9 max-w-[1120px] overflow-hidden rounded-[28px] border border-[#dbe6f3] bg-white p-4 shadow-[0_20px_60px_rgba(32,66,108,0.08)] sm:p-6 lg:p-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[#edf1f6] pb-4">
            <div className="flex items-center gap-2 text-[12px] font-extrabold text-[#426d9d]">
              <FiUser aria-hidden="true" /> 이런 프로필을 확인할 수 있어요
            </div>
            <span className="rounded-full bg-[#eef4ff] px-3 py-1.5 text-[11px] font-extrabold text-[#476b9d]">
              가상 인물 · 프로필 예시
            </span>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,295px)_minmax(0,1fr)] lg:gap-9">
            <div className="mx-auto w-full max-w-[330px] lg:max-w-none">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[20px] bg-[#edf3fa]">
                <Image
                  src={sampleImages[0]}
                  alt="가상 남성 프로필 대표사진 예시"
                  fill
                  sizes="(max-width: 1023px) 320px, 295px"
                  className="object-cover object-top"
                />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {sampleImages.slice(1).map((src, index) => (
                  <div key={src} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-[#edf3fa]">
                    <Image
                      src={src}
                      alt={`가상 남성 프로필 추가사진 ${index + 1}`}
                      fill
                      sizes="(max-width: 1023px) 155px, 145px"
                      className="object-cover object-center"
                    />
                  </div>
                ))}
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#8194aa]">
                <FiCamera aria-hidden="true" /> 얼굴 · 일상 등 사진 3장 예시
              </p>
            </div>

            <div className="min-w-0">
              <div className="mb-5 flex flex-wrap items-end gap-3">
                <div>
                  <p className="mb-1 text-[11px] font-bold text-[#7890ad]">닉네임</p>
                  <h3 className="text-[27px] font-black tracking-[-0.045em] text-[#183451]">
                    {sampleProfile.nickname}
                  </h3>
                </div>
                <div className="mb-1 flex items-center gap-2">
                  <span className="rounded-full bg-[#edf4ff] px-3 py-1 text-[12px] font-extrabold text-[#3068d9]">
                    {sampleProfile.gender}
                  </span>
                  <span className="text-[14px] font-bold text-[#58728e]">{sampleProfile.age}</span>
                </div>
              </div>

              <ProfileInfoGroup title="기본 프로필" icon={FiBriefcase} items={sampleProfile.basic} />
              <ProfileInfoGroup title="일상과 취향" icon={FiMapPin} items={sampleProfile.lifestyle} />
              <ProfileInfoGroup title="가치관과 생활" icon={FiHeart} items={sampleProfile.values} columns={3} />

              <div className="mt-4 rounded-2xl bg-[#f3f7fc] px-4 py-4">
                <p className="mb-1 text-[11px] font-extrabold text-[#52749b]">한마디 소개</p>
                <p className="break-keep text-[13px] font-semibold leading-[1.75] text-[#345572]">
                  “{sampleProfile.introduction}”
                </p>
              </div>
            </div>
          </div>
        </article>

        <div className="mx-auto mt-5 max-w-[1100px] text-center">
          <p className="flex flex-wrap items-center justify-center gap-2 break-keep text-[12px] leading-6 text-[#71869f]">
            <FiShield size={15} aria-hidden="true" />
            정확한 회사·학교명은 수락 전후 모두 비공개이며, 실명·인증자료는 소개 단계에 공개되지 않습니다.
            연락처는 만남 후 상호 동의 시에만 연결돼요.
          </p>
          <p className="mt-1 text-[11px] text-[#90a0b1]">실제 표시 내용은 회원이 입력한 항목에 따라 달라질 수 있습니다.</p>
          <Link
            href={REGISTER_URL}
            onClick={() => trackTwoWeeksEvent("twoweeks_cta_click", { location: "profile_preview", destination: "register" })}
            className="tw-btn-primary mt-6 w-full sm:w-auto"
          >
            나도 소개 받아보기 <FiArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
