'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { mutateStudentData } from '@/app/(student)/actions';
import { localDateKey } from '@/lib/study';
import { seriesOf, type SeriesScope } from '@/lib/series';
import type { ActionState, ClassSession } from '@/lib/types';
import { Modal } from './modal';
import { LoadingIndicator } from './loading-indicator';

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  entity: 'subject' | 'task' | 'class_session';
  id: string;
  title: string;
  description: string;
  sessions?: ClassSession[];
}

export function ConfirmModal(props: ConfirmModalProps) {
  return props.isOpen ? <ConfirmModalContent key={props.id} {...props}/> : null;
}

function ConfirmModalContent({
  isOpen,
  onClose,
  entity,
  id,
  title,
  description,
  sessions = [],
}: ConfirmModalProps) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    mutateStudentData,
    { ok: false, message: '' }
  );

  const [scope, setScope] = useState<SeriesScope | 'single'>('single');
  const anchor = entity === 'class_session' && sessions.find(s => s.id === id);
  const series = anchor ? seriesOf(anchor, sessions) : [];
  const following = anchor ? series.filter(s => Date.parse(s.starts_at) >= Date.parse(anchor.starts_at)).length : 0;
  const last = series.at(-1);
  const count = scope === 'single' ? 1 : scope === 'following' ? following : series.length;

  const prevRef = useRef(state);

  useEffect(() => {
    if (prevRef.current !== state) {
      prevRef.current = state;
      if (state.ok) {
        onClose();
      }
    }
  }, [state, onClose]);

  if (!isOpen) return null;

  return (
    <Modal titleId="confirm-modal-title" pending={pending} onClose={onClose}>
      <div className="modal-dialog">
        <div className="modal-header">
          <h2 id="confirm-modal-title" className="modal-title">
            {title}
          </h2>
          <button type="button" className="link" onClick={onClose} disabled={pending}>Đóng</button>
        </div>

        <form className="modal-form" action={action} onReset={event => event.preventDefault()}>
          <input type="hidden" name="entity" value={entity} />
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={id} />

          <p>{description}</p>

          {series.length > 1 && last && (
            <fieldset className="series-options" disabled={pending}>
              <legend>Chọn buổi cần xóa</legend>
              {([
                ['single', 'Chỉ buổi này'],
                ['following', `Buổi này và các buổi sau (${following} buổi)`],
                ['series', `Cả chuỗi (${series.length} buổi, đến ${localDateKey(last.starts_at).split('-').reverse().join('/')})`],
              ] as const).map(([value, label]) => (
                <label key={value}>
                  <input type="radio" name="choice" value={value} checked={scope === value} onChange={() => setScope(value)} />
                  {label}
                </label>
              ))}
              {scope !== 'single' && <input type="hidden" name="scope" value={scope} />}
            </fieldset>
          )}

          {state.message && (
            <div
              className="form-message"
              role={state.ok ? 'status' : 'alert'}
              aria-live="polite"
            >
              {state.message}
            </div>
          )}

          <div className="modal-footer">
            <button
              type="button"
              className="btn"
              onClick={onClose}
              disabled={pending}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={pending}
            >
              {pending ? (
                <LoadingIndicator compact label="Đang xóa…" />
              ) : (
                <span>{series.length > 1 ? `Xóa ${count} buổi học` : 'Xác nhận xóa'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
