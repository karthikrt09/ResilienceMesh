// The information overlay and calm start page (ADR-027), on all three sites: everything
// that is not the ask box opens in one modal overlay with tabs; California is named in the
// title and a badge; the safety notice stays on the page.
// Run: npm run test:e2e
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URLS, askResilienceMesh, openPage, startAll } from "./harness.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

const SITES = {
  resiliencemesh: ["about", "how", "ai", "activity"],
  firescan: ["about", "data", "agents", "ai", "activity"],
  shelterfind: ["about", "data", "agents", "ai", "activity"],
};

for (const [site, tabs] of Object.entries(SITES)) {
  test(`${site}: a calm start page; About opens the overlay, tabs switch by keyboard, Escape closes and focus returns`, async () => {
    const { page, context, errors } = await openPage(env.browser, URLS[site]);
    // California in the title and the badge beside the logo.
    assert.match(await page.title(), /California/);
    assert.equal(await page.getAttribute(".ca-badge", "aria-label"), "California only");
    // The safety notice stays on the page itself, not in the overlay.
    const banner = await page.innerText(".safety-banner");
    assert.match(banner, /Demonstration only/);
    assert.match(banner, /Call 911/);
    // The judge note and the AI notice are not on the start page until asked for.
    assert.equal(await page.isVisible("#judge-note"), false);
    assert.equal(await page.isVisible(".ai-note"), false);
    assert.equal(await page.evaluate(() => document.querySelector("#info").open), false);

    const link = page.locator(".lead .lead-link");
    await link.click();
    assert.equal(await page.evaluate(() => document.querySelector("#info").open), true);
    assert.equal(await page.isVisible("#judge-note"), true);
    assert.match(await page.innerText(".ai-note"), /Experimental AI demo/);
    assert.equal(await page.getAttribute("#tab-about", "aria-selected"), "true");
    assert.equal(await page.evaluate(() => document.activeElement.id), "tab-about");
    // Only the selected panel shows.
    const shown = await page.evaluate(() => [...document.querySelectorAll("#info [role=tabpanel]")].filter((panel) => !panel.hidden).map((panel) => panel.dataset.tab));
    assert.deepEqual(shown, ["about"]);
    // Arrow keys walk the tabs, End wraps to the last, ArrowRight wraps to the first.
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getAttribute(`#tab-${tabs[1]}`, "aria-selected"), "true");
    assert.equal(await page.innerText("#info-title"), await page.getAttribute(`#tab-${tabs[1]}`, "data-title"));
    await page.keyboard.press("End");
    assert.equal(await page.getAttribute(`#tab-${tabs.at(-1)}`, "aria-selected"), "true");
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getAttribute("#tab-about", "aria-selected"), "true");
    // The page behind is inert while the overlay is open.
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.querySelector("#info").open), false);
    await page.waitForFunction(() => document.activeElement.classList.contains("lead-link"), null, { timeout: 2000 });

    // ⚙ AI model opens the AI tab with the settings open.
    await page.click("#open-ai-settings");
    assert.equal(await page.getAttribute("#tab-ai", "aria-selected"), "true");
    assert.equal(await page.evaluate(() => document.querySelector("#ai-settings").open), true);
    await page.click("[data-overlay-close]");
    assert.equal(await page.evaluate(() => document.querySelector("#info").open), false);
    assert.deepEqual(errors, [], errors.join("\n"));
    await context.close();
  });
}

test("every site: a note under the ask box says the demo needs no key and a visitor's own key stays in their browser", async () => {
  for (const site of ["resiliencemesh", "firescan", "fireweather", "shelterfind"]) {
    const { page, context, errors } = await openPage(env.browser, URLS[site]);
    const note = page.locator(".ask-extras .byok-note");
    assert.equal(await note.isVisible(), true, site);
    assert.match(await note.innerText(), /The demo assistant is free and needs no key\. For answers from a real AI, connect your own provider under ⚙ AI model: your key stays in your browser and is never sent to this site\./, site);
    await note.getByRole("button", { name: "⚙ AI model" }).click();
    assert.equal(await page.evaluate(() => document.querySelector("#info").open), true, site);
    assert.equal(await page.getAttribute("#tab-ai", "aria-selected"), "true", site);
    assert.deepEqual(errors, [], site);
    await context.close();
  }
});

