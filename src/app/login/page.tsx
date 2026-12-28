import { AuthForm } from '@/components/auth-form';
import { SampleWeek } from '@/components/sample-week';
import { isConfigured } from '@/lib/supabase/server';
export default async function Login({searchParams}: {searchParams:Promise<{error?:string}>}) {
  const {error} = await searchParams;
  const configured = isConfigured();
  return <main className="auth"><section>
    <p className="brand">Student OS</p>
    <h1>Lịch học, hạn nộp và giờ tự học của cả tuần trên một màn hình.</h1>
    {error && <p role="alert" className="form-message">Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu email mới.</p>}
    {!configured && <aside className="setup-note"><strong>Chưa cấu hình Supabase.</strong><p>Tạo file .env.local theo .env.example, điền URL và publishable key của Supabase, chạy migration rồi khởi động lại. Xem README để biết các bước.</p></aside>}
    <AuthForm configured={configured}/>
    <p className="meta">Dữ liệu học tập riêng cho tài khoản của bạn. Giờ Việt Nam (UTC+7).</p>
  </section><SampleWeek/></main>;
}
