'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { subjectVars } from '@/lib/colors';
import { parseQuickAdd } from '@/lib/quick-add';
import { toUtc } from '@/lib/study';
import { dueLabel } from '@/lib/week';
import type { StudentData } from '@/lib/types';
import { useShell } from './shell-context';
import { SessionModal } from './session-modal';
import { SubjectModal } from './subject-modal';
import { TaskModal } from './task-modal';

/** Reads the text typed in the top bar, previews it under the field, and opens the matching form filled in. */
export function QuickAdd({ data: { subjects }, now }: { data: StudentData; now: number }) {
  const { quickText, setQuickText, quickOpen, setQuickOpen, quickSlot, askAssistant } = useShell();
  const [blank, setBlank] = useState<'task' | 'class_session' | 'subject' | null>(null);
  const draft = parseQuickAdd(quickText, subjects, new Date(now));
  const subject = subjects.find(s => s.id === draft.subjectId);
  const at = draft.dueAt ?? draft.startsAt;
  const form = blank ?? (quickOpen ? subjects.length ? draft.kind : 'subject' : null);
  const close = () => {
    setBlank(null);
    setQuickOpen(false);
  };
  const filled = blank ? {} : { initial: draft, onSaved: () => setQuickText('') };

  return (
    <>
      {quickSlot && createPortal(
        // Keeps the field focused while a button here is pressed; the panel only shows while it is.
        <div onMouseDown={event => event.preventDefault()}>
          {!subjects.length ? <p>Thêm môn học đầu tiên trước, rồi ghi bài tập và buổi học ở đây.</p>
            : !quickText.trim() ? <p>Ghi việc kèm hạn nộp, ví dụ “nộp lab OSPF thứ 4 23h”. Có khoảng giờ như 8h–10h thì thành buổi học.</p>
              : (
                <div className="quick-draft">
                  <p role="status">
                    <strong>{draft.kind === 'task' ? draft.title : 'Buổi học'}</strong>
                    <span className="meta">
                      {subject ? <span className="subject" style={subjectVars(subject.color)}>{subject.name}</span> : `Chưa rõ môn${at ? ',' : '.'}`}{' '}
                      {at && `${draft.dueAt ? 'hạn' : 'học'} ${dueLabel(toUtc(at), now)}${draft.endsAt ? ` đến ${draft.endsAt.slice(11)}` : ''}${draft.problem ? '. ' : ''}`}{draft.problem}
                    </span>
                  </p>
                  <div className="quick-actions">
                    <button className="btn btn-primary">{draft.kind === 'task' ? 'Thêm bài tập' : 'Thêm buổi học'}</button>
                    {draft.problem && <button type="button" className="btn" onClick={() => {
                      askAssistant(quickText.trim());
                      setQuickText('');
                    }}>Nhờ trợ lý</button>}
                  </div>
                </div>
              )}
          <p className="quick-forms">
            Điền từng ô:
            {subjects.length > 0 && <button type="button" className="link" onClick={() => setBlank('task')}>Bài tập</button>}
            {subjects.length > 0 && <button type="button" className="link" onClick={() => setBlank('class_session')}>Buổi học</button>}
            <button type="button" className="link" onClick={() => setBlank('subject')}>Môn học</button>
          </p>
        </div>, quickSlot)}
      {form === 'subject' && <SubjectModal isOpen onClose={close} />}
      {form === 'task' && <TaskModal isOpen subjects={subjects} onClose={close} {...filled} />}
      {form === 'class_session' && <SessionModal isOpen subjects={subjects} onClose={close} {...filled} />}
    </>
  );
}