test("every site: one top menu row with About and AI model beside the page links, and no separate Demo label", async () => {
  // ShelterFind's five items may wrap on a phone; the others keep one row there too.
  for (const [site, width] of [["resiliencemesh", 1280], ["firescan", 1280], ["fireweather", 1280], ["shelterfind", 1280], ["resiliencemesh", 390], ["firescan", 390], ["fireweather", 390]]) {
    const { page, context, errors } = await openPage(env.browser, URLS[site]);
    await page.setViewportSize({ width, height: 800 });
    assert.equal(await page.locator(".status-pill").count(), 0, site);
    // About and AI model are menu items in the same list as the page links.
    assert.equal(await page.locator(".nav-links #open-about").count(), 1, site);
    assert.equal(await page.locator(".nav-links #open-ai-settings").count(), 1, site);
    // Every menu item sits on one row: the same vertical centre.
    const centres = await page.$$eval(".nav-links > li > a, .nav-links > li > button", (els) => els.map((el) => { const r = el.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }));
    assert.ok(Math.max(...centres) - Math.min(...centres) <= 2, `${site} ${width}: ${centres}`);
    // Nothing scrolls sideways.
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${site} ${width}`);
    await page.click("#open-ai-settings");
    assert.equal(await page.getAttribute("#tab-ai", "aria-selected"), "true", site);
    assert.deepEqual(errors, [], site);
    await context.close();
  }
});

test("resiliencemesh: the Agent sites menu lists the three partner sites and closes on Escape and a click elsewhere", async () => {
  for (const width of [1280, 390, 320]) {
    const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
    await page.setViewportSize({ width, height: 800 });
    const toggle = page.locator("#agent-sites-toggle");
    const list = page.locator("#agent-sites-menu");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(await list.isVisible(), false);
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.equal(await list.isVisible(), true);
    assert.deepEqual(await list.locator("a b").allInnerTexts(), ["FireScan ↗", "FireWeather ↗", "ShelterFind ↗"]);
    // The open list stays inside the screen.
    const box = await list.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width, `${width}: ${JSON.stringify(box)}`);
    // Escape closes it and returns focus to the button.
    await page.keyboard.press("Escape");
    assert.equal(await list.isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), "agent-sites-toggle");
    // Keyboard: Enter opens it, Tab reaches the first link; a click elsewhere closes it.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "firescan-link");
    await page.mouse.click(5, 700);
    assert.equal(await list.isVisible(), false);
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.deepEqual(errors, [], String(width));
    await context.close();
  }
});

test("resiliencemesh: a #how link opens the overlay at How it works; the mesh shows each agent website's state", async () => {
  const { page, context, errors } = await openPage(env.browser, `${URLS.resiliencemesh}#how`);
  await page.waitForFunction(() => document.querySelector("#info").open);
  assert.equal(await page.getAttribute("#tab-how", "aria-selected"), "true");
  assert.equal(await page.isVisible("#how .steps-grid"), true);
  await page.keyboard.press("Escape");
  // The dialog's close event is queued, so wait for it to clear the tab's address.
  await page.waitForFunction(() => location.hash === "", null, { timeout: 2000 });
  assert.equal(await page.getAttribute("#mesh-firescan", "data-state"), "idle");
  const result = await askResilienceMesh(page, "demo-cedar-hollow", "Allow");
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(await page.getAttribute("#mesh-firescan", "data-state"), "answered");
  assert.equal(await page.getAttribute("#mesh-shelterfind", "data-state"), "answered");
  // The activity log lives in the overlay.
  await page.click('.behind-foot [data-open-tab="activity"]');
  assert.equal(await page.isVisible("#activity-list li"), true);
  assert.deepEqual(errors, [], errors.join("\n"));
  await context.close();
});
