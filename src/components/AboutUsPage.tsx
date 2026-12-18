import {
  ArrowRight,
  Bell,
  CalendarCheck2,
  Database,
  ImagePlus,
  LayoutTemplate,
  Mail,
  Search,
  Server,
  Star,
} from 'lucide-react';
import type { AppPage } from './Navbar';

interface AboutUsPageProps {
  onNavigate: (page: AppPage) => void;
}

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Browse Local Shops',
    description:
      'Search neighborhood electricians, plumbers, mechanics, bakeries, pharmacies, and salons with live autocomplete and IST Open / Closed availability.',
    icon: Search,
  },
  {
    step: '02',
    title: 'Book a Service Slot',
    description:
      'Choose your preferred date and time, describe your request, and notify the shop owner instantly through in-app alerts and email.',
    icon: CalendarCheck2,
  },
  {
    step: '03',
    title: 'Review & Rate',
    description:
      'Track your request from Pending to Accepted and Completed, then leave an honest star rating to help neighbors pick trusted pros.',
    icon: Star,
  },
] as const;

const TECH_STACK_ITEMS = [
  {
    category: 'Frontend',
    name: 'React 19, TypeScript & Tailwind CSS',
    detail:
      'Responsive component architecture with accessible controls, live IST time checks, and instant autocomplete suggestions.',
    icon: LayoutTemplate,
  },
  {
    category: 'Backend',
    name: 'Node.js & Express.js',
    detail:
      'RESTful API server handling role-based authentication, shop listings, service bookings, favorites, reviews, and notifications.',
    icon: Server,
  },
  {
    category: 'Database',
    name: 'SQLite (marketplace.db)',
    detail:
      'Zero-setup local relational database persisting users, businesses, bookings, reviews, notifications, and favorites.',
    icon: Database,
  },
  {
    category: 'File Uploads',
    name: 'Multer Image Storage',
    detail:
      'Validated multipart image uploads saved directly to /uploads for custom storefront photos and owner profile avatars.',
    icon: ImagePlus,
  },
  {
    category: 'Notifications',
    name: 'In-App Bell & Nodemailer',
    detail:
      'Persistent two-way notification center backed by SQLite, paired with optional SMTP email alerts via Nodemailer.',
    icon: Mail,
  },
] as const;

/**
 * About Us Page explaining the Local Business Market Place mission,
 * 3-step How It Works guide, and underlying full-stack Technology Stack.
 */
export function AboutUsPage({ onNavigate }: AboutUsPageProps) {
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-14">
      {/* Mission Hero Section */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-sm space-y-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
          About Local Business Market Place
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl [text-wrap:balance]">
          Connecting neighborhood customers with trusted local businesses in one simple platform.
        </h1>
        <p className="text-base text-slate-600 leading-relaxed max-w-3xl">
          <strong>Local Business Market Place</strong> is built to help residents quickly discover
          reliable neighborhood services—from electricians, plumbers, and auto mechanics to
          bakeries, pharmacies, and tutors—without having to guess whether a shop is currently
          open. Shop owners get a dedicated dashboard to publish verified hours in Indian Standard
          Time (IST), showcase photos, and respond to booking requests smoothly.
        </p>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('customer')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>Explore Customer Portal</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('owner')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>Open Owner Portal</span>
          </button>
        </div>
      </section>

      {/* 3-Step Visual How It Works Guide */}
      <section aria-labelledby="how-it-works-heading" className="space-y-6">
        <div className="space-y-1">
          <h2
            id="how-it-works-heading"
            className="text-2xl font-bold tracking-tight text-slate-900"
          >
            How It Works
          </h2>
          <p className="text-sm text-slate-600">
            Three straightforward steps from finding a neighborhood shop to completing your service.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {HOW_IT_WORKS_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">
                    STEP {item.step}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Technology Stack Grid */}
      <section aria-labelledby="tech-stack-heading" className="space-y-6">
        <div className="space-y-1">
          <h2
            id="tech-stack-heading"
            className="text-2xl font-bold tracking-tight text-slate-900"
          >
            Technology Stack
          </h2>
          <p className="text-sm text-slate-600">
            Clean, beginner-friendly full-stack architecture built for reliability and easy local
            setup.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {TECH_STACK_ITEMS.map((tech) => {
            const Icon = tech.icon;
            return (
              <div
                key={tech.name}
                className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                      {tech.category}
                    </p>
                    <h3 className="text-sm font-bold text-slate-900">{tech.name}</h3>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{tech.detail}</p>
              </div>
            );
          })}

          <div className="bg-slate-900 text-white rounded-xl p-5 shadow-sm space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider">
                <Bell className="w-4 h-4" aria-hidden="true" />
                <span>Real-Time IST &amp; Two-Way Alerts</span>
              </div>
              <h3 className="text-base font-bold">Ready for Daily Neighborhood Use</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Every shop listing evaluates Indian Standard Time (Asia/Kolkata) live and persists
                bookings, favorites, and notifications in SQLite.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-blue-200 pt-2"
            >
              <span>Back to Home Directory</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
