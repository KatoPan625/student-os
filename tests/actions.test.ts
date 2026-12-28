import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Task, TaskStatus } from '../src/lib/types.ts';

type Row = Record<string, unknown>;
const uuid = (n: number) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
const math = uuid(900), gone = uuid(901);
let rows: Record<string, Row[]> = {};

// In-memory tables with no row-level security, so only the action's own user_id filters protect other people's rows.
function from(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let remove = false;
  let patch: Row = {};
  let error: { code: string } | null = null;
  const run = () => {
    if (error) return { data: null, error };
    const data = rows[table].filter(row => filters.every(matches => matches(row)));
    for (const row of data) Object.assign(row, patch);
    if (remove) rows[table] = rows[table].filter(row => !data.includes(row));
    return { data, error };
  };
  const query = {
    select: () => query,
    delete() { remove = true; return query; },
    update(values: Row) { patch = values; return query; },
    insert(row: Row) {
      if (rows[table].some(old => old.id === row.id)) error = { code: '23505' };
      else if (row.subject_id === gone) error = { code: '23503' };
      else rows[table].push(row);
      return query;
    },
    eq(key: string, value: unknown) { filters.push(row => row[key] === value); return query; },
    in(key: string, values: unknown[]) { filters.push(row => values.includes(row[key])); return query; },
    async maybeSingle() { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
    then(resolve: (result: unknown) => void) { resolve(run()); },
  };
  return query;
}
Object.assign(globalThis, { testAuth: { supabase: { from }, user: { id: 'me' } } });
// Just enough of React to run a hook once; a transition leaves its promise in globalThis.testSaving.
const react = `export const useRef=value=>({current:value}),useState=value=>[value,()=>{}],useOptimistic=useState,
useTransition=()=>[false,save=>{globalThis.testSaving=save()}]`;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/cache') return { url: 'data:text/javascript,export const revalidatePath=()=>{}', shortCircuit: true };
    if (specifier === 'react') return { url: 'data:text/javascript,' + encodeURIComponent(react), shortCircuit: true };
    if (specifier === '@/lib/auth') return { url: 'data:text/javascript,export const requireUser=async()=>globalThis.testAuth', shortCircuit: true };
    return next(specifier.startsWith('@/') ? new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
  },
});
const { logFocusSession, mutateStudentData } = await import('../src/app/(student)/actions.ts');
const { useTaskStatus: taskStatus } = await import('../src/components/student/use-task-status.ts');

test('series delete touches only the signed-in user\'s matching sessions', async () => {
  const session = (n: number, day: number, change: Row = {}) => ({ id: uuid(n), user_id: 'me', subject_id: math,
    created_at: '2026-09-01T00:00:00Z', starts_at: `2026-10-${day}T01:00:00Z`, ends_at: `2026-10-${day}T03:00:00Z`, ...change });
  const seed = () => { rows = { class_sessions: [session(1, 10), session(2, 17), session(3, 24), session(4, 18),
    session(5, 24, { user_id: 'other' }), session(6, 24, { subject_id: gone }), session(7, 24, { created_at: '2026-09-02T00:00:00Z' })] }; };
  const remove = (n: number, scope?: string) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ entity: 'class_session', intent: 'delete', id: uuid(n), ...(scope && { scope }) })) form.set(key, value);
    return mutateStudentData({ ok: false, message: '' }, form);
  };
  const left = () => rows.class_sessions.map(row => Number(String(row.id).slice(0, 8)));
  for (const [scope, message, rest] of [
    ['following', 'Đã xóa 2 buổi học.', [1, 4, 5, 6, 7]], ['series', 'Đã xóa 3 buổi học.', [4, 5, 6, 7]],
    [undefined, 'Đã xóa bản ghi.', [1, 3, 4, 5, 6, 7]],
  ] as const) {
    seed();
    assert.deepEqual(await remove(2, scope), { ok: true, message });
    assert.deepEqual(left(), rest);
  }
  seed();
  for (const [n, scope] of [[5, 'series'], [5, 'following'], [5, undefined], [2, 'all'], [99, 'series']] as const) {
    assert.equal((await remove(n, scope)).ok, false);
    assert.equal(left().length, 7);
  }
});

test('a focus block is stored once, and only permanent failures are marked permanent', async () => {
  rows = { focus_sessions: [{ id: uuid(5), user_id: 'other' }] };
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const block = { id: uuid(1), subject_id: math, started_at: ago(1500000), minutes: 25 };
  assert.equal((await logFocusSession({ ...block, user_id: 'other' })).ok, true);
  assert.equal((await logFocusSession(block)).ok, true);
  assert.deepEqual(rows.focus_sessions.slice(1), [{ ...block, user_id: 'me' }]);
  for (const [change, permanent] of [
    [{ id: uuid(5) }, undefined], [{ id: uuid(2), subject_id: gone }, undefined], [{ id: uuid(2), started_at: ago(86401000) }, true],
    [{ id: uuid(2), started_at: ago(-120000) }, undefined], [{ id: 'x' }, undefined], [{ id: uuid(2), minutes: 181 }, undefined],
  ] as const) {
    const result = await logFocusSession({ ...block, ...change });
    assert.deepEqual([result.ok, result.permanent], [false, permanent]);
  }
  assert.equal((await logFocusSession(null)).ok, false);
  assert.equal(rows.focus_sessions.length, 2);
  assert.equal((await logFocusSession({ ...block, id: uuid(3), started_at: ago(86390000) })).ok, true);
});

test('unticking a task brings back the status it had before, and nothing else changes', async () => {
  for (const [first, statuses] of [['doing', ['done', 'doing', 'done', 'doing']], ['todo', ['done', 'todo']], ['done', ['todo', 'done', 'todo']]] as const) {
    const task = { id: uuid(1), user_id: 'me', subject_id: math, title: 'Bài 1', description: 'Ghi chú',
      due_at: '2026-12-31T16:59:00.000Z', status: first as TaskStatus, priority: 'high' as const, created_at: '' };
    rows = { tasks: [{ ...task }] };
    const { toggle } = taskStatus([task]);
    for (const status of statuses) {
      toggle(rows.tasks[0] as Task);
      await (globalThis as { testSaving?: Promise<void> }).testSaving;
      assert.deepEqual(rows.tasks, [{ ...task, status }]);
    }
  }
});
