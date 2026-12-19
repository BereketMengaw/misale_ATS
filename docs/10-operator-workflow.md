# Operator workflow

How one part-time person runs the agency, step by step: what the dashboard does now, what is missing,
and the fix. Checked against the code on 19 December 2026, while the agency desk
(`11-agency-desk-spec.md`) was being built. Labels used below:

- **Works**: in the code before tonight.
- **Desk**: server code exists tonight (migration `0022`, `lib/`, `actions.ts`). At the time of this
  check its pages were not written and nothing here was run.
- **Gap**: nobody has built it.

"Today" means the home page, `lib/dashboard/today.ts`. Short paths such as `jobs/actions.ts` are under
`app/(dash)/dashboard/`.

## Every day (aim: 15 minutes, on a phone)

### 1. A parent phones

- **Desk:** `leads/actions.ts` saves a lead with only a phone number required, plus source, school and
  campaign. New leads and due call-backs go near the top of Today (`lib/dashboard/agency.ts`).
- **Gap: the same parent twice.** `lead_to_job` in `0022` inserts a new `clients` row for every lead.
  A parent who returns for a second child becomes two parents, and the Telegram link stays on the old
  one. Fix: look the phone up first. Show "Already a parent: name, jobs" on the lead form and reuse
  that client.
- **Form design:** he is on the phone while typing. Put phone and school first, use the sub-city
  buttons from `DEFAULT_AREAS`, and ask "Where did you see us?" as buttons with a school search.

### 2. The call becomes a job

- **Desk:** `leadToJob` makes the parent and a draft job in one tap. A second tap returns the same job.
  It lists what is missing first (name, grade, subject, area, days, budget).
- **Works:** `jobs/new/job-form.tsx` for jobs that do not start from a call.
- **Gap: typed areas.** That form takes the area as free text ("Bole, Addis Ababa"), while tutors
  choose from a fixed list. Fix: the same sub-city buttons, with an optional landmark.
- **Gap: the parent comes last.** That form has no parent field. He must publish, then scroll to the
  Parent panel. Fix: send him to the lead form first, or add a parent picker.

### 3. Post it to Telegram

- **Works:** approve, then publish to pre-ticked channels (`lib/telegram/publish.ts`). Applications are
  counted per channel. Matching tutors can be messaged from `jobs/[id]/talent-panel.tsx`.
- **Too many taps:** approve and publish are separate steps. Fix: one "Approve and post" button with the
  channels listed under it. Keep plain "Approve".
- **Gap: drafts are invisible.** Today lists approved drafts only, so a forgotten draft is never
  mentioned. Fix: add unapproved drafts to Today.

### 4. Review applicants

- **Works:** ranked list, "Ask top 3" and Hire on Today and on `jobs/page.tsx`.
- **Gap: silent dead ends.** Today skips a job once any tutor has been asked. If all of them decline or
  go quiet, nothing appears. Fix: a "Nobody said yes: ask the next 3" card after 24 hours.
- **Gap: jobs nobody applied to.** The jobs page flags 7 days with no applicants; Today does not.
  Expired jobs (`lib/bot/jobs.ts` hides them) stay "Live" for him. Fix: one Today card with
  "Message matching tutors", "Post again" and "Close".

### 5. Hire and introduce

- **Works:** `lib/hiring/service.ts` hires, messages the tutor and writes the parent's Amharic
  introduction.
- **Gap: the introduction is dropped.** The `hire` action ignores the returned `parentMessage`. After a
  hire from Today, the text exists only inside that job's Parent panel. Fix: put it in `outbox`, so it
  shows under "To send".
- **Bug: a parent added after the hire is never billed.** `setClient` in `jobs/actions.ts` updates the
  job but not its placement. `generateMonth` then skips that placement every month. Fix: update both
  in one step.

### 6. Send what is waiting

- **Works:** "To send" on Today, with an open-in-Messages link, a QR code and "Mark sent"
  (`components/send-card.tsx`).

### 7. Check flyer photos

- **Desk:** the worker taps Done and sends a photo (`lib/bot/flows/flyer.ts`). Today shows how many to
  check. Approve or reject tells the worker.
- **Design:** show photos one after another with two large buttons. Do not make him open each school.

## Every week (aim: 30 minutes, one sitting)

### 8. Plan the week and the flyers

- **Desk:** tasks by day (`plan/actions.ts`), campaigns, and assigning many schools to one worker
  (`marketing/actions.ts`). "Send work" sends each school with a map link, flyer count and pay.
- **School list:** `supabase/seed/addis-schools.json`, best first. Schools with no map pin need an
  address before a worker can be sent.
- **Gap: the plan shows typed tasks only.** Fix: show that day's flyer work and due call-backs in the
  same week view, read only, so he never types a task for something the system knows.
- **Gap: choosing schools.** He needs "priority 4 and 5, this sub-city, not visited in 60 days". The
  filters have sub-city, priority and "free in this campaign". Add "last visited".

### 9. Pay the flyer workers

