// Renders public/icon.svg to the PNG sizes the phone needs.
import { chromium } from "playwright-core"; import fs from "node:fs";
const b = await chromium.launch({ channel: "chrome" }), svg = fs.readFileSync("public/icon.svg", "utf8");
for (const s of [192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<style>body{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>${svg}`); await p.screenshot({ path: `public/icon-${s}.png` }); }
await b.close();
