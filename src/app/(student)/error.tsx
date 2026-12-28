'use client';
import Link from 'next/link';
export default function ErrorPage({retry}:{retry:()=>void}) {
  return <div className="page page-error"><h1>Chưa tải được dữ liệu</h1><p role="alert">Kiểm tra kết nối mạng rồi thử lại. Nếu bạn tự cài ứng dụng, hãy chắc chắn migration Supabase đã được áp dụng.</p><button type="button" className="btn btn-primary" onClick={()=>retry()}>Thử lại</button><Link className="link" href="/login">Về trang đăng nhập</Link></div>;
}
