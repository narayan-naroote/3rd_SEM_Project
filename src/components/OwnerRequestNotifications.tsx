import { useState } from 'react';
import { Bell, Calendar, CheckCheck, Mail, Phone, Store, User, X } from 'lucide-react';
import { formatRequestId } from '../utils/bookingStorage';
import { formatIstReceiptTimestamp } from '../utils/timeIst';
import type { BookingStatus, Notification, ShopId } from '../types/marketplace';

interface OwnerRequestNotificationsProps {
  /** All notifications belonging strictly to the currently logged-in owner. */
  notifications: Notification[];
  unreadCount: number;
  ownedBusinessCount: number;
  updatingBookingId: ShopId | null;
  heading?: string;
  compact?: boolean;
  onMarkRead: (notificationId: number) => void;
  onMarkAllRead: () => void;
  onUpdateStatus: (bookingId: ShopId, status: BookingStatus) => void;
  onOpenOwnerPortal?: () => void;
}

function getStatusBadgeClasses(status?: BookingStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Accepted':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Rejected':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Cancelled':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

/**
 * Unified real-time notification section displaying incoming customer requests
 * across ALL businesses owned by the currently logged-in owner, newest first.
 * Clicking a notification marks it as read and opens the full Request Details modal.
 */
export function OwnerRequestNotifications({
  notifications,
  unreadCount,
  ownedBusinessCount,
  updatingBookingId,
  heading = 'Incoming Business Request Notifications',
  compact = false,
  onMarkRead,
  onMarkAllRead,
  onUpdateStatus,
  onOpenOwnerPortal,
}: OwnerRequestNotificationsProps) {
  const [selectedNotifId, setSelectedNotifId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Accepted' | 'Rejected' | 'Completed'>('All');

  // Show incoming request notifications sorted strictly newest first
  const requestNotifications = [...notifications].sort((a, b) => b.id - a.id);
  const pendingCount = requestNotifications.filter((n) => (n.booking_status ?? 'Pending') === 'Pending').length;
  const acceptedCount = requestNotifications.filter((n) => n.booking_status === 'Accepted').length;
  const rejectedCount = requestNotifications.filter((n) => n.booking_status === 'Rejected').length;
  const completedCount = requestNotifications.filter((n) => n.booking_status === 'Completed').length;

  const filteredNotifications =
    statusFilter === 'All'
      ? requestNotifications
      : requestNotifications.filter((n) => (n.booking_status ?? 'Pending') === statusFilter);

  const selectedNotif =
    selectedNotifId !== null
      ? requestNotifications.find((n) => n.id === selectedNotifId) ?? null
      : null;

  function handleCardClick(notif: Notification) {
    if (notif.is_read === 0) {
      onMarkRead(notif.id);
    }
    setSelectedNotifId(notif.id);
  }

  return (
    <section
      aria-labelledby="owner-request-notifications-heading"
      className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Bell className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
            <h2
              id="owner-request-notifications-heading"
              className="text-base sm:text-lg font-bold text-slate-900"
            >
              {heading}
            </h2>
            {pendingCount > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-200 tabular-nums">
                {pendingCount} pending
              </span>
            )}
            {unreadCount > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white tabular-nums">
                {unreadCount} unread
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600">
            Showing incoming requests across{' '}
            {ownedBusinessCount === 1
              ? 'your 1 registered business'
              : `all ${ownedBusinessCount} of your registered businesses`}{' '}
            · newest first
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mark all as read</span>
            </button>
          )}
          {onOpenOwnerPortal && (
            <button
              type="button"
              onClick={onOpenOwnerPortal}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Manage in Owner Portal
            </button>
          )}
        </div>
      </div>

      {/* Status Tabs separating Pending / Accepted / Rejected / Completed */}
      {requestNotifications.length > 0 && (
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center gap-1.5 bg-white">
          {(
            [
              { key: 'All', count: requestNotifications.length },
              { key: 'Pending', count: pendingCount },
              { key: 'Accepted', count: acceptedCount },
              { key: 'Rejected', count: rejectedCount },
              { key: 'Completed', count: completedCount },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                statusFilter === tab.key
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.key} <span className="opacity-80 tabular-nums">({tab.count})</span>
            </button>
          ))}
        </div>
      )}

      {/* Notifications List */}
      {filteredNotifications.length === 0 ? (
        <div className="p-8 text-center space-y-1">
          <p className="text-sm font-semibold text-slate-900">
            {requestNotifications.length === 0
              ? 'No incoming requests yet'
              : `No ${statusFilter.toLowerCase()} requests`}
          </p>
          <p className="text-xs text-slate-600">
            {requestNotifications.length === 0
              ? 'Whenever a customer sends a request to any of your shops, it will appear here in real time.'
              : 'Select another status tab to view your other requests.'}
          </p>
        </div>
      ) : (
        <div
          className={`divide-y divide-slate-200 ${compact ? 'max-h-[460px] overflow-y-auto' : ''}`}
        >
          {filteredNotifications.map((notif) => {
            const isUnread = notif.is_read === 0;
            const status: BookingStatus = notif.booking_status ?? 'Pending';
            const bookingId = notif.booking_id;
            const isUpdating =
              bookingId !== null && String(updatingBookingId) === String(bookingId);
            const timestampLabel = formatIstReceiptTimestamp(
              notif.booking_created_at || notif.created_at
            );

            return (
              <div
                key={notif.id}
                role="button"
                tabIndex={0}
                onClick={() => handleCardClick(notif)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleCardClick(notif);
                  }
                }}
                className={`p-5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                  isUnread ? 'bg-blue-50/50 hover:bg-blue-50/80' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    {/* Top row: Label + Unread dot + Status Badge */}
                    <div className="flex flex-wrap items-center gap-2">
                      {isUnread && (
                        <span
                          className="w-2 h-2 rounded-full bg-blue-600 shrink-0"
                          aria-label="Unread notification"
                        />
                      )}
                      <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                        {notif.title || 'New Service Request'}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getStatusBadgeClasses(
                          status
                        )}`}
                      >
                        {status}
                      </span>
                      {bookingId !== null && (
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {formatRequestId(bookingId)}
                        </span>
                      )}
                    </div>

                    {/* Structured details matching owner notification spec */}
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs sm:text-sm">
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <dt className="font-semibold text-slate-500 shrink-0">Shop:</dt>
                        <dd className="font-bold text-slate-900 truncate">
                          {notif.business_name || 'Your Business'}
                        </dd>
                      </div>
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <dt className="font-semibold text-slate-500 shrink-0">Request sent by:</dt>
                        <dd className="font-medium text-slate-900 truncate">
                          {notif.customer_name || 'Customer'}
                        </dd>
                      </div>
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <dt className="font-semibold text-slate-500 shrink-0">Email:</dt>
                        <dd className="text-slate-700 truncate">
                          {notif.customer_email || 'Not provided'}
                        </dd>
                      </div>
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <dt className="font-semibold text-slate-500 shrink-0">Mobile:</dt>
                        <dd className="font-mono tabular-nums text-slate-700 truncate">
                          {notif.customer_phone || 'Not provided'}
                        </dd>
                      </div>
                      <div className="flex items-baseline gap-1.5 min-w-0 sm:col-span-2">
                        <dt className="font-semibold text-slate-500 shrink-0">Date &amp; time:</dt>
                        <dd className="text-slate-700 tabular-nums truncate">{timestampLabel}</dd>
                      </div>
                    </dl>

                    <p className="text-xs sm:text-sm text-slate-700 line-clamp-2">
                      <span className="font-semibold text-slate-500">Request: </span>
                      {notif.request_details || notif.message}
                    </p>
                  </div>

                  {/* Quick Accept / Reject / Mark as Complete Actions */}
                  {bookingId !== null && (
                    <div
                      className="flex flex-wrap items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {status === 'Pending' && (
                        <>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => onUpdateStatus(bookingId, 'Accepted')}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                          >
                            Accept Request
                          </button>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => onUpdateStatus(bookingId, 'Rejected')}
                            className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                          >
                            Reject Request
                          </button>
                        </>
                      )}

                      {status === 'Accepted' && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => onUpdateStatus(bookingId, 'Completed')}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Mark as Complete
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Request Details Modal */}
      {selectedNotif && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="request-detail-modal-title"
          onClick={() => setSelectedNotifId(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    id="request-detail-modal-title"
                    className="text-base font-bold text-slate-900"
                  >
                    {selectedNotif.title || 'Customer Request Details'}
                  </h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${getStatusBadgeClasses(
                      selectedNotif.booking_status ?? 'Pending'
                    )}`}
                  >
                    {selectedNotif.booking_status ?? 'Pending'}
                  </span>
                </div>
                {selectedNotif.booking_id !== null && (
                  <p className="text-xs font-mono text-slate-500 tabular-nums">
                    Request ID: {formatRequestId(selectedNotif.booking_id)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotifId(null)}
                aria-label="Close request details"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Store className="w-3.5 h-3.5" aria-hidden="true" />
                    Business
                  </span>
                  <p className="font-bold text-slate-900">
                    {selectedNotif.business_name || 'Your Business'}
                  </p>
                </div>

                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <User className="w-3.5 h-3.5" aria-hidden="true" />
                    Customer
                  </span>
                  <p className="font-semibold text-slate-900">
                    {selectedNotif.customer_name || 'Customer'}
                  </p>
                </div>

                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    Customer Email
                  </span>
                  <p className="text-slate-800 break-all">
                    {selectedNotif.customer_email || 'Not provided'}
                  </p>
                </div>

                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    Phone Number
                  </span>
                  <p className="font-mono tabular-nums text-slate-800">
                    {selectedNotif.customer_phone || 'Not provided'}
                  </p>
                </div>

                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    Preferred Slot
                  </span>
                  <p className="text-slate-800">
                    {selectedNotif.preferred_date || 'Not specified'}
                  </p>
                </div>

                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    Received (IST)
                  </span>
                  <p className="text-slate-800 tabular-nums">
                    {formatIstReceiptTimestamp(
                      selectedNotif.booking_created_at || selectedNotif.created_at
                    )}
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  Request Details
                </p>
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {selectedNotif.request_details || selectedNotif.message}
                </p>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              {selectedNotif.booking_id !== null &&
                (selectedNotif.booking_status ?? 'Pending') === 'Pending' && (
                  <>
                    <button
                      type="button"
                      disabled={String(updatingBookingId) === String(selectedNotif.booking_id)}
                      onClick={() =>
                        onUpdateStatus(selectedNotif.booking_id as number, 'Rejected')
                      }
                      className="px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      Reject Request
                    </button>
                    <button
                      type="button"
                      disabled={String(updatingBookingId) === String(selectedNotif.booking_id)}
                      onClick={() =>
                        onUpdateStatus(selectedNotif.booking_id as number, 'Accepted')
                      }
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      Accept Request
                    </button>
                  </>
                )}

              {selectedNotif.booking_id !== null &&
                selectedNotif.booking_status === 'Accepted' && (
                  <button
                    type="button"
                    disabled={String(updatingBookingId) === String(selectedNotif.booking_id)}
                    onClick={() =>
                      onUpdateStatus(selectedNotif.booking_id as number, 'Completed')
                    }
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    Mark as Complete
                  </button>
                )}

              <button
                type="button"
                onClick={() => setSelectedNotifId(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
