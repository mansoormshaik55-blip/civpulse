# CivPulse – Civic Issue Reporting Platform

A full-stack web application built with **Python Flask**, **SQLite (SQLAlchemy)**, **Bootstrap 5**, **Leaflet.js**, and **Chart.js** for reporting civic issues, tracking cleanup status, and monitoring municipal services.

## Features

### Citizen Side
- Register, login, and logout with password hashing (`werkzeug`)
- Report garbage with photo upload (JPG/PNG, max 5 MB), auto-detected GPS location, and draggable Leaflet map pin
- Auto-generated unique complaint ID (e.g., `CC-2026-0001`)
- **My Complaints** page with status badges and **Complaint Detail** page with status timeline (`Pending → Assigned → In Progress → Resolved`)
- Upvote ("Me Too") on existing complaints (1 vote per user per complaint)
- Rate resolved complaints (1–5 stars) or reopen them
- Public map with color-coded pins (Red = Pending, Orange = Assigned/In Progress, Green = Resolved)
- In-app notifications and Waste Awareness page (segregation guide, schedule, helplines)

### Admin (Municipal Officer) Side
- Dashboard with KPI cards (Total, Pending, In Progress, Resolved, Average Resolution Time)
- Overdue complaint alerts (pending >= 3 days) and auto High Priority flagging (upvotes >= 5 or overdue)
- Interactive Chart.js analytics (by Ward, Category, and Month)
- Complaints table with search, filters, sorting, and pagination
- Assign workers, update status, add remarks, and upload after-cleanup photos
- Hotspot map and CSV export
- Manage wards, categories, and sanitation worker accounts

### Worker Side
- View only assigned tasks, update status to `In Progress` / `Resolved`, and upload proof photos

## Tech Stack
- **Backend:** Python, Flask, Flask-SQLAlchemy, Flask-Login
- **Database:** SQLite
- **Frontend:** HTML5, CSS3, Bootstrap 5, Leaflet.js, Chart.js

## Running Locally

1. **Create and activate a virtual environment**
   ```bash
   python -m venv venv
   # Windows:
   venv\Scripts\activate
   # macOS/Linux:
   source venv/bin/activate
   ```

2. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

3. **Run the application**
   ```bash
   python app.py
   ```
   The database (`cleancity.db`) is automatically created and seeded on first run with 1 admin, 2 workers, 1 citizen, 8 Bengaluru wards, 5 categories, and 15 sample complaints.

4. **Open in browser**
   Visit `http://127.0.0.1:5000`

### Demo Credentials
- **Admin:** `admin@cleancity.in` / `admin123`
- **Worker:** `ramesh@cleancity.in` / `worker123`
- **Citizen:** `citizen@cleancity.in` / `citizen123`

## Screenshots
- *Home & Public Map Placeholder*
- *Report Garbage with Draggable Map Pin Placeholder*
- *Admin Dashboard & Analytics Placeholder*
