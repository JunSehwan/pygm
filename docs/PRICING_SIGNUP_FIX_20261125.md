# 투윅스 가격·후기·가입 재진입 수정 — 2026-11-25

원본은 이번에 첨부된 `아카이브(20261124-154703).zip`만 사용했다. 과거 소스와 혼합하지 않았다. 배포 및 운영 DB 쓰기는 수행하지 않았다.

## 가격 확인 결과와 수정

| 항목 | 일반 회원 기준 | 첫 입금 시 구성 |
|---|---:|---|
| 남성 | 매칭비 5,000원 + 보증금 20,000원 | 잔액·혜택이 없으면 25,000원 |
| 여성 | 매칭비 5,000원 + 보증금 10,000원 | 잔액·혜택이 없으면 15,000원 |
| 운영자가 결제 확인·승인한 프립 첫 만남 | 외부 플랫폼 선결제 5,000원 | 추가 이용료와 첫 만남 보증금 면제 |

매칭비와 만남 이용료는 이 코드에서 같은 5,000원 항목을 지칭하며 두 번 청구하는 구조가 아니다. 보증금과 이용료 원장은 독립적으로 관리한다. 보증금은 사용 가능한 잔액의 부족분만 요청한다. 이월 이용료, 관리자가 승인한 무료권과 보증금 면제, 외부 결제 승인 조건은 유지한다.

발견한 원인:

- 가격 상수 `PRICES`와 `constants/pricing.js`에는 5,000 / 20,000 / 10,000원이 이미 있었다.
- 실제 계산에는 `twoweeksSettings/billingPolicy`의 enabled·버전·효력 시점에 따라 fee 0 / 여성 보증금 면제로 돌아가는 과거 정책 분기가 있었다.
- 공개 가격 API가 가상의 신규 회원을 그 분기에 통과시켜 랜딩에 0원을 반환했다.
- 가입 초기 보증금 생성에도 모든 여성의 보증금을 자동 면제하는 코드가 남아 있었다.

반영한 방식:

- 공개 가격 API는 합의된 일반 가격만 반환한다. 랜딩 초기 HTML부터 해당 가격을 표시하고, 구버전 API의 0원 응답으로 덮어쓰지 않는다.
- 서버가 신규 가입 시 `billingEnrollment.version`을 기록한다. 회원 브라우저에서는 이 값을 수정할 수 없다.
- 새 매칭 생성 시 서버가 `billingPolicyVersion`을 기록한다. 회원 가입 시기와 무관하게 이 버전의 새 매칭은 상호 수락 시 5,000 / 20,000 / 10,000원 기준으로 청구한다. 원격 활성화 설정을 새로 입력하지 않아도 된다.
- 매칭 버전과 청구 스냅샷은 관리자 클라이언트에서도 임의 변경할 수 없게 했다.
- 기존 매칭 문서, 이미 발행된 청구, 입금·환불·보증금 원장은 수정하지 않는다. 패치 전에 생성되어 새 가격 버전이 없는 매칭은 기존 정책 경계를 유지한다. 과거 무료 약정의 기존 제안을 자동으로 유료 전환하지 않는다.
- 신규 여성 가입 데이터에는 보증금 10,000원과 24시간 미만 일방 귀책 취소 기준 5,000원, 노쇼 기준 10,000원을 기록한다. 실제 차감은 기존 관리자 검토 절차를 유지한다.
- 관리자 금액 조회는 현재 매칭이 있으면 해당 기준, 새 매칭 예상이면 현재 일반 기준을 사용한다.

기존 회원에게 다음 매칭부터 적용할 금액과 혜택은 제안 전에 안내해야 한다. 과거의 청구를 소급 수정하지 않는다.

## 랜딩

- 사용자가 다시 게시를 요청한 김○○ 34세 / 박○○ 37세 / 최○○ 31세 / 정○○ 29세 후기 4개를 원문 그대로 복원했다.
- 운영자가 검토·공개한 추가 후기 피드는 유지하고 중복 본문은 제외한다.
- 결정사 시작 비용은 사용자 제공 근거에 따른 `200만~500만원`으로 표시한다. 이 작업에서 외부 근거를 독립 검증한 것은 아니다. 업체·프로그램별 차이 안내는 유지한다.
- 기존 섹션과 스크롤 애니메이션을 삭제하지 않았다. 출력된 랜딩의 why / how / profile-info / offline / reviews / cost / faq / manager / tw-final-apply / region 영역이 유지되는 것을 확인했다.

## 기존 가입자의 본인인증 처리

