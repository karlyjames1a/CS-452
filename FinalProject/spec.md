# Korea Travel Planner — Core Specification

Status: Draft for review and implementation handoff. No cloud resources have been configured by this document.

### Implementation kickoff decisions — November 28, 2026

- Begin with a clean, simple, responsive design: light background, dark text, one muted accent color, generous spacing, and minimal decoration. Further UI ideas may follow.
- Prototype entry accepts a username without a password. Initial implementation uses browser-local data; it is not verified authentication. Browser-bound identity is the current implementation assumption, pending explicit confirmation about cross-device profile recovery. Supabase authentication, private shared data, and invitations below remain connected-milestone requirements, not capabilities of the local prototype.
- Clearly labeled travel estimates are acceptable when free provider routing is unavailable.
- Adding a start date to a numbered-day trip calculates the end date from its existing day count.
- Manually removed itinerary stops remain selected and appear as unscheduled with reason “Removed from schedule.”
- Live AI cost has been discussed but a spending limit has not been approved. The initial scheduler makes no model requests.
- Stack and editing defaults were explained; the user authorized beginning implementation. Next.js/TypeScript and an explicitly saved preview are the starting implementation choices.

## 1. Purpose and scope

Build a class-project web application that helps travelers discover places in Korean cities through Korean blog recommendations, collect places, and organize selected places into a practical itinerary.

The project is evaluated by time invested; finishing every feature is not required. Implement in usable milestones. Korea is the initial supported country, while the data model and provider interfaces should allow other countries later.

### Confirmed product decisions

- English interface with Korean, romanized, and English place names.
- Place-first discovery with short summaries and links to source blogs.
- Recommendations do not need to be popular places. Describe provenance as “Found in Korean blogs,” without claiming bloggers are verified locals.
- Private personal wishlist, independent of trips.
- Each trip is a visit to one city. Users may have multiple trips to the same city.
- Shared trips with one owner and additional editors; invitations use usernames.
- Trips may be created without dates. Itineraries can use actual dates or numbered days.
- One pace setting for the whole trip: Chill, Balanced, or Packed.
- Multiple enabled transportation modes: walking, public transit, and driving. Driving requires explicit selection.
- AI organizes only selected places. Additional recommendations remain separate until selected.
- Supabase provides database and authentication. Vercel hosts frontend and backend endpoints.
- An existing OpenAI API key is available, but its usage budget is unresolved.
- Visual styling will be specified later.

### Draft implementation defaults

These are proposed choices, not additional user-confirmed requirements: Next.js with TypeScript, email/password authentication, UUID application IDs, one current itinerary per trip, an in-app invitation inbox, editable schedules, and explicit saving of a generated itinerary preview.

### Budget

Use free hosting/database allowances and avoid paid add-ons or required custom domains. Do not assume an API key includes free requests. Before enabling live AI calls, resolve whether existing credits or a small explicitly approved usage allowance are available. Until then, provide fixture-based AI previews or a clearly labeled basic scheduler that does not call a model.

Provider quotas and access must be checked during implementation. Quota exhaustion must preserve saved data and produce an actionable message; it must not silently upgrade a plan or switch to a paid service.

## 2. Main user flow

1. Create an account and choose a unique username, or sign in.
2. Search for a city, such as Jeonju.
3. Retrieve Korean blog search results and identify candidate places from available result text.
4. Match candidate names to map listings in the selected city.
5. Show place cards with short summaries, name variants, category, location information, and source links.
6. Save a place to the private wishlist or directly to a city trip.
7. Create a trip, optionally invite editors, and collect selected places.
8. Supply dates or day count, trip pace, enabled transportation modes, and optional planning preferences.
9. Generate and review an itinerary, including travel legs and any unscheduled places.
10. Save and adjust the itinerary. Attaching dates later assigns consecutive dates to numbered days.

## 3. Functional requirements

### Accounts and invitations

