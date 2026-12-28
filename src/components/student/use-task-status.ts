'use client';

import { useOptimistic, useRef, useState, useTransition } from 'react';
import { mutateStudentData } from '@/app/(student)/actions';
import { toLocalInput } from '@/lib/study';
import type { Task, TaskStatus } from '@/lib/types';

/** The save action replaces the whole task, so every field is sent along with the new status. */
function taskForm(task: Task, status: TaskStatus): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    entity: 'task', intent: 'save', id: task.id, subject_id: task.subject_id, title: task.title,
    description: task.description ?? '', due_at: toLocalInput(task.due_at), status,
  })) form.set(key, value);
  return form;
}

/** Moves a task right away and puts it back with an error message when the save fails. */
export function useTaskStatus(saved: Task[]) {
  const [tasks, move] = useOptimistic(saved, (current, next: { id: string; status: TaskStatus }) =>
    current.map(task => task.id === next.id ? { ...task, status: next.status } : task));
  const [, startTransition] = useTransition();
  const [error, setError] = useState('');

  function setStatus(task: Task, status: TaskStatus) {
    if (task.status === status) return;
    setError('');
    startTransition(async () => {
      move({ id: task.id, status });
      const result = await mutateStudentData({ ok: false, message: '' }, taskForm(task, status))
        .catch(() => ({ ok: false, message: 'Mất kết nối.' }));
      if (!result.ok) setError(`Chưa đổi được “${task.title}”. ${result.message}`);
    });
  }

  /** The checkbox: unticking goes back to the status the task had before it was ticked here. */
  const before = useRef(new Map<string, TaskStatus>());
  function toggle(task: Task) {
    if (task.status === 'done') return setStatus(task, before.current.get(task.id) ?? 'todo');
    before.current.set(task.id, task.status);
    setStatus(task, 'done');
  }
  return { tasks, setStatus, toggle, error };
}
