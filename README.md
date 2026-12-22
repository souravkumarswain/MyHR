# MyHr — Multi-Tenant HR, Geofenced Attendance & Payroll Portal

**MyHr** is a full-stack, multi-tenant Human Resources portal built with React, TypeScript, Tailwind CSS, and Express. It provides workspace isolation by Company Code, role-based access (`ADMIN`, `HR`, `EMPLOYEE`), GPS geofenced web check-in/out, leave & WFH approvals, India-ready payslips & Income Tax Computation sheets (PDF/Excel), recruitment tracking, asset & helpdesk workflows, and a full Admin Control Center.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons, Motion
- **Backend:** Express 4 (`server.ts`) serving `/api/*` endpoints and Vite middleware in development
- **Exports & Documents:** `exceljs` (color-coded monthly attendance `.xlsx` workbooks), `jspdf` (Salary Slips & FY Income Tax Computation PDFs)
- **Email Notifications:** `nodemailer` (optional SMTP delivery + workspace outbox logging for onboarding confirmations)
- **Persistence & Security:** JSON multi-tenant store (`data/myhr-db.json`), scrypt password hashing, HMAC-SHA256 bearer tokens, and AES-256-GCM encrypted employee password vault (`data/.vault-key`)

---

## Prerequisites & Local Setup

### 1. Prerequisites
- **Node.js** 20+ and **npm**

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables (Optional)
Create a `.env` file based on `.env.example` if you want to customize runtime options:

| Variable | Purpose |
| --- | --- |
| `PORT` | Server port (defaults to `3000`) |
| `APP_URL` | Hosted application URL used in onboarding confirmation links |
| `ADMIN_PASSCODE` | Optional passcode override for the default `ADMIN-001` starter account |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional SMTP credentials for sending employee registration confirmation emails |
| `GEMINI_API_KEY` | Optional environment key declared in `.env.example` |

> If SMTP variables are omitted, onboarding confirmation messages are still recorded in the workspace outbox (`portalConfirmations`) and shown inside the Admin Console.

### 4. Run the Application
```bash
# Development server (Express + Vite HMR-disabled middleware on port 3000)
npm run dev

# TypeScript typecheck
npm run lint

# Production build & start
npm run build
npm start
```

Open `http://localhost:3000` in your browser.

---

## Role-Based Access & Responsive Visibility Matrix

MyHr enforces permissions on both the UI and the Express `/api/*` layer across three roles: **`ADMIN`**, **`HR`**, and **`EMPLOYEE`**.

| Module / Feature | Employee | HR | Admin | Mobile Drawer (`< 1024px`) |
| --- | --- | --- | --- | --- |
| **Me / Home** (Check-In/Out HUD, Quick Actions, KPIs) | Yes | Yes | Yes | Visible (KPIs collapse to icon bar) |
| **Core HR & Payroll** (Profile, Salary Slip, Tax Computation) | Own data | Own data | Own data + Tax Overrides in Admin | Visible |
| **Attendance** (Calendar, Leaves, WFH, Approvals, `.xlsx` Export) | Own + Apply | Own + Approve All + Export | Own + Approve All + Export | Visible (Cards view on mobile) |
| **Workforce** (Directory, Org Structure, Holidays, Anniversaries) | Yes | Yes | Yes | Visible |
| **Recruitment** (Job Openings) | View Jobs | Full CRUD | Full CRUD | Hidden on mobile |
| **Recruitment — Candidate Pipeline & Decision Badge** | Hidden | Visible | Visible | Hidden on mobile |
| **Expense** (Claims & Reimbursements) | Own Claims | All + Approve/Reject | All + Approve/Reject | Hidden on mobile |
| **Performance** (OKRs & Goal Reviews) | Own Goals | All + Review | All + Review | Hidden on mobile |
| **Engagement** (Peer Kudos & Polls) | Post Kudos & Vote | Create Polls + Moderate | Create Polls + Moderate | Hidden on mobile |
| **Asset** (Hardware Inventory & Assignments) | Hidden (`403` API) | Full Access | Full Access | Hidden on mobile |
| **Helpdesk** (Support Tickets & Unresolved Count Badge) | Raise & View Own | View & Resolve All | View & Resolve All | Visible |
| **Company Details** (Corporate Profile & Branches) | Read-Only View | Read-Only View | View + Edit + Logo Upload | Visible (`Edit Company Details` button hidden on mobile) |
| **Admin Console** (Employees, Vault, Settings, Policies, Holidays) | Hidden (`403` API) | Hidden (`403` API) | Full Access | Hidden on mobile |

