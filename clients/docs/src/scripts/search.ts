interface PageDoc {
  t: string;
  n: string;
  u: string;
  c: string;
  d: string;
  k: string;
  h: [string, string][];
  x: string;
  f: number;
}
interface OpDoc {
  t: string;
  u: string;
  c: string;
  m: string;
  p: string;
}
interface Hit {
  url: string;
  title: string;
  crumb: string;
  snippet?: string;
  method?: string;
  score: number;
}

interface SearchIndex {
  pages: PageDoc[];
  operations: OpDoc[];
}

/** Path the site is served under: "" at a domain root, "/docs" when built with SITE_BASE=/docs/. */
const BASE = import.meta.env.BASE_URL.replace(/\/+$/, "");

let index: Promise<SearchIndex> | undefined;
function loadIndex(): Promise<SearchIndex> {
  index ??= fetch(`${BASE}/search.json`)
    .then((r): Promise<SearchIndex> | SearchIndex => (r.ok ? r.json() : { pages: [], operations: [] }))
    .catch(() => {
      index = undefined;
      return { pages: [], operations: [] };
    });
  return index;
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

function highlight(text: string, terms: string[]) {
  let out = escape(text);
  for (const term of terms) {
    if (term.length < 2) continue;
    const re = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
    out = out.replace(re, "<mark>$1</mark>");
  }
  return out;
}

function snippet(text: string, terms: string[]) {
  const lower = fold(text);
  const at = terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
  if (at === undefined) return text.slice(0, 150);
  const start = Math.max(0, at - 60);
  return `${start > 0 ? "…" : ""}${text.slice(start, start + 170).trim()}${start + 170 < text.length ? "…" : ""}`;
}

function search(data: { pages: PageDoc[]; operations: OpDoc[] }, query: string): Hit[] {
  const q = fold(query.trim());
  const terms = q.split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const hits: Hit[] = [];

  for (const page of data.pages) {
    const fields: [string, number][] = [
      [fold(page.t), 12],
      [fold(page.n), 10],
      [fold(page.h.map((h) => h[0]).join(" ")), 6],
      [fold(page.d), 4],
      [fold(page.k), 4],
      [fold(page.c), 2],
      [fold(page.x), 1],
    ];
    let score = 0;
    let all = true;
    for (const term of terms) {
      const best = fields.reduce((m, [text, weight]) => (text.includes(term) ? Math.max(m, weight) : m), 0);
      if (!best) {
        all = false;
        break;
      }
      score += best;
    }
    if (all) {
      if (fold(page.t).startsWith(q) || fold(page.n).startsWith(q)) score += 10;
      score += page.f;
      const inBody = !terms.every((t) => fold(`${page.t} ${page.d}`).includes(t));
      hits.push({ url: page.u, title: page.n || page.t, crumb: page.c, snippet: inBody ? snippet(page.x, terms) : page.d, score });
    }
    for (const [text, id] of page.h) {
      const folded = fold(text);
      if (terms.every((t) => folded.includes(t))) {
        hits.push({ url: `${page.u}#${id}`, title: text, crumb: `${page.c ? `${page.c} / ` : ""}${page.n || page.t}`, score: 7 + (folded.startsWith(q) ? 4 : 0) });
      }
    }
  }

  for (const op of data.operations) {
    const hay = fold(`${op.t} ${op.p} ${op.m} ${op.c}`);
    if (!terms.every((t) => hay.includes(t))) continue;
    let score = 3;
    if (fold(op.t).includes(q)) score += 5;
    if (fold(op.p).includes(q)) score += 4;
    hits.push({ url: op.u, title: op.t, crumb: `${op.c}`, snippet: op.p, method: op.m, score });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, 14);
}

export function setupSearch() {
  const dialog = document.getElementById("search") as HTMLDialogElement | null;
  if (!dialog) return;
  const input = dialog.querySelector<HTMLInputElement>("[data-search-input]")!;
  const list = dialog.querySelector<HTMLUListElement>("[data-search-results]")!;
  const empty = dialog.querySelector<HTMLElement>("[data-search-empty]")!;
  const heading = dialog.querySelector<HTMLElement>("[data-search-heading]")!;
  let hits: Hit[] = [];
  let active = 0;

  const render = (items: Hit[], terms: string[]) => {
    hits = items;
    active = 0;
    list.innerHTML = items
      .map(
        (hit, i) => `<li role="option" id="sr-${i}" aria-selected="${i === 0}">
          <a href="${escape(BASE + hit.url)}" class="search-hit" data-i="${i}">
            <span class="search-hit-title">${hit.method ? `<span class="method" data-method="${escape(hit.method)}">${hit.method === "DELETE" ? "DEL" : escape(hit.method)}</span>` : ""}<span>${highlight(hit.title, terms)}</span></span>
            ${hit.crumb ? `<span class="search-hit-crumb">${escape(hit.crumb)}</span>` : ""}
            ${hit.snippet ? `<span class="search-hit-snippet">${highlight(hit.snippet, terms)}</span>` : ""}
          </a></li>`,
      )
      .join("");
    input.setAttribute("aria-activedescendant", items.length ? "sr-0" : "");
  };

  const showDefault = async () => {
    const data = await loadIndex();
    const featured = data.pages.filter((p) => p.f).slice(0, 6);
    const pick = featured.length ? featured : data.pages.slice(0, 6);
    heading.hidden = false;
    heading.textContent = "Start here";
    empty.classList.add("hidden");
    render(
      pick.map((p) => ({ url: p.u, title: p.n || p.t, crumb: p.c, snippet: p.d, score: 0 })),
      [],
    );
  };

  const update = async () => {
    const query = input.value;
    if (!query.trim()) return showDefault();
    const data = await loadIndex();
    if (input.value !== query) return;
    const terms = fold(query).split(/\s+/).filter(Boolean);
    const results = search(data, query);
    heading.hidden = true;
    render(results, terms);
    empty.classList.toggle("hidden", results.length > 0);
    if (!results.length) {
      empty.textContent = `No results for "${query.trim()}". Try a field type, an endpoint path or an error code.`;
    }
  };

  const move = (delta: number) => {
    if (!hits.length) return;
    active = (active + delta + hits.length) % hits.length;
    list.querySelectorAll<HTMLElement>('[role="option"]').forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
    input.setAttribute("aria-activedescendant", `sr-${active}`);
    list.querySelector<HTMLElement>(`#sr-${active}`)?.scrollIntoView({ block: "nearest" });
  };

  const open = () => {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    void update();
  };

  input.addEventListener("input", () => void update());
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const hit = hits[active];
      if (hit) {
        dialog.close();
        window.location.href = BASE + hit.url;
      }
    }
  });
  list.addEventListener("mousemove", (event) => {
    const a = (event.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (a && Number(a.dataset.i) !== active) move(Number(a.dataset.i) - active);
  });
  list.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest("a")) dialog.close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.querySelector("[data-search-close]")?.addEventListener("click", () => dialog.close());

  document.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest("[data-search-open]")) open();
  });
  document.addEventListener("keydown", (event) => {
    const typing = (event.target as HTMLElement).closest("input, textarea, [contenteditable]");
    if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else open();
    } else if (event.key === "/" && !typing && !dialog.open) {
      event.preventDefault();
      open();
    }
  });
  // Warm the index when the pointer heads for search.
  document.querySelectorAll("[data-search-open]").forEach((b) => b.addEventListener("pointerenter", () => void loadIndex(), { once: true }));
}
