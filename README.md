# Mechanical Tools Rental — Billing & Management Application

Full-stack web application built with **React (Vite + TypeScript + Tailwind CSS)**, **NestJS**, and **MongoDB**.

## Project Structure

```text
proj2/
├── backend/                  # NestJS + Mongoose REST API
│   ├── .env                  # Backend environment configuration (no hardcoded values)
│   ├── .env.example
│   ├── src/
│   │   ├── config/           # Environment configuration loader
│   │   ├── common/           # Enums & rental day calculation utilities
│   │   ├── tools/            # Tool catalog & inventory stock management
│   │   └── bills/            # Billing, staggered returns, Cash/UPI payments & closure
│   └── test/                 # Unit & end-to-end workflow tests
└── frontend/                 # React + Vite + TypeScript UI
    ├── .env                  # Frontend environment configuration
    ├── .env.example
    └── src/
        ├── config/           # Vite env loader
        ├── services/         # Typed API client
        ├── utils/            # Rental duration calculator & formatters
        ├── components/       # Layout, StatusBadge, QuickAddToolModal, UpdateBillModal
        └── pages/            # Dashboard, New Rental Bill, Bills & Returns, Tools Inventory
```

## Key Features Implemented

- **New Rental Bill (`OPEN`)**:
  - Captures Customer Name, Address, Mobile Number (10 digits only), ID Card Type (`Aadhaar`, `Driving License`, `Voter ID`), optional ID Number, Tool Name(s), Quantity (default `1`), modifiable Date & Time (defaulting to current date & time), and auto-generated/editable Bill No.
  - Snapshots tool daily rates on the bill.
- **Automatic Collection Initialization**:
  - On backend startup, missing MongoDB collections (`tools`, `bills`, `counters`) and indexes are created automatically with zero default/dummy data.
- **Rental Day & Grace-Hour Billing Rule**:
  - Configurable via `.env` (`BASE_DAY_HOURS=24`, `GRACE_HOURS=2`, `MIN_RENTAL_DAYS=1`).
  - Default rule: 1 to 26 hours (`24+2`) = **1 day**, >26 to 50 hours (`48+2`) = **2 days**, >50 to 74 hours = **3 days**, etc.
- **Search & Update Bill**:
  - Search by **Bill No**, **Customer Name**, or **Mobile Number**.
  - Clicking **Update Bill** shows when products were taken, elapsed duration & billed days (with modifiable return date/time), all products under the bill, and live calculated bill amounts.
- **Bill Closure, Partial Bills & Staggered Multi-Item Returns**:
  - **Full return & payment**: Clicking **Close Bill** lets the user select **Cash** or **UPI** and enter the **Amount Collected**.
    - `Collected == Bill Amount` → **`CLOSED`**
    - `Collected < Bill Amount` (including ₹0 pay-later) → **`PARTIAL`** (balance tracked for later settlement)
  - **Staggered item-by-item returns**: Customers who rent multiple tools can return 1 tool on Day 1 (paying only for that tool via Cash/UPI), another on Day 2, and the rest later. Returned items freeze their exact day count and restore inventory stock immediately, while remaining items stay **`OPEN`** until returned.
  - **Pay Later Settlement**: Returning customers on `PARTIAL` bills can pay remaining balances at any time; once paid in full, the bill automatically transitions to **`CLOSED`**.

## Setup & Running Locally

### 1. Prerequisites
- Node.js 20+
- MongoDB running locally (or MongoDB Atlas URI in `backend/.env`)

### 2. Backend (`backend/`)
```bash
cd backend
cp .env.example .env   # adjust MONGODB_URI, PORT, or rental rules if needed
npm install
npm run start:dev
```

### 3. Frontend (`frontend/`)
```bash
cd frontend
cp .env.example .env   # adjust VITE_API_BASE_URL if needed
npm install
npm run dev
```

### 4. Backend Tests
```bash
cd backend
npm test
```
