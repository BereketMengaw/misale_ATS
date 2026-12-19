-- 0023 — Agency rules: the gaps between steps that lost a family or a bill.
--
-- Additive only. No existing row is read for repair or changed here: new columns
-- are null (or a constant default), and the one new rule on an old table is
-- NOT VALID, so it binds new writes and leaves what is stored alone.
-- Reasons are in docs/10-operator-workflow.md.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table placements
  add column ended_reason text,
  add column ended_at     timestamptz,
  -- Without a last day, an ended placement can be neither billed nor not billed.
  add constraint placement_ended_has_last_day
    check (status <> 'ended' or ends_on is not null) not valid;

alter table job_posts
  add column close_reason text,
  -- The placement this job finds a new tutor for. Once per placement.
  --
  -- Deliberately NOT a foreign key. placements already points at job_posts, and
  -- a second link between the two makes every `job_posts(...)` embed in the app
  -- ambiguous to PostgREST, which then refuses the query.
  add column replaces_placement_id bigint unique;

alter table invoices
  -- Lessons did not run the whole month and the full month was billed.
  add column part_month boolean not null default false,
  -- Claimed before a chase goes out, so a double tap sends one.
  add column chased_at timestamptz;

-- Claimed before a channel post goes out, for the same reason.
alter table post_publications add column sending_at timestamptz;

-- Set when a tutor is picked and cleared once Telegram has delivered the
-- question, so a tutor who never got it is never counted as asked.
alter table applications add column not_reached_at timestamptz;

-- What a parent's Telegram link carries. The client's id could be guessed, and
-- whoever guessed it received the family's bills. Made the first time the
-- operator is shown the link, so no existing row is touched here.
alter table clients
  add column connect_token text unique check (length(connect_token) >= 32);

alter table outbox
  add column placement_id bigint references placements(id) on delete cascade;

-- A family is introduced to a tutor once. The later message carrying the phone
-- number has no placement_id and is not affected.
create unique index outbox_one_introduction
  on outbox (placement_id) where purpose = 'introduction' and placement_id is not null;

-- When a lead was won or lost, so a month can be counted. Set by the trigger:
-- several paths change the status and none of them may forget.
alter table leads
  add column decided_at timestamptz,
  -- Created by the public form. The source does not say so: a flyer link is also one.
  add column from_website boolean not null default false;

create or replace function set_lead_decided_at()
returns trigger
language plpgsql
as $$
begin
  if new.status not in ('won', 'lost') then
    new.decided_at := null;
  elsif tg_op = 'INSERT' or old.status is distinct from new.status then
    new.decided_at := now();
  end if;
  return new;
end;
$$;

create trigger leads_decided_at
  before insert or update of status on leads
  for each row execute function set_lead_decided_at();

-- ---------------------------------------------------------------------------
-- Parents by phone
-- ---------------------------------------------------------------------------

-- 0911…, +251911…, 251 911… and 00251911… are one number. Null for anything
-- that is not a whole Ethiopian number, so two blanks never match.
-- lib/leads/to-job.ts has the same rule as phoneKey().
create or replace function phone_key(p_phone text)
returns text
language sql
immutable
as $$
  select case when d ~ '^[1-9][0-9]{8}$' then d end
  from (
    select regexp_replace(
      regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^(00)?251', ''),
      '^0', '') as d
  ) t;
$$;

-- Duplicates already exist. The one on Telegram wins, because messages reach it.
create or replace function client_by_phone(p_phone text)
returns bigint
language sql
stable
set search_path = public
as $$
  select id from clients
  where phone_key(phone) = phone_key(p_phone)
  order by (telegram_id is null), id
  limit 1;
$$;

-- The lock is on the number, so two calls about one family make one parent.
create or replace function find_or_create_client(p_name text, p_phone text, p_area text)
returns bigint
language plpgsql
set search_path = public
as $$
declare v_id bigint;
begin
  if phone_key(p_phone) is not null then
    perform pg_advisory_xact_lock(hashtext('client'), hashtext(phone_key(p_phone)));
    v_id := client_by_phone(p_phone);
  end if;
  if v_id is null then
    insert into clients (full_name, phone, area) values (p_name, p_phone, p_area)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- As in 0022, except that a parent we already know is reused.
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

  v_client := coalesce(l.client_id, find_or_create_client(p_client_name, l.phone, l.area));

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

