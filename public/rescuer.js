// The little rescuer who plants a flag where help is needed. The foot of the flag is the exact place.
// Movement is in rescuer.css: add "walking" or "planted" to the element.
const RESCUER = `<svg class="rescuer" viewBox="0 0 120 150" aria-hidden="true" fill="#14283a" stroke-linecap="round" stroke-linejoin="round">
  <ellipse class="shade" cx="68" cy="141" rx="43" ry="3.5"/>
  <g class="stride">
    <g class="bootleg left">
      <path stroke="white" stroke-width="3" d="M57 98h19l-7 31 7 5q2 2 1 7H51l2-15Z"/>
      <path d="M57 98h19l-7 31 7 5q2 2 1 7H51l2-15Z"/>
      <path fill="#31495d" d="M56 111h11l-2 7H55zm-2 10h12l-1 3H54z"/>
      <path fill="#0b1926" d="M53 126h16v3l7 5 1 7H51z"/>
      <path stroke="#52687a" stroke-width="2" d="M54 137h20"/>
    </g>
    <g class="bootleg right">
      <path stroke="white" stroke-width="3" d="M71 98h19l3 30 8 5q3 2 2 8H78l-3-18Z"/>
      <path d="M71 98h19l3 30 8 5q3 2 2 8H78l-3-18Z"/>
      <path fill="#31495d" d="M78 111h13v7H79zm1 10h13v3H80z"/>
      <path fill="#0b1926" d="M77 126h16v3l8 4q3 2 2 8H78z"/>
      <path stroke="#52687a" stroke-width="2" d="M81 137h19"/>
    </g>
    <g class="coat">
      <path class="reach" d="M63 73 49 86 34 78" stroke="white" stroke-width="17" fill="none"/>
      <g class="reach">
        <path d="M63 73 49 86 34 78" stroke="#bc1828" stroke-width="14" fill="none"/>
        <path d="m59 74-10 9-12-6" stroke="#e62932" stroke-width="8" fill="none"/>
        <path fill="#fff" d="m45 76 5 3-6 12-5-3z"/>
      </g>
      <path fill="#bc1828" stroke="white" stroke-width="3" d="m55 78 1-5q1-6 12-8l17-1q10 2 10 11l-3 30q-19 6-39 0Z"/>
      <path fill="#e62932" d="M57 76q0-8 13-11h15l2 35-32 1z"/>
      <path fill="#fff" d="M55 89q18 3 38-1v7q-18 4-38 1Z"/>
      <path stroke="#14283a" stroke-width="2.4" d="M76 74v31"/>
      <path d="m61 63 10-2h15l3 4-13 13-14-9Z"/>
      <path fill="#b86b46" d="M68 57h15v9l-7 7-8-7Z"/>
      <path d="M60 77h10v10H60zm2-5h2v6h-2z"/>
      <path stroke="white" stroke-width="1.5" d="M63 80h4m-4 3h4"/>
      <g class="head">
        <path stroke="#fff" stroke-width="3" d="M56 40q0-15 20-15 19 0 19 18v5c6 1 3 10-2 10q-5 10-17 9-15 0-18-13Z"/>
        <path fill="#d68a59" d="M60 44h34l-1 5q6-3 4 3-1 4-6 4-3 10-15 10T61 55q-6 0-6-5 0-3 5-2Z"/>
        <path fill="#efa873" d="M65 46h24l-1 10q-3 7-12 7T65 53Z"/>
        <path d="M59 46h5v8q1 5 9 5l4-1 5 1q6-1 8-7v-6h4l-2 11q-3 10-16 10-12 0-15-11Z"/>
        <path stroke="#14283a" stroke-width="1.8" fill="none" d="M67 49q2-1.5 5-.7m9 0q3-.8 5 .7"/>
        <path stroke="#14283a" stroke-width="3" d="M70 52v1m13-1v1"/>
        <path stroke="#b86b46" stroke-width="1.6" d="m76 53-1 3h2" fill="none"/>
        <path stroke="white" stroke-width="1.5" d="M73 60q4 2.6 8 0" fill="none"/>
        <path fill="#f7b500" stroke="white" stroke-width="3" d="M55 39q1-15 17-17l2-2h8l2 3q13 3 14 16 6 1 4 6-25 3-51 0-2-5 4-6Z"/>
        <path fill="#cf790b" d="M83 24q8 6 9 15h6q-1-12-15-15M51 42h51v3q-25 3-51 0Z"/>
        <path stroke="#ffde68" stroke-width="4" fill="none" d="M61 36q2-7 8-8m8-4v11"/>
        <path stroke="#14283a" stroke-width="2" d="M56 39h41"/>
      </g>
      <g class="swing">
        <path stroke="white" stroke-width="17" d="m93 78 6 13"/>
        <path stroke="#bc1828" stroke-width="14" d="m91 74 8 17"/>
        <path stroke="#e62932" stroke-width="10" d="m91 73 6 14"/>
        <g class="fore">
          <path fill="#14283a" stroke="#fff" stroke-width="3" d="m94 98 1 6-3 4q-1 4 4 2l2 6q2 3 5 1 6-1 6-7l-3-13z"/>
          <path fill="#bc1828" stroke="#fff" stroke-width="2.2" d="M92 90q6-9 13-2l3 13-14 3Z"/>
          <path fill="#e62932" d="M92 90q6-9 13-2l3 13-14 3Z"/>
          <path fill="#fff" d="m93 92 13-3 1 6-13 3z"/>
          <path stroke="#465e70" stroke-width="1.5" d="m100 109 1 5m3-6 1 5"/>
        </g>
      </g>
    </g>
  </g>
  <g class="staff">
    <path stroke="white" stroke-width="6" d="M30 138V7"/>
    <path d="M28 7h4v129l-2 5-2-5Z"/>
    <g class="cloth">
      <path stroke="white" stroke-width="2.8" fill="#e62932" d="M30 8C40 1 52 11 62 4l-3 13 1 10C51 35 42 28 30 35Z"/>
      <path fill="#bc1828" d="M30 8q2-1 5-2v26l-5 3zm27-1 5-3-3 13 1 10-3 2Z"/>
      <g transform="translate(26 0) scale(.37)">
        <path fill="white" d="M52 78C42 69 22 58 22 44c0-16 18-23 30-11 12-12 30-5 30 11 0 14-20 25-30 34Z"/>
        <path stroke="#14283a" stroke-width="5.4" d="M36 47v5m8-10v15m16-15v15m8-10v5"/>
        <path stroke="#e62932" stroke-width="5.4" d="M52 37v25"/>
      </g>
    </g>
    <circle cx="30" cy="6" r="3.4" fill="#f7b500" stroke="white" stroke-width="1.7"/>
    <path stroke="white" stroke-width="2.5" d="M37 74q-3-8-8-4-7 0-6 7 0 7 7 7l8-1 2-7Z"/>
    <path stroke="#53697b" stroke-width="2" d="M26 75h5m-5 4h4"/>
  </g>
</svg>`;

// Put the rescuer at x, y (0 to 1) inside a box. Lower in the picture is nearer, so bigger.
function placeRescuer(element, { x, y }) {
  element.style.left = `${x * 100}%`;
  element.style.top = `${y * 100}%`;
  element.style.setProperty('--near', 0.55 + 0.6 * y);
  // Near the right edge, stand on the other side of the flag. The gap between the two limits stops flickering.
  if (x > 0.7) element.style.setProperty('--side', -1);
  if (x < 0.55) element.style.setProperty('--side', 1);
}
