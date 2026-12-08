// What lies below the first screen waits there until it is scrolled to, then arrives: words by a
// fade, the drawing of the night by being drawn. Nothing on the screen at the start is touched, so
// nothing flickers. Without this script, or where less motion is asked for, nothing waits.
const parts = [...document.querySelectorAll('[data-reveal]')].filter((part) => part.getBoundingClientRect().top > innerHeight);

if (parts.length > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.remove('waits');
        seen.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -10% 0px' }
  );
  for (const part of parts) {
    part.classList.add('waits');
    seen.observe(part);
  }
}
