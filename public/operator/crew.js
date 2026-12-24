// The crew card: the call on one screen for the ambulance crew. It shows what /handover gives and nothing else.

const STATUS = {
  idle: 'No call right now',
  preparing: 'Caller is answering, not approved yet',
  ringing: 'Ringing, not approved yet',
  active: 'On call, not approved yet',
  approved: 'Help approved',
  rejected: 'Rejected by the operator',
};

const map = makeMap('map');
// One thumb on a phone must scroll the page, not get caught moving the map. Two fingers still zoom it.
if (L.Browser.mobile) map.map.dragging.disable();

const items = (labels) => labels.map((label) => `<li>${escapeHtml(label)}</li>`).join('');
const fact = ({ label, value, urgent }) =>
  `<div class="${urgent ? 'urgent' : ''}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;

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

// The photo is loaded once, when it arrives.
let shownPhoto;
function renderPhoto(id) {
  if (id === shownPhoto) return;
  shownPhoto = id;
  $('photo').hidden = !id;
  if (id) $('photo').querySelector('img').src = `/photo/${encodeURIComponent(id)}.jpg`;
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
  put($('status'), `<b>${escapeHtml(STATUS[card.status] ?? card.status)}</b>${started}`);
  put($('warnings'), card.warnings.map((line) => `<p>${icon('warning')}${escapeHtml(line)}</p>`).join(''));
  $('empty').hidden = !idle;
  $('call').hidden = idle;
  putFacts($('confirmed'), card.confirmed.map(fact).join('') || '<p>Nothing confirmed yet</p>');
  $('unanswered').hidden = !card.couldNotAnswer.length;
  putFacts($('couldNotAnswer'), items(card.couldNotAnswer));
  $('unasked').hidden = !card.notAsked.length;
  put($('notAsked'), escapeHtml(card.notAsked.join(', ')));
  renderPlace(idle ? null : card.place);
  renderPhoto(card.photo);
  $('callId').textContent = card.id ? `Call ${card.id}` : '';
}

// Only the newest answer is shown: an older one that arrives late must not put back old facts.
let asked = 0;
async function refresh() {
  const mine = ++asked;
  const card = await fetch('/handover')
    .then((response) => response.json())
    .catch(() => null); // no connection: the card stays as it was, and the banner says so
  if (card && mine === asked) render(card);
}

connect({ state: refresh }); // the server sends the call once on connecting, so this also fills the card at load
setInterval(refresh, 30000); // keeps "started N min ago" true while nothing else changes
