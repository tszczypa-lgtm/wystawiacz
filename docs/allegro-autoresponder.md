# Autoresponder Allegro

Separate opt-in module at `/panel/autoresponder`, with the main menu entry
`Autoresponder`. No AI, no changes to sessions, listings, VAT or Ovoko settings.

## Scope and scoring

This is a clearly labelled automatic acknowledgement, not a substantive answer.
It does not guarantee Allegro quality points or a counted response. A ten-minute
delay is a convenience setting, not a scoring loophole. The seller must still
answer the actual question. Do not market the feature as protecting points.

- Uses the official stable Messaging API (`allegro:api:messaging` scope).
- Separate opt-in rules for ordinary messages, active disputes, open purchase
  problems and submitted claims. `/sale/issues` handles DISPUTE in
  ONGOING/UNRESOLVED state and CLAIM in SUBMITTED state with `chatActive=true`.
- Every channel has its own enable switch, first/follow-up text and delay,
  maximum message age, reply cap, duplicate-content rule and seller-reply rule.
- Always/outside-shop-hours/selected-hours schedules use a seven-day timetable
  in Europe/Warsaw, including DST and intervals crossing midnight.
- One acknowledgement per new unanswered buyer message, not one per lifetime of
  a thread. Several buyer messages before sending are coalesced to the latest.
- Default five automatic replies per conversation in a rolling 24-hour window,
  configurable 1-20. The limit is checked again inside transactional job claiming.
- Ignores messages older than enabling/settings save or the channel's maximum
  age. Quiet-hours jobs wait, then expire rather than replying to stale questions.
- By default a seller reply cancels the acknowledgement. This is an explicit
  per-channel option. Allegro staff replies can be enabled separately in disputes
  and claims; system entries never trigger a reply. In purchase problems, an
  automatic Allegro system entry does not hide the initial buyer message.
- Checks again before claiming AND just before sending. A newer buyer message
  restarts its delay; a seller reply cancels the acknowledgement. A tiny race
  between the last read and external POST cannot be eliminated or recalled.
- Rotates an epoch on settings changes and cancels pending old-epoch jobs.
- A crash/timeout after starting a send is never retried automatically.
- An uncertain/in-flight reply blocks further automatic replies in that
  conversation, including after re-enabling, until manually investigated.
- `sent` means a message ID was returned by Allegro, not confirmed delivery or
  a fulfilled customer question. `VERIFYING` is a possible provider response.
- `sending` or `uncertain` requires checking the conversation manually.
- Sending can mark a conversation read. Disabling cannot recall an in-flight POST.
- Incoming text is not persisted. Optional duplicate detection stores only its
  normalized SHA-256 digest; thread/message IDs, our reply, actor category,
  sequence number, timestamps and status are stored server-side, scoped by owner.
- The compact four-tab UI keeps explanations in accessible hover/focus/tap `i`
  tooltips and history collapsed. Unsaved edits survive tab changes and refresh.

## Activation

Nothing is automatically enabled or deployed by adding these files.

1. Keep `ALLEGRO_AUTORESPONDER_ENABLED=false` during an upgrade and wait for any
   running tick to finish (at least the two-minute lease). Apply
   `supabase/031_allegro_autoresponder.sql`, then
   `supabase/032_autoresponder_channels.sql`, then
   `supabase/033_autoresponder_rules.sql` as administrator in the same Supabase
   project. They are rerunnable. 033 copies existing templates/delays into
   independent rules without overwriting already-customized rules on rerun.
   Existing channel enablement and job history are preserved; claims stay OFF
   until explicitly enabled. No session or listing tables are touched.
2. Deploy the application through the existing deployment workflow. Set the
   Worker environment variable `ALLEGRO_AUTORESPONDER_ENABLED=true` only after
   the migration. Existing Allegro encryption/client credentials and Supabase
   service credentials are reused. Do not expose them in browser variables.
3. Keep the existing every-minute cron in `vite.config.ts`; no second scheduler
   or computer left running is required. With the global flag absent/false,
   the scheduler returns immediately without accessing module tables.
