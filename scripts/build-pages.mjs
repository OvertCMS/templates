#!/usr/bin/env node
/**
 * Builds the static GitHub Pages template gallery (https://overtcms.github.io/templates/)
 * directly from registry.json: every card links to the template's live demo, and shows its
 * optional preview image and screenshots when it has them.
 *
 *   node scripts/build-pages.mjs [outDir]
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRegistry, renderRegistry, ROOT } from "./generate-registry.mjs";

const outDir = resolve(process.argv[2] || join(ROOT, "pages-dist"));
const registry = buildRegistry();

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function copyAsset(srcRel, dstRel = srcRel) {
  const src = join(ROOT, srcRel);
  const dst = join(outDir, dstRel);
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "registry.json"), renderRegistry(registry), "utf8");
writeFileSync(join(outDir, ".nojekyll"), "", "utf8");

copyAsset(".github/assets/logo-wordmark-light.svg", "assets/logo-wordmark-light.svg");
copyAsset(".github/assets/logo-wordmark-dark.svg", "assets/logo-wordmark-dark.svg");

for (const t of registry.templates) {
  if (t.previewImage) copyAsset(t.previewImage);
  for (const shot of t.screenshots ?? []) {
    copyAsset(shot.path);
  }
}

const cardsHtml = registry.templates
  .map((t, idx) => {
    const allShots = [
      ...(t.previewImage ? [{ path: t.previewImage, caption: `${t.name} overview` }] : []),
      ...(t.screenshots ?? []).filter((s) => s.path !== t.previewImage),
    ];
    const thumbsHtml =
      allShots.length > 1
        ? `<div class="thumbs">${allShots
            .map(
              (s, sIdx) =>
                `<button type="button" class="thumb${sIdx === 0 ? " active" : ""}" data-card="${idx}" data-src="./${escapeHtml(s.path)}" data-caption="${escapeHtml(s.caption)}" aria-label="View screenshot: ${escapeHtml(s.caption)}"><img src="./${escapeHtml(s.path)}" alt="${escapeHtml(s.caption)}" loading="lazy" /></button>`,
            )
            .join("")}</div>`
        : "";
    const demoUrl = t.links?.demo ? escapeHtml(t.links.demo) : "";
    // Without pictures the stage is a link to the live demo.
    const stageHtml = allShots.length
      ? `<img id="hero-${idx}" src="./${escapeHtml(allShots[0].path)}" alt="${escapeHtml(t.name)} screenshot" width="1200" height="750" />
          <div id="caption-${idx}" class="caption">${escapeHtml(allShots[0].caption)}</div>`
      : `<a class="placeholder" href="${demoUrl}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(t.name)}</strong><span>Open the live demo →</span></a>`;
    const repoUrl = `https://github.com/OvertCMS/templates/tree/main/${escapeHtml(t.path)}`;
    const tagsHtml = (t.tags ?? [])
      .slice(0, 6)
      .map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`)
      .join("");
    return `
      <article class="card" data-kind="${escapeHtml(t.kind)}" data-category="${escapeHtml(t.category)}">
        <div class="stage">
          ${stageHtml}
        </div>
        ${thumbsHtml}
        <div class="body">
          <div class="meta">
            <span class="pill pill-${escapeHtml(t.kind)}">${escapeHtml(t.kind)}</span>
            <span class="pill">${escapeHtml(t.category)}</span>
            <span class="pill">${escapeHtml(t.framework)}</span>
          </div>
          <h2>${escapeHtml(t.name)}</h2>
          <p class="summary">${escapeHtml(t.summary)}</p>
          <div class="tags">${tagsHtml}</div>
          <div class="cmd">
            <code>${escapeHtml(t.degit)}</code>
            <button type="button" class="copy-btn" data-copy="${escapeHtml(t.degit)}">Copy</button>
          </div>
          <div class="actions">
            ${demoUrl ? `<a class="btn btn-primary" href="${demoUrl}" target="_blank" rel="noopener noreferrer">Open Live Demo →</a>` : ""}
            <a class="btn btn-secondary" href="${repoUrl}" target="_blank" rel="noopener noreferrer">View Source &amp; Docs</a>
          </div>
        </div>
      </article>`;
  })
  .join("\n");

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OvertCMS Templates — Official &amp; Community Gallery</title>
  <meta name="description" content="Open-source admin and client templates for OvertCMS Core. Try each live demo and start with one command." />
  <style>
    :root {
      --bg: #ffffff;
      --surface: #fafafa;
      --card: #ffffff;
      --border: #e4e4e7;
      --text: #09090b;
      --muted: #52525b;
      --accent: #18181b;
      --accent-fg: #ffffff;
      --pill-bg: #f4f4f5;
      --radius: 14px;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #09090b;
        --surface: #111114;
        --card: #121216;
        --border: #27272a;
        --text: #fafafa;
        --muted: #a1a1aa;
        --accent: #fafafa;
        --accent-fg: #09090b;
        --pill-bg: #1c1c21;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 40px 24px 80px; }
    header { display: flex; flex-direction: column; gap: 16px; margin-bottom: 36px; border-bottom: 1px solid var(--border); padding-bottom: 28px; }
    .brand { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 16px; }
    .brand img { height: 28px; width: auto; }
    .nav { display: flex; gap: 16px; flex-wrap: wrap; font-size: 14px; }
    .nav a { color: var(--muted); text-decoration: none; font-weight: 500; }
    .nav a:hover { color: var(--text); }
    h1 { margin: 8px 0 0; font-size: clamp(28px, 4vw, 40px); letter-spacing: -0.025em; }
    .lead { margin: 0; max-width: 68ch; color: var(--muted); font-size: 16px; }
    .filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 24px; }
    .filter-btn {
      appearance: none; border: 1px solid var(--border); background: var(--card); color: var(--muted);
      padding: 7px 14px; border-radius: 999px; font-size: 13px; font-weight: 500; cursor: pointer;
    }
    .filter-btn.active { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 28px; }
    .card {
      border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden;
      background: var(--card); display: flex; flex-direction: column;
    }
    .card.hidden { display: none; }
    .stage { position: relative; background: var(--surface); border-bottom: 1px solid var(--border); }
    .stage img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 10; object-fit: cover; }
    .placeholder {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
      aspect-ratio: 16 / 10; color: var(--text); text-decoration: none; font-size: 20px;
    }
    .placeholder span { font-size: 13px; color: var(--muted); }
    .placeholder:hover span { color: var(--text); }
    .caption {
      padding: 8px 14px; font-size: 12px; color: var(--muted); border-top: 1px solid var(--border);
      background: var(--surface);
    }
    .thumbs {
      display: flex; gap: 8px; padding: 10px 14px; overflow-x: auto;
      background: var(--surface); border-bottom: 1px solid var(--border);
    }
    .thumb {
      flex: 0 0 auto; width: 84px; padding: 0; border: 2px solid transparent; border-radius: 6px;
      overflow: hidden; background: none; cursor: pointer; opacity: 0.72;
    }
    .thumb.active, .thumb:hover { opacity: 1; border-color: var(--accent); }
    .thumb img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: cover; }
    .body { padding: 20px; display: flex; flex-direction: column; gap: 12px; flex: 1; }
    .meta { display: flex; gap: 6px; flex-wrap: wrap; }
    .pill {
      font-size: 12px; font-weight: 500; padding: 2px 9px; border-radius: 999px;
      background: var(--pill-bg); color: var(--muted); border: 1px solid var(--border);
    }
    .pill-admin { color: var(--text); font-weight: 600; }
    .pill-client { color: var(--text); font-weight: 600; }
    h2 { margin: 0; font-size: 21px; letter-spacing: -0.015em; }
    .summary { margin: 0; color: var(--muted); font-size: 14px; }
    .tags { display: flex; gap: 6px; flex-wrap: wrap; }
    .tag { font-size: 11px; color: var(--muted); background: var(--surface); border: 1px solid var(--border); padding: 1px 7px; border-radius: 6px; }
    .cmd {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px;
      margin-top: auto;
    }
    .cmd code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; overflow-x: auto; white-space: nowrap; }
    .copy-btn {
      flex: 0 0 auto; appearance: none; border: 1px solid var(--border); background: var(--card); color: var(--text);
      border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 500; cursor: pointer;
    }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; padding-top: 4px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; text-decoration: none;
      padding: 9px 14px; border-radius: 8px; font-size: 13px; font-weight: 600;
    }
    .btn-primary { background: var(--accent); color: var(--accent-fg); }
    .btn-secondary { border: 1px solid var(--border); color: var(--text); background: var(--card); }
    footer { margin-top: 56px; padding-top: 24px; border-top: 1px solid var(--border); color: var(--muted); font-size: 13px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
    footer a { color: var(--text); text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">
        <a href="https://overtcms.com">
          <picture>
            <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-wordmark-dark.svg" />
            <img src="./assets/logo-wordmark-light.svg" alt="OvertCMS" />
          </picture>
        </a>
        <nav class="nav">
          <a href="https://github.com/OvertCMS/templates">GitHub</a>
          <a href="https://github.com/OvertCMS/templates/blob/main/TEMPLATE_SPEC.md">Template Standard</a>
          <a href="https://docs.overtcms.com">Docs</a>
          <a href="./registry.json">registry.json</a>
        </nav>
      </div>
      <h1>OvertCMS Templates</h1>
      <p class="lead">Open-source admin and client templates for OvertCMS Core. Every template has a live demo and follows the OvertCMS Template Standard, so any admin works with any client.</p>
    </header>

    <div class="filters" role="tablist" aria-label="Filter templates by kind">
      <button type="button" class="filter-btn active" data-filter="all">All (${registry.templates.length})</button>
      <button type="button" class="filter-btn" data-filter="admin">Admins (${registry.templates.filter((t) => t.kind === "admin").length})</button>
      <button type="button" class="filter-btn" data-filter="client">Clients (${registry.templates.filter((t) => t.kind === "client").length})</button>
    </div>

    <main class="grid">
      ${cardsHtml}
    </main>

    <footer>
      <span>Licensed under Apache-2.0 · Built from <code>OvertCMS/templates</code></span>
      <span>Want to publish a template? <a href="https://github.com/OvertCMS/templates/blob/main/CONTRIBUTING.md">Read CONTRIBUTING.md →</a></span>
    </footer>
  </div>

  <script>
    document.querySelectorAll(".thumb").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.getAttribute("data-card");
        const src = btn.getAttribute("data-src");
        const caption = btn.getAttribute("data-caption");
        const hero = document.getElementById("hero-" + card);
        const cap = document.getElementById("caption-" + card);
        if (hero && src) hero.setAttribute("src", src);
        if (cap && caption) cap.textContent = caption;
        document.querySelectorAll('.thumb[data-card="' + card + '"]').forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll(".filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const filter = btn.getAttribute("data-filter");
        document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        document.querySelectorAll(".card").forEach((card) => {
          const kind = card.getAttribute("data-kind");
          card.classList.toggle("hidden", filter !== "all" && kind !== filter);
        });
      });
    });

    document.querySelectorAll(".copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const text = btn.getAttribute("data-copy") || "";
        try {
          await navigator.clipboard.writeText(text);
          const prev = btn.textContent;
          btn.textContent = "Copied";
          setTimeout(() => { btn.textContent = prev || "Copy"; }, 1500);
        } catch {
          btn.textContent = "Copy failed";
        }
      });
    });
  </script>
</body>
</html>
`;

writeFileSync(join(outDir, "index.html"), html, "utf8");
console.log(`Built GitHub Pages showcase in ${outDir} (${registry.templates.length} templates).`);
