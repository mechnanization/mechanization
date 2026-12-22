# Open decisions

Things this codebase cannot decide for itself. Each one is flagged in the
architecture spec; this file is where they are tracked to a resolution, with
what the code currently does in the meantime.

**Four of these block handling real citizen data.** They are marked 🔴. The
system is buildable and demoable without them; it should not collect a real
person's national ID number until they are answered.

---

## 🔴 1. Legal basis and retention policy for the data collected

**Status:** unanswered. Owner: whoever is accountable for the municipality's
data handling — not an engineering decision.

This system stores, per citizen: full name, national ID or passport number,
civil record number, residency number, phone, family size, home address and
coordinates, scanned identity documents, and **refugee / displaced status**.
That last field, combined with an address, is the kind of record that causes
concrete harm to a real person if it leaks or is handed to the wrong party.

Needed before real data is collected:

- A stated legal basis for holding it, and for holding residency status
  specifically.
- A retention period, and what happens at the end of it. Right now nothing is
  ever deleted — there is no retention job, because inventing a deletion policy
  in code would be worse than the absence of one.
- Who inside the municipality may see what. `AUDITOR` and `FIELD_INSPECTOR`
  exist as roles but the split between them was chosen by this codebase, not by
  the municipality.
- What a citizen may request: correction, export, deletion. None of these
  currently have an endpoint.

**Current behaviour:** all data is retained indefinitely. Audit entries redact
identity numbers (`AuditLogEntry.redact`), so the audit trail is not a second
copy of the sensitive fields, but the primary tables hold everything.

---

## 2. OTP delivery fallback (not used: decided 2026-10-13)

**Status:** decided by the product owner on 2026-10-13 ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)): no SMS or WhatsApp
provider for now, and citizens sign in with their رقم مرجعي alone, with no code and no second
factor. What is built below stays in the code for the day a provider is chosen; the portal's
front door no longer links to it. The phone-code sign-in (`/login`) and «حسابي» (`/my-account`) were retired on 2026-11-24 (§24): both addresses redirect to «ملفّي», and the API's OTP routes stay.

SMS delivery to Lebanese networks fails or stalls often enough that a single
provider makes citizen login a coin flip — and a citizen who never receives a
code has no other way in. The v1 spec had no answer here at all.

**What is built:**

- Two delivery routes (`SMS_PROVIDER_API_KEY`, `SMS_PROVIDER_FALLBACK_API_KEY`).
  From the second resend, `OtpService` switches to the fallback route rather
  than retrying the one that just failed.
- A visible resend path with a 30s cooldown, showing the citizen that waiting is
  expected.
- ~~Production boot **fails** without both keys set (`env.schema.ts`).~~
  **Removed 2026-09-05.** The check demanded credentials for a route that
  cannot carry a message — `deliver()` throws with both keys set exactly as it
  does with neither — so all it enforced was a boot failure. Production now
  starts without them and `SmsProviderService` logs an error at boot instead.
  Restore the check in the same change that implements `deliver()`; at that
  point the keys mean something again.
- The login page tells a citizen who cannot receive a code to visit the
  municipality with their رقم مرجعي.

**What is not built:** `SmsProviderService.deliver()` throws — the actual HTTP
call cannot be written before a provider is chosen. Everything around it
(channel selection, failover, masking phone numbers in logs) is real.

**Reopened only if [§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13) is:** then which two providers, and whether a
staff-assisted registration path is needed for citizens who cannot complete OTP at all. The
counter fallback above is a workaround, not a feature.

---

## 🔴 3. Production hosting and data residency

**Status:** unanswered. Blocks launch, not development.

Candidates named in the spec: Railway, Fly.io, a VM. The deciding factor is not
price — it is whether this data may sit outside Lebanon, which is question 1's
territory.

Also unresolved by hosting choice:

- **Supabase region.** The example `DATABASE_URL` points at `ap-south-1`
  (Mumbai). That is almost certainly wrong for Lebanese citizen data and should
  be a deliberate decision, not a leftover from whichever region was clicked
  first.
- **Backups**: who takes them, where they live, and whether they inherit the
  same residency constraint. A backup in another jurisdiction is still data in
  another jurisdiction.

---

## 🔴 4. Duplicate-person tolerance

**Status:** partially decided in code; the product question is open.

v1 flagged `@@unique([phone, lastName])` as "a disambiguation aid, not a hard
identity gate". This codebase changed the key to
`@@unique([identityDocType, identityDocNumber])`, which is stricter and more
honest: a household shares a phone, so a phone was never an identity.

**What that still does not solve:** the same person can register twice under
different document types — once with a national ID, once with a passport — and
the system will see two people. Tightening further means rejecting legitimate
registrations from people whose documents genuinely differ.

**The product question:** which error is worse here — a duplicate claim, or a
displaced person turned away at the form because their paperwork does not match
what the municipality has on file? That is a policy call about fraud tolerance
versus access, and it should be made by the municipality rather than defaulted
in a schema.

---

## 5. Horizontal scaling → rate limiting **and the job schedule**

**Status:** decided, with a documented trigger.

**Two** things in this codebase assume a single long-lived backend process, not
one. Both break on the same day, and this list was missing the second until
2026-09-21.

**Rate limiting.** **Decided 2026-11-28** (audit SEC-04, U-6 in the cleanup
audit), and built ahead of the trigger below, because pm2 already reloads the
API as a cluster whose instance count nobody has read:

- `trust proxy` is `loopback`: a forwarded address is believed only from nginx
  on the same box (`APP_CONFIG.http.trustProxy`). Before, every client was
  nginx's address, so a per-address bucket was one bucket for everyone.
- The throttle counts in Redis whenever `REDIS_URL` is set
  (`RedisThrottlerStorage`), shared by every process and replica, and in each
  process's memory while it is unset or Redis is down. A count never fails a
  request.
- Staff sign-in is limited per account as well as per address
  (`APP_CONFIG.throttle.staffLoginAccount`, 10 a quarter hour), accepting that
  whoever knows a staff email can lock that person out for 15 minutes.

**Unverified, and the box's to answer:** that nginx sends `X-Forwarded-For`, and
that `REDIS_URL` is set on Lightsail (docs/security.md, Known gaps). Until both
are, the in-memory story below still describes production.

What in-memory storage costs, for the record: it is correct for one instance
and wrong the moment there are two: per-instance counters make the effective
limit N× what is configured, so staff login would allow 5×N attempts per
minute.

**The job schedule.** `ScheduleModule` registers in-process `@Cron` timers, so
every replica that boots with them is a *separate scheduler*. Two replicas is
two `RecurringBillingJob` runs at 02:00 UTC.

Worth stating precisely, because it is **not** the same severity as the
throttler: no citizen gets billed twice. `runRecurringBilling` writes through
`createMany({ skipDuplicates: true })` against the unique
`(citizenId, feeNoticeId, periodKey)` triple, which Postgres serialises as
`ON CONFLICT DO NOTHING` — the second run inserts nothing and, because the
`fee.issued` event is emitted only when `created.count > 0`, does not
double-announce either. OTP pruning is idempotent by construction.

What a second scheduler does cost is real but quieter: every run re-resolves
every notice's targets and re-assesses every citizen and building
(`assessTargets`), so N replicas is N× that load against the pooler at the same
minute, N copies of the "not assessed" warnings in the log, and N attempts at
the same rows. And the operational point stands regardless of the blast radius:
**nothing in the deployment says which process is supposed to run it.**

`SCHEDULER_ENABLED` (`env.schema.ts` → `isSchedulerEnabled`) is what decides it.
**Unset means the old behaviour — run unless `VERCEL` is set** — so the flag
changes nothing until someone sets it; that default exists so that shipping the
flag could not be the reason billing quietly stopped. It is not a safe default
for a second replica, because the second replica's environment also does not
set `VERCEL`.

**Trigger to revisit — the first time a second backend replica is deployed.**
On that day, both of these, not one:

1. Set `REDIS_URL` on every replica, to one Redis they share: the throttler
   already counts there when it is set (above, 2026-11-28).
2. Set `SCHEDULER_ENABLED=false` on every replica but one. Driving the jobs from
   an external scheduler instead would need an HTTP trigger built again: the one
   there was, `InternalCronController`, went with the Vercel runtime in DEAD-09
   (§27).

**Answered (2026-11-29, §27):** the runtime that owns the schedule is the API's
pm2 process on Lightsail. The Vercel deployment and its `crons` were deleted, and
`SCHEDULER_ENABLED` unset now means on, with no platform variable read. What the
box's `.env` sets for it is still **Unverified** (docs/gotchas.md, "Every process
owns the schedule unless told otherwise").

---

## 6. Tenant count → migration strategy

**Status:** decided, with a documented trigger.

Schema-per-tenant means every migration runs once per municipality
(`pnpm tenant:migrate-all`). At tens of tenants this is a loop and a non-issue.

**Trigger to revisit:** low hundreds of tenants, or a migration that takes long
enough that the loop becomes a deployment window problem. Not before — the
isolation guarantee is worth this cost at the expected scale.

---

## 7. Wizard field spec

**Status:** derived, needs confirmation.

The architecture doc references a companion `wizard-architecture-spec.md` as the
field and validation source of truth for the 7-step wizard. That document was
not available. The wizard was instead derived from:

- the Zod schemas in `packages/shared-schemas` (which already encoded the
  occupancy and property-type conditional axes as discriminated unions), and
- the `Albazourieh` reference implementation's `CitizenWizardForm.tsx`.

**Assumptions made, worth checking against the real spec:**

- Step order: personal → contact → properties → locations → documents → review →
  declaration. Properties span steps 3–4, matching the "Steps 3–4" comment in
  `property.schema.ts`.
- `صفة الإقامة` describes the person, never the property, and only *suggests* a
  property type (`SUGGESTED_PROPERTY_TYPE`) — it never gates one.
- Required proof follows occupancy: `RENTAL_CONTRACT` for a tenant,
  `OWNERSHIP_PROOF` for an owner, and **nothing for a شاغل بتسامح** — no بدل is
  paid so there is no عقد إيجار, and the سند الملكية names the owner, who is
  not the person filing. `requiredProofDocument` returns null for that case
  rather than demanding a paper that does not exist. Worth confirming with the
  municipality that a card with no attachment is acceptable there.
- Location is optional on every property.

---

## 8. Credential rotation

**Status:** action required now.

The project brief contained what appear to be live credentials in plain text: a
Supabase database password and a JWT secret. Anything pasted into a chat, a
ticket, or a shared document must be treated as disclosed.

**Rotate before any real use:** the Supabase database password, the service-role
key, and `JWT_SECRET`. Rotating `JWT_SECRET` invalidates all existing sessions,
which is harmless now and disruptive later — so do it now.

That still holds with staff refresh tokens, and covers them too: the hash each
refresh token is stored under and the name of its cookie are both keyed off
`JWT_SECRET`, so after a rotation no stored token matches and every staff
member, «تذكّرني» included, signs in again. There is no separate refresh secret
to rotate or to forget.

No real secret is committed to this repository; `apps/backend/.env.example`
contains placeholders only.

---

## 9. Who is accountable for a «يتطلب مراجعة» record, and by when

**Status:** unanswered. Owner: the municipality, not engineering.

A field officer may now register a citizen with named fields left
«غير مؤكَّد / بانتظار المعلومة», each with a written reason. That was the only
honest alternative to the two things the form used to force: invent a value, or
do not register the person. What it does not decide is what happens next.

Needed from the municipality:

- **Who owns the queue.** A record filed with three unestablished fields sits in
  «يتطلب مراجعة» until someone opens it and fills them in. Nothing currently
  assigns that to a person or a desk, so on present behaviour it is whoever
  notices.
- **How long is too long.** There is no deadline, no escalation and no reminder.
  A parcel number missing for a week is a normal afternoon's work; missing for a
  year is a register that has quietly stopped being accurate about that
  household — and the two look identical on screen today.
- **Whether an incomplete record may be billed.** It is billable now: the
  citizen is registered from the moment the row exists, and the fee engine does
  not read this status. That is deliberate — a household should not escape
  رسوم because a clerk could not reach their landlord — but a fee notice for a
  property with no رقم العقار is a document somebody has to be able to defend.
- **What may never be flagged.** The code fixes a minimum
  (`NON_FLAGGABLE_FIELDS`: the name, the nationality question, and the two
  property discriminators) on structural grounds — a record with no name cannot
  be found again, and the rest of the form branches on the others. Whether the
  municipality wants the identity document on that list too is a policy call
  this codebase should not make on its own.

**Current behaviour:** flagged records are stored, billable, searchable, and
counted on the registry's «يتطلب مراجعة» filter with the number of fields still
open. Each flag keeps the officer's reason verbatim, and filling a field in is
what clears it — there is no separate "resolve" action to forget to perform.
Nothing expires, nothing escalates, and nobody is notified.

---

## 🔴 10. A رقم العقار the cadastre has never heard of

**Status:** the code has stopped refusing these. Whether that is where the line
belongs is the municipality's call.

Until now a property number absent from the imported cadastre was rejected
outright, on the reasoning that it could only be a typo. That reasoning held at
a counter and broke completely in the field: a record filed with no signal is
validated in the browser, queued, and promised to the officer as sent — and
then refused hours later on sync, in a settlement nobody is going back to, over
a number the officer read off the deed in front of them. The register was
losing whole households to a check meant to catch a mistyped digit.

The number is now kept as read. The record is stored, the parcel is annotated
«بانتظار التحقق» with the reason attached, and the whole record lands in the
same «يتطلب مراجعة» queue as any other open question. Nothing is guessed at and
nothing is discarded; the typo is caught by the person who was always going to
have to catch it, with the household's data in front of them instead of a
blank. The annotation is re-derived on every save, so a record held only because
its parcel was missing clears itself the first time anyone saves it after the
survey office imports that parcel.

Needed from the municipality:

- **Whether an unverified parcel may be billed.** Same question as §9 and the
  same current answer — yes, it is billable from the moment the row exists —
  but sharper here, because the fee notice would carry a رقم العقار the
  municipality's own registry does not contain. That is a document somebody has
  to be able to defend at a counter.
- **How stale a cadastre is allowed to get.** This change moves the cost of an
  out-of-date cadastre from the officer (whose record was refused) to the
  reviewer (whose queue now grows). That is the right direction, and it stops
  being right if the survey office's export is a year behind and the queue is
  mostly parcels that do exist.
- **Whether a bulk import should behave the same way.** It now does: a
  spreadsheet row with an unknown parcel used to fail the row and is now
  imported as «يتطلب مراجعة». For a municipality's existing paper register —
  the case imports exist for — keeping the data and flagging it is almost
  certainly right, but it is a change in what a clerk sees after an upload.

