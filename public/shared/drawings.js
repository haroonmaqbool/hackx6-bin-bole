// The four emergencies as road signs, on every page: drawing('fire') returns an inline SVG.
// One solid shape each, in the text colour, so it reads across a room and in one glance.
// Shapes: Font Awesome Free 6.7.2 (icons.js), drawn into one box so all four look the same size.
const SIGN_SHAPE = { fire: 'fire', medical: 'ambulance', accident: 'accident', violence: 'violence' };
const drawing = (kind) => {
  const [w, h, d] = SHAPES[SIGN_SHAPE[kind]];
  return `<svg class="drawing" viewBox="0 0 640 512" aria-hidden="true"><path fill="currentColor" transform="translate(${(640 - w) / 2} ${(512 - h) / 2})" d="${d}"/></svg>`;
};
