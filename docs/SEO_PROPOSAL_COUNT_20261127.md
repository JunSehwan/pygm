투윅스 대표 URL·누적 소개 제안 집계 수정
2026년 11월 27일

기준 원본은 마지막으로 첨부된 아카이브(20261126-162657).zip이다.

화면에 1건이 나온 이유

원본은 집계 트리거 배포 이후 생성된 매칭 제안만 proposalCount에 더했다. 배포 전에 만들어진 기존 제안은 트리거를 다시 발생시키지 않았고, 랜딩도 원시 집계값을 그대로 표시했다. 사용자가 지정한 기존 80건이 포함되지 않았다.

수정된 계산

표시 건수 = 사용자가 제공한 기존 기준 80건 + 투윅스 소개 제안 집계

예를 들어 투윅스의 실제 제안 20건이 있으면 100건으로 표시한다. 한 쌍에 제안을 저장하면 1건이며, 양쪽 문자 발송을 2건으로 계산하지 않는다. 수락·거절·일정 확정·만남 완료 등으로 상태가 바뀌어도 이미 진행한 제안은 누적 건수에 포함한다.

기존 제안 반영

- 배포 후 집계 API의 첫 GET 요청에서 기존 twoweeksMatches를 문서 ID 순으로 200건씩 읽어 누락된 제안을 반영한다.
- 이미 집계된 제안은 기존 twoweeksPublicMetricEvents의 매칭 ID 기록으로 중복을 방지한다. 배포 전 20건 중 1건이 이미 집계돼 있어도 합계는 20건이다.
- 복원은 남아 있는 매칭 및 양쪽 신청서 기록을 기준으로 한다. 테스트 계정·예약 테스트번호·명시적 테스트 매칭·초안·유효하지 않은 참여자 기록은 기존 집계 취지에 따라 제외한다.
- 기존 제안 반영이 끝나면 집계 문서에 완료 버전을 남긴다. 중간 실패 시 다음 요청에서 재시도하며, 이미 반영한 건은 다시 더하지 않는다. 매칭·결제·보증금 원본을 수정하지 않는다.
- 이후 정상 제안 생성은 기존 countTwoWeeksMatchingProposal 트리거가 누적한다. 동일 이벤트 재전달과 같은 문서 ID 재생성은 한 번만 계산한다.
- 기준 80은 별도의 공통 상수다. 배포할 때마다 DB에 80을 더하는 방식으로 동작하지 않는다.

집계 API는 proposalCount에 투윅스 원시 건수를 유지하고 baseProposalCount=80과 totalProposalCount를 함께 반환한다. 공개 응답에는 회원이나 매칭 ID가 포함되지 않는다. 랜딩은 같은 공통 계산식을 사용해 이전 API 응답 형식과도 호환된다.

숫자 효과

누적 소개 제안 숫자는 해당 영역이 화면에 들어왔을 때 빠르게 올라가 약 1.3초에 최종 값에 도달한다. 값이 갱신되면 현재 값에서 새 값으로 이동한다. 네트워크 오류 시 마지막 정상 집계값을 유지하며, 첫 조회에 실패하면 알려진 기준 80을 사용한다. 화면을 보고 있는 동안 약 60초 간격 및 탭 복귀 시 새 값을 조회한다. 브라우저·CDN 캐시와 이벤트 처리 때문에 제안 저장 직후 모든 화면에 동시에 반영되는 구조는 아니다. 움직임 줄이기 설정을 사용하면 최종 숫자를 바로 보여준다.

대표 URL

법적 문서 공통 화면에 아래 대표 주소가 초기 HTML에 출력되도록 했다.

- https://charmingsoup.com/about/service
- https://charmingsoup.com/about/privacy
- https://charmingsoup.com/about/refund

기존 제목 태그가 여러 자식으로 구성돼 빌드 HTML에 빈 제목이 나오는 문제도 한 개의 제목 문자열로 고쳤다. 사이트맵에 위 세 대표 주소를 추가했다. 법적 문서 본문은 이번 수정 범위에 포함되지 않았다.

검증