**Current behaviour:** submission and edit both report rather than refuse. A
municipality with no cadastre imported is unaffected — there is nothing to
check against, so nothing is annotated. Only the server may raise this
annotation; one sent by a browser is discarded and recomputed, so a phone that
queued a record days ago cannot replay a verdict the cadastre has since
outgrown.

---

## 🔴 11. Whether a fee is charged per citizen or per unit

**Status:** the code can now do either. Which one applies, and to which fees, is
a council decision with a legal basis behind it — not a deploy.

The register could always record that a citizen holds six shops. The biller
could not read it. A notice's `amount` *was* the invoice, and the only question
ever asked of a citizen's holdings was a boolean — do they have at least one of
these — so six shops and one shop were billed identically. That was never a
policy anyone chose; it was the shape of the code.

A notice now carries a **basis**. `FLAT` is the old behaviour and the default,
so every notice already issued keeps charging exactly what it charged, and this
change alters nobody's bill until someone deliberately issues a notice on one of
the other two: `PER_UNIT` (rate × units held) or `PER_AREA` (rate × total m²).
Each invoice stores the breakdown it was computed from, so the number can be
defended at the counter against the register as it stood the day the bill was
raised.

Needed from the municipality:

- **Which fees move, and on what authority.** Moving رسم المحلات to `PER_UNIT`
  multiplies what some residents owe. That needs the by-law it rests on named
  before it is switched on, and residents told before the first notice lands.
- **A dry run first.** Before switching a live recurring notice, issue it once
  and read the assessment: the system reports who would be billed what. A
  municipality should see the distribution — especially the largest bills —
  before residents do.
- **What happens to unsurveyed buildings.** A مبنى whose units were never
  surveyed cannot be assessed per unit, and the code **refuses to guess**
  rather than counting it as zero: counted as zero, the largest building in the
  municipality would pay nothing, and the schedule of fees would be most
  generous to exactly the properties worth the most. Those citizens are named
  in the issue result and left unbilled. Somebody has to own chasing that
  survey, which is the same unanswered question as §9.
- **Whether area data is good enough to bill on.** `PER_AREA` is only as honest
  as the areas in the register. A unit with no recorded area is refused rather
  than defaulted, but a *wrong* area bills wrongly and looks fine.

**Current behaviour:** basis defaults to `FLAT` everywhere, including for every
existing notice. Recurring notices re-assess each period, so a citizen who
registers two more shops is billed for them next month and one who sells a
building stops paying for it. One invoice per citizen per period regardless of
basis — never one per unit — because the settlement, receipt, Whish and
collector flows all key on a single payment row, and a citizen at a counter
should get one bill that can explain itself rather than six that cannot.

---

**Per roof (decided 2026-10-17, D28).** Under a `PER_UNIT` notice a unit counts
in roofs: a flat on two levels (a «دوبلكس») counts the municipality's factor —
1.8 by default, where two separate flats stacked on each other count 2 — kept in
Settings › المالية as a table per level count; a level count with no factor is not
billed until one is set. A house counts one full roof per storey. `PER_AREA` and
`FLAT` are unaffected. See docs/building-census-plan.md §15.

## 🔴 12. Who bears each fee — الرسم على الشاغل أم على المالك

**Status:** the register can now say who occupies each unit, and each notice
says whether it falls on the occupant or the owner. Which of the two applies to
which fee is a council decision with a legal basis behind it — the same bar as
§11, for the same reason.

Lebanese practice has always distinguished الشاغل — the person occupying a
property, who owes the القيمة التأجيرية and رسم النظافة — from a شاغر unit,
which has no occupant and is conventionally relieved of those fees while
remaining liable for the foundational ones (أرصفة, مجاري). The register could
express neither: occupancy was OWNER or TENANT, so a شاغل بتسامح was filed as a
tenant, and a unit had no state at all, so a landlord's empty third floor and
his occupied second were identical rows.

Two columns now carry it. `PropertyEntry.unitStatus` (مشغولة من المالك / مؤجرة
/ شاغرة / قيد الإنجاز) records what each unit is, per unit; `FeeNotice.bearer`
records who owes the fee, per notice.

**The bearer is the question, and vacancy is one of its answers.** This started
as a boolean — "does this notice charge empty units?" — and that was a symptom
mistaken for the disease. It could not reach the other half of the same
problem: a مبنى is filed once by its owner and again, flat by flat, by each
tenant, so under a per-unit notice the same apartment was charged twice, to two
people. No municipality would choose that; it survived only because nothing
could tell an owner's own home from an owner's let flat. Both halves fall out
of one fact:

- **`OCCUPANT`** — رسم النظافة, القيمة التأجيرية. An owner pays for what they
  live in, a مستأجر and a شاغل بتسامح for what they occupy, a let flat is
  billed to its tenant alone, and an empty or unfinished unit to nobody.
- **`OWNER`** — الأرصفة, المجاري, and the rest of الرسوم التأسيسية. The deed
  holder pays for everything they own, occupied or not; tenants owe none of it.

There is deliberately no third value meaning "charge everyone holding it". That
was the old behaviour, and it is double taxation of one unit rather than a
policy anyone would adopt.

Needed from the municipality:

- **Which bearer each fee carries, and under which article.** This is now a
  required choice on every non-flat notice rather than a default someone can
  arrive at without meaning to, and it is the one decision that determines both
  who is billed and which units are exempt.
- **Whether قيد الإنجاز should be separable from شاغرة.** An occupant-borne fee
  exempts both, since nobody is in either. An owner-borne fee charges both,
  since both are owned. A council wanting to relieve construction from an
  owner-borne fee has no way to say so today; that would be a second flag, not
  a deep change.
- **Who re-checks a unit's status, and how often.** This is the sharp edge and
  it has no technical answer. A flat marked شاغرة in March and let in April
  keeps billing as exempt in December, because recurring notices re-assess
  against whatever the register currently says. Unlike an unsurveyed building —
  which refuses to be billed and names itself — a stale status looks like a
  complete record. Same unanswered question as §9, arriving on a field that
  costs money.

**Deliberate asymmetries, so they are not read as oversights:**

- **A unit nobody marked is charged.** Null means "not asked", never "empty".
  This is also what makes `OCCUPANT` safe as the default: on a register with no
  حالة الوحدة recorded anywhere, every unit reads as occupied by its owner, so
  the owner is billed for all of them and each tenant for their own — exactly
  the arithmetic that came before any of this existed. The double-charge
  corrects itself only as landlords actually mark units مؤجرة, which is the one
  mechanism that does not require guessing on their behalf.
- **The field is optional everywhere.** A required four-way choice on all twenty
  flats of a building is answered by thumb, not by looking — and a guessed
  exemption is worse than no exemption. The units editor offers a "set all"
  control instead, so the common case is one tap and the officer is left with
  the units that actually differ.
- **Only an owner is asked.** A مستأجر or a شاغل بتسامح *is* the occupant of
  what they are filing. `PropertyEntry.normalise` strips a status from any
  non-owner card, because a «شاغرة» left behind by an occupancy change would
  claim the filer does not live there — and could exempt them from a fee they
  owe.
- **Units left out are counted, not merely omitted.** Every invoice stores
  `excludedUnitCount` and the issue result reports the total. Revenue absent by
  design is still revenue absent, and it has to be a number somebody can take
  to the council rather than a difference nobody can see.
- **FLAT ignores the bearer entirely.** A flat notice never asks the register
  what anyone holds, so there is no unit for a bearer rule to include or
  exclude. The consequence is that "a flat annual charge on property owners"
  is not currently expressible; say so if it is wanted.

**Still not solved by any of this:** a vacant unit whose owner never registered
is invisible, because the register is keyed to citizens and a property card
only exists under one. This records the vacancies of people the municipality
already knows about; it is not a vacancy census.

---

## 13. Whether a confirmed owner link may be billed

**Status: decided 2026-09-11 — yes, a confirmed link puts the structure on the
owner's file, and the file is what bills.** The reasoning and the remaining
exposure are below; the council question that is *not* settled by it is the last
bullet.

`PropertyEntry.landlordPhone` has been collected since the first migration and
compared against nothing. A tenant's file named their owner and gave a number
for them, and the register could not tell you whether that number belonged to a
citizen it had registered. الأرصفة and المجاري fall on the deed holder
(`FeeNotice.bearer = 'OWNER'`), so an owner the register could not recognise was
an owner nobody billed — with no row anywhere saying how much was going
uncollected, or on how many units.

**What is built:**

- `landlordCitizenId` on `PropertyEntry` — the owner named here *is* this
  registered citizen. Written only by `LandlordLinkService.confirm`, which is
  only reachable from a screen where a person said yes.
- `landlordLinkDismissedAt` — and this one was ruled out. The two are the only
  stored state, because the *match* is derived (any card whose `landlordPhone`
  equals some citizen's `phone` or `whatsapp`) and only a human's answers are
  not.
- The question asked twice: inline in the form while the officer is still with
  the tenant, and from «روابط المالكين» for the ones nobody answered.
- Confirming records an `OWNER` occupancy on every canonical unit the card
  names, so the matrix shows them.

**Why nothing links itself.** A phone is not an identity in this schema and says
so in its own comment — `User` is unique on the identity document *because* «a
household commonly shares one phone». A father and son on one line are one
number and two people. `confirm` additionally re-checks that the number actually
belongs to the citizen being named, so a request pairing an arbitrary citizen
with an arbitrary card is refused rather than recorded as a confirmed match.

**What a confirmed link does, as decided.** It mints a property card on the
owner's own registration where they had filed none on that structure. This was
initially withheld on the grounds that `PropertyEntry` is the citizen's record of
what *they filed*, and minting one asserts something on their behalf. That
restraint was overridden deliberately, because the alternative was strictly worse
in the field: `assessCitizen` bills from property cards and `attachOccupancies`
consults occupancies only to itemise a مبنى card naming no flats of its own — so
without a card the register knew the person owned the flat, showed them on the
matrix, and billed nobody. الأرصفة and المجاري went uncollected on a unit the
municipality could name.

Two restraints keep the minted card honest, and both are load-bearing:

- **No unit rows.** The card claims the *structure*, not a list of flats nobody
  enumerated on the owner's behalf. That is also what makes it self-maintaining:
  an empty `units` array is exactly what `heldThroughOccupancy` answers for, so
  the claim tracks every flat the owner is linked to — now and after the next
  tenant — instead of freezing at whatever one tenancy happened to name.
- **An existing card is never touched.** If the owner already filed for this
  building, that is their own account of what they hold. Topping up an *itemised*
  card would also silently change how it is billed: an itemised card stops
  consuming the occupancy list, so adding the flats from a single tenancy could
  *reduce* what the owner is charged.

A منزل is the one shape that carries a حالة: it bills its single unit from its
own columns, so the card states «مؤجرة» / «مشغولة بتسامح» — otherwise `bearsFee`
reads the null as "nobody was asked" and charges the owner the occupancy fee
their tenant is already paying. A `TENT_SHELTER` gets no card at all, because
`branchFieldsOnly` would drop its link on the first edit and leave a holding
attached to nothing.

Needed from the municipality:

- **Whether a third party's statement may raise a bill. This is the one still
  open, and it is now live rather than hypothetical.** Confirming says a tenant
  named this person and a clerk recognised them. It is not a deed. A notice for
  الأرصفة now *can* rest on it, and that notice is a document somebody has to
  defend at a counter against an owner who never declared the property — a
  different conversation from one resting on a card they filed themselves. If the
  council's answer is no, the remedy is not to unpick the link: it is to keep
  owner-borne notices off these cards until the owner confirms, which the register
  can express and nothing currently asks it to.
- **What the owner is told, and when.** Nobody is currently notified that they
  have been recorded as owning something on somebody else's say-so. If this
  becomes billable, being told by the invoice is the wrong way to find out.
- **Whether confirming should prompt a declaration instead.** The cleaner path
  may be that a link opens a task — "ask this owner to file their holdings" —
  rather than being treated as the filing. That keeps the invariant and gets
  better data, at the cost of another visit.

**Current behaviour:** a confirmed link writes the `landlordCitizenId`, an
`OWNER` occupancy on each canonical unit the tenant's card names, and — where the
owner had filed nothing on that structure — a property card on their file. No
existing invoice changes, and recurring notices re-assess each period, so a link
confirmed today is picked up at the next assessment rather than backdated.

`unbilledOwnedUnits` still counts what remains recorded and unbilled: an owner
whose only card on the building was filed as a مستأجر, a `TENT_SHELTER` that
cannot carry the link, a citizen with no registration to hang a card on.
«روابط المالكين» prints it above the queue. Revenue absent by design is still
revenue absent, and it has to be a number somebody can take to the council rather
than a difference nobody can see.

---

## 🔴 14. What proves a returned record was actually corrected

**Status:** open. The code does what it can and says so; the rest needs a
decision about the vocabulary.

Returning a record flags one or more `REVIEW_FIELD` values — `NAME`,
`MOTHER_NAME`, `PHONE`, `HOUSEHOLD`, `RESIDENCE`, `PROPERTY`, `OCCUPANCY_ROLE`,
`UNIT_LINK`, `AREA`, `UNIT_STATUS`, `LANDLORD`, `DUPLICATE`, `OTHER` — and a
sentence of prose. Any subsequent save by anyone used to close every open return
on the record, without looking at either.

Two halves, and only one of them is decidable in code:

**Fixed.** A return naming a flag that is *checkable against a column* now stays
open while that column is still empty. `MOTHER_NAME` and `PHONE` are the two —
both nullable, both gaps an officer is asked to fill. «اسم الأم ناقص» is no
longer answered by a save that corrected a phone number.

**Open.** The rest of the vocabulary is categorical, not a set of record paths.
`PROPERTY` covers an entire card; `OTHER` covers whatever the reviewer typed.
Nothing mechanical can show that a save addressed «العنوان على الشارع الخطأ», so
those flags keep the old behaviour — the first save closes them. That is a
known, deliberate gap, left visible rather than papered over with a check that
would look like verification and would not be one.

The choice is between:

1. **Leave it.** A reviewer's return is a conversation, and the officer saving
   the record is the reply. Cheap, and wrong whenever the officer saved for an
   unrelated reason.
2. **Narrow the vocabulary** so every flag names something checkable, and let
   `OTHER` never auto-close — the reviewer closes it by hand. More honest, more
   clicks, and it needs the field list re-cut with the people who use it.
3. **Compare the saved payload to the flagged areas.** Needs `citizen.changed`
   to carry which areas a save touched, which it does not today: the payload
   carries an `after` summary, not a diff.

**Also recorded here:** who closed it. The «إكمال السجل» dialog saves through
`updateCitizen` like any other edit, so a reviewer filling a gap themselves
triggered the auto-close under their own id and the record read as
`RECORD_CORRECTED` — "the officer went back and fixed it", when nobody did. The
announcement now carries `resolvedByReviewer`, the flags it closed, and what it
left open. That does not decide the question above; it stops the trail being
misleading while it is open.

---

## 🔴 15. An orphaned Whish checkout

**Status:** open; deferred with online payment ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13), 2026-10-13), and to be decided
before it resumes.

