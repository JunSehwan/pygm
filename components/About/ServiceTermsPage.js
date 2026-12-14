import React from "react";
import { PiNoteDuotone, PiCheckCircleFill } from "react-icons/pi";

import AboutFrame from "./AboutFrame";
import LegalSectionCard from "./LegalSectionCard";
import { LEGAL_META } from "./LegalMeta";

const TWOWEEKS_DEPOSIT_POLICY_ROWS = [
  {
    stage: "매칭 거절·패스 및 일정·장소 확정 전 취소",
    deduction: "차감 없음",
    handling: "보증금 유지 또는 반환 신청",
    basis: "확정된 만남 약속 이전 단계",
  },
  {
    stage: "만남 시작 24시간 이상 전 취소",
    deduction: "차감 없음",
    handling: "보증금 유지 또는 반환 신청",
    basis: "만남 시작 시각 기준 24시간 이상 남은 경우",
  },
  {
    stage: "만남 시작 24시간 미만, 일방 귀책 취소",
    deduction: "기준 만남 보증금의 50% 이내",
    handling: "개별 적용 정책·귀책 사유 확인",
    basis: "확정된 만남의 직전 취소",
  },
  {
    stage: "사전 연락 없는 무단 불참(노쇼)",
    deduction: "기준 만남 보증금의 100% 이내",
    handling: "노쇼 사실·귀책 여부 확인",
    basis: "상대방의 시간 손실과 현장 확인",
  },
  {
    stage: "정상 완료·상대방 귀책·불가피한 사유",
    deduction: "차감 없음 또는 감면",
    handling: "증빙·상황 검토 후 반환 또는 유지",
    basis: "회원 책임이 없는 경우와 정당한 사유",
  },
];

function InfoLine({ label, value }) {
  return (
    <div className="flex items-start gap-3 rounded-md bg-slate-50 px-3 py-3">
      <div className="min-w-[82px] text-[12px] font-semibold text-slate-800">
        {label}
      </div>
      <div className="flex-1 break-all text-[13px] leading-5 text-slate-600">
        {value}
      </div>
    </div>
  );
}

