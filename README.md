# Gym System

**PulseDesk Gym OS** is a local-first management application for a single-branch gym. It brings member records, membership plans, front-desk payments, renewal history, and attendance into one Arabic/English interface backed by a local SQLite database.

This repository contains the current React/TypeScript application, replacing the earlier Python gym system. It is a working local application and an engineering portfolio project; it is not a hosted service.

## Implemented workflows

| Area | Behavior |
| --- | --- |
| First-run setup | Configure gym details, create owner and receptionist accounts, and choose starter plans. Optional generated demo records support walkthroughs. |
| Member desk | Create, search, edit, and archive members; track membership dates and active, expiring, overdue, or archived status. |
| Plan catalog | Owner-managed plan durations, pricing, and availability, with Standard, Silver, Golden, and Diamond starter tiers. |
| Payments and renewals | Record manual payments, generate printable receipts, and renew a member from a chosen start date using the selected plan duration. |
| Attendance | Print member QR cards, scan using the camera, or check in manually. Expired memberships require an override reason; archived members are blocked. |
| Data handoff | Preview and commit `.xlsx` member imports; export members, payments, and attendance as CSV. Import/export and plan management require the owner role. |
| Owner overview | Display active/expiring/overdue counts, today's payment totals and attendance, and recent activity. |
| Local operation | Serve the built interface and API from one process, store records in SQLite, and copy a daily backup to a local folder. |

## Architecture

```text
Browser: React 19 + TypeScript + Vite
                 |
                 | same-origin /api requests and session cookie
                 v
Express 4 API --> Prisma 6 --> SQLite file
                 |
                 +--> ExcelJS import / CSV export / local backup
```

The application targets a front-desk PC rather than a distributed deployment. SQLite keeps setup small and stores gym records on site. Prisma models the relationships between staff, sessions, members, plans, payments, renewals, and check-ins. The API applies role checks and membership status rules; the React client supplies Arabic/English layouts, receipt printing, QR cards, and the camera workflow.

## Run locally

Requirements: **Node.js 22 or later**, npm, and a browser. Run commands from the repository root.

```sh
npm ci
```

Copy `.env.example` to `.env` using your shell:

```powershell
# PowerShell
Copy-Item .env.example .env
```

```sh
# macOS / Linux
cp .env.example .env
```

```sh
npm run build
npm start
```

Open [http://localhost:4100](http://localhost:4100). Startup initializes a fresh SQLite database. The first-run wizard asks you to create your own owner and receptionist passwords; this repository ships no initialized accounts or database. Select **Load demo data** only for a walkthrough with generated sample member records.

For development:

```sh
npm run dev
```

Vite runs at `http://localhost:5173` and proxies `/api` to `http://localhost:4100`. If you change the API port, set `VITE_API_URL` to match before launching development.

## Configuration and data

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `file:./prisma/data/gym.db` | SQLite file, resolved relative to the repository root. |
| `PORT` | `4100` | API and built application port. |
| `HOST` | `127.0.0.1` | Listen on the local PC. Use `0.0.0.0` for an intentional LAN setup. |
| `BACKUP_DIR` | `./backups` | Local backup destination. |
| `VITE_API_URL` | `http://localhost:4100` | Development proxy target. |

The database and backups are created locally and excluded from version control. The setup wizard is the seed mechanism; there is no separate seed command. `npm run db:push` derives SQL from `prisma/schema.prisma` using Prisma's schema diff and applies it to the configured SQLite file. There is no migration history; review schema changes and keep a database backup before upgrading an existing installation. Stop the server before restoring a saved SQLite copy.

The sample names and phone values in `src/server/demo.ts` are generated walkthrough fixtures, not a production export. No real member records, spreadsheets, credentials, or local backups are included.

## Verification

```sh
npm run check
npm run build
npm run test:smoke
```

The smoke test starts the built API on an available local port with a newly created temporary SQLite database. It exercises initial setup, session login/logout, owner/receptionist access boundaries, member creation, payments, renewals, expired and archived check-in rules, Excel import, CSV export, the summary endpoint, and serving the built client. It removes its temporary data on exit and does not use an installed gym's database. GitHub Actions runs the same checks on Node.js 22.

## Source guide

| Path | Responsibility |
| --- | --- |
| `src/client/App.tsx` | Setup/login, dashboards, member and plan desks, import/export, QR and receipt UI. |
| `src/client/lib/` | API client, shared UI types, and translations. |
| `src/server/index.ts` | HTTP endpoints, staff sessions, authorization, and business workflows. |
| `src/server/demo.ts` | Initial setup and optional generated demo records. |
| `src/server/utils.ts` | Membership status, password hashing, CSV formatting, and backups. |
| `prisma/schema.prisma` | Database schema. |
| `scripts/db-init.mjs` | Standalone SQLite schema initialization. |
| `scripts/smoke-test.mjs` | Isolated API integration checks. |
| `docs/` | Feature sheet, import checklist, and pilot installation checklist. |

## Current scope and tradeoffs

- One gym branch and staff accounts; no member portal, multi-branch sync, trainer scheduling, or workout programming.
- Payments are entered by staff. There is no online payment gateway or accounting integration.
- The backup routine makes one file copy per calendar day. It is not a tested disaster recovery or live SQLite snapshot system.
- A browser camera generally requires localhost or HTTPS. Manual check-in remains available for LAN deployments without HTTPS.
- TypeScript checking, build checks, and API integration smoke tests are included. Automated browser, load, and restore tests are not included.
- The API is designed for local/pilot use. Public internet hosting would require additional deployment, validation, and operational work.

Third-party packages retain their own licenses. This repository does not introduce a new project-wide license.
