# 🏛️ SUBook - Event and Venue Booking System

<p align="center">
  A centralized platform for university venue booking and campus event management.
</p>


## 1. 📌 Project Overview

A web-based platform that simplifies university facility booking and event management by connecting students, club representatives, and MPP administrators.

**Objectives:**
- Simplify venue booking procedures.
- Centralize booking and event management.
- Improve administrative efficiency.
- Enhance user experience.

## 2. 👥 User Roles

```mermaid
flowchart TD
    A["🏛️ SUB Booking System"]
    A --> B["👤 Personal User"]
    A --> C["🏢 Club Representative"]
    A --> D["🛡️ MPP Administrator"]

    B --> B1["Browse & Book Venues"]
    B --> B2["Make Payments"]

    C --> C1["Manage Club Bookings"]
    C --> C2["Organize Events"]

    D --> D1["Manage Venues"]
    D --> D2["Approve Applications"]
    D --> D3["View Reports"]
```

## 3. 🚀 Main Features

| Module | Key Features |
|---|---|
| 🔐 Authentication | Google SSO, role-based access |
| 🏟️ Venue Management | Venue listing and availability |
| 📅 Booking Management | Applications, calendar, approvals |
| 💳 Payment Management | HitPay, transactions, refunds |
| 🎉 Event Management | Club event creation and scheduling |
| 🤖 AI Features | OCR scanning, recommendation chatbot |
| 📊 Admin Dashboard | Analytics and report generation |

## 4. 🗄️ Database Tables

The system uses **Supabase (PostgreSQL)** with 13 tables organised into six domains.

### 4.1 👤 Accounts & Roles

| Table | Purpose | Key Columns | Relationships |
|---|---|---|---|
| `profiles` | Extends `auth.users` with application-specific profile data | `profile_id` (PK, FK → `auth.users.id`), `google_id`, `full_name`, `email`, `matric_no`, `phone_no`, `role`, `avatar_url`, `hide_google_pic` | 1-to-1 with `auth.users` |
| `role_assignments` | Pre-assigns elevated roles to specific emails before sign-up | `email` (PK), `assigned_role` (`mpp_admin` / `club_representative`), `created_at` | Standalone lookup table |
| `clubs` | Registered clubs / societies | `club_id` (PK), `club_name` (unique), `representative_id` (FK → `profiles`) | 1-to-1 with its representative |

### 4.2 🏟️ Venues & Bookings

| Table | Purpose | Key Columns | Relationships |
|---|---|---|---|
| `venues` | Venue catalogue with pricing and capacity | `venue_id` (PK), `venue_name`, `capacity`, `hourly_rate`, `hourly_deposit`, `daily_rate`, `daily_deposit`, `is_shared`, `max_concurrent_bookings`, `venue_status` | — |
| `bookings` | Core booking records through the full lifecycle | `booking_id` (PK), `profile_id` (FK → `profiles`), `club_id` (FK → `clubs`), `venue_id` (FK → `venues`), `event_name`, `purpose`, `start_time`, `end_time`, `booking_type`, `status`, `quoted_rate`, `quoted_deposit`, `booking_ref` (unique), `payment_exempt` | See status values below |
| `booking_history` | Audit trail of every status change | `history_id` (PK), `booking_id` (FK → `bookings`), `previous_status`, `new_status`, `remarks`, `changed_at` | Records each transition |
| `venue_blocks` | Admin-blocked time slots that prevent booking | `block_id` (PK), `venue_id` (FK → `venues`), `start_time`, `end_time`, `reason`, `blocked_by` (FK → `profiles`), `reopened_at`, `reopened_by` | Rows with `reopened_at IS NULL` are open blocks |

**Booking status values:** `pending_approval`, `approved_awaiting_payment`, `payment_submitted`, `confirmed`, `rejected`, `cancelled`, `expired`, `refunded`.

**Booking type values:** `hourly`, `daily`.

**Venue status values:** `available`, `unavailable`, `maintenance`.

### 4.3 💳 Payments

| Table | Purpose | Key Columns | Relationships |
|---|---|---|---|
| `payments` | Payment records per booking (including refunds) | `payment_id` (PK), `booking_id` (FK → `bookings`), `amount`, `payment_method`, `payment_status`, `transaction_reference` (unique), `payment_proof_url`, `verified_at`, `payment_date` | Multiple rows per booking allowed (original + refund) |

**Payment status values:** `pending`, `submitted`, `verified`, `failed`, `refunded`.

