import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronDown, Clock, LayoutDashboard, LogOut, UserCircle2 } from 'lucide-react';
import { getCurrentIstTime } from '../utils/timeIst';
import type { AuthUser, Notification } from '../types/marketplace';
import { BrandLogo } from './BrandLogo';
import { UserAvatar } from './UserAvatar';

export type AppPage = 'landing' | 'about' | 'customer' | 'owner' | 'auth';

interface NavbarProps {
  currentPage: AppPage;
  user: AuthUser | null;
  nowTick: Date;
  notifications: Notification[];
  unreadCount: number;
  onNavigate: (page: AppPage) => void;
  onOpenProfile?: () => void;
  onLogout: () => void;
  onMarkNotificationRead: (id: number) => void;
  onMarkAllNotificationsRead: () => void;
}

/**
 * Sticky top navigation bar displaying:
 * - Store icon + exact brand title "Local Business Market Place" on the top-left
 * - Exact navigation order: Home | About Us | Customer Portal | Owner Portal
 * - Live IST clock (auto-refreshed every 60 seconds) + [Notification Bell] + [Login / Sign Up or User Name + Logout]
 */
export function Navbar({
  currentPage,
  user,
  nowTick,
  notifications,
  unreadCount,
  onNavigate,
  onOpenProfile,
  onLogout,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}: NavbarProps) {
  const istClock = getCurrentIstTime(nowTick).formattedTime;
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click or Escape key
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDropdownOpen(false);
        setAccountMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  function formatNotificationTime(isoOrSqlTime: string): string {
    const parsed = new Date(isoOrSqlTime.includes('T') ? isoOrSqlTime : `${isoOrSqlTime}Z`);
    if (Number.isNaN(parsed.getTime())) return isoOrSqlTime;
    return `${parsed.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })} IST`;
  }

  function getNotificationBadge(type?: Notification['type']): { label: string; className: string } {
    switch (type) {
      case 'request_accepted':
        return {
          label: 'Accepted',
          className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'request_rejected':
        return {
          label: 'Rejected',
          className: 'bg-red-50 text-red-700 border-red-200',
        };
      case 'request_completed':
        return {
          label: 'Completed',
          className: 'bg-blue-50 text-blue-700 border-blue-200',
        };
      case 'request_cancelled':
        return {
          label: 'Cancelled',
          className: 'bg-slate-100 text-slate-600 border-slate-200',
        };
      case 'new_request':
      default:
        return {
          label: 'New Request',
          className: 'bg-amber-50 text-amber-800 border-amber-200',
        };
    }
  }

  const navLinkClass = (page: AppPage) =>
    `py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
      currentPage === page
        ? 'text-blue-700 font-semibold underline underline-offset-8 decoration-2'
        : ''
    }`;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Extreme-Left Unified Brand Identity: Icon + LOCORA */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          aria-label="LOCORA — Home"
          className="inline-flex items-center whitespace-nowrap shrink-0 rounded-lg py-1 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <BrandLogo variant="full" size="md" />
        </button>

        {/* Exact Order: Home | About Us | Customer Portal | Owner Portal */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium text-slate-600"
        >
          <button type="button" onClick={() => onNavigate('landing')} className={navLinkClass('landing')}>
            Home
          </button>
          <button type="button" onClick={() => onNavigate('about')} className={navLinkClass('about')}>
            About Us
          </button>
          <button
            type="button"
            onClick={() => onNavigate('customer')}
            className={navLinkClass('customer')}
          >
            Customer Portal
          </button>
          <button type="button" onClick={() => onNavigate('owner')} className={navLinkClass('owner')}>
            Owner Portal
          </button>
        </nav>

        {/* Right Controls: Live IST Clock + [Notification Bell] + [Login / Sign Up or User Name + Logout] */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <div
            aria-label={`Current Indian Standard Time: ${istClock}`}
            title="Live Indian Standard Time (Asia/Kolkata)"
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
            <span>{istClock}</span>
          </div>

          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen((prev) => !prev)}
              aria-label={`Notifications${user ? ` (${unreadCount} unread)` : ''}`}
              aria-expanded={dropdownOpen}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Bell className="w-5 h-5" aria-hidden="true" />
              {user && unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-600 text-white text-[11px] font-bold tabular-nums leading-none">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {dropdownOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    Notifications{' '}
                    {user && unreadCount > 0 && (
                      <span className="text-xs font-semibold text-red-600 tabular-nums">
                        ({unreadCount} new)
                      </span>
                    )}
                  </span>
                  {user && unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
                    >
                      <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mark all as read</span>
                    </button>
                  )}
                </div>

                {!user ? (
                  <div className="p-5 text-center space-y-3">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Sign in as a Customer or Shop Owner to receive live booking alerts and status
                      updates.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownOpen(false);
                        onNavigate('auth');
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      Login / Sign Up
                    </button>
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications yet. Updates on service requests will appear here.
                      </div>
                    ) : (
                      notifications.map((notif) => {
                        const isUnread = notif.is_read === 0;
                        const badge = getNotificationBadge(notif.type);
                        return (
                          <button
                            key={notif.id}
                            type="button"
                            onClick={() => {
                              if (isUnread) onMarkNotificationRead(notif.id);
                            }}
                            className={`w-full text-left px-4 py-3 transition-colors space-y-1.5 ${
                              isUnread ? 'bg-blue-50/70 hover:bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-xs font-bold truncate ${
                                  isUnread ? 'text-slate-900' : 'text-slate-700'
                                }`}
                              >
                                {notif.title || badge.label}
                              </span>
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap shrink-0 ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p
                              className={`text-xs leading-relaxed ${
                                isUnread ? 'font-medium text-slate-800' : 'text-slate-600'
                              }`}
                            >
                              {notif.message}
                            </p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {formatNotificationTime(notif.created_at)}
                              {isUnread ? ' · Unread' : ''}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {user ? (
            <div className="relative shrink-0" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setDropdownOpen(false);
                  setAccountMenuOpen((prev) => !prev);
                }}
                aria-label="Account menu"
                aria-expanded={accountMenuOpen}
                className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <UserAvatar user={user} sizeClass="w-8 h-8" />
                <span className="hidden sm:inline-block text-sm font-medium text-slate-800 max-w-[140px] truncate">
                  {user.role === 'owner'
                    ? user.name?.trim() && !user.name.trim().includes('@')
                      ? user.name.trim()
                      : 'Business Owner'
                    : user.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
                    <UserAvatar user={user} sizeClass="w-10 h-10" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {user.role === 'owner'
                          ? user.name?.trim() && !user.name.trim().includes('@')
                            ? user.name.trim()
                            : 'Business Owner'
                          : user.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{user.email}</p>
                      <span className="inline-block mt-1 text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                        {user.role === 'owner' ? 'Business Owner' : 'Customer'}
                      </span>
                    </div>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        if (onOpenProfile) {
                          onOpenProfile();
                        } else {
                          onNavigate(user.role === 'owner' ? 'owner' : 'customer');
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-800 rounded-lg transition-colors text-left"
                    >
                      <UserCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>My Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigate(user.role === 'owner' ? 'owner' : 'customer');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors text-left"
                    >
                      <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>My Dashboard</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors text-left"
                    >
                      <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              Login / Sign Up
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile/tablet navigation & live IST clock row */}
      <div className="lg:hidden border-t border-slate-100 px-4 py-2 flex items-center justify-between gap-4 overflow-x-auto text-xs font-medium text-slate-600">
        <div className="md:hidden flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              currentPage === 'landing' ? 'text-blue-700 font-semibold' : ''
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              currentPage === 'about' ? 'text-blue-700 font-semibold' : ''
            }`}
          >
            About Us
          </button>
          <button
            type="button"
            onClick={() => onNavigate('customer')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              currentPage === 'customer' ? 'text-blue-700 font-semibold' : ''
            }`}
          >
            Customer Portal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('owner')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              currentPage === 'owner' ? 'text-blue-700 font-semibold' : ''
            }`}
          >
            Owner Portal
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap shrink-0 ml-auto">
          <Clock className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
          <span>{istClock}</span>
        </div>
      </div>
    </header>
  );
}
