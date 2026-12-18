/**
 * Light and dark. The inline script in Base.astro picks the theme before first paint (a saved
 * choice, else the default from Site settings, where `system` follows the device); this wires up
 * the footer button, keeps following the device until the visitor chooses, and syncs other tabs.
 * The button's words come from its `data-dark` and `data-light` attributes (Site settings).
 */

type Theme = "light" | "dark";
const KEY = "theme";
const root = document.documentElement;
const fallback = root.dataset.themeDefault === "light" || root.dataset.themeDefault === "dark" ? root.dataset.themeDefault : "system";
const media = matchMedia("(prefers-color-scheme: dark)");

function saved(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function preferred(): Theme {
  return saved() ?? (fallback === "system" ? (media.matches ? "dark" : "light") : fallback);
}

function label() {
  const dark = root.dataset.theme === "dark";
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
    button.textContent = (dark ? button.dataset.light : button.dataset.dark) ?? "";
    button.setAttribute("aria-label", dark ? "Switch to the light theme" : "Switch to the dark theme");
  }
  const paper = getComputedStyle(root).getPropertyValue("--bg").trim();
  if (paper) for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = paper;
}

function apply(theme: Theme) {
  if (root.dataset.theme === theme) return label();
  // Swap the palette in one frame, without every colour transition running at once.
  root.classList.add("theme-swap");
  root.dataset.theme = theme;
  label();
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-swap")));
}

for (const wrap of document.querySelectorAll<HTMLElement>("[data-theme-wrap]")) wrap.hidden = false;
label();

document.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-theme-toggle]") : null;
  if (!button) return;
  const next: Theme = root.dataset.theme === "dark" ? "light" : "dark";
  try {
    localStorage.setItem(KEY, next);
  } catch {}
  apply(next);
});

media.addEventListener("change", () => {
  if (!saved()) apply(preferred());
});

window.addEventListener("storage", (event) => {
  if (event.key === KEY) apply(preferred());
});
