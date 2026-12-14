# 투윅스 통합 개선 적용 안내

## 적용할 원본

2026년 12월 3일에 전달한 전체 소스 ZIP 중 파일명 끝이 `20261203-115910).zip`인 버전을 기준으로 작성했다. 첨부 요청서의 파일명 시각은 11시 58분 36초다. 이 패치의 원본 SHA-256은 5267d0dd26a342ed8c17897596f42ee7ace5ead4bcfa57ec0c17b155c2034a36이다. ZIP 안의 components, functions, firestore.rules, storage.rules를 firebase.json이 있는 기존 프로젝트 루트에 같은 경로로 덮어쓴다. 운영 배포와 운영 데이터 변경은 수행하지 않았다.

## 변경한 동작과 기존 문제

| 영역 | 기존 상태와 변경 결과 |
|---|---|
| 랜딩과 가입 | 방문자가 나가는 이유와 가입 작성 중 나가는 이유를 따로 받을 경로를 추가했다. 서비스 내 나가기에서 선택·건너뛰기를 지원한다. 응답은 즉시 저장하고 브라우저별로 30일에 최대 2회 노출한다. 모바일 상단의 내 신청현황을 표시하고 하단 신청 바와 본문 카운터가 같은 응답값을 사용한다. 기본 종료는 한국 시간 12월 20일 23시 59분이다. 만료 후에는 기간 한정 문구가 사라진다. |
| 관리자 분석 | 기타 → 가입 이탈 분석에서 기간·사유·입력 단계·기기·재응답·테스트와 의견을 확인한다. 수치는 설문 응답 건수다. 마감일도 이 화면에서 바꿀 수 있다. |
| 관리자 매칭 | 후보 상세·두 회원 비교·제안 대상 최종 확인을 연결했다. 자동 제안에서 테스트 계정을 후보 계산과 서버 생성 양쪽에서 제외한다. 정상 QA 수동 경로와 프립·회사 표시를 유지했다. 회원이 직접 지정한 필수 비흡연/연령 조건은 서버에서 양방향 확인한다. 일반 선호는 자동 탈락 사유로 추가하지 않았다. 기존 동일 회사·매칭 보류·중복·승인 조건도 적용한다. |
| 제안 회수 | 새 방식으로 저장한 제안은 발송 전 또는 양쪽 미발송이 확인되고 응답·일정·정산이 없는 경우에만 회수한다. 현재 제안 포인터를 확인하고 매칭풀 복귀와 감사 이력을 함께 저장한다. 회수한 문서는 보존한다. 이미 발송되었거나 확인이 어려운 기존 기록, 수락·일정·정산 진행 건은 별도 운영 검토로 안내한다. 회수 후 같은 상대에게 제안을 다시 생성할 때에는 새 매칭 기록을 쓴다. 실제 문자 발송 중 새 매칭으로 이동한 회원의 알림 상태를 이전 발송 결과가 덮어쓰지 않도록 했다. |
| 가입과 MY | 매력 유형·이상형 우선순위는 선택 사항이다. 매력별 이야기는 가입 후 MY에서 작성한다. 공개 전 운영자가 확인하며 수정한 서술은 재검토한다. 새 필드가 없는 회원도 원래 프로필로 이용한다. 필수조건 변화의 방향만 안내한다. MY 로그아웃 진행 표시, 계정별 프로필 업데이트 안내 및 닫기 상태를 연결했다. 기존 프로필 키는 basic.height에서 읽는다. |
| 인증 | 기본 배지는 실명·연락처 인증과 직업 서류 및 승인 상태를 확인한다. 추가 서류는 혼인 상태, 학력, 전문자격, 공개 계정 소유 확인을 지원한다. 본인 자료 제출·취소, 관리자 자료 열람·승인·보완·반려·철회, 감사 이력과 원본 정리를 연결했다. 상대에게는 승인된 표시와 혼인서류의 기준일만 전달한다. |
| 만남 피드백 | 매너 별점 1~5점과 불편 여부를 기존 호감 및 연락처 선택과 독립적으로 저장한다. 양쪽 모두 실제 만남을 표시하고 유효한 상대가 5명 이상, 평점이 4.5 이상일 때 배지를 부여한다. 같은 상대는 최근 유효 평가 1건으로 계산한다. 테스트·취소·노쇼를 제외하며 중대한 미종결 신고는 배지를 보류한다. 회원 제재는 별도 운영 절차다. 운영자는 정정·보류·해제와 이유를 기록한다. |
| 데이트코스 | 1인당 선택 코스 1개를 등록하고 운영자가 공개 장소·주소·비용·시간·예약 조건을 검토한다. 동의한 코스를 기존 카페 3곳에 최대 2개 추가한다. 두 사람이 해당 조건을 선택해야 확정되며 변경이나 승인 취소 시 카페를 선택할 수 있다. 확정 당시 조건은 별도로 저장한다. 운영자는 심사 및 제안·확정 이력을 확인할 수 있다. |