- **Desk:** pay is fixed when the school is assigned and owed when the photo is approved
  (`lib/money/flyers.ts`). One "Mark paid" settles a worker. Today shows who is owed.

### 10. See which school brought parents

- **Desk:** flyer cost, calls, families won and cost per family, by school and campaign
  (`lib/marketing/results.ts`).
- **Gap: it stops at "won".** A school that brings families who stay is worth more. Fix: add commission
  earned by school, following lead → client → paid invoices.
- **Gap: printing is not counted.** Fix: one optional "printing cost" field per campaign.
- **Cheap improvement:** print a short school code on each flyer, so a parent can say it and the
  website link can carry it.

### 11. Placements at risk

- **Works:** a tutor can tell the bot they are leaving, and that card tops Today
  (`lib/notices/service.ts`).
- **Gap: he cannot act on it.** The only button is "I have dealt with it".
- **Gap: nothing ends a placement.** `paused` and `ended` exist in `0007` but no code sets them, so
  the family keeps being invoiced after the tutor has gone.
- **Gap: a parent's complaint has nowhere to go.** Only tutors can raise a risk.
- **Fix, on the card and the placement:** "End placement" (last day, reason) and "Find a replacement".
  Make the replacement a **new job** copied from the old one with the same parent. The job page reads
  one placement per job, so a second placement on the old job would break it.

## Every month (aim: one hour)

### 12. Bill the families

- **Works:** Money creates the month's invoices and runs safely twice (`lib/invoices/service.ts`).
- **Gap: no reminder.** If he forgets, nobody is billed. Fix: a Today card, "December invoices are not
  made yet", with the button on it.
- **Gap: hidden failures.** The result says "3 skipped" without saying why, though the reasons are
  already returned. Fix: list them with links.
- **Gap: part months.** A monthly rate is billed in full even when lessons start on the 20th. Fix: a
  tested proration function in `lib/money/`. The owner must choose the rule first.
- **Too many taps:** each invoice is queued on its own. Fix: "Queue all".

### 13. Collect commission and pay tutors

- **Works:** incoming SMS is matched to invoices; a payout appears when an invoice is paid. Commission
  is kept from the parent's payment (`05-money.md`), so "collecting commission" means chasing invoices.
  Late invoices are on Today.
- **Gap:** payouts due and unmatched payments are on Money only. Fix: one Today card for each.

### 14. Close the month

- **Gap:** "Your commission" adds up the last 100 invoices, not a month. Fix: a month picker with
  commission earned, flyer cost, families won and families lost.

## Across the whole dashboard

- **Who may act.** New desk actions check the `operators` table. Older ones (`money/`, `jobs/`,
  `people/[id]/`, `settings/`, `inbox/`, `dashboard/actions.ts`) do not block a signed-in person who is
  not an operator; the layout only hides the pages. Fix: use `currentOperator` in all of them.
- **Parents cannot be edited.** A wrong phone number is permanent. Fix: an edit form on the parent.
- **Closing a job.** `closed_cancelled` and `expired` have labels but no button. The jobs page would show
  both as "Filled". Fix: "Close job" with a reason, updating the channel posts as `markPostsFilled` does.
- **Website requests** go only to a Google Sheet. Fix: save them as leads with source `website`.

## Build order

### Must

1. Finish the desk pages: Leads, Marketing, Plan. *Every family starts here, and they have no screen.*
2. End placement and Find a replacement. *Families are billed for a tutor who left.*
3. Copy a late-added parent to the placement. *Those families are never billed.*
4. Queue the Amharic introduction at hire. *Otherwise the parent is not told.*
5. Today cards: invoices not made, payouts due, unmatched payments. *Forgotten money is the costliest miss.*
6. Today cards: nobody said yes, no applicants, expired, unapproved drafts. *Stuck jobs are invisible.*
7. Reuse a parent by phone number. *Duplicates split one family's jobs and messages.*
8. Operator check on the older actions. *They move money and personal data.*

### Should

1. Website requests as leads. *One list for every enquiry.*
2. Close or cancel a job. *Dead posts keep attracting tutors.*
3. Approve and post in one tap; queue all invoices. *The two most repeated taps.*
4. Sub-city buttons on the job form. *Typed areas weaken tutor matching.*
5. Reasons for skipped invoices. *The data is already there.*
6. Edit a parent; record a family's complaint. *Both happen by phone and have no home.*
7. Commission by school and by month; printing cost. *Shows where the next flyers should go.*
8. Flyer work and call-backs in the week view. *No double entry.*
9. Part-month billing. *Fair to families, but needs the owner's rule.*

### Skip

- Chat or an Inbox badge. *The operator never holds conversations in the system.*
- Parent login. *Parents use the phone and Telegram.*
- AI school scoring. *Real calls per school will beat any guess.*
- Route planning for workers. *A map link per school is enough.*
- Call recording and ad integrations. *Cost and consent problems for little gain.*
- Automatic sending on a timer. *Nothing goes to a person without his tap.*
