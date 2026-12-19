-- 0022 — The agency desk: flyers → parent calls → job.
--
-- Everything before this starts at a job the operator already has. These tables
-- are where a job comes from: a school, a person paid to hand out flyers at its
-- gate, the family that rang because of one, and what is due to be done about it.
--
-- See docs/11-agency-desk-spec.md. Statuses are text with a check rather than
-- enums, and money is integer cents.

-- ---------------------------------------------------------------------------
-- schools — where flyers go, best first.
-- ---------------------------------------------------------------------------
create table schools (
  id              bigserial primary key,
  name            text not null check (length(trim(name)) > 0),
  sub_city        text,
  area            text,
  levels          text,
  curriculum      text,
  fee_band        text not null default 'unknown'
                    check (fee_band in ('premium', 'high', 'mid', 'unknown')),
  fee_note        text,
  phone           text,
  website         text,
  lat             double precision check (lat between -90 and 90),
  lng             double precision check (lng between -180 and 180),
  priority        smallint not null default 3 check (priority between 1 and 5),
  priority_reason text,
  source_url      text,
  confidence      text,

  -- The operator's own. Seeding the list again never touches these two.
  notes           text,
  active          boolean not null default true,

  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index schools_name_sub_city_key on schools (lower(name), coalesce(sub_city, ''));

-- ---------------------------------------------------------------------------
-- flyer_workers — who hands them out.
-- The invite token is the whole of the permission to link a Telegram account,
-- so it has to be unguessable: 24 random bytes, written by the server.
-- ---------------------------------------------------------------------------
create table flyer_workers (
  id           bigserial primary key,
  full_name    text not null check (length(trim(full_name)) > 0),
  phone        text,
  telegram_id  bigint unique,
  invite_token text not null unique check (length(invite_token) >= 32),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table campaigns (
  id                   bigserial primary key,
  name                 text not null check (length(trim(name)) > 0),
  starts_on            date not null,
  ends_on              date,
  flyers_per_school    integer not null default 100 check (flyers_per_school > 0),
  pay_per_school_cents bigint not null check (pay_per_school_cents >= 0),
  status               text not null default 'active' check (status in ('active', 'finished')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint campaign_ends_after_it_starts check (ends_on is null or ends_on >= starts_on)
);

-- ---------------------------------------------------------------------------
-- flyer_assignments — one school, one worker, one day.
-- ---------------------------------------------------------------------------
create table flyer_assignments (
  id             bigserial primary key,
  campaign_id    bigint not null references campaigns(id) on delete restrict,
  school_id      bigint not null references schools(id) on delete restrict,
  worker_id      bigint not null references flyer_workers(id) on delete restrict,
  flyers_planned integer not null check (flyers_planned > 0),
  planned_on     date not null,

  -- Copied from the campaign when assigned and never recomputed: the figure the
  -- worker was told is the figure the worker is paid.
  pay_cents      bigint not null check (pay_cents >= 0),

  status         text not null default 'planned'
                   check (status in ('planned', 'sent', 'submitted', 'approved', 'rejected', 'cancelled')),
  sent_at        timestamptz,
  submitted_at   timestamptz,
  photo_path     text,
  reject_reason  text,
  reviewed_at    timestamptz,
  paid_at        timestamptz,
  paid_ref       text,

  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint flyer_paid_only_when_approved check (paid_at is null or status = 'approved'),
  -- There is nothing to review, and nothing to pay for, without the photo.
  constraint flyer_photo_before_review
    check (status not in ('submitted', 'approved') or photo_path is not null)
);

-- A school is covered once per campaign. Cancelling frees it for somebody else.
create unique index flyer_assignments_school_once
  on flyer_assignments (campaign_id, school_id) where status <> 'cancelled';
create index flyer_assignments_worker_idx on flyer_assignments (worker_id, status);
create index flyer_assignments_review_idx on flyer_assignments (campaign_id) where status = 'submitted';
create index flyer_assignments_owed_idx on flyer_assignments (worker_id)
  where status = 'approved' and paid_at is null;

-- ---------------------------------------------------------------------------
-- leads — a parent who rang. Only the number is required: a call can end
-- before the rest is said, and half a lead is worth more than none. What a job
-- still needs is asked for when the lead becomes one.
-- ---------------------------------------------------------------------------
create table leads (
  id            bigserial primary key,
  parent_name   text,
  phone         text not null check (length(trim(phone)) > 0),
  area          text,
  grade         text,
  subject       text,
  days_per_week smallint check (days_per_week between 1 and 7),
  budget_cents  bigint check (budget_cents > 0),

  source        text not null default 'flyer'
                  check (source in ('flyer', 'website', 'referral', 'telegram', 'other')),
  school_id     bigint references schools(id) on delete set null,
  campaign_id   bigint references campaigns(id) on delete set null,

  status        text not null default 'new' check (status in ('new', 'call_back', 'won', 'lost')),
  call_back_on  date,
  lost_reason   text,
  notes         text,

  client_id     bigint references clients(id) on delete set null,
  -- One lead, one job, and one job from one lead.
  job_post_id   bigint unique references job_posts(id) on delete set null,

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- A call back with no day is a call nobody makes.
  constraint lead_call_back_has_a_day check (status <> 'call_back' or call_back_on is not null)
);

create index leads_status_idx on leads (status, created_at desc);
create index leads_call_back_idx on leads (call_back_on) where status = 'call_back';
create index leads_school_idx on leads (school_id) where school_id is not null;
create index leads_campaign_idx on leads (campaign_id) where campaign_id is not null;

create table tasks (
  id         bigserial primary key,
  title      text not null check (length(trim(title)) > 0),
  due_on     date not null,
  kind       text not null default 'other'
               check (kind in ('marketing', 'leads', 'hiring', 'money', 'other')),
  done_at    timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_open_idx on tasks (due_on) where done_at is null;

-- ---------------------------------------------------------------------------
-- updated_at, and the same two rules every table has: RLS on, operators read.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['schools', 'flyer_workers', 'campaigns', 'flyer_assignments', 'leads', 'tasks']
  loop
    execute format(
      'create trigger %I before update on %I for each row execute function set_updated_at()',
      t || '_updated_at', t);
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy %I on %I for select using (exists (select 1 from operators o where o.id = auth.uid()))',
      t || '_operator_select', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Giving schools to a worker. In SQL because "already taken" is a partial
-- unique index, which PostgREST cannot name as a conflict target, and because
-- the pay has to be copied in the same statement that reads it.
--
-- Returns how many were assigned; the caller knows how many it asked for.
-- ---------------------------------------------------------------------------
create or replace function assign_flyer_schools(
  p_campaign_id bigint,
  p_worker_id   bigint,
  p_planned_on  date,
  p_school_ids  bigint[]
)
returns integer
language plpgsql
set search_path = public
as $$
declare n integer;
begin
  insert into flyer_assignments (campaign_id, school_id, worker_id, flyers_planned, planned_on, pay_cents)
  select c.id, s.id, w.id, c.flyers_per_school, p_planned_on, c.pay_per_school_cents
  from campaigns c
  join flyer_workers w on w.id = p_worker_id and w.active
  join schools s on s.id = any (p_school_ids) and s.active
  where c.id = p_campaign_id and c.status = 'active'
  on conflict do nothing;

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- A lead becomes a client and a job, once.
--
-- The row lock is the point: two taps arrive together, the second waits for
-- the first, and then finds the job already there. Doing this as three requests
-- from the server could leave a client with no job, or make two of each.
-- ---------------------------------------------------------------------------
create or replace function lead_to_job(
  p_lead_id     bigint,
  p_client_name text,
  p_job         jsonb,
  p_operator    uuid
)
returns table (job_post_id bigint, client_id bigint, created boolean)
language plpgsql
set search_path = public
as $$
#variable_conflict use_column
declare
  l        leads%rowtype;
  v_client bigint;
  v_job    bigint;
begin
  select * into l from leads where leads.id = p_lead_id for update;
  if not found then
    return;
  end if;

  if l.job_post_id is not null then
    return query select l.job_post_id, l.client_id, false;
    return;
  end if;

  v_client := l.client_id;
  if v_client is null then
    insert into clients (full_name, phone, area)
    values (p_client_name, l.phone, l.area)
    returning clients.id into v_client;
  end if;

  insert into job_posts (
    subject, grade, area, days_per_week, rate_amount, rate_period,
    commission_percent, body, generated_by, expires_at, client_id, created_by
  ) values (
    p_job->>'subject',
    p_job->>'grade',
    p_job->>'area',
    (p_job->>'days_per_week')::smallint,
    (p_job->>'rate_amount')::numeric,
    (p_job->>'rate_period')::rate_period,
    (p_job->>'commission_percent')::numeric,
    p_job->>'body',
    p_job->>'generated_by',
    (p_job->>'expires_at')::timestamptz,
    v_client,
    p_operator
  )
  returning job_posts.id into v_job;

  update leads
  set client_id = v_client, job_post_id = v_job, status = 'won',
      call_back_on = null, lost_reason = null
  where leads.id = p_lead_id;

  return query select v_job, v_client, true;
end;
$$;

-- Server only. Row-level security already stops anyone else writing; this stops
-- them asking.
revoke execute on function assign_flyer_schools(bigint, bigint, date, bigint[]) from public, anon, authenticated;
revoke execute on function lead_to_job(bigint, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function assign_flyer_schools(bigint, bigint, date, bigint[]) to service_role;
grant execute on function lead_to_job(bigint, text, jsonb, uuid) to service_role;