- 인증 결과를 프로필 입력 가능 상태로 반영하기 전에 서버에서 기존 가입 여부를 확인한다. 확인 실패 시 인증 완료 상태를 먼저 부여하지 않는다.
- PC 인증창, 모바일 인증 후 복귀, 인증된 임시작성본 복원, 인증 단계에서 다음으로 이동할 때 중복을 확인한다.
- 기존 번호로 확인되면 프로필·사진을 다시 작성하기 전에 기존 신청현황 조회 화면으로 이동한다. 해당 화면의 휴대폰 OTP 및 기존 세션 검증은 그대로 유지한다. 번호를 아는 것만으로 기존 신청서를 열 수 없다.
- 번호 변경 후 CI만 같은 경우는 다른 번호의 신청서에 자동 접근시키지 않고 기존 안내에서 운영자 계정 복구 문의로 연결한다.
- 최종 제출 중 다른 탭에서 가입이 완료된 경우에도 중복은 정상적인 안내·이동 분기로 처리한다. 예상 가능한 중복 오류를 console.error로 출력해서 Next.js 오류 화면을 띄우는 흐름을 제거했다.
- UI에서 중복 검사를 통과하더라도 서버 최종 저장의 중복 방지는 유지한다. 최초 유입경로·캠페인 정보 저장 흐름은 변경하지 않았다.

## 종교 동의 검토

종교 답변은 사상·신념을 드러낼 수 있어 별도의 민감정보 동의를 유지했다. 단순히 종교를 선택하는 동작을 일반 이용약관과 구분된 동의로 자동 간주하지 않는다. 종교 선택은 가입 필수가 아니다.

사용 부담을 줄이기 위해 선택 페이지의 `종교·종교 선호 입력` 영역 안에 동의와 입력란을 모았다. 체크박스는 기본 미동의이며, 동의하지 않거나 철회한 종교 답변을 서버·임시작성본에 저장하지 않는 기존 보호를 유지했다.

확인 근거:

- 개인정보 보호법 제23조: https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029335227
- 개인정보보호위원회 민감정보 동의 안내: https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000&nttId=10566
- 개인정보 포털 개인정보의 종류: https://m.privacy.go.kr/front/contents/cntntsView.do?contsNo=35

개별 서비스에 대한 법률 자문이 완료되었다는 의미는 아니다. 이번 패치에서 종교의 수집·이용 범위를 확대하지 않았다.

## 같은 회사와 전화번호 제외

같은 회사 제외는 기존에 구현되어 있다. `createTwoWeeksSafeMatch` 서버 트랜잭션에서 회원의 회사 정보와 별칭을 다시 읽고 동일 회사면 생성 자체를 차단한다. 관리자 수동·일괄 매칭은 이 함수를 사용하며 Firestore 클라이언트 직접 생성은 거부된다. 확인되지 않은 회사는 임의로 다른 회사로 처리하지 않고 관리자 확인을 요구한다. 다른 계열사·법인은 자동 병합하지 않는다.

전화번호 등록을 통한 사전 제외 기능은 투윅스 매칭에 구현·연결되어 있지 않다. 화면만 감춘 활성 기능이 아니다. 앞서 요청한 "제3자 개인정보 처리의 적법한 근거를 확인하기 전에는 실사용을 허용하지 않음" 조건에 따라 번호를 수집하지 않는 상태를 유지했다. 과거 서비스의 지인 차단 화면을 투윅스에 임의 연결하지 않았다. 이용자가 동의하는 것만으로 타인의 번호 수집이 적법하다고 간주하지 않았다.

## 실제 검증 결과

| 검증 | 결과 |
|---|---|
| Functions 문법 검사 | 138개 JS/CJS/MJS 통과 |
| 프런트 ESLint | 오류 0, 기존 경고 있음 |
| Functions ESLint | 오류 0, 경고 있음 |
| 프로덕션 빌드·정적 출력 | 통과, 데모 Firebase 환경 사용 |
| Functions 로딩 | 113개 export 로딩 성공 |
| Functions 자동 테스트 | 296/296 통과 |
| 변경 관련 프런트·개인정보 테스트 | 11/11 통과 |
| Firebase Auth·Firestore·Storage 에뮬레이터 | 15/15 통과 |
| 출력된 랜딩 HTML | 후기 4개, 매칭비·남녀 보증금·결정사 비교 금액 확인 |
| 프런트 전체 테스트 | 119개 중 111 통과, 8 실패 |
| 동일 최신 원본의 프런트 전체 테스트 | 116개 중 108 통과, 동일한 8 실패 |

에뮬레이터에는 실제 서버의 같은 회사·미확인 회사 생성 차단, 별칭 관리자 확인, 신고·보류·권한·임시저장 회귀 검증이 포함된다. 이번에는 실제 상호 수락 트랜잭션에서 원격 활성화 설정 없이 남성 25,000원·여성 15,000원 청구 생성, 재응답 시 청구 보존, 신규 여성 보증금 10,000원, 가입 중복 사전검사, 가격 버전 조작 거부도 확인했다. 외부 결제·SMS 호출은 하지 않았다.

프런트 전체 테스트의 기존 실패 8개:

1. landing uses verified dashboard session as a navigation hint, not account authorization
2. twCancellationCafeIntegrity.test.cjs: JSX를 VM으로 직접 실행하는 기존 테스트 오류
3. introduced-person wording and primary action are clear
4. irreversible attendance, alerts, cancellation, arrival photo, refund require review
5. ready member can pause
6. completed previous meeting, next round ready shows enabled
7. stale current proposal blocks UI consistent with server
8. real browser: oversized PNG/JPEG, document, fallback, unreadable image — Chromium 실행 환경의 소켓 권한 제한

