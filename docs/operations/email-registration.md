# Jaatri email registration

## Sending domain (Resend + GoDaddy)

- Keep the root jaatri.in inbound MX records for the mailbox provider (e.g. Zoho).
- Verify a separate sending domain such as notify.jaatri.in in Resend. Copy the generated DNS records into the authoritative DNS provider. No change to the root website or mailbox MX is needed.
- Keep Resend sending-only. Do not enable inbound mail handling on the root domain.
- In Vercel add `RESEND_FROM_EMAIL=Jaatri <noreply@notify.jaatri.in>` and set `RESEND_API_KEY` to a sending-only key scoped to that verified domain. Do not prefix these variables with NEXT_PUBLIC_. For Preview use a separate verified staging sender/key and test database when available.
- Disable open and click tracking for the authentication sending domain in Resend. Check SPF, DKIM, DMARC and actual message authentication headers; never add a second SPF record on the same hostname. Keep promotional mail separate.
- Keep a strong, private AUTH_SECRET or NEXTAUTH_SECRET configured for production and preview; no hardcoded fallback is accepted.
- Redeploy after changes. The registration template is generated directly in the API with both HTML and plain text; no template ID or Zoho SMTP password is needed.
- Verify the domain in the Resend dashboard before changing the sender. A provider-accepted message is not proof of inbox delivery. Confirm one authorized test mailbox receives the code and that signup completes; do not send to real users during testing.

## Registration behavior

- Email OTPs are distinct from phone OTPs, limited to six digits, ten minutes, and five atomic attempts.
- Only provider-accepted, current challenge IDs can be verified. The user password is activated atomically after verification. Missing delivery configuration or provider errors return a retryable failure; production never simulates an OTP or logs the code.
- New passwords require at least 12 Unicode code points, uppercase and lowercase letters, a decimal digit, and a symbol (user-requested composition rules). The 72 UTF-8 byte bcrypt limit is enforced without displaying technical byte-count guidance unless a password is too long. A small local common-password blocklist is retained. Existing verified passwords remain valid. Both signup and login include accessible show/hide controls. A broader compromised-password screening strategy and migration from bcrypt to a modern memory-hard hash are future improvements.
- Email addresses are normalized (trim/case) and protected by the unique database index; the duplicate race and cross-method warnings are regression-tested. The original sign-in method is recorded and enforced: password accounts cannot switch to Google and Google accounts cannot set a separate registration password. Legacy verified accounts with a password are treated as password accounts; verified accounts without one are treated as Google accounts when Google ownership is proved. An unverified pending signup cannot reserve another person’s address against verified Google ownership. Old pending email registrations need to request a fresh code. Phone verification remains independent.
- Resend cooldown and attempt cap are persisted per user. The existing process-local IP and email rate limits still need a shared/global quota before high-volume public signup.
- Independently verify actual Resend sender/domain settings and delivery during staging; automated tests use a mocked provider and disposable loopback MongoDB only.

## Local tests

```sh
cd jatri
npm ci
# Run mail transport, auth gate and all other unit tests.
npm test
# Run the real database registration tests against a disposable local MongoDB.
EMAIL_OTP_FIXTURE_MONGO=mongodb://127.0.0.1:27017/email_otp_fixture npm test -- src/lib/__tests__/emailRegistrationMongo.test.ts
npm run typecheck
```

Never use a production MongoDB URI for this test.
