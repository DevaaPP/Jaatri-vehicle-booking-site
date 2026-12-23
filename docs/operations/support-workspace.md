# Support workspace

The support role is distinct from admin and vendor. An administrator can open
**Admin → Support staff** and grant access to a verified, dedicated ordinary
account with no prior ride history or active/pending vendor onboarding.
No default staff credentials or new environment variables are introduced.
Use a separate verified email account without a linked phone, not an existing rider or partner identity. Support accounts sign in using their original verified email method (Google or password); phone login/link is not available.

## Permissions

- Rider and partner: open a private request from **Bookings → Get support**,
  optionally linked to a ride in which they participated. Contact support also
  accepts non-ride account, payment and verification queries.
- Support: open the support dashboard, claim unassigned requests, review the
  case conversation, reply, escalate and resolve non-escalated requests.
  Staff only see a linked ride after claiming a request, and the booking must
  still be owned by that requester. No independent booking search or ability to
  read other participants' private conversations. Case and ride reads are
  audited; case updates preserve actor/time in the case history.
- Admin: oversee requests, handle escalations, return an active case to the
  pool, resolve cases, and grant/revoke support access with a reason and an audit
  record. Revocation transactionally returns the user's assigned open requests
  and removes staff access. Role changes require MongoDB transaction support
  (replica set).
- Verification: support and admins can make final decisions through the
  evidence-specific support workspace; granting or revoking staff access remains
  admin-only. Student approval requires current private evidence, an audited
  view by the deciding reviewer, and independently confirmed current enrollment
  with an institution reference. Institutional email must complete its OTP.
  Partner approval requires a current trusted provider attestation matching the
  specific vehicle and document versions, every required non-expired document,
  approved video KYC and existing verified bank status. Missing evidence blocks
  approval, not merely delays it for an admin switch. Only the exact active,
  non-rejected vehicle with confirmation can move from pending to approved.
  Bank status and unrelated vehicles are never changed.
- Support cannot use pricing, wallet adjustments, payout, coupons, safety
  incident controls or staff management. Support requests are not an emergency
  response channel; emergency options remain separate.

Do not use ticket text to transfer OTPs, payment credentials or identity scans.
No source document URLs, exact GPS coordinates, driver phone numbers, OTPs,
share tokens, or settlement details are in support ride summaries. Non-ride
categories omit pickup/drop address text.

## Release and follow-up gates

Before operating the queue with real customers, establish staff training and
an approved retention/deletion procedure, private vendor KYC evidence intake and
independent provider integration, notification/SLA escalation and a
distributed rate limit, and authenticated rider/partner/support/admin browser
acceptance checks on staging with synthetic accounts. The initial case chat
uses explicit refresh rather than real-time notifications. Lists are bounded
at 100 cases / 50 candidates per verification kind; add cursor pagination
before high-volume operation. Ensure an external emergency control-room process
and review access logging and data retention obligations. This change does not
claim regulatory compliance or grant permission to handle emergency alerts.

Authorization now checks the persisted role on every authenticated non-public API
request rather than allowing a stale ordinary JWT to bypass role separation.
This adds an indexed user-ID read to protected requests; benchmark that cost on
the synthetic load path before scaling the additional staff role. Public
unauthenticated pages and provider webhooks remain unaffected; authenticated
group joins and phone linking explicitly reject staff where applicable.

## Final verification decisions

Manual student applications require a JPEG or PNG up to 2 MB. The bytes are
stored separately in MongoDB, not in Cloudinary public assets, a public URL,
or the user document. Only current pending application evidence can be opened
through the audited staff endpoint. The evidence has a 30-day expiry and a
MongoDB TTL index for asynchronous purge. Account erasure removes the new private
evidence and enrollment record. The file is not proof of authenticity on its own:
the reviewer must independently check against the issuing institution and record
an opaque non-sensitive confirmation reference, not an ID number or document URL.
Staff decisions are transactionally audited, enforce the current application
version and use a unique active manual-enrollment claim to prevent duplicate
approvals. OTP-pending, legacy public URL, expired, cross-account and unviewed
proof cannot be approved. Reject or request fresh evidence instead.

A vendor record's legacy document statuses and owner-level URLs are not acceptable
provider evidence. A new server-only vendor attestation record is required,
bound to an exact verified vehicle ID, registration/document version, validity
window and the required checks. No applicant, admin UI or support API can write
that proof. There is no live provider writer in this release, so current
vendors without valid independently generated proof are **not approvable** in this
workspace, even if legacy flags say verified; support can reject or request
missing evidence. A future provider must authenticate and persist independent
results and bind them to each specific vehicle. No old public KYC links are
surfaced in support. The old admin bulk approval API remains a legacy path;
do not use it as a substitute for provider-backed verification. Review or
disable that legacy path before relying on independently verified eligibility.

