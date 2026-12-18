/**
 * Post blocks (see src/lib/blocks.ts): the split card's cycling notes, the demo panels' replay,
 * pause and click-to-note, and the hand-drawn bracket that draws itself when it scrolls into view.
 * Everything still reads without JavaScript; motion respects reduced-motion settings.
 */

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Split cards: one note at a time, the ring losing precision as the note moves further away. */
function split(card: HTMLElement) {
  const stages = Array.from(card.querySelectorAll<HTMLLIElement>(".split-stages > li"));
  const dashes = Array.from(card.querySelectorAll<HTMLButtonElement>(".split-dashes button"));
  const press = card.querySelector<HTMLElement>("[data-press]");
  const ring = card.querySelector<SVGCircleElement>(".split-ring circle + circle");
  let current = 0;
  let timer = 0;
  let visible = false;
  let held = false;

  const show = (i: number, animate = true) => {
    current = (i + stages.length) % stages.length;
    stages.forEach((li, n) => li.toggleAttribute("data-on", n === current));
    dashes.forEach((d, n) => d.toggleAttribute("data-on", n === current));
    const left = stages.length > 1 ? 1 - current / stages.length : 1;
    ring?.style.setProperty("stroke-dashoffset", String(100 - Math.max(8, left * 100)));
    if (animate && press && !reduced) {
      press.removeAttribute("data-pressed");
      void press.offsetWidth;
      press.setAttribute("data-pressed", "");
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    if (reduced || held || !visible || document.hidden || stages.length < 2) return;
    timer = window.setTimeout(() => {
      show(current + 1);
      schedule();
    }, 2600);
  };
  dashes.forEach((d, n) =>
    d.addEventListener("click", () => {
      show(n);
      schedule();
    }),
  );
  card.addEventListener("pointerenter", () => {
    held = true;
    schedule();
  });
  card.addEventListener("pointerleave", () => {
    held = false;
    schedule();
  });
  card.addEventListener("focusin", () => {
    held = true;
    schedule();
  });
  card.addEventListener("focusout", () => {
    held = false;
    schedule();
  });
  document.addEventListener("visibilitychange", schedule);
  new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    schedule();
  }).observe(card);
  show(0, false);
}

/* Demo panels: replay restarts the animation and clears new notes; pause holds it; a click on the
   panel drops a numbered note where you clicked. */
function demo(figure: HTMLElement) {
  const stage = figure.querySelector<HTMLElement>("[data-stage]");
  const pause = figure.querySelector<HTMLButtonElement>("[data-pause]");
  const replay = figure.querySelector<HTMLButtonElement>("[data-replay]");
  if (!stage || !pause || !replay) return;

  const setPaused = (paused: boolean) => {
    figure.toggleAttribute("data-paused", paused);
    pause.setAttribute("aria-pressed", String(paused));
    pause.setAttribute("aria-label", paused ? "Play the demo" : "Pause the demo");
    pause.title = (paused ? pause.dataset.titlePlay : pause.dataset.titlePause) ?? "";
  };
  setPaused(reduced);

  pause.addEventListener("click", (event) => {
    event.stopPropagation();
    setPaused(!figure.hasAttribute("data-paused"));
  });
  replay.addEventListener("click", (event) => {
    event.stopPropagation();
    stage.querySelectorAll("[data-marker][data-added]").forEach((m) => m.remove());
    // A fresh copy of the art restarts every CSS animation from its first frame.
    const art = figure.querySelector<HTMLElement>("[data-art]");
    art?.replaceWith(art.cloneNode(true));
    setPaused(false);
  });

  stage.addEventListener("click", (event) => {
    const target = event.target as Element;
    if (target.closest("button")) return;
    const count = stage.querySelectorAll("[data-marker]").length;
    if (count >= 9) return;
    const box = stage.getBoundingClientRect();
    const x = Math.round(((event.clientX - box.left) / box.width) * 100);
    const y = Math.round(((event.clientY - box.top) / box.height) * 100);
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "demo-marker";
    marker.dataset.marker = "";
    marker.dataset.added = "";
    marker.style.left = `${x}%`;
    marker.style.top = `${y}%`;
    marker.textContent = String(count + 1);
    const tip = document.createElement("span");
    tip.className = "demo-tip";
    tip.setAttribute("aria-hidden", "true");
    tip.textContent = (figure.dataset.newNote ?? "").replace("{x}", String(x)).replace("{y}", String(y));
    marker.append(tip);
    marker.setAttribute("aria-label", `Note ${count + 1}: a new note at ${x}%, ${y}%`);
    marker.addEventListener("click", (e) => {
      e.stopPropagation();
      marker.remove();
    });
    stage.append(marker);
  });
}

/* The bracket beside an aside draws itself once, the first time it comes into view. */
function asides(list: HTMLElement[]) {
  if (!list.length) return;
  if (reduced || !("IntersectionObserver" in window)) {
    list.forEach((el) => el.setAttribute("data-drawn", ""));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-drawn", "");
        io.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -20% 0px" },
  );
  list.forEach((el) => {
    el.setAttribute("data-draw", "");
    io.observe(el);
  });
}

document.querySelectorAll<HTMLElement>("[data-split]").forEach(split);
document.querySelectorAll<HTMLElement>("figure[data-demo]").forEach(demo);
asides(Array.from(document.querySelectorAll<HTMLElement>("[data-aside]")));
