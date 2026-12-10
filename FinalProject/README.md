# Bom Voyage — travel planner

Turn inspiration into your next adventure. 봄 (bom, “spring”) meets “bon voyage,” with a clean green interface. Korea is the first destination; the design can expand globally later.

## Setup

Use Node 22.14 or newer and npm. Run `npm install` in `FinalProject`, copy `.env.example` to `.env`, and fill in:

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: your project URL and publishable key.
- `KAKAO_REST_API_KEY`: your Kakao app's REST API key, used only on the server.

Follow [Supabase setup](supabase/README.md). If the two original migrations and seed are already installed, **run only `supabase/migrations/202612010001_connected_planner.sql`**, then the rollback tests. Enable anonymous sign-ins in Supabase Authentication. The public Data API must be enabled. No service-role/secret Supabase key is needed.

```sh
npm run dev
```

Open http://localhost:3000. Without both Supabase variables, the local browser demo is available and live blog search is unavailable. With Supabase configured, connection errors are shown explicitly rather than silently switching to browser-only storage.

## What works

- Password-free entry uses a Supabase anonymous session, then claims a unique username (3–30 ASCII letters, digits, or underscores). A username alone never opens another person's account.
- Profiles, private wishlists, owned Jeonju trips, selected places, saved itineraries, and unscheduled reasons persist in the existing normalized Supabase tables.
- Atomic save RPCs check owner identity, planner version, trip revisions, supported places, date/day bounds, selected-place accounting, and schedule times. Conflicting writes are rejected with a reload message; failed writes do not claim success.
- Existing browser demo data stays intact. A new cloud profile can explicitly import it using “Import my browser demo.” Unsupported legacy records fail without overwriting cloud data.
- Browse six labeled sample places; filter by text/category, inspect details, and open external Kakao Map links.
- Create/delete trips, configure days/start date/pace, preview and explicitly save the basic schedule. Planning changes flag the schedule for review; stops outside a shortened trip become unscheduled.
- Live Daum Blog Search is separate from the sample place filter. Search manually, view original-language titles/snippets/source links, paginate up to five pages, and handle empty results, timeouts, quota errors, and missing setup.
- `/api/blogs` verifies the Supabase session and enforces database-backed limits (10/user/minute, 100/user/rolling day, 1,000/project/rolling day). Kakao credentials and provider error details never reach the browser. No search response caching or blog persistence is performed.

## Identity and limitations

Supabase stores the collection; the browser stores the anonymous session. Returning in the same browser restores access. Clearing browser data or switching devices does not restore access from the username. Account recovery/linking and sharing/invitation UI are future work. The existing invitation database operations remain available separately.

Blog search provides discovery links, not verified place recommendations or full articles. Blog content is not sent to AI, translated, extracted into places, or saved to the database. Obtain clarification on provider/copyright requirements before adding those uses. Kakao API reference: https://developers.kakao.com/docs/en/daum-search/dev-guide

The catalog and coordinates are illustrative demo data. Maps/place matching, live opening hours, and provider routing are not implemented. Scheduling uses collection order, 09:00 starts, 360/450/540-minute pace capacities, 30/20/10-minute buffers, and fixed 20-minute walking placeholders. It makes no AI or routing API calls. AI remains disabled.

The connected UI currently handles owned trips in the seeded Jeonju catalog. It does not edit shared trips or unsupported cities/locations. The save RPC replaces the owned planner snapshot transactionally and rejects stale revisions; future editing clients must honor this concurrency contract too.

## Verification

```sh
npm test
npm run typecheck
npm run build
```

Browser tests use synthetic cloud configuration and intercept Auth/RPC/search responses, without creating real users or consuming API quota:

```sh
NEXT_PUBLIC_SUPABASE_URL=https://supabase.test NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=synthetic-publishable npm run build
npm run test:e2e
```

An installed Google Chrome is required. Tests start a production server on port 3002. Rebuild normally afterwards to restore your actual configuration. See `scripts/check-migrations.mjs` for offline PostgreSQL migration/authorization tests. Hosted Auth, Data API, and provider configuration still require a deployment smoke check after the new migration is applied.

