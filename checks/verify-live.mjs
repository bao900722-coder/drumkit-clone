// checks/verify-live.mjs — Drumkit Clone's own functional gate.
// verify_live runs it after the platform's real-use steps, against the
// deployed site: SHIPSITE_URL (deployed origin), SHIPSITE_BROWSER
// ("chromium" | "webkit") and SHIPSITE_FIXTURES (real-input manifest).
// Chromium additionally repeats the core job on a phone viewport (390x844,
// touch, no WebGPU). One VERIFY_LIVE line at the end; exit 0 only when every
// control, download, real-input run, the contact form and every internal
// link passed.
import { chromium, webkit } from "playwright";
import { readFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:5955").replace(/\/+$/, "");
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const NOISE = /\[Report Only\]|delivered in report-only mode/i;
const TOOL = '[data-capability="kit-slicer"]';
const controls = [], downloads = [], realInput = [], overflow = [], consoleErrors = [], failedRequests = [];
let failed = false;

function pickFixture() {
  const mp = process.env.SHIPSITE_FIXTURES;
  if (mp) {
    try {
      const mf = JSON.parse(readFileSync(mp, "utf8"));
      const list = mf.assignments ?? [];
      const a = list.find((x) => x.tool === "kit-slicer") ?? list[0];
      const id = a?.fixture ?? Object.keys(mf.fixtures ?? {})[0];
      const fx = id ? mf.fixtures?.[id] : null;
      if (fx?.file) return { file: path.join(process.cwd(), mf.dir, fx.file), id };
    } catch { /* fall through to local */ }
  }
  const local = ".cache/fixtures/drum-loop-120.wav";
  try { readFileSync(local); return { file: path.join(process.cwd(), local), id: "local-drum-loop-120" }; }
  catch { return null; }
}

function watch(page, tag) {
  page.on("console", (m) => {
    if (m.type() === "error" && !NOISE.test(m.text())) consoleErrors.push(`${tag}: ${m.text().slice(0, 160)}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(`${tag}: ${String(e).slice(0, 160)}`));
  page.on("requestfailed", (r) => {
    const u = r.url();
    if (u.startsWith(BASE)) failedRequests.push(`${tag}: ${r.failure()?.errorText ?? "failed"} ${u.slice(BASE.length) || "/"}`);
  });
  page.on("response", (res) => {
    const u = res.url();
    if (u.startsWith(BASE) && res.status() >= 400) failedRequests.push(`${tag}: ${res.status()} ${u.slice(BASE.length) || "/"}`);
  });
}

async function step(name, fn) {
  try {
    const d = await fn();
    controls.push({ name, ok: true, detail: typeof d === "string" ? d.slice(0, 110) : "ok" });
  } catch (e) {
    failed = true;
    controls.push({ name, ok: false, detail: String(e?.message ?? e).split("\n")[0].slice(0, 110) });
  }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); return true; };

async function overflowPx(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
async function checkOverflow(page, label, width) {
  const px = await overflowPx(page);
  if (px > 1) { overflow.push({ page: label, width, px }); return `${label} ${px}px OVER`; }
  return `${label} fits ${width}px`;
}
async function waitState(page, want, timeout) {
  await page.waitForFunction(({ sel, want }) => {
    const el = document.querySelector(sel);
    return !!el && want.includes(el.getAttribute("data-state"));
  }, { sel: TOOL, want }, { timeout });
}

// Upload the real file, slice, and read the kit back off the page.
async function runKit(page, fixture, { sliceTimeout = 480000 } = {}) {
  const t0 = Date.now();
  await page.setInputFiles('input[data-tool-input="dkcfile"]', fixture.file);
  await waitState(page, ["ready"], 120000);
  const progP = page
    .waitForFunction(() => {
      const now = Number(document.querySelector(".ss-progress")?.getAttribute("aria-valuenow") ?? 0);
      return now > 0 && now < 100;
    }, undefined, { timeout: 30000 })
    .then(() => true, () => false);
  await page.click(".ss-slice");
  const progSeen = await progP;
  await waitState(page, ["success"], sliceTimeout);
  const pads = await page.locator(".ss-pad:not([disabled])").count();
  const buckets = await page.evaluate(() =>
    [...new Set([...document.querySelectorAll(".ss-pad[data-bucket]:not([disabled])")].map((p) => p.getAttribute("data-bucket")))]
  );
  const bpm = await page.evaluate(() =>
    ([...document.querySelectorAll("p, span, div")].map((e) => e.textContent ?? "").find((t) => /BPM/.test(t) && t.length < 200) ?? "").trim()
  );
  return { seconds: (Date.now() - t0) / 1000, pads, buckets, bpm: bpm.slice(0, 80), progSeen };
}

async function padToggleOnce(page, nth) {
  const pad = page.locator(".ss-pad:not([disabled])").nth(nth);
  await pad.click();
  await page.waitForFunction(() => {
    const p = document.querySelector(".ss-pad.play");
    return !!p && p.getAttribute("aria-pressed") === "true";
  }, undefined, { timeout: 4000 });
}
async function padStop(page) {
  await page.locator(".ss-pad.play").first().click();
  await page.waitForFunction(() => !document.querySelector(".ss-pad.play"), undefined, { timeout: 4000 });
}

async function exportZip(page, name) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), page.click('.ss-export[data-export="zip"]')]);
  const buf = readFileSync(await dl.path());
  must(buf.subarray(0, 2).toString("latin1") === "PK", `zip magic was ${JSON.stringify(buf.subarray(0, 2).toString("latin1"))}`);
  must(buf.length > 10000, `zip too small: ${buf.length}B`);
  must(/\.zip$/i.test(dl.suggestedFilename() ?? ""), `name ${dl.suggestedFilename()}`);
  downloads.push({ name, ok: true, type: "ZIP", bytes: buf.length });
  return `${dl.suggestedFilename()} ${buf.length}B`;
}

async function exportWav(page, name) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), page.click('.ss-export[data-export="wav"]')]);
  const buf = readFileSync(await dl.path());
  must(buf.subarray(0, 4).toString("latin1") === "RIFF", `wav magic was ${JSON.stringify(buf.subarray(0, 4).toString("latin1"))}`);
  must(buf.length > 10000, `wav too small: ${buf.length}B`);
  must(/\.wav$/i.test(dl.suggestedFilename() ?? ""), `name ${dl.suggestedFilename()}`);
  downloads.push({ name, ok: true, type: "WAV", bytes: buf.length });
  return `${dl.suggestedFilename()} ${buf.length}B`;
}

async function desktopRun(browser, fixture, { phone = false, chrome = false } = {}) {
  const tag = phone ? "phone" : (BROWSER === "webkit" ? "webkit" : "desktop");
  const vw = phone ? 390 : 1440, vh = phone ? 844 : 900;
  const ctx = await browser.newContext(phone
    ? { viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true }
    : { viewport: { width: vw, height: vh } });
  if (phone) await ctx.addInitScript(() => { try { delete Navigator.prototype.gpu; } catch { /* none */ } });
  const page = await ctx.newPage();
  watch(page, tag);

  await step(`${tag}:tool-first-screen`, async () => {
    const res = await page.goto(BASE + "/");
    must(res?.ok() !== false, `home status ${res?.status()}`);
    await page.waitForSelector(TOOL, { timeout: 30000 });
    const box = await page.locator(TOOL).first().boundingBox();
    must(box && box.y < vh - 60, `tool starts at y=${Math.round(box?.y ?? -1)}`);
    const prim = await page.locator(".ss-slice").first().boundingBox();
    must(prim && prim.y + prim.height <= vh, `primary below fold (${Math.round(prim?.y + prim?.height ?? -1)} > ${vh})`);
    const h1 = (await page.locator("h1").first().textContent()) ?? "";
    must(h1.trim().length > 0, "no h1");
    return `h1=${h1.trim().slice(0, 40)}`;
  });
  await step(`${tag}:chrome`, async () => {
    const nav = await page.locator("header a").count();
    const foot = await page.locator("footer a").count();
    const skip = await page.locator("a.ss-skip, .ss-skip").count();
    must(nav >= 1, `header links ${nav}`);
    must(foot >= 2, `footer links ${foot}`);
    must(skip >= 1, "no skip link");
    return `nav ${nav}, footer ${foot}`;
  });
  await step(`${tag}:overflow`, () => checkOverflow(page, tag, vw));
  if (!phone) {
    await step(`${tag}:idle-not-ready`, async () => {
      const st = await page.getAttribute(TOOL, "data-state");
      must(st === "empty", `initial state ${st}`);
      const dis = await page.getAttribute(".ss-slice", "aria-disabled");
      must(dis === "true" || (await page.locator(".ss-slice").first().isDisabled()), `idle primary enabled`);
      return `state=${st}, primary not ready`;
    });
  }

  let kit = null;
  await step(`${tag}:example-loop`, async () => {
    const credit = await page.locator("[data-shipsite-example-credit]").first().textContent();
    must(/Schönherr|Schonherr/.test(credit ?? ""), `credit names no author: ${(credit ?? "").slice(0, 60)}`);
    const href = await page.locator("[data-shipsite-example-credit] a").first().getAttribute("href");
    must(/commons\.wikimedia\.org/.test(href ?? ""), "credit links no source");
    await page.click("[data-shipsite-example]");
    await waitState(page, ["working", "success"], 30000);
    await waitState(page, ["success"], 180000);
    const pads = await page.locator(".ss-pad:not([disabled])").count();
    must(pads > 0, "example produced no pads");
    return `example → ${pads} pads, credit ok`;
  });
  await step(`${tag}:real-upload-slice`, async () => {
    must(fixture, "no fixture available");
    kit = await runKit(page, fixture);
    must(kit.pads > 0, `no pads after slice`);
    return `${kit.pads} pads [${kit.buckets}] in ${kit.seconds.toFixed(1)}s`;
  });
  if (!phone) {
    realInput.push({
      tool: "kit-slicer",
      fixtures: fixture ? [fixture.id] : [],
      ok: !!kit?.pads,
      finished: true,
      seconds: Math.round(kit?.seconds ?? 0),
      detail: `${kit?.pads} pads [${kit?.buckets}], ${kit?.bpm}`,
    });
    await step("progress-during-slice", () => must(kit?.progSeen, "no progress value seen while slicing"));
    await step("bpm-line-estimated", () => {
      must(/BPM/.test(kit?.bpm ?? ""), `no BPM line (${kit?.bpm})`);
      must(/estimat|rough|≈|~/.test(kit?.bpm ?? ""), `BPM stated as exact (${kit?.bpm})`);
      return kit.bpm;
    });
    await step("pad-play", () => padToggleOnce(page, 0));
    await step("pad-stop", () => padStop(page));
    await step("keyboard-snare", async () => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("s");
      await page.waitForFunction(() => !!document.querySelector('.ss-pad.play[data-bucket="snare"]'), undefined, { timeout: 4000 });
      return "s → snare";
    });
    await step("keyboard-kick", async () => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press(" ");
      await page.waitForFunction(() => !!document.querySelector('.ss-pad.play[data-bucket="kick"]'), undefined, { timeout: 4000 });
      return "Space → kick";
    });
    await step("key-remap", async () => {
      await page.locator(".keybtn").first().click();
      await page.keyboard.press("q");
      await page.waitForFunction(() => (document.querySelector(".keybtn")?.textContent ?? "").trim().toUpperCase() === "Q", undefined, { timeout: 4000 });
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("q");
      await page.waitForFunction(() => !!document.querySelector(".ss-pad.play"), undefined, { timeout: 4000 });
      return "first pad remapped to Q and plays";
    });
    await step("slice-rows-play", async () => {
      const rows = await page.locator(".ss-slice-row").count();
      must(rows >= 6, `only ${rows} slice rows`);
      const row = page.locator(".ss-slice-row").first();
      await row.click();
      await page.waitForFunction(() => document.querySelector(".ss-slice-row")?.getAttribute("aria-pressed") === "true", undefined, { timeout: 4000 });
      await page.locator(".ss-slice-row").first().click();
      await page.waitForFunction(() => document.querySelector(".ss-slice-row")?.getAttribute("aria-pressed") !== "true", undefined, { timeout: 4000 });
      return `${rows} rows, first toggles play`;
    });
    await step("sensitivity-reslice", async () => {
      await page.locator(".ss-tool-more summary").click();
      const before = await page.locator(".ss-pad:not([disabled])").count();
      await page.locator("#sens").fill("9");
      await waitState(page, ["working", "ready"], 15000).catch(() => {});
      await waitState(page, ["success"], 120000);
      await page.waitForTimeout(400);
      const after = await page.locator(".ss-pad:not([disabled])").count();
      must(after > 0, "no pads after reslice");
      return `sens 9 → ${before}→${after} pads`;
    });
    await step("add-audio-opens", async () => {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 10000 }), page.click(".ss-addaudio")]);
      must(chooser.isMultiple() === false, "unexpected multi chooser");
      await chooser.setFiles(fixture.file);
      await waitState(page, ["ready"], 120000);
      await page.click(".ss-slice");
      await waitState(page, ["success"], 480000);
      const pads = await page.locator(".ss-pad:not([disabled])").count();
      must(pads > 0, "no pads after add-audio reslice");
      return `re-sliced, ${pads} pads`;
    });
    await step("export-zip", async () => exportZip(page, "kit-zip"));
    await step("export-wav", async () => exportWav(page, "kit-wav"));
    await step("loop-fits-1440", async () => {
      const fits = await page.evaluate((vh) => {
        const parts = [".ss-filebar", ".ss-slice", ".ss-pads", ".ss-resulton", '.ss-export[data-export="zip"]', '.ss-export[data-export="wav"]'];
        return parts.map((s) => {
          const el = document.querySelector(s);
          if (!el) return `${s}:missing`;
          const b = el.getBoundingClientRect().bottom;
          return b <= vh ? null : `${s}:${Math.round(b)}`;
        }).filter(Boolean);
      }, vh);
      must(fits.length === 0, `below fold: ${fits.join(", ")}`);
      return "file, primary, pads, result, export inside 900px";
    });
    await step("404-html", async () => {
      // Probed via page.request on purpose: the request context does not emit
      // page network events, so this intentional 404 never lands in the
      // failed-request watch. A wrong URL must return 404 HTML with a home link.
      const res = await page.request.get(BASE + "/no-such-page/");
      must(res.status() === 404, `status ${res.status()}`);
      const body = await res.text();
      must(/404|not found/i.test(body), "404 page has no text");
      must(/href="\//.test(body), "404 page has no home link");
      return "404 with HTML + home link";
    });
    await step("internal-links", async () => {
      await page.goto(BASE + "/");
      const hrefs = await page.evaluate(() =>
        [...new Set([...document.querySelectorAll('a[href^="/"]')]
          .map((a) => (a.getAttribute("href") ?? "").split("#")[0].split("?")[0])
          .filter(Boolean))]
      );
      const bad = [];
      for (const h of hrefs.slice(0, 40)) {
        const res = await page.request.get(BASE + h);
        if (res.status() >= 400) bad.push(`${res.status()} ${h}`);
      }
      must(bad.length === 0, bad.join("; ").slice(0, 110));
      return `${Math.min(hrefs.length, 40)} links OK`;
    });
    await step("pages-load", async () => {
      for (const p of ["/about/", "/privacy/", "/terms/", "/cookies/"]) {
        const res = await page.goto(BASE + p);
        must(res?.status() === 200, `${p} status ${res?.status()}`);
        const h1 = ((await page.locator("h1").first().textContent()) ?? "").trim();
        must(h1.length > 0, `${p} empty h1`);
        const px = await overflowPx(page);
        must(px <= 1, `${p} overflow ${px}px`);
      }
      return "about/privacy/terms/cookies 200 + h1";
    });
    await step("contact-form", async () => {
      const res = await page.goto(BASE + "/contact/");
      must(res?.status() === 200, `contact status ${res?.status()}`);
      await page.locator('form[data-shipsite-contact] input[name="email"]').fill("verify-live@example.com");
      await page.locator('form[data-shipsite-contact] textarea[name="message"]').fill("Automated verify-live check: please ignore.");
      await Promise.all([
        page.waitForFunction(() => /received|thank|sent/i.test(document.querySelector('[data-shipsite-status]')?.textContent ?? ""), undefined, { timeout: 30000 }),
        page.locator('form[data-shipsite-contact] button[type="submit"]').click(),
      ]);
      return (await page.locator('[data-shipsite-status]').textContent() ?? "").trim().slice(0, 60);
    });
  }
  if (phone) {
    await step("phone:pad-tap", async () => {
      await page.locator(".ss-pad:not([disabled])").first().tap().catch(() => page.locator(".ss-pad:not([disabled])").first().click());
      await page.waitForFunction(() => !!document.querySelector(".ss-pad.play"), undefined, { timeout: 4000 });
      await page.locator(".ss-pad.play").first().tap().catch(() => page.locator(".ss-pad.play").first().click());
      return "tap plays and stops a pad";
    });
    await step("phone:export", async () => {
      const z = page.locator('.ss-export[data-export="zip"]');
      await z.scrollIntoViewIfNeeded();
      must(await z.isVisible(), "zip export not visible");
      return await exportZip(page, "kit-zip-phone");
    });
    await step("phone:export-wav", async () => {
      const w = page.locator('.ss-export[data-export="wav"]');
      must(await w.isVisible(), "wav export not visible");
      return await exportWav(page, "kit-wav-phone");
    });
  }
  await ctx.close();
}

(async () => {
  const fixture = pickFixture();
  const launcher = BROWSER === "webkit" ? webkit : chromium;
  const browser = await launcher.launch();
  try {
    await desktopRun(browser, fixture, { chrome: BROWSER !== "webkit" });
    if (BROWSER !== "webkit") await desktopRun(browser, fixture, { phone: true });
  } finally {
    await browser.close();
  }
  const ok = !failed && consoleErrors.length === 0 && failedRequests.length === 0 && overflow.length === 0;
  console.log("VERIFY_LIVE " + JSON.stringify({
    controls, downloads, realInput, overflow, consoleErrors, failedRequests,
  }));
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error("VERIFY_LIVE crashed:", e);
  process.exit(1);
});
