// One-time camera permission. Granting it here grants it to the extension origin, so the side panel can use it.

import { hydrateIcons, icon } from "./ui/icons.ts";

hydrateIcons();

const btn = document.querySelector<HTMLButtonElement>("#grant")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;

function show(text: string, kind: "ok" | "err" | "" = "") {
  status.textContent = text;
  if (kind === "ok") status.insertAdjacentHTML("afterbegin", `<span class="i sm">${icon("check")}</span> `);
  status.className = `status-line ${kind}`;
}

async function refresh(): Promise<boolean> {
  try {
    const p = await navigator.permissions.query({ name: "camera" as PermissionName });
    if (p.state === "granted") {
      show("Camera allowed. Head back to the SitWise side panel. You can close this tab.", "ok");
      btn.innerHTML = `<span class="i sm">${icon("check")}</span>Camera allowed`;
      btn.disabled = true;
      return true;
    }
  } catch {
    /* permissions API unavailable; the button still works */
  }
  return false;
}

async function ask() {
  show("Choose \"Allow while visiting the site\" in Chrome's prompt.");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((t) => t.stop()); // we only needed the permission
    await refresh();
  } catch (err) {
    const name = (err as DOMException).name;
    if (name === "NotAllowedError") {
      show("Camera was blocked. Click the camera icon in the address bar to allow it, then try again.", "err");
    } else if (name === "NotFoundError") {
      show("No camera found. You can still explore SitWise with Demo Mode in Settings.", "err");
    } else {
      show(`Couldn't start the camera (${name}).`, "err");
    }
  }
}

btn.addEventListener("click", () => void ask());

void refresh().then((granted) => {
  if (!granted && location.search === "?ask") void ask(); // opened by pressing Start in the side panel
});

