# ProjTrack — Student Project Lifecycle Management System

A centralised web platform managing the full lifecycle of academic student projects—from team formation and proposal submission to supervisor assignment, milestone tracking, versioned deliverables, weighted evaluation, viva scheduling, and audit reporting.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4
- **Backend**: Node.js + Express REST API (`server.ts`, `src/routes/*`)
- **Database**: Managed PostgreSQL (Cloud SQL) via Drizzle ORM (`src/db/schema.ts`)
- **Authentication**: Firebase Authentication (Google Sign-In) with server-side ID token verification (`firebase-admin`) and PostgreSQL RBAC (`student`, `supervisor`, `admin`)
- **File Uploads**: Multer disk storage (`uploads/`) with allow-list validation, 10 MB size limit, per-milestone versioning, and private RBAC-enforced downloads

## Business Rules Enforced

1. **Role-Based Access Control (RBAC)**: Every restricted API route verifies the caller's role in PostgreSQL and returns `HTTP 403` when unauthorized.
2. **Proposal Lifecycle & Resubmission**: `draft -> submitted -> under_review -> approved / rejected`, preserving all revision history on the same project record.
3. **Supervisor Assignment**: Restricted to `admin` and permitted only after the project proposal reaches `approved` status.
4. **Milestones & Progress**: Initialized from configurable templates (`Requirements Analysis` through `Final Presentation`), with automatic overdue flagging and `completion % = completed / total`. Only the assigned supervisor or an admin can mark milestones complete or request revisions.
5. **Viva Scheduling**: Restricted to `admin` and gated until 100% of core milestones are marked complete. Schedules automatically notify team members and the assigned supervisor.
6. **Weighted Evaluation**: Criteria weights must sum to exactly `100%` (default: Problem Understanding 10%, Requirements 10%, Design 15%, Implementation 25%, Testing 15%, Documentation 10%, Presentation 15%). Only the assigned supervisor or an admin can submit scores.