---

## Step-by-Step Feature Guide

### 1. Landing Page, Workspace Registration & Sign-In

#### Option A: First-Run Setup of the Starter Workspace (`MYHR`)
1. From the **Landing Page**, click **Portal Sign In** (or select the `MYHR` workspace card).
2. On first launch (when `needsAdminSetup` is `true`), the **First-Run Admin Setup** form appears automatically.
3. Enter the **Company Name**, **Headquarters Name**, and optionally click **Capture Office GPS** to set your HQ geofence coordinates from your browser.
4. Enter and confirm a new password (minimum 6 characters) for `ADMIN-001`.
5. Optionally keep **Apply to starter roster** checked to activate starter team accounts with initial credentials.
6. Submit to claim the admin workspace and enter the portal.

#### Option B: Register a Brand-New Company Workspace
1. From the **Landing Page**, click **Register Company** (or switch to **Register Company** in `PortalLogin`).
2. Enter a unique **Company Code** (uppercase alphanumeric, e.g., `ACME`), **Company Name**, **Headquarters Name**, **HQ Street Address**, optional **GPS Coordinates** (via **Capture Office GPS**), **Admin Full Name**, **Admin Work Email**, and **Admin Password**.
3. Submit to provision a completely isolated tenant workspace (`ADMIN-001` is automatically created and logged in).

#### Option C: Employee / HR / Admin Login
1. Click **Portal Sign In** (or pick your company from the active workspace directory).
2. Enter your **Company Code**, **Employee ID** (e.g., `ADMIN-001`, `HR-001`, `EMP-001`), and **Password**.
3. Click **Sign In** to receive a signed session token stored in memory for your active session.

---

### 2. Me / Home Dashboard & Futuristic Geofenced Web Check-In

1. **Workspace Greeting & Quick Actions (`DashboardHome`)**:
   - At the top, view today's date, current role, and three quick-action buttons: **Apply Leave**, **Raise WFH Request**, and **View Salary Slip**.
   - Buttons remain crisp white by default, highlight when pressed/active, and clear their highlight when tapping outside while staying on the Home tab.
2. **Geofenced Web Check-In / Check-Out HUD (`GeofenceWidget`)**:
   - Displays a real-time perimeter radar ring, live shift clock, HQ location & configured geofence radius (`20m–150m`), and GPS lock status (`IN_RANGE` vs `OUT_OF_RANGE`).
   - **Step 1 — Acquire GPS**: Click **Check In Now**. The browser requests high-accuracy GPS (`navigator.geolocation`) and sends coordinates to `/api/attendance/check-in`.
   - **Step 2 — Server Verification**: The server computes the **Haversine distance** in meters against HQ coordinates:
     - **In-Office Staff**: Must be within the configured perimeter radius (e.g. `50m`), unless they have an **Approved WFH** request for today or **WFH Exempt** status.
     - **Remote / Approved WFH Staff**: Permitted to check in from outside the office perimeter and recorded as `WFH`.
   - **Step 3 — Check Out**: Once checked in, click **Check Out** to log exit time and auto-calculate **Total Worked Hours**.
   - *Preview Mode*: Built-in coordinate preset buttons (**Inside Circle ~10m** / **Outside Circle ~145m**) allow testing Haversine server enforcement during demos.
3. **KPI Summary Cards (Desktop vs. Mobile)**:
   - **Desktop (`>= 640px`)**: Displays 4 live KPI cards (`Team Present Today`, `Available Leave Balance`, `WFH Days This Month`, `My Pending Requests`).
   - **Mobile (`< 640px`)**: Collapses into a clean 4-icon horizontal bar (`Users`, `CalendarDays`, `Laptop`, `Receipt`). Metric cards stay hidden until the user taps an icon.
4. **Announcements & Team Pulse**:
   - View pinned/recent company announcements and a live snapshot of colleague presence (`In Office`, `WFH`, `On Leave`, `Checked Out`, `Not In Yet`).

---

