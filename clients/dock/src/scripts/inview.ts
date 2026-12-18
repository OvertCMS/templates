/**
 * Starts the blur-fade of `[data-inview]` elements (the photo grid) when they scroll into view,
 * like the reference's BlurFade `inView` (50px inside the viewport, once). The `js` class on
 * <html> is set by an inline script in the head, so without JavaScript nothing is hidden.
 */
const items = document.querySelectorAll<HTMLElement>("[data-inview]");
if (items.length) {
  if (!("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in"));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "-50px" },
    );
    items.forEach((el) => io.observe(el));
  }
}
