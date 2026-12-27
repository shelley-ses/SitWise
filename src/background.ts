// Service worker. No camera here (MV3 workers can't use getUserMedia). It:
//  - opens the side panel from the toolbar icon, and the setup tab on install
//  - owns AppState: the only context that writes chrome.storage.local
//  - creates and closes the offscreen engine, which keeps tracking while the side panel is closed
//  - shows Hugo's bubble on the active tab when the engine asks
//  - runs the garden economy (core/economy.ts): Drops from aligned time, player actions, the sprint timer

import type { BgMessage, Broadcast, EngineMessage, StartResult } from "./core/messages.ts";
import type { PageMessage } from "./core/nudge.ts";
import { act, advanceFlow, dayKey, earnFromAligned, settleSprint, syncQuests, type GameEvent, type Outcome } from "./core/economy.ts";
import { awardBadges } from "./core/badges.ts";
import { demoState } from "./core/demo.ts";
import { applyAdd, applyPatch, clearDemo, defaultState, readReal, readStored, writeStored, type AppState } from "./core/state.ts";

const OFFSCREEN_URL = "offscreen.html";

chrome.runtime.onInstalled.addListener((details) => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("setup.html") });
  }
  void setBadge(false);
});

// Also set on startup, in case the behaviour was reset. A fresh browser session has no engine running.
chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
  void setBadge(false);
  void settle(); // a sprint that ended while the browser was closed still pays out
});

// ---------- State (single writer) ----------
// The worker can be stopped when idle, so the in-memory copy is reloaded from storage on wake.
let state: AppState | null = null;
let loading: Promise<AppState> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function getState(): Promise<AppState> {
  if (state) return Promise.resolve(state);
  loading ??= readStored().then((s) => (state = s));
  return loading;
}

function broadcast(msg: Broadcast) {
  chrome.runtime.sendMessage(msg).catch(() => {}); // fine if no panel or engine is open
}

async function commit(next: AppState, immediate = false, events: GameEvent[] = []) {
  const prevEnds = state?.sprint.endsAt;
  state = next;
  broadcast({ to: "all", type: "state:changed", state: next });
  if (events.length) broadcast({ to: "all", type: "game:events", events });
  if (next.sprint.endsAt !== prevEnds) await syncSprintAlarm(next);
  clearTimeout(saveTimer);
  if (immediate) await writeStored(next);
  else saveTimer = setTimeout(() => void writeStored(state!), 500);
}

// ---------- Garden economy ----------
const SPRINT_ALARM = "sitwise-sprint";

/** The sprint ends on time even with the side panel closed: an alarm wakes the worker. */
async function syncSprintAlarm(s: AppState) {
  if (s.sprint.endsAt === null) await chrome.alarms.clear(SPRINT_ALARM);
  else await chrome.alarms.create(SPRINT_ALARM, { when: Math.max(Date.now() + 1000, s.sprint.endsAt) });
}

/** Commits an economy outcome. Important moments (a sprint finishing, a plant grown) are saved right away. */
async function commitOutcome(before: Outcome) {
  const now = Date.now();
  const q = syncQuests(before.state, dayKey(new Date(now)));
  const won = awardBadges(q.state, now); // any change can complete a quest or badge
  const o = { state: won.state, events: [...before.events, ...q.events, ...won.events] };
  const important = o.events.some((e) => e.type !== "drops-earned" && e.type !== "denied");
  await commit(o.state, important, o.events);
}

/** Finishes an overdue sprint (the browser was closed, or the alarm fired while the worker slept). */
async function settle() {
  const s = await getState();
  const o = settleSprint(s, Date.now());
  if (o.events.length) await commitOutcome(o);
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === SPRINT_ALARM) void settle();
});