## 기존 데이터와 운영 기준

- 일괄 마이그레이션은 필요 없다. 기존 가입·제안 문서와 예전 피드백은 그대로 읽는다. 과거 호감도를 별점으로 변환하지 않는다. 기존 제안에 미발송 상태를 일괄 기입하지 않는다.
- 기존 회원 신청서에 선택적으로 communityProfile, storyReview, dateCourse, trustPass, experienceHint, mannerDecision을 추가한다. 코스와 제안 발송 상태는 해당 매칭에만 저장한다. 이용료와 보증금 계산 방식은 원본을 따른다.
- 서버 전용 컬렉션은 twoweeksTrustRequests, twoweeksEvidenceCleanup, twoweeksExperienceAudit, twoweeksMannerVotes, twoweeksExitResponses다. 공개 마감일은 twoweeksPublicConfig/recruitment에 둔다. 새 피드백은 기존 비공개 문서에 저장한다. 추가 복합 색인은 필요 없다.
- 선택 인증 원본은 4MB 이하의 PDF·JPEG·PNG·WEBP를 받는다. 운영자 열람은 서버에서 권한을 확인하고 기록한다. 심사가 종료되면 원본 삭제를 시도하고 실패 시 정리 대상에 남긴다. 대기 원본은 14일 시점부터 시간별 정리 대상이다. 이 14일은 신규 선택 인증의 운영 기본값이다. 기존 가입 임시저장 7일 및 종결 신고 90일과 구분한다.
- 공개 계정 인증은 본인 소유와 팔로워 5만 이상을 운영자가 직접 확인한다. 전문자격은 실제 면허·등록 확인이 필요하다. 명문대·대기업·사업가 등 대상 범위가 확정되지 않은 배지는 숨겼고 배지에 매칭 우선권을 부여하지 않았다. 신규 인증의 수집 목적, 원본 보관기준, 별도 동의 안내와 운영자 심사 기준은 실제 운영 내용에 맞춰 공개 전에 확정한다.
- 브라우저 탭 종료에는 설문을 띄우지 않는다. 페이지 종료 분석 이벤트는 전송 가능한 범위에서만 남는다. 브라우저 저장소를 지우거나 다른 기기를 쓰면 비회원 설문 노출 제한은 공유되지 않는다. 관리자 조회 기간은 최대 93일이며 자유 의견은 최근 100개까지 표시한다.
- 매칭비 5,000원, 보증금 남성 20,000원·여성 10,000원 및 프립 기존 혜택 등 실제 청구 정책은 기존의 가격·혜택 모듈에서 결정한다. 코스의 1인 예상 비용은 장소에 대한 안내 금액이다.

## 실제 검증

| 항목 | 결과 |
|---|---|
| 원본 기준선 | 웹 테스트 128개, Functions 테스트 311개 통과. 원본 회사·안심 관리 에뮬레이터 22개 통과 |
| 변경본 단위·회귀 | 웹 128개, Functions 316개 모두 통과. 이미지 업로드와 요금·보증금·프립 및 기존 매칭 상태 회귀 포함 |
| 에뮬레이터 | 인증·Firestore·Storage를 로컬 demo 프로젝트에서 실행. 인증된 HTTP 회사·경험 테스트 11개, 제안 집계 HTTP 3개, 권한·등록·신고·회귀 18개 모두 통과 |
| 새 실패 경로 | 승인 전 스토리, 오래된 수정본, 다른 회원의 증빙, 미열람 증빙 승인, 직접 배지 변경, 미인증 승인, 테스트 계정 자동 제안, 수동 필수조건 충돌, 발송 후 회수, 한쪽 코스 미동의·승인 철회 차단 확인 |
| 긍정 경로 | 회수 후 재제안·이력 보존, 5명 매너 배지 부여 후 신고 보류와 정정 재계산, 증빙 승인·삭제·철회, 양측 코스 동의 후 당시 비용 보존, 기존 카페 일정 확정 확인 |
| 로컬 브라우저 | Chromium 360·1440px에서 내 신청현황, 고정바 100건, 설문 응답·건너뛰기, 새로고침 후 2회 제한 확인. 관리자 390·1440px에서 로그인, QA·프립 회원 선택, 제안 최종 확인 및 실제 로컬 저장, 문자 건너뛰기, 상대 미리보기의 회사명 비공개 확인 |
| 빌드 결과 브라우저 | 390·1440px에서 80+20을 100까지 애니메이션으로 표시, 새 제안 반영 시 101, 조회 실패 시 마지막 값 유지, 모션 감소 설정과 약관·개인정보·환불 HTML 대표주소 확인 |
| 도구 검사 | ESLint 오류 0개. 웹 범위 이미지·Hook 등 경고 111개, Functions 경고 13개. 프로덕션 빌드 72페이지 성공. Functions 내보내기 122개 로딩. 실제 운영 환경과 분리된 설정에서 검증 |

