import { chromium } from "playwright";
const CID = "240789f7-0e29-46f3-8372-582638b4275c";
const STEPS = Number(process.env.STEPS ?? 5);
const TX    = Number(process.env.TX ?? 0.40);   // C1 position across the canvas pane
const TY    = Number(process.env.TY ?? 0.52);
const W = Number(process.env.W ?? 1600), H = Number(process.env.H ?? 1000);
const OUT   = process.env.OUT ?? "final-teaser.png";

const ctx = await chromium.launchPersistentContext("./profile", {
  headless: true, viewport: { width: W, height: H }, deviceScaleFactor: 3 });
const page = ctx.pages()[0] ?? await ctx.newPage();
await page.goto(`http://localhost:5173/corpus/${CID}`, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(5000);

// 1. frame the canvas
await page.locator('button[title="Fit view"]').click();
await page.waitForTimeout(1200);
for (let i=0;i<STEPS;i++){ await page.locator('button[title="Zoom in"]').click(); await page.waitForTimeout(420); }
await page.waitForTimeout(900);

// 2. centre C1 (pan must happen BEFORE selecting the document — dragging the pane clears selection)
const pane = await page.locator(".react-flow__pane").boundingBox();
const c1 = await page.evaluate(() => {
  const n = [...document.querySelectorAll(".react-flow__node")].find(e => (e.innerText||"").includes("Redesigned IL-2 improves"));
  if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 };
});
if (c1) {
  const sx = pane.x + pane.width*0.5, sy = pane.y + pane.height*0.80;
  await page.mouse.move(sx, sy); await page.mouse.down();
  await page.mouse.move(sx + (pane.x + pane.width*TX - c1.x), sy + (pane.y + pane.height*TY - c1.y), { steps: 24 });
  await page.mouse.up();
}
await page.waitForTimeout(900);

// 3. select the trial document last, so the substrate keeps its highlight
await page.getByText("diab-et-al-2023", { exact: false }).first().click().catch(()=>{});
await page.waitForTimeout(2600);
await page.evaluate(() => {
  const p = [...document.querySelectorAll("p.gw-passage")].find(e => (e.textContent||"").includes("The ORR per BICR was 27.7%"));
  if (p) p.scrollIntoView({ block: "center" });
});
await page.waitForTimeout(1500);

// 4. hover the trial document last — the substrate highlight is a hover bridge, not a selection
const item = page.getByText("diab-et-al-2023", { exact: false }).first();
await item.scrollIntoViewIfNeeded().catch(()=>{});
await item.hover().catch(()=>{});
await page.waitForTimeout(1800);

const st = await page.evaluate(() => ({
  ledger: document.body.innerText.includes("SUPPORTING"),
  tally: (document.body.innerText.match(/\+16\s*\/?\s*−4/) || [null])[0],
  faded: !!document.querySelector(".react-flow__node"),
}));
console.log("state:", JSON.stringify(st));
await page.screenshot({ path: OUT });
console.log("wrote", OUT);
await ctx.close();
