# 투윅스 관리자 매칭과 회원 소개 화면 재점검

2026년 11월 25일. 마지막으로 첨부한 전체 소스 아카이브(20261125-093216).zip을 기준으로 수정하고 로컬에서 검증했다.

## 관리자 화면

기존 수정은 같은 회사와 회사 확인 대상을 관리자 수동 후보 목록에 표시하고, 실제 제안 단계에서 제한하고 있었다. 최초 캡처의 숫자는 같은 회차 여성 7명, 참여 상태 제외 2명, 기존 이력 0명, 동일 회사 또는 회사 확인 필요 5명이었다. 운영 데이터에서 5명 각각의 현재 상태까지 확인한 것은 아니다.

- 같은 회차의 승인·참여 가능 회원은 어느 성별을 먼저 선택해도 검토할 수 있다. 참여 보류, 휴식, 과거 소개 등으로 목록에서 빠진 회원은 각 성별 아래 ‘제안 제외 회원’에서 이름과 사유를 볼 수 있다. 회차 선택은 계속 적용된다.
- ‘회사원’, ‘프리랜서’, ‘해당 없음’처럼 실제 법인명이 아닌 입력이 서로 같으면 회사 확인 대상으로 표시한다. 같은 문구나 기존의 포괄적인 별칭만으로 같은 고용주라고 판단하지 않는다. 확인된 개별 법인, 다른 회사로 구분, 근거를 기록한 해당 없음 처리는 반영한다.
- 같은 회사, 회사 미확인, 운영 보류, 진행 중인 소개는 신규 제안 전에 검사한다. 구형 신청서에 현재 매칭 ID 또는 구형 상대 ID만 있어도 신규 제안으로 덮어쓰지 않게 했다. 회사 검토 중 다른 회원으로 이동해도 이전 회원의 비동기 조회·저장 결과가 새 입력창에 반영되지 않는다.
- 관리자 목록과 회원 조회는 문서 안의 과거 id 값보다 실제 Firestore 문서 ID를 사용한다.

## 회원 소개 화면

회사명 검증은 신규 제안을 만들 때 적용된다. 이미 받은 문자 링크에서 사진과 나이가 함께 비는 현상은 상대 프로필 조회와 이미지 표시 경로를 따로 확인해야 한다.

- 이전 버전에서 상대 ID가 비었거나 candidateId 필드에만 남은 제안은 현재 매칭 ID와 실제 양쪽 참여자로 상대를 확인한다. 응답 저장 시에는 두 사람의 현재 매칭 ID, 입력되어 있는 상대 ID, 승인·회차·기한을 다시 검사한다. 상대가 다른 소개로 이동했거나 ID가 서로 모순되면 요청을 차단한다.
- 기존 제안의 비공개 문서를 일반 회원에게 직접 열어 주지 않는다. 권한 있는 서버 함수가 닉네임·사진·직업군·학력 수준 등 공개용 프로필을 다시 구성한다. 회사·학교명, 인증자료는 고객 화면에 보내지 않는다.
- 오래된 사진 주소가 실패하면 회원의 ‘다시 불러오기’에서 서버의 현재 공개용 프로필을 다시 조회한다. 실제 프로필 사진이 한 장이라도 표시된 뒤 수락할 수 있다. 상세 정보가 유효한 소개의 패스 선택은 유지한다. 프로필을 확인할 수 없는 상태와 실제 미입력을 구분해 안내한다.
- 레거시 승인 회원 중 매칭 참여 필드만 비어 있는 대기 회원의 MY 일시정지 표시도 보정했다. 완료된 소개를 재개할 때 기존 서버 검사를 거친다.

## 검증 결과

