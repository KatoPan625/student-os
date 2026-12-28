'use client';

import { createContext, use } from 'react';

type Shell = {
  quickText: string;
  setQuickText: (text: string) => void;
  quickOpen: boolean;
  setQuickOpen: (open: boolean) => void;
  /** Panel under the quick-add field; the page fills it because only the page knows the subjects. */
  quickSlot: HTMLElement | null;
  focusOpen: boolean;
  setFocusOpen: (open: boolean) => void;
  /** Opens the assistant and sends it this text. */
  askAssistant: (text: string) => void;
};

/** Connects the top bar, which survives navigation, with the dialogs that need the page's data. */
export const ShellContext = createContext<Shell>({
  quickText: '', setQuickText() {}, quickOpen: false, setQuickOpen() {}, quickSlot: null, focusOpen: false, setFocusOpen() {}, askAssistant() {},
});
export const useShell = () => use(ShellContext);
