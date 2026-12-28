import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import ts from 'typescript';
import { elapsedMinutes, expired, parseFocusState, remainingMs } from '../src/lib/focus.ts';
import type { FocusApi } from '../src/components/student/focus-provider.tsx';

const startedAt = '2026-12-30T04:00:00.000Z';
const now = Date.parse(startedAt);
const entry = {
  id: '11111111-1111-4111-8111-111111111111',
  subjectId: '22222222-2222-4222-8222-222222222222',
  startedAt, minutes: 25,
};
const run = { ...entry, subjectName: 'Toán', taskTitle: null, endAt: now + 1500000, remaining: 1500000 };
const paused = { ...run, endAt: null, remaining: 1376543, taskTitle: 'Bài 1' };
const unsaved = { ...entry, message: 'Mất kết nối', permanent: false };

test('stored blocks survive serialization in each state', () => {
  for (const state of [{ run, unsaved: null }, { run: paused, unsaved: null }, { run: null, unsaved }]) {
    assert.deepEqual(parseFocusState(JSON.stringify(state)), state);
  }
});

test('malformed and unrelated storage is ignored', () => {
  for (const raw of [null, '', 'broken', 'null', 'false', '[]', '{}', JSON.stringify({ run, unsaved }),
    JSON.stringify({ run: null, unsaved: { ...unsaved, permanent: 'false' } })]) {
    assert.equal(parseFocusState(raw), null);
  }
  for (const invalid of [{ id: 'other' }, { subjectId: 5 }, { subjectName: [] }, { taskTitle: {} },
    { startedAt: 'invalid' }, { minutes: 0 }, { minutes: 181 }, { minutes: 1.2 },
    { endAt: 'tomorrow' }, { remaining: -1 }, { remaining: 1500001 }]) {
    assert.equal(parseFocusState(JSON.stringify({ run: { ...run, ...invalid }, unsaved: null })), null);
  }
});

test('wall clock counts complete minutes and caps at the original duration after reopening', () => {
  for (const [delta, remaining, minutes] of [
    [-1, 1500000, 0], [59999, 1440001, 0], [60000, 1440000, 1],
    [1499999, 1, 24], [1500000, 0, 25], [7200000, 0, 25],
  ]) {
    assert.equal(remainingMs(run, now + delta), remaining);
    assert.equal(elapsedMinutes(run, now + delta), minutes);
  }
});

test('paused milliseconds stay exact and pause time is excluded after resume', () => {
  const later = now + 7200000;
  assert.equal(remainingMs(paused, later), 1376543);
  assert.equal(elapsedMinutes(paused, later), 2);
  const resumed = { ...paused, endAt: later + paused.remaining };
  assert.equal(remainingMs(resumed, later + 543), 1376000);
  assert.equal(elapsedMinutes(resumed, later + 60000), 3);
});

test('expiry is strictly over 24 hours', () => {
  assert.equal(expired(startedAt, now + 86400000), false);
  assert.equal(expired(startedAt, now + 86400001), true);
});

// The components run without a browser: React is reduced to stubs that hand out the store, and elements stay plain objects.
const browser = globalThis as unknown as {
  focusStore: { subscribe(changed: () => void): void; snapshot(): FocusApi };
  saveFocus(entry: { id: string; minutes: number }): Promise<{ ok: boolean; message: string; permanent?: boolean }>;
};
const stubs = `export const createContext=value=>value,use=value=>value,useMemo=make=>make(),useRef=value=>({current:value}),
useEffect=()=>{},useLayoutEffect=()=>{},useSyncExternalStore=(subscribe,snapshot)=>{globalThis.focusStore={subscribe,snapshot};return null},
useRouter=()=>({refresh(){}}),jsx=(type,props)=>({type,props}),jsxs=jsx,logFocusSession=entry=>globalThis.saveFocus(entry)`;
registerHooks({
  resolve(specifier, context, next) {
    if (/^(?:react|react\/jsx-runtime|next\/navigation|@\/app\/.*)$/.test(specifier)) return { url: 'data:text/javascript,' + encodeURIComponent(stubs), shortCircuit: true };
    return next(specifier.startsWith('@/') ? new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('.tsx')) return next(url, context);
    const compilerOptions = { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext };
    return { format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), { compilerOptions }).outputText, shortCircuit: true };
  },
});
const stored = new Map<string, string>();
const events = { addEventListener() {}, removeEventListener() {} };
for (const [name, value] of Object.entries({
  window: { ...events, setTimeout: () => 0, clearTimeout() {} }, document: events,
  localStorage: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, text: string) => stored.set(key, text), removeItem: (key: string) => stored.delete(key) },
})) Object.defineProperty(globalThis, name, { value, configurable: true });
const { FocusProvider: provider } = await import('../src/components/student/focus-provider.tsx');
const { Modal: modal } = await import('../src/components/student/modal.tsx');

