'use client';

import { createContext, use, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { logFocusSession } from '@/app/(student)/actions';
import { elapsedMinutes, expired, parseFocusState, remainingMs, type Finished, type FocusRun, type FocusState } from '@/lib/focus';

export type FocusStart = { subjectId: string; subjectName: string; taskTitle?: string | null; minutes: number };
export type FocusApi = {
  run: FocusRun | null;
  remainingMs: number;
  running: boolean;
  saving: boolean;
  /** True when a finished block could not be saved and waits for retry() or discard(). */
  unsaved: boolean;
  canRetry: boolean;
  notice: { ok: boolean; text: string } | null;
  /** Does nothing but explain itself when another block is active or unsaved. */
  start(input: FocusStart): void;
  pause(): void;
  resume(): void;
  finish(): void;
  retry(): void;
  discard(): void;
  /** Forgets the block on this device, for signing out of a shared computer. */
  clear(): void;
};

const idle: FocusApi = {
  run: null, remainingMs: 0, running: false, saving: false, unsaved: false, canRetry: false, notice: null,
  start() {}, pause() {}, resume() {}, finish() {}, retry() {}, discard() {}, clear() {},
};
export const FocusContext = createContext<FocusApi>(idle);
export const useFocus = () => use(FocusContext);

const tooOld = 'Phiên bắt đầu cách đây hơn 24 giờ nên không thể lưu. Hãy bỏ phiên này.';

function createStore(userId: string) {
  const key = 'student-os:focus:' + userId;
  let state: FocusState = { run: null, unsaved: null };
  let snapshot = idle;
  let memoryOnly = false;
  let savingId: string | null = null;
  let notice: FocusApi['notice'] = null;
  let notify = () => {};
  let refresh = () => {};
  let timer: number | undefined;

  function read() {
    if (memoryOnly) return;
    try {
      state = parseFocusState(localStorage.getItem(key)) ?? { run: null, unsaved: null };
    } catch {
      memoryOnly = true;
    }
  }

  function write(run: FocusRun | null, unsaved: Finished | null = null, message: FocusApi['notice'] = null) {
    state = { run, unsaved };
    notice = message;
    if (!memoryOnly) {
      try {
        if (run || unsaved) localStorage.setItem(key, JSON.stringify(state));
        else localStorage.removeItem(key);
      } catch {
        memoryOnly = true;
      }
    }
    update();
  }

  async function save(entry: Finished) {
    if (savingId === entry.id || entry.permanent) return;
    if (expired(entry.startedAt, Date.now())) return write(null, entry);
    savingId = entry.id;
    write(null, entry);
    const result = await logFocusSession({
      id: entry.id, subject_id: entry.subjectId, started_at: entry.startedAt, minutes: entry.minutes,
    }).catch(() => ({ ok: false, message: 'Mất kết nối. Chưa lưu được phiên tập trung.', permanent: false }));
    if (savingId === entry.id) savingId = null;
    // Another tab may already have saved or discarded this block and started a new one.
    read();
    if (state.unsaved?.id === entry.id) {
      if (result.ok) write(null, null, { ok: true, text: result.message });
      else write(null, { ...entry, message: result.message, permanent: !!result.permanent });
    } else update();
    if (result.ok) refresh();
  }

  function finish(automatic = false) {
    read();
    const { run } = state;
    const now = Date.now();
    if (!run || run.id !== snapshot.run?.id || (automatic && remainingMs(run, now))) return update();
    const minutes = elapsedMinutes(run, now);
    if (!minutes) return write(null, null, { ok: false, text: 'Phiên dưới 1 phút nên không được ghi lại.' });
    const { id, subjectId, startedAt } = run;
    const entry = { id, subjectId, startedAt, minutes, message: 'Chưa xác nhận đã lưu phiên này.', permanent: false };
    void save(entry);
  }

  const actions = {
    start(input: FocusStart) {
      read();
      const { run, unsaved } = state;
      if (run || unsaved) {
        const other = run && (run.subjectId !== input.subjectId || run.taskTitle !== (input.taskTitle ?? null));
        notice = other ? { ok: false, text: `Đang có phiên “${run.taskTitle || run.subjectName}”. Kết thúc phiên đó trước khi học bài khác.` } : null;
        return update();
      }
      const now = Date.now();
      const remaining = input.minutes * 60000;
      write({ ...input, taskTitle: input.taskTitle ?? null, id: crypto.randomUUID(),
        startedAt: new Date(now).toISOString(), remaining, endAt: now + remaining });
    },
    pause() {
      read();
      const { run } = state;
      if (run?.endAt != null && run.id === snapshot.run?.id) {
        write({ ...run, remaining: remainingMs(run, Date.now()), endAt: null });
      }
    },
    resume() {
      read();
      const { run } = state;
      if (run?.endAt === null && run.id === snapshot.run?.id) write({ ...run, endAt: Date.now() + run.remaining });
    },
    finish: () => finish(),
    retry() {
      const id = state.unsaved?.id;
      read();
      if (state.unsaved && state.unsaved.id === id) void save(state.unsaved);
    },
    discard() {
      const id = state.unsaved?.id;
      read();
      if (state.unsaved && state.unsaved.id === id && savingId !== id) write(null);
    },
    clear: () => write(null),
  };

  function update(): void {
    window.clearTimeout(timer);
    const { run, unsaved } = state;
    const now = Date.now();
    if (run && expired(run.startedAt, now)) {
      read();
      if (state.run?.id !== run.id) return update();
      const { id, subjectId, startedAt, minutes } = run;
      return write(null, { id, subjectId, startedAt, minutes, permanent: true, message: tooOld });
    }
    const remaining = run ? remainingMs(run, now) : 0;
    const saving = !!unsaved && savingId === unsaved.id;
    const stale = !!unsaved && expired(unsaved.startedAt, now);
    snapshot = {
      ...actions, run, running: run?.endAt != null, remainingMs: remaining, saving,
      unsaved: !!unsaved, canRetry: !!unsaved && !unsaved.permanent && !stale,
      notice: unsaved ? { ok: false, text: saving ? 'Đang lưu…' : stale ? tooOld : unsaved.message } : notice,
    };
    notify();
    if (run && !remaining) finish(true);
    else if (run?.endAt != null) timer = window.setTimeout(update, remaining % 1000 || 1000);
    else {
      const pending = run ?? unsaved;
      if (pending && !stale && !unsaved?.permanent) {
        timer = window.setTimeout(syncFromStorage, Math.min(86400000, Date.parse(pending.startedAt) + 86400001 - now));
      }
    }
  }

  function sync(event: Event) {
    if (event instanceof StorageEvent && event.key !== null && event.key !== key) return;
    if (event instanceof StorageEvent) notice = null;
    syncFromStorage();
  }

  function syncFromStorage() {
    read();
    update();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void, onSaved: () => void) {
      notify = listener;
      refresh = onSaved;
      window.addEventListener('storage', sync);
      document.addEventListener('visibilitychange', sync);
      syncFromStorage();
      return () => {
        notify = () => {};
        window.clearTimeout(timer);
        window.removeEventListener('storage', sync);
        document.removeEventListener('visibilitychange', sync);
      };
    },
  };
}

export function FocusProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const router = useRouter();
  const store = useMemo(() => createStore(userId), [userId]);
  const currentRouter = useRef(router);
  useEffect(() => { currentRouter.current = router; }, [router]);
  const subscribe = useMemo(() => (notify: () => void) => store.subscribe(notify, () => currentRouter.current.refresh()), [store]);
  const snapshot = useSyncExternalStore(subscribe, store.getSnapshot, () => null);
  const focus = snapshot ?? idle;
  return (
    <FocusContext value={focus}>
      {children}
      {!focus.unsaved && focus.notice && (
        <p className="focus-result" role="status">{focus.notice.text}</p>
      )}
    </FocusContext>
  );
}
