import { setupSearch } from "./search";

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
document.querySelectorAll<HTMLElement>("[data-mod-key]").forEach((el) => {
  el.textContent = isMac ? "⌘" : "Ctrl";
});

/* Theme */
function applyTheme(theme: "light" | "dark") {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]").forEach((b) => {
    b.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  });
  renderMermaid(true);
}
document.addEventListener("click", (event) => {
  const toggle = (event.target as HTMLElement).closest("[data-theme-toggle]");
  if (!toggle) return;
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try {
    localStorage.setItem("theme", next);
  } catch {}
  applyTheme(next);
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("theme");
  } catch {}
  if (!saved) applyTheme(e.matches ? "dark" : "light");
});

/* Clipboard */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

document.addEventListener("click", async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-copy]");
  if (!button) return;
  const code = button.closest("figure")?.querySelector("pre code");
  if (!code) return;
  const clone = code.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(".line.diff.remove").forEach((line) => line.remove());
  const ok = await copyText(clone.textContent ?? "");
  button.textContent = ok ? "Copied" : "Copy failed";
  button.toggleAttribute("data-copied", ok);
  window.setTimeout(() => {
    button.textContent = "Copy";
    button.removeAttribute("data-copied");
  }, 1600);
});

document.addEventListener("click", async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-copy-page]");
  if (!button) return;
  const label = button.querySelector("[data-copy-page-label]") ?? button;
  const copyIcon = button.querySelector<HTMLElement>("[data-copy-page-icon]");
  const checkIcon = button.querySelector<HTMLElement>("[data-copy-page-check]");
  let ok = false;
  try {
    const res = await fetch(button.dataset.copyPage ?? "", { headers: { accept: "text/markdown" } });
    if (!res.ok) throw new Error(String(res.status));
    ok = await copyText(await res.text());
  } catch {
    ok = false;
  }
  const status = ok ? "Copied" : "Copy failed";
  label.textContent = status;
  button.setAttribute("aria-label", status);
  if (ok && copyIcon && checkIcon) {
    copyIcon.classList.replace("inline-flex", "hidden");
    checkIcon.classList.replace("hidden", "inline-flex");
  }
  window.setTimeout(() => {
    label.textContent = "Copy page";
    button.setAttribute("aria-label", "Copy page");
    if (copyIcon && checkIcon) {
      copyIcon.classList.replace("hidden", "inline-flex");
      checkIcon.classList.replace("inline-flex", "hidden");
    }
  }, 1800);
});