4. Open **Autoresponder**, choose a channel tab and click **Dostep Allegro**.
   When a dispute/claim tab is selected or enabled, this requests
   `allegro:api:messaging` and `allegro:api:disputes`; otherwise only messaging.
   Standard login scopes stay unchanged. The Allegro application registration
   must allow the permissions. Complete consent in Allegro's popup.
5. Edit the independent texts/rules, enable the desired switches and click
   **Zapisz ustawienia**. Toggles/edits alone never write or enable the worker.
   Enabling verifies the actual seller and read permission for every chosen
   channel before saving. Merely checking the box does not enable any sending.
6. Test with one NEW ordinary customer conversation after enabling. Check the
   resulting message in Allegro and the history here. Test a human response
   before the delay, disabling, and an account without Ovoko. Do not rely on
   this feature instead of answering customers.

Settings, job claims and leases use server-side transactions, RLS and service-role
access. Direct anonymous/authenticated database access to these tables/RPCs is
revoked. API reads/writes require the Wystawiacz account; PUT also checks Origin.
The physical Allegro seller can belong to only one autoresponder configuration.
The worker checks the actual seller ID and rechecks the saved encrypted
connection before sending. Concurrent token refresh uses compare-and-swap.
The dedicated provider client has an action allowlist: reads of conversations,
`POST /messaging/threads/{id}/messages` with text only, and
`POST /sale/issues/{id}/message` with `REGULAR` plus no attachments. Claim status
changes, ending a dispute, payments, refunds, order operations, attachments,
mark-read and every other write are rejected locally before any HTTP request.

## Timing and capacity

The first version claims one due account per cron tick, scans at most 20 threads
and sends at most one due acknowledgement for that account. Accounts are selected
oldest-check-first. Enabled channels rotate between ticks; a failing channel
cannot permanently starve other channel scans. Each has a separate cursor
(offset for ordinary threads/disputes/claims, page token for purchase problems), with
a two-minute exclusive lease. Queued due replies are handled before scanning.
The first delay defaults to 10 minutes, configurable 1-480, but is a minimum, not a
delivery deadline. Multiple accounts, a message backlog, network latency or
provider throttling can extend it. Monitor last-check/error and pending history;
increase scheduled capacity with a bounded queue before offering strict latency
to many sellers. There is deliberately no promise of quality-metric coverage.

To stop scheduled operation globally, set the flag false. To stop one account,
use **Zatrzymaj**; this does not require valid drafts, working Allegro credentials
or an active plan. It retains saved templates and cancels pending acknowledgements.
Do not delete the job ledger to retry an uncertain send: it prevents duplicates.
Removing the menu is not a substitute for disabling the scheduled module.

## Verification

All tests below mock external calls; none send customer messages:

```text
node scripts/test-autoresponder.mjs
node scripts/test-autoresponder-api.mjs
node scripts/test-autoresponder-channels.mjs
node scripts/test-autoresponder-rules.mjs
PGLITE_MODULE=<path to PGlite dist/index.js> node scripts/test-autoresponder-sql.mjs
PGLITE_MODULE=<path to PGlite dist/index.js> node scripts/test-autoresponder-channels-sql.mjs
PGLITE_MODULE=<path to PGlite dist/index.js> node scripts/test-autoresponder-rules-sql.mjs
PLAYWRIGHT_MODULE=<path to Playwright index.mjs> node scripts/test-autoresponder-browser.mjs
node scripts/test-allegro-port.mjs --oauth-only
node scripts/test-admin-allegro-login.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

Official references:
- https://developer.allegro.pl/tutorials/jak-zarzadzac-centrum-wiadomosci-XxWm2K890Fk
- https://developer.allegro.pl/tutorials/jak-zarzadzac-dyskusjami-E7Zj6gK7ysE
- https://developer.allegro.pl/tutorials/uwierzytelnianie-i-autoryzacja-zlq9e75GdIR
- https://help.allegro.com/pl/sell/a/jak-przyznajemy-punkty-w-kazdej-z-miar-jakosci-sprzedazy-k1wmx7KYmIz
- https://spolecznosc.allegro.pl/t5/pocz%C4%85tkuj%C4%85cy-sprzedawcy/automatyczna-odpowied%C5%BA/td-p/1202335
