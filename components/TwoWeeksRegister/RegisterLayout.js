import RegisterFlowStyles from "./RegisterFlowStyles";
import RegisterHeader from "./RegisterHeader";
import { EDITORIAL_THEME } from "../TwoWeeksShared/editorialTheme";

export default function RegisterLayout({ children, dark = false }) {
  return (
    <div
      style={EDITORIAL_THEME}
      className={
        dark
          ? "min-h-[100dvh] bg-black text-white"
          : "tw-register-root min-h-[100dvh] bg-white text-[#302733]"
      }
    >
      <RegisterFlowStyles />
      <RegisterHeader />
      <div className="pt-[56px] md:pt-[64px]">{children}</div>
    </div>
  );
}