/** Loads the page anew: a fresh store over the same localStorage. */
function openPage() {
  provider({ userId: 'me', children: null });
  browser.focusStore.subscribe(() => {});
  return browser.focusStore.snapshot;
}
const saved = () => new Promise(resolve => setImmediate(resolve));
const math = { subjectId: entry.subjectId, subjectName: 'Toán', minutes: 25 };

test('a block survives a reload, and starting another one explains itself instead of replacing it', () => {
  mock.timers.enable({ apis: ['Date'], now });
  openPage()().start(math);
  mock.timers.tick(600000);
  const page = openPage();
  const { run, remainingMs: left, running } = page();
  assert.deepEqual([run?.subjectName, left, running], ['Toán', 900000, true]);
  page().start({ ...math, taskTitle: 'Bài 2' });
  assert.match(page().notice!.text, /“Toán”/);
  assert.equal(page().run?.id, run?.id);
  page().start(math);
  assert.equal(page().notice, null);
  page().clear();
  mock.timers.reset();
});

test('a failed save stays retryable across a reload, a permanent failure can only be discarded', async () => {
  mock.timers.enable({ apis: ['Date'], now });
  const sent: unknown[] = [];
  let result: Awaited<ReturnType<typeof browser.saveFocus>> = { ok: false, message: 'Môn học đã bị xóa.' };
  browser.saveFocus = async block => { sent.push([block.id, block.minutes]); return result; };
  let page = openPage();
  page().start(math);
  const id = page().run!.id;
  mock.timers.tick(600000);
  page().finish();
  await saved();
  page = openPage();
  assert.deepEqual([page().run, page().unsaved, page().canRetry, page().notice?.text], [null, true, true, 'Môn học đã bị xóa.']);
  page().start(math);
  assert.equal(page().run, null);
  result = { ok: false, message: 'Quá cũ.', permanent: true };
  page().retry();
  await saved();
  assert.deepEqual([page().unsaved, page().canRetry], [true, false]);
  page().retry();
  page().discard();
  assert.deepEqual([page().unsaved, stored.size], [false, 0]);
  assert.deepEqual(sent, [[id, 10], [id, 10]]);
  mock.timers.reset();
});

test('signing out forgets the block, even one that is still being saved', async () => {
  mock.timers.enable({ apis: ['Date'], now });
  const page = openPage();
  page().start(math);
  page().clear();
  assert.deepEqual([page().run, stored.size], [null, 0]);
  page().start(math);
  mock.timers.tick(600000);
  browser.saveFocus = async () => ({ ok: false, message: 'Mất kết nối.' });
  page().finish();
  assert.equal(page().saving, true);
  page().clear();
  await saved();
  assert.deepEqual([page().unsaved, page().saving, stored.size], [false, false, 0]);
  mock.timers.reset();
});

test('a dialog closes on its own cancel event, not on one from a file picker inside it', () => {
  let closed = 0;
  const cancel = (pending: boolean, target: string) => modal({ titleId: 't', pending, onClose: () => closed++, children: null })
    .props.onCancel({ target, currentTarget: 'dialog', preventDefault() {} });
  cancel(false, 'file input');
  cancel(true, 'dialog');
  assert.equal(closed, 0);
  cancel(false, 'dialog');
  assert.equal(closed, 1);
});
