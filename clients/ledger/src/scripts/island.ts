/**
 * The contents pill at the bottom of a post. It appears once you scroll, names the section you are
 * reading (the title rolls in letter by letter), fills its ring as you read, and opens into the list
 * of sections. Glass with a small lens: the page bends at its rim (Chromium; elsewhere it is blur).
 */
const float = document.querySelector<HTMLElement>("[data-float]");
const island = float?.querySelector<HTMLElement>("[data-island]");

if (float && island) {
  const button = island.querySelector<HTMLButtonElement>("button"); // absent when the post has no sections
  const line = island.querySelector<HTMLElement>(".en-island-line")!;
  const roll = island.querySelector<HTMLElement>("[data-roll]")!;
  const label = island.querySelector<HTMLElement>("[data-label]")!;
  const meter = island.querySelector<SVGSVGElement>("[data-meter]")!;
  const rows = island.querySelector<HTMLElement>(".en-island-rows");
  const list = island.querySelector<HTMLOListElement>("ol");
  const mark = island.querySelector<HTMLElement>(".en-island-mark");
  const links = [...island.querySelectorAll<HTMLAnchorElement>("ol a")];
  const heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
  const title = float.dataset.title ?? "";
  const lensMap = float.querySelector<SVGFEImageElement>("[data-lens-map]");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const glide = "cubic-bezier(0.22, 1, 0.36, 1)";

  let current = -1; // -1: the post title, before the first section
  let open = false;
  let chrome = 52; // padding, ring and gap around the title, measured below
  let textWidth = 0;
  let rowsWidth = 0;
  let shown = false;

  /* ---------------------------------------------------------------- sizes */

  const charsOf = (text: string) =>
    [...text].map((c) => {
      const span = document.createElement("span");
      span.className = "ch";
      span.textContent = c;
      return span;
    });

  const widthOf = (nodes: HTMLElement[]) => nodes.reduce((sum, n) => sum + n.getBoundingClientRect().width, 0);

  const measure = () => {
    roll.style.width = "auto";
    textWidth = roll.getBoundingClientRect().width;
    chrome = line.getBoundingClientRect().width - textWidth;
    roll.style.width = `${textWidth}px`;
    if (rows) {
      rows.style.minWidth = "0";
      rowsWidth = rows.getBoundingClientRect().width;
      rows.style.minWidth = "";
    }
  };

  const size = () => {
    const closed = Math.ceil(chrome + textWidth);
    const width = open ? Math.max(closed, Math.ceil(rowsWidth)) : closed;
    const height = open && rows ? rows.offsetHeight + line.offsetHeight : line.offsetHeight;
    island.style.setProperty("--w", `${width}px`);
    island.style.setProperty("--h", `${height}px`);
    lens(width, height);
  };

  /* ---------------------------------------------------------------- lens */

  // A displacement map: neutral grey in the middle, pushing inwards near each edge, so whatever
  // passes under the rim is bent like thick glass. Red moves x, green moves y.
  const lens = (w: number, h: number) => {
    if (!lensMap || !CSS.supports("backdrop-filter", "url(#en-lens)")) return;
    const ex = Math.min(16, w / 2) / w;
    const ey = Math.min(12, h / 2) / h;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x"><stop offset="0" stop-color="#ff0000"/><stop offset="${ex}" stop-color="#800000"/><stop offset="${1 - ex}" stop-color="#800000"/><stop offset="1" stop-color="#000000"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop offset="0" stop-color="#00ff00"/><stop offset="${ey}" stop-color="#008000"/><stop offset="${1 - ey}" stop-color="#008000"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#x)"/><rect width="${w}" height="${h}" fill="url(#y)" style="mix-blend-mode:screen"/></svg>`;
    lensMap.setAttribute("href", `data:image/svg+xml,${encodeURIComponent(svg)}`);
    lensMap.setAttribute("width", String(w));
    lensMap.setAttribute("height", String(h));
    island.setAttribute("data-lens", "");
  };

  /* ---------------------------------------------------------------- the rolling title */

  const setTitle = (text: string) => {
    if (button) label.textContent = `${float.dataset.contents ?? ""}. ${text}`;
    const before = [...roll.querySelectorAll<HTMLElement>(":scope > .ch")];
    const previous = before.length ? before.map((c) => c.textContent).join("") : (roll.textContent ?? "");
    if (previous === text) return;
    const fresh = charsOf(text);
    if (still.matches || !shown) {
      roll.replaceChildren(...fresh);
      textWidth = widthOf(fresh);
      roll.style.width = `${textWidth}px`;
      size();
      return;
    }
    roll.querySelectorAll(".gone").forEach((g) => g.remove());
    const gone = document.createElement("span");
    gone.className = "gone";
    const old = charsOf(previous);
    gone.append(...old);
    roll.replaceChildren(...fresh, gone);
    textWidth = widthOf(fresh);
    roll.style.width = `${textWidth}px`;
    size();
    old.forEach((c, i) =>
      c.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: "translateY(-0.35em) scale(0.6) rotate(2deg)", opacity: 0 },
        ],
        { duration: 300, delay: i * 14, easing: "cubic-bezier(0.4, 0, 0.7, 1)", fill: "both" },
      ),
    );
    const enter = fresh.map((c, i) =>
      c.animate(
        [
          { transform: "translateY(0.35em) scale(0.6) rotate(2deg)", filter: "blur(0.1em)", opacity: 0 },
          { transform: "none", filter: "blur(0)", opacity: 1 },
        ],
        { duration: 420, delay: 40 + i * 14, easing: glide, fill: "backwards" },
      ),
    );
    Promise.all(enter.map((a) => a.finished))
      .then(() => gone.remove())
      .catch(() => {});
  };

  /* ---------------------------------------------------------------- reading position */

  const update = () => {
    const on = scrollY > 16;
    if (on !== shown) {
      shown = on;
      float.toggleAttribute("data-on", on);
      if (!on) toggle(false);
    }
    const line = innerHeight * 0.5;
    let now = -1;
    heads.forEach((h, i) => {
      if (h && h.getBoundingClientRect().top <= line) now = i;
    });
    if (now !== current) {
      current = now;
      links.forEach((a, i) => a.toggleAttribute("data-now", i === now));
      setTitle(now === -1 ? title : (links[now]?.textContent?.trim() ?? ""));
    }
    const room = document.documentElement.scrollHeight - innerHeight;
    const read = room > 0 ? Math.min(1, Math.max(0, scrollY / room)) : 1;
    meter.style.setProperty("--read", read.toFixed(3));
  };

  /* ---------------------------------------------------------------- open and close */

  const toggle = (next = !open) => {
    if (next === open || !button) return;
    open = next;
    island.toggleAttribute("data-open", open);
    button.setAttribute("aria-expanded", String(open));
    links.forEach((a) => (a.tabIndex = open ? 0 : -1));
    if (!open) mark?.removeAttribute("data-on");
    size();
  };

  button?.addEventListener("click", () => toggle());
  links.forEach((a) => a.addEventListener("click", () => toggle(false)));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && open) {
      toggle(false);
      button?.focus();
    }
  });
  document.addEventListener("pointerdown", (e) => {
    if (open && !island.contains(e.target as Node)) toggle(false);
  });

  // The soft highlight glides from row to row under the pointer.
  if (list && mark) {
    list.addEventListener("pointerover", (e) => {
      const a = (e.target as Element).closest?.("a");
      if (!a) return;
      mark.style.height = `${a.offsetHeight}px`;
      mark.style.transform = `translateY(${a.offsetTop + list.offsetTop}px)`;
      mark.setAttribute("data-on", "");
    });
    list.addEventListener("pointerleave", () => mark.removeAttribute("data-on"));
  }

  /* ---------------------------------------------------------------- start */

  const start = () => {
    const text = roll.textContent?.trim() ?? "";
    roll.replaceChildren(...charsOf(text));
    measure();
    size();
    update();
  };
  start();
  document.fonts?.ready.then(() => {
    measure();
    size();
  });
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", () => {
    measure();
    size();
    update();
  });
}