export default function ServiceTermsPage() {
  return (
    <AboutFrame
      activeTab="service"
      title="이용약관"
      description={`${LEGAL_META.serviceName} 서비스 이용과 관련된 권리, 의무, 책임사항 및 결제·환불 기준을 안내합니다.`}
      hero={
        <section className="rounded-md border border-violet-100 bg-[linear-gradient(135deg,#faf5ff_0%,#ffffff_55%,#eef2ff_100%)] px-4 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-md bg-white/80 text-violet-600 ring-1 ring-violet-100">
              <PiNoteDuotone className="text-[24px]" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[18px] font-bold leading-6 text-slate-900">
                {LEGAL_META.serviceName} 이용약관
              </div>
              <div className="mt-1 break-keep text-[12px] leading-5 text-slate-500">
                본 약관은 회원가입, 프로필 이용, 콘텐츠 작성, 차밍스푼 결제와
                투윅스 매칭·만남 보증금 운영 기준을 규정합니다.
              </div>
            </div>
          </div>
        </section>
      }
    >
      <LegalSectionCard title="사업자 정보">
        <InfoLine label="서비스명" value={LEGAL_META.serviceName} />
        <InfoLine label="운영사" value={LEGAL_META.companyName} />
        <InfoLine label="대표자" value={LEGAL_META.representativeName} />
        {/* <InfoLine label="대표 연락처" value={LEGAL_META.phone} /> */}
        <InfoLine
          label="사업자등록번호"
          value={LEGAL_META.businessRegistrationNumber}
        />
        {/* <InfoLine
          label="통신판매업 신고"
          value={LEGAL_META.mailOrderBusinessNumber}
        /> */}
        <InfoLine label="주소" value={LEGAL_META.address} />
        {/* <InfoLine label="대표 연락처" value={LEGAL_META.phone} /> */}
        <InfoLine label="대표 이메일" value={LEGAL_META.email} />
        <InfoLine label="시행일" value={LEGAL_META.effectiveDate} />
      </LegalSectionCard>

      <LegalSectionCard title="제1조 목적">
        <p>
          본 약관은 {LEGAL_META.companyName}(이하 “회사”라 합니다)가 제공하는{" "}
          {LEGAL_META.serviceName} 및 관련 서비스의 이용과 관련하여 회사와
          회원의 권리, 의무 및 책임사항을 규정하는 것을 목적으로 합니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제2조 정의">
        <p>
          1. “서비스”란 회사가 웹, 모바일 웹 또는 기타 온라인 수단을 통하여
          제공하는 프로필 조회, 매칭, 차밍카드, 알림, 유료 포인트 및 이에
          부수하는 제반 기능을 말합니다.
        </p>
        <p>
          2. “회원”이란 본 약관에 동의하고 회사가 정한 절차에 따라 가입하여
          서비스를 이용하는 자를 말합니다.
        </p>
        <p>
          3. “프로필”이란 회원이 서비스 내에 등록한 사진, 자기소개, 성향,
          가치관, 생활정보, 직업, 학력, 취미 등 본인을 설명하는 정보를 말합니다.
        </p>
        <p>
          4. “차밍카드”란 회원이 작성하거나 답변하는 질문형 콘텐츠를 말합니다.
        </p>
        <p>
          5. “차밍스푼” 또는 “스푼”이란 서비스 내 유료 또는 무상으로 지급되는
          포인트형 이용재화를 말합니다.
        </p>
        <p>
          6. “투윅스”란 성인 회원 간 1:1 소개팅 및 교제 기회를 제공하고,
          프로필 제안부터 일정·장소 선택까지 실제 만남 진행을 지원하는 매칭
          서비스를 말합니다.
        </p>
        <p>
          7. “만남 보증금(기존 명칭: 예치금)”이란 투윅스의 원활한 만남 진행과
          노쇼 방지를 위하여 회원이 맡기는 금액으로서, 서비스 이용료·매칭비·회비
          또는 성혼 대가가 아닌 반환을 전제로 한 보증 성격의 금액을 말합니다.
        </p>
        <p>
          8. “노쇼”란 확정된 만남에 사전 취소 연락 없이 참석하지 않거나,
          약속 시간 이후에도 합리적인 시간 동안 연락 없이 도착하지 않는 경우를
          말합니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제3조 약관의 게시와 변경">
        <p>
          1. 회사는 본 약관의 내용을 회원이 쉽게 확인할 수 있도록 서비스
          화면에 게시합니다.
        </p>
        <p>
          2. 회사는 관계 법령을 위반하지 않는 범위에서 약관을 개정할 수
          있습니다.
        </p>
        <p>
          3. 회사가 약관을 개정하는 경우 시행일과 개정 사유를 명시하여 시행일
          전부터 공지합니다.
        </p>
        <p>
          4. 회원에게 불리한 내용으로 약관을 변경하는 경우 회사는 해당 내용을
          시행일 전 상당한 기간 동안 공지합니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제4조 회원가입 및 계정 관리">
        <p>
          1. 회원은 회사가 정한 절차에 따라 정확한 정보를 입력하여 회원가입을
          신청하여야 합니다.
        </p>
        <p>
          2. 회사는 다음 각 호의 경우 가입 신청을 승낙하지 않거나 사후적으로
          이용계약을 해지할 수 있습니다.
        </p>
        <div className="space-y-2 pt-1">
          {[
            "타인의 정보 또는 허위 정보를 사용한 경우",
            "중복 가입, 비정상적 자동화 가입 또는 부정한 목적이 확인된 경우",
            "법령 또는 본 약관을 위반한 이력이 있는 경우",
            "서비스 운영을 현저히 방해하거나 다른 회원에게 중대한 피해를 줄 우려가 있는 경우",
          ].map((item) => (
            <div
              key={item}
              className="flex items-start gap-2 rounded-md bg-slate-50 px-3 py-3"
            >
              <PiCheckCircleFill className="mt-0.5 shrink-0 text-[15px] text-violet-600" />
              <div className="text-[13px] leading-5 text-slate-700">{item}</div>
            </div>
          ))}
        </div>
        <p>
          3. 회원은 계정 정보의 정확성과 최신성을 유지해야 하며, 계정 관리
          소홀로 발생한 손해에 대한 책임은 회원에게 있습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제5조 서비스의 제공 및 변경">
        <p>
          1. 회사는 회원에게 프로필 등록, 프로필 열람, 차밍카드 작성 및 열람,
          호감 표현, 알림, 결제, 고객지원 등의 서비스를 제공합니다.
        </p>
        <p>
          2. 회사는 운영상, 기술상, 정책상 필요에 따라 서비스의 전부 또는 일부를
          변경할 수 있습니다.
        </p>
        <p>
          3. 회사는 시스템 점검, 장애 대응, 운영정책 변경, 법령 준수 등의
          사유가 있는 경우 서비스 제공을 일시 제한할 수 있습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제6조 회원 콘텐츠 및 프로필 정보">
        <p>
          1. 회원이 등록한 프로필, 사진, 자기소개, 차밍카드 질문 및 답변,
          기타 게시물의 내용과 책임은 해당 회원에게 있습니다.
        </p>
        <p>
          2. 회사는 서비스 운영, 노출 최적화, 신고 처리, 법령 준수, 화면 구성
          개선을 위하여 회원 콘텐츠의 배열, 노출범위, 미리보기 형식을 조정할 수
          있습니다.
        </p>
        <p>
          3. 회사는 다음 각 호의 게시물을 사전 통지 없이 제한, 비공개 또는
          삭제할 수 있습니다.
        </p>
        <div className="space-y-2 pt-1">
          {[
            "허위사실, 사칭, 신원 도용, 타인 사생활 침해",
            "음란, 혐오, 차별, 폭력, 협박, 불법 행위 유도",
            "광고, 영업, 다단계, 투자권유, 외부 홍보 목적 게시물",
            "연락처, 계좌번호 등 과도한 개인정보를 무단 공개하는 행위",
            "관계 법령 또는 본 약관에 위반되는 내용",
          ].map((item) => (
            <div
              key={item}
              className="flex items-start gap-2 rounded-md bg-slate-50 px-3 py-3"
            >
              <PiCheckCircleFill className="mt-0.5 shrink-0 text-[15px] text-violet-600" />
              <div className="text-[13px] leading-5 text-slate-700">{item}</div>
            </div>
          ))}
        </div>
      </LegalSectionCard>

      <LegalSectionCard title="제7조 차밍스푼의 이용">
        <p>
          1. 차밍스푼은 서비스 내 특정 기능을 이용하기 위한 포인트형 재화입니다.
        </p>
        <p>
          2. 차밍스푼의 사용 단위, 차감 시점, 복구 여부 및 무상 지급 여부는
          서비스 화면 또는 별도 정책 페이지에 표시된 기준을 따릅니다.
        </p>
        <p>
          3. 무상으로 지급된 스푼은 환급 대상이 아니며, 유효기간이 별도로
          표시된 경우 해당 기간이 경과하면 소멸될 수 있습니다.
        </p>
        <p>
          4. 회사는 부정 이용, 결제 취소 남용, 비정상적 거래가 확인된 경우
          관련 스푼을 회수하거나 사용을 제한할 수 있습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제8조 결제, 청약철회 및 환급">
        <p>
          1. 회원은 서비스에서 제공하는 결제수단을 이용하여 차밍스푼 또는 기타
          유료 서비스를 구매할 수 있습니다.
        </p>
        <p>
          2. 유료로 구매한 차밍스푼이 전혀 사용되지 않은 경우, 회원은 결제일
          또는 충전일로부터 7일 이내에 청약철회를 요청할 수 있습니다.
        </p>
        <p>
          3. 차밍스푼의 전부 또는 일부가 사용된 경우에는 사용된 부분에
          해당하는 금액을 제외하고 환급이 이루어질 수 있습니다.
        </p>
        <p>
          4. 회원이 관련 법령 및 서비스 화면에 고지된 내용에 따라 사용 즉시
          효력이 발생하는 디지털 재화를 구매하고 그 사용이 개시된 경우,
          청약철회가 제한될 수 있습니다.
        </p>
        <p>
          5. 환급은 관계 법령 및 결제수단 운영정책에 따라 동일 결제수단 취소를
          원칙으로 하며, 동일 방식 취소가 불가능한 경우 회사가 정한 절차에 따라
          진행됩니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제9조 투윅스 서비스의 성격">
        <p>
          1. 투윅스는 결혼 상대방의 알선 또는 성혼을 목적으로 하는
          결혼중개서비스가 아니라, 성인 회원 간 소개팅 및 교제 기회를 제공하는
          매칭 서비스입니다.
        </p>
        <p>
          2. 회사는 혼인 상대방 선정을 위한 전문 상담, 성혼을 목적으로 한 알선,
          성혼 보장 또는 성혼을 조건으로 한 수수료의 수취를 제공하지 않습니다.
          회원이 입력한 결혼 의향·가치관 정보는 만남의 호환성을 검토하기 위한
          참고정보일 뿐, 회사가 결혼 성사를 약속하거나 보증한다는 의미가
          아닙니다.
        </p>
        <p>
          3. 상대방과의 교제 또는 혼인 여부는 회원이 자율적으로 결정하며,
          회사는 만남의 결과나 교제·혼인의 성립을 보장하지 않습니다.
        </p>
        <p>
          4. 서비스의 명칭이나 본 조의 표현과 관계없이 실제 제공행위가 관계
          법령상 신고·등록 또는 별도 의무의 대상이 되는 경우, 회사는 해당
          법령에 따른 절차와 의무를 준수합니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제10조 투윅스 만남 보증금의 관리·반환·차감">
        <p>
          1. 만남 보증금은 원활한 만남 진행과 노쇼 방지를 위한 반환 전제 보증 성격의 금액이며,
          회사는 회원별 입금·차감·반환 내역을 서비스 이용대금과 구분하여
          관리합니다. 만남 보증금에는 별도의 이자가 발생하지 않습니다.
        </p>
        <p>
          만남 이용료는 보증금과 구분되는 별도 금액입니다. 이용료 적용 여부와 금액은
          해당 만남의 결제 안내에 따르며, 사용되지 않은 이용료의 이월·환불은
          결제·이용 내역과 관계 법령에 따라 별도 처리합니다.
        </p>
        <p>
          2. 정상적으로 만남을 완료하거나 반환 요건을 충족한 경우 만남 보증금은
          회원 요청에 따라 반환되거나 다음 회차 참여를 위하여 유지될 수
          있습니다.
        </p>
        <p>
          3. 양측 수락 이후 확정 약속 취소, 당일 취소 또는 노쇼 등으로 인해
          상대방의 시간 손실과 일정·장소 재조율 등 운영 손실이 발생한 경우,
          회사는 아래와 같이 사전에 고지한 차감 기준에 따라 만남 보증금의
          일부 또는 전부를 차감할 수 있습니다.
        </p>
        <p>
          회원별 적용 보증금은 가입 시점, 해당 만남의 고지·확정된 요금 기준 및
          승인된 면제 혜택에 따라 달라질 수 있습니다. 보증금이 면제된 만남에는
          금전 차감을 적용하지 않으며, 필요한 경우 별도의 운영상 제재를 검토합니다.
          새로운 요금정책은 별도로 고지된 시행일 이후 적용 대상에게만 적용됩니다.
        </p>

        <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
          <table className="min-w-[780px] w-full border-collapse text-left text-[12px] leading-5 text-slate-700">
            <thead className="bg-slate-50 text-slate-900">
              <tr>
                <th className="border-b border-slate-200 px-3 py-3 font-bold">시점·사유</th>
                <th className="border-b border-slate-200 px-3 py-3 font-bold">차감 기준</th>
                <th className="border-b border-slate-200 px-3 py-3 font-bold">반환·처리</th>
                <th className="border-b border-slate-200 px-3 py-3 font-bold">산정 취지</th>
              </tr>
            </thead>
            <tbody>
              {TWOWEEKS_DEPOSIT_POLICY_ROWS.map((row) => (
                <tr key={row.stage} className="align-top last:[&>td]:border-b-0">
                  <td className="border-b border-slate-100 px-3 py-3 font-semibold text-slate-900">{row.stage}</td>
                  <td className="border-b border-slate-100 px-3 py-3 font-bold text-violet-700">{row.deduction}</td>
                  <td className="border-b border-slate-100 px-3 py-3">{row.handling}</td>
                  <td className="border-b border-slate-100 px-3 py-3">{row.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p>
          4. 24시간 기준은 실제 약속 시작 시각에서 취소 요청 시각을 뺀 시간으로
          계산합니다. 정확히 24시간 전은 차감 대상이 아니며, 24시간 미만의
          일방 귀책 취소에 해당하는 경우에만 해당 기준을 적용합니다. 실제 차감액은
          적용된 회원별 정책과 보증금 잔액을 초과하지 않습니다.
        </p>
        <p>
          5. 회사 또는 상대방의 귀책, 천재지변, 응급질환, 안전 우려 등 회원에게
          책임을 묻기 어려운 사유가 객관적으로 확인되는 경우에는 차감하지
          않습니다. 회사는 개별 사정, 실제 손해 및 관계 법령을 고려하여 차감액을
          감액하거나 면제할 수 있습니다.
        </p>
        <p>
          6. 차감이 발생하는 경우 회사는 적용 단계, 차감액 및 잔여 만남 보증금을
          회원에게 안내합니다. 회원은 고객센터를 통해 소명자료를 제출하거나
          재검토를 요청할 수 있습니다.
        </p>
        <p>
          7. 반환 요청이 접수된 만남 보증금은 회사 확인 후 영업일 기준 3일 이내
          처리를 원칙으로 하며, 금융기관 사정에 따라 실제 입금 시점은 달라질 수
          있습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제11조 이용제한 및 서비스 종료">
        <p>
          1. 회사는 회원이 본 약관, 운영정책 또는 관계 법령을 위반하는 경우
          사안의 경중에 따라 경고, 콘텐츠 제한, 일부 기능 제한, 계정 정지,
          회원자격 박탈 등의 조치를 할 수 있습니다.
        </p>
        <p>
          2. 회사는 장기간 미이용 계정, 안전사고 우려 계정, 부정 이용이 의심되는
          계정에 대하여 본인 확인 또는 이용 제한 조치를 요청할 수 있습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제12조 회사의 권리와 의무">
        <p>
          1. 회사는 관계 법령과 본 약관이 금지하는 행위를 하지 않으며, 안정적인
          서비스 제공을 위하여 지속적으로 노력합니다.
        </p>
        <p>
          2. 회사는 회원의 개인정보를 개인정보처리방침에 따라 처리합니다.
        </p>
        <p>
          3. 회사는 서비스의 공정성과 안전성을 해치는 행위에 대하여 필요한
          조치를 취할 수 있습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제13조 회원의 의무">
        <p>
          1. 회원은 자신의 계정을 직접 관리하여야 하며, 계정을 타인에게
          대여·양도·공유하여서는 안 됩니다.
        </p>
        <p>
          2. 회원은 서비스를 이용하면서 타인의 권리를 침해하거나 범죄 또는
          불법행위에 해당하는 행위를 하여서는 안 됩니다.
        </p>
        <p>
          3. 회원은 회사의 사전 동의 없이 서비스를 영업, 광고, 홍보, 스팸 발송
          또는 외부 유입 수단으로 이용하여서는 안 됩니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제14조 지식재산권">
        <p>
          1. 서비스에 관한 저작권, 상표권, 디자인, 데이터베이스, 화면 구성,
          문구, 로고 등 일체의 권리는 회사 또는 정당한 권리자에게 귀속됩니다.
        </p>
        <p>
          2. 회원은 회사의 사전 승인 없이 서비스를 복제, 배포, 전송, 전시,
          수정, 2차적 저작물 작성 등의 방법으로 이용할 수 없습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제15조 면책">
        <p>
          1. 회사는 천재지변, 불가항력, 통신장애, 제3자 서비스 장애, 회원의
          귀책사유로 인한 손해에 대하여 책임을 지지 않습니다.
        </p>
        <p>
          2. 회사는 회원 간 또는 회원과 제3자 간에 서비스를 매개로 발생한
          분쟁, 거래, 약속 불이행 등에 개입하지 않으며, 특별한 사정이 없는 한
          이에 대한 책임을 지지 않습니다.
        </p>
        <p>
          3. 회사는 회원이 등록한 정보의 진실성, 정확성, 적법성을 보증하지
          않습니다.
        </p>
      </LegalSectionCard>

      <LegalSectionCard title="제16조 분쟁 해결 및 관할">
        <p>
          1. 회사와 회원 간 분쟁이 발생한 경우 당사자는 신의성실의 원칙에 따라
          협의하여 해결하도록 노력합니다.
        </p>
        <p>
          2. 본 약관과 관련한 분쟁에는 대한민국 법령을 적용합니다.
        </p>
        <p>
          3. 회사와 회원 간 소송이 제기되는 경우 민사소송법상 관할법원을
          전속적 합의관할로 합니다.
        </p>
      </LegalSectionCard>
    </AboutFrame>
  );
}
