'use client';

import { useState } from 'react';
import { subjectVars } from '@/lib/colors';
import { getDashboard } from '@/lib/study';
import { dueLabel, focusStats, formatMinutes } from '@/lib/week';
import type { StudentData } from '@/lib/types';
import { useFocus } from './focus-provider';
import { Modal } from './modal';
import { useShell } from './shell-context';

function formatClock(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

function FocusActions({ autoFocus }: { autoFocus?: boolean }) {
  const focus = useFocus();
  if (focus.saving) return null;
  return focus.unsaved ? (
    <>
      {focus.canRetry && <button type="button" className="btn btn-primary" onClick={focus.retry}>Thử lưu lại</button>}
      <button type="button" className="btn" onClick={focus.discard}>Bỏ phiên</button>
    </>
  ) : (
    <>
      <button type="button" className="btn btn-primary" autoFocus={autoFocus} onClick={focus.running ? focus.pause : focus.resume}>
        {focus.running ? 'Tạm dừng' : 'Học tiếp'}
      </button>
      <button type="button" className="btn" onClick={focus.finish}>Kết thúc và lưu</button>
    </>
  );
}

/** The timer in the top bar: starts a session when idle, shows the countdown on every screen while one runs. */
export function FocusButton() {
  const { run, running, remainingMs } = useFocus();
  const { setFocusOpen } = useShell();
  return (
    <button type="button" className={`btn top-focus ${run ? 'btn-primary' : ''}`} onClick={() => setFocusOpen(true)}>
      {run ? <><span className="top-focus-name">{run.taskTitle || run.subjectName}</span> {formatClock(remainingMs)}{!running && ', đang dừng'}</> : 'Học 25:00'}
    </button>
  );
}

export function FocusStrip() {
  const { unsaved, saving, notice } = useFocus();
  if (!unsaved || saving) return null;
  return <div className="strip"><p role="alert">{notice?.text}</p><FocusActions /></div>;
}

export function FocusDialog({ data, now }: { data: StudentData; now: number }) {
  const { focusOpen, setFocusOpen } = useShell();
  return focusOpen ? <Dialog data={data} now={now} onClose={() => setFocusOpen(false)} /> : null;
}

function Dialog({ data, now, onClose }: { data: StudentData; now: number; onClose: () => void }) {
  const focus = useFocus();
  const { run, unsaved, notice } = focus;
  const { nextTasks, weekFocusMinutes } = getDashboard(data, new Date(now));
  const { streak } = focusStats(data.focusSessions, now);
  const week = [...weekFocusMinutes.values()].reduce((sum, minutes) => sum + minutes, 0);
  const [picked, setPicked] = useState('');
  const [minutes, setMinutes] = useState(25);
  // The picked task can leave the list while this is open, for example after it was handed in from another tab.
  const choices = [...nextTasks, ...data.subjects];
  const choice = (choices.find(item => item.id === picked) ?? choices[0])?.id;
  const task = nextTasks.find(t => t.id === choice);
  const subject = data.subjects.find(s => s.id === (task?.subject_id ?? choice));
  const option = (id: string, title: string, color?: string, meta?: string) => (
    <label key={id} className="focus-option" style={subjectVars(color)}>
      <input type="radio" name="focus" value={id} checked={choice === id} onChange={() => setPicked(id)} />
      <span>{title}{meta && <span className="meta">{meta}</span>}</span>
    </label>
  );

  return (
    <Modal titleId="focus-title" pending={false} onClose={onClose}>
      <div className="modal-dialog">
        <div className="modal-header">
          <h2 className="modal-title" id="focus-title">{run ? run.taskTitle || run.subjectName : 'Học gì bây giờ?'}</h2>
          <button type="button" className="link" onClick={onClose}>Đóng</button>
        </div>
        <div className="modal-form">
          {run && (
            <>
              {run.taskTitle && <p className="meta">{run.subjectName}</p>}
              <p className="focus-clock" role="timer" aria-live="off">{formatClock(focus.remainingMs)}</p>
            </>
          )}
          {notice && <p role="status">{notice.text}</p>}
          {run || unsaved ? <div className="modal-footer"><FocusActions autoFocus /></div> : !data.subjects.length ? (
            <p>Thêm một môn học trước để thời gian học được ghi vào môn đó.</p>
          ) : (
            <form className="modal-form" onSubmit={event => {
              event.preventDefault();
              if (subject) focus.start({ subjectId: subject.id, subjectName: subject.name, taskTitle: task?.title, minutes });
            }}>
              {nextTasks.length > 0 && (
                <fieldset><legend>Bài gấp nhất</legend>
                  {nextTasks.map(t => option(t.id, t.title, data.subjects.find(s => s.id === t.subject_id)?.color, `hạn ${dueLabel(t.due_at, now)}`))}
                </fieldset>
              )}
              <fieldset><legend>Ôn theo môn</legend>{data.subjects.map(s => option(s.id, s.name, s.color))}</fieldset>
              <div className="modal-footer">
                <div className="segments" role="group" aria-label="Độ dài phiên">
                  {[25, 50].map(length => (
                    <button key={length} type="button" aria-pressed={minutes === length} onClick={() => setMinutes(length)}>{length} phút</button>
                  ))}
                </div>
                <button className="btn btn-primary">Bắt đầu</button>
              </div>
            </form>
          )}
          {week > 0 && <p className="meta">Tuần này đã học {formatMinutes(week)}{streak > 1 && `, ${streak} ngày liên tiếp`}.</p>}
        </div>
      </div>
    </Modal>
  );
}
