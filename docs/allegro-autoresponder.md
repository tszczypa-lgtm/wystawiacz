# Autoresponder Allegro

Separate opt-in module at `/panel/autoresponder`, with the main menu entry
`Autoresponder`. No AI, no changes to sessions, listings, VAT or Ovoko settings.

## Scope and scoring

This is a clearly labelled automatic acknowledgement, not a substantive answer.
It does not guarantee Allegro quality points or a counted response. A ten-minute
delay is a convenience setting, not a scoring loophole. The seller must still
answer the actual question. Do not market the feature as protecting points.

- Uses the official stable Messaging API (`allegro:api:messaging` scope).
- Ordinary Message Center conversations and, after explicit opt-in, older active
  disputes plus new open purchase problems (beta Messaging API).
- Formal CLAIM cases are excluded; only DISPUTE conversations use `/sale/issues`,
  in ONGOING/UNRESOLVED state with `chatActive=true`.
- One acknowledgement per new unanswered buyer message, not one per lifetime of
  a thread. Several buyer messages before sending are coalesced to the latest.
- Maximum five automatic replies per conversation in a rolling 24-hour window,
  to bound loops with other autoresponders. Human support is still required.
- Ignores messages older than the most recent enabling/settings save.
- Skips a conversation whose latest message is from the seller, Allegro staff or
  the system; never treats an administrator's entry as a buyer question.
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
- Incoming customer message text is not persisted; thread/message IDs, our reply,
  timestamps and job status are stored server-side. History is scoped by owner.

## Activation

Nothing is automatically enabled or deployed by adding these files.

1. Keep `ALLEGRO_AUTORESPONDER_ENABLED=false` during an upgrade and wait for any
   running tick to finish (at least the two-minute lease). Apply
   `supabase/031_allegro_autoresponder.sql`, then
   `supabase/032_autoresponder_channels.sql` in the same Supabase project as
   Wystawiacz, as the administrator. Both are rerunnable. The second preserves
   existing settings, ciphertext-independent history and job states, adds opt-in
   channel settings and per-source deduplication. No session tables are touched.
   Existing accounts keep discussion/purchase-problem handling OFF by default.
2. Deploy the application through the existing deployment workflow. Set the
   Worker environment variable `ALLEGRO_AUTORESPONDER_ENABLED=true` only after
   the migration. Existing Allegro encryption/client credentials and Supabase
   service credentials are reused. Do not expose them in browser variables.
3. Keep the existing every-minute cron in `vite.config.ts`; no second scheduler
   or computer left running is required. With the global flag absent/false,
   the scheduler returns immediately without accessing module tables.
4. Open **Autoresponder**. To include disputes and purchase problems, check
   **Odpisuj takze w Dyskusjach i Problemach z zakupem**, then click
   **Nadaj dostep do wiadomosci i Dyskusji** and finish the Allegro consent flow.
   That requests `allegro:api:messaging` and `allegro:api:disputes`. Without the
   checkbox only messaging is requested; standard Allegro login scopes stay
   unchanged. The application registration must allow the requested permissions.
5. Edit the text/delay, acknowledge the limitation, then **Wlacz od teraz**.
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
(offset for ordinary threads/disputes, page token for purchase problems), with
a two-minute exclusive lease. Queued due replies are handled before scanning.
The delay defaults to 10 minutes, configurable 1-60, but is a minimum, not a
delivery deadline. Multiple accounts, a message backlog, network latency or
provider throttling can extend it. Monitor last-check/error and pending history;
increase scheduled capacity with a bounded queue before offering strict latency
to many sellers. There is deliberately no promise of quality-metric coverage.

To stop scheduled operation globally, set the flag false. To stop one account,
use **Wylacz**; this does not need working Allegro credentials or an active plan.
Do not delete the job ledger to retry an uncertain send: it prevents duplicates.
Removing the menu is not a substitute for disabling the scheduled module.

## Verification

All tests below mock external calls; none send customer messages:

```text
node scripts/test-autoresponder.mjs
node scripts/test-autoresponder-api.mjs
node scripts/test-autoresponder-channels.mjs
PGLITE_MODULE=<path to PGlite dist/index.js> node scripts/test-autoresponder-sql.mjs
PGLITE_MODULE=<path to PGlite dist/index.js> node scripts/test-autoresponder-channels-sql.mjs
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