| 검사 | 결과 |
|---|---|
| 프런트 단위·회귀·이미지 브라우저 테스트 | 131/131 통과 |
| Functions 단위·회귀 | 302/302 통과 |
| Auth·Firestore·Storage 에뮬레이터 통합 | 17/17 통과 |
| JS 문법·Functions 모듈 로딩 | Functions 영역 138개 파일 문법 검사 성공, 엔트리포인트 113개 export 로딩 |
| Next 및 Functions ESLint | 오류 0개. Next 경고 106개, Functions 경고 13개. 이미지 태그, Hook 의존성, 미사용 변수 등이 포함됨 |
| Next 프로덕션 빌드 | 테스트 Firebase 설정으로 정적 페이지 72/72 생성 |
| Chromium 390px·1440px | 가상 관리자 목록에서 같은 회차 여성 7명 중 5명 표시와 2명의 사유 확인, 양방향 선택, 동일·미확인 회사 제안 차단, 다른 회사 제안 버튼 활성 확인 |
| Chromium 회원 소개 | 빈 프로필, 사진 404, 재조회, 실제 이미지 디코딩, 수락 버튼 활성 순서 확인 |
| 빌드 결과 직접 접속 | 두 화면 폭에서 관리자 로그인, 회원 신청현황 인증 진입, 회원가입 첫 화면, 랜딩 총 8회 진입과 렌더링 확인 |

회원 화면의 상호작용 검사는 실제 컴포넌트에 가상 회원·서버 응답을 연결해 수행했다. 에뮬레이터에서는 최신 Functions 핸들러를 직접 실행했다. 가상 문자 링크의 유효·무효 토큰, 비소유자 세션에서 승인된 본인 신청서로의 접근, 타인 신청서 접근 차단, 구형 매칭 문서 직접 읽기 차단, 양방향 프로필 복구를 확인했다. 실제 SMS를 보내거나 운영 URL의 권한을 사용하지 않았다.

기존 테스트 중 취소 화면 테스트가 새 JSX까지 읽어 실행이 중단되는 문제를 고쳐 여성 1만원·남성 2만원 기준의 취소 금액, 프립 예외, 정확히 24시간 전, 중단 카페 제외를 다시 실행했다. 삭제된 참석 버튼, 이동된 랜딩 CTA, CSS 여백에 의존하던 검사도 실제 화면 동작에 맞췄다. 결제 관련 구현은 이번 변경에 포함되지 않았다. 에뮬레이터에서 상호 수락 시 매칭비 5,000원과 성별 보증금, 프립 혜택 회수·기존 정산 유지도 확인했다.

## 배포와 운영 확인

현재 로그인 및 프로젝트 선택이 되어 있는 기존 프로젝트 폴더에서 변경 파일 ZIP을 같은 경로에 덮어쓴다. 이번 차이분에 해당하는 서버 함수를 먼저 배포한다. CLI에서 Hosting을 배포하면 firebase.json의 predeploy가 프로젝트의 실제 환경 설정으로 빌드한다.

```bash
firebase deploy --only functions:getTwoWeeksMatchedCandidateProfile,functions:respondTwoWeeksProposal,functions:createTwoWeeksSafeMatch,functions:getTwoWeeksCompanyReview,functions:reviewTwoWeeksCompany
firebase deploy --only hosting
```

이번 차이분은 Firestore·Storage 규칙이나 인덱스, 약관, 가격을 수정하지 않았다. 신규 컬렉션이나 운영 일괄 마이그레이션이 필요하지 않다. 배포 명령은 093216 기준 소스의 앞선 기능이 운영에 반영돼 있다는 전제다. 사용자가 앞선 매칭 프로필 수정도 아직 배포하지 않았다면, 앞선 변경에 포함된 프로필 동기화 함수도 함께 배포한다.

```bash
firebase deploy --only functions:syncTwoWeeksPrivateProfilePreviews
```

