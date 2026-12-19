# Agency desk — build contract

The whole agency from one dashboard: flyers → parent calls → job → tutors → hire → commission.
Backend and frontend build against this file. Where `10-operator-workflow.md` asks for more, the
manager adds it here first.

## Navigation

Today · Leads · Jobs · Tutors · Marketing · Money · More (Inbox, Placements, Plan, Settings).
Existing URLs keep working. Must be comfortable on a phone, one-handed: bottom bar on small screens.

## Tables — migration `0022_agency_desk.sql`

Every table: `bigserial` id, `created_at`, `updated_at` with the `set_updated_at` trigger, RLS on,
operator select policy copied from `0002`. Money in integer cents. Statuses are `text` with a check.

- **schools** — name, sub_city, area, levels, curriculum, fee_band (premium|high|mid|unknown),
  fee_note, phone, website, lat, lng, priority 1–5 (5 is best, listed first), priority_reason, source_url, confidence, notes,
  active. Unique on (lower(name), coalesce(sub_city,'')).
- **flyer_workers** — full_name, phone, telegram_id unique null, invite_token unique (random, ≥128
  bits), active.
- **campaigns** — name, starts_on, ends_on null, flyers_per_school default 100,
  pay_per_school_cents, status (active|finished).
- **flyer_assignments** — campaign_id, school_id, worker_id, flyers_planned, planned_on,
  pay_cents (copied from the campaign when assigned; never recomputed), status
  (planned|sent|submitted|approved|rejected|cancelled), sent_at, submitted_at, photo_path,
  reject_reason, reviewed_at, paid_at, paid_ref. Unique (campaign_id, school_id) where status is not
  cancelled. `paid_at` requires status approved (check constraint).
- **leads** — parent_name null, phone, area, grade, subject, days_per_week, budget_cents null,
  source (flyer|website|referral|telegram|other), school_id null, campaign_id null, status
  (new|call_back|won|lost), call_back_on null, lost_reason null, notes, client_id null,
  job_post_id null.
- **tasks** — title, due_on, kind (marketing|leads|hiring|money|other), done_at null.

## Flyer worker in the bot (English, buttons)

1. Operator adds a worker, gets `t.me/<bot>?start=flyer_<token>` to share. Tapping links their
   Telegram. A token already linked to a different Telegram account is refused.
2. Operator taps **Send work**. The bot sends each school: name, area, map link, flyers, date, pay,
   with one button **Done, send photo** (`fly:<assignmentId>`).
3. The tap sets a `flyer` flow in `bot_sessions`; the next photo is stored in the existing private
   bucket under `flyers/`, the assignment becomes `submitted`, and the bot says so.
   Anything but a photo gets one line asking for a photo.
4. Approve or reject (reject picks a reason from a list). The bot tells the worker; rejected goes
   back to the same Done button.

Ownership is checked against telegram_id on every tap and photo: a button is not a permission.
Flyer handlers run before tutor handlers only for someone actually in the flyer flow, so a worker
who is also a tutor keeps every tutor feature.

## Rules

- A lead becomes a client and a job in one action, without retyping. Running it twice must not
  create two jobs.
- Nothing is ever sent to a person except by an explicit operator tap. No cron sends.
- Worker pay arithmetic is pure, in `lib/money/flyers.ts`, tested to the cent.
- Cost per lead and cost per won family, by school and by campaign, are pure functions in
  `lib/marketing/results.ts`. Zero leads shows "—", never Infinity.
- Today gathers: calls due back, new leads, flyer photos to review, workers owed money, tasks due,
  plus everything it shows now.
- Server actions verify the caller is in `operators` before writing (middleware alone is not
  enough), validate with zod, and return `ActionState`.

## Module contract

Backend owns `supabase/`, `lib/`, `scripts/`, `tests/`, and every `actions.ts`. Frontend owns
`app/(dash)/**/*.tsx`, `components/`, `globals.css`, `tailwind.config.ts`. Neither edits the
other's files; a needed change goes in the final report.

Loaders (server only): `lib/marketing/service.ts` → `loadMarketing()`, `loadCampaign(id)`,
`listSchools(filters)`, `listWorkers()`; `lib/leads/service.ts` → `loadLeads()`, `loadLead(id)`;
`lib/plan/service.ts` → `loadPlan(weekStart)`.

Actions, all `(prev: ActionState, formData: FormData) => Promise<ActionState>`:
- `dashboard/marketing/actions.ts`: createCampaign, finishCampaign, assignSchools (campaignId,
  workerId, plannedOn, schoolIds[]), sendWork (campaignId, workerId), cancelAssignment,
  reviewAssignment (assignmentId, verdict, reason), markWorkerPaid (workerId, ref), addWorker,
  saveSchool
- `dashboard/leads/actions.ts`: createLead, updateLead, setLeadStatus, leadToJob (leadId)
- `dashboard/plan/actions.ts`: addTask, toggleTask

## Round 2 — from the operator workflow (manager's decisions)

Migration `0023_agency_rules.sql`. Reasons for each item are in `10-operator-workflow.md`.

Backend:
1. **Reuse a parent by phone.** `lead_to_job` matches an existing client on the normalised phone.
   `findParentByPhone(phone)` in `lib/leads/service.ts` gives the form "Already a parent".
2. **Parent added after the hire** is copied to the placement in the same step.
3. **Introduction at hire** goes into `outbox` in the same step, once. Contact release is respected.
4. **End placement** (last day, reason) and **Find a replacement** (a new draft job copied from the old
   one, same parent, once per placement). Ended placements are not invoiced for months after their last
   day. The month that contains it is charged by the lesson and flagged (`monthlyLine` in
   `lib/money/invoice.ts`).
5. **Today kinds:** `invoices-not-made` (with the button), `payouts-due`, `unmatched-payments`,
   `nobody-said-yes` (24 hours, ask the next 3), `no-applicants` (7 days), `expired-job`, `draft-job`.
6. **Operator check** in every older server action.
7. **Close a job** with a reason (`closed_cancelled`), updating its channel posts the way filled does.
8. **Approve and post** in one action; **queue all** invoices; reasons returned for skipped invoices.
9. **Edit a parent** (name, phone, area).
10. **Week view** also returns that week's flyer assignments and call-backs.
11. **Month summary** `loadMonth(yyyy-mm)`: commission earned, flyer pay, families won and lost.
12. **Website leads:** `POST /api/leads`, public, for the website's request form. JSON, 4 KB limit,
    zod-checked, honeypot field, CORS only for https://misaletutors.netlify.app and localhost,
    throttled per phone and overall in Postgres. Creates a lead with source `website`; returns only
    `{ ok }`. A repeat from the same phone within a day updates the open lead instead of adding one.

Frontend: a control for each of the above, in the place `10-operator-workflow.md` names.
