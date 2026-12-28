/** endAt is null while paused. Only then is remaining authoritative. */
export type FocusRun = {
  id: string; subjectId: string; subjectName: string; taskTitle: string | null;
  minutes: number; startedAt: string; endAt: number | null; remaining: number;
};

export type Finished = Pick<FocusRun, 'id' | 'subjectId' | 'startedAt' | 'minutes'> & {
  message: string;
  permanent: boolean;
};

export type FocusState = { run: FocusRun | null; unsaved: Finished | null };

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function validEntry(value: Record<string, unknown>) {
  return typeof value.id === 'string' && uuid.test(value.id)
    && typeof value.subjectId === 'string' && uuid.test(value.subjectId)
    && typeof value.startedAt === 'string' && /^\d{4}-\d\d-\d\dT/.test(value.startedAt)
    && Number.isFinite(Date.parse(value.startedAt))
    && typeof value.minutes === 'number' && Number.isInteger(value.minutes)
    && value.minutes >= 1 && value.minutes <= 180;
}

export function parseFocusState(raw: string | null): FocusState | null {
  if (!raw) return null;
  try {
    const { run, unsaved } = JSON.parse(raw);
    if (run && unsaved === null && validEntry(run)
      && typeof run.subjectName === 'string' && run.subjectName.trim()
      && (run.taskTitle === null || typeof run.taskTitle === 'string')
      && Number.isSafeInteger(run.remaining) && run.remaining >= 0 && run.remaining <= run.minutes * 60000
      && (run.endAt === null || (Number.isSafeInteger(run.endAt) && run.endAt >= 0))) {
      return { run, unsaved: null };
    }
    if (run === null && unsaved && validEntry(unsaved)
      && typeof unsaved.message === 'string' && typeof unsaved.permanent === 'boolean') {
      return { run: null, unsaved };
    }
  } catch {
    return null;
  }
  return null;
}

export function remainingMs(run: FocusRun, now: number) {
  return Math.max(0, Math.min(run.minutes * 60000, run.endAt === null ? run.remaining : run.endAt - now));
}

export function elapsedMinutes(run: FocusRun, now: number) {
  return Math.floor((run.minutes * 60000 - remainingMs(run, now)) / 60000);
}

export function expired(startedAt: string, now: number) {
  return now - Date.parse(startedAt) > 86400000;
}