### 3. Core HR, Profile & Payroll

Open **Core HR & Payroll** from the sidebar to manage personal details, salary statements, and tax filings:

1. **My Profile & Shared Details**:
   - Upload or remove your **Profile Photo** (resized client-side) and inspect your locked corporate profile (`Employee ID`, `Department`, `Designation`, `Reporting Manager`, `Joining Date`, `Shift`, `Work Mode`).
   - Edit personal fields (**Personal Email**, **Phone**, **Emergency Contact Name & Phone**, **Blood Group**, **Gender**, **Nationality**, **Address**, **PAN Number**, **Aadhaar Number**, **Bank Name** via searchable Indian bank combobox, **Account Number**, **IFSC Code**).
   - **Single-Edit Lock Protection**: Once a sensitive shared field (such as PAN, Aadhaar, Bank details, Phone, Personal Email, or Address) is updated by an employee, it becomes read-only to prevent tampering until an Admin unlocks/verifies it via the Admin Console.
2. **Salary Slip Statement (`SalaryDetailsSlipCard`)**:
   - Select **Month** and **Year** to inspect full earnings (`Basic`, `HRA`, `Special Allowance`, `Conveyance`, `Statutory Bonus`, `Variable/Overtime/Arrears`), deductions (`EPF`, `Professional Tax`, `TDS`, `ESIC/LWF/Loan`), **Paid Days vs. LOP Days**, and **Net In-Hand Pay** (rendered cleanly with stacked/compact cards on mobile).
   - Click **Download Salary Slip PDF** to generate an official formatted PDF using `jspdf`.
3. **Income Tax Computation Sheet (`IncomeTaxComputationSheet`)**:
   - Switch between **New Tax Regime** and **Old Tax Regime** (`FY 2025-26` / `AY 2026-27` Indian slab engine) to compare Standard Deduction, HRA/LTA exemptions, Chapter VI-A (`80C`, `80D`, `80CCD(1B)`), Rebate u/s 87A, Surcharge, 4% Health & Education Cess, and remaining monthly TDS.
   - Click **Download Tax Sheet PDF** to export the complete computation statement.
4. **Work Anniversary Celebration (`WorkAnniversaryModal`)**:
   - If your joining anniversary falls on today's date, a celebratory modal opens automatically upon sign-in (and can be reopened via **View Today's Work Anniversary** inside your profile).

---

### 4. Time Office, Attendance, Leaves & WFH

Open **Attendance** to manage daily logs, leave applications, remote requests, and Excel exports:

1. **Daily Attendance Log**:
   - **Desktop**: Interactive 7-column monthly calendar grid color-coded by status (`PRESENT`, `WFH`, `LEAVE`, `LATE`, `HALF_DAY`, `ABSENT`, `HOLIDAY`, `WEEKOFF`) with check-in/out times and distance telemetry.
   - **Mobile**: Clean stacked **Daily Punch Details** card list sized to eliminate horizontal scrolling.
2. **Apply for Leave**:
   - Switch to the **Leave Requests** tab, select **Leave Type** (`CASUAL`, `SICK`, `EARNED`, `UNPAID`), **Start Date**, **End Date**, and **Reason**, then submit.
   - Leave balances are dynamically calculated from your employee level policy (`Level 1`–`Level 5`) or custom leave override.
3. **Raise WFH Request**:
   - Switch to the **WFH Requests** tab, pick the **Start Date**, **End Date**, and **Reason**, and submit.
   - Once approved by HR/Admin, geofence enforcement automatically permits remote check-in for those dates.
4. **Approvals Queue (HR & Admin Only)**:
   - View all pending **Leave** and **WFH** requests across the organization and click **Approve** or **Reject** with optional reviewer remarks. Approved leaves automatically deduct balance and mark calendar attendance dates as `LEAVE`.
5. **Monthly Excel Export (HR & Admin Only)**:
   - Choose a **Month** and **Year** and click **Export Monthly Excel (`.xlsx`)** to download a styled multi-sheet Excel workbook (`exceljs`) with color-coded daily statuses and summary totals.

---

### 5. Workforce Management & Structure

Open **Workforce** (`DirectoryAndStructure`) to explore company people and structure:

