-- 0025 — What a family pays may be by the hour, and then the hours matter too.
-- Every budget written down before this was per month, so that is the default.

alter table leads
  add column budget_period rate_period not null default 'per_month',
  add column hours_per_day numeric(4,2) check (hours_per_day > 0 and hours_per_day <= 12);

-- As in 0023, with the hours carried to the job.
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
    subject, grade, area, days_per_week, hours_per_session, rate_amount, rate_period,
    commission_percent, body, generated_by, expires_at, client_id, created_by
  ) values (
    p_job->>'subject',
    p_job->>'grade',
    p_job->>'area',
    (p_job->>'days_per_week')::smallint,
    (p_job->>'hours_per_session')::numeric,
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
