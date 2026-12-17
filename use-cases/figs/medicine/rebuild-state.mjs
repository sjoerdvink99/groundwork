import { chromium } from "playwright";
const CID = "240789f7-0e29-46f3-8372-582638b4275c";
const CLAIM = "Redesigned IL-2 improves patient outcomes when added to an existing immunotherapy drug";
const ctx = await chromium.launchPersistentContext("./profile", {
  headless: true, viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
const page = ctx.pages()[0] ?? await ctx.newPage();
await page.goto(`http://localhost:5173/corpus/${CID}`, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(5000);

await page.locator('button[title="Clear canvas"]').click();
await page.waitForTimeout(800);
for (const label of ["Clear", "Confirm", "Yes", "Delete"]) {
  const b = page.getByRole("button", { name: label, exact: true });
  if (await b.count() && await b.first().isVisible()) { await b.first().click(); break; }
}
await page.waitForTimeout(2000);
console.log("nodes after clear:", await page.locator(".react-flow__node").count());

await page.locator('button[title="Add node"]').click();
await page.waitForTimeout(600);
await page.locator("button").filter({ hasText: /^claim — circleClaim$/ }).first().click();
await page.waitForTimeout(1200);
const ta = page.locator('textarea[placeholder="State a claim to test against the corpus…"]');
await ta.waitFor({ timeout: 15000 }); await ta.click(); await ta.fill(CLAIM);
await page.keyboard.press("Meta+Enter");
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Find evidence" }).first().click();
console.log("running evidence…");
await page.waitForFunction(() => /\+16/.test(document.body.innerText), null, { timeout: 300000 });
await page.waitForTimeout(6000);
console.log("tally:", await page.evaluate(()=> (document.body.innerText.match(/\+\d+\s*\/?\s*−\d+/g)||[])[0]));

// expand the trial argument from its opposing rebuttal
const clicked = await page.evaluate(() => {
  const n = [...document.querySelectorAll(".react-flow__node")].find(e => (e.innerText||"").includes("Further assessment is needed"));
  if (!n) return "no pill";
  const b = [...n.querySelectorAll("button")].find(b => /Show argument structure/.test(b.getAttribute("title")||""));
  if (!b) return "no btn"; b.click(); return b.innerText.trim();
});
console.log("expanded:", clicked);
await page.waitForTimeout(3000);
await page.locator('button[title^="Tidy layout"]').click();
await page.waitForTimeout(3000);
console.log("nodes:", await page.locator(".react-flow__node").count(),
            "| tally:", await page.evaluate(()=> (document.body.innerText.match(/\+\d+\s*\/?\s*−\d+/g)||[])[0]));
await ctx.close();
