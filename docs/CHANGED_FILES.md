# 변경 파일 목록

수정 파일 59개, 신규 파일 30개. 기준은 마지막 첨부 전체 소스 ZIP(20261124-123550)입니다.

## 수정 파일

- components/TwoWeeksAdmin/AdminHeader.js
- components/TwoWeeksAdmin/ApplicantDetail.js
- components/TwoWeeksAdmin/ApplicantModal.js
- components/TwoWeeksAdmin/MatchingTab.js
- components/TwoWeeksAdmin/TwoWeeksAdminPage.js
- components/TwoWeeksAdmin/adminService.js
- components/TwoWeeksAdmin/billingBenefitSummary.mjs
- components/TwoWeeksAdmin/constants.js
- components/TwoWeeksAdmin/utils.js
- components/TwoWeeksLanding/ConversionLanding.js
- components/TwoWeeksLanding/ConversionLanding.module.css
- components/TwoWeeksLanding/LandingEditorialSections.js
- components/TwoWeeksLanding/MarketingStoriesSection.js
- components/TwoWeeksLanding/MatchingCountSection.js
- components/TwoWeeksLanding/MatchingProfilePreviewSection.js
- components/TwoWeeksLanding/RecruitmentDock.js
- components/TwoWeeksLanding/constants.js
- components/TwoWeeksLanding/useLandingReviews.js
- components/TwoWeeksMarketing/ReviewPage.js
- components/TwoWeeksMarketing/SuccessStoryPage.js
- components/TwoWeeksProposal/CandidateProfileCard.js
- components/TwoWeeksProposal/ProposalDashboard.js
- components/TwoWeeksProposal/proposalService.js
- components/TwoWeeksRegister/ConsentAgreementPanel.js
- components/TwoWeeksRegister/ConversationalRegisterFlow.js
- components/TwoWeeksRegister/FormControls.js
- components/TwoWeeksRegister/PhotoUploadGrid.js
- components/TwoWeeksRegister/RegisterFlowStyles.js
- components/TwoWeeksRegister/constants.js
- components/TwoWeeksRegister/identityVerification.js
- components/TwoWeeksRegister/index.js
- components/TwoWeeksRegister/registrationFlowModel.mjs
- components/TwoWeeksRegister/registrationUploadPolicy.mjs
- components/TwoWeeksShared/matchingCompatibility.js
- firebase.json
- firestore.indexes.json
- firestore.rules
- functions/eslintrc.json
- functions/index.js
- functions/package.json
- functions/twoWeeksApplicationSubmission.js
- functions/twoWeeksBillingAdmin.js
- functions/twoWeeksBillingLifecycle.js
- functions/twoWeeksBillingPolicy.js
- functions/twoWeeksMarketingStories.js
- functions/twoWeeksMatchedCandidateProfile.js
- functions/twoWeeksProfileUpdate.js
- functions/twoWeeksWithdrawal.js
- lib/identityVerificationClient.js
- lib/twoWeeksQaReplayPolicy.js
- package.json
- pages/_app.js
- pages/about/privacy/index.js
- pages/about/service/index.js
- storage.rules
- tests/twCandidateIntroductionChanges.test.cjs
- tests/twDashboardBuildSmoke.test.mjs
- tests/twoWeeksConversionFlow.test.mjs
- tests/twoWeeksPartnerProfileWiring.test.cjs

## 신규 파일

- .eslintrc.json
- components/About/SafetyLegalPolicy.js
- components/TwoWeeksAdmin/CompanyReviewPanel.js
- components/TwoWeeksAdmin/MemberSafetyPanel.js
- components/TwoWeeksAdmin/SafetyReportsTab.js
- components/TwoWeeksLanding/useTwoWeeksPublicPricing.js
- components/TwoWeeksRegister/registrationDraftClient.js
- components/TwoWeeksRegister/registrationDraftPolicy.mjs
- components/TwoWeeksShared/SafetyReportButton.js
- docs/CHANGED_FILES.md
- docs/PRIVACY_TERMS_COMPARISON.md
- docs/SAFETY_RELEASE.md
- docs/VERIFICATION_RESULTS.md
- firebase.safety-test.json
- functions/integration/safety.emulator.cjs
- functions/scripts/migrateTwoWeeksSafety.js
- functions/shared/twoWeeksMatchingCompatibility.mjs
- functions/tests/twoWeeksSafetyPolicy.test.js
- functions/twoWeeksCompanyAdmin.js
- functions/twoWeeksCompanyPolicy.js
- functions/twoWeeksPrivateProfileSync.js
- functions/twoWeeksPublicPricing.js
- functions/twoWeeksPublicProfilePolicy.js
- functions/twoWeeksQaReplayPolicy.js
- functions/twoWeeksRegistrationDraft.js
- functions/twoWeeksSafeMatch.js
- functions/twoWeeksSafetyReports.js
- scripts/checkSafetyRelease.cjs
- scripts/verifySafetyExport.cjs
- tests/twoWeeksSafetyDraft.test.mjs

공개 화면의 회사·학교명과 브라우저 개인정보 저장을 차단하기 위해 서버 검증·마이그레이션이 포함됩니다. 실행 코드·정적 이미지·잠금 파일은 전체 소스에 포함하며, 환경파일·개인 키·의존성·로그·빌드 산출물은 제외합니다.
