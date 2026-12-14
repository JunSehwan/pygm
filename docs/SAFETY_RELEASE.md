# 투윅스 안심 매칭·가입 UX 수정본 배포 안내

기준 원본: 아카이브(20261124-123550).zip. 다른 날짜의 소스는 섞지 않았습니다. 운영 배포·운영 DB 변경은 수행하지 않았습니다.

## 변경 사항

| 구분 | 반영 내용 | 기존 기능 영향 |
| --- | --- | --- |
| 가입 선택 | 랜딩과 같은 붉은 강조색, 밝은 선택 배경, 선택 전후 원·체크 표시 | 입력값·성별 판단 유지 |
| 인증자료 첨부 | 아이콘·첨부 동작·선택 파일명이 있는 영역 | 필수 자료 기준 유지 |
| 가입 단계 | 생활 기준 다음에 선택 입력 단계 추가, 종교·추천인·가입경로 이동 | 종교 별도 동의 유지, 최종 필수 동의 재확인 |
| 회사·학교 비공개 | API·미리보기·상대 상세·FAQ·후기 공개 검토에 반영 | 본인·권한 있는 운영자의 확인은 유지 |
| 회사 확인 | 법인 표기·공백·대소문자, 네이버/NAVER·카카오/Kakao 별칭, 표준 회사·별칭과 확인 이력 | 비슷한 이름·계열사를 자동 합치지 않음 |
| 서버 매칭 생성 | 수동·일괄·재매칭 모두 같은 서버 트랜잭션, 최신 참여·회사·보류·조건 검사 | 기존 점수 계산을 공통 모듈로 이동, QA 재매칭 단회 권한 유지 |
| 매칭 보류 | 기간·사유가 있는 운영자 보류와 해제 | 진행 중 소개·확정 약속·금전 기록을 자동 취소·차감하지 않음 |
| 신고 | 연결 매칭의 상대만 신고, 사유·내용·선택 증빙 최대 3장, 시간당 5건 제한 | 지각·만족도 피드백과 별도 |
| 신고 관리 | 회원관리의 신고 관리 탭, 상태·담당자·처리 기록·후속 검토, 증빙과 감사 이력 | 신고만으로 자동 제재하지 않음 |
| 증빙 보안 | 서버 업로드·검사, 일반 회원 Firestore/Storage 접근 차단, 관리자 열람도 서버·감사 기록 경유 | 공개 다운로드 토큰 생성 안 함 |
| 프립 결제 취소 | 미사용 회수 또는 진행 중·사용 후 회수 검토와 향후 재사용 제한 | 기존 만남·보증금·이용료 거래는 보존, 보류는 별도 운영자 조치 |
| 임시저장 | 인증 세션 UID별 서버 저장, 7일, 가입 완료 후 삭제 | 기존 브라우저 개인정보 작성본은 안전한 소유권 확인이 안 돼 자동 이전하지 않음 |
| 파일 처리 | JPG·JPEG 별칭, 50MB 원본 제한·기존 압축 유지, 지원 브라우저 HEIC 변환 시도와 JPG 대안 | 저장소 크기·형식 제한 유지 |
| 랜딩 | 기존 섹션·순서·스크롤 효과 유지, 기존 보호 안내 영역 안에 안심 정보·FAQ 통합 | 근거 없는 수치·후기만 노출 보류, 원문 데이터 보존 |
| 가격 | 서버 요금 활성화 설정을 읽는 공개 조회에 연결 | 요금 정책을 활성화하거나 변경하지 않음 |

정확한 회사명·학교명은 일반 회원끼리 API나 저장된 상대 프로필로 전달하지 않습니다. 자유입력은 알려진 명칭·별칭·연락처를 검사합니다. 약칭, 사진 속 회사 로고·교표·문구, 파일명에 들어간 개인정보까지 완벽히 판별하는 OCR·AI 검수 기능은 구현하지 않았습니다. 운영자는 프로필 승인·후기 공개 전에 해당 내용을 함께 확인해야 합니다.

## 확정한 값과 운영 확인 사항

