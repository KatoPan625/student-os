import type { Metadata, Viewport } from 'next';
import { Barlow_Semi_Condensed } from 'next/font/google';
import { THEME_SCRIPT } from '@/lib/theme';
import './globals.css';
import './styles/auth.css';
import './styles/focus.css';
import './styles/quick-add.css';
import './styles/subjects.css';
import './styles/tasks.css';
import './styles/calendar.css';
import './styles/week.css';
const sans = Barlow_Semi_Condensed({subsets: ['latin', 'vietnamese'], weight: ['400', '500', '600', '700'], display: 'swap', variable: '--font-sans'});
export const metadata: Metadata = {title: 'Student OS', description: 'Lịch học, hạn nộp và giờ tự học của cả tuần trên một màn hình.'};
export const viewport: Viewport = {themeColor: [{media: '(prefers-color-scheme: light)', color: '#ffffff'}, {media: '(prefers-color-scheme: dark)', color: '#161616'}]};
export default function RootLayout({children}: {children: React.ReactNode}) {
  // The inline script sets data-theme before first paint, so <html> legitimately differs from the server markup.
  return <html lang="vi" className={sans.variable} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html: THEME_SCRIPT}}/></head>
    <body>{children}</body>
  </html>;
}
