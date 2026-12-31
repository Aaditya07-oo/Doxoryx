import React, { useEffect, useState } from 'react';
import { Cookie, X } from 'lucide-react';

const STORAGE_KEY = 'pdfstudio_cookie_consent';
const REOPEN_EVENT = 'pdfstudio:open-cookie-settings';

type ConsentChoice = 'accepted' | 'essential';

function readStored(): ConsentChoice | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { choice?: string };
    return parsed.choice === 'accepted' || parsed.choice === 'essential'
      ? parsed.choice
      : null;
  } catch {
    return null;
  }
}

export const CookieConsent: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(readStored() === null);
    const reopen = () => setVisible(true);
    window.addEventListener(REOPEN_EVENT, reopen);
    return () => window.removeEventListener(REOPEN_EVENT, reopen);
  }, []);

  const choose = (choice: ConsentChoice) => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ choice, ts: new Date().toISOString() })
      );
    } catch {
      // Storage unavailable (private mode etc.) — banner simply reappears next visit.
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-50 px-4 pb-4 sm:px-6 sm:pb-6"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl shadow-slate-900/10 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3 sm:flex-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Cookie className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Your privacy, your choice</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
              Doxoryx does not use advertising or analytics trackers. The only data
              stored on your device is this consent preference itself — all document
              processing happens locally in your browser. See the Privacy Policy for
              details.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 pl-13 sm:pl-0">
          <button
            type="button"
            onClick={() => choose('essential')}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Essential Only
          </button>
          <button
            type="button"
            onClick={() => choose('accepted')}
            className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            Accept All
          </button>
          <button
            type="button"
            onClick={() => setVisible(false)}
            aria-label="Dismiss cookie notice"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
