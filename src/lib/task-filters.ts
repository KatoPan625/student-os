import { localDateKey, toUtc, urgency } from './study.ts';
import { foldVietnamese } from './text.ts';
import type { Subject, Task } from './types.ts';

export type TaskFilters = {
  search: string;
  subject: string;
  due: 'all' | 'overdue' | 'today' | 'week';
  priority: 'all' | 'high';
  sort: 'due' | 'urgency' | 'newest';
};

export function filterTasks(tasks: Task[], subjects: Subject[], filters: Partial<TaskFilters>, now: number) {
  const words = foldVietnamese(filters.search ?? '').split(/\s+/).filter(Boolean);
  const byId = new Map(subjects.map(s => [s.id, s]));
  const today = Date.parse(toUtc(localDateKey(new Date(now).toISOString()) + 'T00:00'));
  const matches = tasks.filter(task => {
    if (filters.subject && filters.subject !== 'all' && task.subject_id !== filters.subject) return false;
    if (filters.priority === 'high' && task.priority !== 'high') return false;
    const due = Date.parse(task.due_at);
    if (filters.due === 'overdue' && (task.status === 'done' || due >= now)) return false;
    if (filters.due === 'today' || filters.due === 'week') {
      const days = filters.due === 'today' ? 1 : 7;
      if (due < today || due >= today + days * 86400000) return false;
    }
    if (!words.length) return true;
    const subject = byId.get(task.subject_id);
    const text = foldVietnamese([task.title, task.description, subject?.name, subject?.code].join(' '));
    return words.every(word => text.includes(word));
  });
  return matches.sort((a, b) => {
    if (filters.sort === 'newest') return Date.parse(b.created_at) - Date.parse(a.created_at);
    if (filters.sort === 'urgency') return urgency(a, now) - urgency(b, now);
    return Date.parse(a.due_at) - Date.parse(b.due_at);
  });
}
