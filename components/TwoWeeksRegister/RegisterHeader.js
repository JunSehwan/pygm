import LogoMark from "../TwoWeeksLanding/LogoMark";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { FiChevronRight } from "react-icons/fi";
import { TWOWEEKS_DASHBOARD_PATH } from "./constants";
import DashboardConfirmModal from "./DashboardConfirmModal";

export default function RegisterHeader() {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);

  const openModal = () => setModalOpen(true);
  const closeModal = () => setModalOpen(false);
  const goDashboard = async () => {
    closeModal();
    try {
      const moved = await router.push(TWOWEEKS_DASHBOARD_PATH);
      if (moved === false && typeof window !== "undefined") window.location.assign(TWOWEEKS_DASHBOARD_PATH);
    } catch (error) {
      if (typeof window !== "undefined") window.location.assign(TWOWEEKS_DASHBOARD_PATH);
    }
  };

  return (
    <>
      <header className="fixed left-0 top-0 z-40 w-full border-b border-[#deded9] bg-white/95 text-[#191919] backdrop-blur">
        <div className="mx-auto flex h-[56px] w-full max-w-[720px] items-center justify-between px-4 sm:px-5 md:h-[64px] md:px-6">
          <Link href="/2weeks" className="flex min-w-0 items-center gap-2.5" aria-label="2WEEKS 홈">
            <LogoMark className="h-9 w-9 shrink-0"/>
            <span className="text-[16px] font-extrabold tracking-tight text-[#191919]">2WEEKS</span>
          </Link>

          <button
            type="button"
            onClick={openModal}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[#deded9] bg-transparent px-2.5 text-[11px] font-bold text-[#191919] transition hover:border-[#191919] hover:text-[#191919] md:h-9 md:px-3 md:text-xs"
          >
            신청현황 조회
            <FiChevronRight className="text-[13px]" />
          </button>
        </div>
      </header>

      <DashboardConfirmModal open={modalOpen} onClose={closeModal} onConfirm={goDashboard} />
    </>
  );
}