- 신고 보관기간: 처리 완료(조치 완료·종결) 후 90일로 확정. 서버에 승인 설정을 기록하기 전에는 자동 파기를 실행하지 않습니다.
- 개정 문서 시행일: 2026-12-01로 확정. 실제 배포와 기존 회원 안내는 이 일정에 맞춰 진행합니다.
- Firebase·문자 발송 등 실제 위탁계약 법인, 보관 국가·리전 및 국외 이전 안내.
- 기존 회원의 동의 버전에 따라 새 처리 목적의 고지·추가 동의가 필요한지 여부.
- 기존 누적 81건과 고정 후기 4개의 원본·공개 동의 근거. 확인 전 숫자 합산·고정 후기 노출은 보류했습니다. 섹션은 그대로 남아 있습니다.

특정 전화번호 사전 제외는 수집 화면·API·컬렉션을 만들지 않았습니다. 제3자 번호 처리의 법적 검토 전에는 활성화할 수 없습니다. 법률 검토 항목과 문구 비교는 PRIVACY_TERMS_COMPARISON.md를 확인하세요.

## 임시저장 복원 범위

| 상황 | 처리 |
| --- | --- |
| 이전 단계·브라우저 뒤로가기 | 현재 탭의 입력값·File 객체를 유지하는 흐름 |
| 새로고침·닫았다 재접속 | 같은 Firebase 인증 세션의 서버 작성값 복원, 파일 재첨부 |
| 본인인증 이동·복귀 | 이동 전 서버 저장을 기다림. 서버의 본인인증 기록이 유효한 경우만 인증 상태 복원 |
| 인증 만료 | 입력값은 복원하고 본인인증을 다시 진행 |
| 계정 변경 | UID가 다른 작성본을 불러오지 않음. 폼을 새 계정 기준으로 복원 |
| 로그인·인증 전 | 허용된 지역·시간 선택만 브라우저 저장. 전화·이름·회사·학교·종교·증빙·CI·DI는 저장하지 않음 |
| 사진·증빙 재선택 | File 객체는 새로고침 후 복원하지 않음. 별도 임시 업로드 기능은 만들지 않음 |
| 전송 중 종료 | 정상 신청서 없는 가입 경로의 7일 경과 파일을 정기 정리 |
| 오프라인 중 입력 | 살아 있는 탭의 메모리에 유지. 서버 저장되지 않은 마지막 입력은 탭 종료 후 복원을 보장하지 않음 |

입력 저장은 약 0.8초 간격으로 예약합니다. 모바일 앱 강제 종료·네트워크 단절 직후의 마지막 변경까지 완전 복원을 보장하지 않습니다. 사진을 저장해 두었다고 안내하지 않습니다.

## 소스 설치와 검사

ZIP은 실행 코드·정적 이미지·잠금 파일을 포함합니다. node_modules, 빌드 산출물, 로그, 환경파일·개인 키는 포함하지 않습니다. 기존 운영 환경 설정은 별도로 유지하세요.

Functions의 선언된 런타임은 Node 22입니다. 이번 실행 환경의 로컬 검증은 Node 24.22.3에서 수행했습니다. 배포 전 Node 22에서도 동일 명령을 실행하는 것이 필요합니다.

```bash
npm ci
npm --prefix functions ci
npm run lint
npm --prefix functions run lint
npm --prefix functions test
node --test tests/twoWeeksSafetyDraft.test.mjs tests/twoWeeksConversionFlow.test.mjs tests/twoWeeksPartnerProfileWiring.test.cjs
npm run build
node scripts/verifySafetyExport.cjs
```

Firebase CLI와 Java가 준비된 로컬 환경에서, 실제 운영 프로젝트와 분리된 demo 프로젝트로 통합 테스트를 실행할 수 있습니다.

```bash
firebase emulators:exec --project demo-tw-safety --only auth,firestore,storage --config firebase.safety-test.json 'GCLOUD_PROJECT=demo-tw-safety node --test functions/integration/safety.emulator.cjs'
```

이 테스트는 실제 본인인증 기관·문자·결제망을 호출하지 않습니다. 본인인증 기록은 에뮬레이터에 만든 가상 기록을 사용합니다.

사용자가 확정한 기본값은 2026-12-01과 처리 완료 후 90일입니다. 코드 기본값에 반영했으며, 필요한 경우 프로젝트의 .env.local 또는 배포 셸에서 같은 값으로 명시할 수 있습니다.

```dotenv
NEXT_PUBLIC_TWOWEEKS_SAFETY_EFFECTIVE_DATE=2026-12-01
NEXT_PUBLIC_TWOWEEKS_CLOSED_REPORT_DAYS=90
```

