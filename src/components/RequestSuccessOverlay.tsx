import { useEffect, useRef, useState } from 'react';
import { CalendarClock, ReceiptText, Store, UserRound, Wrench } from 'lucide-react';
import type { RequestReceiptData } from '../utils/bookingStorage';

interface RequestSuccessOverlayProps {
  receipt: RequestReceiptData;
  /** Optional auto-close countdown in seconds (defaults to 12s; pass 0 to disable). */
  autoCloseSeconds?: number;
  onDone: () => void;
  onViewRequests?: () => void;
}

/**
 * Plays a soft, pleasant two-tone confirmation chime using the Web Audio API.
 * Silently ignored if audio is blocked or unsupported by the browser.
 */
function playSuccessChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 587.33, start: 0, duration: 0.16 }, // D5
      { freq: 880.0, start: 0.12, duration: 0.28 }, // A5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.08, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Autoplay policies or missing audio support — fail silently
  }
}

/**
 * Full-screen payment-app-style confirmation overlay (inspired by PhonePe / Google Pay).
 * Displays an animated circular green checkmark badge, Request ID, shop/owner/service summary,
 * exact IST submission timestamp, optional auto-close countdown, and Done / View My Requests actions.
 */
export function RequestSuccessOverlay({
  receipt,
  autoCloseSeconds = 12,
  onDone,
  onViewRequests,
}: RequestSuccessOverlayProps) {
  const [secondsLeft, setSecondsLeft] = useState(autoCloseSeconds);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    playSuccessChime();
  }, []);

  // Allow dismissing cleanly via Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onDoneRef.current();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Subtle auto-close countdown timer (uses ref so parent re-renders never reset it)
  useEffect(() => {
    if (autoCloseSeconds <= 0) return;
    setSecondsLeft(autoCloseSeconds);

    const tickInterval = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    const closeTimer = window.setTimeout(() => {
      onDoneRef.current();
    }, autoCloseSeconds * 1000);

    return () => {
      window.clearInterval(tickInterval);
      window.clearTimeout(closeTimer);
    };
  }, [autoCloseSeconds]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-success-title"
      className="animate-success-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onDone();
        }
      }}
    >
      <div className="animate-success-card relative w-full max-w-sm sm:max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
        {/* Top soft green header backdrop */}
        <div className="bg-gradient-to-b from-emerald-50 to-white px-6 pt-8 pb-5 text-center space-y-4">
          {/* Animated Circular Green Badge + Pulse Ring + Self-Drawing Checkmark */}
          <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
            <span
              className="animate-success-ring absolute inset-0 rounded-full bg-[#22C55E]/30 pointer-events-none"
              aria-hidden="true"
            />
            <span
              className="animate-success-circle relative w-20 h-20 rounded-full bg-gradient-to-b from-[#22C55E] to-[#16A34A] shadow-lg shadow-emerald-600/30 flex items-center justify-center"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 52 52"
                className="w-11 h-11"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M14 27.5L22.5 36L39 17.5"
                  stroke="#FFFFFF"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="animate-success-check"
                />
              </svg>
            </span>
          </div>

          <div className="space-y-1.5">
            <h2
              id="request-success-title"
              className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900"
            >
              Your request has been sent successfully!
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              We&apos;ve notified the shop owner. You&apos;ll receive an update once they accept.
            </p>
          </div>
        </div>

        {/* Receipt-Style Summary Card */}
        <div className="px-6 pb-6 space-y-5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl divide-y divide-slate-200/80 text-sm">
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <ReceiptText className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Request ID
              </span>
              <span className="font-mono font-semibold text-xs text-slate-900 tracking-wide">
                {receipt.requestId}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0">
                <Store className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Shop
              </span>
              <span className="font-semibold text-xs sm:text-sm text-slate-900 text-right truncate">
                {receipt.shopName}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0">
                <UserRound className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Owner
              </span>
              <span className="font-medium text-xs sm:text-sm text-slate-800 text-right truncate">
                {receipt.ownerName}
              </span>
            </div>

            <div className="flex items-start justify-between gap-3 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0 mt-0.5">
                <Wrench className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Service
              </span>
              <span className="font-medium text-xs sm:text-sm text-slate-800 text-right line-clamp-2">
                {receipt.serviceRequested}
              </span>
            </div>

            {receipt.preferredSlot && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-xs font-medium text-slate-500 shrink-0">Preferred Slot</span>
                <span className="font-medium text-xs text-slate-700 text-right truncate">
                  {receipt.preferredSlot}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0">
                <CalendarClock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Sent At
              </span>
              <span className="font-medium text-xs text-emerald-700 tabular-nums text-right">
                {receipt.submittedAtIst}
              </span>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onDone}
              autoFocus
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-xl shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
            >
              Done
            </button>

            {onViewRequests && (
              <button
                type="button"
                onClick={onViewRequests}
                className="w-full py-2.5 px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                View My Requests
              </button>
            )}

            {autoCloseSeconds > 0 && (
              <p className="text-center text-[11px] text-slate-400 tabular-nums pt-0.5">
                Returning automatically in {secondsLeft}s
              </p>
            )}
          </div>
        </div>

        {/* Subtle Bottom Auto-Close Progress Bar */}
        {autoCloseSeconds > 0 && (
          <div className="h-1 w-full bg-slate-100 overflow-hidden" aria-hidden="true">
            <div
              className="animate-success-countdown h-full w-full bg-[#22C55E]"
              style={{ animationDuration: `${autoCloseSeconds}s` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