- Use Supabase Auth for credentials and sessions; do not store passwords in application tables.
- Draft login method: email/password. Username is the public identifier for invitations, not an alternative credential in the first version.
- Usernames are unique without regard to capitalization. Proposed format: 3–30 ASCII letters, digits, and underscores; validate on both server and database.
- Owners invite an existing account by exact username through an authenticated endpoint. Do not expose user email addresses or a public account directory.
- Invitees see pending invitations in the app and may accept or decline. Pending invitations confer no trip access.
- Owners may revoke pending invitations and remove editors. Editors may leave a trip. Ownership transfer is deferred; an owner must delete the trip rather than leave it ownerless.
- Duplicate pending invitations and invitations to existing members are rejected without creating extra rows.

### Discovery and place details

- Search is scoped to a selected city. Resolve ambiguous city names before querying providers.
- A place card shows available local name, romanization, English name, short English summary, category, city, source links, and save/add actions.
- A detail view includes address, map position, source context, and provider map link where available.
- A photo is optional and must have a permitted source. Use a placeholder when unavailable; do not assume blog thumbnails or images can be copied.
- Summaries should explain what a place is and its potential appeal using available evidence. Distinguish a generated summary from a quoted source; do not invent facilities, prices, opening hours, or accessibility details.
- Missing name translations remain absent or are labeled as generated. Preserve provider/source names. Romanization and English translation are separate fields.
- One place may have multiple blog sources, and one blog may mention multiple places.
- Do not create duplicate cards for the same provider listing. Keep branch locations separate.
- Ambiguous map matches require a user choice; unresolved places may be saved but cannot be routed until coordinates are confirmed.

### Wishlist and trip collection

- A wishlist belongs to one user and is private.
- Adding a wishlist place to a trip does not remove it from the wishlist.
- Places can be added directly to trips and may belong to multiple trips.
- Repeated saves are idempotent; each user/place and trip/place pair is unique.
- A trip requires a title and city. Dates are optional; when present, require both dates and end date on or after start date.
- Owners and editors may edit trip planning inputs and selected places, generate itineraries, and change the schedule.
- Only owners manage membership and delete trips.
- Removing a trip place that is already scheduled requires an explicit UI confirmation and removes its itinerary stops in the same transaction.
- Deleting a trip removes its membership, invitations, selections, and itinerary data, while preserving shared place records and personal wishlist entries.

### Planning inputs

| Input | Behavior |
| --- | --- |
| Selected places | At least one required; only confirmed coordinates enter route planning. |
| Dates or day count | Required for generation; dates determine inclusive day count when present. |
| Pace | One value for the entire trip: Chill, Balanced, Packed; default Balanced. |
| Transportation | User selects one or more of walking, public transit, driving; default walking + public transit. |
| Daily start/end | Proposed defaults 09:00–18:00 in the city timezone; editable trip-wide. |
| Accommodation/start location | Optional; otherwise state that the first stop is the starting point. |
| Visit duration | Suggested per place, editable for this trip. |

Pace affects scheduling density, breaks, and buffers. Put its numeric defaults in configuration and document them; do not let the model redefine the meaning on every request. Overnight daily windows and per-day pace overrides are outside the initial scope.

### Itinerary generation and editing

- Produce ordered stops grouped by day with start time, visit duration, travel mode, and travel minutes from the previous stop.
- Use supplied places, coordinates, routing data, time window, and durations. The model must not manufacture coordinates, route times, or opening hours.
- Use provider travel times where supported; clearly label approximate estimates and unavailable values. Unknown time is null, never zero.
- A selected mode may be unavailable from the configured provider. Explain the gap and allow another enabled mode or an explicitly labeled approximate plan.
- Walking/public-transit combinations may include transfers. Show the main mode and walking components when supplied by the provider.
- OpenAI returns structured output with selected place IDs. Validate IDs, day bounds, durations, ordering, time arithmetic, enabled modes, and duplicate stops on the server.
- Default to one visit per selected place. Every selected place must either be scheduled or listed as unscheduled with a reason.
- If the places cannot fit, report the conflict and suggest increasing days, changing hours, or reducing places. Do not silently omit places or extend the daily window.
- Suggestions for additional places appear separately; they enter planning only after an explicit add action.
- Generate a preview before replacing an existing saved schedule. A failed or invalid generation preserves the existing itinerary.
- Draft editing scope: move stops between days, reorder, change duration/start time, and remove stops from the schedule without removing them from trip selections. Recalculate affected legs and flag overlaps.
- Date changes, selected-place changes, and planning-input changes mark the saved schedule as needing review; do not silently overwrite it.
- Undated schedules use Day 1, Day 2, etc. Assigning a start date populates consecutive dates and triggers review of date-sensitive information.
- Opening-day checks require reliable opening-hours data and actual dates. Otherwise display “Opening hours not verified.”
- Save itineraries transactionally. Use a revision check to reject conflicting shared edits and ask the user to reload; realtime collaboration is deferred.