1. **Today's Work Anniversary Alert**:
   - If any active employee has a work anniversary today, a pulsing notification indicator appears beside **Workforce** in the sidebar until you open the tab, along with an in-page celebration banner listing today's celebrants.
2. **Employee Directory**:
   - Search by name, code, email, or designation, and filter by **Department**. Click any colleague card to view public work details (department, level, branch, reporting manager, shift, work mode).
3. **Org Hierarchy**:
   - Visual reporting tree tracing managers down to direct reports.
4. **Departments & Office Branches**:
   - Browse structured departments (with mandatory **Level** and optional **Wing**) and all registered office branches with addresses and branch type (`HQ` vs `BRANCH`).
5. **Holiday Calendar**:
   - View upcoming and past **Mandatory** and **Optional** company holidays.

---

### 6. Recruitment & Hiring Pipeline *(Desktop / Tablet)*

Open **Recruitment** (`OperationsSuite`) — hidden on mobile (`< 1024px`):

1. **Job Openings (All Roles)**:
   - Browse open positions (`Job Code`, department, branch, work mode, employment type, salary range, status `OPEN` / `CLOSED`).
   - **HR & Admin** can click **Post Job Opening** to create new roles or toggle job status (`OPEN` / `CLOSED`).
2. **Candidate Pipeline (HR & Admin Only)**:
   - View applicants across hiring stages: `APPLIED`, `SCREENING`, `INTERVIEW`, `OFFER`, `HIRED`, `REJECTED`.
   - Click **Add Candidate** to log new applicants with expected CTC and notes.
   - Move candidates through stages; when any application is `HIRED` (accepted) or `REJECTED`, an unresolved recruitment notification count remains visible on the **Recruitment** sidebar block for HR & Admin.

---

### 7. Expenses, Performance (OKRs) & Engagement *(Desktop / Tablet)*

All three modules are available in the desktop/tablet navigation and hidden on mobile (`< 1024px`):

1. **Expense Management (`ExpenseView`)**:
   - Submit reimbursement claims (`TRAVEL`, `MEAL`, `EQUIPMENT`, `SOFTWARE`, `OTHER`) with amount, currency (`INR`/`USD`), date, description, and receipt reference.
   - **HR & Admin** can **Approve**, **Reject**, or mark claims **Reimbursed**.
2. **Performance Management & OKRs (`PerformanceView`)**:
   - Create goals (`Goal Title`, `Review Cycle`, `Metric Target`, `Progress %`, `Self Rating`) and update progress bars (`NOT_STARTED`, `ON_TRACK`, `AT_RISK`, `COMPLETED`).
   - **HR & Admin** can submit **Manager Review Notes** and **Manager Rating**.
3. **Employee Engagement (`EngagementView`)**:
   - **Peer Kudos**: Pick a teammate, select a badge (`Teamwork`, `Innovation`, `Ownership`, `Leadership`), and post public recognition.
   - **Workplace Polls**: Vote on active company polls with live percentage bars; **HR & Admin** can launch new polls.

---

### 8. Asset Management *(HR & Admin Only, Desktop / Tablet)*

Open **Asset** (`AssetView`) — visible only to `HR` and `ADMIN` on desktop/tablet (`>= 1024px`):

1. Track hardware/software inventory (`LAPTOP`, `MONITOR`, `ACCESS_CARD`, `PHONE`, `LICENSE`) with **Asset Tag**, **Serial Number**, **Condition**, and **Notes**.
2. Click **Add Asset** to register new stock, assign or reassign assets to active employees, or update status (`AVAILABLE`, `ASSIGNED`, `MAINTENANCE`, `RETIRED`).

---

### 9. HR & IT Helpdesk

Open **Helpdesk** (`HelpdeskView`):

1. **Submit a Ticket (All Roles)**:
   - Choose a **Category** (`PAYROLL`, `IT_SUPPORT`, `HR_POLICY`, `FACILITIES`, `OTHER`), **Priority** (`LOW`, `MEDIUM`, `HIGH`), **Subject**, and **Description**.
2. **Live Unresolved Counter Badge**:
   - Any ticket in `OPEN` or `IN_PROGRESS` status displays a persistent count badge at the corner of the **Helpdesk** navigation block until resolved.
3. **Ticket Resolution**:
   - **HR & Admin** view all workspace tickets and can transition status (`OPEN` -> `IN_PROGRESS` -> `RESOLVED`) with a resolution comment. Employees view and track all tickets they submitted.

