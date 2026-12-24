# Fast2SMS Smart OTP for phone sign-in and linking

This release does not send live messages unless explicitly configured. Google and email sign-in continue separately. Phone OTP now uses a short-lived account/purpose-bound challenge instead of writing a pending code to a User. A phone-only account is created **only after** successful verification. Linking never deletes or merges another account; a conflict or ambiguous legacy number requires support.

## Provisioning (before promotion)

1. Register Jaatri's sender, entity and OTP template under the applicable Indian DLT requirements. See [TRAI advice to senders](https://www.trai.gov.in/advice-to-senders/). Ask Fast2SMS about current onboarding requirements and charges. Do not treat a trial as approval to send unsolicited or unrestricted OTPs.
2. In Fast2SMS, open **Smart OTP → Add OTP Template**. Connect the approved SMS template and OTP variable, with no additional variables required. Example wording to submit for approval: `Your Jaatri verification code is {#var#}. Valid for 5 minutes. Do not share it.` Match the exact approved template; the example is not an approved template.
3. Set OTP Settings to five verification attempts and at least 60 seconds between sends. Optional WhatsApp requires its own approved authentication template and number; the service's fallback may send a second billed message. Leave it unconfigured until needed.
4. Copy the API key from **Utility → API Key** and the **OTP ID** from the Smart OTP template, not the telecom Content Template ID.
5. Set the following server-only variables in Vercel's intended environment (and use separate staging vs production credentials, wallets, MongoDB and Redis where possible):

```dotenv
PHONE_OTP_ENABLED=false
FAST2SMS_API_KEY=
FAST2SMS_OTP_ID=
FAST2SMS_WHATSAPP_OTP_ID=
PHONE_OTP_DAILY_SEND_LIMIT=100
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

Never commit real secrets or expose them under `NEXT_PUBLIC_`. Existing Redis settings can be reused **within the same environment**. Use a low daily cap for the pilot; the app caps attempts, not provider charges, and provider-managed channel fallback can incur a second charge. If the provider, Redis or MongoDB is unavailable, the code fails closed rather than simulating success. Leaving `PHONE_OTP_ENABLED=false` or missing template credentials makes phone sign-in unavailable; check existing phone-only users and prepare an approved staging/prod cutover before merging. Set the flag true only when the chosen environment has approved templates, credentials, a budget and verified isolated tests.

## Behavior and safety

- Fast2SMS's verify endpoint selects the latest code for a phone rather than accepting a request ID. Jaatri supplies a cryptographically generated six-digit code to Smart OTP, stores a BCrypt hash in a dedicated collection and binds the challenge by unguessable ID, purpose, phone and account (plus account security version). It calls provider validation only after matching the local proof.
- MongoDB reserves one challenge slot per phone, atomically caps attempts and single-use completion in a transaction. A Redis script checks/increments phone/account/IP limits and a global 24-hour attempt cap together. No production dev code, account deletion, or retry on ambiguous dispatch.
- Only a verified phone gets a unique `verifiedPhoneKey`. Legacy records remain untouched; conflicting legacy identities fail closed. Review historical duplicate/noncanonical phone numbers privately before enabling, with no automated merging. Bank contact edits are stored on the bank record separately and cannot replace the verified account phone. Number changes on an already verified account require a separate secure recovery/support process.
- Routes use Smart OTP for phone auth and do not call the Baileys gateway. Other independently authorized ride-related messaging is outside this change. Deprecated unbound verification/send proxy endpoints return 410 instead of updating user state.
- User-visible queued-message response is not a delivery acknowledgment. If provider confirmation is ambiguous, request a new challenge after the cooldown. Do not log credentials, codes, or raw provider payloads; restrict provider dashboard access and review its request-log retention.

[Send API](https://www.fast2sms.com/help/smart-otp-send-otp-api/) · [Verify API](https://www.fast2sms.com/help/smart-otp-verify-otp-api/)

## Release checklist

Run typecheck, isolated MongoDB replica fixture and complete CI. Inspect the fixture's conflict, replay, timeout and send-limit cases. Verify the staging environment using an authorized test number and approved template only after obtaining the user's approval for real messages/charges. Confirm a successful SMS delivery, wrong/expired-code rejection, no account deletion, and safe blocked behavior when the budget or credentials are missing. Record delivery and actual charges privately. No customer numbers or production records are needed for synthetic tests.
