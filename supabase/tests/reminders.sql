-- Run on a test database that has every migration. Everything happens in one transaction that is rolled back, so
-- pg_net never sends the requests it queues here.
begin;
set local plpgsql.check_asserts = on;
delete from vault.secrets where name in ('reminder_url', 'reminder_secret');
delete from public.push_subscriptions;

create function pg_temp.user_id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
-- What the latest queued request would send, as “kind title/subject” per reminder.
create function pg_temp.queued() returns text[] language sql as $$
  select coalesce(array_agg(r ->> 'kind' || ' ' || coalesce(r ->> 'title', r ->> 'subject') order by r ->> 'kind', r ->> 'title'), '{}')
  from (select convert_from(body, 'UTF8')::jsonb as body from net.http_request_queue order by id desc limit 1) q, jsonb_array_elements(q.body -> 'reminders') r $$;
create function pg_temp.answer(p_status int, p_content text) returns void language sql as $$
  insert into net._http_response (id, status_code, content) select max(request_id), p_status, p_content from public.reminder_deliveries $$;

create function pg_temp.vanish() returns trigger language plpgsql as $$
begin
  delete from public.push_subscriptions where id = new.subscription_id and user_id = pg_temp.user_id(2);
  return new;
end $$;

insert into auth.users (id) values (pg_temp.user_id(1)), (pg_temp.user_id(2));
insert into auth.sessions (id, user_id) values (pg_temp.user_id(1), pg_temp.user_id(1)), (pg_temp.user_id(2), pg_temp.user_id(2)), (pg_temp.user_id(3), pg_temp.user_id(1));
insert into public.subjects (id, user_id, name, color) values
  (pg_temp.user_id(1), pg_temp.user_id(1), 'Toán', '#059669'), (pg_temp.user_id(2), pg_temp.user_id(2), 'Lý', '#059669');
insert into public.class_sessions (user_id, subject_id, starts_at, ends_at) values
  (pg_temp.user_id(1), pg_temp.user_id(1), '2030-01-10 08:00+07', '2030-01-10 10:00+07'),
  (pg_temp.user_id(2), pg_temp.user_id(2), '2030-01-10 08:00+07', '2030-01-10 10:00+07');
insert into public.tasks (user_id, subject_id, title, due_at, status) values
  (pg_temp.user_id(1), pg_temp.user_id(1), 'cuối ngày', '2030-01-10 23:59+07', 'todo'),
  (pg_temp.user_id(1), pg_temp.user_id(1), 'sáng sớm', '2030-01-10 00:30+07', 'doing'),
  (pg_temp.user_id(1), pg_temp.user_id(1), 'xong rồi', '2030-01-10 23:59+07', 'done');

create function pg_temp.sign_in(p_user int, p_session int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.user_id(p_user), 'session_id', pg_temp.user_id(p_session))::text, true) $$;

-- Only the owner sees a subscription, nobody can store another address, and only the schedule may send.
set local role authenticated;
do $$
begin
  perform pg_temp.sign_in(1, 1);
  insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/a', repeat('p', 87), repeat('a', 22));
  perform pg_temp.sign_in(1, 3);
  insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://web.push.apple.com/b', repeat('p', 87), repeat('a', 22));
  perform pg_temp.sign_in(2, 2);
  assert (select count(*) = 0 from public.push_subscriptions), 'B can read A''s subscriptions';
  delete from public.push_subscriptions;
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (pg_temp.user_id(1), 'https://fcm.googleapis.com/x', repeat('p', 87), repeat('a', 22));
    raise exception 'B can add a subscription for A';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com.evil.example/x', repeat('p', 87), repeat('a', 22));
    raise exception 'An address outside the push services was stored';
  exception when check_violation then null;
  end;
  begin
    perform public.send_due_reminders();
    raise exception 'A signed-in user can send reminders';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.reminder_deliveries;
    raise exception 'A signed-in user can read deliveries';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
update public.push_subscriptions set id = case when endpoint like '%/a' then pg_temp.user_id(1) else pg_temp.user_id(2) end;

do $$
declare
  v_ids text[];
