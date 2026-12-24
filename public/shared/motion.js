// A new update supersedes the previous entrance. Never queue motion behind a live event.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const glides = new Map();

function stopGlides() {
  for (const animation of glides.values()) animation.cancel();
  glides.clear();
}
calm.addEventListener('change', stopGlides);
window.addEventListener('beforeprint', stopGlides);

function glide(element, { y = 6, duration = 300, delay = 0 } = {}) {
  if (calm.matches || element.closest('.silent') || !element.animate) return;
  glides.get(element)?.cancel();
  const animation = element.animate(
    [
      { opacity: 0.55, translate: `0 ${y}px` },
      { opacity: 1, translate: 'none' },
    ],
    { duration, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
  );
  glides.set(element, animation);
  animation.onfinish = animation.oncancel = () => {
    if (glides.get(element) === animation) glides.delete(element);
  };
}
