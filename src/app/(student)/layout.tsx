import { requireUser } from '@/lib/auth';
import {FocusProvider} from '@/components/student/focus-provider';
import {StudentShell} from '@/components/student/student-shell';
export const dynamic='force-dynamic';
export default async function StudentLayout({children}:{children:React.ReactNode}) {
  const {user}=await requireUser();
  return <FocusProvider userId={user.id}><StudentShell>{children}</StudentShell></FocusProvider>;
}
