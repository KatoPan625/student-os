'use client';

import { useMemo, useState } from 'react';
import { subjectVars } from '@/lib/colors';
import { getMonthDays, localDateKey, toUtc } from '@/lib/study';
import type { ClassSession, StudentData, Subject, Task } from '@/lib/types';
import { clock, dueLabel, shortDate, WEEKDAYS } from '@/lib/week';
import { ConfirmModal } from './confirm-modal';
import { IconChevronLeft, IconChevronRight } from './icons';
import { SessionModal } from './session-modal';
import { TaskModal } from './task-modal';
import { TimetableImportModal } from './timetable-import-modal';

function eventsForDay(data: StudentData, key: string) {
  const start = Date.parse(toUtc(key + 'T00:00'));
  const end = start + 86400000;
  const sessions = data.classSessions.filter(s => Date.parse(s.starts_at) < end && Date.parse(s.ends_at) > start);
  const tasks = data.tasks.filter(t => Date.parse(t.due_at) >= start && Date.parse(t.due_at) < end);
  const events = [
    ...sessions.map(item => ({ item, at: item.starts_at })),
    ...tasks.map(item => ({ item, at: item.due_at })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { events, classes: sessions.length, deadlines: tasks.length };
}

export function CalendarView({ data, now }: { data: StudentData; now: number }) {
  const today = localDateKey(new Date(now).toISOString());
  const [selected, setSelected] = useState(today);
  const [session, setSession] = useState<ClassSession | 'new' | null>(null);
  const [task, setTask] = useState<Task | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ClassSession | Task | null>(null);
  const [importing, setImporting] = useState(false);
  const [year, month] = selected.split('-').map(Number);
  const subjects = useMemo(() => new Map<string, Subject>(data.subjects.map(s => [s.id, s])), [data.subjects]);
  const days = useMemo(() => getMonthDays(year, month).map(key => ({ key, ...eventsForDay(data, key) })), [data, year, month]);
  const agenda = days.find(day => day.key === selected)?.events ?? [];
  const dayName = selected === today ? 'Hôm nay' : WEEKDAYS[days.findIndex(day => day.key === selected) % 7];
  const changeMonth = (delta: number) => setSelected(new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 10));

  return (
    <div className="page">
      <header className="page-head">
        <h1 aria-live="polite">Tháng {month} năm {year}</h1>
        <div className="month-move">
          <button type="button" aria-label="Tháng trước" onClick={() => changeMonth(-1)}><IconChevronLeft /></button>
          <button type="button" aria-label="Tháng sau" onClick={() => changeMonth(1)}><IconChevronRight /></button>
          {selected !== today && <button type="button" className="link" onClick={() => setSelected(today)}>Hôm nay</button>}
        </div>
        <div className="month-tools">
          <button type="button" className="link" onClick={() => setImporting(true)}>Nhập từ ảnh thời khóa biểu</button>
          <a className="link" href="/calendar.ics" download>Tải lịch (.ics)</a>
        </div>
      </header>

      <div className="month">
        <table className="month-table" aria-label={`Lịch tháng ${month} năm ${year}`}>
          <thead><tr>{WEEKDAYS.map(day => <th key={day} scope="col">{day}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: days.length / 7 }, (_, week) => (
              <tr key={week}>
                {days.slice(week * 7, week * 7 + 7).map(({ key, events, classes, deadlines }) => (
                  <td key={key} className={key.slice(0, 7) !== selected.slice(0, 7) ? 'other-month' : undefined}>
                    <button type="button" onClick={() => setSelected(key)} aria-pressed={key === selected} aria-current={key === today ? 'date' : undefined}
                      aria-label={`Ngày ${shortDate(key)}: ${classes} buổi học, ${deadlines} hạn nộp`}>
                      <b>{Number(key.slice(8))}</b>
                      {events.slice(0, 3).map(({ item, at }) => {
                        const subject = subjects.get(item.subject_id);
                        return 'title' in item
                          ? <span key={item.id} className="month-due" style={subjectVars(subject?.color)}>{item.status === 'done' ? <s>{item.title}</s> : item.title}</span>
                          : <span key={item.id} className="month-class" style={subjectVars(subject?.color)}>{clock(at)} {subject?.name}</span>;
                      })}
                      {events.length > 3 && <span className="month-more">và {events.length - 3} mục nữa</span>}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        <section className="month-day" aria-labelledby="selected-day">
          <h2 id="selected-day" aria-live="polite">{dayName}<b>{shortDate(selected)}</b></h2>
          {!agenda.length && <p className="meta">Ngày này còn trống.</p>}
          <ol>
            {agenda.map(({ item, at }) => {
              const subject = subjects.get(item.subject_id);
              const isTask = 'title' in item;
              const name = subject?.name ?? 'Chưa rõ môn';
              const label = `${isTask ? `bài tập ${item.title}` : `buổi học ${name}`} lúc ${clock(at)}`;
              return (
                <li key={item.id}>
                  <time dateTime={at}>{clock(at)}</time>
                  <div>
                    <h3>{isTask ? `Nộp ${item.title}` : name}</h3>
                    <p className="meta">
                      {isTask
                        ? <><span className="subject" style={subjectVars(subject?.color)}>{name}</span>{{ todo: 'cần làm', doing: 'đang làm', done: 'đã nộp' }[item.status]}</>
                        : <><span className="subject" style={subjectVars(subject?.color)}>đến {localDateKey(item.ends_at) === selected ? clock(item.ends_at) : dueLabel(item.ends_at, now)}</span>{item.location}</>}
                    </p>
                    <p className="row-actions">
                      <button type="button" className="link" aria-label={`Sửa ${label}`} onClick={() => isTask ? setTask(item) : setSession(item)}>Sửa</button>
                      <button type="button" className="link" aria-label={`Xóa ${label}`} onClick={() => setDeleting(item)}>Xóa</button>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="month-add">
            <button type="button" className="btn" onClick={() => setSession('new')}>Thêm buổi học</button>
            <button type="button" className="btn" onClick={() => setTask('new')}>Thêm bài tập</button>
          </div>
        </section>
      </div>

      {importing && <TimetableImportModal subjects={data.subjects} onClose={() => setImporting(false)} />}
      <SessionModal isOpen={!!session} onClose={() => setSession(null)} session={session === 'new' ? null : session} subjects={data.subjects} defaultDateKey={selected} />
      <TaskModal isOpen={!!task} onClose={() => setTask(null)} task={task === 'new' ? null : task} subjects={data.subjects} defaultDateKey={selected} />
      {deleting && ('title' in deleting
        ? <ConfirmModal isOpen onClose={() => setDeleting(null)} entity="task" id={deleting.id} title="Xóa bài tập" description={`Xóa bài tập “${deleting.title}”?`} />
        : <ConfirmModal isOpen onClose={() => setDeleting(null)} entity="class_session" id={deleting.id} sessions={data.classSessions} title="Xóa buổi học"
            description={`Xóa buổi ${subjects.get(deleting.subject_id)?.name ?? 'học'} lúc ${dueLabel(deleting.starts_at, now)}?`} />)}
    </div>
  );
}
