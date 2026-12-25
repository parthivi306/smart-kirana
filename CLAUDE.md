# Smart Kirana: rules for every session

Voice-first shop assistant for a small Indian kirana owner. Judge every choice by: can he do this in a few seconds, one-handed, without typing?

1. Zero typing: voice, camera, tap, number pad. Never open the phone keyboard.
2. Nothing enters the ledger without approval. `approve()` in `src/lib/ledger.ts` is the only way in.
3. AI reads, code calculates. Money is integer paise; quantity is integer g, ml or pc. Arithmetic lives in `src/lib/engine.ts` and `money.ts`, with tests.
4. Never invent data. Missing values are asked for.
5. Never fake a capability. Label demo, simulated and coming-soon things on screen.
6. The phone (IndexedDB) is the working copy and works offline. Only a signed-in shop also has a copy in PostgreSQL (`src/server`), and every query is tied to that shop. Never claim that no data leaves the phone.
7. Ledger is append-only: undo adds a reversal.
8. Every visible string goes in `src/i18n/hi.ts` and `en.ts`.
9. Prompts and parsing stay in `src/server`. Keys only in `.env.local`.
10. Never edit an expected answer in `eval/` to make it pass. Report measured numbers only.
11. Touch targets at least 56px, body text at least 18px, design for 360px first.
12. The loan screen is a demo until a lender signs: nothing is sent to anyone, and it says so.

Commands: `npm test`, `npm run typecheck`, `npm run build`, `npm start`, `npm run tables`; with the app running: `npm run eval`, `node tests/mic.mjs`, `node tests/queue.mjs`, `node tests/walk.mjs <folder>`, `node tests/features.mjs <folder> phone|laptop`, `node tests/account.mjs <folder>`, `node tests/edges.mjs <folder>`. The last two create shops: start the app with `PGLITE_DIR` pointing somewhere throwaway.
Node is a portable copy in `%LOCALAPPDATA%\node-portable`, not on PATH. `start.bat` sets it up.
On screen, never mention API keys or providers. Say a missing feature is coming in a future version.
The page is marked notranslate: Chrome's translation breaks labels and React.
Public repo on GitHub (`smart-kirana`). Never commit `HOW_IT_WORKS.md`, `.env.local` or `.data/`.
