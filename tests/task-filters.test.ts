import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterTasks, type TaskFilters } from '../src/lib/task-filters.ts';
import type { Task } from '../src/lib/types.ts';

const now = Date.parse('2026-10-10T05:00Z');
const common = {user_id:'me', created_at:'2026-09-01T00:00Z'};
const subjects = [{...common, id:'a', name:'Đại số', code:'MTH', color:'violet'}];
const base: Task = {...common, id:'a', subject_id:'a', title:'Ôn tập', description:'Phương trình',
  status:'todo', priority:'normal', due_at:'2026-10-10T05:00Z'};
const tasks: Task[] = [
  {...base, id:'b', subject_id:'b', description:null, priority:'high', due_at:'2026-10-11T05:00Z'},
  base,
  {...base, id:'c', priority:'high', due_at:'2026-10-09T17:00Z', created_at:'2026-10-01T00:00Z'},
  {...base, id:'d', status:'done', due_at:'2026-10-09T16:59:59Z'},
];
const ids = (filters: Partial<TaskFilters>) => filterTasks(tasks, subjects, filters, now).map(t => t.id);

test('all folded words must match across task and subject fields', () => {
  assert.deepEqual(ids({search:'  mTh   dai ON trinh '}), ['d','c','a']);
  assert.deepEqual(ids({search:'ôn thiếu'}), []);
  assert.deepEqual(ids({search:'on', subject:'b'}), ['b']);
  assert.deepEqual(ids({priority:'high'}), ['c','b']);
  assert.deepEqual(ids({priority:'high', subject:'a', due:'today', search:'phuong'}), ['c']);
});

test('Vietnam midnight is inclusive, next midnight exclusive, overdue excludes done and now', () => {
  assert.deepEqual(ids({due:'overdue'}), ['c']);
  assert.deepEqual(ids({due:'today'}), ['c','a']);
  const rows = [...tasks, {...base, id:'last', due_at:'2026-10-16T16:59:59Z'},
    {...base, id:'next', due_at:'2026-10-16T17:00Z'}];
  assert.deepEqual(filterTasks(rows, subjects, {due:'week'}, now).map(t => t.id), ['c','a','b','last']);
});

test('deadline, dashboard urgency and newest order leave the source unchanged', () => {
  assert.deepEqual(ids({}), ['d','c','a','b']);
  assert.deepEqual(ids({sort:'urgency'}), ['d','c','b','a']);
  assert.deepEqual(ids({sort:'newest'}), ['c','b','a','d']);
  assert.deepEqual(tasks.map(t => t.id), ['b','a','c','d']);
});

test('just after Vietnam midnight, today and 7 days use the Vietnam date, not the UTC one', () => {
  const night = Date.parse('2026-10-10T17:30Z'); // 00:30 on 11 October in Vietnam
  const rows = ['2026-10-10T16:59Z', '2026-10-10T17:00Z', '2026-10-11T16:59Z', '2026-10-17T16:59Z', '2026-10-17T17:00Z']
    .map((due_at, i) => ({...base, id:String(i), due_at}));
  const due = (value: TaskFilters['due']) => filterTasks(rows, subjects, {due: value}, night).map(t => t.id);
  assert.deepEqual(due('today'), ['1','2']);
  assert.deepEqual(due('week'), ['1','2','3']);
});