// ---------- Demo Mode ----------
/** Demo Mode plays in a separate save, so the real garden is exactly as you left it afterwards. */
async function setDemo(on: boolean): Promise<AppState> {
  const now = await getState();
  if (now.settings.demoMode === on) return now;
  await stopEngine();
  clearTimeout(saveTimer);
  if (on) {
    const real = await getState();
    await writeStored(real);
    await commit(demoState(real.settings, Date.now(), dayKey(new Date())), true);
  } else {
    const real = await readReal();
    const { settings } = await getState(); // preferences changed during the demo carry over
    await commit({ ...real, settings: { ...settings, demoMode: false } }, true);
    await clearDemo();
    await settle(); // a real sprint may have ended meanwhile
  }
  return getState();
}

// ---------- Offscreen engine ----------
let creating: Promise<void> | null = null;
let readyWaiter: (() => void) | null = null;

async function engineExists(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  return contexts.length > 0;
}

async function ensureEngine() {
  if (await engineExists()) return;
  creating ??= (async () => {
    const ready = new Promise<void>((resolve) => {
      readyWaiter = resolve;
      setTimeout(resolve, 10_000); // don't hang forever if the ready message is missed
    });
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: [chrome.offscreen.Reason.USER_MEDIA],
      justification: "Runs on-device posture tracking from the webcam while the side panel is closed.",
    });
    await ready;
  })().finally(() => (creating = null));
  await creating;
}

async function closeEngine() {
  if (await engineExists()) await chrome.offscreen.closeDocument().catch(() => {});
}

function toEngine<T>(msg: EngineMessage): Promise<T> {
  return chrome.runtime.sendMessage(msg);
}

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function startEngine(): Promise<StartResult> {
  try {
    await ensureEngine();
  } catch (err) {
    console.error("SitWise: couldn't open the offscreen engine", err);
    return { ok: false, kind: "other", detail: `offscreen: ${errText(err)}` };
  }
  const res = await toEngine<StartResult | undefined>({ to: "engine", type: "start", state: await getState() })
    .then((r): StartResult => r ?? { ok: false, kind: "other", detail: "engine: no answer" })
    .catch((err): StartResult => ({ ok: false, kind: "other", detail: `engine: ${errText(err)}` }));
  if (res.ok) await setBadge(true);
  else await closeEngine();
  return res;
}

async function stopEngine() {
  if (await engineExists()) await toEngine({ to: "engine", type: "stop" }).catch(() => {});
  await closeEngine();
  await setBadge(false);
  broadcast({ to: "all", type: "engine:stopped" });
}

/** Remembered in session storage, which survives the worker being stopped but not a browser restart. */
async function engineRunning(): Promise<boolean> {
  const { engineRunning } = await chrome.storage.session.get("engineRunning");
  return engineRunning === true && (await engineExists());
}

/** A small "on" badge, so it's clear SitWise is still watching while the panel is closed. */
async function setBadge(on: boolean) {
  await chrome.storage.session.set({ engineRunning: on });
  await chrome.action.setBadgeText({ text: on ? "on" : "" });
  if (on) await chrome.action.setBadgeBackgroundColor({ color: "#3f7d4e" });
  await chrome.action.setTitle({ title: on ? "SitWise is keeping you company (camera on)" : "Open SitWise" });
}

// ---------- Hugo's notification, and his bubble on the page you're reading ----------
/**
 * Sends to the active tab, injecting the bubble script the first time.
 * Returns false when the page can't show it (chrome://, New Tab, the Web Store, or no tab at all).
 */
async function postToActiveTab(msg: PageMessage): Promise<boolean> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  if (tab?.id === undefined) return false;
  const tabId = tab.id;
  try {
    await chrome.tabs.sendMessage(tabId, msg);
    return true;
  } catch {
    if (msg.action === "hide") return false; // nothing on that page to hide
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
      await chrome.tabs.sendMessage(tabId, msg);
      return true;
    } catch {
      return false; // protected page
    }
  }
}

const NOTE_ID = "sitwise-hugo";

