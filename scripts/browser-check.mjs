// End-to-end check in a real browser: loads dist/ into a throwaway Chrome or Edge profile, plays through Demo Mode,
// checks the rules that matter, and saves screenshots to docs/screenshots/.
// The scenarios don't depend on each other, so each gets its own browser and they run side by side. The slowest takes
// about 70 s, because it waits out a real 1-minute sprint.
// Usage: npm run check:browser [-- play firstrun permission reset background camera nudge]   (set BROWSER=path/to/chrome.exe to choose the browser)

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const dist = join(root, "dist");
const shots = join(root, "docs", "screenshots");
const exe = [
  process.env.BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));
assert.ok(exe, "No Chrome or Edge found. Set BROWSER to its path.");
assert.ok(existsSync(join(dist, "manifest.json")), "Run npm run build first.");
mkdirSync(shots, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A throwaway browser with SitWise loaded, and its panel open in a tab. */
async function launch({ allowCamera = true } = {}) {
  const profile = mkdtempSync(join(tmpdir(), "sitwise-check-"));
  // The pipe (fds 3 and 4) is needed for Extensions.loadUnpacked.
  const browser = spawn(
    exe,
    [
      "--headless=new",
      "--remote-debugging-pipe",
      "--enable-unsafe-extension-debugging",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--use-fake-device-for-media-stream",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );

  let nextId = 1;
  const waiting = new Map();
  const problems = [];
  let buf = "";
  browser.stdio[4].on("data", (d) => {
    buf += d;
    const parts = buf.split("\0");
    buf = parts.pop();
    for (const p of parts) {
      const m = JSON.parse(p);
      if (m.id) {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) w.reject(new Error(`${w.method}: ${m.error.message}`));
        else w.resolve(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      }
    }
  });
  function cdp(method, params = {}, sessionId) {
    const id = nextId++;
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    return new Promise((resolve, reject) => waiting.set(id, { resolve, reject, method }));
  }
  async function openPanel(url) {
    const { targetId } = await cdp("Target.createTarget", { url });
    const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
    await cdp("Runtime.enable", {}, sessionId);
    await cdp("Page.enable", {}, sessionId);
    await cdp("Emulation.setDeviceMetricsOverride", { width: 380, height: 760, deviceScaleFactor: 2, mobile: false }, sessionId);
    const page = {
      async eval(expression) {
        const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
        if (r.exceptionDetails) throw new Error(`${expression}\n${r.exceptionDetails.exception?.description}`);
        return r.result.value;
      },
      width: (width) => cdp("Emulation.setDeviceMetricsOverride", { width, height: 760, deviceScaleFactor: 2, mobile: false }, sessionId),
    text: (sel) => page.eval(`document.querySelector(${JSON.stringify(sel)}).textContent.trim()`),
      click: (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e.disabled) throw new Error("disabled"); e.click(); })()`),
      visible: (sel) => page.eval(`document.querySelector(${JSON.stringify(sel)})?.checkVisibility() ?? false`),
      async until(expression, what, ms = 15_000) {
        for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await page.eval(expression)) return;
        throw new Error(`Timed out: ${what}`);
      },
      state: () => page.eval(`chrome.runtime.sendMessage({ to: "bg", type: "state:get" })`),
      async shot(name, full = true) {
        await sleep(300);
      // A background tab draws few frames, so finish one-shot animations rather than catch them halfway.
      await page.eval("document.getAnimations().forEach((a) => { const t = a.effect.getComputedTiming(); if (t.endTime < 5000) a.finish(); })");
      await sleep(200);
        const height = full ? await page.eval("Math.ceil(document.querySelector('.app').getBoundingClientRect().height + scrollY)") : 760;
        const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: full, clip: { x: 0, y: 0, width: 380, height, scale: 1 } }, sessionId);
        writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
      },
      close: () => cdp("Target.closeTarget", { targetId }),
    };
    await page.until("document.readyState === 'complete' && !!document.querySelector('.app')", "the panel loads");
    await sleep(500);
    return page;
  }

  const close = async () => {
    await Promise.race([cdp("Browser.close").catch(() => {}), sleep(3000)]);
    await sleep(500);
    browser.kill();
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      /* Windows may still hold a file; it's in the temp folder */
    }
  };
  try {
    const { id } = await cdp("Extensions.loadUnpacked", { path: dist });
    const setCamera = (setting) => cdp("Browser.setPermission", { origin: `chrome-extension://${id}`, permission: { name: "camera" }, setting });
    if (allowCamera) await setCamera("granted");
    const open = () => openPanel(`chrome-extension://${id}/sidepanel.html`);
    return { p: await open(), open, close, problems, cdp, id, setCamera, reload: () => cdp("Extensions.loadUnpacked", { path: dist }) };
  } catch (err) {
    await close();
    throw err;
  }
}

const tab = (p, name) => p.click(`[data-tab="${name}"]`);
const status = (s) => `document.querySelector("#cam-card").dataset.status === "${s}"`;
/** Saves a baseline directly, because the fake camera has no person in it to scan. */
const calibrated = (p) =>
  p.eval(`chrome.runtime.sendMessage({ to: "bg", type: "state:patch", patch: { baseline: { tiltDeg: 0, headRatio: 0.8, shoulderWidth: 0.4, takenAt: 1 } } })`);
async function startDemo(p) {
  if (await p.visible("#guide-dialog")) await p.click("#guide-skip");
  await p.click("#demo-try");
  await p.until(status("aligned"), "the demo starts and the simulated person is aligned");
}

const scenarios = {
async play({ p }, step) {
  assert.ok(await p.visible("#guide-dialog"), "the guide opens by itself the first time");
  await p.shot("guide", false);
  await p.click("#guide-skip");
  assert.ok(!(await p.visible("#guide-dialog")), "Skip closes the guide");
  await p.shot("welcome");
  step("a fresh profile loads the extension and the panel opens with the guide");
  await p.click("#demo-try");
  await p.until("document.querySelector('#cam-card').classList.contains('live')", "the demo starts");
  await p.until(status("aligned"), "the simulated person is aligned");
  assert.ok(await p.visible("#demo-bar"));
  await p.shot("today");
  step("Demo Mode starts from one tap, with no webcam");

  await p.click('[data-pose="slouch"]');
  await p.until(status("drifting"), "slouching starts the grace window");
  await p.until(status("slouching"), "a sustained slouch counts");
  assert.equal(await p.eval("document.querySelector('#plant-stage').dataset.posture"), "slouching");
  await p.shot("slouching");
  await p.click('[data-pose="upright"]');
  await p.until(status("aligned"), "sitting up recovers");
  const filtered = (await p.state()).stats.filtered;
  await p.click('[data-pose="lean"]');
  await p.until(status("drifting"), "a lean starts the grace window");
  await p.until(status("aligned"), "a brief lean recovers");
  await sleep(3500);
  assert.equal((await p.state()).stats.filtered, filtered + 1);
  step("slouch droops the plant, sitting up recovers it, and a brief lean is filtered");

  await p.click("#calibrate");
  await p.shot("calibration");
  const fits = async (sel) => {
    for (const w of [300, 340, 380]) {
      await p.width(w);
      await sleep(200);
      assert.ok(
        await p.eval(`(() => {
          const s = document.querySelector("#stage").getBoundingClientRect();
          return [...document.querySelectorAll("${sel}, ${sel} *")].every((e) => { const r = e.getBoundingClientRect(); return r.top >= s.top && r.bottom <= s.bottom + 1 && r.right <= s.right + 1; });
        })()`),
        `${sel} fits a ${w}px panel`,
      );
      if (w === 300 && sel === "#ov-upright") await p.shot("_narrow");
    }
  };
  await fits("#ov-upright");
  await p.click("#start-scan");
  await p.until("!document.querySelector('#ov-teach').hidden", "the upright scan finishes");
  await fits("#ov-teach");
  await sleep(900);
  await p.click("#start-teach");
  await p.until("document.querySelector('#ov-scan').hidden", "the slouch recording finishes");
  assert.ok((await p.state()).baseline.model, "a slouch model was saved");
  await p.until(status("aligned"), "aligned with the new baseline");
  step("calibration learns the upright and the slouch");

  await p.click("#water");
  await p.until("document.querySelector('#growth-pct').textContent === '87%'", "the plant grows");
  await p.click("#water");
  await p.until("chrome.runtime.sendMessage({ to: 'bg', type: 'state:get' }).then((s) => 'bloom' in s.badges)", "First Bloom");
  await p.click("#checkin");
  await p.until("chrome.runtime.sendMessage({ to: 'bg', type: 'state:get' }).then((s) => 'habit' in s.badges)", "Check-In Habit");
  step("watering finishes a plant, and badges are awarded");

  const before = await p.state();
  await p.until(`Number(document.querySelector('#drops').textContent) > ${before.drops}`, "sitting well earns a Drop", 40_000);
  await p.until("chrome.runtime.sendMessage({ to: 'bg', type: 'state:get' }).then((s) => 'spark' in s.badges)", "10-Minute Spark", 40_000);
  step("sitting comfy earns Drops, and 10-Minute Spark arrives");

  await tab(p, "garden");
  await p.click('[data-act="unlock"][data-plant="succulent"]');
  await p.until("document.querySelector('.g-card.active h3')?.textContent === 'Chill Succulent'", "the new plant is active");
  assert.ok(await p.visible("#toast"), "Hugo answers on the Garden tab");
  assert.match(await p.text("#shelf-count"), /^1 of 8$/);
  await p.until("document.querySelector('#toast').hidden", "the toast leaves by itself");
  await p.shot("garden");
  for (const w of [300, 380]) {
    await p.width(w);
    await p.click("#sky-menu summary");
    assert.ok(await p.eval("(() => { const r = document.querySelector('#garden-skies').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; })()"), `the sky menu fits a ${w}px panel`);
    assert.ok(await p.eval("document.querySelector('#mist-btn').getBoundingClientRect().height <= 32"), "Mist stays small");
    await p.click("#sky-menu summary");
  }
  await p.click("#sky-menu summary");
  await p.click('[data-sky="sunset"]');
  await p.until("document.querySelector('#garden-diorama').dataset.sky === 'sunset'", "a new sky is unlocked from the menu");
  assert.ok(!(await p.eval("document.querySelector('#sky-menu').open")), "picking closes the menu");
  step("the Garden unlocks and selects plants, and the shelf fills");

  await tab(p, "you");
  await p.click('[data-feel="great"]');
  await p.until("document.querySelector('#feel-last').textContent.startsWith('Last: Great')", "the comfort check-in is kept");
  await p.click("#ask-menu summary");
  await p.click("#ask-menu summary");
  for (let i = 0; i < 6; i++) {
    await p.click("#ask-menu summary");
    await p.click(`[data-q="${i}"]`);
    assert.ok((await p.text("#answer")).length > 20);
  }
  await p.click('[data-q="0"]');
  await p.click('[data-badge="steady"]');
  assert.match(await p.text("#badge-detail"), /^Steady Shoulders/);
  await p.click('[data-badge="steady"]');
  await p.until("document.querySelector('#toast').hidden", "the toast leaves");
  await p.shot("you");
  step("Comfort Check-In, Ask Hugo and badge details work");
},

async reset({ p }, step) {
  await startDemo(p);
  await p.click('[data-pose="slouch"]');
  const r0 = await p.state();
  await p.click("#desk-reset");
  await sleep(1500);
  // The ring and the countdown must agree.
  const ring = await p.eval(`(() => {
    const c = document.querySelector("#reset-dialog .prog");
    return { drawn: 1 - parseFloat(getComputedStyle(c).strokeDashoffset) / 251.3, counted: 1 - Number(document.querySelector("#reset-count").textContent) / 30, dur: getComputedStyle(c).animationDuration };
  })()`);
  assert.ok(Math.abs(ring.drawn - ring.counted) < 0.08, `ring vs countdown: ${JSON.stringify(ring)}`);
  await p.shot("desk-reset", false);
  await p.click("#reset-stop");
  await p.until("chrome.runtime.sendMessage({ to: 'bg', type: 'state:get' }).then((s) => s.deskReset.startedAt === null)", "Stop cancels", 5000);
  assert.equal((await p.state()).deskReset.done, r0.deskReset.done, "and doesn't pay");
  await p.click("#desk-reset");
  await sleep(1000);
  const tracked = (await p.state()).stats.trackedMs;
  await sleep(6000);
  assert.ok((await p.state()).stats.trackedMs - tracked < 20_000, "stretching isn't tracked");
  await p.until("!document.querySelector('#reset-dialog').open", "the reset finishes", 32_000);
  await p.until(`chrome.runtime.sendMessage({ to: 'bg', type: 'state:get' }).then((s) => s.deskReset.done === ${r0.deskReset.done + 1})`, "the reset counts");
  step("a Desk Reset pays only when finished, and pauses tracking");
},

async firstrun({ p, open }, step) {
  const locked = async (q) => !(await q.visible("#water")) && !(await q.visible("#checkin")) && (await q.eval("document.querySelector('[data-tab=garden]').disabled"));
  assert.ok(await locked(p), "the garden is closed before the first calibration");
  for (let i = 0; i < 5; i++) {
    if (i) await p.click("#guide-next");
    for (const w of [300, 380]) {
      await p.width(w);
      assert.ok(await p.eval("(() => { const d = document.querySelector('#guide-dialog'); return d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight; })()"), `guide step ${i + 1} fits a ${w}px panel`);
    }
  }
  assert.equal(await p.text("#guide-next"), "Start and calibrate");
  await p.click("#guide-next");
  await p.until("!document.querySelector('#ov-upright').hidden", "the guide leads into calibration", 40_000);
  assert.ok(await locked(p), "still closed while calibrating");
  await p.close();
  p = await open();
  await p.until("!document.querySelector('#ov-upright').hidden", "reopening the panel asks for calibration again");
  assert.ok(!(await p.visible("#guide-dialog")), "the guide opens by itself only once");
  step("the guide shows once and leads into calibration, which can't be dodged by reopening the panel");

  await calibrated(p);
  await p.until("!document.querySelector('[data-tab=garden]').disabled", "a baseline opens the garden");
  assert.ok((await p.visible("#water")) && (await p.visible("#checkin")));
  await tab(p, "you");
  await p.click("#replay-guide");
  assert.ok(await p.visible("#guide-dialog"));
  for (let i = 0; i < 4; i++) await p.click("#guide-next");
  assert.equal(await p.text("#guide-next"), "Got it");
  await p.click("#guide-next");
  step("calibrating opens everything, and Replay guide works");

  await p.eval("window.confirm = () => true");
  await p.click("#reset-data");
  await p.until("document.querySelector('#guide-dialog').open", "Reset data starts over with the guide");
  assert.ok(await locked(p), "and closes the garden again");
  step("Reset data goes back to the first run");
},

async background({ p, open }, step) {
  // A real save, so we can prove Demo Mode leaves it alone.
  await p.click("#guide-skip");
  await calibrated(p);
  await p.until("document.querySelector('#acorns').textContent === '5'", "First Calibration pays 5 Acorns");
  await p.click("#checkin");
  await p.until("document.querySelector('#acorns').textContent === '7'", "the check-in pays 2 Acorns");
  await p.eval(`chrome.runtime.sendMessage({ to: "bg", type: "state:patch", patch: { settings: { graceSec: 2 } } })`);
  const mine = await p.state();
  step("check-in works in the real garden");
  await startDemo(p);
  await p.click('[data-pose="auto"]');
  await p.eval(`chrome.runtime.sendMessage({ to: "bg", type: "game", action: { type: "sprint:config", label: "Study", minutes: 1 } })`);
  await p.click("#sprint-start");
  const demo = await p.state();
  await p.close();
  await sleep(66_000); // the panel is closed: the engine and the sprint alarm carry on
  p = await open();
  const after = await p.state();
  assert.equal(after.settings.demoMode, true);
  assert.equal(after.sprint.last?.label, "Study");
  // 6x speed over about a minute. Well below that would mean Chrome slowed the hidden page's timers.
  assert.ok(after.stats.trackedMs - demo.stats.trackedMs > 300_000, `kept tracking: ${after.stats.trackedMs - demo.stats.trackedMs}`);
  assert.ok(await p.eval("document.querySelector('#cam-card').classList.contains('live')"), "the panel rejoins");
  step("with the panel closed, tracking continues and the sprint pays out; reopening rejoins");

  await p.click("#demo-exit");
  await p.until("document.querySelector('#demo-bar').hidden", "Demo Mode ends");
  await sleep(1000);
  const back = await p.state();
  assert.deepEqual(back, mine);
  assert.deepEqual(await p.eval("chrome.storage.local.get().then((s) => Object.keys(s))"), ["sitwise:v1"]);
  step("leaving Demo Mode brings the real garden back unchanged");
},

async nudge({ p, open, cdp, id, reload }, step) {
  const server = createServer((_, res) => res.setHeader("content-type", "text/html").end("<title>An article</title><p>Reading.")).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  try {
    const { targetId } = await cdp("Target.createTarget", { url: `http://127.0.0.1:${server.address().port}/` });
    const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
    const bubble = async () => (await cdp("Runtime.evaluate", { expression: "!!document.querySelector('sitwise-hugo')", returnByValue: true }, sessionId)).result.value;
    const waitFor = async (fn, what, ms = 12_000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await fn()) return;
      throw new Error(`Timed out: ${what}`);
    };
    /** Pretends another app is in front (or Chrome again), which headless can't do for real. */
    const chromeFocused = async (focused) => {
      const { targetInfos } = await cdp("Target.getTargets");
      const worker = targetInfos.find((x) => x.type === "service_worker" && x.url === `chrome-extension://${id}/background.js`);
      const w = await cdp("Target.attachToTarget", { targetId: worker.targetId, flatten: true });
      const r = await cdp("Runtime.evaluate", { expression: `chrome.windows.getLastFocused = async () => ({ focused: ${focused} }); "ok"`, returnByValue: true }, w.sessionId);
      assert.equal(r.result.value, "ok");
    };
    const note = (q) => q.eval("chrome.notifications.getAll().then((n) => 'sitwise-hugo' in n)");
    const slouch = async (q) => {
      await q.eval(`chrome.runtime.sendMessage({ to: "bg", type: "state:patch", patch: { settings: { graceSec: 1 } } })`);
      await cdp("Target.activateTarget", { targetId });
      await q.click('[data-pose="slouch"]');
      await q.until(status("slouching"), "the slouch counts");
    };

    await startDemo(p);
    await chromeFocused(true);
    await slouch(p);
    await waitFor(bubble, "Hugo's bubble shows on the web page");
    await waitFor(() => note(p), "the notification shows in Chrome too");
    step("slouching in Chrome brings the notification, plus the bubble on the page");

    await reload();
    await sleep(1500);
    await cdp("Runtime.evaluate", { expression: "document.querySelector('sitwise-hugo')?.remove()" }, sessionId);
    const q = await open();
    await q.click("#cam-toggle");
    await q.until(status("aligned"), "the demo restarts after an extension reload");
    await chromeFocused(true);
    await slouch(q);
    await waitFor(bubble, "the bubble still works on a page from before an extension reload");
    step("the bubble survives an extension reload without refreshing the page");

    await q.click("#note-test");
    await waitFor(() => note(q), "the test notification");
    await q.eval("chrome.notifications.clear('sitwise-hugo')");
    await q.click("#cam-stop");
    await sleep(500);
    await q.click("#cam-toggle");
    await q.until(status("aligned"), "the demo restarts");
    await chromeFocused(false);
    await slouch(q);
    await waitFor(() => note(q), "a notification with another app in front");
    await q.click('[data-pose="upright"]');
    await waitFor(async () => !(await note(q)), "sitting up clears the notification");
    step("another app in front: the notification comes, and sitting up clears it");

    // Panel closed, on a Chrome page that can't show the bubble. Ask the worker directly, since the panel is gone.
    await chromeFocused(true);
    await q.click('[data-pose="slouch"]');
    const { targetId: blank } = await cdp("Target.createTarget", { url: "chrome://version/" });
    await cdp("Target.activateTarget", { targetId: blank });
    await q.close();
    const noteInWorker = async () => {
      const { targetInfos } = await cdp("Target.getTargets");
      const worker = targetInfos.find((x) => x.type === "service_worker" && x.url === `chrome-extension://${id}/background.js`);
      if (!worker) return false;
      const w = await cdp("Target.attachToTarget", { targetId: worker.targetId, flatten: true });
      const expression = "chrome.notifications.getAll().then((n) => 'sitwise-hugo' in n)";
      return (await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, w.sessionId)).result.value;
    };
    await waitFor(noteInWorker, "a notification on a Chrome page with the panel closed", 25_000);
    step("in Chrome with the panel closed, on a page with no bubble, the notification comes");
  } finally {
    server.close();
  }
},

async permission({ p, cdp, setCamera }, step) {
  const setupTabs = async () => (await cdp("Target.getTargets")).targetInfos.filter((t) => t.url.endsWith("/setup.html?ask")).length;
  await p.click("#guide-skip");
  await p.click("#cam-toggle");
  await p.until("!document.querySelector('#ov-permission').hidden", "the panel explains that Chrome needs an OK");
  for (let i = 0; i < 20 && !(await setupTabs()); i++) await sleep(150);
  assert.equal(await setupTabs(), 1, "the setup tab opens by itself");
  await p.click("#open-setup");
  await sleep(1000);
  assert.equal(await setupTabs(), 1, "and is reused");
  await setCamera("granted");
  await p.until("document.querySelector('#cam-card').classList.contains('live') && !document.querySelector('#ov-upright').hidden", "allowing it starts the camera", 40_000);
  await p.until("document.querySelector('#video').videoWidth > 0 && !document.querySelector('#video').paused", "the video plays");
  assert.ok(await p.eval("document.querySelector('#ov-upright').getBoundingClientRect().top - document.querySelector('#video').getBoundingClientRect().top > 180"), "the video isn't covered by the card");
  step("without permission, Start opens the prompt tab, and allowing it starts the camera with the video in view");
},

async camera({ p }, step) {
  await p.click("#cam-toggle");
  await p.until("document.querySelector('#cam-card').classList.contains('live')", "MediaPipe loads and a (fake) camera starts", 40_000);
  await p.click("#cam-stop");
  await p.until("!document.querySelector('#cam-card').classList.contains('live')", "the camera stops");
  step("the real tracking engine still loads and starts");
},
};

const wanted = process.argv.slice(2);
const names = Object.keys(scenarios).filter((n) => !wanted.length || wanted.includes(n));
assert.ok(names.length, `Unknown scenario. Choose from: ${Object.keys(scenarios).join(", ")}`);
const results = await Promise.all(
  names.map(async (name) => {
    const t0 = Date.now();
    const at = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
    let app;
    try {
      app = await launch({ allowCamera: name !== "permission" });
      await scenarios[name](app, (s) => console.log(`✔ [${name} ${at()}] ${s}`));
      assert.deepEqual(app.problems, [], "uncaught errors in the panel");
      return true;
    } catch (err) {
      console.error(`✖ [${name} ${at()}] ${err.message}`, app?.problems.length ? `\nPage errors: ${app.problems.join("\n")}` : "");
      return false;
    } finally {
      await app?.close();
    }
  }),
);
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `\n${failed} of ${names.length} scenarios failed` : `\nAll ${names.length} scenarios passed. Screenshots are in ${shots}`);
process.exitCode = failed ? 1 : 0;
