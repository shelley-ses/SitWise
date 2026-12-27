import { hydrateIcons } from "../ui/icons.ts";

hydrateIcons();

const frame = document.getElementById("demo-frame") as HTMLIFrameElement;
const resetBtn = document.getElementById("demo-reset") as HTMLButtonElement;
const copyBtn = document.getElementById("copy-ext") as HTMLButtonElement;

resetBtn.addEventListener("click", () => {
  try {
    localStorage.removeItem("sitwise:web-demo:v1");
  } catch {
    /* ignore */
  }
  frame.src = "./demo.html?t=" + Date.now();
});

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText("chrome://extensions");
    copyBtn.textContent = "Copied chrome://extensions!";
    setTimeout(() => (copyBtn.textContent = "Copy chrome://extensions"), 2200);
  } catch {
    copyBtn.textContent = "chrome://extensions";
  }
});
