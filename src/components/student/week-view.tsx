'use client';

import { useMemo, useState } from 'react';
import { subjectVars } from '@/lib/colors';
import { getDashboard } from '@/lib/study';
import type { ClassSession, StudentData, Subject, Task } from '@/lib/types';
import { buildWeek, clock, dueLabel, focusStats, formatMinutes, shortDate } from '@/lib/week';
import { ConfirmModal } from './confirm-modal';
import { useFocus } from './focus-provider';
import { IconChevronLeft, IconChevronRight } from './icons';
import { SessionModal } from './session-modal';
import { useShell } from './shell-context';
import { SubjectModal } from './subject-modal';
import { TaskModal } from './task-modal';
import { TimetableImportModal } from './timetable-import-modal';
import { useTaskStatus } from './use-task-status';

type Dialog = { kind: 'session'; item?: ClassSession } | { kind: 'task'; item: Task } | { kind: 'subject' | 'import' }
  | { kind: 'delete'; entity: 'task' | 'class_session'; id: string; title: string; description: string };

export function WeekView({ data, now }: { data: StudentData; now: number }) {
  const { tasks, toggle, error } = useTaskStatus(data.tasks);
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<number | null>(null); // Phones show one day at a time.
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const focus = useFocus();
  const { setFocusOpen } = useShell();
  const week = useMemo(() => buildWeek({ classSessions: data.classSessions, tasks }, now, offset), [data.classSessions, tasks, now, offset]);
  const { byDay } = useMemo(() => focusStats(data.focusSessions, now), [data.focusSessions, now]);
  const overdue = getDashboard({ ...data, tasks }, new Date(now)).overdueTasks;
  const late = overdue.at(-1);
  const subjects = useMemo(() => new Map<string, Subject>(data.subjects.map(s => [s.id, s])), [data.subjects]);
  const shown = picked ?? Math.max(0, week.days.findIndex(day => day.today));
  const longest = Math.max(...week.days.map(day => byDay.get(day.key) ?? 0), 50);
  const range = `${shortDate(week.days[0].key)} đến ${shortDate(week.days[6].key)}`;
  const close = () => setDialog(null);
  const move = (next: number) => {
    setOffset(next);
    setPicked(null);
  };
  const study = (task: Task) => {
    focus.start({ subjectId: task.subject_id, subjectName: subjects.get(task.subject_id)?.name ?? 'Môn học', taskTitle: task.title, minutes: 25 });
    setFocusOpen(true);
  };
  const askDelete = (entity: 'task' | 'class_session', item: Task | ClassSession) => setDialog({
    kind: 'delete', entity, id: item.id,
    ...('title' in item ? { title: 'Xóa bài tập', description: `Xóa bài tập “${item.title}”?` }
      : { title: 'Xóa buổi học', description: `Xóa buổi ${subjects.get(item.subject_id)?.name ?? 'học'} lúc ${dueLabel(item.starts_at, now)}?` }),
  });
  const previous = <button type="button" aria-label="Tuần trước" onClick={() => move(offset - 1)}><IconChevronLeft /></button>;
  const next = <button type="button" aria-label="Tuần sau" onClick={() => move(offset + 1)}><IconChevronRight /></button>;

  return (
    <div className="week-page">
      <h1 className="sr-only">Tuần {range}</h1>
      {error && <div className="strip strip-late"><p role="alert">{error}</p></div>}
      {!data.subjects.length ? (
        <div className="strip"><p>Tuần còn trống. Thêm môn học đầu tiên để xếp lịch và ghi hạn nộp.</p>
          <button type="button" className="btn" onClick={() => setDialog({ kind: 'subject' })}>Thêm môn học</button></div>
      ) : !data.classSessions.length && (
        <div className="strip"><p>Chưa có buổi học nào trong lịch.</p>
          <button type="button" className="btn" onClick={() => setDialog({ kind: 'import' })}>Nhập từ ảnh thời khóa biểu</button>
          <button type="button" className="btn" onClick={() => setDialog({ kind: 'session' })}>Thêm từng buổi</button></div>
      )}
      {late && offset === 0 && (
        <div className="strip strip-late">
          <p><strong>Quá hạn {dueLabel(late.due_at, now)}:</strong> {late.title}, {subjects.get(late.subject_id)?.name}</p>
          {/* The next overdue task takes this place at once, so the second half of a double click must not hit it. */}
          <button type="button" className="btn" onClick={event => { if (event.detail < 2) study(late); }}>Làm luôn</button>
          <button type="button" className="btn" onClick={event => { if (event.detail < 2) toggle(late); }}>Đã nộp rồi</button>
          {/* A plain count: the other ones are one tab away. */}
          {overdue.length > 1 && <span>và {overdue.length - 1} bài quá hạn khác</span>}
        </div>
      )}
      {offset !== 0 && (
        <div className="strip"><p>Đang xem tuần {range}</p><button type="button" className="btn" onClick={() => move(0)}>Về tuần này</button></div>
      )}

      <div className="day-strip" role="group" aria-label="Chọn ngày">
        {previous}
        {week.days.map((day, index) => (
          <button key={day.key} type="button" aria-pressed={index === shown} aria-current={day.today ? 'date' : undefined} onClick={() => setPicked(index)}>
            {day.label.replace('Thứ ', 'T')}<b>{Number(day.key.slice(8))}</b>
            <span aria-hidden="true">{day.blocks.map(({ session }) => <i key={session.id} style={subjectVars(subjects.get(session.subject_id)?.color)} />)}</span>
          </button>
        ))}
        {next}
      </div>

      <div className="week" style={{ '--from': week.fromHour, '--span': week.toHour - week.fromHour } as React.CSSProperties}>
        <div className="week-gutter">
          <div className="week-move">{previous}{next}</div>
          <div className="week-hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, hour) => hour).filter(hour => hour % 2 === 0 && hour > week.fromHour && hour < week.toHour).map(hour =>
              <span key={hour} style={{ '--at': hour } as React.CSSProperties}>{hour}</span>)}
            {week.nowMinute !== null && <span className="week-clock" style={{ '--at': week.nowMinute / 60 } as React.CSSProperties}>{clock(new Date(now).toISOString())}</span>}
          </div>
          <div className="week-key" aria-hidden="true">Nộp</div>
          <div className="week-key" aria-hidden="true">Đã học</div>
        </div>
        {week.days.map((day, index) => {
          const minutes = byDay.get(day.key) ?? 0;
          return (
            <section key={day.key} className={`week-day ${day.today ? 'today' : ''}`} data-shown={index === shown} aria-labelledby={`day-${day.key}`}>
              <h2 id={`day-${day.key}`}>
                {day.label}{day.today && <span className="sr-only">, hôm nay</span>}
                <b>{Number(day.key.slice(8))}{(index === 0 || day.key.endsWith('-01')) && <small>/{Number(day.key.slice(5, 7))}</small>}</b>
              </h2>
              <div className="week-column">
                {day.blocks.map(({ session, from, to, lane, lanes, past }) => {
                  const subject = subjects.get(session.subject_id);
                  return (
                    <button key={session.id} type="button" className={`week-block ${past ? 'past' : ''}`} onClick={() => setDialog({ kind: 'session', item: session })}
                      style={{ ...subjectVars(subject?.color), '--at': from / 60, '--to': to / 60, '--lane': lane, '--lanes': lanes } as React.CSSProperties}>
                      <b>{subject?.name ?? 'Chưa rõ môn'}</b>
                      {session.location && <span>{session.location}</span>}
                      <span>{clock(session.starts_at)}–{clock(session.ends_at)}</span>
                    </button>
                  );
                })}
                {day.today && week.nowMinute !== null && (
                  <div className="week-now" style={{ '--at': week.nowMinute / 60 } as React.CSSProperties}>{week.free}</div>
                )}
              </div>
              <ul className="week-due" aria-label={`Hạn nộp ${day.label}`}>
                {day.due.map(task => {
                  const subject = subjects.get(task.subject_id);
                  const done = task.status === 'done';
                  return (
                    <li key={task.id}>
                      <input type="checkbox" className="check" checked={done} style={subjectVars(subject?.color)}
                        onChange={() => toggle(task)} aria-label={`Đã nộp ${task.title}`} />
                      <button type="button" onClick={() => setDialog({ kind: 'task', item: task })}>
                        {done ? <s>{task.title}</s> : task.title}
                        <span className="meta">
                          <span className={!done && Date.parse(task.due_at) < now ? 'late' : undefined}>{clock(task.due_at)}</span> {subject?.code || subject?.name}
                          {task.priority === 'high' && !done && <span className="late"> gấp</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="week-focus">
                {minutes > 0 && <><i style={{ width: `${minutes / longest * 100}%` }} /><span className="sr-only">Đã học </span>{formatMinutes(minutes)}</>}
              </p>
            </section>
          );
        })}
      </div>

      {dialog?.kind === 'subject' && <SubjectModal isOpen onClose={close} />}
      {dialog?.kind === 'import' && <TimetableImportModal subjects={data.subjects} onClose={close} />}
      {dialog?.kind === 'session' && <SessionModal isOpen onClose={close} subjects={data.subjects} session={dialog.item}
        onDelete={dialog.item && (() => askDelete('class_session', dialog.item!))} />}
      {dialog?.kind === 'task' && <TaskModal isOpen onClose={close} subjects={data.subjects} task={dialog.item} onDelete={() => askDelete('task', dialog.item)} />}
      {dialog?.kind === 'delete' && <ConfirmModal isOpen onClose={close} entity={dialog.entity} id={dialog.id}
        title={dialog.title} description={dialog.description} sessions={data.classSessions} />}
    </div>
  );
}