### 4.4 🎉 Events

| Table | Purpose | Key Columns | Relationships |
|---|---|---|---|
| `events` | Club-organised campus events with optional registration links | `event_id` (PK), `club_id` (FK → `clubs`), `created_by` (FK → `profiles`), `event_name`, `description`, `category`, `event_date`, `end_date`, `start_time`, `end_time`, `location`, `poster_url`, `registration_link`, `registration_close_date`, `contact_email`, `activity_status` | Maintained by club representatives |

**Event category values:** `Leadership`, `Award`, `Career`, `Academic`, `Volunteer`, `Cultural`, `Sustainability`, `Entrepreneurship`, `Sport`, `Donation`, `Innovation`.

**Event activity status:** `Upcoming`, `Ongoing`, `Past`, `Cancelled`.

### 4.5 🤖 AI & Notifications

| Table | Purpose | Key Columns | Relationships |
|---|---|---|---|
| `notifications` | In-app notifications (also trigger email via webhook) | `notification_id` (PK), `profile_id` (FK → `profiles`), `booking_id` (FK → `bookings`, nullable), `title`, `message`, `is_read`, `created_at` | Sent to a specific user |
| `ocr_verifications` | MPP verification of uploaded approval letters | `id` (PK), `booking_id` (unique FK → `bookings`), `verified_by` (FK → `profiles`), `status`, `remarks`, `extracted`, `mismatches`, `created_at`, `updated_at` | One verification per booking |

**OCR verification status values:** `matched`, `mismatch`, `unreadable`, `skipped`.

### 4.6 🧾 Audit & Logging

| Table | Purpose | Key Columns | Relationships |
|---|---|---|---|
| `audit_logs` | Admin action log (approvals, rejections, refunds, etc.) | `id` (PK), `user_id` (FK → `profiles`), `action`, `details` (JSON), `created_at` | Tracks all privileged operations |

### 4.7 🔗 Entity Relationships

```mermaid
erDiagram
    profiles ||--o{ bookings : "creates"
    profiles ||--o{ events : "created_by"
    profiles ||--o{ notifications : "receives"
    profiles ||--o{ audit_logs : "performs"
    clubs ||--|| profiles : "represented by"
    clubs ||--o{ bookings : "for"
    clubs ||--o{ events : "organises"
    venues ||--o{ bookings : "booked in"
    venues ||--o{ venue_blocks : "blocked"
    bookings ||--o{ payments : "has"
    bookings ||--o{ booking_history : "tracks"
    bookings ||--o{ notifications : "about"
    bookings ||--|| ocr_verifications : "verified via"
    profiles ||--o{ venue_blocks : "blocked_by"
```

## 5. 🛠️ Technology Stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=react,vite,nodejs,supabase,vercel,github" />
</p>

| Technology | Purpose |
|---|---|
| React.js + Vite | Frontend development |
| Node.js | Backend development |
| Supabase | Database, authentication, storage |
| Vercel | Application deployment |
| GitHub | Version control and collaboration |
| HitPay | Online payment processing |

## 6. 🏗️ System Architecture

```mermaid
flowchart TD
    U["👥 Users"] --> F["React.js + Vite"]
    F <--> B["Node.js Backend"]
    B <--> S[("Supabase")]

    S --> DB[("PostgreSQL<br/>13 tables")]
    S --> A["Authentication<br/>(profiles, role_assignments)"]
    S --> ST["File Storage<br/>(posters, proof, letters)"]

    DB --> DOM1["Accounts & Roles"]
    DB --> DOM2["Venues & Bookings"]
    DB --> DOM3["Payments & Events"]
    DB --> DOM4["AI & Notifications"]
    DB --> DOM5["Audit Logging"]

    B <--> H["HitPay"]

    G["GitHub"] -.-> V["Vercel Deployment"]
    F -.-> V
```

## 👨‍💻 Project Team

| Member | Role | Main Responsibility |
|---|---|---|
| Chia Thung Thung | Frontend Developer & UI/UX Designer | UI design, responsive pages, dashboards |
| Ung Yii Jia | Project Manager | Agile management, documentation, AI modules |
| Wong Ya Jing | Backend Developer | Backend, Supabase, HitPay integration |
| Yeoh Huey Ting | System Analyst, QA & MPP Admin Lead | MPP requirements, testing, admin operations |

---

<p align="center">
  **Making University Facility Booking Simpler.**
</p>