이번 변경으로 새로 발생한 프런트 실패는 없었다. 기존 실패를 모두 해결했다는 의미는 아니다.

미검증: 운영 PortOne/KG 본인인증, 실제 휴대폰 인증문자·입금·프립 주문, 운영 DB·IAM, 실제 모바일/데스크톱 브라우저 조작 및 파일 디코딩. 클라우드 브라우저도 localhost 연결 거부·접근 정책 제한으로 확인을 진행하지 못했다. 실제 브라우저의 조기 이동과 종교 영역 펼침 동작은 배포 전후 운영 계정으로 확인해야 한다. 검증 런타임은 Node 24.22.3이며 Functions 배포 엔진 Node 22는 유지했다.

## 적용·배포

수정 ZIP을 기존 프로젝트에 덮어쓴다. 기존 Firebase 로그인, 연결 프로젝트, 환경설정 파일을 그대로 사용한다. 패키지 의존성 변경은 없다.

이 패치의 가격·후기·가입 수정에는 운영 데이터 마이그레이션이나 별도 과금 활성화 설정이 필요하지 않다. 과거 안전 기능 릴리스의 회사·학교명 스냅샷 정리 마이그레이션이 미완료라면 그것은 기존 안내에 따라 별도로 처리해야 한다.

검증 명령:

```bash
npm run lint
npm --prefix functions run lint
npm --prefix functions test
node --test tests/twoWeeksRegistrationIdentityPolicy.test.mjs tests/twoWeeksSafetyDraft.test.mjs tests/twoweeksBillingPublicParity.test.cjs
npm run build
```

기존 프로젝트 폴더에서 배포:

```bash
firebase deploy --only functions
firebase deploy --only firestore:rules
firebase deploy --only hosting
```

Hosting 배포 시 빌드는 predeploy에서 자동 실행한다. 이번 패치에는 Storage 규칙·인덱스 변경이 없다. 기존 인덱스 삭제 질문에는 `n`을 선택한다. 배포 도중 함수 삭제를 제안하면 확인 없이 삭제하지 않는다.

배포 후 확인:

1. 랜딩 새로고침: 후기 4개 / 매칭비 5,000원 / 보증금 남성 20,000원·여성 10,000원 / 결정사 200만~500만원.
2. 신규 일반 회원: 가입 시 입금 요구 없이 프로필 승인·제안 후 양측 수락 시 잔액·혜택이 없으면 남성 25,000원, 여성 15,000원. 관리자 입금 승인 전 일정 잠금 유지.
3. 프립 승인 회원·보증금 잔액·이월 이용료·무료권 회원: 각 혜택과 부족분 계산 확인. 과거 진행 중 청구 금액 유지 확인.
4. 기존 번호로 본인인증: 프로필·사진 작성 전에 신청현황 조회 화면 이동. 번호 변경 CI 중복은 운영자 복구 문의. 본인인증 실패/통신 오류에서는 프로필 다음 단계 진입 차단.
5. 선택 페이지: 종교 영역에서만 선택 동의와 입력 표시. 미동의·건너뛰기로 가입 가능.
6. 관리자: 같은 회사 선택 시 매칭 생성 거부, 회사 미확인 시 확인 요구, 다른 법인 확정 후 허용. 신고 보류 회원도 제외 유지.


## 변경 파일

- `.eslintrc.json`
- `components/TwoWeeksLanding/ConversionLanding.js`
- `components/TwoWeeksLanding/MarketingStoriesSection.js`
- `components/TwoWeeksLanding/useLandingReviews.js`
- `components/TwoWeeksLanding/useTwoWeeksPublicPricing.js`
- `components/TwoWeeksRegister/ConversationalRegisterFlow.js`
- `components/TwoWeeksRegister/index.js`
- `components/TwoWeeksRegister/registrationIdentityPolicy.mjs`
- `components/TwoWeeksRegister/twoweeksApplicationService.js`
- `components/TwoWeeksShared/depositPolicy.js`
- `firestore.rules`
- `functions/index.js`
- `functions/integration/safety.emulator.cjs`
- `functions/tests/twoWeeksBillingPreview.test.js`
- `functions/tests/twoWeeksInitialDepositPolicy.test.js`
- `functions/tests/twoWeeksMeetingGatePolicy.test.js`
- `functions/tests/twoWeeksPricingSignupFix.test.js`
- `functions/tests/twoWeeksProposalResponseIsolation.test.js`
- `functions/tests/twoWeeksSafetyPolicy.test.js`
- `functions/twoWeeksApplicationSubmission.js`
- `functions/twoWeeksBillingPolicy.js`
- `functions/twoWeeksBillingPreview.js`
- `functions/twoWeeksInitialDepositPolicy.js`
- `functions/twoWeeksProposalRespond.js`
- `functions/twoWeeksPublicPricing.js`
- `functions/twoWeeksSafeMatch.js`
- `lib/identityVerificationClient.js`
- `tests/twoWeeksRegistrationIdentityPolicy.test.mjs`
- `docs/PRICING_SIGNUP_FIX_20261125.md`