`node scripts/checkSafetyRelease.cjs`가 두 값의 형식을 검사합니다. Hosting predeploy에 연결되어 있어 잘못된 날짜·기간이면 배포를 중단합니다. 승인된 기본값도 사용할 수 있습니다. 실제 계약·고지·동의 검토를 이 형식 검사로 대체할 수는 없습니다.

## 데이터 마이그레이션과 배포 순서

기존 매칭 문서에는 회사·학교명과 과거 공개 문구가 저장돼 있을 수 있습니다. 화면만 바꾸면 과거 문서가 일반 회원에게 내려갈 수 있으므로 마이그레이션이 필요합니다. 새 규칙은 `privacyPolicyVersion=private_org_v1` 문서만 회원에게 읽힙니다. 마이그레이션 없이 규칙부터 배포하면 기존 회원의 매칭 조회가 막힐 수 있습니다.

아래 명령은 실제 프로젝트에서 실행하면 운영 변경이 발생합니다. 이번 작업에서는 실행하지 않았습니다. 실제 프로젝트 ID를 넣고 Firebase·ADC 인증을 갖춘 운영자가 진행하세요. 개인 키를 소스에 넣을 필요는 없습니다.

1. 운영 DB 백업을 확보합니다. 관리자 신규 매칭 생성을 잠시 중지하고 변경 전후 건수를 확인합니다.
2. 확정한 문서·고지·위탁 항목을 반영하고 위 두 환경값을 설정합니다.
3. 인덱스와 Functions를 배포합니다. 공통 과금·취소·탈퇴 모듈도 변경되므로 Functions 전체 배포 명령을 제공합니다.

```bash
firebase use YOUR_PROJECT_ID
firebase deploy --only firestore:indexes
firebase deploy --only functions
```

4. 먼저 읽기 전용 검사를 실행합니다. 이 명령은 상태·금전 기록을 바꾸지 않습니다.

```bash
node functions/scripts/migrateTwoWeeksSafety.js --project-id=YOUR_PROJECT_ID
```

5. 출력된 `matchesNeedingUpdate`, `companyReviewPending`, `publicReviewsNeedingReview`를 확인한 뒤 적용합니다. 보관기간·시행일·관리자 UID는 실제 확정값을 넣습니다. `--apply`와 프로젝트 재확인이 있어야 쓰기가 실행됩니다.

```bash
node functions/scripts/migrateTwoWeeksSafety.js --project-id=YOUR_PROJECT_ID --confirm-project=YOUR_PROJECT_ID --apply --closed-report-days=90 --policy-date=2026-12-01 --approved-by=ADMIN_UID
node functions/scripts/migrateTwoWeeksSafety.js --project-id=YOUR_PROJECT_ID --check
```

`--check`가 성공하고 `matchesNeedingUpdate`가 0인지 확인합니다. 기존 매칭 상태·일정·금전 데이터는 유지하고 프로필 미리보기·공개 추천 문구만 정리합니다. 별칭 확인 전인 기존 회사는 ‘확인 필요’로 남깁니다. 기존 공개 후기는 원본을 남기되 관리자가 비공개 원문·공개 동의·익명화를 확인해 다시 공개해야 새 공개 기준에 포함됩니다.

6. 짧은 점검 시간 안에 규칙·Storage와 Hosting을 연속 배포합니다.

```bash
firebase deploy --only firestore:rules,storage
firebase deploy --only hosting
```

구버전 탭은 새로운 조회 조건을 사용하지 않으므로 새로고침이 필요할 수 있습니다. 검증이 완료된 뒤 관리자 신규 매칭 생성을 재개합니다. 신규 API가 없는 구버전 Functions로 Hosting만 배포하지 마세요.

7. 서버 `twoweeksSettings/safetyRetention`의 기간·시행일이 공개 문서와 같은지 확인합니다. 위 마이그레이션의 승인 인자가 이 문서를 설정합니다. 서버에 승인 설정을 기록하지 않은 상태에서는 자동 삭제가 동작하지 않습니다.

## 추가된 주요 서버 기능

