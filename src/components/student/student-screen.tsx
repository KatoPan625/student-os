'use client';

import type { StudentData, StudentView } from '@/lib/types';
import { CalendarView } from './calendar-view';
import { FocusDialog } from './focus-timer';
import { QuickAdd } from './quick-add';
import { SubjectsView } from './subjects-view';
import { TasksView } from './tasks-view';
import { useNow } from './use-now';
import { WeekView } from './week-view';

export function StudentScreen({ view, data, now: serverNow }: { view: StudentView; data: StudentData; now: number }) {
  const now = useNow(serverNow);
  return (
    <>
      {view === 'dashboard' && <WeekView data={data} now={now} />}
      {view === 'subjects' && <SubjectsView data={data} now={now} />}
      {view === 'tasks' && <TasksView data={data} now={now} />}
      {view === 'calendar' && <CalendarView data={data} now={now} />}
      <QuickAdd data={data} now={now} />
      <FocusDialog data={data} now={now} />
    </>
  );
}
