# 투윅스 관리자 회사 확인 오류 수정

2026년 11월 25일. 기준 원본은 마지막으로 첨부된 아카이브(20261125-102342).zip이다.

## 원인과 수정

원본을 격리된 Firebase 환경에서 관리자 계정으로 호출하자 회사 조회, 회사 검토 저장, 매칭 생성 요청이 각각 HTTP 500 및 INTERNAL을 반환했다. 세 요청의 서버 로그는 모두 `TypeError: db.collection is not a function`이었다. 화면은 조회에 실패한 경우 Firebase 오류 메시지를 그대로 출력해 회사명 자리에 INTERNAL만 보였다.

원본의 firebase-functions 6.3.2는 HTTP 호출 시 핸들러에 요청과 응답 객체 두 개를 전달한다. 관련 업무 함수의 두 번째 인자는 테스트에서 데이터베이스를 주입하기 위한 것이었다. 업무 함수를 onCall에 직접 등록한 탓에 유효한 데이터베이스 대신 HTTP 응답 객체가 전달됐다. 지난 검증에서는 업무 함수를 직접 호출하거나 화면에 가상 응답을 연결해 이 차이를 놓쳤다.

- 회사 확인, 회사 검토 저장, 최종 매칭 생성 함수가 요청만 업무 함수에 전달하도록 수정했다. 동일한 결함이 있던 가입 임시저장 함수 1개와 신고·보류 관리 함수 6개도 같은 방식으로 수정했다.
- 관리자 화면에서 회원이 입력한 회사명과 조회 상태를 구분했다. 회사 확인 기록을 가져오지 못하면 입력 회사명과 ‘다시 조회’가 보인다. 조회에 성공한 뒤 검토 결과를 저장할 수 있다. 저장 결과가 불분명하면 상태를 다시 읽도록 했다.
- 생활 조건 충돌과 회사 제한이 동시에 있을 때, ‘수동 매칭 가능’과 ‘매칭 불가’가 함께 표시되던 안내를 정리했다.
- 회사 확인 기준은 기존 정책을 적용한다. 확인된 동일 법인은 서버에서 제안을 차단한다. 미확인 회원은 운영자가 근거를 기록해 검토하고, 서로 다른 법인으로 확인하면 다른 필수 조건도 충족된 조합에 제안을 생성할 수 있다. 업로드한 회사명이나 기존 회원 데이터를 일괄 수정할 필요가 없다.

## 검증 결과

| 검사 | 확인 결과 |
|---|---|
| 원본에서 오류 재현 | 실제 내보낸 회사 조회·저장·매칭 생성 함수에 인증된 HTTP 요청을 보내 3건 모두 500 INTERNAL 재현 |
| 수정본에서 관리자 화면 검증 | 실제 Next.js 관리자 페이지와 Chromium, Firebase Auth·Firestore 에뮬레이터, Functions SDK HTTP 핸들러를 연결했다. 1440px에서 관리자 로그인·회사 조회·확정 저장, 390px에서 두 번째 회원의 다른 법인 저장과 제안 버튼 활성화를 확인했다. 오류 복구 검사는 일시적 500을 한 번 재현한 후 같은 화면의 ‘다시 조회’로 실제 서버 응답을 받았다. 이 시나리오에서 브라우저 미처리 예외는 0건이었다. |
| 회사와 매칭 요청 | 일반 회원의 관리자 조회·저장 거부, 회사 확정 및 별칭 적용, 동일 회사·미확인 회사 매칭 거부, 다른 법인 확인 후 제안 문서 생성, 같은 요청 재시도 시 기존 제안 반환을 확인했다. |
| 함께 고친 기능 | HTTP 요청으로 신고 접수·목록·증빙 열람·처리·이력, 보류 지정과 기존 매칭 유지, 가입 임시저장·복원·삭제를 확인했다. |
| 자동 테스트 | 프런트 131/131, Functions 302/302, 기존 에뮬레이터 통합 17/17, 새 HTTP 통합 2/2 통과 |
| 문법·ESLint·빌드 | Functions JS 문법 검사와 엔트리 export 113개 로딩 통과. 프런트 ESLint 오류 0개·경고 106개, Functions 오류 0개·경고 13개. 로컬 프로덕션 빌드 정적 페이지 72/72 생성. 프런트 ESLint에는 검증용 next/core-web-vitals 설정을 사용했다. |

테스트는 운영 계정과 분리된 demo 프로젝트에서 진행했다. 로컬 환경에서 Functions CLI 작업자용 Unix 소켓을 열 수 없어, 실제 SDK가 내보낸 onCall HTTP 함수를 로컬 TCP 서버에 연결했다. 인증 토큰 검증, SDK 요청 처리, Firestore 저장, Storage 증빙 조회를 통과했다. 운영 Cloud Run, 실제 회원 기록, 실문자 발송은 이번 검증에 포함되지 않는다. 운영 배포는 수행하지 않았다.

## 적용

기존에 Firebase를 배포하던 프로젝트 폴더에 변경 파일 ZIP을 덮어쓴다. 파일 경로를 유지한다. 기존 로그인과 선택된 프로젝트를 사용한다.

```bash
firebase deploy --only functions:getTwoWeeksCompanyReview,functions:reviewTwoWeeksCompany,functions:createTwoWeeksSafeMatch
firebase deploy --only functions:manageTwoWeeksRegistrationDraft,functions:submitTwoWeeksSafetyReport,functions:listTwoWeeksSafetyReports,functions:readTwoWeeksSafetyEvidence,functions:manageTwoWeeksSafetyReport,functions:manageTwoWeeksSafetyHold,functions:getTwoWeeksSafetyReportHistory
firebase deploy --only hosting
```

Hosting은 프로젝트의 기존 predeploy 단계에서 빌드한다. 이번 변경에 필요한 Firestore·Storage 규칙 또는 인덱스 배포와 데이터 마이그레이션은 없다.

배포 후 관리자 → 매칭관리 → 해당 회원의 ‘회사 확인하기’를 연다. ‘입력 회사명’과 ‘처리 상태’가 보이는지 확인한다. 이미 확인한 사실을 근거로 저장한 뒤 새로고침해 결과를 확인한다. 서로 다른 법인이고 다른 필수 조건을 모두 충족하면 제안 버튼이 활성화된다. 동일 회사 조합에는 계속 ‘매칭 불가’가 표시된다. 회사 조회나 확인을 위해 실제 회원에게 테스트 제안을 보낼 필요는 없다.

HTTP 회귀 테스트는 프로젝트 루트에서 다음 명령으로 다시 실행할 수 있다.

```bash
firebase emulators:exec --config firebase.safety-test.json --only auth,firestore,storage --project demo-tw-safety 'node --test functions/integration/companyReview.http.cjs'
```

## 변경 파일

- components/TwoWeeksAdmin/CompanyReviewPanel.js
- components/TwoWeeksAdmin/MatchingTab.js
- functions/twoWeeksCompanyAdmin.js
- functions/twoWeeksSafeMatch.js
- functions/twoWeeksRegistrationDraft.js
- functions/twoWeeksSafetyReports.js
- functions/integration/companyReview.http.cjs

전체 ZIP에는 원본 소스·자산과 위 변경을 담았다. 설치 의존성 폴더, 빌드 산출물, 로그, 서비스 계정 키·환경 비밀 파일은 제외했다. 두 ZIP 모두 이 점검 내역을 docs에 포함한다.