-- ---------------------------------------------------------------------------
-- Asking the next tutors. The job row is the lock: choosing them, marking them
-- and recording the batch happen together, so a second tap finds the batch and
-- asks nobody. p_ranked is every tutor who may be asked, best first:
-- [{"id": application, "score": n, "breakdown": ...}].
-- p_again asks the ones Telegram could not reach, and nobody else.
-- ---------------------------------------------------------------------------
create or replace function present_batch(
  p_job_id   bigint,
  p_size     integer,
  p_ranked   jsonb,
  p_operator uuid,
  p_again    boolean
)
returns table (outcome text, application_ids bigint[])
language plpgsql
set search_path = public
as $$
#variable_conflict use_column
declare
  j       job_posts%rowtype;
  v_ids   bigint[];
  v_batch bigint;
begin
  select * into j from job_posts where job_posts.id = p_job_id for update;
  if not found or j.status <> 'open' then
    return query select 'closed'::text, '{}'::bigint[];
    return;
  end if;

  if (case when p_again
    -- Still being sent by another tap, or failed so lately that this is one tap made twice.
    then exists (
      select 1 from applications a
      where a.job_post_id = j.id and a.status in ('applied', 'shortlisted')
        and a.not_reached_at > now() - case a.status
          when 'shortlisted' then interval '2 minutes' else interval '5 seconds' end)
    else exists (
      select 1 from presentation_batches b
      where b.job_post_id = j.id and b.created_at > now() - interval '15 seconds')
    end)
  then
    return query select 'just-asked'::text, '{}'::bigint[];
    return;
  end if;

  select array_agg(t.id order by t.place) into v_ids
  from (
    select a.id, r.place
    from jsonb_array_elements(p_ranked) with ordinality r(item, place)
    join applications a on a.id = (r.item->>'id')::bigint
    where a.job_post_id = j.id and case when p_again
      then a.status in ('applied', 'shortlisted') and a.not_reached_at is not null
      else a.status = 'applied' and a.not_reached_at is null end
    order by r.place
    limit p_size
  ) t;
  if v_ids is null then
    return query select 'nobody'::text, '{}'::bigint[];
    return;
  end if;

  update applications a
  set status = 'shortlisted', not_reached_at = now(), score = (r.item->>'score')::numeric,
      score_breakdown = jsonb_build_object('breakdown', r.item->'breakdown'),
      commission_percent = j.commission_percent
  from jsonb_array_elements(p_ranked) r(item)
  where a.id = (r.item->>'id')::bigint and a.id = any(v_ids);

  insert into presentation_batches (job_post_id, size, created_by)
  values (j.id, cardinality(v_ids), p_operator)
  returning presentation_batches.id into v_batch;

  insert into presentation_items (batch_id, application_id, rank_at_time, score_at_time)
  select v_batch, a.id, array_position(v_ids, a.id), a.score
  from applications a where a.id = any(v_ids);

  return query select 'asked'::text, v_ids;
end;
$$;

-- ---------------------------------------------------------------------------
-- The hire: application, job, placement and the parent's introduction, together
-- or not at all, and for one tap only. The job row is the lock.
-- ---------------------------------------------------------------------------
create or replace function hire_application(
  p_application_id bigint,
  p_schedule       jsonb,
  p_introduction   text
)
returns table (outcome text, placement_id bigint)
language plpgsql
set search_path = public
as $$
#variable_conflict use_column
declare
  a           applications%rowtype;
  j           job_posts%rowtype;
  v_placement bigint;
