# Local Business Market Place

A full-stack web application built for a 3rd-semester college project that connects neighborhood customers with local service providers across 15 categories, featuring persistent SQLite storage, image uploads with Multer, real-time Indian Standard Time (`Asia/Kolkata`) Open/Closed status, favorites, two-way notifications, optional Nodemailer email alerts, service bookings, and customer reviews.

---

## Tech Stack

| Layer | Technology Used | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Tailwind CSS, Lucide Icons | Responsive Home, About Us, Customer & Owner portals |
| **Backend** | Node.js (v22+), Express.js | REST API server and static serving for `/uploads` |
| **Database** | SQLite (`marketplace.db` via `node:sqlite`) | Persistent zero-config local database for users, shops, bookings, reviews, favorites & notifications |
| **File Uploads** | `multer` | Multipart form-data image uploads saved locally in `/uploads` |
| **Notifications** | In-App Bell + `nodemailer` | Two-way SQLite alerts with optional SMTP email notifications |
| **Authentication** | Node.js `crypto` (`scrypt` + HMAC-SHA256) | Salted password hashing and Bearer token session verification |

---

## Key Features

1. **Two Role-Based Portals**
   - **Customer Portal:** Prominent search bar (by shop name, category, service keyword, or area), Category dropdown, **Open Now Only** toggle, **Clear Filters** button, live IST (`Asia/Kolkata`) Open/Closed badges, shop banners, owner avatars, star ratings, booking requests, and customer reviews.
   - **Business Owner Portal:** Register / Add Shop and Edit Shop forms with **Shop Picture** and **Owner Profile Picture** file uploads + live previews, configurable `open_time` & `close_time` (`09:30`–`18:00` default), delete listings, and update incoming booking statuses (`Pending` → `Accepted` → `Completed`).
2. **Automatic Seeding on First Run**
   - Automatically creates `marketplace.db` and seeds **15 realistic local businesses** across diverse categories with shop banners, owner avatars, varied IST operating hours, and 4-star / 5-star customer reviews.

---

## How to Run Locally

### Prerequisites
- **Node.js v22+**
- **npm**

### Step-by-Step Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Build and start the server (Production):**
   ```bash
   npm run build
   npm start
   ```
   Or run in development mode (Express API + Vite hot-reload middleware):
   ```bash
   npm run dev
   ```

3. **Open the application:**
   Visit `http://localhost:3000` in your browser.

---

## Seeded Sample Accounts (For Quick Testing)

You can register a new Customer or Business Owner account on the **Sign In / Create Account** page, or sign in immediately with the seeded accounts:

- **Business Owner Account** (owns the 15 seeded shops):
  - Email: `owner@localmarket.in`
  - Password: `owner123`
- **Customer Account**:
  - Email: `customer@localmarket.in`
  - Password: `customer123`

---

## Folder Structure

```text
├── server.ts                         # Express REST API server, Multer config & /uploads static route
├── server/
│   ├── auth.ts                       # Password hashing (scrypt) & Bearer token auth
│   └── db.ts                         # SQLite schema & 15 seeded businesses + reviews
├── uploads/                          # Local folder storing uploaded shop & owner images
├── public/defaults/                  # Local SVG shop banner assets for seeded categories
├── src/
│   ├── App.tsx                       # Main app state & portal navigation
│   ├── utils/
│   │   ├── api.ts                    # Fetch helper supporting JSON & FormData uploads
│   │   └── timeIst.ts                # Asia/Kolkata Open/Closed time calculator
│   ├── types/
│   │   └── marketplace.ts            # TypeScript interfaces
│   └── components/
│       ├── Navbar.tsx                # Top navigation bar
│       ├── LandingPage.tsx           # Landing page with Customer & Owner portal options
│       ├── AuthPage.tsx              # Login & registration form
│       ├── CustomerPortal.tsx        # Search bar, filters, shop cards & My Requests
│       ├── BusinessDetailModal.tsx   # Shop banner, owner avatar, Book Slot & Reviews
│       └── OwnerPortal.tsx           # Owner CRUD, Multer image upload previews & bookings
└── marketplace.db                    # Auto-created persistent SQLite database file
```

---

## Backend REST API Endpoints

| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register a `customer` or `owner` | Public |
| `POST` | `/api/auth/login` | Sign in and receive a Bearer token | Public |
| `GET` | `/api/businesses` | Fetch businesses (`?search=&category=&openNow=`) | Public |
| `GET` | `/api/businesses/suggest` | Live search autocomplete (`?q=`) returning categories & top 8 shops | Public |
| `GET` | `/api/businesses/mine` | Fetch businesses owned by logged-in owner | Owner |
| `GET` | `/api/businesses/:id` | Fetch single business details with rating | Public |
| `POST` | `/api/businesses` | Create shop (`multipart/form-data` via Multer) | Owner |
| `PUT` | `/api/businesses/:id` | Update details, hours & optional new images | Owner |
| `DELETE` | `/api/businesses/:id` | Delete a business listing | Owner |
| `GET` | `/api/businesses/:id/reviews` | Fetch customer reviews for a business | Public |
| `POST` | `/api/businesses/:id/reviews` | Submit a star rating and review comment | Customer |
| `POST` | `/api/bookings` | Submit a service booking request (notifies owner) | Customer |
| `GET` | `/api/bookings/customer/:userId` | Get requests submitted by a customer | Customer |
| `GET` | `/api/bookings/owner/:ownerId` | Get incoming requests for an owner | Owner |
| `PATCH` | `/api/bookings/:id/status` | Update status (`Accepted` / `Completed`, notifies customer) | Owner |
| `GET` | `/api/notifications/:userId` | Fetch notifications and unread count | Authenticated |
| `PATCH` | `/api/notifications/:id/read` | Mark a single notification as read | Authenticated |
| `PATCH` | `/api/notifications/user/:userId/read-all` | Mark all notifications as read | Authenticated |
| `GET` | `/api/favorites` | Fetch saved favorite business IDs | Authenticated |
| `POST` | `/api/favorites/:businessId` | Save a business to favorites | Authenticated |
| `DELETE` | `/api/favorites/:businessId` | Remove a business from favorites | Authenticated |