## 4. Architecture and integrations

### Proposed application structure

- Next.js/TypeScript frontend and backend route handlers deployed to Vercel.
- Supabase Postgres and Auth; version-controlled SQL migrations, seed data, and authorization policies.
- Server-side Naver Blog Search, map/place resolution, routing, and AI integrations behind provider interfaces.
- Browser map SDK only where required; restrict browser map keys by domain according to provider requirements.
- Keep searches/generations bounded and use short request timeouts. Do not require long-running workers for the first version.
- Keep request state and persistent data outside Vercel function memory/filesystem. Avoid architecture that assumes a continuously running server.

### Provider boundaries

| Capability | Intended provider | Implementation condition |
| --- | --- | --- |
| Blog discovery | Naver Blog Search | Search metadata/snippets, not guaranteed full article content. |
| Candidate extraction | Deterministic parsing and/or model | Extract only evidence-supported candidate names; retain source association. |
| Place matching and map | Kakao candidate | Verify account access, map SDK terms, coordinates, and free allowances. |
| Travel times/routes | Kakao or another verified free-access provider | Validate walking, transit, and driving separately; do not assume one API supports everything. |
| Itinerary organization | OpenAI | Server-side only; budget must be resolved before live calls. |

Naver's documented blog response includes result text and metadata rather than a structured list of all places in an article. Initial discovery therefore uses available titles/snippets; full-page extraction is deferred pending technical and usage-permission review. This limitation must appear in the implementation README. [Naver Blog Search](https://developers.naver.com/docs/serviceapi/search/blog/blog.md)