## Vercel

Use `FinalProject` as Root Directory, Next.js as framework, and default build settings. Set the two Supabase variables and `KAKAO_REST_API_KEY` in the deployment's environment. Keep keys out of Git. Apply the migration before deploying this connected version, then redeploy when environment variables change. Anyone with the public URL can create their own private anonymous profile, subject to Supabase signup limits.

## Work record

- 2026-11-28: initial discovery, collections, trip settings, scheduler, responsive styles, and tests.
- 2026-11-29: normalized database schema, invitations, RLS, demo seed, and authorization checks.
- 2026-12-01: Bom Voyage branding, private cloud persistence, transactional schedule saves, authenticated Daum Blog Search, and offline/mocked regression checks. No hosted database changes made by the implementation tools. Actual hours should be recorded by the project owner.

## Google places and maps

Apply `supabase/migrations/202612010002_google_places.sql` after the connected planner migration. Optionally run `supabase/tests/google_places.sql` (rolls back test fixtures). Add `GOOGLE_PLACES_API_KEY` for server-side Places API (New) requests and `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` for the browser Maps JavaScript API to `.env` and Vercel. Restart/rebuild after changing public variables. A Google Maps demo key supports local prototyping with both APIs; it is not intended for production. Production browser keys should be separate, restricted to Maps JavaScript API and your site origins, including localhost for development. Never put a production server key in the public variable.

Discover has manual place-name/city search with up to five results, Google map markers, and a target-trip picker. Trips has search, a confirmation step, and saved Google stops with your own activity label and day, without an embedded map. Search cards and refreshed stop details display Google editorial summaries when available, otherwise “No description available”. Google stops are separate from the six-place sample scheduler. Only Google place IDs and user-written labels/day assignments are stored in Supabase; Google names, addresses, coordinates, and editorial summaries remain in component memory and are fetched again with **Show on map** in Discover or **Load place details** in Trips. No Google data is sent to AI or Kakao. Google stops are owner-only, even for shared trips. No route durations or automatic AI scheduling are included. Shortening a trip flags Google stops outside its length; remove and re-add them to assign another day.