운영 Firebase 계정·실제 회원 데이터, PortOne/KG 휴대폰 본인인증, 실문자 수신, 실제 결제·환급, Cloud Scheduler/Eventarc 운영 실행 및 재시도, iOS Safari·Android 실기기, 전체 가입→만남 전 과정을 한 기기에서 이어가는 검증은 수행하지 않았다. 새 매너 계산은 에뮬레이터에서 같은 서버 처리기를 반복 실행해 결과를 검증했다. 공개 서버의 실제 오류가 0건임을 의미하지 않는다.

## 적용과 검증 명령

기존 프로젝트의 firebase.json 위치에서 실행한다. 기존 Firebase 로그인과 선택된 프로젝트를 그대로 사용한다. 사용 중인 Node와 의존성은 프로젝트 기준을 따른다. Functions의 배포 런타임 지정은 Node 22다.

~~~bash
npm --prefix functions run lint
npm --prefix functions test
ESLINT_USE_FLAT_CONFIG=false ./node_modules/.bin/eslint --no-eslintrc -c node_modules/eslint-config-next/core-web-vitals.js --ext .js,.jsx components pages lib
node --test tests/*.{js,cjs,mjs}
node -e "console.log(Object.keys(require('./functions/index.js')).length)"
npm run build
~~~

에뮬레이터 테스트에 쓰는 demo-tw-safety는 로컬 전용 이름이다. 아래 명령은 운영 배포 프로젝트 선택을 변경하지 않는다. Java와 기존 Firebase CLI가 필요하다. 이미지 브라우저 테스트가 요청하는 브라우저 경로는 로컬 제공 환경에 맞춘다.

~~~bash
firebase emulators:exec --config firebase.safety-test.json --only auth,firestore,storage --project demo-tw-safety 'node --test functions/integration/companyReview.http.cjs && node --test functions/integration/publicMetrics.http.cjs && node --test functions/integration/safety.emulator.cjs'
~~~

## 배포 명령

규칙, 변경된 함수, Hosting 순서로 한 줄씩 실행한다. 각 명령이 성공한 다음 줄로 넘어간다. 최종 Hosting 명령의 기존 predeploy가 정책 설정을 확인하고 사이트 빌드를 실행한다. 기존 프로젝트 별칭을 쓰므로 프로젝트 ID 재입력이 필요 없다.

~~~bash
firebase deploy --only firestore:rules,storage
firebase deploy --only functions:manageTwoWeeksMemberExperience,functions:getTwoWeeksDateCourseOptions,functions:recordTwoWeeksExitSurvey,functions:manageTwoWeeksExitSurvey,functions:controlTwoWeeksProposalDispatch,functions:cleanupTwoWeeksTrustEvidence
firebase deploy --only functions:syncTwoWeeksMannerMatch,functions:syncTwoWeeksMannerFeedback,functions:syncTwoWeeksMannerReport,functions:submitTwoWeeksFeedback,functions:submitTwoWeeksSchedule,functions:createTwoWeeksSafeMatch
firebase deploy --only functions:manageTwoWeeksRegistrationDraft,functions:finalizeTwoWeeksApplicationSubmission,functions:getTwoWeeksMatchedCandidateProfile,functions:updateTwoWeeksProfile,functions:requestTwoWeeksWithdrawal,functions:finalizeScheduledTwoWeeksWithdrawal
firebase deploy --only hosting
~~~

## 배포 후 확인

1. 모바일 시크릿 창에서 랜딩을 열어 본문과 고정바의 총 제안 건수가 같은지 확인한다. 고정바 CTA 및 상단 내 신청현황을 누른다. 마감일 변경을 테스트할 때는 기존 운영 날짜를 기록하고 복원한다.
2. 가입 시작 후 나가기와 건너뛰기를 각각 확인한다. 관리자 기타 → 가입 이탈 분석에서 한국 날짜, 화면, 단계, 기기와 응답 수를 확인한다. 실제 탭 종료 수와 설문 응답 수는 다를 수 있다.
3. 테스트 신청서로 MY에서 이야기 하나를 저장하고 운영자가 검토한다. 로그인 기기 변경과 새로고침 후 MY 바로가기 닫기 상태를 확인한다. 상대 공개 화면에는 검토된 스토리와 허용된 프로필 필드만 보여야 한다.
4. 본인 소유의 가림 처리된 테스트 자료로 추가 인증의 처리 상태와 열람 이력을 확인한다. 철회한 배지는 상대 프로필을 다시 연 뒤 사라져야 한다.
5. 관리자 매칭 화면에서 QA 후보를 수동으로 선택하고 상세·비교 및 최종 확인을 열어 본다. 자동 추천에 QA가 포함되지 않아야 한다. 금전·수락·발송 상태를 모르는 운영 제안은 일괄 회수하지 않는다.
6. 별도 검증용 매칭에서 기존 카페 선택과 비용·예약 조건을 표시하는 양측 코스 동의를 확인한다. 첫 선택 후 두 번째 회원이 카페를 선택할 수도 있다. 매칭비·보증금 화면에서 회원별 기존 금액과 혜택을 확인한다.
7. Functions 로그에서 새 callable 및 매너 이벤트 처리 오류를 확인하고 Scheduler의 증빙 정리 작업이 등록됐는지 확인한다. 첫 실문자·본인인증·실제 수납은 운영자가 통제하는 검증 건에서 확인한다.

## 변경 파일

- components/TwoWeeksAdmin/AdminHeader.js
- components/TwoWeeksAdmin/ApplicantDetail.js
- components/TwoWeeksAdmin/ExperienceManagement.js
- components/TwoWeeksAdmin/MatchInspection.js
- components/TwoWeeksAdmin/MatchingTab.js
- components/TwoWeeksAdmin/TwoWeeksAdminPage.js
- components/TwoWeeksAdmin/adminService.js
- components/TwoWeeksAdmin/constants.js
- components/TwoWeeksAdmin/utils.js
- components/TwoWeeksFeedback/FeedbackPage.js
- components/TwoWeeksLanding/ConversionLanding.module.css
- components/TwoWeeksLanding/FooterSection.js
- components/TwoWeeksLanding/MatchingCountSection.js
- components/TwoWeeksLanding/RecruitmentCountdown.js
- components/TwoWeeksLanding/RecruitmentDock.js
- components/TwoWeeksLanding/constants.js
- components/TwoWeeksLanding/index.js
- components/TwoWeeksLanding/useProposalTotal.js
- components/TwoWeeksProposal/ExperienceProfile.js
- components/TwoWeeksProposal/MyPage.js
- components/TwoWeeksProposal/ProposalDashboard.js
- components/TwoWeeksProposal/ScheduleCourses.js
- components/TwoWeeksProposal/proposalService.js
- components/TwoWeeksRegister/ConversationalRegisterFlow.js
- components/TwoWeeksRegister/index.js
- components/TwoWeeksRegister/twoweeksApplicationService.js
- components/TwoWeeksShared/ExitSurvey.js
- components/TwoWeeksShared/StoryFields.js
- firestore.rules
- functions/index.js
- functions/integration/companyReview.http.cjs
- functions/integration/safety.emulator.cjs
- functions/shared/twoWeeksExperience.js
- functions/tests/twoWeeksExperience.test.js
- functions/twoWeeksApplicationSubmission.js
- functions/twoWeeksDateCourses.js
- functions/twoWeeksExitSurvey.js
- functions/twoWeeksFeedbackSubmission.js
- functions/twoWeeksManners.js
- functions/twoWeeksMatchedCandidateProfile.js
- functions/twoWeeksMemberExperience.js
- functions/twoWeeksProfileUpdate.js
- functions/twoWeeksProposalRecall.js
- functions/twoWeeksQaReplayPolicy.js
- functions/twoWeeksRegistrationDraft.js
- functions/twoWeeksSafeMatch.js
- functions/twoWeeksScheduleSubmission.js
- functions/twoWeeksWithdrawal.js
- storage.rules
