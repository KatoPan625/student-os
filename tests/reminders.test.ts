import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { isPushEndpoint, reminderNotification, type Reminder } from '../src/lib/reminders.ts';

test('only the browsers’ own push services are accepted', () => {
  for (const good of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://web.push.apple.com/QAB', 'https://wns2-sg2p.notify.windows.com/w/?token=x']) assert.ok(isPushEndpoint(good), good);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/fcm.googleapis.com/',
    'https://user@evil.example/', 'https://fcm.googleapis.com@evil.example/', 'https://127.0.0.1/', 'https://push.apple.com/x',
    'https://fcm.googleapis.com/' + 'x'.repeat(1000), null, {}]) assert.ok(!isPushEndpoint(bad), String(bad));
});

const base = { item: 'aaaaaaaa-1111-4111-8111-111111111111', subject: 'Toán', title: null, location: null };
test('a reminder says what, when and how long is left, in Vietnam time', () => {
  const now = Date.parse('2030-01-09T19:00:00+07:00');
  const read = (reminder: Partial<Reminder>, at = now) => {
    const { title, body } = reminderNotification({ ...base, kind: 'task', at: '', ...reminder }, at);
    return `${title} | ${body}`;
  };
  assert.equal(read({ kind: 'class', at: '2030-01-09T12:15:00Z', location: 'B203' }), 'Toán lúc 19:15 | Còn 15 phút. B203.');
  assert.equal(read({ kind: 'class', at: '2030-01-09T12:15:00Z' }), 'Toán lúc 19:15 | Còn 15 phút.');
  assert.equal(read({ title: 'Nộp lab', at: '2030-01-10T16:59:00Z' }), 'Nộp lab | Toán. Hạn 23:59 ngày mai.');
  assert.equal(read({ title: 'Nộp lab', at: '2030-01-09T13:00:00Z' }), 'Nộp lab | Toán. Hạn 20:00 hôm nay, còn 1 giờ.');
});

const sent: { endpoint: string; payload: string; options: Record<string, unknown> }[] = [];
class WebPushError extends Error { statusCode = 0; }
(globalThis as Record<string, unknown>).fakePush = {
  WebPushError,
  async sendNotification({ endpoint }: { endpoint: string }, payload: string, options: Record<string, unknown>) {
    if (endpoint.endsWith('/never')) return new Promise(() => {});
    const status = Number(endpoint.split('/').pop());
    if (status) throw Object.assign(new WebPushError(), { statusCode: status });
    sent.push({ endpoint, payload, options });
  },
};
const stub = (source: string) => ({ url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true });
registerHooks({
  resolve(name, context, next) {
    if (name === 'web-push') return stub('export const { sendNotification, WebPushError } = globalThis.fakePush');
    if (name === '@/lib/auth') return stub('export const siteUrl = () => "https://app.example"');
    if (name.startsWith('@/')) return next(new URL(`../src/${name.slice(2)}.ts`, import.meta.url).href, context);
    return next(name, context);
  },
});
const { POST } = await import('../src/app/api/reminders/route.ts');
const call = (secret: string | null, reminders: unknown[] = []) => POST(new Request('https://app.example/api/reminders', {
  method: 'POST', headers: secret === null ? {} : { authorization: `Bearer ${secret}` }, body: JSON.stringify({ reminders }),
}));

test('the route sends nothing without its keys and the right secret', async () => {
  assert.equal((await call('')).status, 503);
  Object.assign(process.env, { VAPID_PUBLIC_KEY: 'public', VAPID_PRIVATE_KEY: 'private', REMINDER_SECRET: 'right' });
  for (const secret of [null, '', 'wrong', 'undefined']) assert.equal((await call(secret)).status, 401, String(secret));
  assert.equal((await call('right')).status, 200);
  assert.equal(sent.length, 0);
});

test('a push service that never finishes its answer does not hold up the rest', async context => {
  context.mock.method(console, 'error', () => {});
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const reminder = { ...base, p256dh: 'p', auth: 'a', kind: 'class', at: new Date(Date.now() + 900000).toISOString() };
  const response = call('right', [{ ...reminder, id: 'stuck', endpoint: 'https://fcm.googleapis.com/never' }, { ...reminder, id: 'dead', endpoint: 'https://fcm.googleapis.com/410' }]);
  await new Promise(resolve => setImmediate(resolve));
  context.mock.timers.tick(15000);
  assert.deepEqual(await (await response).json(), { gone: ['dead'], failed: ['stuck'] });
});

test('dead browsers and failed sends are reported by delivery id', async context => {
  const log = context.mock.method(console, 'error', () => {});
  const at = new Date(Date.now() + 15 * 60000).toISOString();
  const reminder = (id: string, end: string, host = 'fcm.googleapis.com') =>
    ({ ...base, id, endpoint: `https://${host}/${end}`, p256dh: 'p', auth: 'a', kind: 'class', at });
  const response = await call('right', [reminder('ok', 'ok'), reminder('dead', '410'), reminder('missing', '404'), reminder('busy', '429'), reminder('elsewhere', 'ok', 'evil.example')]);
  const { gone, failed } = await response.json() as { gone: string[]; failed: string[] };
  assert.deepEqual([gone.sort(), failed.sort()], [['dead', 'missing'], ['busy', 'elsewhere']]);
  assert.equal(log.mock.callCount(), 2);
  assert.ok(!JSON.stringify(log.mock.calls.map(({ arguments: values }) => values)).includes('https://'), 'addresses stay out of the log');
  assert.equal(sent.length, 1);
  const [{ payload, options }] = sent;
  assert.deepEqual(Object.keys(JSON.parse(payload)).sort(), ['body', 'data', 'renotify', 'tag', 'title']);
  assert.ok(Math.abs(Number(options.TTL) - 900) <= 1);
  assert.match(String(options.topic), /^[a-f0-9]{32}$/);
});