1. 운영자는 매칭관리에서 해당 회차와 회원을 선택한 뒤 표시 수와 제외 사유를 확인한다. 보류자의 상태를 일괄 해제하지 않는다. 회사명이 확인되지 않은 회원은 회원별 근거와 함께 법인을 확인한다.
2. 문의한 기존 매칭에서 두 신청서의 현재 소개, 응답 상태와 기한, 상대 회원의 대표·추가사진 원본을 확인한다. 사진 원본이 삭제됐거나 서버가 읽을 수 없으면 원본 복구 또는 해당 프로필 사진 교체가 먼저다. 기한이 지난 건은 운영자가 상태를 확인한 뒤 가능한 다음 절차를 개별 안내한다.
3. 별도 테스트 계정의 정상 제안에서 문자 링크로 진입하고 회원용 프로필·이미지를 확인한다. 실제 회원 대신 수락이나 패스를 누르지 않는다. 실제 회원의 계정·휴대폰·사진 파일·제안 마감·운영 배포 버전은 이번 로컬 검증 범위 밖이다.
4. 문의한 건의 제안이 유효하고 확인을 마친 뒤 기존 소개 문자를 다시 열어 달라고 안내한다. 인증이 만료됐으면 화면의 휴대폰 인증을 이용한다.

### 고객 문자

점검 중 — 안녕하세요, 투윅스입니다. 화면 보내주셔서 감사합니다. 소개받으신 분의 사진과 정보가 보이지 않는 부분, 보내주신 화면을 기준으로 확인하고 있습니다. 지금은 다시 시도하실 필요 없어요. 응답 기한도 함께 확인해서 오늘 저녁에 이 문자로 안내드리겠습니다.

배포와 해당 건 확인 후 — 안녕하세요, 투윅스입니다. 기다려주셔서 감사합니다. 소개 화면을 점검했습니다. 전에 받으신 소개 문자 속 링크를 다시 열어 사진과 프로필이 보이는지 확인 부탁드립니다. 혹시 여전히 보이지 않으면 이 문자에 ‘아직 안 보여요’라고만 답해주세요. 이어서 확인하겠습니다.

## 파일 구성

전체 ZIP은 소스와 정적 자산, 의존성 잠금 파일을 포함한다. 설치된 node_modules, 생성된 빌드·로그, 운영 비밀키·환경 파일은 제외했다. 원본에 있던 서비스 계정 키 파일은 어느 납품물에도 넣지 않았다. 변경 파일 ZIP은 기존 프로젝트에 덮어쓸 경로를 유지한다.

### 변경 경로

- .eslintrc.json
- components/TwoWeeksAdmin/CompanyReviewPanel.js
- components/TwoWeeksAdmin/MatchingTab.js
- components/TwoWeeksAdmin/adminService.js
- components/TwoWeeksAdmin/useMatchingCompanyAliases.js
- components/TwoWeeksAdmin/utils.js
- components/TwoWeeksProposal/ProposalDashboard.js
- components/TwoWeeksProposal/currentProfileRecovery.mjs
- components/TwoWeeksProposal/index.js
- components/TwoWeeksProposal/myPageModel.mjs
- components/TwoWeeksProposal/proposalService.js
- firebaseConfig.js
- functions/integration/safety.emulator.cjs
- functions/tests/twoWeeksProposalResponseIsolation.test.js
- functions/tests/twoWeeksSafetyPolicy.test.js
- functions/twoWeeksCompanyAdmin.js
- functions/twoWeeksCompanyPolicy.js
- functions/twoWeeksFeedbackProfileAccess.js
- functions/twoWeeksMatchedCandidateProfile.js
- functions/twoWeeksProposalDecisionPolicy.js
- functions/twoWeeksProposalRespond.js
- functions/twoWeeksSafeMatch.js
- tests/tw20261111UxWiring.test.mjs
- tests/twCancellationCafeIntegrity.test.cjs
- tests/twCandidateIntroductionChanges.test.cjs
- tests/twImportantActionWiring.test.mjs
- tests/twMyPage.test.mjs
- tests/twoWeeksCurrentProfileRecovery.test.mjs