Requesting `editorialSummary` uses the Enterprise + Atmosphere pricing tiers for both Text Search and Place Details, even when a result has no summary. Check [Google’s current pricing](https://developers.google.com/maps/billing-and-pricing/pricing); the app limits below do not enforce the free allowance.

The database caps combined search/detail calls at 20/user/minute, 100/project/rolling day, and 4,000/project/32-day window. Provider failures count. These app limits are not a Google billing guarantee; other clients, API fields, map loads, quota resets, and provider pricing apply separately. Configure provider restrictions and quotas before public deployment.

## Google wishlist

Apply `supabase/migrations/202612010003_google_wishlist.sql` after the Google places migration. Optional authorization checks: `supabase/tests/google_wishlist.sql` (rolls back fixtures). Google result cards use the pastel layout with Save and Add to trip actions. Save asks for an independently written wishlist label and works without a trip. The Wishlist tab shows saved cards and can load live details, add a place to the selected trip, or remove the wishlist entry. Adding to a trip keeps the wishlist entry; removing a wishlist entry keeps trip stops. Only place IDs and user labels persist, with owner-only access. Details load on demand, use the existing search quota, and retain the same Google billing tier.

Blog search includes an optional Korean query helper for common Korean city names and travel terms (for example, Mokpo trip → 목포 여행). This is a local vocabulary, not full sentence translation; unknown words are preserved. The actual query is shown before searching, and the helper can be turned off. It requires no translation key or model calls and never processes blog content.

Saved Google places now receive automatic day assignments in Trips. The basic planner balances the saved user activity labels across the trip's days using 90-minute visits, fixed 20-minute travel allowances, and the selected pace's buffer and daily budget. Overflow is listed under “Needs more time.” Assignments are derived each time from saved places and current settings, so changing trip length or pace updates the plan and reloads reproduce it. This does not use Google content, distances, opening hours, routing, or AI. The legacy `google_trip_stops.day` column remains for schema compatibility (new entries use 1); it is no longer a scheduling input. No migration is required. Google places and selected catalog places share one selected-place list, preview button, and timed day plan. Catalog visits keep their catalog durations. Save itinerary persists the catalog schedule through the existing RPC; Google membership is already persisted in google_trip_stops. Google assignments are rebuilt deterministically together with catalog stops from saved membership and settings, rather than stored as a separate frozen snapshot.

### Editing trip activities

Apply `supabase/migrations/202612060001_edit_trip_items.sql` after the Google wishlist migration. In Trips, Google activities have Edit and Remove actions. Edit changes the user's activity name and visit duration (1–540 whole minutes); Save changes persists immediately and recalculates the automatic itinerary. Cancel leaves the item unchanged. Failed saves preserve the original item and the draft for retry. Removing an activity only removes its trip membership. Catalog sample places retain their catalog names and durations. The new duration defaults to 90 minutes for existing and new Google activities. No additional provider API calls are made when editing. The Google authorization checks now also test edit permissions and validation.

### Automatic place titles and trip categories

After the editing migration, apply `supabase/migrations/202612060002_trip_categories.sql`. New Google trip items use their live Google place title automatically; the add form asks for a category instead of an activity name. Category options come from `public.categories`, including the new Other category. Trips supports editing the category and visit duration. Existing custom activity labels are preserved and remain editable. Only the place ID, title-display preference, category reference, and user planning settings are stored for automatic titles; Google names stay in memory. Reopening a trip may require one title-only Places request per uncached place, counted against the existing search quotas. Title requests omit descriptions and coordinates. If a title cannot load, the item remains scheduled with a fallback and Google Maps link; Retry place titles can fetch it again. Wishlist labels continue to work as before.

Wishlist cards now add directly to the selected trip using the saved place ID and the card's category selection. Adding does not require loading Google details or confirming a second form. A successful insert shows Added to trip and disables that card's add button for the selected trip. The independently written wishlist label is kept as a fallback if the live Google title cannot load. Removing the wishlist entry still leaves its trip item intact. No additional migration is needed for this flow beyond the editing and category migrations above.

### Remove dummy places

Apply `supabase/migrations/202612060003_remove_demo_places.sql` after the category migration. The app now shows only searched or saved Google places and live blog results; sample cards and catalog scheduling are removed. Existing sample selections are filtered from browser imports and cloud snapshots. The cleanup migration removes only catalog records marked `is_demo` and their dependencies, retaining real trips and Google saves. `seed.sql` now contains reference data only; synthetic attractions live exclusively in test fixtures. The current backend still requires its default city/country reference records.

### Korean blog search translation

Add `GOOGLE_TRANSLATION_API_KEY` to your local `.env` and Vercel environment variables. Enable **Cloud Translation API** and billing in Google Cloud; use a server-only key restricted to Cloud Translation. This integration calls Basic v2 with the standard `nmt` model. No Python package is needed.

Run `supabase/migrations/202612060004_blog_translation.sql` in Supabase before enabling the key. Translation is performed only on submitted search terms when “Translate search to Korean” is selected. Blog content is never sent. Pagination reuses the resolved query without another translation. Missing credentials, migration, quota, timeouts, or provider errors fall back to the local vocabulary. Korean-only searches skip Google.

The database reserves at most 450,000 input characters per UTC calendar month across app instances, including failed provider calls. Existing authenticated blog-search rate limits still apply. This is an app-specific safeguard, not a billing-account spending cap: other apps sharing your Google billing allowance count separately. Set Google Cloud quotas as an additional limit. Current standard NMT pricing: https://cloud.google.com/products/translate/pricing .

### Trip cost estimates and budgets

Apply `supabase/migrations/202612060005_trip_budgets.sql` before running this version. In Trips, use **Edit** on a saved stop to choose Unknown, Free, or Estimated and enter a whole-won estimate. All amounts are per person; existing stops start with unknown cost. Enter a trip budget above the selected places, or leave it blank and save to clear it. No extra API or paid service is used.

Daily totals follow the automatically assigned days. The trip total includes every selected stop, including overflow stops under Needs more time. Remaining budget is based on known amounts; unknown costs are counted separately. Travel, lodging, and other spending are included only if the user adds them to their stop estimates. Costs and budgets save directly to owner-protected Supabase records and survive itinerary regeneration.

### Trip calendar

Trips includes a month calendar using each trip’s optional start date and number of days. Select a calendar entry to open its plan, use Show selected trip to jump to its month, or navigate months with the arrows. Overlapping trips remain separate entries; undated trips appear under Dates not set. The calendar uses date-only ranges and highlights today in Asia/Seoul. It needs no additional API or database migration.

### Accounts and shared trips

New visitors use email/password signup and login; usernames identify invitation recipients. Existing anonymous sessions remain accessible: open **Account**, add an email, confirm the email, then set a password. This upgrades the same user ID and preserves its trips/wishlist. Do this before clearing browser storage.

Apply migrations through `202612060006_trip_sharing.sql` in order (including `202612060005_trip_budgets.sql`). In Supabase Authentication, enable the Email provider and **manual identity linking** for existing anonymous-account upgrades. Set Site URL to your deployment origin and allow `https://cs-452.vercel.app/?account=setup` and `http://localhost:3000/?account=setup` as redirect URLs. Configure SMTP for sending confirmation/reset emails to users beyond Supabase's built-in email service limits.

Owners invite existing usernames from **Trips → Travel together**. Recipients accept/decline in **Trip invitations**. Accepted editors can change trip settings, saved stops, durations, categories, and budgets. Owners can revoke pending invitations or remove editors; editors can leave. Wishlists remain private. Use **Refresh trips** to fetch invitations, shared settings, and itinerary changes from another session; collaboration does not use live subscriptions. Shared trips are loaded separately from private planner snapshots to prevent an editor's save from replacing the owner's collection.

The **Today** tab shows the current day in Asia/Seoul for every dated trip covering that day, including accepted shared trips. It uses the same automatic assignments and time estimates as Trips, with known daily costs and Google Maps links. Set a trip start date to include it. Place titles are resolved through the existing in-memory title lookup; no new API key or database migration is needed.

Apply `202612060007_stop_order.sql` to enable **Move to day**, **Earlier**, and **Later** controls in the itinerary. Day/order changes save immediately for owners and accepted editors, and Today uses the same arrangement. Moving to **Needs more time** keeps a stop outside the daily plan. New places fill remaining room automatically; **Use automatic days and order** clears manual choices. Full days reject additional stops; shortening a trip keeps stops assigned to removed days visible under Needs more time. Concurrent changes produce a refresh message instead of overwriting a newer arrangement.

### Opening-hours checks

Trips includes an explicit **Check opening hours** button for scheduled Google places. It uses the existing server-side Places key and shared search quota (one request per unique place, stopping on the first failure). Opening-hours fields use Place Details Enterprise billing; the application quota is not a guarantee of free usage. No requests run merely from opening Trips.

Checks compare the entire visit against dated exceptions for the next seven days, then regular weekly hours for later dates, in Asia/Seoul. Missing or incomplete data stays unknown. Overnight hours and split sessions are supported. Results update as trip dates, durations and stop order change; warnings do not automatically reschedule visits. Hours remain only in component memory and can be refreshed. No new database migration or API key is required for this feature.

The mobile Today view uses stacked stop cards, 44px navigation controls, daily known-cost totals, and a Directions link for each Google place. Directions hands off the place ID to Google Maps so the traveler can choose their origin and transport mode. Today follows saved day/order overrides and Korean calendar dates; it includes overlapping owned and accepted shared trips.

### Trip destination checks

Apply `supabase/migrations/202612060008_trip_destinations.sql`, then set **Destination city** in Trips and click **Save destination**. Owners and accepted editors can change it. The user-entered city is stored separately from planner snapshots; Google address components remain in memory. Discover and Wishlist compare the latest destination before saving a stop, ask for confirmation on a city mismatch or unknown location, and allow intentional day trips. Common English/Korean city aliases are recognized; unsupported spellings may prompt for confirmation. This checks city identity rather than geographic boundaries or the specific branch. Wishlist additions load live place details when needed; unavailable details require an explicit unknown-location override. Existing stops are not retroactively checked.

When adding a place from Discover or Wishlist, choose Unknown, Free, or Estimated cost and enter a per-person amount in Korean won. The estimate is saved with the new stop and included in itinerary and Today totals immediately; it can still be changed in Trips.

### Export to Google Calendar or Outlook

In Trips, set a start date and schedule at least one stop, then choose **Export to calendar (.ics)**. Import the downloaded file into Google Calendar or Outlook using the calendar application's file-import option. Events include the stop title, visit times, per-person cost and Google Maps link. Times are exported as absolute instants matching Asia/Seoul, so the receiving calendar can display its own time zone correctly. Export follows current manual days/order and durations; unscheduled stops are omitted and counted in the download notice. This is a snapshot, not ongoing sync; importing it repeatedly may create duplicates. No additional API key, database migration or Google/Microsoft account connection is required.

Calendar subscriptions: apply `supabase/migrations/202612070001_calendar_subscriptions.sql`. Trip owners can create, rotate, or disable a private URL in Trips. Add the URL using Google Calendar “From URL” or Outlook “Subscribe from web.” Calendar services control refresh timing. Anyone with the link can read the exported trip; revoking it stops future reads but cannot remove copies already downloaded. Only token hashes are stored. The feed uses saved stop labels and Google Maps links, never paid place lookups. Links are displayed once and should be treated as private. Deploy the endpoint before subscribing; localhost URLs cannot be fetched by Google or Outlook.

Blog source links: apply `supabase/migrations/202612070002_blog_sources.sql`. Select “Use as source for a place” on a blog result or paste an optional article URL when saving a Google place. Wishlist-to-trip additions carry the link over. Trip members can view, replace, or clear the source through Edit; Today shows it too. Only the selected URL is stored. No article content is copied, no source is inferred, and links are not included in public calendar feeds.

Recent searches are under your profile name → Recent searches, with separate blog and place lists. Select an entry to open Discover and rerun it once, or clear either list independently. The last ten queries per list remain local to this browser and account; this does not enable cross-device history.


Routes travel estimates: apply `supabase/migrations/202612070003_route_limits.sql`, enable Routes API, and set server-only `GOOGLE_ROUTES_API_KEY` in `.env` and Vercel (redeploy afterward). Trips → itinerary → Travel times lets you choose transit, walking, or driving and calculate on demand. Each checked leg reserves one provider attempt across all app instances: 9,000 per UTC calendar month, 200 per UTC day, and 20 per user per minute. Failed attempts count. These limits cover this app only, not other consumers of the Google billing account; configure provider quotas separately. Basic duration-only requests omit traffic, optimization, and intermediate waypoints.

Google travel results remain in memory, are invalidated when the trip/order/durations/mode changes, and adjust displayed visit times, opening-hours checks, and that view's calendar file export. Saved days and order stay intact; overlong days show warnings. Today and subscription feeds retain the fixed 20-minute travel allowance, since provider route data is not stored. Transit estimates reflect the time checked, not the trip departure date. Missing configuration, limits, and unavailable routes retain labeled fallback estimates.


Daily pace: apply `supabase/migrations/202612080001_day_paces.sql`. Pace controls are under each itinerary day, including empty days. Existing trips inherit their former trip pace; each day can override it with Chill (360 minutes, 30-minute buffer), Balanced (450 minutes, 20-minute buffer), or Packed (540 minutes, 10-minute buffer). Overrides persist separately from planner snapshots, are editable by accepted trip members, and apply to automatic assignments, manual move validation, Today, opening-hours checks, calendar files, and subscription feeds. Lowering a day's capacity may move automatic stops or show manual stops under Needs more time; saved stops are never deleted. Settings for days hidden by shortening a trip are retained if those days are restored.


AI itinerary planning: apply `supabase/migrations/202612080002_ai_itinerary.sql` after the daily-pace migration, then `supabase/migrations/202612090001_ai_daily_limit.sql` to remove the former three-attempt per-user daily cap. Set server-only `GEMINI_API_KEY`, `GEMINI_MODEL` (for example `gemini-3.5-flash-lite`), and `AI_ENABLED=true` locally and in Vercel, then restart/redeploy. In Trips choose Create AI itinerary preview, optionally enter up to 500 characters of preferences, review, then Apply AI plan. AI only arranges existing saved stops; it does not add places, change durations/costs, or retrieve real routes/hours. It may rearrange previously manual or unscheduled stops. Declining or failing a suggestion preserves the saved itinerary. Applying uses the existing atomic stop-order RPC, checks current layout/days/daily paces, and updates Today/calendar feeds.

The server reads trip membership and planning data through RLS, sends only user planning metadata (not Google response content, article content, emails, or credentials), uses Gemini generateContent with JSON-schema structured output, and validates every identity, duplicate, day, order, and capacity. Google automatic titles remain generic in the model input; category quality matters. Each generation attempts exactly one provider call, with a 25-second timeout and 4,500 maximum output tokens. Shared database limits: 100 global attempts per UTC month, 20 per UTC day and one per user/minute (no per-user daily cap); failed/refused attempts count. These are request limits, not a guaranteed dollar cap. Gemini free-tier availability and provider quotas depend on the model and account; paid-tier usage may incur charges. Free-tier inputs may be used by Google to improve its products. Saved itineraries remain viewable and manually editable when Gemini is unavailable.

Gemini implementation reference: https://ai.google.dev/gemini-api/docs/structured-output

Use `gemini-3.5-flash-lite` for new setups. Google may list older models such as `gemini-2.5-flash-lite` even when generation is blocked for new users. If the app reports an unavailable model, update `GEMINI_MODEL` in Vercel and redeploy; changing local `.env` does not update Vercel. Availability and quotas depend on the Google project.

AI previews show estimated start/end times from 9:00 AM Korea time using visit durations, a 20-minute travel allowance, and each day’s pace buffer. After geographic grouping, Food-category stops are interleaved with other activities within each day, preserving day assignments and capacity. If a day contains too many food stops to separate, the preview explains how to adjust it. The rule applies to new previews and does not rewrite existing or manually edited plans.

Nearby grouping: AI previews always request nearby grouping for trips with 2–20 saved stops; there is no checkbox to toggle. After validating the AI suggestion, the server fetches only each place's `location` using the existing server-only `GOOGLE_PLACES_API_KEY`. Every lookup reserves the existing `claim_google_search` quota, including failures; no Routes requests are made. Lookups are bounded to five concurrent workers and an eight-second lookup window. Missing configuration, incomplete/invalid coordinates, exhausted limits, or trips above 20 stops retain an explicitly labeled AI-only preview. No new environment variables or migrations are needed.

Coordinates remain in request memory and are never sent to Gemini, saved to Supabase, or returned to the browser. The app improves grouping with swaps that reduce within-day straight-line distances while preserving the AI's daily stop counts, overflow choices, and daily time limits, then reduces backtracking within each day. This can override category/order preferences and does not guarantee the shortest route or check road/transit accessibility, opening hours, or hotel start/end points. Review before applying and use the existing Travel times preview for actual Google Routes estimates. Place Details reference: https://developers.google.com/maps/documentation/places/web-service/place-details

Trips uses one generation flow: Create AI itinerary preview → review → Apply AI plan. The separate basic preview/save buttons and automatic-order reset have been removed. The Current itinerary section shows the existing saved/derived plan and remains available for edits, daily pace, routing, hours checks and calendar export. Existing trips and their saved stops are preserved.
