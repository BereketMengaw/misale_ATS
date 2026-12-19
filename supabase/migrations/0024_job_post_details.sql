-- 0024 — What tutors ask about a job before they apply: where exactly, what
-- kind of school, and what the family requires. All optional.
--
-- The landmark is apart from the area on purpose. The area is matched against
-- where a tutor lives; "behind the sub-city office" would only confuse that.

alter table job_posts
  add column landmark    text check (char_length(landmark) <= 120),
  add column school      text check (char_length(school) <= 80),
  add column requirement text check (char_length(requirement) <= 200);

-- As in 0023, with the new answers copied too.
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
    landmark, school, requirement, notes, commission_percent, body, generated_by, body_edited, expires_at, client_id, created_by,
    replaces_placement_id
  )
  select
    j.subject, j.grade, j.area, j.days_per_week, j.hours_per_session, j.rate_amount, j.rate_period,
    j.gender_pref, j.landmark, j.school, j.requirement, j.notes, j.commission_percent,
    coalesce(p_body, j.body), coalesce(p_generated_by, j.generated_by), p_body is null,
    p_expires_at, coalesce(p.client_id, j.client_id), p_operator, p.id
  from job_posts j where j.id = p.job_post_id
  returning id into v_job;

  update quit_notices set handled_at = now(), handled_by = p_operator
  where placement_id = p.id and handled_at is null and p.status = 'ended';

  return query select v_job, true;
end;
$$;