Before enabling actual private student evidence intake, verify the hosting
region, encrypted storage/backups, TTL cleanup, least-privilege database access
and lawful retention, reviewer training and independent issuer confirmation
procedure. Synthetic fixture tests do not establish authenticity or regulatory
compliance. No external data or provider has been contacted.

## Rider and partner help centre

Both rider and partner accounts can open **Help** from the account navigation,
profile/settings, partner workspace or trip history. The customer experience
is ride-first rather than a ticket form: browse recent own rides/jobs (six per
page with a cursor), choose a role-specific issue, review contextual guidance,
and select Chat with support if it remains unresolved. General help works
without a booking. The server generates the title/category from its trusted
issue catalog; customers do not enter a ticket number or subject. A trip-specific
link is validated against that account's current booking ownership server-side.
Your conversations shows the newest 100 discussions and a copyable reference
inside each conversation. Chat is asynchronous support,
not an emergency channel or a promise of instant staff response. Requester
messages and staff replies remain private per ticket.

Automatic sync only runs in a visible, online workspace, using one recursive
timer and one single-flight request. Selected open chats refresh every 12 seconds;
lists and closed conversations every 30 seconds. A five-minute window pauses
automatic refresh until focus, visibility, network recovery or manual refresh.
The requester's combined inbox endpoint returns transcript only for its own
selected ticket and skips it when its known version is unchanged. Staff refreshes
only assigned changed conversations; the dedicated conversation endpoint never
returns a linked ride. The existing explicit case detail route remains the
audited way to access case-scoped ride summaries.

Staff actions send a best-effort opaque change hint to the requester's existing
authenticated user room, with a bounded 750ms timeout. It contains no ticket ID,
booking ID or message. The help centre listens only when the app already has a
connected socket: it does not create an extra connection or affect driver
presence. Missed hints reconcile on the bounded timer, so this is not a claim
of real-time delivery. No outbound customer SMS/email is sent by these routes.

Conversation creation uses a unique per-requester client reference (partial index)
and user chat replies use an atomic per-ticket message reference. Replaying an
identical submission after an ambiguous network failure returns the existing
ticket/message; a changed payload with the same reference is rejected. Before
deployment verify the unique index completed, stage real viewport and
authenticated multi-account acceptance checks, and test hosted gateway hints
with synthetic users. These tests do not establish production delivery latency.

The gateway additionally recognizes the support hint event before generic ride
routing, rejects any booking-room target, requires one valid user ID and emits
only the constant `{changed:true}` payload. A new gateway integration test
uses a disposable loopback MongoDB fixture, synthetic signed sessions and no
hosted endpoints. The current deployed gateway may not yet have this dedicated
branch. The web app emits only the opaque direct-user hint even through the
legacy gateway and always reconciles via bounded visible refresh if the hint is
missed; live primary gateway deployment and delivery have not been verified.

Ride-linked active conversations additionally use a partial unique MongoDB
index across requester, booking and issue key (only open/in-progress/escalated
states). Existing pre-issue cases are retained, excluded from the new partial
index and remain readable; the same issue after resolution can create a new
discussion. General topics without a trip use persistent retry IDs but are not
silently consolidated forever. Guidance links to actual settings, trip history,
wallet, policy and safety pages; no automated refund, payout, driver contact or
emergency dispatch is claimed. Emergency 112/ride safety remains separate.

## Staff operations workspace

The support overview counts only loaded, authorized records (latest 100).
Support staff see unassigned cases plus their own assigned active cases;
historical resolved details remain outside their access. Admin oversight may
see all statuses. The priority filter identifies safety-related issue topics,
not a verified emergency or an SLA. Search, category, requester, ownership and
sort filters operate within the loaded queue; no unrestricted booking search is
introduced. Verification counts are bounded to the loaded 50 partner and 50
student applications and distinguish available evidence from actual approval.

Staff may inspect an authorized case's conversation, most recent 100 activity
events and separately displayed, audited case-linked ride summary. The
conversation refresh route never fetches ride data. Internal triage reasons
(8–240 characters) for escalation, resolution or return-to-queue are appended
atomically with status transitions, protected by the current case update
version, and are **not** included in requester responses; staff actor IDs are
replaced with relative labels in the staff projection. Sending a public
explanation remains a separate chat action. Staff reply retries use a per-message
client reference without changing assignment/role authorization. When a case
leaves the staff member's scope, the conversation and ride preview are cleared.

Automatic refresh retains the existing bounded, visible-only cadence. The
evidence-specific verification gate remains unchanged; private evidence access
requires explicit audited selection, institutional OTP cannot be bypassed, and
missing trusted partner attestation blocks approval. No new admin financial or
role permissions were added.