begin
  select * into a from applications where applications.id = p_application_id;
  if not found then
    return query select 'not-found'::text, null::bigint;
    return;
  end if;

  select * into j from job_posts where job_posts.id = a.job_post_id for update;
  if j.status <> 'open' then
    return query select
      case when j.hired_application_id = p_application_id then 'already' else 'closed' end,
      null::bigint;
    return;
  end if;

  update applications set status = 'hired', decided_at = now() where applications.id = a.id;
  update job_posts
  set status = 'closed_filled', hired_application_id = a.id, closed_at = now()
  where job_posts.id = j.id;

  insert into placements as p (
    job_post_id, candidate_id, client_id, rate_amount, rate_period, commission_percent, schedule, status
  ) values (
    j.id, a.candidate_id, j.client_id, j.rate_amount, j.rate_period,
    -- What the tutor accepted, not what the job says today.
    coalesce(a.commission_percent, j.commission_percent), p_schedule, 'active'
  )
  on conflict (job_post_id, candidate_id) do update set
    client_id = excluded.client_id, rate_amount = excluded.rate_amount,
    rate_period = excluded.rate_period, commission_percent = excluded.commission_percent,
    schedule = coalesce(excluded.schedule, p.schedule), status = 'active'
  returning p.id into v_placement;

  insert into outbox (purpose, recipient, phone, body, client_id, placement_id)
  select 'introduction', c.full_name, c.phone, p_introduction, c.id, v_placement
  from clients c
  where c.id = j.client_id and p_introduction is not null
  on conflict do nothing;

  return query select 'hired'::text, v_placement;
end;
$$;

-- ---------------------------------------------------------------------------
-- A parent added to a job, before or after the hire. After it, the placement is
-- the row that gets billed, so it is filled in the same step.
--
-- A job that already has a parent keeps it; only a placement missing one is
-- filled. p_name may then be null.
-- ---------------------------------------------------------------------------
create or replace function set_job_client(p_job_id bigint, p_name text, p_phone text)
returns table (outcome text, client_id bigint, filled_placement_id bigint)
language plpgsql
set search_path = public
as $$
#variable_conflict use_column
declare
  j           job_posts%rowtype;
  v_client    bigint;
  v_placement bigint;
begin
  select * into j from job_posts where job_posts.id = p_job_id for update;
  if not found then
    return query select 'not-found'::text, null::bigint, null::bigint;
    return;
  end if;

  v_client := j.client_id;
  if v_client is null then
    if coalesce(trim(p_name), '') = '' then
      return query select 'no-name'::text, null::bigint, null::bigint;
      return;
    end if;
    v_client := find_or_create_client(trim(p_name), p_phone, null);
    update job_posts set client_id = v_client where job_posts.id = j.id;
  end if;

  with filled as (
    update placements set client_id = v_client
    where placements.job_post_id = j.id and placements.client_id is null
    returning placements.id
  )
  select min(filled.id) into v_placement from filled;

  return query select
    case when j.client_id is null then 'added' else 'already' end, v_client, v_placement;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ending a placement. Draft invoices for later months are cancelled with it:
-- nobody has seen them. When the last day is inside a month, that month's draft
-- is marked for the operator to check. Ones already sent are named, to settle.
-- ---------------------------------------------------------------------------
create or replace function end_placement(
  p_placement_id bigint,
  p_last_day     date,
  p_reason       text,
  p_operator     uuid
)
returns table (
  outcome text, job_post_id bigint, last_day date, cancelled integer, to_check integer,
  already_sent text[]
)
language plpgsql
set search_path = public
as $$
#variable_conflict use_column
declare
  p           placements%rowtype;
  v_month     text := to_char(p_last_day, 'YYYY-MM');
  v_part      boolean := extract(day from p_last_day + 1) <> 1;
  v_cancelled integer;
  v_check     integer;
  v_sent      text[];
