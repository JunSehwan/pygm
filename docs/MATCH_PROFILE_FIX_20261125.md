# 투윅스 소개 프로필 · 관리자 매칭 목록 점검

2026년 11월 25일. 기준 원본은 마지막으로 첨부된 아카이브(20261124-164742).zip이다. 아래 결과는 이 소스와 로컬 가상 회원을 기준으로 했다.

## 회원 문의와 확인 결과

회원이 보내온 화면에는 ‘사진 확인 중’, ‘소개받는 분’, 빈 나이·직업·활동지역이 함께 표시됐다. 원본 proposalService.js는 현재 매칭을 읽을 수 없거나 공개 프로필을 얻지 못하면 상대 신청 ID와 빈 기본정보로 카드를 만들어 반환했다. 로그인 세션 문제, 실제 문서 누락, 이전 공개 정책 문서에 대한 권한 거절 등 여러 경우가 같은 화면이 된다. 캡처만으로 특정 회원의 발생 원인을 구별할 수 없다.

수정본은 이전 형식의 매칭 문서를 클라이언트가 읽지 못해도 현재 매칭 ID로 기존 서버 함수를 호출한다. 서버는 로그인 권한, 신청서 소유 또는 유효한 신청현황 세션, 참여자, 열람 가능한 단계, 상대 신청서를 확인한다. 공개 프로필과 현재 제안의 최소 상태만 전달한다. 고객에게 원본 매칭·신청서의 접근권한을 추가하지 않는다. 이 조회는 원본 문서에 쓰지 않는다.

- 현재 제안과 상대가 일치하고 표시 가능한 자료를 받으면 공개 프로필과 기존 응답 화면을 표시한다.
- 데이터가 비거나 공개 여부를 확인할 수 없으면 다시 불러오기 버튼을 제공한다. 부분 복구일 때 인증된 프로필은 볼 수 있지만 수락·패스는 표시하지 않는다.
- 대표사진이 오래된 문자열 URL이거나 추가사진에만 유효한 URL이 있는 경우도 처리한다. 이름·경로 등 사진의 부가정보는 공개 카드에서 제외한다.
- 새 제안에서 표시 가능한 사진이나 기본 소개 정보가 전혀 없는 경우 관리자에게 이유를 보여주고 매칭 생성과 뒤이은 제안 문자 발송을 막는다. 이미 승인된 1~2장 사진 회원도 표시 가능한 사진이 있으면 기존 정책대로 검토할 수 있다. 외부 이미지 주소의 실제 HTTP 응답, 만료된 다운로드 토큰, 삭제된 파일까지 검사하거나 재생성하는 기능은 아니다.
- 종료 이력, 실물 사진이 없는 경우, 권한이 만료된 세션, 매칭 ID가 누락되거나 실제 두 신청서와 맞지 않는 경우는 운영자 확인이 필요하다. 이전 공개 정책의 상호 수락 이후 매칭에서 일정·정산 문서까지 복구하려면 기존 안전 릴리스의 이관 여부를 확인한다. 이번 수정이 응답 기한을 연장하거나 무응답 처리를 되돌리지는 않는다.

## 관리자 목록 원인과 변경

원본 MatchingTab의 canPair가 isSameCompanyPair를 호출했고, 이 함수는 동일 회사와 회사 확인 필요를 모두 blocked로 반환했다. 화면에 나온 7명 중 참여 상태 제외 2명, 기존 매칭 이력 0명, 회사 사유 합계 5명이었다. 운영 데이터에서 이 5명의 실제 회사나 해당 상태별 인원은 조회하지 않았다.

수정본은 같은 회차에서 기존 참여 자격과 매칭 이력 검사를 통과한 남녀를 서로 조회할 수 있게 한다. 선택한 회원 기준으로 동일 회사와 회사 확인 필요를 나누어 표시한다. 회사 검토가 필요한 회원은 수동 매칭 검토에서 해당 회원 이름 옆 ‘회사 확인하기’를 열어 기존 관리자 확인 기능을 사용할 수 있다. 명시적으로 보류한 회원은 별칭이 있어도 운영자가 재검토해야 한다. 가입 당시 자동으로 붙은 미확인 상태는 이미 운영자가 확정한 별칭을 활용한다. 동일 회사와 미확인 조합에는 수동 제안 버튼이 잠기며 자동 매칭에서도 제외된다. 서버는 제안 생성 직전 이를 다시 검사한다.

추가로 매칭 프로필 갱신 대상에 공개 선호정보 수정과 종교 활용 동의 변경을 포함했고, 신청현황에서 탈퇴 상태를 인식하지 못하게 했던 오타를 수정했다.

## 검증

