/**
 * Tracks whether the user is currently interacting with a pointer or the keyboard and
 * mirrors it on <html data-modality="pointer|keyboard">.
 *
 * Browsers decide `:focus-visible` with heuristics that misfire when libraries move focus
 * by script (e.g. Radix tabs and menus focus elements on mouse down), which paints a
 * keyboard focus ring after a plain click. index.css uses this attribute to hide those
 * rings on clicked controls while keeping them for keyboard navigation.
 */
const NON_NAVIGATION_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock"]);

export function installInputModality(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const root = document.documentElement;
  const set = (modality: "pointer" | "keyboard") => {
    if (root.dataset.modality !== modality) root.dataset.modality = modality;
  };

  window.addEventListener("pointerdown", () => set("pointer"), { capture: true, passive: true });
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.metaKey || event.ctrlKey || NON_NAVIGATION_KEYS.has(event.key)) return;
      set("keyboard");
    },
    { capture: true },
  );
}
