import { requireUser } from './auth';
import { readUserRecords } from './records';
import type { StudentData, Subject, Task, ClassSession, FocusSession } from './types';
// Paging needs a stable order by id, so rows are put in chronological order here for the views.
const chronological=<T,>(rows:T[],at:(row:T)=>string)=>rows.sort((a,b)=>Date.parse(at(a))-Date.parse(at(b)));
/** Everything the signed-in student owns, plus the server time the first render is based on. */
export async function getStudentData(): Promise<{data:StudentData;now:number}> {
  const {supabase, user} = await requireUser();
  const [subjects,tasks,classSessions,focusSessions] = await Promise.all([
    readUserRecords<Subject>(supabase,'subjects',user.id),
    readUserRecords<Task>(supabase,'tasks',user.id),
    readUserRecords<ClassSession>(supabase,'class_sessions',user.id),
    readUserRecords<FocusSession>(supabase,'focus_sessions',user.id),
  ]);
  return {data:{subjects:chronological(subjects,row=>row.created_at),tasks:chronological(tasks,row=>row.due_at),
    classSessions:chronological(classSessions,row=>row.starts_at),focusSessions:chronological(focusSessions,row=>row.started_at)},now:Date.now()};
}
