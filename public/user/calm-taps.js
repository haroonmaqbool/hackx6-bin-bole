// Someone in panic taps the same spot again and again. When the screen changes under the finger, those taps
// would press whatever is there now: questions skipped, "trapped: yes" sent, and nobody meant it.
// So a tap that follows the last one quickly, at the same spot, never presses a different button.
// A pause, or a tap somewhere else, counts as usual.
(() => {
  const BURST_MS = 600; // from one tap to the next
  const SAME_SPOT_PX = 40;

  let last = { at: -Infinity, x: 0, y: 0, target: null };
  // The button, not the picture in it: pictures are drawn again when something changes.
  const pressed = (element) => element.closest('button, a, input, label') ?? element;

  // For the test: is this tap the rest of a burst that began on something else?
  globalThis.isStrayTap = ({ x, y, target, at }) => {
    const burst = at - last.at < BURST_MS && Math.hypot(x - last.x, y - last.y) < SAME_SPOT_PX;
    const stray = burst && target !== last.target;
    // The burst still belongs to the button it began on, however long it lasts.
    last = { at, x, y, target: stray ? last.target : target };
    return stray;
  };

  globalThis.document?.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted) return; // the page's own click, for someone who answers by blinking (scanning.js)
      const tap = { x: event.clientX, y: event.clientY, target: pressed(event.target), at: event.timeStamp };
      if (!isStrayTap(tap)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
    },
    true,
  );
})();
