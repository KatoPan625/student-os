'use client';

import { useMemo, useState } from 'react';
import { subjectVars } from '@/lib/colors';
import { filterTasks, type TaskFilters } from '@/lib/task-filters';
import type { StudentData, Subject, Task, TaskStatus } from '@/lib/types';
import { dueLabel } from '@/lib/week';
import { ConfirmModal } from './confirm-modal';
import { useFocus } from './focus-provider';
import { useShell } from './shell-context';
import { TaskModal } from './task-modal';
import { useTaskStatus } from './use-task-status';

const TASK_MIME = 'application/x-student-os-task';
const COLUMNS: { status: TaskStatus; title: string; empty: string }[] = [
  { status: 'todo', title: 'Cần làm', empty: 'Không có bài nào đang chờ.' },
  { status: 'doing', title: 'Đang làm', empty: 'Bấm “Bắt đầu làm” ở một bài để đưa sang đây.' },
  { status: 'done', title: 'Đã nộp', empty: 'Tích vào ô vuông khi nộp xong một bài.' },
];
const defaults: TaskFilters = { search: '', subject: 'all', priority: 'all', due: 'all', sort: 'due' };

export function TasksView({ data, now }: { data: StudentData; now: number }) {
  const [filters, setFilters] = useState(defaults);
  const [active, setActive] = useState<TaskStatus>('todo');
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  const { tasks, setStatus, toggle, error } = useTaskStatus(data.tasks);
  const focus = useFocus();
  const { setFocusOpen } = useShell();

  const subjects = useMemo(() => new Map<string, Subject>(data.subjects.map(s => [s.id, s])), [data.subjects]);
  const found = useMemo(() => filterTasks(tasks, data.subjects, filters, now), [tasks, data.subjects, filters, now]);
  const hasFilters = (Object.keys(defaults) as (keyof TaskFilters)[]).some(key => filters[key] !== defaults[key]);
  const columns = COLUMNS.map(column => ({ ...column, tasks: found.filter(t => t.status === column.status) }));
  const select = <K extends keyof TaskFilters>(key: K, label: string, options: [TaskFilters[K], string][]) => (
    <select aria-label={label} value={filters[key]} onChange={event => setFilters({ ...filters, [key]: event.target.value })}>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  );
  const study = (task: Task) => {
    focus.start({ subjectId: task.subject_id, subjectName: subjects.get(task.subject_id)?.name ?? 'Môn học', taskTitle: task.title, minutes: 25 });
    setFocusOpen(true);
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Bài tập</h1>
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Thêm bài tập</button>
      </header>

      {data.tasks.length > 0 && (
        <div className="filters">
          <input type="search" aria-label="Tìm bài tập" placeholder="Tìm theo tên bài, ghi chú, môn" value={filters.search}
            onChange={event => setFilters({ ...filters, search: event.target.value })} />
          {select('subject', 'Môn học', [['all', 'Mọi môn'], ...data.subjects.map((s): [string, string] => [s.id, s.name])])}
          {select('due', 'Hạn nộp', [['all', 'Mọi hạn nộp'], ['overdue', 'Quá hạn'], ['today', 'Hôm nay'], ['week', '7 ngày tới']])}
          {select('priority', 'Độ ưu tiên', [['all', 'Mọi độ gấp'], ['high', 'Chỉ bài gấp']])}
          {select('sort', 'Sắp xếp', [['due', 'Hạn gần trước'], ['urgency', 'Gấp trước'], ['newest', 'Mới thêm trước']])}
          <p className="meta">
            <span role="status">{found.length ? `${found.length} bài` : 'Không có bài nào khớp'}</span>
            {hasFilters && <button type="button" className="link" onClick={() => setFilters(defaults)}>Xóa bộ lọc</button>}
          </p>
        </div>
      )}
      {error && <p className="form-message" role="alert">{error}</p>}

      {!data.tasks.length ? (
        <p className="empty">Chưa có bài tập nào. Gõ vào ô “Thêm” phía trên, ví dụ “nộp lab OSPF thứ 4 23h”.</p>
      ) : (
        <>
          <div className="segments task-switch" role="group" aria-label="Trạng thái bài tập">
            {columns.map(({ status, title, tasks: items }) => (
              <button key={status} type="button" aria-pressed={active === status} onClick={() => setActive(status)}>{title} {items.length}</button>
            ))}
          </div>
          <div className="board">
            {columns.map(({ status, title, empty, tasks: items }) => (
              <section key={status} data-active={status === active} className={dragOver === status ? 'drag-over' : undefined} aria-labelledby={`col-${status}`}
                onDragOver={event => {
                  if (!event.dataTransfer.types.includes(TASK_MIME)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDragOver(status);
                }}
                onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(null); }}
                onDrop={event => {
                  event.preventDefault();
                  setDragOver(null);
                  const task = tasks.find(t => t.id === event.dataTransfer.getData(TASK_MIME));
                  if (task) setStatus(task, status);
                }}>
                <h2 id={`col-${status}`}>{title}<b>{items.length}</b></h2>
                {!items.length && !hasFilters && <p className="meta">{empty}</p>}
                <ul>
                  {items.map(task => (
                    <TaskItem key={task.id} task={task} subject={subjects.get(task.subject_id)} now={now} onStatus={next => setStatus(task, next)} onToggle={() => toggle(task)}
                      onStudy={() => study(task)} onEdit={() => setEditing(task)} onDelete={() => setDeleting(task)} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      <TaskModal isOpen={!!editing} onClose={() => setEditing(null)} task={editing === 'new' ? null : editing} subjects={data.subjects}
        defaultSubjectId={filters.subject !== 'all' ? filters.subject : undefined} />
      {deleting && <ConfirmModal isOpen onClose={() => setDeleting(null)} entity="task" id={deleting.id}
        title="Xóa bài tập" description={`Xóa bài tập “${deleting.title}”?`} />}
    </div>
  );
}

function TaskItem({ task, subject, now, onStatus, onToggle, onStudy, onEdit, onDelete }: {
  task: Task; subject?: Subject; now: number; onStatus: (status: TaskStatus) => void; onToggle: () => void; onStudy: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const done = task.status === 'done';
  const overdue = !done && Date.parse(task.due_at) < now;
  return (
    <li className="task" draggable onDragStart={event => {
      event.dataTransfer.setData(TASK_MIME, task.id);
      event.dataTransfer.effectAllowed = 'move';
    }}>
      <input type="checkbox" className="check" checked={done} style={subjectVars(subject?.color)}
        onChange={onToggle} aria-label={`Đã nộp ${task.title}`} />
      <div>
        <h3><button type="button" onClick={onEdit} aria-label={`Sửa bài tập ${task.title}`}>{done ? <s>{task.title}</s> : task.title}</button></h3>
        <p className="meta">
          <span className="subject" style={subjectVars(subject?.color)}>{subject?.name ?? 'Chưa rõ môn'}</span>
          <time dateTime={task.due_at} className={overdue ? 'late' : undefined}>{overdue && 'quá hạn '}{dueLabel(task.due_at, now)}</time>
          {task.priority === 'high' && !done && <span className="late">gấp</span>}
        </p>
        {task.description && <p className="task-note">{task.description}</p>}
        <p className="task-actions">
          {!done && <button type="button" className="link" onClick={onStudy} aria-label={`Học 25 phút: ${task.title}`}>Học 25 phút</button>}
          {task.status === 'todo' && <button type="button" className="link" onClick={() => onStatus('doing')} aria-label={`Bắt đầu làm ${task.title}`}>Bắt đầu làm</button>}
          {task.status === 'doing' && <button type="button" className="link" onClick={() => onStatus('todo')} aria-label={`Để sau ${task.title}`}>Để sau</button>}
          <button type="button" className="link" onClick={onDelete} aria-label={`Xóa bài tập ${task.title}`}>Xóa</button>
        </p>
      </div>
    </li>
  );
}