/* Tabs */
function selectTab(tab: HTMLElement, focus = false) {
  const root = tab.closest("[data-tabs]");
  if (!root) return;
  root.querySelectorAll<HTMLElement>(':scope > .tab-list > [role="tab"]').forEach((t) => {
    const active = t === tab;
    t.setAttribute("aria-selected", String(active));
    t.tabIndex = active ? 0 : -1;
    const panel = document.getElementById(t.getAttribute("aria-controls") ?? "");
    if (panel) panel.hidden = !active;
  });
  if (focus) tab.focus();
}
document.addEventListener("click", (event) => {
  const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-tabs] > .tab-list > [role="tab"]');
  if (tab) selectTab(tab);
});
document.addEventListener("keydown", (event) => {
  const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-tabs] > .tab-list > [role="tab"]');
  if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const tabs = [...(tab.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
  const i = tabs.indexOf(tab);
  const next =
    event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : tabs[(i + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
  if (next) {
    event.preventDefault();
    selectTab(next, true);
  }
});

/* Mermaid, loaded only on pages that have a diagram */
let mermaidRun = 0;
async function renderMermaid(rerender = false) {
  const blocks = [...document.querySelectorAll<HTMLElement>("pre.mermaid")];
  if (!blocks.length) return;
  const run = ++mermaidRun;
  const { default: mermaid } = await import("mermaid");
  if (run !== mermaidRun) return;
  const dark = document.documentElement.dataset.theme === "dark";
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "base",
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif",
    themeVariables: dark
      ? { background: "#1a1b20", primaryColor: "#202127", primaryTextColor: "#ececef", primaryBorderColor: "#3a3c45", lineColor: "#7d808a", secondaryColor: "#1a1b20", tertiaryColor: "#141519", textColor: "#ececef", mainBkg: "#202127", nodeBorder: "#3a3c45", clusterBkg: "#17181c", clusterBorder: "#2a2c33", edgeLabelBackground: "#1a1b20", fontSize: "14px" }
      : { background: "#ffffff", primaryColor: "#f4f4f6", primaryTextColor: "#141519", primaryBorderColor: "#d5d6dc", lineColor: "#8f929b", secondaryColor: "#ffffff", tertiaryColor: "#fbfbfc", textColor: "#141519", mainBkg: "#f4f4f6", nodeBorder: "#d5d6dc", clusterBkg: "#fbfbfc", clusterBorder: "#e7e7eb", edgeLabelBackground: "#ffffff", fontSize: "14px" },
  });
  for (const block of blocks) {
    if (rerender || !block.dataset.processed) {
      block.removeAttribute("data-processed");
      block.textContent = block.dataset.source ?? block.textContent ?? "";
    }
  }
  try {
    await mermaid.run({ nodes: blocks, suppressErrors: true });
  } catch {
    // A diagram that fails to parse stays visible as its source.
  }
}
if (document.querySelector("pre.mermaid")) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => renderMermaid());
  else setTimeout(() => renderMermaid(), 200);
}

/* On this page: highlight the section being read */
const tocLinks = [...document.querySelectorAll<HTMLAnchorElement>("[data-toc-link]")];
if (tocLinks.length && "IntersectionObserver" in window) {
  const headings = tocLinks.map((a) => document.getElementById(a.dataset.tocLink ?? "")).filter((h): h is HTMLElement => Boolean(h));
  const visible = new Set<string>();
  const mark = () => {
    let id: string | undefined = headings.find((h) => visible.has(h.id))?.id;
    if (!id) {
      const above = headings.filter((h) => h.getBoundingClientRect().top < 120);
      id = above.at(-1)?.id ?? headings[0]?.id;
    }
    tocLinks.forEach((a) => a.toggleAttribute("data-active", a.dataset.tocLink === id));
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target.id);
        else visible.delete(e.target.id);
      }
      mark();
    },
    { rootMargin: "-80px 0px -65% 0px" },
  );
  headings.forEach((h) => observer.observe(h));
  mark();
}

/* Sidebar: keep the current page in view */
const sidebar = document.querySelector<HTMLElement>("[data-sidebar]");
const current = sidebar?.querySelector<HTMLElement>('[aria-current="page"]');
if (sidebar && current) {
  const box = sidebar.getBoundingClientRect();
  const item = current.getBoundingClientRect();
  if (item.top < box.top || item.bottom > box.bottom) sidebar.scrollTop += item.top - box.top - box.height / 3;
}

/* Mobile navigation drawer */
document.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const drawer = document.getElementById("nav-drawer") as HTMLDialogElement | null;
  if (!drawer) return;
  if (target.closest("[data-nav-open]")) {
    // On doc pages, reuse the desktop sidebar instead of shipping a second copy in the HTML.
    const slot = drawer.querySelector<HTMLElement>("[data-drawer-sidebar]");
    const source = document.querySelector<HTMLElement>("[data-sidebar] > nav");
    if (slot && source && !slot.childElementCount) slot.append(source.cloneNode(true));
    if (slot && !source && !slot.childElementCount) slot.hidden = true;
    if (!drawer.open) drawer.showModal();
    slot?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "center" });
    return;
  }
  if (target.closest("[data-nav-close]") || target === drawer || (drawer.open && target.closest("#nav-drawer a"))) {
    drawer.close();
  }
});

setupSearch();
