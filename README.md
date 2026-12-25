# Smart Kirana

A Hindi and English shop khata you run by speaking, tapping or taking a photo.

## Run it
Double-click `start.bat`, then open http://localhost:3000 in Chrome.

## Add the AI keys
1. Copy `.env.example` to `.env.local`.
2. Fill in `ANTHROPIC_API_KEY` (understands sentences, reads photos) and `SARVAM_API_KEY` (Indian-language speech, needed for clips recorded offline).
3. Close the black window and run `start.bat` again.

Without keys: voice uses Chrome's own speech service, sentences go through a basic rule-based reader, and photos open a labelled sample.

## Open it on a phone with a link
GitHub stores the code but cannot run this app, because it has a small server part. Vercel runs it free:
1. Open https://vercel.com/new and choose Continue with GitHub.
2. Pick `smart-kirana`, press Import, then Deploy. Change no settings.
3. Open the link it gives you in Chrome on the phone. Menu > Add to Home screen installs it.

The khata is saved separately on each phone or laptop. If you add the AI keys in Vercel, also set `ACCESS_CODE` (numbers only), or strangers could use up your credit.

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

If the mic fails on stage, use the sample sentences at the bottom of Home.

## Tests
`npm test` for shop logic. With the app running: `npm run eval`, `node tests/mic.mjs`, `node tests/queue.mjs`, `node tests/walk.mjs <folder>`, `node tests/features.mjs <folder> phone|laptop`.

The rate limit in `src/server/guard.ts` is per server copy, so it is only a light brake online.
