/** A dropdown made from <details class="menu">: closes after a pick, on Escape, and on a click elsewhere. */
export function mountMenu(menu: HTMLDetailsElement, onPick: (item: HTMLButtonElement) => void) {
  const summary = menu.querySelector("summary")!;
  const close = () => {
    menu.open = false;
    summary.focus();
  };
  menu.addEventListener("click", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLButtonElement>(".menu-item");
    if (!item) return;
    onPick(item);
    close();
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.open) close();
  });
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target as Node)) menu.open = false;
  });
}
