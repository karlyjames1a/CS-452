# Bom Voyage — travel planner

Turn inspiration into your next adventure. The name pairs 봄 (bom, “spring”) with “bon voyage.” Keep the clean green interface; Korea is the first destination, with global expansion planned.

First runnable milestone: a clean responsive interface with username entry, sample Jeonju discovery and details, category/text filtering, wishlist, multiple trips, and a deterministic itinerary preview with explicit saving.

Database migrations, demo catalog seed, and authorization checks are now available. Follow [the Supabase setup instructions](supabase/README.md). The frontend still uses browser storage until the connection work is implemented.

## Run locally

Use Node 22.14 or newer and npm:

```sh
cd FinalProject
npm install
npm run dev
```

Open http://localhost:3000. No environment variables or provider accounts are required for this milestone.

```sh
npm test
npm run typecheck
npm run build
npm start
```

After `npm run build`, `npm run test:e2e` checks the collection/planning flow and mobile layout in an installed Google Chrome browser. It starts the production server on port 3002 automatically.

## What works

- Type a display username with no password. The browser remembers the demo profile.
- Browse six clearly labeled sample places; inspect details and open Kakao Map links.
- Save/unsave wishlist places independently of trips; repeated trip additions are idempotent.
- Create and delete Jeonju trips; configure 1–14 days, optional start date, and pace. End dates are computed inclusively.
- Generate a basic preview; explicitly save it; remove scheduled stops while retaining their selections and unscheduled reasons.
- Planning changes mark saved schedules for review. Removing a scheduled trip selection asks for confirmation.

## Limits of this milestone

This is a browser-only prototype, not the completed connected application described in `spec.md`. Collections are stored in localStorage, not Supabase. They survive refreshes but do not sync across browsers or devices. A typed username does not grant access to another browser's data. Clearing storage removes the demo profile. Do not store sensitive information in this prototype.

No external API calls occur. AI, live Naver discovery, verified map matching, route data, transport selection, shared trips/invitations, full schedule editing, frontend authentication/database integration and server revision checks are not implemented yet. Database RLS is provided by the migrations. `.env.example` reserves future configuration names; none are active. No credentials were copied from Data-Pipeline.

Places, descriptions, and coordinates are sample data, not retrieved Korean blog recommendations. Decorative place panels are typography, not provider photos. The only map integration is an external map link.

The scheduler uses selected places in collection order and packs them into consecutive days beginning at 09:00. Chill/Balanced/Packed allow 360/450/540 minutes respectively, including 30/20/10-minute buffers and a fixed 20-minute placeholder walking leg between visits. These legs are illustrative and do not establish route feasibility. Place visit defaults are listed in `lib/planner.ts`. Opening hours remain unverified. No driving/transit availability is claimed.

Naver Blog Search's eventual integration uses available titles/snippets, not guaranteed full article content; full-page ingestion remains deferred.

## Vercel

Import the containing repository, select `FinalProject` as Root Directory and Next.js as framework, then use `npm run build`. This milestone needs no secrets and does not provision or deploy resources automatically. A public deployment permits anyone to enter their own browser-local demo profile.

## Work record

- 2026-11-28: scaffolded Next.js/TypeScript; implemented initial discovery, collections, trip settings, basic scheduling, responsive styles, and scheduler regression tests. Connected services and shared authorization remain future milestones. Actual hours should be recorded by the project owner.

- 2026-11-29: added transactional schema and invitation migrations, explicit grants and RLS, Jeonju demo seed, dashboard setup instructions, and authorization regression SQL. Both migrations, seed idempotency, and authorization checks passed in temporary PGlite PostgreSQL with Auth stubs. No hosted database changes were made.
