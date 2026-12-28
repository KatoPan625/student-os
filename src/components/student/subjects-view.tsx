'use client';

import { useState } from 'react';
import { subjectVars } from '@/lib/colors';
import { getDashboard } from '@/lib/study';
import type { StudentData, Subject } from '@/lib/types';
import { dueLabel, formatMinutes } from '@/lib/week';
import { ConfirmModal } from './confirm-modal';
import { SubjectModal } from './subject-modal';

export function SubjectsView({ data, now }: { data: StudentData; now: number }) {
  const [editing, setEditing] = useState<Subject | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Subject | null>(null);
  const { progress, weekFocusMinutes } = getDashboard(data, new Date(now));
  const lost = data.focusSessions.filter(s => s.subject_id === deleting?.id).reduce((sum, s) => sum + s.minutes, 0);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Quản lý môn học</h1>
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Thêm môn học</button>
      </header>

      {!data.subjects.length ? (
        <p className="empty">Chưa có môn học nào. Mỗi môn có một màu, dùng cho mọi buổi học và hạn nộp trên lịch tuần.</p>
      ) : (
        <table className="subjects">
          <thead><tr><th scope="col">Môn</th><th scope="col">Còn phải nộp</th><th scope="col">Buổi tới</th><th scope="col">Đã học tuần này</th><th scope="col"><span className="sr-only">Thao tác</span></th></tr></thead>
          <tbody>
            {progress.map(({ subject, done, total }) => {
              const next = data.classSessions.find(s => s.subject_id === subject.id && Date.parse(s.starts_at) > now);
              const minutes = weekFocusMinutes.get(subject.id);
              return (
                <tr key={subject.id}>
                  <th scope="row" style={subjectVars(subject.color)}>{subject.name}{subject.code && <span>{subject.code}</span>}</th>
                  <td data-label="Còn phải nộp">{total ? <><b>{total - done}</b> trong {total} bài</> : 'Chưa có bài'}</td>
                  <td data-label="Buổi tới">{next ? <><b>{dueLabel(next.starts_at, now)}</b>{next.location && <span className="meta">{next.location}</span>}</> : 'Chưa xếp lịch'}</td>
                  <td data-label="Đã học tuần này">{minutes ? <b>{formatMinutes(minutes)}</b> : 'Chưa học'}</td>
                  <td className="row-actions">
                    <button type="button" className="link" onClick={() => setEditing(subject)} aria-label={`Sửa môn ${subject.name}`}>Sửa</button>
                    <button type="button" className="link" onClick={() => setDeleting(subject)} aria-label={`Xóa môn ${subject.name}`}>Xóa</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <SubjectModal isOpen={!!editing} onClose={() => setEditing(null)} subject={editing === 'new' ? null : editing} />
      {deleting && (
        <ConfirmModal isOpen onClose={() => setDeleting(null)} entity="subject" id={deleting.id} title="Xóa môn học"
          description={`Xóa môn “${deleting.name}”? Môn còn bài tập hoặc buổi học thì chưa xóa được.${lost ? ` Lịch sử ${formatMinutes(lost)} đã học của môn này sẽ mất theo.` : ''}`} />
      )}
    </div>
  );
}
