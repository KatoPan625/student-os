'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from '@/app/login/actions';
import { AssistantPanel, type AssistantHandle } from './assistant-panel';
import { useFocus } from './focus-provider';
import { FocusButton, FocusStrip } from './focus-timer';
import { dropForeignReminders, ReminderToggle, stopReminders } from './reminder-toggle';
import { ShellContext } from './shell-context';
import { ThemeToggle } from './theme-toggle';

const TABS = [
  { href: '/dashboard', label: 'Tuần' },
  { href: '/calendar', label: 'Tháng' },
  { href: '/tasks', label: 'Bài tập' },
  { href: '/subjects', label: 'Môn học' },
];

/** On its own because reading the timer re-renders every second. */
function SignOut() {
  const { clear } = useFocus();
  // Offline the request fails and the user stays signed in, so an unsaved block and the reminders must survive.
  const leave = () => {
    if (!navigator.onLine) return;
    clear();
    void stopReminders().catch(() => {});
  };
  return <form action={signOut} onSubmit={leave}><button type="submit" className="link">Đăng xuất</button></form>;
}

/** Lives in the route-group layout, so the top bar and what is typed in it survive navigation between views. */
export function StudentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickSlot, setQuickSlot] = useState<HTMLElement | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const quickInput = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const assistant = useRef<AssistantHandle>(null);
  const shell = useMemo(() => ({ quickText, setQuickText, quickOpen, setQuickOpen, quickSlot, focusOpen, setFocusOpen, askAssistant: (text: string) => assistant.current?.ask(text) }),
    [quickText, quickOpen, quickSlot, focusOpen]);
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => { void dropForeignReminders().catch(() => {}); }, []);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('dialog:modal')) return;
      event.preventDefault();
      quickInput.current?.focus();
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);

  return (
    <ShellContext value={shell}>
      <a className="skip-link" href="#main-content">Tới nội dung chính</a>
      <header className="top" onKeyDown={event => {
        if (event.key === 'Escape' && menuOpen) {
          closeMenu();
          menuButton.current?.focus();
        }
      }}>
        <Link href="/dashboard" className="brand" onClick={closeMenu}>Student OS</Link>
        <nav className="tabs" aria-label="Màn hình">
          {TABS.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={closeMenu}>{label}</Link>
          ))}
        </nav>
        <form className="quick" onSubmit={event => {
          event.preventDefault();
          if (quickText.trim()) setQuickOpen(true);
        }}>
          <input ref={quickInput} value={quickText} onChange={event => setQuickText(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape') event.currentTarget.blur(); }}
            placeholder="Thêm: nộp lab OSPF thứ 4 23h" aria-label="Thêm nhanh bài tập hoặc buổi học"
            aria-describedby="quick-panel" aria-keyshortcuts="Control+K Meta+K" autoComplete="off" maxLength={300} />
          <div className="quick-panel" id="quick-panel" ref={setQuickSlot} />
        </form>
        <FocusButton />
        <AssistantPanel ref={assistant} />
        <button ref={menuButton} type="button" className="top-link" onClick={() => setMenuOpen(open => !open)}
          aria-label={menuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'} aria-expanded={menuOpen}>
          {menuOpen ? 'Đóng' : 'Menu'}
        </button>
        {menuOpen && <div className="menu-scrim" onClick={closeMenu} aria-hidden="true" />}
        <aside className={`student-sidebar ${menuOpen ? 'open' : ''}`} aria-label="Tùy chọn">
          <ThemeToggle />
          {menuOpen && <ReminderToggle />}
          <p>Mọi giờ hiển thị theo Việt Nam (UTC+7).</p>
          <SignOut />
        </aside>
      </header>
      <FocusStrip />
      <main id="main-content" tabIndex={-1}>{children}</main>
    </ShellContext>
  );
}
