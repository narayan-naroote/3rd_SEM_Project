import { AlertTriangle, X } from 'lucide-react';
import { formatRequestId } from '../utils/bookingStorage';
import type { Booking } from '../types/marketplace';

interface CancelBookingModalProps {
  booking: Booking;
  cancelling: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * In-app confirmation dialog shown before cancelling a Pending service request.
 */
export function CancelBookingModal({
  booking,
  cancelling,
  onConfirm,
  onClose,
}: CancelBookingModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-booking-title"
      onClick={() => {
        if (!cancelling) onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </span>
            <h3 id="cancel-booking-title" className="text-base font-bold text-slate-900">
              Cancel Service Request?
            </h3>
          </div>
          <button
            type="button"
            disabled={cancelling}
            onClick={onClose}
            aria-label="Close confirmation dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-sm text-slate-600">
          <p>
            Are you sure you want to cancel your request{' '}
            <span className="font-mono font-semibold text-slate-900">
              {formatRequestId(booking.id)}
            </span>{' '}
            for <span className="font-semibold text-slate-900">{booking.business_name}</span>?
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-xs">
            <p>
              <span className="font-semibold text-slate-500">Slot:</span>{' '}
              <span className="text-slate-800">{booking.preferred_date}</span>
            </p>
            <p className="line-clamp-2">
              <span className="font-semibold text-slate-500">Request:</span>{' '}
              <span className="text-slate-800">{booking.message}</span>
            </p>
          </div>
          <p className="text-xs text-slate-500">
            The business owner will be notified immediately that this request was cancelled.
          </p>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={cancelling}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Keep Request
          </button>
          <button
            type="button"
            disabled={cancelling}
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            {cancelling ? 'Cancelling...' : 'Yes, Cancel Request'}
          </button>
        </div>
      </div>
    </div>
  );
}