| 함수 | 용도 |
| --- | --- |
| createTwoWeeksSafeMatch | 신규 매칭 생성의 최종 권한·보류·회사·재매칭 검증 |
| getTwoWeeksCompanyReview / reviewTwoWeeksCompany | 회사 확인·별칭·별도 법인·확인 보류 |
| submitTwoWeeksSafetyReport | 본인 매칭의 신고·선택 증빙 접수 |
| listTwoWeeksSafetyReports | 감사 기록을 남기는 관리자 조회 |
| readTwoWeeksSafetyEvidence | 권한 확인·감사 기록 후 증빙 열람 |
| manageTwoWeeksSafetyReport | 처리 상태·조치·신규 매칭 보류·해제 |
| getTwoWeeksSafetyReportHistory | 신고 조회·조치 이력 확인 |
| manageTwoWeeksSafetyHold | 신고 외 사유의 기간별 신규 매칭 보류 |
| manageTwoWeeksRegistrationDraft | 현재 인증 세션의 작성본 저장·복원·삭제 |
| cleanupTwoWeeksRegistrationDrafts | 만료 작성본·중단된 가입 업로드 정리 |
| cleanupTwoWeeksSafetyData | 승인된 90일 보관기간에 따른 처리 완료 신고 정리 |
| syncTwoWeeksPrivateProfilePreviews | 승인된 프로필 변경의 비공개 정책 미리보기 갱신 |
| getTwoWeeksPublicPricing | 개인 데이터 없이 현재 신규 가입 요금 안내 |

기존 finalizeTwoWeeksApplicationSubmission, updateTwoWeeksProfile, getTwoWeeksMatchedCandidateProfile, manageTwoWeeksBillingBenefit, 공개 후기 검토·취소·정산·탈퇴 관련 의존 모듈도 함께 반영해야 합니다.

## 배포 후 확인

| 화면·상황 | 확인할 결과 |
| --- | --- |
| 가입 선택·성별 | 밝은 붉은 선택 배경, 원·체크, 선택 여부를 색 이외에도 구분 |
| 직업 인증자료 | ‘인증자료 첨부’ 버튼과 선택 파일명, 저장 오류 시 입력값 유지 |
| 선택 입력 | 결혼·자녀·생활 기준 다음, 최종 약관 동의 앞에 위치 |
| 종교 동의 해제 | 종교값 비움, 가입 진행 가능 |
| 가입 재진입 | 같은 세션의 텍스트 복원, 파일 재첨부, 인증 만료 시 재인증 |
| 계정 변경 | 다른 계정의 작성값이 표시되지 않음 |
| JPG·JPEG·큰 PNG | 50MB 이하 원본의 처리, Storage 제한 내 압축, 잘못된 파일의 구체적 안내 |
| HEIC | 지원 기기에서 변환 확인, 미지원 시 JPG 재저장 안내. 업로드·빈 프로필로 강행하지 않음 |
| 상대 프로필 | 수락 전·수락 후·일정·만남·연락처 공개 화면에서 회사·학교명 없음 |
| 관리자 회사 확인 | 같은 법인 별칭은 같은 회사, 별도 법인은 구분, 불확실한 회사는 확인 대기 |
| 같은 회사 수동·일괄 매칭 | 관리자에게만 차단 이유, 매칭 문서 미생성 |
| 매칭 보류 | 신규 제안 제외, 기존 소개·약속·보증금·이용료 유지 |
| 신고 | 해당 매칭 상대만 접수, 자동 제재 없음, 대상에게 내용 비공개 |
| 신고 증빙 | 회원 직접 읽기 실패, 권한 있는 관리자만 열람, 조회·조치 이력 확인 |
| 프립 회수 | 미사용·예약 중·사용 완료 각각 확인, 신규 혜택 재사용 차단, 금전 소급 변경 없음 |
| 랜딩 | 기존 섹션·애니메이션·CTA 유지, 바뀐 FAQ, 검증되지 않은 고정 후기·81건 미노출 |
| 가격 | 실제 billingPolicy 활성화 전후 금액과 랜딩·관리자 청구 미리보기 비교 |
| 법률 문서 | 시행일 2026-12-01·90일 보관·실제 위탁 항목, 구 서비스 표현 정리, 기존 회원 고지 |

실제 PortOne/KG 인증, 실제 문자·외부 플랫폼 결제 취소, 운영 DB·Storage/IAM, 실기기 Safari·Chrome 화면 검증은 별도로 필요합니다. 이번 검증 범위와 원본에 이미 있던 테스트 실패는 VERIFICATION_RESULTS.md에 구분했습니다.
