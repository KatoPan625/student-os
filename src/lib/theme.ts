export type Theme = 'light' | 'dark' | 'system';
export const THEME_KEY = 'student-os:theme';
/** Runs in <head> before first paint; "system" leaves the attribute off so CSS follows the device. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;
export function parseTheme(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system';
}
