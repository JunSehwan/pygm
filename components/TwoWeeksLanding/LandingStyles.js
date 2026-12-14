export default function LandingStyles() {
  return <style jsx global>{`
    html:has(.tw-landing){scroll-behavior:smooth;scroll-padding-top:0}
    html:has(.tw-landing),body:has(.tw-landing),#__next:has(.tw-landing){overflow-x:clip}
    .tw-landing{font-family:inherit;overflow-x:clip;background:#fff;color:#191919}
    .tw-landing main{width:100%;max-width:none;margin:0;background:#fff;border:0;box-shadow:none}
    .tw-landing .tw-heading{font-size:clamp(31px,3.3vw,44px);line-height:1.25;letter-spacing:-.045em;font-weight:800;color:#191919;word-break:keep-all}
    .tw-landing .tw-lead{font-size:17px;line-height:1.8;color:#666661;word-break:keep-all}
    .tw-landing .tw-eyebrow{display:block;font-size:12px;font-weight:750;color:#bd3e39}
    .tw-landing .tw-screen-section{display:block;padding-block:80px;scroll-margin-top:88px}
    .tw-landing .tw-btn-secondary{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 16px;border:1px solid #deded9;border-radius:8px;background:#fff;color:#191919;font-size:14px;font-weight:700}
    .tw-landing .tw-btn-secondary:hover{border-color:#191919}
    .tw-landing .tw-screen-section>div:first-child{max-width:1280px;padding-inline:48px}
    .tw-landing .tw-members-section{background:#f8f7f3;overflow:hidden}
    .tw-landing .tw-members-lead{font-size:15px;color:#666661;line-height:1.85}
    .tw-landing .tw-member-window{max-width:1232px;margin:30px auto 0;overflow-x:auto;scrollbar-width:thin;scrollbar-color:#c9c9bf transparent;padding:3px 24px 15px}
    .tw-landing .tw-member-track{display:flex;width:max-content;min-width:100%;justify-content:center}
    .tw-landing .tw-member-group{display:flex;flex-shrink:0;gap:16px;list-style:none;padding:0 16px 0 0;margin:0}
    .tw-landing .tw-member-card{display:flex;flex-direction:column;flex-shrink:0;width:282px;padding:23px;border:1px solid #e2e1d8;border-radius:14px;background:#fff;box-shadow:none}
    .tw-landing .tw-member-card h3{font-size:20px;color:#191919}
    .tw-landing .tw-member-card p{color:#666661}
    .tw-landing .tw-member-card>div:nth-child(2){font-size:14px;color:#45453f}
    .tw-landing .tw-member-card svg{color:#bd3e39}
    .tw-landing .tw-member-avatar{display:flex;align-items:flex-end;justify-content:center;flex-shrink:0;overflow:hidden;width:68px;height:68px;border:1px solid #e5e4da;border-radius:16px;background:#f5f4ef}
    .tw-landing .tw-member-avatar img{display:block;max-width:none;width:74px;height:74px;object-fit:contain;transform:translateY(4px)}
    .tw-landing .tw-member-values{margin-top:15px;padding:11px 12px;border-radius:7px;background:#f7f6f1;font-size:12px;line-height:1.85;color:#666661}
    .tw-landing .tw-member-values p+p{margin-top:2px}
    .tw-landing .tw-member-feature{display:flex;align-items:flex-start;gap:7px;margin-top:auto;padding-top:16px;font-size:12px;line-height:1.7;color:#666661}
    .tw-landing .tw-member-motion{display:grid;place-items:center;flex-shrink:0;width:40px;height:40px;border:1px solid #deded5;border-radius:50%;background:#fff;color:#191919}
    .tw-landing .tw-member-motion:focus-visible{outline:2px solid #bd3e39;outline-offset:3px}
    .tw-landing .tw-member-window.is-moving{overflow:hidden;mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent)}
    .tw-landing .is-moving .tw-member-track{justify-content:initial;animation:tw-member-flow var(--tw-member-duration) linear infinite}
    .tw-landing .tw-member-window:hover .tw-member-track{animation-play-state:paused!important}
    @keyframes tw-member-flow{from{transform:translateX(0)}to{transform:translateX(-50%)}}
    .tw-landing #reviews{background:#fff}
    .tw-landing #reviews .tw-lead{font-size:16px}
    .tw-landing #reviews .tw-stage-entrance p{color:#191919}
    .tw-landing #reviews svg{color:#bd3e39}
    .tw-landing #reviews>div>div:last-child{border:1px solid #e5e4da;border-radius:16px;box-shadow:none;background:#f8f7f3}
    .tw-landing .tw-stage-entrance{animation:tw-review-in .3s ease-out both}
    @keyframes tw-review-in{from{opacity:.5;transform:translateY(6px)}to{opacity:1;transform:none}}
    .tw-landing .tw-promotion{position:fixed;inset:auto 20px max(14px,env(safe-area-inset-bottom));z-index:70;max-width:1184px;margin-inline:auto;overflow:hidden;border:1px solid #deded6;border-radius:12px;background:#fffffff5;box-shadow:0 6px 30px #1919190d;color:#191919;backdrop-filter:blur(16px)}
    .tw-landing .tw-promotion-inner{display:flex;align-items:center;justify-content:space-between;gap:22px;min-height:82px;padding:12px 20px}
    .tw-landing .tw-promotion-copy{min-width:0}
    .tw-landing .tw-promotion-label{display:flex;align-items:center;gap:11px;font-size:10px;font-weight:750;line-height:1.5}
    .tw-landing .tw-promotion-label>span:first-child{color:#bd3e39}
    .tw-landing .tw-promotion-deadline{font-weight:500;color:#666661}
    .tw-landing .tw-promotion-title{font-size:15px;font-weight:700;line-height:1.5;letter-spacing:-.03em;margin-top:3px;word-break:keep-all}
    .tw-landing .tw-promotion-title del{font-size:12px;color:#85857d;font-weight:500;margin:0 7px}
    .tw-landing .tw-promotion-title strong{font-size:22px;color:#bd3e39;font-weight:800}
    .tw-landing .tw-promotion-note{font-size:11px;line-height:1.5;color:#666661;margin-top:2px}
    .tw-landing .tw-recruitment-dock{background:#fff5f2;border-color:#bd6457;box-shadow:0 3px 22px #49302829}
    .tw-landing .tw-promotion-price-line{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 9px}
    .tw-landing .tw-promotion-prices{display:inline-flex;align-items:baseline;gap:7px;white-space:nowrap}
    .tw-landing .tw-promotion-prices del{margin:0;color:#69665f;font-size:13px}
    .tw-landing .tw-promotion-discount{padding:2px 6px;border-radius:4px;background:#f6dfd9;color:#96312c;font-size:11px;line-height:1.35;font-weight:800}
    .tw-landing .tw-promotion-amount{font-size:11px;color:#69665f}
    .tw-landing .tw-promotion-actions{display:flex;align-items:center;gap:20px;flex-shrink:0}
    .tw-landing .tw-promotion-clock{display:flex;align-items:center;gap:8px}
    .tw-landing .tw-promotion-clock-label{font-size:10px;color:#666661;white-space:nowrap}
    .tw-landing .tw-promotion-countdown{gap:3px}
    .tw-landing .tw-promotion-countdown>div>div{min-width:33px;padding:4px 5px;background:#f3f2ec;border-radius:4px;box-shadow:none}
    .tw-landing .tw-promotion-countdown>div>div>span:first-child{font-size:14px;color:#191919;letter-spacing:0}
    .tw-landing .tw-promotion-countdown>div>div>span:last-child{font-size:8px;color:#666661;margin-left:2px}
    .tw-landing .tw-promotion-countdown>div>span{font-size:9px;color:#aaa99f;margin-right:3px}
    .tw-landing .tw-promotion-cta{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:10px 15px;background:#191919;border-radius:8px;color:#fff;font-size:13px;font-weight:750;white-space:nowrap}
    .tw-landing .tw-promotion-cta:hover{background:#353535}
    .tw-landing .tw-footer{width:100%;max-width:none;background:#f6f5f0;color:#191919}
    .tw-landing .tw-footer>div{border-color:#deded5;padding-inline:48px}
    .tw-landing .tw-footer>div>div{max-width:1184px;padding-inline:0}
    .tw-landing .tw-footer p,.tw-landing .tw-footer a{color:#191919}
    .tw-landing .tw-footer .text-\\[12px\\]{color:#666661}
    @media(max-width:1023px){.tw-landing .tw-screen-section>div:first-child{padding-inline:32px}.tw-landing .tw-footer>div{padding-inline:32px}.tw-landing .tw-promotion-actions{gap:12px}.tw-landing .tw-promotion-clock-label{display:none}}
    @media(max-width:767px){
      .tw-landing .tw-screen-section{padding-block:55px}.tw-landing .tw-screen-section>div:first-child{padding-inline:22px}.tw-landing .tw-heading{font-size:30px}.tw-landing .tw-members-lead{font-size:14px}
      .tw-landing .tw-member-card{width:264px;padding:20px}.tw-landing .tw-member-window{margin-top:24px;padding-inline:22px}.tw-landing .tw-member-group{gap:12px;padding-right:12px}
      .tw-landing .tw-promotion{inset-inline:10px;bottom:max(10px,env(safe-area-inset-bottom));border-radius:10px}
      .tw-landing .tw-promotion-inner{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 10px;min-height:0;padding:10px 12px}
      .tw-landing .tw-promotion-copy{grid-column:1/-1}.tw-landing .tw-promotion-label{justify-content:space-between;font-size:9px}.tw-landing .tw-promotion-title{font-size:13px;margin-top:2px}.tw-landing .tw-promotion-title strong{font-size:19px}.tw-landing .tw-promotion-title del{font-size:11px;margin-inline:5px}.tw-landing .tw-promotion-note{font-size:9px;margin-top:1px}
      .tw-landing .tw-promotion-prices{gap:6px}.tw-landing .tw-promotion-price-line .tw-promotion-prices del{margin:0}.tw-landing .tw-promotion-discount,.tw-landing .tw-promotion-amount{font-size:10px}.tw-landing .tw-recruitment-dock .tw-promotion-note{font-size:10px}
      .tw-landing .tw-recruitment-dock .tw-promotion-cta{margin-inline-start:auto}
      .tw-landing .tw-promotion-actions{grid-column:1/-1;justify-content:space-between;gap:9px}.tw-landing .tw-promotion-clock{gap:5px}.tw-landing .tw-promotion-clock-label{display:inline;font-size:9px}
      .tw-landing .tw-promotion-countdown>div:last-child{display:flex}.tw-landing .tw-promotion-countdown>div>div{min-width:28px;padding:3px 4px}.tw-landing .tw-promotion-countdown>div>div>span:first-child{font-size:12px}.tw-landing .tw-promotion-countdown>div>div>span:last-child{font-size:8px}.tw-landing .tw-promotion-cta{min-height:44px;font-size:11px;padding:7px 12px}
      .tw-landing .tw-footer>div{padding-inline:22px}.tw-landing #reviews .tw-lead{font-size:14px}
    }
    @media(prefers-reduced-motion:reduce){html:has(.tw-landing){scroll-behavior:auto}.tw-landing *{animation:none!important;transition:none!important}.tw-landing .tw-member-window.is-moving{overflow-x:auto;mask-image:none}.tw-landing .tw-member-window.is-moving .tw-member-track{animation:none;transform:none}.tw-landing .tw-member-group[aria-hidden=true],.tw-landing .tw-member-motion{display:none}}
  `}</style>;
}
