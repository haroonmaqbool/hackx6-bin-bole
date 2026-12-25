// The crew card: the call on one screen for the ambulance crew. It shows what /handover gives and nothing else.

const STATUS = {
  idle: 'No call right now',
  preparing: 'Caller is answering, not approved yet',
  ringing: 'Ringing, not approved yet',
  active: 'On call, not approved yet',
  approved: 'Help approved',
  rejected: 'Rejected by the operator',
};

// Opened from a crew link (/crew/<key>): the key shows this one call without signing in, also after it closed.
const key = location.pathname.startsWith('/crew/') ? location.pathname.slice('/crew/'.length) : '';
const keyed = key ? `?key=${encodeURIComponent(key)}` : '';

const map = makeMap('map');
// One thumb on a phone must scroll the page, not get caught moving the map. Two fingers still zoom it.
if (L.Browser.mobile) map.map.dragging.disable();

const items = (labels) => labels.map((label) => `<li>${escapeHtml(label)}</li>`).join('');
const fact = ({ label, value, urgent, was }) =>
  `<div class="${urgent ? 'urgent' : ''}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}${was ? `<small>Changed. Was: <s>${escapeHtml(was)}</s></small>` : ''}</dd></div>`;

function renderPlace(place) {
  const wasHidden = $('map').hidden;
  $('map').hidden = $('navigate').hidden = !place;
  if (!place) {
    map.show(null);
    return put($('place'), 'No location yet');
  }
  const [lat, lng] = [Number(place.lat), Number(place.lng)];
  const within = place.accuracy ? `, within ${Math.round(place.accuracy)} m` : '';
  const tag = place.confirmed ? '<b class="sure">Confirmed by the caller</b>' : `<b>GPS only${within}</b>`;
  put($('place'), `${tag}<span>${lat.toFixed(5)}, ${lng.toFixed(5)}</span>`, { y: 4 });
  $('navigate').href = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  map.show(place);
  if (wasHidden) map.resize(); // Leaflet could not measure the map while it was hidden
}

// The photo is loaded once, and drawn again when its mark arrives: the AI may mark a photo seconds after it came.
// The mark is the one on the operator's desk, and the words say who made it.
let shownPhoto;
function renderPhoto(id, mark) {
  const drawn = id && `${id} ${mark?.x}`;
  if (drawn === shownPhoto) return;
  shownPhoto = drawn;
  $('photo').hidden = !id;
  const image = $('photo').querySelector('img');
  const marks = $('photo').querySelector('.marks');
  marks.replaceChildren();
  if (!id) return image.removeAttribute('src'); // its time is over: it leaves this screen too
  const whose = !mark
    ? 'No place marked.'
    : !mark.region
      ? 'A place is marked.'
      : mark.region.manual
        ? 'The caller marked this area.'
        : "The camera marked this area. It is the camera's guess, not confirmed.";
  $('photo').querySelector('figcaption').textContent = `Photo from the caller, not checked. ${whose}`;
  image.onload = () => {
    if (shownPhoto !== drawn) return;
    const aspect = image.naturalWidth / image.naturalHeight;
    image.parentElement.style.setProperty('--aspect', aspect);
    if (!mark) return;
    const highlight = photoHighlight();
    placeHighlight(highlight, mark.region ?? focusRegion(mark, null, aspect, mark.x < 0.5 ? 1 : -1, false), mark);
    highlight.classList.add('planted');
    marks.replaceChildren(highlight);
  };
  image.src = `/photo/${encodeURIComponent(id)}.jpg${keyed}`;
}

// Each part is written only when it changed (put), so the card does not flicker while the crew reads it.
function render(card) {
  const idle = card.status === 'idle';
  document.body.dataset.status = card.status;
  if (card.kind) document.body.dataset.kind = card.kind;
  else delete document.body.dataset.kind;
  put($('kindIcon'), card.kind ? drawing(card.kind) : icon('shield'), { y: 4 });
  put($('title'), escapeHtml(card.title), { y: 4 });
  const started = idle ? '' : `<small>started ${Number(card.minutes)} min ago</small>`;
  const closed = card.closed ? '<small>call closed</small>' : started;
  put($('status'), `<b>${escapeHtml(STATUS[card.status] ?? card.status)}</b>${closed}`);
  put($('warnings'), card.warnings.map((line) => `<p>${icon('warning')}${escapeHtml(line)}</p>`).join(''));
  $('empty').hidden = !idle;
  $('call').hidden = idle;
  putFacts($('confirmed'), card.confirmed.map(fact).join('') || '<p>Nothing confirmed yet</p>');
  $('unanswered').hidden = !card.couldNotAnswer.length;
  putFacts($('couldNotAnswer'), items(card.couldNotAnswer));
  $('unasked').hidden = !card.notAsked.length;
  put($('notAsked'), escapeHtml(card.notAsked.join(', ')));
  renderPlace(idle ? null : card.place);
  renderPhoto(card.photo, card.photoMark);
  $('callId').textContent = card.id ? `Call ${card.id}` : '';
}

// Only the newest answer is shown: an older one that arrives late must not put back old facts.
let asked = 0;
async function refresh() {
  const mine = ++asked;
  const card = await fetch(`/handover${keyed}`)
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null); // no connection: the card stays as it was, and the banner says so
  if (card && mine === asked) render(card);
}

// A crew link has no live line to the server (that needs signing in), so it asks every few seconds instead.
if (key) refresh();
else connect({ state: refresh }); // the server sends the call once on connecting, so this also fills the card at load
setInterval(refresh, key ? 5000 : 30000); // keeps "started N min ago" true while nothing else changes