`startWhishCheckout` creates a checkout at the provider, then marks the invoice
`PENDING_REVIEW`. Those are two steps with a network round-trip between them,
and the invoice can be settled at the counter in the gap.

That write is now conditional — it carries the status it was quoted against — so
a counter settlement can no longer be silently dragged back to `PENDING_REVIEW`
with the cash already in the drawer. The citizen gets a refusal and is asked to
refresh.

What that leaves is a live checkout at the provider that no row references. If
the citizen was already redirected and pays it, the success callback arrives
with a reference no invoice carries, is logged as an unknown reference, and **the
money is not banked**. The race is not new; the fix converted a silent
corruption into a visible orphan, which is the better failure but not a
resolved one.

Three ways to close it, and the choice is the municipality's:

1. **Accept the orphan.** Smallest change. It becomes a manual reconciliation
   case, which needs somebody to own it and a way to spot it.
2. **Reserve the invoice before calling the provider,** rolling back to `UNPAID`
   if the provider call fails. Closes the orphan; leaves a stuck
   `PENDING_REVIEW` if the process dies between the two.
3. **Cancel the checkout at the provider on refusal.** Correct, and needs a
   `WhishGateway` method that does not exist today.

None of this can happen while online payment is paused ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13), 2026-10-13):
`startWhishCheckout` is refused before the provider is called, and `postCheckout` is still
unwritten (it throws in live mode). Decide before online payment resumes: after the first live
checkout it stops being cheap.

---

## 16. The head's account, habitability, the fee hold and archiving (decided 2026-10-05)

**Status:** decided by the product owner on 2026-10-05, in the review of
`PR #88`; built on `fix/pr88-review`.

1. **«مشاهد فقط» (`VIEWER`) is the municipality head's account.** It reads the
   dashboard, the reports and the register with its citizens' data, and does
   nothing else.
2. **An automatic fee hold** on any unit read «غير صالحة للسكن», until a
   re-inspection reads it habitable.
3. **A citizen file is never hard-deleted.** It is archived, with a written
   reason and who asked for it.
4. **The UN-Habitat scale stays verbatim**, and habitability is a separate
   yes/no answer, prefilled where the level decides it (a collapse is never
   habitable).

What the code chose inside those decisions, for the owner to confirm or undo:

- **The hold covers the fees the occupant bears**: the rental-value fee and the
  annual maintenance fee, which Law 60/1988 (Art. 11, Art. 79) ties to actual
  occupancy. A fee the owner bears follows the deed and is still charged.
- **Nothing is back-billed.** The hold is recomputed on every daily run, so a
  unit read habitable again is charged from the next run: for the period in
  progress when the citizen has no bill for it yet, otherwise from the next
  period; periods already billed without it stay uncharged. A one-off fee has no next
  period: a held unit is not charged it unless a clerk issues it an individual
  fee after the re-inspection, which the issue toast says.
- **A reading that judged nothing leaves the hold standing.** A later «غير مصنّف»
  reading with no habitability answer — a satellite pass, say — does not end a
  hold a field visit started; only a reading that answers does.
- **Older readings count.** A reading from before the question, at collapse or
  evacuation, is read as uninhabitable from the day this deploys, so units
  already recorded that way stop being charged occupant-borne fees from the
  next issuance. Their number on production was not counted (no access during
  the change). Before the release, count the readings that can do it on each
  tenant, by target: `SELECT ("unitId" IS NULL) AS whole_building, count(*)
  FROM damage_assessments WHERE level IN ('TOTAL_COLLAPSE', 'UNSAFE_EVACUATE')
  AND habitable IS NULL GROUP BY 1`. It counts readings, not units: a
  whole-building reading holds every flat in that building, and a later reading
  that answers releases one, so it bounds the impact in neither direction —
  read the whole-building rows building by building.
- **The head's account is never shown a رقم مرجعي.** The reference is a sign-in
  credential, not citizen data, so it is masked for that role in every response,
  and its searches leave the reference out, so typing one finds nobody. It also
  cannot export the register or read the activity log (`AuditController`); it
  does read each file's own «سجل التعديلات», which shows changes, not views.
- **The archive adds no column.** It is `isActive = false`, with the reason and
  the requester on the Tier 1 audit row; the archive dialog stays with the roles
  that edit the register screen today, which leaves out «جابي».

## 17. Questions the 2026-10-05 review left open

### 17.1 How a citizen with no phone of their own pays online

**What the code does:** «لا يملك رقم هاتف» is a complete record (0069). Such a
citizen opens their page with the reference number alone
(`POST citizen/reference/open`). The payments portal asks for the reference
*and* the phone on file (`loginByReference`), and the code sent to a phone looks
up the citizen's own number (`verifyOtp`), so neither works for them. «رقم
للتواصل» is never accepted in place of their phone: it is somebody else's
number, and accepting it would make a relative's phone a credential for this
file.

**Options:**

1. **Accept it.** They pay at the counter or to a collector, as they would
   without a phone today.
2. **Let the reference-only session pay.** It already reads the bills; paying
   is a smaller step than reading, but widens what a guessed reference can do
   ([docs/security.md](security.md#known-gaps)).
3. **A counter-issued one-time code** for the family, handed over in person.

**While online payment is paused** ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13), 2026-10-13) no citizen pays online through a
checkout, with a phone or without. One remote way stays: the report of a transfer made in the
citizen's own Whish app («أبلغ عن الدفع»), which §21 keeps. `/payments` and `declare` admit any
citizen session, the reference-only one included, and «ملفّي» now links there, so option 2 is in
effect for that report. Whether a reference-only session may report a transfer stays open here.

### 17.2 Whether the head's account sees scanned identity documents

Decision 1 says the head "can view citizens and their data". The scans
(`GET documents/:id/url`) were withheld from «مشاهد فقط» in `PR #88` and still
are: the role sees which documents a file holds, not the documents. Whether
"their data" includes the scans is the owner's call. Opening them is one role
added to the documents routes, and every view is already audited
(`document.viewed`).

### 17.3 Whether «المحاسب» sees «بانتظار إعادة الكشف»

The accountant issues fees and reads how many units the hold kept off a notice,
but the re-inspection list is a census worklist (`CENSUS_WORKLIST_ROLES`) and
does not admit the role. The issue summary therefore names no page to go to.
Adding the role to the read is small; whether billing staff should read census
work is a question of who does what in the office.

### 17.4 Whether the head's account exports the building census

«تصدير CSV» on «سجل المباني» builds the file in the browser from the same read
as the table (`buildings/page.tsx` `exportCsv`), so every role that opens the
page has it, «مشاهد فقط» included. It carries no citizen: codes, parcels,
sectors, structure and damage, coordinates, and the officers' free-text notes.
The register's own export (citizens, `REGISTER_EXPORT_ROLES`) was taken from the
head's account in `PR #88`. Whether "does nothing else" also means no building
export, or only no register export, is the owner's call; hiding the button for
the role is one allow-list in `lib/staff-roles.ts`.

## 18. The treasury’s controls (decided 2026-10-09)

**Status:** decided on the PR #104 review, from the municipal accounting decree
(Decree 5595/1982, read in its consolidated text) and municipal cash-handling
practice; D6, D7, D9 and the receipt's paper size by the owner on 2026-10-10. Each one
is written up, with its grounds, in
[finance.md §13.1c](finance.md), and pinned by
`treasury-controls.integration.spec.ts`.

- **D1, a refund after a handover:** it comes out of the collector’s custody only
  while that still holds all of it; otherwise it comes out of the safe. A collector
  pays nothing out (art. 93).
- **D2, a payment dated before go-live:** only a finance role may record one once the
  treasury is live, and the audit row says no wallet was credited.
- **D3, the payment order:** an accountant’s expense waits for the manager’s order
  (art. 28, 33). Urgent payments are paid first and regularised after (art. 35). The
  manager records the order the head signs on paper; the head’s own account stays
  «مشاهد فقط» (decision 16).
- **D4, stage 5 before activation:** not required with D3 in place. Until it shipped, the
  one-day statement was the daily register (art. 101), printed, counted and signed. Stage 5
  was built on 2026-10-10 (PR #106): the day is counted and closed in the system, and
  «تقرير الصندوق اليومي» is the register ([finance.md §7](finance.md)).
- **D5, the go-live day:** live, for payments, expenses and income alike. Whatever was
  taken before the opening count is entered before activation; a document dated that
  day is never placed before the opening entry.
- **D6, a ceiling on the urgent path (decided 2026-10-10):** a per-voucher ceiling per
  currency (LBP, USD), set by the manager in الإعدادات. An accountant's urgent payment
  above it is refused (`EXPENSE_URGENT_OVER_CEILING`) and goes to the manager as a
  request. Unset means no ceiling, which is where every municipality starts. Art. 35
  covers salaries, routine petty spending and genuinely urgent spending; the ceiling
  keeps a large purchase on the order path. Salaries are not held to it.
- **D7, a salary paid by the accountant (decided 2026-10-10):** art. 35 names salaries,
  so the accountant's «صرف راتب / أجر» is paid at once on the urgent path, with the
  reason «راتب — يُدفع قبل الحوالة (المادة 35)» written by the server, and waits for
  the manager's regularisation. The manager's payout is the order itself.
- **D8, an accountant's own salary (2026-10-10):** refused (`SALARY_SELF_PAYOUT`); the
  manager records it, or it goes to him as a request.
- **D9, an inspector's commission (decided by the owner, 2026-10-10):** paid like a salary.
  Art. 35 names salaries and wages («الرواتب والأجور»), so the manager's «صرف عمولة» is the
  order, and the accountant's is paid at once on the urgent path with the reason «عمولة مسح
  ميداني — تُدفع قبل الحوالة (المادة 35)» written by the server, waits for the manager's
  regularisation, and is not held to the urgent ceiling. He cannot pay his own commission
  (`COMMISSION_SELF_PAYOUT`), and before go-live, when a payout is a figure with no voucher to
  regularise, it stays the manager's. This settles the question PR #109 raised on 2026-10-10
  ([finance.md §5.6](finance.md)).
- **The printed receipt (decided 2026-10-10):** A5, scaled in print to fit one sheet,
  rather than running over two or moving to another paper size. The frontend
  implements it ([ui-ux-standards.md](ui-ux-standards.md), the printing entry).

**Still open:**

- **How large a salary or a commission may an accountant pay before the order?** Both are
  exempt from the urgent ceiling (D7, D9), so the only bounds are the wallet and, for a
  commission, what the inspector is owed. The manager sees each one in the regularisation
  queue, after the cash has left. **Undecided:** a ceiling of their own, or none.
- **A commission paid on another day, once live.** «صرف عمولة» is dated today, and the expense
  form may not file under «تعويضات المسح والجباية» (a commission paid there left the inspector
  owed what he was paid). So a commission handed over yesterday has no road into the system
  today. **Undecided:** a back-dated payout with a reason, as the expense form has, or none.
- **Whether the accountant sees what an inspector is owed.** He may pay a commission (D9), but
  the inspector's profile, which carries the figure, also lists the citizens the inspector
  registered, and stays the manager's and the inspector's own. So the accountant pays through
  the API with no screen and no figure, and the refusal names none. **Undecided:** a narrow
  read of the owed figure for him (and the dialog on a screen he opens), or the manager keeps
  paying commissions himself.
- **Which settings the accountant may change.** The settings route admits him for every field
  except the urgent ceilings, including the official exchange rate ([security.md](security.md)
  gaps). **Undecided.**
- **A transfer's fee and the payment order (PR #111 review, 2026-10-10).** A bank or Whish fee
  is taken by the provider as the money moves, so it cannot wait for the order. Until decided,
  the code applies D3 as to any voucher: the manager's transfer is the order of its fee, and an
  accountant's fee is paid at once on the urgent path with the server's reason «رسوم تحويل —
  تُدفع مع المناقلة (المادة 35)» (`TRANSFER_FEE_URGENT_REASON`), waits for regularisation, and is
  **held to the urgent ceiling**: a fee above it refuses the whole transfer, which the manager
  then records. **Undecided:** whether a fee is exempt from the ceiling like a salary (D7), held
  to it as now, or needs no regularisation at all because the transfer is the act.
- **Who may clear the review of an exchange the manager booked himself (PR #111 review,
  2026-10-10).** The review is `TREASURY_REVIEW_ROLES` (the auditor and the manager), so the
  manager can approve the review of his own exchange — the self-check D8 and
  `CUSTODY_SELF_RECEIPT` refuse elsewhere. Refusing it would leave a municipality with no auditor
  account unable to clear any of the manager's flagged exchanges. **Undecided:** refuse a
  self-review (`TRANSFER_SELF_REVIEW`), or allow it and let the audit row show who reviewed whom.

- Whether each municipality wants the head’s signature reflected through the
  manager’s account, or a role of its own.
- Petty-cash advances (art. 37–42).
- How a backup should carry an append-only ledger ([database.md](database.md),
  **Undecided**).

---

## 19. Settling several bills at once: what the PR #112 review left open (2026-10-10)

What the code does now ([finance.md](finance.md) §3.7):

- «تسديد الفواتير المحددة» refuses a bill waiting for review of a Whish transfer
  (`BULK_SETTLE_BILL_PENDING_REVIEW`): the screens never offer one, and a citizen can send
  a bill for review between the tick and the press. The **single** counter settle does not
  refuse it on the server: its screens hide the button, but the API takes the money, and the
  Whish callback then finds the bill PAID and records nothing for the transfer that arrived
  (`WhishCheckoutService.settleFromWhishCallback` returns `{ applied: false }` on a PAID bill).
  **Decided (the owner, 2026-10-12; [finance.md](finance.md) §13.1c, D11):** no. The single
  settle and a reversal are refused too (`PAYMENT_CLAIM_UNDER_REVIEW`) until a clerk confirms or
  rejects the claim, and a Whish success for a bill settled another way meanwhile is set aside,
  MISMATCHED, for a clerk rather than dropped.
  Online payment is paused ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)),
  so no Whish callback arrives; the refusal holds as well for a transfer the citizen declares in the
  portal («أبلغ عن الدفع»), which puts the bill under review the same way.