begin
  select * into p from placements where placements.id = p_placement_id for update;
  if not found then
    return query select 'not-found'::text, null::bigint, null::date, 0, 0, '{}'::text[];
    return;
  end if;
  if p.status = 'ended' then
    return query select 'already'::text, p.job_post_id, p.ends_on, 0, 0, '{}'::text[];
    return;
  end if;
  if p.starts_on > p_last_day then
    return query select 'before-start'::text, p.job_post_id, p.starts_on, 0, 0, '{}'::text[];
    return;
  end if;

  update placements
  set status = 'ended', ends_on = p_last_day, ended_reason = p_reason, ended_at = now()
  where placements.id = p.id;

  update invoices set status = 'cancelled'
  where placement_id = p.id and period > v_month and status = 'draft';
  get diagnostics v_cancelled = row_count;

  update invoices set part_month = true
  where placement_id = p.id and period = v_month and status = 'draft' and v_part;
  get diagnostics v_check = row_count;

  select coalesce(array_agg(reference order by period), '{}') into v_sent
  from invoices
  where placement_id = p.id and status in ('sent', 'paid')
    and (period > v_month or (period = v_month and v_part));

  -- The tutor's notice is dealt with once the placement has ended AND a new job
  -- exists. Closing it any earlier would hide the half still to do.
  update quit_notices set handled_at = now(), handled_by = p_operator
  where placement_id = p.id and handled_at is null
    and exists (select 1 from job_posts where replaces_placement_id = p.id);

  return query select 'ended'::text, p.job_post_id, p_last_day, v_cancelled, v_check, v_sent;
end;
$$;

-- A new draft job for the same family, copied from the old one. Once.
create or replace function replace_placement(
  p_placement_id bigint,
  p_body         text,
  p_generated_by text,
  p_expires_at   timestamptz,
  p_operator     uuid
)
returns table (job_post_id bigint, created boolean)
language plpgsql
set search_path = public
as $$
#variable_conflict use_column
declare
  p     placements%rowtype;
  v_job bigint;
begin
  select * into p from placements where placements.id = p_placement_id for update;
  if not found then
    return;
  end if;

  select id into v_job from job_posts where replaces_placement_id = p.id;
  if v_job is not null then
    return query select v_job, false;
    return;
  end if;

  insert into job_posts (
    subject, grade, area, days_per_week, hours_per_session, rate_amount, rate_period, gender_pref,
    notes, commission_percent, body, generated_by, body_edited, expires_at, client_id, created_by,
    replaces_placement_id
  )
  select
    j.subject, j.grade, j.area, j.days_per_week, j.hours_per_session, j.rate_amount, j.rate_period,
    j.gender_pref, j.notes, j.commission_percent,
    coalesce(p_body, j.body), coalesce(p_generated_by, j.generated_by), p_body is null,
    p_expires_at, coalesce(p.client_id, j.client_id), p_operator, p.id
  from job_posts j where j.id = p.job_post_id
  returning id into v_job;

  update quit_notices set handled_at = now(), handled_by = p_operator
  where placement_id = p.id and handled_at is null and p.status = 'ended';

  return query select v_job, true;
end;
$$;

