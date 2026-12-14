require('@next/env').loadEnvConfig(process.cwd());
const date=process.env.NEXT_PUBLIC_TWOWEEKS_SAFETY_EFFECTIVE_DATE || '2026-12-01';
const days=Number(process.env.NEXT_PUBLIC_TWOWEEKS_CLOSED_REPORT_DAYS || 90);
if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||![90,180,365].includes(days)) {
  console.error('Set the approved privacy/terms effective date and closed-report retention period before deployment. See docs/SAFETY_RELEASE.md.');
  process.exit(1);
}
console.log(`Safety release policy configured: ${date}, ${days} days. Confirm the same values in the server retention setting before deploy.`);
