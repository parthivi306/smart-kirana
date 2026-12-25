# Smart Kirana

A Hindi and English shop khata you run by speaking, tapping or taking a photo.

## What it does
- Sales, udhaar, goods, expenses and payments by voice, photo or big buttons. Nothing is written until the owner approves.
- Stock with expiry (oldest sold first), running-out list, wholesaler khata, cash check, profit and loss.
- Accounts with a mobile number and PIN: the khata is copied to PostgreSQL and follows him to a new phone. Works offline and catches up later.
- UPI QR for the shop or for one customer's balance.
- Shop loan readiness and a downloadable business statement. **Demo only: no lender is connected.**

## Run it
Double-click `start.bat`, then open http://localhost:3000 in Chrome.

## Add the AI keys
1. Copy `.env.example` to `.env.local`.
2. Fill in `ANTHROPIC_API_KEY` (understands sentences, reads photos) and `SARVAM_API_KEY` (Indian-language speech, needed for clips recorded offline).
3. Close the black window and run `start.bat` again.

Without keys: voice uses Chrome's own speech service, sentences go through a basic rule-based reader, and photos open a labelled sample.

## Accounts and the database
The phone's own database (IndexedDB) is what the app reads and writes, so it works with no network. A signed-in shop also has a copy in PostgreSQL.

- On a laptop nothing needs installing: PostgreSQL runs inside the app (PGlite) and keeps its files in `.data/`.
- With `DATABASE_URL` set, that server is used instead.
- To see the tables, double-click `tables.bat` (or `npm run tables`).

Tables: `shops`, `sessions`, `login_failures`, `items`, `customers`, `suppliers`, `entries`, `entry_lines`, `batches`, `closings`, `loan_requests`. Entries are only ever added; a cancelled entry gets a reversing one.

Sign-in: PINs and recovery codes are hashed with scrypt, sessions are hashed tokens in an HttpOnly cookie, and wrong tries are limited. Phone numbers are not yet verified by SMS.

## Open it on a phone with a link
GitHub stores the code but cannot run this app, because it has a small server part. Vercel runs it free:
1. Open https://vercel.com/new and choose Continue with GitHub.
2. Pick `smart-kirana`, press Import, then Deploy. Change no settings.
3. Open the link it gives you in Chrome on the phone. Menu > Add to Home screen installs it.

For accounts on that link, add a database: in the Vercel project open Storage, create a Postgres database (Neon), connect it to the project and redeploy. Without it the app still works, and says accounts are coming later.

To use the AI keys on that link, set `ACCESS_CODE` too (numbers only, 8 or more). Without it the hosted app ignores the keys, so strangers cannot use up your credit. Enter the code once in the app under More.

## Try it on an Android phone with a cable
The microphone only works on `https` or `localhost`, so use a USB cable:
1. On the phone, turn on Developer options > USB debugging, and connect it.
2. On the computer, open `chrome://inspect/#devices` > Port forwarding, add `3000` to `localhost:3000`, and enable it.
3. On the phone, open `http://localhost:3000` in Chrome.

## 2-minute demo
1. **Problem (15 s).** "He keeps everything in a notebook."
2. **Speak (30 s).** Hold the button: "Sharma ji ke naam pe do kilo aata aur ek Fortune tel likh do." Tap *Sahi hai*. Then "ek tel": it asks which oil instead of guessing.
3. **Old notebook (25 s).** Photo > Purana udhaar panna. The unsure row must be checked first.
4. **No network (20 s).** Turn on airplane mode, speak, show the waiting entry.
5. **3 jobs (20 s).** Expired bread > write off. Good Day biscuit > offer price, never below cost.
6. **Munim ji (10 s).** "Is mahine ka munafa kitna hai?" Code calculates every number.
7. **Lost phone (20 s).** Sign in on a second phone: the khata is there.
8. **Loan (15 s).** Home > Shop loan. Say first that the lenders are made up.

If the mic fails on stage, use the sample sentences at the bottom of Home.

## Tests
`npm test` covers the shop's sums, accounts, copying between phones and the PostgreSQL protocol. With the app running, the browser tests are `npm run eval`, `node tests/mic.mjs`, `node tests/queue.mjs`, `node tests/walk.mjs <folder>`, `node tests/features.mjs <folder> phone|laptop`, `node tests/account.mjs <folder>` and `node tests/edges.mjs <folder>`. The last two create shops, so run them against a throwaway database (`PGLITE_DIR`).

The rate limit on the AI routes (`src/server/guard.ts`) is per server copy, so it is only a light brake online. The sign-in limit is kept in the database.