---

### 10. Company Details & Logo Management

Click the **Company Card** in the sidebar footer (or top header on mobile) to open **Company Details** (`CompanyDetailsView`):

1. **Employee Read-Only View**:
   - Displays the corporate banner, **Company Name**, **Company Code**, **Company Tagline / Overview**, **Website**, **Official Support Email & Phone**, **Industry**, **Registration / CIN**, **GSTIN**, **PAN**, **HQ Coordinates & Geofence Radius**, **Shift Schedule**, **Standard Working Days**, and **Registered Branches**.
2. **Company Logo Addition & Editing (Admin Only)**:
   - In the **Company Logo** panel inside **Company Details** (or via **Admin Console -> Office & Geofence**):
     - **Upload Image**: Select a `PNG`, `JPG`, `WEBP`, or `GIF` file (client-side validated & resized up to `320px`).
     - **Or Paste Image URL**: Provide a valid `http://` or `https://` image URL.
     - Click **Save Logo** (updates the live sidebar, mobile drawer, top header, and Company Details banner immediately) or **Remove Logo** to revert to the default `MyHr` mark.
   - Desktop Admins also see an **Edit Company Details** shortcut button to jump straight to the Admin Console settings tab (hidden on mobile).

---

### 11. Admin Control Center *(Admin Only, Desktop / Tablet)*

Open **Admin Console** (`AdminConsole`) — accessible strictly to `ADMIN` on desktop/tablet (`>= 1024px`) across six dedicated sub-tabs:

1. **Employees & Vault**:
   - **Add Employee**: Complete onboarding form with real-time duplicate/format verification (`/api/admin/employees/verify-fields`) for **Employee ID**, **Company Email**, **PAN**, **Aadhaar**, and **UAN**.
   - Generates initial credentials, encrypts the password into the AES-256-GCM **Password Vault**, and dispatches an onboarding confirmation email (via SMTP if configured, or logged to the **Portal Outbox**).
   - **Manage Existing Staff**: Edit role (`EMPLOYEE`, `HR`, `ADMIN`), department, level, reporting manager, shift, work mode, or unlock `editedSharedFields`; **Reveal / Reset Password** from the encrypted vault; configure detailed **Salary & Tax Profiles** (`AdminTaxPayrollModal`); or deactivate/delete non-protected accounts.
2. **Company & Geofence (`Office & Geofence`)**:
   - Edit **Company Name**, **Tagline**, **Website**, **Support Email/Phone**, **Industry**, **CIN / GSTIN / PAN**, **Company Logo**, **Headquarters Name & Address**, **Geofence Center (`latitude`, `longitude`)** with **Capture Current GPS**, **Perimeter Radius (`20m`–`150m`)**, **Default Shift Start/End**, **Grace Period Minutes**, and **Working Days of Week**.
3. **Leave Policies**:
   - Set default annual **Casual**, **Sick**, and **Earned** leave allocations per employee level (`Level 1`–`Level 5`).
4. **Departments & Branches**:
   - Create/delete **Departments** (requiring a **Level** and optional **Wing**) and **Office Branches** (HQ or regional branches).
5. **Holidays**:
   - Add or delete **Mandatory** and **Optional** holidays on the workspace calendar.
6. **Announcements & Outbox**:
   - Publish or remove pinned/regular company announcements and inspect sent/logged onboarding **Portal Confirmations**.

---

## API Endpoint Reference

All authenticated routes require `Authorization: Bearer <token>` and enforce tenant isolation from the signed token.