- A settlement row keeps the citizen who paid. A merge of two citizen files moves the bills
  to the file kept, but `payment_settlements` is append-only, so the consolidated receipt
  still names the file merged away, and a retry of that press after the merge is refused as
  another act. **Undecided:** is that the receipt as issued (keep it), or should a merge
  carry settlements over (which needs an exception to the append-only trigger)?

---

## 20. Municipal requests and certificates (decided 2026-10-12 and 2026-10-13)

The plan is [municipal-requests-plan.md](municipal-requests-plan.md) §2, which gives each
question's reason. D8 was the user's answer (2026-10-12). On 2026-10-13 the user approved in
advance the plan's recommended option for every other question, so each is recorded here as
decided; a later answer from the municipality overrides it and is recorded here the same way.

- **D8 — both channels from the first release.** Citizens submit online through the portal, and
  staff file at the counter for a citizen who is present. One request, one bill and one queue
  either way; the request records its channel and, at the counter, the clerk. While online
  payment is paused ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)), the fee of a request filed online is paid at the municipality.
- **D1 — fees: a per-municipality list, set by the manager, in Lebanese pounds.** Each request
  type is offered only once the manager has switched it on and set its fee
  (`request_type_settings`). No amount is written in the code. A fee of 0 is a free type: no bill,
  and the request goes straight to review. The fee is the one in force when the bill is raised, so a
  request still waiting for its fee, never billed, whose type is made free later goes to review on
  its next read (`REQUEST_FEE_WAIVED`). Pounds only for now: the portal draws every figure in
  ل.ل, and a dollar fee waits until it does not.
- **D2 — eligibility is judged by the clerk, not encoded.** The applicant declares in what
  capacity they ask (owner, tenant, heir, agent, free occupant) and attaches the papers; the clerk
  reviews them and rejects with a reason when they fall short. What the system enforces: a type
  tied to a property names one of the citizen's own cards, and an **online** request carries a
  copy of an identity paper before its fee can be paid (reference-only sign-in, kept by [§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13),
  means whoever holds the reference can act for that citizen; pickup is against the original card
  in any case).
- **D3 — what a paper certifies is written by the clerk.** Approving a request («جاهزة للاستلام»)
  requires the statement the paper will carry, printed under the letterhead with the request
  number, the citizen's name and identity number, the property and the date; no validity period is
  printed unless the clerk writes one. A **براءة ذمة** cannot be approved while anything is owed on
  the property by its own bills (`ParcelDuesService`); the check, its total and its time are kept
  on the request and the paper says «حتى تاريخ …».
- **D4 — a request names the citizen's card.** `PropertyEntry`, and optionally one unit line on it
  (`BuildingUnit`); the server checks the card is the citizen's. Required for براءة ذمة, إفادة
  إشغال, إفادة شغور, تسجيل عقد إيجار, ترميم and لافتة; optional for إفادة سكن and طلب عام.
- **D5 — no automatic refund.** A paid request can be rejected; the fee stays recorded and the
  request says it was paid, so the accountant can decide; any refund goes through the treasury's
  existing expense flow. No money moves on its own.
- **D6 — identity copies: staff readers only, kept with the request.** Attachments open (a signed
  URL, every view audited) to the request readers — the manager, the administrative officer, the
  accountant and the auditor — never to «مشاهد فقط» and never back to the portal, which lists their
  type and date only. They are kept as long as the request; deletion waits for §1.
- **D7 — the QR code holds the request number only.** No public verification page.
- **D9 — notifications are not built, and none are planned for now** (confirmed by the product
  owner on 2026-10-13, [§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13): no SMS or WhatsApp provider). The portal shows each request's
  status. Phase 5 waits until a provider is chosen.
- **D10 — cancelling, expiry, duplicates.** The citizen (online) or the clerk may cancel a request
  while no bill has been raised for it, a free one in review included, until the office approves or
  rejects it (decided 2026-12-12; `0137`, `canCancelRequest`). The fee's bill is raised when the citizen goes to pay
  («تحصيل الرسم» at the counter; online «ادفع الآن» once online payment reopens, [§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)),
  not when the request is filed. Once a bill exists the request is paid or waits — unless the
  manager cancels that bill («إلغاء الفاتورة», only on a bill nothing was paid on, finance audit B3):
  the request waiting on it is then cancelled with it, in the same transaction, so the citizen can
  file it again (decided 2026-10-13; `0094` lets a request be cancelled once its bill is). Nothing
  expires on its own. One open request per citizen, type and card (a partial unique index); a
  cancelled, rejected or completed request frees its place.

---

## 21. Online payment, citizen sign-in and notifications (decided 2026-10-13)

**Status:** decided by the product owner on 2026-10-13.

1. **Online payment through Whish is paused** until Whish gives the municipality its API.
   Citizens pay at the municipality's cash office or to a collector.
   - **What the code does.** `WhishCheckoutService.startWhishCheckout` and a citizen's own request bill
     (`POST requests/mine/:id/bill`) answer `ONLINE_PAYMENT_UNAVAILABLE` while the Whish gateway
     is not live, before anything is read or written. The portal shows no «ادفع عبر Whish» or
     «ادفع الآن» (`ONLINE_PAYMENT_OPEN` in `apps/frontend/lib/online-payment.ts`); it says
     online payment is paused, and «طريقة الدفع» opens where and how to pay: cash at the office
     (an instruction only — «حسناً» closes it, nothing is declared), and the Whish report below. A
     request's fee is raised and paid at the counter («تحصيل الرسم»).
   - **Why the server refuses too.** Without credentials the gateway runs a sandbox. Pressing
     «ادفع عبر Whish» moved the bill to «قيد المراجعة» under a `WSH-` reference of our own, with
     no money taken, and a bill in review cannot be settled at the counter until a clerk rejects
     the claim.
   - **Kept.** The citizen's report of a transfer made in their own Whish app to the
     municipality's number («أبلغ عن الدفع», `POST fees/payments/mine/:id/declare`) stays: it
     needs no Whish API, and a clerk confirms it against the statement. Any citizen session can
     send it, the reference-only one included (§17.1). A municipality that does not want it leaves
     its Whish Money number empty in الإعدادات. It is the only claim a citizen makes: the route takes
     `WHISH_MONEY` with its reference and nothing else, and `FeesService.declare` refuses any other
     method before any read (`PAYMENT_DECLARATION_WHISH_ONLY`, 2026-10-15). Cash was declarable through
     the API after the portal stopped offering it, and a cash claim held the bill «قيد المراجعة».
   - **Before it ships.** Bills already moved to «قيد المراجعة» by the sandbox carry a
     `whishTransactionRef` beginning `WSH-`, which no Whish statement shows. A clerk rejects each
     in the review queue, so the citizen can pay at the counter. They were not counted: that needs
     a query on staging and production. The same goes for a bill a citizen declared paid in cash:
     `paymentMethod` CASH with PENDING_REVIEW. A clerk rejects each, and the citizen pays at the
     counter; not counted either.
   - **To reopen:** write `WhishGatewayService.postCheckout` against Whish's contract, set
     `WHISH_PROVIDER_WIRED` and add the `WHISH_*` pair rule to the backend's env schema in the same
     change, set them, decide §15, then set `ONLINE_PAYMENT_OPEN`. `WHISH_*` are declared since S18
     (2026-11-16), so a value in a deployed `.env` reaches the gateway, and `isLive` needs
     `WHISH_PROVIDER_WIRED` as well as both credentials, so a value set before `postCheckout` is
     written no longer lifts the server's refusal into 500s.
