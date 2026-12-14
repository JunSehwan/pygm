import Link from "next/link";
import { FiArrowLeft, FiArrowUpRight, FiBookOpen, FiCoffee, FiHeart, FiShield, FiClock } from "react-icons/fi";
import LogoMark from "components/TwoWeeksLanding/LogoMark";
import { LEGAL_LINKS, LEGAL_META } from "components/About/LegalMeta";

const CONTENTS = [
 ["philosophy","우리는 왜 한 사람씩 소개할까요?"],
 ["meeting","프로필을 넘어 실제 만남으로"],
 ["onehour","첫 만남은 왜 약 60분일까요?"],
 ["process","가입부터 피드백까지 8단계"],
 ["safety","인증과 매칭 검토"],
 ["escort","만남 당일, 이런 상황까지 돕습니다"],
 ["after","만남이 끝난 뒤에는"],
 ["deposit-policy","비용과 만남 보증금"],
];
function ArticleSection({id,number,title,children}) {
 return <section id={id} className="scroll-mt-28 border-solid border-b border-[#e4e9ed] py-10 first:pt-0 md:py-14">
   <div className="mb-3 text-[12px] font-black tracking-wider text-[#3573d4]">{number}</div>
   <h2 className="break-keep text-[clamp(23px,2.5vw,30px)] font-black leading-[1.35] tracking-[-.045em] text-[#17314d]">{title}</h2>
   <div className="mt-6 space-y-5 break-keep text-[15px] leading-[1.95] text-[#465b70] md:text-[16px]">{children}</div>
 </section>;
}
function Note({children}) {return <div className="rounded-xl border-l-4 border-[#3573d4] bg-[#f1f5fc] px-5 py-4 text-[14px] leading-7 text-[#435c78]">{children}</div>}
const JOURNEY=[
 ["01","내 소개팅 프로필 만들기","본인확인과 직업자료, 활동지역, 선호조건과 가능한 시간을 작성합니다."],
 ["02","나에게 맞는 한 사람 추천","가능한 후보를 검토하고 한 명의 프로필을 제안합니다."],
 ["03","추천 이유를 보고 수락·패스","서로 일치하는 조건과 상대 프로필을 확인한 후 직접 결정합니다."],
 ["04","서로 수락하면 약속 조율","회원별 이용료·보증금 필요액을 확인하고, 날짜와 카페를 조율합니다."],
 ["05","만남 전 안내","확정된 약속과 이동에 필요한 내용을 확인합니다."],
 ["06","만남 당일 에스코트","도착·현장사진 기록과 문제 발생 시 운영자 문의를 지원합니다."],
 ["07","만남 후 피드백","각자의 재만남 의향을 확인하고, 양쪽 동의 시에만 연락처를 공유합니다."],
 ["08","다음 소개 준비","남긴 피드백과 희망조건을 다음 소개 검토에 참고합니다."],
];
export default function TwoWeeksGuide(){
 return <div className="min-h-screen bg-[#eef1f5] font-sans text-[#17314d]">
 <div className="mx-auto max-w-[1200px] bg-[#fffefa] shadow-[0_0_42px_rgba(18,46,75,.045)]">
 <header className="sticky top-0 z-40 border-b border-[#e7eaf0] bg-[#fffefa]/95 backdrop-blur-xl">
  <div className="mx-auto flex h-[68px] max-w-[1080px] items-center justify-between px-5 md:px-8"><Link href="/2weeks" className="inline-flex items-center gap-2 text-sm font-black"><LogoMark variant="dark" decorative={false} className="h-9 w-9"/>투윅스</Link><div className="flex items-center gap-4"><span className="hidden text-xs font-semibold text-[#8390a2] sm:inline">서비스 상세안내</span><button type="button" onClick={()=>{if(typeof window!=="undefined"&&window.opener){window.close();}else if(typeof window!=="undefined"){window.location.assign('/2weeks');}}} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#dbe1e9] bg-white px-4 text-xs font-bold text-[#385573] hover:border-[#9cafc9]"><FiArrowLeft/> 닫기 / 돌아가기</button></div></div>
 </header>
 <main className="mx-auto max-w-[1080px] px-5 pb-20 pt-12 md:px-8 md:pt-20">
  <div className="max-w-[780px] border-b border-[#dde4ea] pb-12 md:pb-16">
    <div className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-[#3573d4]"><FiBookOpen/> 서비스 이야기</div>
    <h1 className="break-keep text-[clamp(34px,4.5vw,53px)] font-black leading-[1.28] tracking-[-.055em]">좋은 소개는,<br/>실제 만남으로 이어져야 하니까.</h1>
    <p className="mt-6 max-w-[650px] break-keep text-[16px] leading-8 text-[#697c90]">끝없는 프로필 탐색보다 한 사람에게 집중하고, 채팅으로 끝나는 소개보다 직접 마주하는 시간을 중요하게 생각합니다. 투윅스가 이렇게 운영되는 이유를 설명할게요.</p>
    <div className="mt-7 flex flex-wrap gap-3 text-[12px] font-bold text-[#637d98]"><span className="rounded-full bg-[#eff4fb] px-3 py-2">1:1 소개</span><span className="rounded-full bg-[#eff4fb] px-3 py-2">카페 약 60분</span><span className="rounded-full bg-[#eff4fb] px-3 py-2">만남 이후까지</span></div>
  </div>
  <div className="grid items-start  gap-8 pt-12 md:grid-cols-[240px_minmax(0,1fr)] md:gap-14">
   <aside className="md:sticky md:top-[98px]"><p className="mb-4 text-sm font-black text-[#183a5e]">이 글의 목차</p><nav aria-label="서비스 상세안내 목차" className="grid gap-1 border-l-2 border-[#e3e9f3]">{CONTENTS.map(([id,label],i)=><a key={id} href={`#${id}`} className="border-l-2 border-transparent py-2 pl-3 text-left text-[13px] leading-6 text-[#667b91] hover:border-[#3573d4] hover:text-[#3573d4]">{String(i+1).padStart(2,'0')} · {label}</a>)}</nav></aside>
   <article className="min-w-0">
    <ArticleSection id="philosophy" number="01" title="우리는 왜 한 사람씩 소개할까요?">
      <p>선택지가 많아지면 더 좋은 결정을 내릴 수 있을 것 같지만, 그만큼 서로를 충분히 알아볼 시간이 줄어들 수도 있습니다. 프로필을 끝없이 넘기다 보면 조건을 비교하는 일이 만남 자체보다 커지기도 하죠.</p>
      <p>심리학에서는 이런 경험을 <strong className="text-[#17314d]">선택 과부하(choice overload)</strong>라고 부릅니다. 다만 연구 결과가 모두 같지는 않습니다. 2010년 메타분석에서는 선택지가 많다는 사실만으로 불만족이 늘어난다는 일관된 효과를 발견하지 못했고, 이후 연구는 선택의 복잡성·난이도·선호의 불확실성에 따라 영향이 달라진다고 설명합니다.</p>
      <Note>투윅스가 한 사람씩 소개하는 건 “선택지가 적을수록 연애가 잘된다”는 공식 때문이 아니에요. <strong>한 사람의 소개 이유를 이해하고, 실제로 만나볼지 충분히 결정할 기회</strong>를 드리기 위한 운영 방식입니다.</Note>
      <p>희망 연령, 활동지역, 가능한 시간, 가치관과 소개조건을 바탕으로 후보를 검토하고 운영자가 한 분씩 제안해요. 소개받았다고 반드시 만나야 하는 것은 아닙니다.</p>
      <div className="text-xs leading-6 text-[#73889c]">관련 연구: <a className="underline underline-offset-2" href="https://doi.org/10.1086/651235" target="_blank" rel="noopener noreferrer">Scheibehenne et al., 2010 <FiArrowUpRight className="inline"/></a> · <a className="underline underline-offset-2" href="https://doi.org/10.1016/j.jcps.2014.08.002" target="_blank" rel="noopener noreferrer">Chernev et al., 2015 <FiArrowUpRight className="inline"/></a></div>
    </ArticleSection>
    <ArticleSection id="meeting" number="02" title="프로필은 시작이고, 직접 만남이 중요해요.">
      <p>사진과 소개글만으로는 상대의 말투나 표정, 대화의 흐름을 완전히 알기 어려워요. 실제 만나면서야 보이는 편안함과 호감이 있습니다.</p>
      <p>실제 스피드데이팅 참여자들을 추적한 연구에서는 처음 만난 자리에서 느낀 <strong className="text-[#17314d]">상대에 대한 호감과 두 사람만의 궁합 인상</strong>이 이후의 관심과 만남 행동을 예측하는 데 관련이 있었습니다. 물론 첫 만남만으로 궁합을 확정할 수 있다는 뜻은 아닙니다.</p>
      <p>그래서 투윅스는 프로필을 전달하는 데서 끝나지 않고, 두 분 모두 원할 경우 가능한 날짜와 카페를 조율해 오프라인 만남까지 연결합니다.</p>
      <div className="text-xs leading-6 text-[#73889c]">관련 연구: <a className="underline underline-offset-2" href="https://pubmed.ncbi.nlm.nih.gov/36322750/" target="_blank" rel="noopener noreferrer">Initial impressions of compatibility and mate value, PNAS (2022) <FiArrowUpRight className="inline"/></a></div>
    </ArticleSection>
    <ArticleSection id="onehour" number="03" title="첫 만남은 커피 한 잔, 약 60분이면 충분해요.">
      <div className="flex items-center gap-4 rounded-[18px] bg-[#eef4ff] px-5 py-5"><FiCoffee className="shrink-0 text-3xl text-[#3573d4]"/><div><strong className="text-3xl font-black text-[#2864cc]">60분</strong><p className="mt-1 text-xs text-[#607a99]">권장 만남 시간 · 강제 종료 아님</p></div></div>
      <p>처음 보는 사람과 길고 부담스러운 약속을 잡는 대신, 가까운 카페에서 약 60분 편하게 이야기를 나눠보세요. 만남의 목적은 그 자리에서 결론을 내리는 게 아니라, 서로를 조금 더 알고 싶은지 확인하는 거예요.</p>
      <p>서로 편하다면 더 이야기해도 괜찮아요. 60분이 지나면 대화를 끝내야 한다는 규칙은 아닙니다.</p>
    </ArticleSection>
    <ArticleSection id="process" number="04" title="소개 신청부터 다음 인연까지, 8단계">
      <div className="space-y-0">{JOURNEY.map(([number,title,desc])=><div key={number} className="grid grid-cols-[42px_1fr] gap-3 border-b border-[#edf0f3] py-4 last:border-b-0"><span className="font-black text-[#3573d4]">{number}</span><div><strong className="text-[#233e5c]">{title}</strong><p className="mt-1 text-[14px] leading-7">{desc}</p></div></div>)}</div>
      <Note>‘2주’는 매칭 시작 이후 약 2주 내 실제 만남까지 연결하는 것을 목표로 한다는 뜻이에요. 2주마다 새 상대를 무조건 소개하거나 일정 확정을 보장한다는 의미는 아닙니다.</Note>
    </ArticleSection>
    <ArticleSection id="safety" number="05" title="처음 만나는 사이, 확인은 꼼꼼하게.">
      <div className="space-y-4">{[[FiShield,"본인인증","회원의 본인 확인 상태를 검토합니다."],[FiBookOpen,"재직·직업 자료","제출된 증빙과 직업정보를 운영자가 확인합니다."],[FiHeart,"매칭 조건 검토","생활권과 가능한 시간, 희망조건을 살펴봅니다."]].map(([Icon,title,desc])=><div key={title} className="flex gap-4"><Icon className="mt-1 shrink-0 text-[#3573d4]"/><div><strong className="text-[#233e5c]">{title}</strong><p>{desc}</p></div></div>)}</div>
      <p>인증이 언제 완료되고 어떤 자료를 다시 요청하는지는 신청 상태에 따라 달라질 수 있어요. 아직 심사 중인 회원까지 모두 인증 완료되었다고 표시하지 않습니다.</p>
    </ArticleSection>
    <ArticleSection id="escort" number="06" title="만남 당일, 곤란할 때는 도움을 요청하세요.">
      <p>약속 시간과 장소가 정해져도 처음 만나는 날에는 변수가 생길 수 있어요. 그래서 투윅스는 도착 확인뿐 아니라 지각·상대 찾기·운영자 도움 요청 경로도 제공합니다.</p>
      <div className="grid gap-3 sm:grid-cols-2">{[["도착했어요","현장 도착 상태 확인"],["조금 늦어요","지각 상황을 접수하고 안내"],["상대방을 못 찾겠어요","운영자가 상황을 확인할 수 있도록 접수"],["도움이 필요해요","운영자 문의·지원 연결"]].map(([title,desc])=><div key={title} className="rounded-xl border border-[#e5eaf2] bg-white px-4 py-4"><strong className="text-sm text-[#254260]">{title}</strong><p className="mt-1 text-xs leading-6 text-[#70869c]">{desc}</p></div>)}</div>
      <Note>당일 도움 요청은 실시간 긴급 구조 서비스가 아니며, 운영자 연락 가능 여부와 문자 전달 상황에 따라 응답시간이 달라질 수 있습니다. 위험하거나 긴급한 상황에서는 즉시 112·119에 연락해주세요.</Note>
    </ArticleSection>
    <ArticleSection id="after" number="07" title="만남이 끝난 뒤에는 각자의 마음을 확인해요.">
      <p>서로 어떤 시간을 보냈는지, 다시 만나보고 싶은지 간단한 피드백을 남겨요. 어느 한쪽만 원한다면 연락처는 공개하지 않습니다.</p>
      <div className="grid gap-4 sm:grid-cols-2"><div className="rounded-xl bg-[#fff3f0] p-5"><p className="font-black text-[#ad645f]">상호 호감이 아니라면</p><p className="mt-3 text-sm leading-7">이번 소개는 여기에서 마무리됩니다. 남겨주신 의견은 다음 인연을 검토할 때 참고합니다.</p></div><div className="rounded-xl bg-[#eef5ff] p-5"><p className="font-black text-[#3269cb]">두 분 모두 다시 만나고 싶다면</p><p className="mt-3 text-sm leading-7">서로 연락처 공개에 동의한 경우에만 공유됩니다. 다음 만남은 두 분의 선택이에요.</p></div></div>
      <p>자동으로 무제한 재매칭을 제공하거나 모든 피드백을 분석하는 것은 아닙니다. 운영자가 확인 가능한 조건과 의견을 다음 소개에 참고합니다.</p>
    </ArticleSection>
    <ArticleSection id="deposit-policy" number="08" title="비용과 만남 보증금은 어떻게 운영하나요?">
      <div className="flex flex-wrap gap-3"><div className="min-w-[155px] flex-1 rounded-xl border border-[#e5eaf2] bg-white p-5"><p className="text-xs font-bold text-[#7a8da0]">만남 이용료 · 남녀 공통</p><strong className="mt-2 block text-3xl font-black text-[#3269cb]">5,000원</strong></div><div className="min-w-[155px] flex-1 rounded-xl border border-[#e5eaf2] bg-white p-5"><p className="text-xs font-bold text-[#7a8da0]">만남 보증금 · 반환 가능</p><strong className="mt-2 block text-lg font-black text-[#254260]">남성 20,000원 · 여성 10,000원</strong></div></div>
      <p>가입·소개 확인·수락은 무료예요. 두 사람이 모두 수락하면 일정 조율 전에 회원별 적용 이용료와 보증금의 입금 필요액을 안내합니다. 추가 입금이 필요한 경우 관리자 확인 후 일정 선택이 시작됩니다.</p>
      <p>보증금은 만남 이용료와 별도로 관리하는 예치금입니다. 정상 만남 후 반환을 신청하거나 다음 만남에 사용할 수 있어요. 취소·노쇼 시에는 실제 적용 규정에 따라 관리자 검토 후 차감될 수 있습니다. 카페 음료는 각자 부담합니다.</p>
      <Note>위 금액은 신규 요금정책 기준입니다. 기존 가입자의 약속된 혜택, 별도 플랫폼 승인, 보유 보증금에 따라 실제 청구액이 달라질 수 있으며, 과거 결제·보증금 기록에는 소급 적용되지 않습니다.</Note>
    </ArticleSection>
    <div className="pt-8 text-center"><FiClock className="mx-auto text-2xl text-[#3573d4]"/><p className="mt-3 text-sm font-bold text-[#4d6681]">더 궁금한 내용은 상단 목차에서 찾아보세요.</p><button type="button" onClick={()=>{if(window.opener)window.close();else window.location.assign('/2weeks');}} className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#dce4ed] bg-white px-6 py-3 text-sm font-black hover:bg-[#f3f6fa]"><FiArrowLeft/> 안내 닫기</button></div>
   </article>
  </div>
 </main>
 <footer className="border-t border-[#e4eaf0] px-5 py-8 text-xs leading-6 text-[#73859a] md:px-8"><div className="mx-auto flex max-w-[1080px] flex-col justify-between gap-4 md:flex-row"><p>{LEGAL_META.companyName} · {LEGAL_META.businessRegistrationNumber}<br/>{LEGAL_META.address}<br/>{LEGAL_META.phoneNumber} · {LEGAL_META.email}</p><div className="flex flex-wrap gap-x-4 gap-y-1"><Link href="/2weeks">투윅스 홈</Link>{LEGAL_LINKS.map(link=><Link href={link.href} key={link.href}>{link.label}</Link>)}</div></div></footer>
 </div></div>;
}
