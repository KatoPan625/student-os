import { requireUser } from '@/lib/auth';
import { AuthForm } from '@/components/auth-form';
import { SampleWeek } from '@/components/sample-week';
export default async function ResetPassword() {
  await requireUser();
  return <main className="auth"><section><p className="brand">Student OS</p><h1>Đặt mật khẩu mới</h1><AuthForm reset/></section><SampleWeek/></main>;
}
