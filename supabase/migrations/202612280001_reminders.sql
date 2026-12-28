-- Reminders that reach a phone or computer with the app closed (Web Push).
-- Every minute the database picks what is due and posts it to the app's /api/reminders route, which only encrypts and
-- sends. The app therefore never holds a key that can read every user's data. Nothing is sent until reminder_url and
-- reminder_secret are in Vault; see README.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- One row per browser that turned reminders on.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- Reminders end with the session that asked for them, so a password reset also silences a lost or shared computer.
  session_id uuid not null default (auth.jwt() ->> 'session_id')::uuid references auth.sessions(id) on delete cascade,
  -- The app sends a request to this address, so only the browsers' own push services are allowed.
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions(user_id, created_at);
create index push_subscriptions_session_idx on public.push_subscriptions(session_id);
alter table public.push_subscriptions enable row level security;
create policy "Read own push subscriptions" on public.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy "Create own push subscriptions" on public.push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Delete own push subscriptions" on public.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete, insert (user_id, endpoint, p256dh, auth) on public.push_subscriptions to authenticated;

-- What each browser has been sent, so nothing repeats. Moving a class or deadline changes remind_at and so reminds again.
-- No policies or grants: only the scheduled function uses it.
create table public.reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  -- Not a foreign key: a browser removed while the function below runs would make its whole run fail, for everyone.
  subscription_id uuid not null,
  kind text not null, -- users can choose their ids, so an id alone does not name one class or task
  item_id uuid not null,
  remind_at timestamptz not null,
  request_id bigint, -- the pg_net request that still has to be answered
  claimed_at timestamptz not null default now(),
  unique (subscription_id, kind, item_id, remind_at)
);
alter table public.reminder_deliveries enable row level security;
revoke all on public.reminder_deliveries from anon, authenticated;

-- p_now is only passed by the tests.
create function public.send_due_reminders(p_now timestamptz default now())
returns void
language plpgsql set search_path = ''
as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_secret');
  v_reply record;
  v_ids uuid[];
  v_batch jsonb;
  v_request bigint;
begin
  if v_url is null or v_secret is null then return; end if;

  -- pg_net sends after this transaction commits, so each run first reads the answers to the earlier requests.
  for v_reply in
    select d.request_id, r.status_code, r.content
    from (select request_id, min(claimed_at) as claimed_at from public.reminder_deliveries where request_id is not null group by request_id) d
    left join net._http_response r on r.id = d.request_id
    where r.id is not null or d.claimed_at < p_now - interval '2 minutes'
  loop
    if v_reply.status_code = 200 and v_reply.content is json object then
      delete from public.push_subscriptions where id in (
        select s.id from public.push_subscriptions s
        join public.reminder_deliveries d on d.subscription_id = s.id
        join jsonb_array_elements_text(v_reply.content::jsonb -> 'gone') as gone(id) on gone.id = d.id::text
        for update of s skip locked); -- never wait for a user who is deleting the same row
      delete from public.reminder_deliveries d
        using jsonb_array_elements_text(v_reply.content::jsonb -> 'failed') as failed(id) where failed.id = d.id::text;
    else
      delete from public.reminder_deliveries where request_id = v_reply.request_id;
    end if;
    update public.reminder_deliveries set request_id = null where request_id = v_reply.request_id;
  end loop;

  -- A reminder goes out in the ten minutes after its time: long enough to retry, and turning reminders on or adding
  -- late work does not set off old ones.
  with due as materialized (
    select 'class' as kind, c.id as item_id, c.user_id, c.starts_at as at, r.remind_at, s.name as subject, null::text as title, c.location
    from public.class_sessions c
    join public.subjects s on s.id = c.subject_id
    cross join lateral (values (c.starts_at - interval '15 minutes')) as r(remind_at)
    where c.user_id in (select user_id from public.push_subscriptions)
      and c.starts_at > p_now and c.starts_at < p_now + interval '1 day'
      and r.remind_at > p_now - interval '10 minutes' and r.remind_at <= p_now
    union all
    select 'task', t.id, t.user_id, t.due_at, r.remind_at, s.name, t.title, null
    from public.tasks t
    join public.subjects s on s.id = t.subject_id
    cross join lateral (values
      (((t.due_at at time zone 'Asia/Ho_Chi_Minh')::date - 1 + time '19:00') at time zone 'Asia/Ho_Chi_Minh'),
      (t.due_at - interval '1 hour')) as r(remind_at)
    where t.user_id in (select user_id from public.push_subscriptions) and t.status <> 'done'
      and t.due_at > p_now and t.due_at < p_now + interval '2 days'
      and r.remind_at > p_now - interval '10 minutes' and r.remind_at <= p_now
  ), claimed as (
    insert into public.reminder_deliveries (subscription_id, kind, item_id, remind_at, claimed_at)
    select device.id, due.kind, due.item_id, due.remind_at, p_now
    from due
    join (select id, user_id, row_number() over (partition by user_id order by created_at desc) as n from public.push_subscriptions) device
      on device.user_id = due.user_id and device.n <= 10
    where not exists (select 1 from public.reminder_deliveries sent
      where sent.subscription_id = device.id and sent.kind = due.kind and sent.item_id = due.item_id and sent.remind_at = due.remind_at)
    -- One request must finish within a minute, so the rest go out in the next runs. Everyone's first reminder comes
    -- before anyone's second: one busy account cannot hold up the others.
    order by row_number() over (partition by due.user_id order by due.remind_at), due.remind_at
    limit 200
    on conflict do nothing
    returning id, subscription_id, kind, item_id, remind_at
  )
  select array_agg(claimed.id), jsonb_agg(jsonb_build_object(
    'id', claimed.id, 'endpoint', device.endpoint, 'p256dh', device.p256dh, 'auth', device.auth,
    'kind', due.kind, 'item', due.item_id, 'at', due.at, 'location', due.location,
    -- Their length checks ignore surrounding spaces; an oversized request would be refused for everyone in it.
    'subject', left(due.subject, 120), 'title', left(due.title, 240)))
  into v_ids, v_batch
  from claimed
  join public.push_subscriptions device on device.id = claimed.subscription_id
  join due on due.kind = claimed.kind and due.item_id = claimed.item_id and due.remind_at = claimed.remind_at;
  if v_batch is null then return; end if;

  v_request := net.http_post(
    url := v_url,
    body := jsonb_build_object('reminders', v_batch),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 50000);
  update public.reminder_deliveries set request_id = v_request where id = any(v_ids);
end;
$$;
revoke all on function public.send_due_reminders(timestamptz) from public, anon, authenticated, service_role;

select cron.schedule('send-reminders', '* * * * *', 'select public.send_due_reminders()');
-- pg_cron keeps a row for every run and never removes any.
select cron.schedule('clean-reminders', '0 5 * * *', $$
  delete from public.reminder_deliveries where claimed_at < now() - interval '2 days';
  delete from cron.job_run_details where end_time < now() - interval '2 days';
$$);
