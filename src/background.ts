// Service worker. No camera here (MV3 workers can't use getUserMedia). It:
//  - opens the side panel from the toolbar icon, and the setup tab on install
//  - owns AppState: the only context that writes chrome.storage.local
//  - creates and closes the offscreen engine, which keeps tracking while the side panel is closed
//  - shows Hugo's bubble on the active tab when the engine asks
//  - runs the garden economy (core/economy.ts): Drops from aligned time, player actions, the sprint timer

import type { BgMessage, Broadcast, EngineMessage, StartResult } from "./core/messages.ts";
import type { PageMessage } from "./core/nudge.ts";
import { act, dayKey, earnFromAligned, settleSprint, type GameEvent, type Outcome } from "./core/economy.ts";
import { applyAdd, applyPatch, defaultState, readStored, writeStored, type AppState } from "./core/state.ts";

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
async function commitOutcome(o: Outcome) {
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

// ---------- Hugo on the page you're reading, or a notification as a fallback ----------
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
 * Where Hugo speaks up:
 *  - Chrome in front, normal page: the on-page bubble
 *  - Chrome in front, protected page: the side panel if it's open, otherwise a notification
 *  - another app in front: a notification (the bubble can't be seen there)
 */
async function deliverNudge(msg: PageMessage, panelOpen: boolean) {
  const { settings } = await getState();
  if (msg.action !== "show") {
    // Sitting back up or losing the pose: tidy away whatever is showing. A cheerful line only goes on the page.
    await chrome.notifications.clear(NOTE_ID).catch(() => {});
    if (settings.pageNudges) await postToActiveTab(msg);
    return;
  }
  const inFront = await chromeInFront();
  const onPage = inFront && settings.pageNudges && (await postToActiveTab(msg));
  if (onPage || (inFront && panelOpen) || !settings.osNudges) return;
  // Clear first: on Windows, re-creating a notification whose id is still showing only updates it in the
  // Action Center, without a new pop-up, so every reminder after the first would go unseen.
  await chrome.notifications.clear(NOTE_ID).catch(() => {});
  await chrome.notifications
    .create(NOTE_ID, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: "You're slouching",
      message: msg.text,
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
      const immediate = msg.patch.baseline !== undefined;
      await commit(applyPatch(await getState(), msg.patch), immediate);
      return state;
    }
    case "state:add": {
      // Aligned time also fills the Drop jar, whether or not the side panel is open.
      const o = earnFromAligned(applyAdd(await getState(), msg.add), msg.add.stats?.alignedMs ?? 0);
      await commit(o.state, false, o.events);
      return;
    }
    case "state:reset":
      await commit(defaultState(), true);
      return state;
    case "game": {
      const o = act(await getState(), msg.action, Date.now(), dayKey(new Date()));
      await commitOutcome(o);
      return o.events;
    }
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
      await deliverNudge(msg.msg, msg.panelOpen);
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