/** True if a Chrome window has keyboard focus, i.e. the person is looking at Chrome and not another app. */
async function chromeInFront(): Promise<boolean> {
  const w = await chrome.windows.getLastFocused().catch(() => null);
  return !!w?.focused;
}

/**
 * Where Hugo speaks up when you slouch:
 *  - a quiet system notification, wherever you are, including in Chrome
 *  - his bubble too, if you're reading a normal web page
 */
async function deliverNudge(msg: PageMessage) {
  const { settings } = await getState();
  if (msg.action !== "show") {
    // Sitting back up or losing the pose: tidy away whatever is showing. A cheerful line only goes on the page.
    await chrome.notifications.clear(NOTE_ID).catch(() => {});
    if (settings.pageNudges) await postToActiveTab(msg);
    return;
  }
  if (settings.osNudges) await notify("You're slouching", msg.text);
  if (settings.pageNudges && (await chromeInFront())) await postToActiveTab(msg);
}

async function notify(title: string, message: string) {
  // Clear first: on Windows, re-creating a notification whose id is still showing only updates it in the
  // Action Center, without a new pop-up, so every reminder after the first would go unseen.
  await chrome.notifications.clear(NOTE_ID).catch(() => {});
  await chrome.notifications
    .create(NOTE_ID, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title,
      message,
      contextMessage: "Hugo from SitWise",
      silent: true, // gentle: no sound
      priority: 0,
    })
    .catch((err) => console.warn("SitWise: notification failed", err));
}

chrome.notifications.onClicked.addListener((id) => {
  if (id === NOTE_ID) void chrome.notifications.clear(id);
});

// ---------- Messages ----------
async function handle(msg: BgMessage): Promise<unknown> {
  await settle();
  switch (msg.type) {
    case "open-setup":
      await chrome.tabs.create({ url: chrome.runtime.getURL("setup.html") });
      return;
    case "state:get":
      return getState();
    case "state:patch": {
      const next = applyPatch(await getState(), msg.patch);
      if (msg.patch.baseline === undefined) await commit(next);
      else {
        await commitOutcome({ state: next, events: [] }); // the first calibration earns a badge
        await writeStored(state!);
      }
      return state;
    }
    case "state:add": {
      // Aligned time fills the Drop jar and advances Posture Flow, whether or not the side panel is open.
      const s = await getState();
      if (msg.demo !== s.settings.demoMode) return; // a last batch from before Demo Mode was switched
      const aligned = msg.add.stats?.alignedMs ?? 0;
      const drops = earnFromAligned(applyAdd(s, msg.add, dayKey(new Date())), aligned);
      const flow = advanceFlow(drops.state, aligned, !!msg.flowBroken);
      await commitOutcome({ state: flow.state, events: [...drops.events, ...flow.events] });
      return;
    }
    case "state:reset": {
      const { settings } = await getState();
      await commit(settings.demoMode ? demoState(settings, Date.now(), dayKey(new Date())) : defaultState(), true);
      return state;
    }
    case "demo:set":
      return setDemo(msg.on);
    case "game": {
      const o = act(await getState(), msg.action, Date.now(), dayKey(new Date()));
      await commitOutcome(o);
      return o.events;
    }
    case "note:test":
      return notify("Hoo! It works", "This is how I'll reach you when you're in another app.");
    case "engine:start":
      return startEngine();
    case "engine:stop":
      await stopEngine();
      return;
    case "engine:status":
      return { running: await engineRunning() };
    case "engine:ready":
      readyWaiter?.();
      readyWaiter = null;
      return;
    case "engine:ended":
      await stopEngine();
      return;
    case "page":
      await deliverNudge(msg.msg);
      return;
  }
}

chrome.runtime.onMessage.addListener((msg: BgMessage, _sender, reply) => {
  if (msg?.to !== "bg") return;
  handle(msg).then(reply, (err) => {
    console.error("SitWise:", msg.type, err);
    reply(undefined);
  });
  return true; // reply is async
});