-- ---------------------------------------------------------------------------
-- One invoice, only while the placement can still be billed for that month.
-- The share lock makes this and end_placement() take turns. Returns null when
-- the placement ended first.
-- ---------------------------------------------------------------------------
create or replace function create_invoice(p_invoice jsonb)
returns bigint
language plpgsql
set search_path = public
as $$
declare v_id bigint;
begin
  insert into invoices (
    client_id, placement_id, period, gross_cents, commission_cents, net_cents,
    commission_percent, description, reference, issued_on, due_on, part_month
  )
  select
    p.client_id, p.id, p_invoice->>'period',
    (p_invoice->>'gross_cents')::bigint, (p_invoice->>'commission_cents')::bigint,
    (p_invoice->>'net_cents')::bigint, (p_invoice->>'commission_percent')::numeric,
    p_invoice->>'description', p_invoice->>'reference',
    (p_invoice->>'issued_on')::date, (p_invoice->>'due_on')::date,
    -- It may have ended since the caller worked this out.
    (p_invoice->>'part_month')::boolean
      or (p.status = 'ended' and to_char(p.ends_on, 'YYYY-MM') = p_invoice->>'period'
          and extract(day from p.ends_on + 1) <> 1)
  from placements p
  where p.id = (p_invoice->>'placement_id')::bigint
    and p.client_id is not null
    and (p.status = 'active'
         or (p.status = 'ended' and to_char(p.ends_on, 'YYYY-MM') >= p_invoice->>'period'))
  for share
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Website requests. Open to the internet, so everything that decides whether a
-- row is written is here, behind one lock, where parallel requests cannot race
-- past it.
-- ---------------------------------------------------------------------------
create table lead_requests (
  id         bigserial primary key,
  phone_key  text not null,
  -- A keyed hash of the sender's address, never the address. Rows last a day.
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index lead_requests_created_at_idx on lead_requests (created_at);
-- No policy: only the server ever reads it.
alter table lead_requests enable row level security;

create or replace function website_lead(p jsonb)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_key      text := phone_key(p->>'phone');
  v_ip       text := coalesce(p->>'ip_hash', 'unknown');
  v_school   bigint;
  v_campaign bigint;
  v_notes    text;
  l          leads%rowtype;
begin
  if v_key is null then
    return 'bad-phone';
  end if;

  perform pg_advisory_xact_lock(hashtext('website_lead'));

  delete from lead_requests where created_at < now() - interval '1 day';
  -- Phone numbers can be invented, so one sender is held to 30 an hour and
  -- 100 a day. Not lower: many phones here share one address. The overall limits are
  -- far above that, so no single sender can use them up.
  if (select count(*) from lead_requests where phone_key = v_key) >= 5
     or (select count(*) from lead_requests
         where ip_hash = v_ip and created_at > now() - interval '1 hour') >= 30
     or (select count(*) from lead_requests where ip_hash = v_ip) >= 100
     or (select count(*) from lead_requests where created_at > now() - interval '1 hour') >= 300
     or (select count(*) from lead_requests) >= 2000
  then
    return 'throttled';
  end if;
  insert into lead_requests (phone_key, ip_hash) values (v_key, v_ip);

  -- Ids come from a link somebody may have edited. An unknown one is ignored.
  select id into v_school from schools where id = (p->>'school_id')::bigint;
  select id into v_campaign from campaigns where id = (p->>'campaign_id')::bigint;

  v_notes := nullif(concat_ws(E'\n',
    case when v_school is null then 'School: ' || nullif(p->>'school', '') end,
    nullif(p->>'notes', '')), '');

  select * into l from leads
  where phone_key(phone) = v_key and status in ('new', 'call_back')
    and created_at > now() - interval '1 day'
  order by id desc limit 1 for update;

  if not found then
    insert into leads (
      parent_name, phone, grade, area, days_per_week, notes, school_id, campaign_id, source,
      from_website
    ) values (
      p->>'parent_name', p->>'phone', p->>'grade', p->>'area', (p->>'days_per_week')::smallint,
      v_notes, v_school, v_campaign, case when v_school is null then 'website' else 'flyer' end,
      true
    );
    return 'ok';
  end if;

  if l.status = 'new' and l.from_website then
    -- Nobody has rung them yet, so their latest answers are the right ones.
    update leads set
      parent_name = p->>'parent_name', grade = p->>'grade', area = p->>'area',
      days_per_week = coalesce((p->>'days_per_week')::smallint, days_per_week),
      school_id = coalesce(v_school, school_id), campaign_id = coalesce(v_campaign, campaign_id),
      source = case when v_school is null then source else 'flyer' end,
      notes = coalesce(v_notes, notes)
    where id = l.id;
  else
    -- The operator wrote this one, or has rung them. A stranger who knows the
    -- number must not be able to change it: fill what is blank and nothing else.
    update leads set
      parent_name = coalesce(parent_name, p->>'parent_name'),
      grade = coalesce(grade, p->>'grade'), area = coalesce(area, p->>'area'),
      days_per_week = coalesce(days_per_week, (p->>'days_per_week')::smallint),
      school_id = coalesce(school_id, v_school), campaign_id = coalesce(campaign_id, v_campaign),
      notes = coalesce(notes, v_notes)
    where id = l.id;
  end if;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Server only.
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'phone_key(text)', 'client_by_phone(text)', 'find_or_create_client(text, text, text)',
    'lead_to_job(bigint, text, jsonb, uuid)', 'present_batch(bigint, integer, jsonb, uuid, boolean)',
    'hire_application(bigint, jsonb, text)',
    'set_job_client(bigint, text, text)', 'end_placement(bigint, date, text, uuid)',
    'replace_placement(bigint, text, text, timestamptz, uuid)', 'create_invoice(jsonb)',
    'website_lead(jsonb)'
  ]
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
