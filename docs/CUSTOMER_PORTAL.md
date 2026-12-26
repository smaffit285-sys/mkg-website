# Private customer access

The existing printed QR URL /book/home/ remains permanent. When the portal is enabled, a bare /book/home/ arrival opens /account/ (first visit = verification; repeat visit = dashboard if the session is valid). Normal service intent links keep the original booking flow; /book/home/?guest=1 always bypasses account registration. The Services menu contains My account; the coded referral page can route verified first-time customers into the portal.

The account page is noindex, server-served, without site analytics or the sharpening assistant. Same-origin API requests use server-issued HttpOnly Secure cookies and the existing authenticated Vercel OIDC bridge to the CRM. Verification, rate limits, account lookups and rewards are managed on the Growth Engine backend; no Firebase browser credentials are used.

## Configuration
Set MKG_PORTAL_ENABLED=true in the website production environment only after the matching Growth Engine version is deployed, its secure Firestore rules are deployed and validated, and the Twilio Verify service is configured and tested. The existing MKG_CRM_INGEST_URL is used to reach the trusted CRM /api/customer-portal endpoint. No public website Twilio credentials or additional database are required.

Leave the switch off until ready. Rebuild after changing it (public QR and menu links are prerendered). Disable the website switch and rebuild if the private-account workflow needs to be rolled back; guest booking remains available.

See the Growth Engine CUSTOMER_PORTAL_ROLLOUT.md for the paired release sequence, staff duties, and test matrix. Local checks: npm run build, npm run test:forms, npm run test:chatbot, node --experimental-strip-types --test tests/customer-portal.test.mjs, npm run check:links. Test with MOCK data before production.