2. **Citizen sign-in stays the رقم مرجعي alone** (`POST citizen/reference/open`): no code by SMS
   and no second factor, because elderly citizens must be able to sign in without help. The risk
   is accepted: whoever holds a citizen's reference signs in as that citizen, reads their file and
   acts on their requests ([security.md](security.md#known-gaps)). The rules treat the reference as
   the credential it is: it is never logged or sent to Sentry (non-negotiable 7), and a request's
   paper never prints it. One known exception stays open: the single-bill receipt's WhatsApp text
   carries the full reference (a Medium row of security.md's Known gaps), which this decision makes
   weigh more. Staff sign-in is not part of this decision.
3. **No SMS or WhatsApp provider for now.** Nothing is sent to a citizen; the portal shows where
   each request stands ([§20](#20-municipal-requests-and-certificates-decided-2026-10-12-and-2026-10-13)
   D9). `SmsProviderService.deliver` stays unwritten, and §2 waits for a provider.

---

## 22. What the PR #120 review left open (2026-10-13)

The finance audit remediation closed what the code could close. These three are the owner's.

### 22.1 A collector's Whish entry is not checked against Whish

What the code does now ([finance.md](finance.md) D13): a collector records cash as his own collection
(method COLLECTOR, himself named), or a Whish transfer the citizen made at the door (`WHISH_MONEY`),
credited to the Whish wallet. B2 refuses a reference already on a receipt still standing, so one
transfer cannot settle two bills. Nothing checks that a reference typed at the door exists at Whish.

The risk: a collector keeps the cash, records the bill as `WHISH_MONEY` with an invented reference, and
the bill reads PAID while his custody owes nothing and the Whish wallet is overstated
([security.md](security.md#known-gaps)).

**Undecided:** send a collector's Whish entry to finance confirmation (PENDING_REVIEW, as a citizen's
claim is), reconcile counter-entered Whish references against the provider's statement, or accept the
risk as D13 stands.

### 22.2 A salary paid through the full expense form escapes one-salary-a-month

What the code does now ([finance.md](finance.md) §5.8, D10): «صرف راتب» records the month
(`salaryPeriod`, 0091), refuses a second salary for one person and month, and only offers this month
or the eleven before it, which the server enforces too (`SALARY_PERIOD_TOO_OLD`). The full expense form
can still pay a salary as an ordinary voucher under «رواتب وأجور» (`SALARIES`): it carries no
`payeeStaffId` and no `salaryPeriod`, so D10 does not apply; an accountant's is held only to the
urgent ceiling, each one, and nothing bounds how many.

**Undecided:** refuse the SALARIES category outside «صرف راتب» (an older salary would then need its own
path), require a payee and a month on that category in the form too, or keep the form as the
documented way to pay an old or irregular salary.

### 22.3 A collector cannot record foreign notes into his custody

What the code does now (decision of 2026-10-13): no screen sends a collector to «تسجيل دفعة نقدية»,
which takes the notes handed over in two currencies (`tendered`) but only as `CASH`, the method a
collector may not use (`COLLECTOR_CANNOT_SELECT_METHOD`). He records on the settle page, as his own
collection, an amount in the bill's currency. A collector given $20 for a ليرة bill therefore records
its value in ليرة, and his custody wallet in ليرة is credited while he holds dollars, so the handover
count differs in both currencies until he exchanges them.

**Undecided:** allow `tendered` with method COLLECTOR, crediting each currency to that collector's
custody wallet, or keep collectors on the bill's currency.

## 23. Old debts: what the municipality must answer (2026-11-21)

Plan and the fourteen decisions already taken: [old-debts-plan.md](old-debts-plan.md).
Nothing is built yet; these change what the code does once it is.

### 23.1 The fee types on the template

What the plan does now: a provisional list from Law 60/1988 (القيمة التأجيرية, صيانة المجاري
والأرصفة, إنشاء الأرصفة والمجاري, النظافة) and `OTHER` with a description
([old-debts-plan.md](old-debts-plan.md) §5.2). The column is text, so the final list needs no
migration.

**Undecided:** the list the municipality's books actually use. Ask its accountant, with a photo of
one page of the old books.

### 23.2 When prescription («مرور الزمن») starts, and what interrupts it

Decided (Hashem, 2026-11-20): a debt older than 5 years is dropped (decision 14). What the plan does
now: the 5 years count from 31 December of the debt's year, so a line of year *Y* is dropped from
1 January of *Y* + 6, and the dry run marks it DROP with the reason «مرور الزمن»; no bill is raised.

**Undecided:** whether the 5 years count from each debt's due date instead, and whether a notice or a
demand to pay interrupts them. The 5 years themselves could not be verified in Lebanese law online:
the municipality's legal adviser confirms them.

### 23.3 Maker ≠ checker on a batch

Proposed, not confirmed. What the code does now (task 5, 2026-11-21): whoever prepared a batch may approve
it. `ARREARS_APPROVER_IS_PREPARER` exists and `APP_CONFIG.arrears.approverMustDifferFromPreparer` turns it on,
in one place, off today. **Undecided:** whether SUPER_ADMIN may approve a batch they prepared. If not, with one
SUPER_ADMIN, an accountant prepares every batch.

### 23.4 The old books' total per year

Proposed, not confirmed. What the plan does now: `arrears_control_totals` ships empty with the
migration; nothing writes or reads it. **Undecided:** whether SUPER_ADMIN enters each year's arrears
total from the last «قطع الحساب», so the report shows how much is still to import against it.

### 23.5 Writing off many bills at once

**Later step.** «شطب» ([finance.md](finance.md) §3.8, task 9) is one bill at a time, on the bill's own
page. A bulk write-off — «all penalties before 2020, by decision X» — is wanted eventually; it is not
built or designed.

### 23.6 A municipal request's fee may be written off (decided 2026-11-21)

Decided by the owner (Abed, 2026-11-21): «شطب» works on a municipal request's fee too. What the code does:
the request waiting on the bill goes on to «قيد المعالجة», as one whose fee was made free does
(`REQUEST_FEE_WAIVED`), and the audit row is `REQUEST_FEE_WRITTEN_OFF`. Its `paidAt` is the moment the fee
stopped being owed, because a database CHECK wants a stamp on a billed request in review; if a screen must tell
"paid" from "forgiven", read the audit row, or give the request its own column in a later migration.

## 24. The cleanup sprint's decisions (decided 2026-11-24)

Decided by Abed on 2026-11-24, from the audit's list (`docs/cleanup-sprint-2026-11-23/audit.md`, the «Undecided» table). Each took the audit's
recommendation.

| Audit | Decision | Task | Where it lives |
|---|---|---|---|
| U-2 | The collector custody panel, the payouts page, the users section and the daily audit move to `DataTable`; `DataTable` grows what they need. `ui/table` is not allowed for them. | UX-09, UX-10 | [ui-ux-standards.md](ui-ux-standards.md) §17.1 (built 2026-11-24 for the four registers) |
| U-3 | `lib/request-cache.ts` is kept: its callers are listed in its header, a read made through `useStaffQuery` uses TanStack's cache, and nothing new goes into it. | CACHE-02 | [code-quality.md](code-quality.md), the frontend guide's data-fetching rules |
| U-15 | The accent system is removed (`AccentProvider`, `useAccent`, `isAccent`, `lib/accents.ts`, the pre-paint script). The colour is the municipality's brand colour, else the default blue. | DEAD-13 | [DESIGN.md](../DESIGN.md) |
| U-21 | The portal's phone-code sign-in (`/login`) and «حسابي» (`/my-account`) are retired. Both addresses redirect to «ملفّي». The API's OTP routes stay until the backend owner decides. | PAGE-03 | [PRODUCT.md](../PRODUCT.md), §2 above |
| U-22 | «سجل العمليات» (`/payments` under staff) stays its own page beside the fees page: its roles are wider (collector, viewer, auditor, accountant), and merging would risk showing or hiding the wrong thing. | PAGE-05 | the sidebar row in `components/admin/nav.ts` is unchanged |
| U-23 | The portal's «مدفوعاتي» stays, as the deliberate pay-only door with its own reference sign-in, beside «ملفّي» and the front door. | PAGE-06 | [PRODUCT.md](../PRODUCT.md) |
| U-24 (part) | «المستحق على عقار» becomes a header action on the fees page and loses its sidebar row (26 rows become 25), keeping its `FEE_READ_ROLES` check. | NAV-08 | **Not built:** it waits on NAV-01, the sidebar approval |

---

## 25. The staff sidebar and the page moves (decided 2026-11-25)

Decided by Hashem, 2026-11-25, in answer to NAV-01 (D3-234) of the cleanup sprint
([audit](cleanup-sprint-2026-11-23/audit.md) §12, decision U-24). §24 is #231's (PAGE-03, PAGE-05,
PAGE-06, decided 2026-11-24); those three stand and are not repeated here. The sidebar goes from 35 rows
to 26. The approved map is in the `NAV_GROUPS` comment (`apps/frontend/components/admin/nav.ts`, "The
approved map"); each move is its own task, and a page whose row goes gates itself first, because a path
with no row opens to every role (`canAccessPath`).

| Task | Decision |
|---|---|
| NAV-02 «تسجيل مواطن جديد» | **Approved.** The row goes; the citizens page's header, the unsurveyed worklist and the palette open the form. `/citizens/new` first sends a role outside `CITIZEN_RECORD_EDIT_ROLES` back to `/citizens`, saying why. |
| NAV-03 the four quality rows | **Approved.** One row, «الجودة», `?tab=reviews\|findings\|checks\|officers`, the four old paths in `also`. NAV-12 (a server redirect for `/quality`) is superseded. |
| NAV-04 the two census worklists | **Approved.** One row, «قوائم العمل الميداني», two tabs, each keeping its own paging and filters in the URL; both old paths in `also`. |
| NAV-05 news categories and publishers | **Changed.** They leave the sidebar for two header links on the articles page, as proposed. «الأخبار» stays in the sidebar as one row under its own name, with no group heading above it and joining no other group (Hashem: "let it be in the side bar as its name"). `NavGroup.label` is documented for the landing group only and `lib/nav.test.ts` pins that group unlabelled and first: the task widens both. |
| NAV-06 «أمان الحساب» | **Approved.** In the user menu only. |
| NAV-07 «فواتير تأثّرت بتصحيحات» | **Approved.** Reached from the fees page's header only; the page first gates its own reading to `PAYMENT_REVIEW_READ_ROLES`, which is narrower than the `/fees` row's `FEE_READ_ROLES` it falls under. |
| NAV-08 «المستحق على عقار» | **Kept as its own row** (not a header action on `/fees`, not a panel on the building): a clerk asks it whenever a citizen asks for a براءة ذمّة. Pinned in `lib/nav.test.ts`. |
| NAV-11 the two review queues | **Renamed.** `/citizens/review` «يتطلب مراجعة» → «ملفات ناقصة» / "Incomplete files"; `/quality/reviews` «السجلات» → «اعتماد السجلات» / "Record approval", the first tab of «الجودة». |
| PAGE-01 settings «المستخدمون» | **Approved.** The tab goes (or becomes a link to `/staff`), and `users-section.tsx` is deleted. |

Nobody outside the product owner was asked and no screen was rendered for this decision; the
implementing tasks check each move in the running app (ui-ux-standards §16).

## 26. A time primitive (decided 2026-11-25)

Decided by Abed, 2026-11-25, in answer to the audit's U-8 (CTL-2): **build a dedicated time primitive** rather than extend
`DatePicker`, whose date logic and timezone handling a time would only bloat. It is `TimePicker`
(`apps/frontend/components/ui/time-picker.tsx`, rules in `lib/time-input.ts`): a typed `HH:MM` field on the 24-hour clock,
not a popover, because a time is four digits and a pair of lists is more to scroll than to type. Latin digits whatever the
page's language (TYP-4), the colon put in as you type, arrows that step, the digits an Arabic keyboard types accepted. It
replaced the native `<input type="time">` in the News fields (PAGE-14 closes with it) and in the unrendered backup section.
Not yet tried by a person on a phone and with a screen reader; the harness is the follow-up.

---

---

## 27. Dead code the cleanup sprint was waiting on (decided 2026-11-29)

Decided by Hashem, 2026-11-29, for DEAD-08 to DEAD-12 (D3-365 to D3-369) of the cleanup sprint
([audit](cleanup-sprint-2026-11-23/audit.md) §11 and its decisions table), each the recommended answer.
Built in `chore/cleanup-dead-08-12`.

| Decision | Task | Answer |
|---|---|---|
| U-9: when to delete the Supabase adapters | DEAD-08 | **Now.** The auth and storage adapters, `CadastreStorageService`, `SUPABASE_AUTH_SERVICE`, `SUPABASE_*` in `envSchema` and `@supabase/supabase-js` are deleted; S3 is the one store. Deleting the retired Supabase project and its copy of the register is a separate question (security.md, Undecided). |
| U-10: retire the Vercel runtime; does `InternalCronController` stay? | DEAD-09 | **Retire it, and the controller with it.** `serverless.ts`, `api/index.js`, `vercel.json`, `public/index.html`, `GET internal/cron/*` and `CRON_SECRET` are deleted; `SCHEDULER_ENABLED` unset means on (§5). |
| U-11: rebuild or delete `BackupController` / `BackupService` | DEAD-10 | **Delete.** With the orphaned `settings/backup-section.tsx` and its helpers, and `backupSchedule` out of the settings contract. Backups are the pipeline's (`migrate-database.yml` to S3); an in-app export, if one is wanted, is built new. |
| U-13: delete or rebuild `dump-tenant.js` and `reset-2fa.ts` | DEAD-11 | **Delete both.** A lost authenticator is reissued for one account with `pnpm staff:create --reset-totp`. |
| U-14: retire `numberingSequences` and «تسلسل الترقيم», or wire them to the books | DEAD-12 | **Retire.** The field leaves the settings contract and `FeesService`, the section leaves the settings page; the column is dropped in a later contract release (non-negotiable 3). |
| U-20: is a duplicate unit visit paid to the officer? | SUBMIT-07, SUBMIT-08 | **No — answered from the code, not decided.** `StaffService.getInspectorProfile` pays $1 per distinct unit on the officer's credited registrations (`creditBillableUnits`); a unit visit is not read, so a visit recorded twice pays nothing twice. SUBMIT-07/08 keep their P2. |

## 28. Retry keys on the census and the transfers page (decided 2026-11-29)

Decided by Hashem, 2026-11-29, for SUBMIT-07, SUBMIT-08 and PERF-01 (D3-297, D3-298, D3-355) of the cleanup sprint
([audit](cleanup-sprint-2026-11-23/audit.md) §5 and §10), each the recommended answer. Built in `chore/migration-0117`
and `fix/cleanup-submit-08-perf-01-03`.

| Decision | Task | Answer |
|---|---|---|
| Does a recorded occupancy take a retry key? | SUBMIT-07, SUBMIT-08 | **No.** Recording an occupancy is an upsert on the open spell of (unit, citizen), so a retry already lands on the row the first press wrote; a key overwritten by each correction would let a late retry undo a newer one. `0117` keys `cases`, `unit_visits` and `damage_assessments` only. |
| Who sends the census retry keys from the portal? | SUBMIT-08 | **Abed, as a follow-up.** The backend accepts and replays an optional key now; the case, visit and damage forms sit in his open api-client and building-editor splits. The key becomes required once they send it (docs/code-quality.md). |
| A paged SQL query, or a generated `isExchange` column, for the transfers' kind filter? | PERF-01 | **The query.** No migration: `listBetweenWallets` pages and counts in SQL. |

---

## 29. Request form builder: what the owner must decide (2026-11-21)

The plan is [request-forms-plan.md](request-forms-plan.md) (Jira epic D3-139), whose §2 gives each question's
reason in the plan's own format. **Every question below is decided** by Abed on 2026-11-21 and signed off by Hashem on 2026-11-22, who changed F1 (no built-in types) and added F13 (F9's wording still waits on the municipality); each carried a recommendation to
bring to the decision meeting; the **Status** line of each says who decided and when, or that it is waiting on
the owner or the municipality, and what the code does until then. No code is written until F1–F12 are answered
(Story 1's acceptance criterion), because the migration they shape cannot be edited once applied
([CLAUDE.md](../CLAUDE.md), non-negotiable 2). F12 was found while writing the plan; the Jira story lists F1–F11.

What this builds: a form the manager defines (its questions, its fee), which a citizen fills in online and a clerk
fills in at the counter, producing the same request, bill and queue as today ([§20](#20-municipal-requests-and-certificates-decided-2026-10-12-and-2026-10-13)).
Decisions D1–D10 of §20 stand; F1–F11 only say how a form fits inside them. Read §1 (retention), §20 and §21 first:
F4, F8 and F10 touch them.

### F1 — The eight built-in request types

**Question.** `RequestType` has eight values (`CLEARANCE`, `RESIDENCY`, `OCCUPANCY`, `VACANCY`,
`LEASE_REGISTRATION`, `RENOVATION`, `SIGNAGE`, `OTHER`). Do they become forms too, or stay as they are beside the
custom forms?

**Options.** (a) They become *system forms*: one model, the manager's fee list moves onto the form, a backfill
migration links every existing request. (b) They stay: two models for ever, and every reader of `requestType`
(the reporting grouping, «دمج ملفين», the printed paper, the types screen) handles both.

**Recommendation.** (a), built last (Story 9) and only after custom forms work. A system form keeps its special
behaviour keyed on a fixed **system kind**, never on its name: the براءة ذمة dues check before approval
(`ParcelDuesService`, D3) and the list of types tied to a property (`REQUEST_TYPES_ON_PROPERTY`, D4).

**Why it matters.** (a) rewrites live rows in two municipalities and needs a rehearsed backfill; (b) is cheap now
and permanent. If the answer is (b), Story 9 is dropped and `formId` simply stays nullable on a request.

**Blocks.** Story 3 (does the table carry a system kind?) and Story 9.

**Status.** **Changed by Hashem, 2026-11-22: (c) there are no built-in types.** The manager creates every form. Abed had decided (a) on 2026-11-21; Hashem decided to remove the built-ins because no request has been filed on them. **Conditional on a count of zero requests in every production municipality** (`SELECT count(*) FROM citizen_requests`): if any exists, a used form can never be deleted (F7), so that municipality's built-in type is archived instead. Consequences: Story 9 is dropped (`0114` and the system-forms code are never merged); a later story removes the typed path (the types screen, typed submit and, in a release of its own, `request_type_settings`); the dues check moves to a form setting (F13). Decided by: Hashem (as stated in the session) · Date: 2026-11-22.

### F2 — Editing a form that already has requests

**Question.** What happens to a request already filed when the manager changes the form's questions?

**Options.** (a) A published form is **versioned**: a request is tied to the version it was filled against, so an
old request still shows the questions its answers belong to. (b) Edit in place, answers keyed by field: an old
request loses or misreads answers when a field is removed or retyped. (c) A form with any request is frozen, and a
change is a new form.

**Recommendation.** (a). The fee is not versioned: it stays «the one in force when the bill is raised» (§20 D1).

**Why it matters.** It decides whether a form has a versions table at all, and whether an answer can ever be
orphaned.

**Blocks.** Stories 3, 5 and 6.

**Status.** **Decided: (a), a published form is versioned.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.

### F3 — Field types and their validation

**Question.** Which kinds of question may a form ask, and how much may the manager configure?

**Options.** (a) A fixed catalogue, each type with fixed, safe options. (b) Also a free-form pattern (a regular
expression) the manager types.

**Recommendation.** (a): short text, long text, whole number, decimal number, date, phone, civil ID or document
number, single choice, multiple choice, yes/no, file (image or PDF). Per type: minimum and maximum length or value,
the choices, the accepted file kinds, the maximum files. **Every field is required** (F4), so there is no «required» setting. **No free-form pattern**: a pattern typed by a
non-engineer is a way to reject a real citizen or to hang the server. Files keep today's limits, which are
shared by the request: the kinds the server sniffs (`REQUEST_ATTACHMENT_MIME_TYPES`: JPEG, PNG, WebP, PDF), 5 MB
a file (`REQUEST_ATTACHMENT_MAX_BYTES`) and at most 10 for the whole request (`REQUEST_ATTACHMENTS_MAX`). A form
with several file fields shares that 10; the builder refuses to promise more.

**Why it matters.** The catalogue is the validator both apps share (Story 4); adding a type later is a code change
in both and a migration for any stored enum.

**Blocks.** Stories 4 and 7.

**Status.** **Decided: (a), a fixed catalogue of field types with fixed options, no pattern typed by the admin; files keep today's limits.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.

### F4 — Fields that already exist on the citizen's file

**Question.** A form asks for a name, a phone or an ID the register already holds. Typed again, or taken from the
file?

**Options.** (a) **Linked fields**: prefilled from the file and read-only, their value **copied onto the request** at
submission, so the paper and the audit show what was submitted even if the file changes later. (b) Always typed
again. (c) Read from the file live, never copied.

**Recommendation.** (a). The sources are the file's own columns: first name (`firstName`), father's name
(`middleName`), last name (`lastName`), mother's name (`motherName`), phone (`phone`), and an identity number
(`identityDocNumber`, with its type) or the civil record number (`civilRecordNumber`). **To confirm: which of
the last two «civil ID» means**, or both. The رقم مرجعي is **never** a linkable source: it is the citizen's
sign-in credential ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13), non-negotiable 7).

**The empty-value case.** Only `firstName` and `lastName` are always present. `motherName` is NULL on every file
filed before migration 0044 and on non-resident owners (NULL means «لم يُسأل», not blank); `phone` can be NULL when
the person has no phone (`hasNoPhone`); the identity and civil record numbers are nullable. So a *required* linked
field must say what happens when the file has no value. **Decided (Abed, 2026-11-21): the request is refused** until a
clerk has completed the file at the counter, through the file's own review. Nothing is typed on the request in its
place and nothing is written back to the file; the portal tells the citizen the municipality must complete their file.

**Why it matters.** A copy of an identity number on a request is a second copy of PII, under the retention that §1
leaves unanswered. It is also what saves a clerk re-typing a name wrongly.

**Blocks.** Stories 4, 6 and 8.

**Status.** **Decided: every field on every form is required, and a required linked field the citizen's file cannot fill blocks the request until a clerk completes the file.** The manager cannot mark a field optional, so a field has no «required» setting; a yes/no must be answered, a multiple choice needs at least one choice, a file field needs at least one paper. Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22. **«civil ID» means both:** a question may be linked to the identity number or to the civil record number (Hashem, 2026-11-22).

### F5 — Who builds and enables forms, and where they live

**Question.** Which roles build, publish, enable and archive forms, and is a form per municipality or shared?

**Recommendation.** The manager only, as for the types list today (`REQUEST_SETTINGS_ROLES` is `SUPER_ADMIN`):
a form sets a fee and what papers are demanded, which are the council's. Reading a form's requests stays
`REQUEST_READ_ROLES`. Forms live in each municipality's tenant schema, as `request_type_settings` does. A shared
template library across municipalities is out of scope for the first release.

**Why it matters.** A role set is part of the API and pinned per route (`route-inventory.spec.ts`); a template
library would need a schema outside the tenants.

**Blocks.** Story 5.

**Status.** **Decided: (a), the manager only, per municipality, no shared template library in the first release.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.

### F6 — The property card and the applicant's capacity

**Question.** Does a form name one of the citizen's property cards (§20 D4)? Does it ask in what capacity the
applicant asks (owner, tenant, heir, agent, free occupant: `ApplicantCapacity`, D2)?

**Recommendation.** Two per-form settings. Property: *not asked*, *optional* or *required*. Capacity: asked or
not. Today the property rule is per type and fixed (`REQUEST_TYPES_ON_PROPERTY`: six of the eight types require a
card). A system form keeps its own rule.

**Why it matters.** A form with no property cannot run a dues check, and the one-open rule (F11) keys on the card.

**Blocks.** Stories 3 and 6.

**Status.** **Decided: a per-form property mode (not asked, optional or required) and a per-form switch for the applicant's capacity.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.

### F7 — Disabling and deleting a form

**Question.** What does switching a form off do to requests already open, and can a form be deleted?

**Recommendation.** Disabled means hidden from new requests; open requests continue to their end (as a stopped type
does today). A form that has any request is **never deleted, only archived**; a form that never had one may be
deleted. This matches the request itself: `0094` allows no `DELETE` on a request.

**Why it matters.** It is the forms' own guard trigger: what it refuses, and the reason a request keeps a form it
can read.

**Blocks.** Stories 3 and 5.

**Status.** **Decided: disabled means hidden from new requests and open requests continue; a form with any request is archived, never deleted.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.

### F8 — Who sees the answers, and for how long

**Question.** Who may read a request's answers, do the citizen's own answers come back to the portal, and how long
are they kept?

**Recommendation.** Staff: the same readers as the request's papers, `REQUEST_READ_ROLES` (the manager, the
administrative officer, the accountant, the auditor), never «مشاهد فقط» (D6). A file answer opens only through the
signed five-minute URL, each view audited, and never goes back to the portal as a file. **The portal shows the
citizen their own text answers** so they can check what they sent, but because sign-in is the رقم مرجعي alone
([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13), an accepted risk: whoever holds the
reference reads the file), an **identity or civil record number is shown masked**, as the portal already masks the
reference, and never in full. Retention follows §1,
still unanswered: until then answers are kept as long as the request, like its papers (D6), and nothing is deleted.

**Why it matters.** The answers are citizen PII: never logged, never sent to Sentry, never exposed by
`scripts/db/setup-claude-ro.sql`, and deliberately in the backup's table order.

**Blocks.** Stories 6 and 8.

**Status.** **Decided: staff read answers as `REQUEST_READ_ROLES` (never «مشاهد فقط»); the portal shows the citizen their own text answers with identity and civil-record numbers masked to their last 3 characters; files never come back.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.
**Retention (Hashem, 2026-11-22): answers are kept as long as the request**, like its papers (D6), and nothing is deleted. A fixed deletion period, if the municipality wants one, is a later decision under §1.

### F9 — The printed paper

**Question.** Does a form carry the statement the paper certifies?

**Recommendation.** An optional **template text** the clerk starts from, with placeholders for answers (plain
substitution of a field's key, no logic, nothing that can print a رقم مرجعي). The clerk still writes and approves
the final statement (D3), so the template is a draft, not the certificate.

**Why it matters.** The paper's wording is a legal statement and **the municipality's to confirm**
([municipal-requests-plan.md](municipal-requests-plan.md) §7): nothing here claims a legal form. Until it answers,
a form carries no template and the clerk writes every statement, as for «طلب عام» today.

**Blocks.** Story 8 (print) and whether Story 3 has the column.

**Status.** **Decided: (a), an optional statement template the clerk starts from; the clerk still writes and approves the final statement.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.
**The wording is waiting on the municipality:** until it answers, a form carries no template and the clerk writes every statement.

### F10 — Languages

**Question.** The form's name, its field labels, help text and choices: Arabic only, or Arabic and English?

**Options.** (a) Arabic required, English optional, the screen falling back to Arabic. (b) Both required.
(c) Arabic only.

**Recommendation.** (a). **To confirm against non-negotiable 9** («both locales are complete»): the rule is about
the product's own copy, which stays in the message files, and a form's questions are the manager's data. On the
English portal a form with no English shows its Arabic text, never a blank or a key.

**Why it matters.** It decides the columns on a form and on a field (one label or two) and what a choice's stored
value is.

**Blocks.** Stories 3, 7 and 8.

**Status.** **Decided: (a), Arabic required, English optional, the English screen falling back to Arabic; form text counts as the manager's data, not the product's own copy (non-negotiable 9).** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.

### F11 — One open request per citizen and form

**Question.** Today a citizen has one open request per type and card (§20 D10: the partial unique index
`citizen_requests_one_open_key`, on the citizen, `requestType` and the card, a request on no card keying on the nil
uuid). Does the same rule hold per form?

**Recommendation.** Yes: one open request per citizen, form and card, with no setting to relax it in the first
release; revisit on a real case that needs two at once. A cancelled, rejected or completed request frees its place.

**Why it matters.** The existing index keys on `requestType`, so custom forms need their own key (the form) or two
different forms would block each other. That is a new index in the migration, not an edit of `0092`.

**Blocks.** Stories 3 and 6.

**Status.** **Decided: one open request per citizen, form and card, with no setting to relax it in the first release.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22.

### F12 — The identity copy on an online request (found while writing the plan)

**Question.** D2 ([§20](#20-municipal-requests-and-certificates-decided-2026-10-12-and-2026-10-13)) says an online
request carries a copy of an identity paper before its fee can be paid, and the server enforces it
(`REQUEST_IDENTITY_COPY_REQUIRED` when the fee's bill is raised, for an `ONLINE` request with no attachment of type
`IDENTITY`). Does that hold for every custom form?

**Options.** (a) Yes, for every form: the portal adds the standard identity step to each form and the server keeps
the check. (b) A per-form setting. (c) Not for custom forms.

**Recommendation.** (a). The reason D2 gave still holds: sign-in is the رقم مرجعي alone
([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)), so whoever holds the reference can
file as that citizen, and the paper is handed over against the original card. A form can ask for further papers with
file fields; it cannot waive this one. A form the manager publishes with a file field of type `IDENTITY` already
satisfies it, so the builder's only job is to say so.

**Why it matters.** Under (b) or (c) the server's check becomes conditional on the form, and a custom form could
bill an online request nobody has identified.

**Blocks.** Stories 6 and 8.

**Status.** **Decided: (a), every online request carries an identity copy before its fee can be paid, whatever the form.** Decided by: Abed · Date: 2026-11-21. Hashem's sign-off: approved · 2026-11-22. **Online only** (Hashem, 2026-11-22): at the counter the clerk checks the original card, so the counter takes no identity copy.

### F13 — The dues check on a clearance (added by Hashem, 2026-11-22)

**Question.** Today a براءة ذمة is refused while the property owes (`ParcelDuesService`, D3). With no built-in types (F1), where does that rule live?

**Decided.** It becomes a **setting of a form**: a form may ask for the dues check, which then needs a property (`propertyMode` required) and refuses approval while the property owes, exactly as the clearance does today. A story of its own, after the built-ins are removed; until then the check stays with the built-in clearance. Decided by: Hashem (as stated in the session) · Date: 2026-11-22.

## 30. Complaints on Day3ati: who handles them (decided 2026-11-30)

**Who is a complaints officer.** Decided by Hashem: a per-person switch. An administrator marks chosen staff
accounts as handling complaints («يعالج الشكاوى», `users.handlesComplaints`, 0123); those accounts become Day3ati
`complaints_officer`s and give up News, because Day3ati gives a user one role. Nobody else changes. Any role but
«مشاهد فقط» may be switched on.

**Superseded on 2026-12-02** by §31: the switch is gone, and a complaints officer is an account whose chosen
Day3ati role manages complaints.

**Waiting on Day3ati (2026-11-30).** Day3ati staging refuses our client the `complaints_officer` role (403
`integration.role_not_allowed`, both municipalities), so no account can be provisioned and the live checks of
D3-409 cannot run until Day3ati allows it. Reported on D3-446.

## 31. A staff account's Day3ati role (decided 2026-12-02)

**The role is chosen, not worked out.** Decided by Hashem, on Day3ati's guide «list the roles you can give»
(received from Fedaa): the staff form asks whether to create the account on Day3ati and, if so, which one of the
roles Day3ati lists for the municipality (`GET /api/v1/integration/tenants/{tenant}/roles`). It replaces both earlier
rules: `news_editor` for the administrator and the administrative officer (2026-11-20) and the «يعالج الشكاوى»
switch (§30). The key is stored on the account (`users.day3atiRole`, 0124); existing accounts were given the role they
held (0125). A new administrator or administrative officer starts ticked as `news_editor`, which the administrator
may change. «مشاهد فقط» never holds one.

**Our screens follow the role's permissions.** Decided by Hashem the same day: «الأخبار» opens for a role with
`news.write`, «الشكاوى» for one with `complaints.manage`, «واجهة التطبيق» for one with `community.manage` (MECH Sprint 6,
2026-12-21), whatever the staff role, as Day3ati checks permissions and
never role names. The permissions are stored as Day3ati listed them when the role was given or last synced.

**Still to do.** `users.handlesComplaints` is no longer read; its drop is a later contract release. Day3ati staging
still has to allow `complaints_officer` for our client (D3-446).

## 32. Billing: unit charges, «إصدار مطالبة» and «غرامة» (decided 2026-12-01 and 2026-12-03)

Decided by Hashem in the billing review of 2026-12-01 («MECH Sprint 5 – Billing», tickets `BF-xx`, Jira D3-448 to
D3-493), with D14 revised the same day on what a member of the municipality's staff told him of its practice. The
spec questions were answered on 2026-12-03 (BF-01). Every answer was the option recommended. The design that carries
them out is [billing-charges-plan.md](billing-charges-plan.md); the review that led to them is kept outside the repo.

### 32.1 The sixteen decisions (2026-12-01)

| # | Question | Decision |
|---|---|---|
| D1 | Unit types on a bill | The real types: one box per type, «مكتب» means offices only, and every type added later can be chosen. A notice issued before keeps the wide meaning it was issued with |
| D2 | Unit types on the citizen card | The card chooses from the same list: `unitTypeId` on cards and card lines (a migration) |
| D3 | Who pays | One payer table on «على من»: each unit state with its payer, and presets («الشاغل الفعلي», «المالك», «المستأجرون فقط», «الشاغلون بتسامح فقط», «الوحدات الشاغرة»). It replaces the bearer cards, «الوحدات المشمولة» and «حالة الوحدة» |
| D4 | One person | The same filters, plus a pick of the person's units. «تكليف مباشر» and «غرامة» become kinds of one «إصدار مطالبة» flow |
| D5 | FLAT aimed at a type | Once per person who bears at least one unit in scope; nothing for a person with no match; each co-owner once (the decision of 2026-10-08 stands) |
| D6 | Fee names | A managed catalogue «أنواع الرسوم» (legal basis, default bearer and basis, the art. 109 flag, revenue article); a unit is charged once per fee type per period |
| D7 | Units found mid-period | Once per unit everywhere, plus a supplementary charge for a unit first billable later in the period (newly registered or surveyed, released from a hold). A new holder of a unit already charged is never charged again (D14). Its amount: §32.2, S10 |
| D8 | Vacancy | Relief needs «تأكيد الشغور»; without it the unit is held for review. Relief lapses on 31 December |
| D9 | Kinds of «غرامة» | Both: violation fines first, then the art. 109 late penalty |
| D10 | Late penalty | A linked penalty charge kept by a nightly job: 2% × the unpaid amount × the months late, counted from the end of the art. 107 period, never compounded, frozen when paid, waived only by «شطب». Since 2026-12-09 each billing says whether it takes the penalty and at what rate (BF-89, §32.2a) |
| D11 | Violation fines | Reference required, the manager approves, an optional link to a property (it then blocks «براءة ذمة»), its own revenue line, never penalised, cancelled only with a reason |
| D12 | Place | Sectors (map zones) and a list of أرقام عقارات, as filters |
| D13 | The bill model | **Unit charges, a person owes them.** The atom is one unit × one fee × one period, naming who is liable; a bill groups a person's charges; a payment settles charges. No backfill: production holds no bills (re-counted before the release) |
| D14 | A change of holder mid-period | **Revised the same day on the municipality's practice** (the first answer was «by month»). A periodic fee («مسقفات» and the like) falls on the unit **once per period**, on whoever holds it when it falls (the day the period is billed). No pro-rata. A sale or a new tenant cuts nothing: if the period is paid the newcomer owes nothing for it; if not, the charge stays on the unit |
| D15 | Clearance | A unit's unpaid charges block its «براءة ذمة», whoever was charged: a seller asking for clearance pays them first. A buyer who skipped the clearance finds them on his file when he registers the unit («ديون على الوحدة من مالك سابق»). The charge keeps the person it was raised on; whoever pays is recorded as the payer |
| D16 | Co-owners | Parts under every basis (equal, by أسهم, responsible owner), `TIERED_AREA` included, rounded by largest remainder so the parts add up to the whole. **This reverses D5 of 2026-10-23** (one shared bill per co-owned unit under `TIERED_AREA`) |

### 32.2 The spec's answers (2026-12-03)

| # | Question | Answer |
|---|---|---|
| S1, S2 | A prepaid year then a sale; the month a change takes effect | Answered by D14 as revised: the period is charged once, to the holder when it falls; nothing is refunded or cut on a sale |
| S3 | A part-payment on a charge carrying a late penalty | **The fee first, then the penalty**: clearing the fee stops the penalty growing sooner; the penalty stays its own charge until paid. Between charges, the oldest due first, as old debts already settle |
| S4 | A fine's number book | **Its own, «FIN-»**, as old debts have «ARR-»: the number says it is a fine, and fines report on their own revenue line. Art. 101 raises fines by «أمر قبض», apart from the fee rolls |
| S5 | Frequency, and two notices of one fee type | **One frequency per fee type**, so «once per period» has one meaning. **The first notice to charge a unit for a fee type and period wins**: to give schools their own rate, the clerk issues the schools' notice before the town-wide one, and the preview shows the units already charged |
| S6 | A unit with no census row (land, a tent, an unsurveyed building, a house with no census structure) | **Keyed by its card line** (`propertyEntryId`, or the line). When the census records the unit, the census unit takes over the key, and a period already charged through the card is not charged again |
| S7 | A correction or an accepted appeal lowers a charge already paid | **A credit on the person's file**, used against their next charges. Cash back only through a voucher the manager approves, from the treasury |
| S8 | A second filing (audit finding 10) | **Bill every open card of every filing of the person.** The unit key (one charge per unit, fee type and period) stops a property restated on both filings from being charged twice |
| S9 | Law and practice | **Build the practice now; the legal adviser confirms it before the release**, as a gate in BF-71. The rule is the practice (D14); art. 102 supports it (the basic rolls are drawn on the situation of 31 December), and art. 11 is the reason vacancy relief exists (D8) |
| S10 | (raised by BF-01, from art. 11) The amount of D7's supplementary charge | **By cause.** A unit occupied before the period began but found or released late (surveyed late, released from review) owes the **whole period**. A unit whose occupancy began during the period (a new building, a first tenant) owes the **months left**, a part of a month counted as a whole month (art. 11) |

### 32.2a Taken while building (2026-12-03)

Asked by the tickets that carry them out, each answered with the option recommended.

| # | Question | Answer |
|---|---|---|
| D17 | (2026-12-08) «جدول الفئات» priced the seven bases only, so a type the municipality added (مسجد, مطعم) was priced as the base it sits on, an office. Three options: A, brackets name the municipality's types by id; B, one `UnitType` value per type; C, leave it | **A.** A bracket names bases and/or types by id; a type with a table of its own is priced by it alone, a type with none follows its base, and a unit with neither is outside the table. B was refused: the base is system-wide (census dwelling rules, staff statistics, billing) and cannot be replaced by 27 new enum values; only the pricing moves. Built 2026-12-09, no migration ([the spec's D17](fees-system-rearchitecture-specification.md)). **Open:** whether the «أنواع الوحدات» form should ask for a new type's base (it still defaults to «مكتب» and shows none, the decision of 2026-11-21) |
| D8a | (BF-2A) Does «قيد الإنجاز» need the same yearly «تأكيد الشغور» as «شاغرة»? | **Yes, the same proof.** An owner's own «قيد الإنجاز» took a flat out of every occupancy fee as «شاغرة» did; without a confirmation of the year it is held for review |
| D8b | (BF-2A) A holding no census unit backs, stated «شاغرة», can never carry a confirmation | **Held**, like an unconfirmed census flat (D8: relief needs the confirmation). Released once the census surveys it and an officer confirms it |
| D8c | (D-5, 2026-12-10) Who may confirm a vacancy? A field inspector's own «شاغرة» was relief nobody in the office checked | **The inspector reports; the office confirms.** A vacancy written by SUPER_ADMIN, ADMINISTRATIVE_OFFICER or COLLECTOR (`VACANCY_CONFIRM_ROLES`) is a confirmation; one written by anyone else, on every path that writes one (the visit, the census matrix, a tenancy or ownership ending, an owner's statement, the offline sync), is a report (`awaitingConfirmation`): the flat reads «شاغرة» but its relief is held in any year (FX-23). A confirmer confirms the report in place, and may correct its basis and notes but not its observed date, which stays the reporter's; the report's author and the approver are both kept. A report does not close a «شاغرة قيد التحقق» case; its confirmation does. «لم يُجب أحد» stays a visit outcome, never a vacancy. Built in FX-24 (`confirmsVacancy`, `UNIT_VACANCY_REPORTED`, `UNIT_VACANCY_APPROVED`, `UNIT_VACANCY_ALREADY_REPORTED`) |
| S8a | (BF-62) How S8's «every open card of every filing» is carried out, when billing, the file, the edit form and the census sync all read the newest filing | **Carry the cards forward**: a filing attached to an existing file takes the earlier filing's open cards, as «دمج ملفين» moves a merged file's; files already holding two filings get a one-off repair on production that the user runs. Not «billing reads every filing», which would charge cards nobody can see or end |
| S8b | (BF-62, open) When a second filing restates a flat, the new filing's copy is kept and the earlier copy ends «سُجِّل خطأً», as «دمج ملفين» keeps the newest file's. That takes the flat out of the earlier officer's pay (`filedById` of the ended row) — against the merge's «first filer is credited» principle. **Undecided**: keep the new copy and accept it (built), or keep the earlier copy, or credit the earlier officer on the kept row |
| BF-89 | (2026-12-09, the product owner) Does every billing carry art. 109's penalty, at 2%? And from when does a credit pay a fee? | **Each billing chooses** (D10 narrowed): a fee notice and «تكليف مباشر» carry a box, starting as the fee type says (on with no type); a type that is off keeps it off (`FEE_LATE_PENALTY_TYPE_OFF`). **The rate** is the municipality's setting (2% to start, the manager's alone) with a per-billing override, and **a bill keeps the rate it was issued with**: moving the setting reaches only later billings. Migration 0134; plan §8. **A credit** pays from the moment it was applied (its allocation's `createdAt`), closing the train's finding (billing-release-plan §6) |
| BF-87 | (2026-12-08) A fee paid in full while the nightly penalty job missed its nights: is the late month still charged? | **Yes.** The job reads a paid fee with no penalty whose receipts reach past the deadline, raises what the history gives, and a PAID bill reopens for it (plan §8's "a missed night costs nothing" holds). The same rule reaches a settled bill when the manager takes a holiday off the list: one rule, the list as it stands; a day removed by mistake is undone by «شطب» of the penalty (chosen over keeping the list's history) |
| BF-83 | (D3-666, 2026-12-08) A credit is written once (0131), but «دمج ملفين» moves the bills and charges it came from: refuse a file holding one, or carry it? And how, when the table refuses every UPDATE? | **Carry every credit**, open, part-used or spent, with its uses, and back on undo. **Migration 0133** lets `citizenId` change alone; everything else about a credit stays written once. `MERGE_ABSORBED_HAS_CREDIT` is gone |
| BF-60 | Is a household of two files in one flat (a couple, flatmates) one occupancy or two? | **One** (taken in the plan, from the rule that a flat has one occupant-fee bearer): two current مستأجر or شاغل بتسامح spells are a review conflict for a person to settle |

### 32.3 What the law says (Law 60/1988, «الرسوم والعلاوات البلدية»)

Read on 2026-12-03 from the official text published by the Directorate General of Local Administrations and Councils
(DGLAC PDF, as amended to Law 326 of 28/06/2001). Quoted word for word.

- **Art. 3**: «يفرض على شاغلي الأبنية رسم سنوي على القيمة التأجيرية…» — the rental-value fee falls on the *occupants*
  of buildings, and buildings include fixed structures used as buildings and «الأراضي الفضاء المستعملة لغايات
  استثمارية غير زراعية».
- **Art. 4**: «يفرض الرسم على شاغل البناء مستأجراً كان أو مالكاً.»
- **Art. 11**: «ينشأ الحق بالرسم في السنة نفسها التي يجري فيها الإشغال ويفرض عن مدة الإشغال الفعلية مع إحتساب كسر
  الشهر شهراً كاملاً.» (S9, S10)
- **Art. 14**: the owner informs the municipality in writing of the occupancy and of every change of use or of
  occupant by 31 December; «كل من يخالف أحكام هذه المادة يتعرض لغرامة قدرها 500 ل.ل.» — a non-declaration fine of 500
  pounds, worth nothing today, so nothing is built for it.
- **Art. 101**: «تفرض الرسوم والغرامات التي تستوفى مرة واحدة بموجب أوامر قبض… وتفرض الرسوم التي تستوفى سنويا بموجب
  جداول تكليف…» (S4)
- **Art. 102**: «تنظم جداول التكليف الأساسية سنويا على أساس مطرح الرسم ومقداره وماهيته التي كانت عليه بتاريخ 31 كانون
  الأول من السنة السابقة.» (D14, S9)
- **Art. 106**: the fee is paid in one sum within two months of the notice in the Official Gazette that the basic
  rolls are put into collection, or of a supplementary roll's personal notification.
- **Art. 107**: «تبدأ مهلة الشهرين… في اليوم التالي لنشر الإعلان في الجريدة الرسمية أو لتاريخ تبليغ التكليف الإضافي
  أو التكميلي وتنتهي بانتهاء الدوام الرسمي في اليوم الذي يطابق تاريخه تاريخ ابتداء المهلة… وإذا انتهت المهلة المذكورة
  في يوم عطلة مددت حكما إلى أول يوم عمل يليه.»
- **Art. 108**: instalments in special cases, the head of the municipality's executive authority deciding.
- **Art. 109**: «إن المبالغ التي لم تسدد لغاية انتهاء المدة المحددة في المادة 107 من هذا القانون تضاف إليها غرامة قدرها
  اثنان بالمئة عن كل شهر تأخير، على أن يعتبر كسر الشهر شهرا كاملا. تترتب غرامة التأخير على القيمة التي لم تسدد من
  الرسم، ولا تعتبر هذه الغرامة من ملحقات الرسم التي تترتب عليها غرامة تأخير جديدة.» (D10)
- **Art. 165**: fines the courts impose for building, traffic, public-health and other municipal violations go to the
  municipality where the violation took place (D11).

Elsewhere: budget laws have cut the penalty before (the 2004 budget law, art. 42: 90% off penalties up to
31/12/2003), so an amnesty is a «شطب» by decision, not a change of rule; decree-law 118/1977 art. 74 makes the
municipal police «ضابطة عدلية» who write the «محضر ضبط» a violation fine rests on.

**Still open.** The legal adviser's confirmation of D14 and S9 (a gate in BF-71).

---

## 33. System Admin console: what the product owner must decide (2026-12-04)

**Decided on 2026-12-04, in the session of D3-204, apart from what is listed under «Still open» at the end.** The decisions were taken by Abedallatif Srour in the place of Hashem Nasrallah, to whom D3-204 belongs, and Hashem is asked to confirm them in the review of this change. Each question was answered with the option recommended in its entry; where the entry gave none (P10's currencies and cycles, P7's tier names, P2's path), the **Decided** line gives the answer. Each line also names what it leaves open. This was the brief for Jira D3-190 (questions P1–P14, with the epic D3-189's
Stories 3–13 in mind). It is written so the decision session (D3-204) can answer each question in one sitting.
Each entry has the options, the **recommendation**, the **interim choice** (what the plan, D3-191, may draft
against, and nothing more: it stays **Undecided** and no code is written on it), the stories it blocks, and a
**Decided** line. The heading keeps its text, so the links to it stay valid.

**Why it cannot wait for the code.** The registry is tracked by Prisma checksum and holds one migration today
(`0001_init`, [database.md](database.md)). A registry migration, once applied anywhere, is frozen
([database.md](database.md#a-registry-migration)), so a wrong column or constraint here is fixed forward, never
edited. Story numbers below are the epic's titles: 3 migration (D3-192), 4 shared schemas (D3-193), 5 operator
auth (D3-194), 6 municipalities backend (D3-195), 7 entitlements (D3-196), 8 subscriptions (D3-197), 9 console
shell (D3-198), 10 municipalities screens (D3-199), 11 municipality panel (D3-200), 12 hiding features
(D3-201), 13 docs, staging test and release (D3-202).

### What the code does today

Checked against `develop@0659e90f` on 2026-12-04; every name was found with a grep.

- **A municipality is a registry row.** `tenants` in `registry/schema.prisma`: `slug`, `schemaName` and
  `adminPathSegment` unique, `referencePrefix`, `config` JSON, `isActive`, `provisionedAt`. No tier, no feature
  flags, no reason for deactivation.
- **`TenantService.resolve`** reads `tenant:resolve:<slug>` from Redis for `TENANT_CACHE_TTL_SECONDS`, falls back
  to the registry, and keeps a copy in a per-process `lastKnownGood` map with no expiry that is served only when
  the registry is unreachable. It then runs `assertServable()` and `assertSchemaNameConsistent()`. Its own comment
  says a tenant deactivated mid-window stays servable for up to the TTL.
- **`assertServable()`** answers 403 `TENANT_NOT_ACCEPTING` for an inactive tenant and
  `TenantNotProvisionedError` for one with no `provisionedAt`. `TenantRepository.listActive()` returns only rows
  that are active and provisioned; `RecurringBillingJob`, `OtpCleanupJob` and `StaffRefreshTokenCleanupJob` all
  start from it.
- **`JwtAuthGuard`** compares `claims.tenantSlug` with the URL's tenant and refuses a mismatch. Staff and citizens
  live in the tenant schemas, so there is nowhere in them for an identity that spans municipalities.
- **TOTP** is `OtplibTotpService`, bound to the `TOTP_SERVICE` token. The Jira text calls it `TotpService`; no
  class has that name.
- **`TenantSlug`** accepts 2–50 characters of lowercase letters, digits and single hyphens and keeps **no list of
  reserved names**; `scripts/db/tenant-schema-name.mjs` repeats the rule and `tenant-schema-name.spec.ts` fails
  if the two drift. `middleware.ts` reads the **first path segment as the municipality** and reserves only
  `api` and `_next` there, and `dashboard` and `admin` as the second segment. So a municipality could register the
  slug `platform` today.
- **`provisionTenant`** in `scripts/provision-tenant.ts` creates the schema and applies every tenant migration over
  `DIRECT_URL ?? DATABASE_URL`, then sets `provisionedAt`. It is a CLI; no API route calls it.
- **`tenants.config`** holds `enabledPropertyTypes` (read by `Tenant.allowsPropertyType`). There is no per-feature
  switch anywhere.
- **The feature folders import one another heavily.** Counted from the import paths in
  `application/features/*` (an import is not proof of a runtime read, but it is where a check would have to go):
  `fees` imports 10 of its siblings, `citizens` (the core register) imports `arrears`, `buildings`, `cases`,
  `fees` and `quality`, and `staff` imports `buildings`, `cases` and `treasury`. A disabled feature is therefore
  not a folder that nobody calls; see P6 and P9.

### The questions

- **P1: who the platform operator is and how they sign in.** *Options:* (a) a **separate identity in the
  registry** (`platform_operators`), its own password, mandatory TOTP, its own JWT secret and audience, refresh
  tokens and short sessions; (b) a flagged municipal `SUPER_ADMIN` (not possible as the code stands: its token is
  bound to one municipality and its row lives in that municipality's schema); (c) an external identity provider
  (a new vendor and a new secret to hold). *Recommendation:* (a). One row, created by a CLI script and never
  through an API. A platform token is refused on every `/t/:slug` route and a staff or citizen token on every
  platform route. TOTP reuses `TOTP_SERVICE`. *Interim:* (a). *Needs a person:* who the first operator is, and
  where their TOTP secret and recovery codes are kept. *Blocks:* Stories 3, 5, 9. **Decided (Abedallatif Srour, 2026-12-04):** a separate identity in the registry (`platform_operators`), mandatory TOTP, its own secret, audience and sessions, created by a CLI and never through an API. **Open:** who the first operator is, and where their TOTP secret and recovery codes are kept (a person).
- **P2: where the console lives.** Only `baladyia.com` (the portal) and `api.baladyia.com` exist
  ([deploy-vercel.md](deploy-vercel.md)). *Options:* (a) a reserved top-level path on the portal outside
  `app/[tenant]`; (b) a separate subdomain, which needs Vercel and DNS work outside this repo; (c) a path
  under an existing municipality (rejected: it would sit inside a tenant's URL space). *Recommendation:* (a). The
  name is added as a reserved word in `TenantSlug` **and** in `tenant-schema-name.mjs` (the parity spec covers
  both) and in `middleware.ts`. *Interim:* (a), with the name left blank. *Needs a person:* the path itself, and a
  check on staging and production that no municipality already holds that slug. *Blocks:* Stories 6, 9, 10.
  **Decided (Abedallatif Srour, 2026-12-04):** a reserved path on the portal, outside `app/[tenant]`, named **`platform`**. **Open:** a check on staging and production that no municipality already holds the slug `platform` (a person with access).
- **P3: what «create a municipality» does.** *Options:* (a) only the registry row, provisioning stays a CLI;
  (b) row plus provisioning inside the web request; (c) the row plus a **tracked job**
  (`PENDING → PROVISIONING → READY / FAILED`, with the error kept) that runs the `provisionTenant` logic and is
  safe to retry. *Recommendation:* (c); the CLI stays as a thin wrapper over the same service. (b) holds an HTTP
  request open through every tenant migration. *Unverified, to check before Story 6:* whether the API's database
  role in staging and production may `CREATE SCHEMA` at all (the script uses `DIRECT_URL`, which the API
  process may not hold). *Second question:* does the console also create the municipality's first `SUPER_ADMIN`
  (today `create-staff.ts`)? *Recommendation:* no in v1; that is a credential hand-over that deserves its own
  decision. *Interim:* (c), first admin by CLI. *Blocks:* Stories 3, 6, 10. **Decided (Abedallatif Srour, 2026-12-04):** the row plus a tracked, retryable provisioning job (`PENDING → PROVISIONING → READY / FAILED`); the console does not create the first `SUPER_ADMIN` in v1 (`create-staff.ts`). **Open:** whether the API's database role may `CREATE SCHEMA` (a fact to read from the environment).
- **P4: what is editable after creation.** *Recommendation:* `slug` and `schemaName` never change (the schema
  name derives from the slug, and a rename orphans every row; `assertSchemaNameConsistent` refuses a mismatch).
  `referencePrefix` is frozen once any reference was issued. `name`, `nameAr`, branding and `supportPhone` are
  editable. `adminPathSegment` is not rotated in v1 (its schema comment calls it scan-deterrence only, and a
  rotation breaks every staff bookmark). *Interim:* as recommended. *Blocks:* Stories 6, 10. **Decided (Abedallatif Srour, 2026-12-04):** `slug` and `schemaName` never change; `referencePrefix` is frozen once any reference was issued; `name`, `nameAr`, branding and `supportPhone` are editable; `adminPathSegment` is not rotated in v1.
- **P5: what «deactivate» means.** *Recommendation:* `isActive = false`. `assertServable()` already refuses every
  staff, citizen and public request and `listActive()` already stops the three jobs. Add a reason,
  `deactivatedAt`, `deactivatedBy` and an audit row. It takes effect **at once**: every write to a tenant evicts
  `tenant:resolve:<slug>`; the plan must show that the other pm2 instances then reread the registry (their
  `lastKnownGood` is used only on a connection error, so an eviction is enough). A municipality is **never deleted**
  from the console. *Needs a person:* what a citizen sees. Today it is a 403 `TENANT_NOT_ACCEPTING` (how the portal
  draws it is not verified here). Options: a plain «الخدمة موقوفة» page with no reason, or a generic 404.
  *Recommendation:* the plain page, so a citizen does not think the site is broken. *Interim:* as recommended.
  *Blocks:* Stories 3, 6, 10. **Decided (Abedallatif Srour, 2026-12-04):** `isActive = false` with a reason, `deactivatedAt` and `deactivatedBy`, an audit row, applied within 5 seconds on every process; citizens see a plain «الخدمة موقوفة» page with no reason; a municipality is never deleted from the console.
- **P6: the feature catalogue.** *Options:* (a) module-level, a fixed list in shared-schemas; (b) finer, inside a
  module (for example fees without the area brackets); (c) per route. *Recommendation:* (a), each feature
  declaring what it `requires`. Candidates, with the imports observed between the folders (not the same thing as
  `requires`, which is a product call):

  | Candidate | Folders | Imports from |
  |---|---|---|
  | Census and buildings | `buildings`, `corrections` | `audit`, `cases`, `citizens`, `fees`, `reporting` |
  | Cadastre map and zones | `cadastre`, `zones` | `buildings` (zones) |
  | Fees | `fees` | `arrears`, `audit`, `buildings`, `cases`, `citizen-requests`, `citizens`, `quality`, `reporting`, `request-forms`, `treasury` |
  | Old debts | `arrears` | `audit`, `buildings`, `citizens`, `fees`, `treasury` |
  | Treasury | `treasury` | `audit`, `fees` |
  | Municipal requests | `citizen-requests` | `audit`, `citizens`, `fees`, `request-forms` |
  | Request forms | `request-forms` | `audit` |
  | Cases | `cases` | `fees` |
  | Data quality | `quality` | `audit`, `buildings`, `cases`, `citizens`, `fees` |
  | Reporting and dashboard | `reporting` | `fees` |
  | News and complaints (Day3ati) | `news`, `complaints`, `day3ati` | `complaints` imports `news` |
  | Core, never disabled | `citizens`, `registration`, `staff`, `identity`, `audit`, `tenant`, `documents` | |

  *Two things to settle with it.* The core folders import optional ones (`citizens` imports five of them), so
  «core» does not mean «independent»: each such read needs a feature check (P9). And Jira's list also names
  the citizen portal's online payment, which [§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)
  has paused; whether it is a feature now or later is open. *Interim:* the table above as the working list, no
  keys fixed. *Blocks:* Stories 3, 4, 7, 11, 12. **Decided (Abedallatif Srour, 2026-12-04):** module-level, the working list of eleven in the table above, each declaring what it `requires`, with the core folders never switchable. The citizen portal's online payment is not on the list ([§21](#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13) pauses it); it is added when it reopens. **Keys decided the same day** ([platform-admin-plan.md](platform-admin-plan.md) §10.1): `buildings`, `cadastre`, `cases`, `fees`, `arrears`, `treasury`, `requests`, `quality`, `reporting`, `news_complaints`. **Request forms is folded into `requests`**, because since F1 every request is filed on a form and two keys would require each other, so there are ten keys, not eleven. `cadastre`, `cases` and `fees` require `buildings`; `arrears` and `requests` require `fees`; `treasury` requires nothing, and the settings route it shares with fees (`GET`/`PATCH fees/settings`) is core.
- **P7: tiers.** *Options:* (a) fixed named plans, no overrides; (b) a tier is a **named preset**, the stored truth
  is the municipality's enabled set, and a manual override shows as «مخصّص»; (c) free toggles only.
  *Recommendation:* (b). *Needs a person:* the tier names and what each contains. *Interim:* (b) with no names and
  no contents written anywhere. *Blocks:* Stories 3, 4, 11. **Decided (Abedallatif Srour, 2026-12-04):** a tier is a named preset over the stored set, and a hand change shows as «مخصّص». The tiers are named **Basic, Standard and Full**. **Open: what each tier contains**, which is for the municipalities and the product owner; nothing is written into code or the backfill until it is known.
- **P8: disabling a feature that has data or work in progress** (open bills, an open treasury day, pending
  requests, a scheduled billing run). *Recommendation:* data is **never deleted or changed**; it is hidden, and
  turning the feature on again shows it exactly as it was. Before a disable the console shows a **preview with
  counts** of the open work, and background jobs skip a disabled feature. *Options for the open work:* it
  blocks the disable; it only warns (recommended, with a written reason); it warns and requires the operator to
  type the municipality's slug. *Interim:* warn. *Blocks:* Stories 7, 11. **Decided (Abedallatif Srour, 2026-12-04):** data is never deleted or changed, only hidden, and re-enabling shows it as it was; before a disable the console shows a preview with the counts of open work, which only warns, and the operator confirms the counts shown; background jobs skip a disabled feature. **Open:** the Whish callback of a municipality whose fees were switched off, and whether periods missed while fees were off are billed on return (both wait for online payment to reopen).
- **P9: what «completely hidden» means.** *Recommendation:* the API answers **404, as for a route that does not
  exist** (a 403 would reveal that the feature exists). Sidebar rows, the command palette, dashboard widgets,
  portal entries, tabs inside other pages (a citizen's fees tab, the building's fees) and links all go. Every
  `/t/:slug` route declares a feature or is marked core, and a rule in `route-inventory.spec.ts` fails a route that
  does neither. The cross-feature reads that P6 found (the citizen file, reporting, the dashboard) check the
  feature too. *Needs a person:* audit-log entries that belong to a disabled feature: hidden with the feature
  (recommended), shown under a generic label, or always visible to the auditor. *Interim:* as recommended.
  *Blocks:* Stories 7, 12. **Decided (Abedallatif Srour, 2026-12-04):** the API answers 404, exactly as for a route that does not exist, and the portal hides the sidebar rows, the palette, the dashboard widgets, the portal entries, tabs and links; the audit-log entries of a disabled feature are hidden with it.
- **P10: the billing model.** *Options:* payment models (one-time and recurring, recurring only, one-time only),
  cycles (monthly, quarterly, annual), currency (USD, LBP, or either per plan). *Recommendation:* a **versioned
  plan** (an `effectiveFrom` date, so a price change never rewrites history) holding model, cycle, currency, setup
  fee, recurring amount and start date. Money is `Decimal(14,2)` with an explicit currency, never a float, and
  nothing is converted between currencies. The statement is **derived**, not produced by a job: the periods due
  since the start date, less the recharges in the ledger, give the balance and the «مدفوع حتى» date. *Needs a
  person:* the models offered, the cycles, the currency, the prices and the setup fee. *Interim:* the shape above
  with no values. *Blocks:* Stories 3, 4, 8, 11. **Decided (Abedallatif Srour, 2026-12-04):** a versioned plan with an `effectiveFrom` date and a derived statement; payment models **setup fee and recurring, recurring only, and setup fee only**; cycles **monthly, quarterly and annual**; currencies **USD and LBP** (the code also knows EUR, which is not offered); money `NUMERIC(14,2)` with a currency, never converted; a monthly period keeps the plan's start day, **clamped to the last day of a shorter month**. **Open: the prices and the setup fee**, which are entered per municipality in the console and are not decided here.
- **P11: what a «recharge» is.** *Options:* a payment against what is due, or a prepaid wallet that buys time.
  *Recommendation:* a **payment entry** in an append-only ledger (amount, currency, date received, method,
  reference, note), corrected by a reversing entry and never edited or deleted. Balance and «paid through»
  come from the ledger. *Interim:* as recommended. *Blocks:* Stories 3, 8, 11. **Decided (Abedallatif Srour, 2026-12-04):** a payment entry in an append-only ledger (amount, currency, date received, method, reference, note), corrected by a reversing entry and never edited or deleted; balance and «paid through» are derived from it. **Open:** the list of payment methods.
- **P12: does an overdue balance change anything by itself?** *Recommendation:* no in v1. The console shows
  «متأخر» and the days overdue and the operator acts by hand; automatic suspension is a later decision.
  *Interim:* no. *Blocks:* Stories 8, 11. **Decided (Abedallatif Srour, 2026-12-04):** no: v1 only shows «متأخر» and the days overdue, and the operator acts by hand; automatic suspension is a later decision.
- **P13: does the municipality see its own plan or balance?** *Recommendation:* no in v1. *Interim:* no.
  *Blocks:* Stories 8, 12. **Decided (Abedallatif Srour, 2026-12-04):** no: a municipality does not see its own plan or balance in v1.
- **P14: audit and languages.** *Recommendation:* every console write gets a registry-level audit row (who, what,
  before and after, when), kept without expiry; sign-ins, failures and TOTP events are audit rows too. A row holds
  registry fields only, never a citizen's data (non-negotiable 7); free-text notes on a recharge are the one place
  a name could slip in, so the screen says so. The console is Arabic and English, both complete (non-negotiable 9).
  *Interim:* as recommended. *Blocks:* Stories 3, 4, 9, 10, 11. **Decided (Abedallatif Srour, 2026-12-04):** every console write and every sign-in event is a registry audit row kept without expiry, holding registry fields only; the console is Arabic and English, both complete.

### Still open after the session

Each is an input or a fact only a person can supply, and none is settled in code. The plan carries each as open.

- **What each tier contains** (P7), and the **prices and the setup fee** (P10).
- **Who the first operator is, and where their TOTP secret and recovery codes are kept** (P1).
- **That no municipality holds the slug `platform`**, on staging and on production (P2).
- **Whether the API's database role may `CREATE SCHEMA`** in staging and production (P3), and **whether a staging API process exists** ([security.md](security.md)).
- **The Whish callback and the missed periods** of a municipality whose fees were switched off (P8), until online payment reopens.
- **The payment methods** (P11).
- **The twelve design choices** of [platform-admin-plan.md](platform-admin-plan.md) §2.3, which the review of the plan settles and which need no product owner.