| 검사 | 결과 |
| --- | --- |
| React 관리자 매칭 탭 | 가상 남성 1명·여성 7명. 같은 데이터에서 원본은 여성 0명, 수정본은 참여 가능 여성 5명. 여성 기준 역방향 선택, 별도 법인 확인 후 제안 버튼 활성화, 동일 법인 확인 후 버튼 잠금 검증 |
| React 회원 소개 화면 | 정상 닉네임·사진 주소·직업·응답 버튼을 확인. 부분·전체 조회 실패 시 다시 불러오기 표시 및 수락·패스 미표시 확인 |
| Firebase 에뮬레이터 | Auth·Firestore·Storage 및 실제 서버 핸들러 17/17 통과. 이전 형식 문서 직접 읽기 차단과 양방향 공개 프로필 복구, 외부인 열람 거부, 종료 후 접근 거부, 사진 없는 새 제안 차단 포함 |
| 기존 업무 흐름 | 동일 회사/별칭·운영 보류, 동시 매칭, 상호 수락 후 남 25,000원·여 15,000원 및 중복 응답 시 청구 보존, 신규 가입·임시저장·신고·프립 혜택 회수 에뮬레이터 테스트 통과 |
| Functions | JS 구문 검사, 진입점 113개 내보내기 로딩, 단위 테스트 298/298 통과 |
| 빌드·린트 | 데모 Firebase 설정으로 프로덕션 빌드 및 정적 내보내기 56/56. 프런트 ESLint 오류 0·경고 20, Functions 오류 0·경고 13 |
| 프런트 전체 테스트 | 동일 명령으로 원본 114/122, 수정본 118/126. 동일 8건 실패. 랜딩 세션 힌트, 취소/카페 테스트의 JSX 로딩, 소개 문구, 확정 동작 확인창 소스 검사, MY 소개 일시정지/완료 후 복귀/과거 제안 안내 3건, 대용량 사진 실브라우저 테스트 1건 |
| 미검증 | 실회원 링크·운영 DB·실제 다운로드 URL·실제 문자·실결제. 설치된 Chromium 실행 파일 누락과 브라우저 배포본 다운로드 실패로 실제 모바일·데스크톱 브라우저 시각 검증은 미실시. React 검증은 로컬 DOM 및 HTML 렌더링. 실행 Node 24, Functions 운영 설정 Node 22 |

## 적용 및 배포

기존 프로젝트 루트에 변경 파일 ZIP을 원래 경로대로 덮어쓴다. 전체 소스 ZIP은 같은 원본의 전체 프로젝트 소스다. 환경변수, 서비스 계정 키, 의존성 설치 폴더, 빌드 결과와 로그는 배포용 ZIP에서 제외했다. 기존 프로젝트 폴더의 설정을 사용한다.

```bash
firebase deploy --only functions:getTwoWeeksMatchedCandidateProfile,functions:createTwoWeeksSafeMatch,functions:getTwoWeeksCompanyReview,functions:reviewTwoWeeksCompany,functions:syncTwoWeeksPrivateProfilePreviews
firebase deploy --only hosting
```

이번 변경으로 적용할 Firestore 규칙·인덱스·Storage 규칙 또는 일괄 데이터 변경은 없다. Firebase 로그인과 프로젝트 선택이 되어 있는 기존 폴더에서 위 두 줄을 순서대로 실행한다. 운영 배포·운영 데이터 처리는 이번 점검에서 실행하지 않았다.

## 배포 후 확인

1. 관리자 → 매칭관리에서 캡처와 같은 회차와 남성을 선택한다. 여성 목록의 표시 인원, 참여 제외, 기존 이력 제외, 동일 회사, 회사 확인 필요를 확인한다. 여성을 선택했을 때도 반대편 남성 목록이 갱신되는지 본다.
2. 회사 확인이 필요한 조합에서 제안 버튼이 잠기는지 확인한다. 실제로 검토한 회원만 근거와 함께 확정한다. 같은 회사인 두 회원은 계속 제안이 불가능해야 한다.
3. 문의한 회원의 기존 제안에서 현재 매칭 ID, 상대 신청서 연결 및 대표사진, 응답 마감과 이미 처리된 상태를 운영자가 확인한다. 안내 문자를 보내기 전 회원용 기존 링크에서 사진·소개가 읽히는지 회원 본인 또는 별도 테스트 계정으로 확인한다. 확인 목적으로 실제 제안을 새로 생성하거나 응답하지 않는다.
4. 오늘 저녁까지 응답 기한이 지나는 건은 무응답 처리 여부도 확인하고 회원에게 개별 안내한다.

## 변경 파일

- components/TwoWeeksAdmin/CompanyReviewPanel.js
- components/TwoWeeksAdmin/MatchingTab.js
- components/TwoWeeksAdmin/matchingCandidateSelection.mjs
- components/TwoWeeksAdmin/useMatchingCompanyAliases.js
- components/TwoWeeksAdmin/utils.js
- components/TwoWeeksProposal/ProposalDashboard.js
- components/TwoWeeksProposal/currentProfileRecovery.mjs
- components/TwoWeeksProposal/index.js
- components/TwoWeeksProposal/introJourneyState.js
- components/TwoWeeksProposal/proposalService.js
- docs/MATCH_PROFILE_FIX_20261125.md
- functions/integration/safety.emulator.cjs
- functions/tests/twoWeeksSafetyPolicy.test.js
- functions/twoWeeksCompanyAdmin.js
- functions/twoWeeksCompanyPolicy.js
- functions/twoWeeksMatchedCandidateProfile.js
- functions/twoWeeksPrivateProfileSync.js
- functions/twoWeeksPublicProfilePolicy.js
- functions/twoWeeksSafeMatch.js
- tests/twoWeeksCurrentProfileRecovery.test.mjs
