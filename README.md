# 6N EVENT MANAGEMENT — Event Planner & Budget Manager

**6N EVENT MANAGEMENT** is a full-stack Event Planner & Budget Manager built with **Node.js**, **Express.js**, **MongoDB (Mongoose)** with an automatic **local JSON file fallback**, and a modular **Semantic HTML5 / CSS3 / Vanilla JavaScript** frontend.

---

## Core Features

- **Multi-Event Workspace:** Create, switch between, edit, and delete multiple events (name, date, venue, total budget, and description).
- **Dynamic KPI Summary Bar:** Real-time calculation of **Total Budget**, **Total Expenses**, **Remaining Funds** (automatically switching to a high-contrast crimson alert banner if expenses exceed the total budget), and **Tasks Completed**.
- **Task Manager:** Full CRUD with live search, status filtering (`Pending`, `In Progress`, `Completed`), priority filtering (`Low`, `Medium`, `High`), due dates, assignees, and inline quick-status updates.
- **Vendor Management:** Manage service vendors (Venue, Catering, Audio/Visual, Decor, Photography, etc.) with contact information, agreed cost, and live payment status tracking (`Paid`, `Partial`, `Pending`).
- **Event Schedule / Run-of-Show Timeline:** Chronologically sorted schedule builder with start/end time slots, activity titles, locations/stages, and assigned vendors/leads.
- **Budget & Expense Tracker:**
  - Set and update budget limits per category.
  - Visual budget-vs-spent progress bars with warning and over-budget alerts per category.
  - Full expense ledger linking expenses to categories and vendors, instantly recalculating totals across both category breakdowns and the top KPI bar.
- **Zero-Config Dual Persistence:** Connects to MongoDB via Mongoose when `MONGO_URI` is set in `.env`, or runs out of the box using an atomic local JSON store (`data/db.json`) pre-populated with sample events.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Semantic HTML5, Modern Responsive CSS3 (Flexbox, Grid, Custom Properties), Modular Vanilla JS (`fetch` API, ES Modules) |
| **Backend** | Node.js, Express.js (`express`, `cors`, `dotenv`) |
| **Database** | MongoDB + Mongoose ODM (with automatic Local JSON file fallback) |
| **Testing** | Node built-in test runner (`node:test`) |

---

## Project Folder Structure

```text
6n-event-management/
├── server.js                 # Express.js entry point serving static frontend & /api/* routes
├── package.json              # Scripts (start, dev, test) and project dependencies
├── .env.example              # Environment variable template (PORT, MONGO_URI, CORS_ORIGIN)
├── .gitignore                # Ignores node_modules, .env, and runtime data/db.json
├── README.md                 # Project documentation and setup guide
├── models/
│   └── schemas.js            # Mongoose schemas (Event, Task, Vendor, ScheduleItem, BudgetCategory, Expense)
├── data/
│   ├── seedData.js           # Initial multi-event seed dataset
│   └── store.js              # Dual-mode repository (MongoDB / local JSON fallback)
├── routes/
│   ├── events.js             # /api/events & /api/events/:eventId/categories endpoints
│   ├── tasks.js              # /api/tasks CRUD & filtering endpoints
│   ├── vendors.js            # /api/vendors CRUD endpoints
│   ├── schedule.js           # /api/schedule CRUD endpoints
│   └── expenses.js           # /api/expenses CRUD endpoints
├── public/
│   ├── index.html            # Semantic HTML5 application shell & accessible dialogs
│   ├── styles.css            # Responsive SaaS dashboard CSS3 stylesheet
│   ├── app.js                # Main Vanilla JS workspace controller
│   └── js/
│       ├── api.js            # Modular fetch() REST API client
│       ├── dom.js            # Safe XSS-resistant DOM builder utilities
│       ├── eventLogic.js     # Shared pure KPI, budget breakdown, sorting, and validation logic
│       └── modals.js         # Accessible <dialog> forms & confirmation modals
└── tests/
    └── eventLogic.test.ts    # Automated unit tests for core business logic
```

---

## REST API Reference

| Resource | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Events** | `GET /api/events`, `GET /api/events/:eventId`, `GET /api/events/:eventId/workspace`, `POST /api/events`, `PUT /api/events/:eventId`, `DELETE /api/events/:eventId` |
| **Budget Categories** | `GET /api/events/:eventId/categories`, `POST /api/events/:eventId/categories`, `DELETE /api/events/:eventId/categories/:categoryId` |
| **Tasks** | `GET /api/tasks?eventId=...`, `POST /api/tasks`, `PUT /api/tasks/:id`, `DELETE /api/tasks/:id` |
| **Vendors** | `GET /api/vendors?eventId=...`, `POST /api/vendors`, `PUT /api/vendors/:id`, `DELETE /api/vendors/:id` |
| **Schedule** | `GET /api/schedule?eventId=...`, `POST /api/schedule`, `PUT /api/schedule/:id`, `DELETE /api/schedule/:id` |
| **Expenses** | `GET /api/expenses?eventId=...`, `POST /api/expenses`, `PUT /api/expenses/:id`, `DELETE /api/expenses/:id` |

---

## Local Setup Instructions

1. **Clone the repository and install dependencies:**
   ```bash
   git clone <your-repo-url>
   cd 6n-event-management
   npm install
   ```

2. **Configure environment variables (optional):**
   ```bash
   cp .env.example .env
   ```
   - To run with **MongoDB**, set `MONGO_URI` in `.env` (e.g., MongoDB Atlas or local `mongodb://127.0.0.1:27017/6n-event-management`).
   - To run immediately **without MongoDB**, leave `MONGO_URI` empty — the server automatically activates its local JSON fallback store (`data/db.json`) with realistic demo events.

3. **Start the server:**
   ```bash
   npm start
   # or for development:
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

4. **Run unit tests:**
   ```bash
   npm test
   ```