| Area | Endpoints |
| --- | --- |
| **Health & Auth** | `GET /api/health`, `GET /api/auth/bootstrap-status`, `POST /api/companies/register`, `POST /api/auth/claim-admin`, `POST /api/auth/login` |
| **Self & Dashboard** | `GET /api/me`, `PUT/POST/PATCH /api/me/shared-details`, `GET /api/dashboard` |
| **Employees & Payroll** | `GET /api/employees`, `GET /api/employees/:id`, `GET /api/structure`, `GET /api/payroll/statement` |
| **Attendance, Leaves & WFH** | `POST /api/attendance/check-in`, `POST /api/attendance/check-out`, `GET /api/attendance`, `GET /api/attendance/export`, `GET/POST /api/leaves`, `PATCH /api/leaves/:id`, `GET/POST /api/wfh`, `PATCH /api/wfh/:id` |
| **Recruitment** | `GET /api/recruitment`, `POST /api/recruitment/jobs`, `PATCH /api/recruitment/jobs/:id`, `POST /api/recruitment/candidates`, `PATCH /api/recruitment/candidates/:id` |
| **Expenses & Performance** | `GET/POST /api/expenses`, `PATCH /api/expenses/:id`, `GET/POST /api/performance`, `PATCH /api/performance/:id` |
| **Engagement, Assets & Helpdesk** | `GET /api/engagement`, `POST /api/engagement/kudos`, `POST /api/engagement/polls`, `POST /api/engagement/polls/:id/vote`, `GET/POST /api/assets`, `PATCH /api/assets/:id`, `GET/POST /api/helpdesk`, `PATCH /api/helpdesk/:id` |
| **Admin Console (`ADMIN` only)** | `POST /api/admin/employees/verify-fields`, `POST /api/admin/employees`, `PUT /api/admin/employees/:id`, `PUT /api/admin/employees/:id/tax-profile`, `GET/PUT /api/admin/employees/:id/password`, `DELETE /api/admin/employees/:id`, `PUT /api/admin/settings`, `POST/DELETE /api/admin/announcements`, `POST/PUT/DELETE /api/admin/departments`, `PUT /api/admin/leave-policies/:level`, `POST/DELETE /api/admin/branches`, `POST/DELETE /api/admin/holidays` |

---

## Project Structure

```text
├── server.ts                          # Express API server, auth/RBAC middleware, & Vite dev mount
├── server/
│   ├── db.ts                          # Multi-tenant JSON persistence (data/myhr-db.json) & AES-256-GCM vault
│   ├── email.ts                       # Nodemailer SMTP delivery + workspace outbox logger
│   └── payrollTaxEngine.ts            # India FY salary slip & Old/New tax regime calculation engine
├── src/
│   ├── App.tsx                        # Main portal shell, RBAC & mobile nav filtering, session state
│   ├── types.ts                       # Shared TypeScript interfaces across client & server
│   ├── index.css                      # Tailwind CSS v4 entry & mobile overflow safeguards
│   ├── lib/
│   │   ├── api.ts                     # Typed API client wrapper
│   │   ├── companyLogo.ts             # Client-side logo validation & canvas image resizer
│   │   └── payslipPdf.ts              # jsPDF generator for Salary Slips & Tax Computation sheets
│   └── components/
│       ├── LandingPage.tsx            # Public workspace showcase & onboarding entry
│       ├── PortalLogin.tsx            # First-run setup, company registration & login
│       ├── DashboardHome.tsx          # Home dashboard, quick actions & responsive KPI icon bar
│       ├── GeofenceWidget.tsx         # Futuristic GPS perimeter check-in/out HUD
│       ├── MyProfileAndPayroll.tsx    # Shared profile editor, photo upload, salary & tax tabs
│       ├── SalarySlipStatementView.tsx# Payslip breakdown & Income Tax Computation sheet UI
│       ├── AttendanceAndRequests.tsx  # Calendar/cards attendance, leaves, WFH & Excel export
│       ├── DirectoryAndStructure.tsx  # Employee directory, org chart, branches & holidays
│       ├── OperationsSuite.tsx        # Recruitment, Expenses & Performance (OKRs)
│       ├── WorkplaceSuite.tsx         # Engagement, Assets (HR/Admin) & Helpdesk
│       ├── CompanyDetailsView.tsx     # Company profile viewer & Admin logo upload/URL editor
│       ├── AdminConsole.tsx           # Full Admin Control Center
│       ├── AdminTaxPayrollModal.tsx   # Per-employee payslip variables & tax regime overrides
│       ├── BankNameCombobox.tsx       # Searchable Indian bank selector
│       ├── EmployeeAvatar.tsx         # Avatar renderer with initials fallback
│       ├── WorkAnniversaryModal.tsx   # Same-day work anniversary celebration dialog
│       └── BrandLogo.tsx              # Default MyHr emblem & wordmark
├── .env.example                       # Optional environment variable template
└── package.json                       # Scripts & dependencies
```