begin
  assert (select count(*) = 2 from public.push_subscriptions), 'B deleted A''s subscriptions';
  perform public.send_due_reminders('2030-01-10 07:45+07');
  assert (select count(*) = 0 from public.reminder_deliveries), 'Something was claimed before the secrets exist';
  perform vault.create_secret('http://127.0.0.1:9/api/reminders', 'reminder_url');
  perform vault.create_secret('test', 'reminder_secret');

  perform public.send_due_reminders('2030-01-10 07:44:59+07');
  assert (select count(*) = 0 from public.reminder_deliveries), 'A class was announced more than 15 minutes ahead';
  perform public.send_due_reminders('2030-01-10 07:45+07');
  assert pg_temp.queued() = '{class Toán,class Toán}', 'Both browsers of A, and only A, get the class: ' || pg_temp.queued()::text;
  assert (select headers ->> 'Authorization' = 'Bearer test' from net.http_request_queue order by id desc limit 1);
  perform public.send_due_reminders('2030-01-10 07:46+07');
  assert (select count(*) = 2 and count(distinct request_id) = 1 from public.reminder_deliveries), 'A reminder was repeated';

  -- One browser is gone, the other failed: drop the first, send the second again.
  select array_agg(id::text order by subscription_id) into v_ids from public.reminder_deliveries;
  perform pg_temp.answer(200, jsonb_build_object('gone', array[v_ids[1]], 'failed', array[v_ids[2]])::text);
  perform public.send_due_reminders('2030-01-10 07:47+07');
  assert (select array_agg(id) = array[pg_temp.user_id(2)] from public.push_subscriptions), 'The dead browser was kept, or the wrong one dropped';
  assert pg_temp.queued() = '{class Toán}', 'The failed reminder was not sent again';
  delete from public.reminder_deliveries where id::text = v_ids[1];

  -- An answer that is not from the route means nothing was sent.
  perform pg_temp.answer(200, '<html>');
  perform public.send_due_reminders('2030-01-10 07:48+07');
  assert (select count(*) = 1 and bool_and(request_id is not null) from public.reminder_deliveries), 'An unusable answer was not retried';
  -- No answer at all, for example because the database restarted.
  perform public.send_due_reminders('2030-01-10 07:51+07');
  assert (select claimed_at = '2030-01-10 07:51+07' from public.reminder_deliveries), 'A lost request was not retried';
  -- Sent: finished for good.
  perform pg_temp.answer(200, '{"gone":[],"failed":[]}');
  perform public.send_due_reminders('2030-01-10 07:52+07');
  assert (select count(*) = 1 and bool_and(request_id is null) from public.reminder_deliveries), 'A sent reminder went out again';

  -- Deadlines: 19:00 on the evening before in Vietnam, then an hour ahead. Finished work stays quiet.
  delete from public.reminder_deliveries;
  perform public.send_due_reminders('2030-01-09 18:59+07');
  assert (select count(*) = 0 from public.reminder_deliveries), 'A deadline was announced before 19:00';
  perform public.send_due_reminders('2030-01-09 19:00+07');
  assert pg_temp.queued() = '{task cuối ngày,task sáng sớm}', 'Evening reminders: ' || pg_temp.queued()::text;
  delete from public.reminder_deliveries;
  perform public.send_due_reminders('2030-01-09 23:30+07');
  assert pg_temp.queued() = '{task sáng sớm}', 'An hour ahead: ' || pg_temp.queued()::text;
  delete from public.reminder_deliveries;
  perform public.send_due_reminders('2030-01-09 19:10+07');
  assert (select count(*) = 0 from public.reminder_deliveries), 'A reminder that is ten minutes late still went out';

  -- A class moved to another time reminds again.
  perform public.send_due_reminders('2030-01-10 07:45+07');
  update public.class_sessions set starts_at = '2030-01-10 09:00+07' where user_id = pg_temp.user_id(1);
  perform public.send_due_reminders('2030-01-10 08:45+07');
  assert (select array_agg(remind_at) = array['2030-01-10 08:45+07'::timestamptz] from public.reminder_deliveries), 'A moved class was not announced again';

  -- Users choose their own ids. B copies A's class id, reuses one id for a class and a task, and pads a title: nobody
  -- gets the other's rows, nothing fails, and the request stays small.
  delete from public.reminder_deliveries;
  delete from public.tasks where user_id = pg_temp.user_id(1);
  delete from public.class_sessions where user_id in (pg_temp.user_id(1), pg_temp.user_id(2));
  insert into public.push_subscriptions (id, user_id, session_id, endpoint, p256dh, auth)
    select gen_random_uuid(), pg_temp.user_id(2), pg_temp.user_id(2), 'https://fcm.googleapis.com/B' || n, repeat('p', 87), repeat('a', 22) from generate_series(1, 12) n;
  insert into public.class_sessions (id, user_id, subject_id, starts_at, ends_at) values
    (pg_temp.user_id(5), pg_temp.user_id(1), pg_temp.user_id(1), '2030-01-10 08:00+07', '2030-01-10 10:00+07'),
    (pg_temp.user_id(6), pg_temp.user_id(2), pg_temp.user_id(2), '2030-01-10 08:00+07', '2030-01-10 10:00+07');
  insert into public.tasks (id, user_id, subject_id, title, due_at) values
    (pg_temp.user_id(5), pg_temp.user_id(2), pg_temp.user_id(2), 'giả', '2030-01-10 08:45+07'),
    (pg_temp.user_id(6), pg_temp.user_id(2), pg_temp.user_id(2), 'x' || repeat(' ', 100000), '2030-01-10 08:45+07');
  perform public.send_due_reminders('2030-01-10 07:46+07');
  assert (select count(*) = 1 and bool_and(r ->> 'kind' = 'class' and r ->> 'subject' = 'Toán') from net.http_request_queue q,
    jsonb_array_elements(convert_from(q.body, 'UTF8')::jsonb -> 'reminders') r
    where q.id = (select max(id) from net.http_request_queue) and r ->> 'endpoint' like '%apple%'), 'A got something that belongs to B';
  assert (select count(*) = 30 and count(distinct r ->> 'endpoint') = 10 and bool_and(r ->> 'subject' = 'Lý') from net.http_request_queue q,
    jsonb_array_elements(convert_from(q.body, 'UTF8')::jsonb -> 'reminders') r
    where q.id = (select max(id) from net.http_request_queue) and r ->> 'endpoint' like '%/B%'), 'B should get three reminders on the ten newest browsers, all their own';
  assert (select octet_length(body) < 50000 from net.http_request_queue order by id desc limit 1), 'A padded title went out in full';

  -- One account with a lot due does not hold up anyone else.
  delete from public.reminder_deliveries;
  insert into public.tasks (user_id, subject_id, title, due_at)
    select pg_temp.user_id(2), pg_temp.user_id(2), 'nhiều', '2030-01-10 08:44+07' from generate_series(1, 40);
  perform public.send_due_reminders('2030-01-10 07:46+07');
  assert (select count(*) = 200 and count(*) filter (where subscription_id = pg_temp.user_id(2)) = 1 from public.reminder_deliveries), 'A was crowded out';

  -- Browsers that are removed while the function runs cost nobody else their reminder.
  delete from public.reminder_deliveries;
  create trigger vanish before insert on public.reminder_deliveries for each row execute function pg_temp.vanish();
  perform public.send_due_reminders('2030-01-10 07:46+07');
  drop trigger vanish on public.reminder_deliveries;
  assert (select count(*) between 3 and 12 from public.push_subscriptions), 'The test did not remove any browser';
  assert (select count(*) = 1 and bool_and(request_id is not null) from public.reminder_deliveries where subscription_id = pg_temp.user_id(2)), 'A lost a reminder because B removed theirs';

  -- The session ends anywhere, for example through a password reset: its browser stops, the others go on.
  delete from auth.sessions where id = pg_temp.user_id(3);
  assert (select count(*) = 0 from public.push_subscriptions where id = pg_temp.user_id(2)), 'Reminders outlived their session';
  assert (select count(*) >= 2 from public.push_subscriptions), 'Another session lost its reminders';
end $$;
select 'PASS: reminders' as result;
rollback;
