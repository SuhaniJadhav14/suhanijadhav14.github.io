# Daily Space Telegram first slice

Bot: @SuhaniDailySpaceBot. Service: https://daily-space-telegram.onrender.com

## Activation status
Code and a Render Free web service are installed, but the service was verified with /health returning ready:false. The Telegram and Firebase secrets have NOT been configured. Do not describe chat logging as active until ready:true and the end-to-end checklist below passes.

## Hosting (Firebase stays Spark)
Render Web Service, Free compute, public repository main, root directory habit-tracker/telegram-bot, build npm install --omit=dev, start node server.mjs. Webhook delivery is used, not polling: free instances sleep on inactivity and wake-up may take 50 seconds or more. Telegram retries webhooks; message writes use a Firestore transaction and update-ID deduplication. This is not guaranteed always-on hosting. No Firebase Functions, Blaze upgrade, payment card, or paid compute is required by this code. Do not select a paid plan if a provider changes its requirements.

Set ONLY in Render's secret environment configuration (never commit .env or credentials):
- TELEGRAM_BOT_TOKEN: token issued by verified @BotFather for @SuhaniDailySpaceBot.
- TELEGRAM_WEBHOOK_SECRET: independently generated random URL-safe secret, 32–256 characters.
- FIREBASE_SERVICE_ACCOUNT_JSON: JSON key for project habit-tracker-60613. Use a dedicated least-privileged service account with only required Firebase Auth token-verification and Firestore access. Never expose the key in chat, logs, backups or the static site. Revoke unused keys.
- RENDER_EXTERNAL_URL is provided by Render; PUBLIC_URL is an alternative for other hosts.

On startup, the service validates the project ID and installs an HTTPS Telegram webhook using a secret header, private message updates only, and max_connections=1. /health must return ready:true. Startup intentionally fails closed, keeping authenticated routes disabled, when configuration is incomplete. Do not log environment values or Telegram API URLs containing credentials.

## Linking and security
Sign in to Daily Space, finish cloud sync, open Profile/account settings, then Refresh connection and Generate one-time code. Send /start CODE to @SuhaniDailySpaceBot in a private chat. Codes have 40 bits of randomness, expire after ten minutes, are stored hashed, and are consumed once transactionally. Generating another replaces the previous code. Refresh in the app to see connected status. Disconnect / cancel code removes the user's mapping, the reverse chat index and any pending code. Disconnect before deleting an account; the legacy account-deletion flow does not recursively delete integration documents. Direct Auth/Firestore administrative deletion needs integration cleanup too.

API routes /link (GET, DELETE) and /link-code (POST) require a verified non-revoked Firebase ID token and the exact app origin. The UID is derived from that token, never from a caller-supplied user ID. Client Firestore rules remain unchanged: only the authenticated owner's users/UID/state/main payload is client-accessible. Link metadata users/UID/telegram/link, hashed telegramChats index and hashed telegramCodes records are Admin-only under the existing default-deny rules. The Admin SDK bypasses rules, so service-side identity and mapping checks are mandatory. No Firebase rules relaxation is needed.

Linking records contain a Telegram chat ID: treat them as private personal data. Expired code documents do not grant access; regeneration/disconnection removes the previous one. No billed TTL feature is enabled. Maintain a manual cleanup procedure for abandoned expired codes, and remove user-scoped metadata when deleting accounts. Rate limiting is in-process and resets on restarts; this small slice is not a high-volume public bot.

## Commands
- water 3: set today's matching numeric tracker to 3 (NOT an increment).
- gym done / done gym: check off the matching habit or custom checkbox for today.
- status or /status: today's checkbox and daily numeric progress.
- help or /help: supported syntax.
Case and extra words are ignored when matching names. Exact matches win. Ambiguous matches request a full name instead of silently choosing. Unknown text gets a hint. Every successful log confirms the matched item's name, value and Asia/Kolkata date. Weekly-count trackers, backdating, undo, files, groups and natural-language AI parsing are outside this slice.

## Verification
Pure command self-tests cover checkbox variants, extra words, numeric logging, unknown text and IST midnight rollover. They run on server startup. These are NOT end-to-end tests.

Before claiming activation:
1. Confirm /health ready:true; confirm Spark still enabled and host compute Free.
2. Create a fresh temporary account using authorized test credentials, start with empty cloud data, create Gym checkbox and Water numeric tracker (goal 8 glasses).
3. Generate code, send /start CODE from a private Telegram chat; check confirmation and app Refresh shows connected. Verify an expired/reused code cannot link another chat.
4. Send gym done and water 3, verify exact confirmations and entries in the app under that account for today's IST date. Repeating water 3 must remain 3, not become 6.
5. Send status, help, an unknown name and an ambiguous name. Verify no wrong item is modified.
6. Disconnect, verify both user mapping and reverse chat index are gone, then send another log and confirm no write occurs.
7. Delete the temporary account, its state/main, any test integration/code/index documents and local test data. Never remove another user's data.
8. Check live app at 390px and 1280px, light and dark themes, profile, habits, planner calendar, existing sync and account deletion. Changes to tmb-planner/ and budget/ are prohibited.

The pre-existing app sync uses last-saved whole-document payloads; simultaneous pending app edits can overwrite a bot update. Finish cloud sync before chatting and avoid concurrent edits to the same account. Confirmation delivery can fail independently of a committed write; check status/the app before retrying a non-idempotent future command. Current set/check commands are idempotent for the same day and value.