Kakao documents Local place searches, map routing, and separate Mobility directions products. Treat access, pricing, and mode coverage as integration checkpoints rather than guaranteed capabilities. [Kakao Local](https://developers.kakao.com/docs/en/local/dev-guide), [Kakao Map routing](https://developers.kakao.com/docs/en/kakaomap/rest-api), [Kakao Mobility directions](https://developers.kakaomobility.com/en/guide/navi-api/start)

Use app-owned IDs alongside provider identifiers. Isolate country/provider behavior so another provider can later implement the same search, resolve, and route interfaces. Store city timezones and use country codes. Do not hard-code Korea into shared table names.

## 5. Proposed database model

Use UUID primary keys for application entities, `timestamptz` audit timestamps, `text` names/addresses, `date` calendar dates, `time` local schedule times, integer positions/durations, and numeric latitude/longitude. `profiles.id` references `auth.users.id`. Naming below is the implementation target unless a migration constraint requires adjustment.

| Table | Main fields and purpose |
| --- | --- |
| `profiles` | `id`, `username`, `username_normalized`, timestamps. Normalized username unique; no public email field. |
| `countries` | `id`, `code` (unique), `name_en`, `name_local`. |
| `cities` | `id`, `country_id`, `name_local`, `name_romanized`, `name_en`, `timezone`; optional center coordinates. |
| `categories` | `id`, unique `slug`, `name_en`. One primary category per place initially. |
| `locations` | `id`, `city_id`, `category_id`, three name fields, `summary_en`, summary provenance, address, coordinates, `resolution_status`, timestamps. Nullable unknown values. |
| `location_provider_refs` | `id`, `location_id`, `provider`, `provider_place_id`, `provider_url`; unique provider/place pair. |
| `blog_sources` | `id`, provider, source URL, title, available snippet/author/published date, fetched time; unique source URL. Store provider content only as permitted. |
| `location_sources` | `location_id`, `blog_source_id`, supporting excerpt where permitted, match status. Unique location/source pair. |
| `wishlist_items` | `id`, `user_id`, `location_id`, optional private note, created time. Unique user/location pair. |
| `trips` | `id`, `owner_id`, `city_id`, title, optional start/end dates, optional day count, pace, enabled modes, daily window, optional starting location, `revision`, timestamps. |
| `trip_members` | `trip_id`, `user_id`, role, joined time. Unique trip/user pair; additional members are editors. Owner is authoritative in `trips.owner_id` and is not duplicated here. |
| `trip_invitations` | `id`, `trip_id`, inviter, invitee user ID, status (`pending`, `accepted`, `declined`, `revoked`), timestamps. One pending invitation per trip/invitee. |
| `trip_locations` | `id`, `trip_id`, `location_id`, added-by user, optional visit-duration override and shared notes. Unique trip/location pair. |
| `itineraries` | `id`, unique `trip_id`, `revision`, input revision/snapshot, generation method, needs-review flag, generated-by user, timestamps. One current schedule per trip. |
| `itinerary_days` | `id`, `itinerary_id`, positive `day_number`, nullable date, title. Unique itinerary/day number. |
| `itinerary_items` | `id`, `itinerary_day_id`, `trip_location_id`, position, local start time, positive duration, incoming travel minutes, incoming mode, travel-data source/status. Unique position within a day. |

### Integrity and authorization requirements

- Foreign keys, uniqueness, checks, and server validation enforce membership, valid date ranges, allowed enum values, positive durations, nonnegative travel times, valid coordinates, and same-trip itinerary references.
- Dates must agree with day count and itinerary day numbers. Apply changes in transactions.
- An itinerary item references a selected trip location, which links to the shared location; it does not introduce a second independent place association.
- Members can access shared trip data only while membership is active. Removal takes effect on the next authorized request.
- Invitation acceptance verifies the current invitee, pending status, and current inviter authority atomically.
- Enable RLS on all application tables exposed through Supabase. Policies enforce private wishlists, participant-only trip access, and owner-only membership management. Invitation metadata visible to an invitee must not expose trip contents before acceptance.
- Shared catalog records are readable by signed-in users; ingestion/catalog writes run through trusted server logic. Users cannot rewrite shared coordinates or summaries through arbitrary client updates.
- Prefer session-scoped Supabase clients so authorization stays active. Any privileged operation must explicitly check caller identity and permissions before using elevated access.
- Keep username lookup narrowly scoped and rate limited. Do not grant broad profile enumeration to implement invitations.
- Include authorization tests for outsider access, cross-trip references, role escalation, invitation acceptance, and removed-member access. UI restrictions alone are insufficient.

Supabase supports policies tied to authenticated users. Elevated secret/service-role keys bypass RLS and must remain server-only. [RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security), [Auth users and elevated keys](https://supabase.com/docs/guides/auth/users)

## 6. Screens and application operations

Core screens: sign up/sign in; trips dashboard; city discovery; place detail; private wishlist; trip places/settings/members; invitation inbox; itinerary preview/editor with map.

Server operations must cover city search/discovery, place resolution, wishlist changes, trip CRUD, selected-place changes, username invitations and responses, member removal, itinerary generation, and itinerary save/edit. Validate request bodies and authenticate every private operation. Use idempotent save actions and revision-based itinerary writes.

Support loading, empty, unresolved-place, unauthenticated, forbidden, quota-exhausted, provider-failure, stale-edit, and invalid-AI-output states. Provider failures must not erase collections or schedules. Provide a seeded Jeonju demonstration dataset so the core flow remains reviewable without live external APIs; clearly identify demo data.

Basic usability requirements: responsive layouts, keyboard-operable forms/actions, labeled inputs, legible Hangul, and explicit status messages. Detailed visual design is deferred.

## 7. Environment configuration

Proposed variable names for the Next.js implementation:

| Variable | Exposure | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser + server | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser + server | Publishable project key; use RLS. If the project uses a legacy anon key, document the chosen name consistently. |
| `SUPABASE_SECRET_KEY` | Server only, optional | Only if a narrowly defined administrative operation needs elevated access. Legacy projects may use a service-role key instead. |
| `NAVER_CLIENT_ID` / `NAVER_CLIENT_SECRET` | Server only | Blog search credentials. |
| `KAKAO_REST_API_KEY` | Server only | Place/routing access as permitted for the registered app. |
| `NEXT_PUBLIC_KAKAO_MAP_KEY` | Browser | Map SDK key, domain-restricted; distinct from server credentials. |
| `OPENAI_API_KEY` | Server only | Existing model API credential; never render or log it. |
| `OPENAI_MODEL` | Server only | Configurable model identifier; verify supported structured output when implementing. |
| `AI_ENABLED` | Server only | Off until budget/access is resolved. |
| `APP_URL` | Server | Canonical app URL used to validate redirects. |

Add variables for any additional routing provider only after selection. Provide `.env.example` containing placeholders and a README explaining each setting. Keep actual local values in ignored `.env.local`. Do not read or reuse credentials from the unrelated `Data-Pipeline` project automatically.

## 8. Manual Supabase setup checklist

These are account/dashboard/credential steps for the project owner. The implementation agent should provide migrations and exact commands; tables and policies should not require hand-editing in the dashboard.

- [ ] Create or sign in to a Supabase account and create a project on the free plan. Choose a region and store the database password privately.
- [ ] Copy the project URL and publishable key from the project's connection/API settings into local and Vercel configuration. Copy an elevated key only if the implementation demonstrably requires it.
- [ ] Enable the chosen authentication provider. Draft default is email/password; credentials are separate from public usernames.
- [ ] Decide the class-demo email behavior before testing registrations. Supabase's default SMTP service has restricted recipients and rate limits; unrestricted signup/recovery email requires an appropriate custom SMTP configuration. Do not assume arbitrary classmates can receive mail through the default service. [SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp)
- [ ] For a limited demo, either configure a verified free SMTP option or document a demo-only setup with confirmation disabled and pre-created test accounts. Password recovery still needs working email delivery; do not claim it works without it.
- [ ] Set Auth Site URL to the production Vercel URL once known. Add the exact localhost, production, and any approved preview callback/recovery URLs used by the implementation. Limit preview allowlists to this project. [Redirect URL documentation](https://supabase.com/docs/guides/auth/redirect-urls)
- [ ] Apply the agent-provided SQL migrations and seed through the documented CLI workflow, or run the reviewed SQL in the SQL editor if CLI access is unavailable. This creates tables, constraints, profile provisioning, invitation functions, and RLS policies.
- [ ] Verify RLS is enabled on every exposed table and run the supplied authorization checks with separate owner, editor, invitee, and outsider accounts. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [ ] Create at least two demo accounts with unique usernames, and seed Korea/Jeonju/category records and clearly labeled sample places.
- [ ] Confirm current free-plan limits and availability before the class demo; inspect project/auth logs if signup fails. Do not enable paid upgrades as part of routine setup.

No Supabase Storage bucket is required for the initial version. If image uploads are added later, define storage access policies separately.

## 9. Manual Vercel setup checklist

- [ ] Create or sign in to a Vercel account and use an appropriate free Hobby project for this personal, noncommercial class app. Confirm current plan conditions. [Vercel plans](https://vercel.com/pricing)
- [ ] Put the implementation in a Git repository and authorize Vercel to access it. Import the repository as a Vercel project. [Git deployments](https://vercel.com/docs/git)
- [ ] Set the project Root Directory to the application folder, expected to be `FinalProject` if this remains a multi-project repository. Confirm the implementation's framework preset, package manager, install command, and build command.
- [ ] Add required environment variables to the intended environments: Production, Preview, and local Development as appropriate. Keep API/administrative secrets out of `NEXT_PUBLIC_*` variables. Use placeholders in source control. [Environment variables](https://vercel.com/docs/environment-variables)
- [ ] Keep live AI disabled until its budget is resolved. Do not automatically share production credentials/data with every preview deployment; use demo data or a separate environment where practical.
- [ ] Trigger the initial deployment and inspect build/function logs. Record the stable production `.vercel.app` URL; a paid custom domain is unnecessary.
- [ ] Set `APP_URL` to that stable URL, update Supabase's Auth URL configuration, and register the same production and localhost domains with the map provider as required.
- [ ] Redeploy after environment changes; Vercel environment values apply to subsequent deployments. [Environment variable behavior](https://vercel.com/docs/environment-variables)
- [ ] Test sign-in, invitations between two accounts, discovery, saving, and itinerary generation on the deployed site. Verify signed-out users cannot access trip data and browser bundles/network responses contain no server secrets.
- [ ] Check current function/runtime and usage limits. Keep generation request size/time within the selected free plan and document any feature that remains demo-only. [Vercel limits](https://vercel.com/docs/limits)

## 10. Other manual provider setup

- [ ] Register a Naver developer application, enable the relevant search API, and obtain credentials. Verify the account can make a real blog search request.
- [ ] Register a Kakao developer application, enable required map/local products, register browser domains, and obtain the correct browser/server keys.
- [ ] Verify routing endpoint access, supported modes, quotas, and billing requirements with the actual account. If any required mode lacks a zero-cost integration, document that gap before implementing it as a claimed feature.
- [ ] Supply the OpenAI key through local/Vercel secret settings only. Resolve usage allowance and choose a model before enabling live generation. Add request/token limits and per-user throttling; provider billing alerts alone must not be treated as an application spending cap.
- [ ] Review provider attribution, content retention, and caching rules before storing blog snippets, summaries derived from provider data, photos, or route responses. Keep only permitted fields.

## 11. Delivery milestones and verification

1. **Foundation:** app scaffold, environment example, migrations, authentication, profiles, and deployable shell.
2. **Collections and sharing:** seeded place cards, private wishlist, city trips, username invitations, and role enforcement.
3. **Live discovery:** Naver result ingestion, candidate extraction, Kakao matching, source-backed summaries, and map display.
4. **Planning:** dates/day count, trip pace, transport selection, validated generation, numbered days, unscheduled-place reporting, and schedule editing.
5. **Routing and polish:** verified mode coverage, recalculated travel legs, failure states, accessibility review, and deployed demonstration.

At each milestone, deliver a runnable app, setup instructions, known limitations, and a brief record of completed work suitable for tracking class-project hours. Later milestones may be incomplete at submission; do not present fixtures as live integrations.

### Core acceptance scenarios

- An account can save a Jeonju place to a private wishlist and add it to two different trips without duplicates or removing the wishlist item.
- An owner invites an existing username; the invitee cannot access trip contents before acceptance, can edit after acceptance, and loses access after removal.
- An editor cannot delete a trip, invite/remove members, change ownership, or access another user's wishlist through either UI or direct requests.
- An undated three-day trip generates Day 1–3. Attaching a start date assigns consecutive dates in the city's timezone.
- Generated schedules use only selected places and enabled transport modes. Every omitted place appears in an unscheduled list with a reason.
- Unknown travel times/opening hours remain visibly unknown. Driving never appears unless enabled.
- Invalid AI output, provider failure, or quota exhaustion preserves the saved itinerary and collections.
- A conflicting shared edit is rejected without overwriting another member's saved changes.
- The deployed app works with documented setup and contains no server credentials in source control or browser output.

## 12. Remaining decisions and deferred scope

Resolve before implementing the affected feature:

- AI usage budget versus the original zero-spending requirement.
- Final routing provider(s), verified free access, and mode coverage.
- Authentication email configuration for the class demo; confirm the proposed email/password default.
- Exact numeric pace defaults, visit-duration defaults, and maximum generation size.
- Review of the proposed stack, username format, invitation UX, and schedule-editing defaults.

Deferred: detailed visual style, full Korean interface translation, full-blog ingestion, manual place-entry UX, real-time concurrent editing, ownership transfer, public trip links, booking/payment features, global provider integrations, and guaranteed live opening-hours validation.