| 검사 | 결과 |
|---|---|
| Functions 단위·회귀 | 311/311 통과 |
| 프런트·사진 처리 회귀 | 131/131 통과 |
| 공개 집계 실제 HTTP 및 트리거 핸들러 통합 | 3/3 통과 |
| 기존 관리자 HTTP 통합 | 5/5 통과 |
| 기존 Auth·Firestore·Storage 통합 | 17/17 통과 |
| 프로덕션 빌드 | 정적 페이지 72개 생성 및 export 성공 |
| ESLint | 오류 0개, 프런트 경고 106개와 Functions 경고 13개 |
| 문법·모듈 | Functions 영역 142개 파일 검사 및 엔트리 export 113개 로딩 성공 |
| 실제 Chromium 1440px·390px | 80+20=100, 중간 증가 프레임, 최종 값 유지, 새 집계 101, 조회 실패 시 값 유지 확인 |
| 접근성 | 움직임 줄이기 설정의 최종 값 표시 확인 |
| 검색용 초기 HTML | 법적 페이지 3곳 모두 대표 URL 태그 1개 및 비어 있지 않은 제목 확인 |

자동 테스트는 총 467건이다. 집계 통합에서는 과거 제안 20건과 이미 반영된 1건을 준비해 동시 첫 조회에서도 100건이 나오는지 확인했다. 새 제안 이벤트를 두 번 처리해도 101건을 유지하고, 이후 거절로 바뀌어도 누적 값이 유지되는 것을 확인했다. 초안과 테스트 회원은 제외했다. 200건을 넘는 기존 기록의 페이지 처리도 확인했다.

Firebase 관련 검증은 격리된 demo 에뮬레이터에서 진행했다. 실제 SDK HTTP 핸들러와 Firestore 트리거 핸들러를 실행했다. 브라우저 검증은 프로덕션 빌드 결과와 가상 집계 응답을 사용했다. 빌드에는 테스트 Firebase 값과 로컬 집계 주소를 사용했으며 빌드 산출물은 ZIP에 포함하지 않았다. 프런트 lint는 next/core-web-vitals 설정으로 검증했다.

운영 DB의 실제 제안 총수와 실제 Cloud Functions 이벤트 전달은 이번 로컬 검증 범위 밖이다. 운영 배포나 운영 데이터 수정은 실행하지 않았다.

적용

기존 Firebase 프로젝트 폴더에 변경 파일 ZIP을 같은 경로로 덮어쓴 뒤 아래 두 줄을 순서대로 실행한다. Hosting 배포는 프로젝트의 실제 환경 설정으로 빌드한다.

```bash
firebase deploy --only functions:countTwoWeeksMatchingProposal,functions:getTwoWeeksMatchingMetrics
firebase deploy --only hosting
```

별도의 일괄 데이터 변경 명령은 필요하지 않다. 배포 후 첫 집계 조회가 누락된 기존 제안을 자동 반영한다. 이번 변경에 필요한 Firestore 규칙·인덱스·Storage 배포는 없다.

배포 후 확인

1. 랜딩의 누적 소개 제안 영역으로 스크롤한다. 기존 기준 80과 실제 제안 집계의 합까지 숫자가 올라가 멈추는지 확인한다. 첫 반영은 기존 기록 수와 서버 처리 시간의 영향을 받는다.
2. 실제 운영 의사에 따라 다음 정상 제안을 저장한 뒤 랜딩을 새로고침하거나 다음 집계 갱신을 기다려 1건 증가하는지 확인한다. 확인만을 위해 실회원에게 테스트 제안을 보낼 필요는 없다.
3. 테스트 계정끼리 진행한 제안은 공개 건수에서 제외된다.
4. 법적 페이지의 페이지 소스에서 canonical을 확인한다. Search Console은 charmingsoup.com 속성의 대표 URL을 검사한다. Google의 실제 색인 반영 시점은 별도다.

변경 경로

- components/About/LegalPage.js
- components/TwoWeeksLanding/MatchingCountSection.js
- functions/twoWeeksPublicMatchingMetrics.js
- functions/shared/twoWeeksPublicMetricPolicy.js
- functions/tests/twoWeeksPublicMatchingMetrics.test.js
- functions/integration/publicMetrics.http.cjs
- public/sitemap.xml
