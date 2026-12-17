import { useState } from 'react';
import { ArrowRight, Building2, Clock, Search, Store } from 'lucide-react';
import type { AppPage } from './Navbar';

interface LandingPageProps {
  onNavigate: (page: AppPage) => void;
  onOpenAuthWithRole: (role: 'customer' | 'owner') => void;
}

const HERO_IMAGE_SRC = '/src/assets/images/hero_local_marketplace_1797518501672.jpg';

/**
 * Clean Landing Page introducing the Local Business Marketplace with two primary portals:
 * 1. Customer Portal — Browse and book/inquire about local services
 * 2. Business Owner Portal — Add, edit, and manage listed businesses/services
 */
export function LandingPage({ onNavigate, onOpenAuthWithRole }: LandingPageProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-16">
      {/* Hero Section: Balanced 2-column split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
          <p className="text-sm font-medium text-blue-700">
            Neighborhood Services · Live IST Availability
          </p>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
            Find trusted local services and book slots in minutes.
          </h1>

          <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
            Connect directly with neighborhood electricians, plumbers, bakeries, pharmacies,
            repair studios, tutors, and salons. Check real-time Open/Closed status in Indian
            Standard Time before you reach out.
          </p>

          {/* Two clear portal options requested by user */}
          <div className="pt-2 flex flex-col sm:flex-row gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onNavigate('customer')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Customer Portal</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('owner')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <Store className="w-4 h-4 text-slate-600" aria-hidden="true" />
              <span>Business Owner Portal</span>
            </button>
          </div>
        </div>

        {/* Hero Media Slot with fallback */}
        <div className="lg:col-span-6">
          <div className="h-64 sm:h-80 lg:h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shadow-sm">
            {!imageFailed ? (
              <img
                src={HERO_IMAGE_SRC}
                alt="Clean neighborhood storefront street with local shops and service providers"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 to-blue-50">
                <Building2 className="w-12 h-12 text-blue-700 mb-3" aria-hidden="true" />
                <p className="text-base font-semibold text-slate-800">
                  Local Business Marketplace
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  Connecting neighborhood customers and verified local service owners
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Portal Overview Strip */}
      <section aria-labelledby="portals-heading" className="border-t border-slate-200 pt-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 id="portals-heading" className="text-2xl font-bold tracking-tight text-slate-900">
              Choose how you want to use the marketplace
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Dedicated workflows for neighborhood customers and local business owners.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Card 1: Customer Portal */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-blue-700">01. For Neighborhood Customers</p>
              <h3 className="text-xl font-bold text-slate-900">Customer Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Search local electricians, plumbers, mechanics, grocery stores, tutors, and salons.
                Check real-time Open or Closed hours in IST and send a booking request with your
                preferred slot.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('customer')}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Browse Services
              </button>
              <button
                type="button"
                onClick={() => onOpenAuthWithRole('customer')}
                className="text-sm font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Create Customer Account
              </button>
            </div>
          </div>

          {/* Card 2: Business Owner Portal */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-blue-700">02. For Local Service Providers</p>
              <h3 className="text-xl font-bold text-slate-900">Business Owner Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                List your local business, configure opening and closing hours in IST, update
                contact details anytime, and accept or complete incoming customer service requests.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className="px-4 py-2 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Open Owner Dashboard
              </button>
              <button
                type="button"
                onClick={() => onOpenAuthWithRole('owner')}
                className="text-sm font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Register Your Business
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Feature Row */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-slate-200 pt-10">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
            <Clock className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>Automatic IST Open / Closed Status</span>
          </div>
          <p className="text-sm text-slate-600">
            Operating status is calculated live using Indian Standard Time (Asia/Kolkata) against
            each shop&apos;s daily schedule.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
            <Search className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>Category & Area Search</span>
          </div>
          <p className="text-sm text-slate-600">
            Filter verified listings by service type or neighborhood area without endless scrolling.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
            <Store className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>Tracked Booking Requests</span>
          </div>
          <p className="text-sm text-slate-600">
            Track every request from Pending to Accepted and Completed across both portals.
          </p>
        </div>
      </section>
    </main>
  );
}
