// The city overview: reports over time, by emergency, on the map and as a list.
// The sample records are made here and never reach the call server.

const SECOND = 1000;
const HOUR = 3600 * SECOND;
const DAY = 24 * HOUR;
const LAHORE_TIME = 5 * HOUR; // ahead of UTC, all year
const ANSWER_GOAL = 30 * SECOND;
const openedAt = Date.now();

const isOpen = (r) => ['preparing', 'ringing', 'active'].includes(r.status);
const isDecided = (r) => ['approved', 'resolved', 'rejected'].includes(r.status);
const answerTime = (r) => (r.answeredAt ? r.answeredAt - r.startedAt : null);

const timeText = (t, options) => new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', ...options });
const dayText = (t) => timeText(t, { day: 'numeric', month: 'short' });
const clockText = (t) => timeText(t, { hour: '2-digit', minute: '2-digit' });
const momentText = (t) => `${dayText(t)}, ${clockText(t)}`;
const secondsText = (ms) => (ms == null ? 'No data' : `${Math.round(ms / SECOND)} s`);
const share = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : 'No data');
const kindLabel = (type) => `<span class="kind" style="--type:${colors[type]}">${icon(type)}${names[type][0]}</span>`;
const stateLabel = (status) => `<span class="state ${status}">${statusLabel[status]}</span>`;
// As in shared.js, which this page cannot load: both define $ and post.
const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const who = (r) => (r.operator ? `<span title="${escapeHtml(r.operator)}">${escapeHtml(r.operator.split('@')[0])}</span>` : '—');

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// --- Sample data: 60 days, so that 30 days can be compared with the 30 before -----------------

function sampleReports() {
  let seed = 321;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const perSixHours = [2, 4, 3, 1, 2, 5, 8, 6, 3, 1, 3, 7, 9, 6, 4, 2, 3, 4, 7, 10, 6, 3, 5, 7, 4, 2, 5, 8];
  const mix = ['medical', 'medical', 'medical', 'medical', 'accident', 'accident', 'accident', 'fire', 'fire'];
  const areas = [
    [31.52, 74.35],
    [31.49, 74.31],
    [31.56, 74.32],
    [31.48, 74.39],
    [31.54, 74.38],
  ];
  const report = (startedAt, status) => ({
    startedAt,
    status,
    type: random() < 0.1 ? 'violence' : mix[Math.floor(random() * mix.length)],
    flags: random() < 0.22 ? 1 + Math.floor(random() * 3) : 0,
    point: areas[Math.floor(random() * areas.length)].map((n) => n + (random() - 0.5) * 0.055),
    answeredAt: status === 'ringing' ? null : startedAt + (4 + random() ** 2 * 44) * SECOND,
  });
  // A call is open for minutes, not hours.
  const rows = [0.3, 1, 3, 6, 9, 14].map((minutes, i) =>
    report(openedAt - minutes * 60 * SECOND, i < 2 ? 'ringing' : 'active'),
  );
  for (let i = 0; i < 240; i++) {
    for (let j = 0; j < perSixHours[i % perSixHours.length]; j++) {
      const status = random() < 0.82 ? 'approved' : random() < 0.6 ? 'rejected' : 'ended';
      rows.push(report(openedAt - (i * 6 + 0.4 + random() * 5.6) * HOUR, status));
    }
  }
  rows.sort((a, b) => b.startedAt - a.startedAt);
  return rows.map((row, i) => ({ id: `S-${9800 - i}`, ...row }));
}

// --- What is shown ----------------------------------------------------------

const sampleRows = sampleReports();
let live = [];
let sample = false; // the real calls first; the made-up ones only when asked for
let category = ''; // the emergency picked under the map
let page = 0;
let view = 'overview'; // which screen the menu opened
const pageRows = () => (view === 'sessions' ? 15 : 8);
let records = []; // in the period
let visible = []; // of those, the ones the session filter lets through

// Whole days in Lahore, today included, so that each day's label sits where the day begins.
// The last 24 hours end with the current hour.
function periodOf(days, now) {
  const step = days === 1 ? HOUR : DAY;
  const end = Math.ceil((now + LAHORE_TIME) / step) * step - LAHORE_TIME;
  const bins = { 1: 24, 7: 28, 30: 30 }[days];
  return { start: end - days * DAY, span: days * DAY, bins, now };
}
const within = (rows, from, to) => rows.filter((r) => r.startedAt >= from && r.startedAt < to);

function render({ animate = true } = {}) {
  const days = Number($('period').value);
  const all = sample ? sampleRows : live;
  const period = periodOf(days, sample ? openedAt : Date.now());
  records = within(all, period.start, period.start + period.span);
  // The same part of the period before: a Tuesday noon is compared with the last one, not with a full day.
  const before = within(all, period.start - period.span, period.now - period.span);

  $('sample').setAttribute('aria-pressed', sample);
  $('actual').setAttribute('aria-pressed', !sample);
  $('caption').textContent = sample
    ? 'Lahore. Sample data, made up for this demo.'
    : 'Lahore. Calls made on Bin Bole, the latest 100.';
  // Only play chart entrances for deliberate changes, never on a background refresh.
  $('reports').classList.toggle('reveal', animate);
  renderFigures(before, days === 1 ? '24 hours' : `${days} days`);
  renderPlot(period, days);
  renderTypes();
  listOperators();
  filter({ animate });
}

// The operators who answered calls in the period, to show only one's sessions. Hidden when there are none.
function listOperators() {
  const wanted = $('who').value;
  const people = [...new Set(records.map((r) => r.operator).filter(Boolean))].sort();
  $('who').innerHTML = `<option value="">All operators</option>${people.map((p) => `<option>${escapeHtml(p)}</option>`).join('')}`;
  $('who').value = people.includes(wanted) ? wanted : '';
  $('who').hidden = !people.length;
}

function renderFigures(before, length) {
  const measure = (rows) => {
    const times = rows.map(answerTime).filter((t) => t != null);
    return {
      times,
      quick: times.filter((t) => t <= ANSWER_GOAL).length,
      middle: median(times),
      decided: rows.filter(isDecided).length,
    };
  };
  const [is, was] = [measure(records), measure(before)];
  // Compared only when there is something to compare with.
  const change = (difference, unit = '') => {
    if (!before.length || !Number.isFinite(difference)) return '';
    const n = Math.round(difference);
    return n ? `${n > 0 ? '+' : '−'}${Math.abs(n)}${unit} vs previous ${length}` : `Same as previous ${length}`;
  };
  const points = (part, whole, oldPart, oldWhole) =>
    change(whole && oldWhole ? (part / whole - oldPart / oldWhole) * 100 : NaN, ' pts');
  const countOf = (status) => records.filter((r) => r.status === status).length;
  const [ringing, talking, preparing] = ['ringing', 'active', 'preparing'].map(countOf);
  const openNote = [ringing && `${ringing} ringing`, talking && `${talking} on call`, preparing && `${preparing} answering pictures`];
  const flagged = records.filter((r) => r.flags);
  const seconds = is.middle != null && was.middle != null ? (is.middle - was.middle) / SECOND : NaN;

  const previousValues = [...$('figures').querySelectorAll('dd')].map((dd) => dd.textContent);
  $('figures').innerHTML = [
    ['Reports', records.length, change(records.length - before.length)],
    ['Open now', ringing + talking + preparing, openNote.filter(Boolean).join(', ') || 'Nobody is waiting', ringing],
    [
      'Answered within 30 s',
      share(is.quick, is.times.length),
      points(is.quick, is.times.length, was.quick, was.times.length) || `${is.quick} of ${is.times.length} calls`,
    ],
    ['Median answer time', secondsText(is.middle), change(seconds, ' s') || 'Goal: 30 s'],
    ['Decision made', share(is.decided, records.length), `${is.decided} of ${records.length} sessions`],
    [
      'People flagged',
      flagged.reduce((total, r) => total + r.flags, 0),
      `In ${flagged.length} session${flagged.length === 1 ? '' : 's'}`,
    ],
  ]
    .map(
      ([label, value, note, waiting]) =>
        `<div class="${waiting ? 'waiting' : ''}"><dt>${label}</dt><dd>${value}</dd><p>${note}</p></div>`,
    )
    .join('');
  $('figures').querySelectorAll('dd').forEach((dd, i) => {
    if (previousValues.length && dd.textContent !== previousValues[i]) glide(dd, { y: 3, duration: 220 });
  });
}

// A round number of reports for each line: 1, 2, 5, 10, 20, 50…
function lineStep(most) {
  const rough = Math.max(1, most / 4);
  const ten = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((n) => n * ten).find((n) => n >= rough);
}

function renderPlot({ start, span, bins, now }, days) {
  const width = span / bins;
  const types = Object.keys(names);
  const byType = Array.from({ length: bins }, () => Object.fromEntries(types.map((type) => [type, 0])));
  for (const r of records) if (r.type in names) byType[Math.floor((r.startedAt - start) / width)][r.type] += 1;
  const counts = byType.map((bin) => types.reduce((total, type) => total + bin[type], 0));
  const step = lineStep(Math.max(...counts));
  const top = Math.max(1, Math.ceil(Math.max(...counts) / step)) * step;
  const lines = [];
  for (let n = 0; n <= top; n += step) lines.push(`<div class="line" style="--at:${(n / top) * 100}%"><span>${n}</span></div>`);

  const every = { 1: 4, 7: 4, 30: 5 }[days];
  const slots = counts.map((count, i) => {
    const from = start + i * width;
    const when = days === 30 ? dayText(from) : `${dayText(from)}, ${clockText(from)} to ${clockText(from + width)}`;
    const parts = types.filter((type) => byType[i][type]);
    const detail = parts.map((type) => `${names[type][0]} ${byType[i][type]}`).join(', ');
    const total = `${count} report${count === 1 ? '' : 's'}${detail && `. ${detail}`}`;
    const tip = from > now ? `${when}: still to come` : `${when}: ${total}`;
    const stack = parts.map((type) => `<i data-kind="${type}" style="flex-grow:${byType[i][type]}"></i>`).join('');
    const label = days === 1 ? clockText(from) : dayText(from);
    const small = i % every ? '' : `<small class="${i % (every * 2) ? '' : 'wide'}">${label}</small>`;
    return `<div class="slot" data-tip="${tip}"><div style="height:${(count / top) * 100}%;--delay:${i * 4}ms">${stack}</div>${small}</div>`;
  });
  $('plot').innerHTML = lines.join('') + slots.join('');
  $('interval').textContent = { 1: 'Each hour', 7: 'Every 6 hours', 30: 'Each day' }[days];
  const busiest = counts.indexOf(Math.max(...counts));
  $('plot').setAttribute(
    'aria-label',
    records.length
      ? `${records.length} reports. Busiest: ${momentText(start + busiest * width)}, with ${counts[busiest]}.`
      : 'No reports in this period.',
  );
}

function renderTypes() {
  const rows = Object.keys(names)
    .map((type) => ({ type, of: records.filter((r) => r.type === type) }))
    .sort((a, b) => b.of.length - a.of.length);
  $('types').tBodies[0].innerHTML = rows
    .map(({ type, of }) => {
      const part = share(of.length, records.length);
      const middle = median(of.map(answerTime).filter((t) => t != null));
      return `<tr><td>${kindLabel(type)}</td><td class="number">${of.length}</td>
        <td class="number">${part}<span class="share" data-kind="${type}" style="--part:${records.length ? part : '0%'}"></span></td>
        <td class="number">${secondsText(middle)}</td></tr>`;
    })
    .join('');
}

// --- Sessions ----------------------------------------------------------------

function filter({ animate = true } = {}) {
  const wanted = $('filter').value;
  const passes = { '': () => true, open: isOpen, flags: (r) => r.flags > 0 }[wanted] ?? ((r) => r.status === wanted);
  const operator = $('who').value;
  visible = records.filter((r) => passes(r) && (!operator || r.operator === operator));
  page = 0;
  renderList(animate);
  renderMap(animate);
}

function renderList(animate = false) {
  const from = page * pageRows();
  const rows = visible.slice(from, from + pageRows());
  const body = $('list').tBodies[0];
  body.innerHTML = rows
    .map(
      (r) => `<tr><td><button aria-label="Open ${names[r.type][0]}, ${momentText(r.startedAt)}">${kindLabel(r.type)}</button></td>
        <td>${momentText(r.startedAt)}</td><td class="number">${r.answeredAt ? secondsText(answerTime(r)) : 'Not yet'}</td>
        <td class="number">${r.flags || ''}</td><td>${who(r)}</td><td>${stateLabel(r.status)}</td></tr>`,
    )
    .join('');
  [...body.rows].forEach((row, i) => (row.onclick = () => showSession(rows[i])));
  if (!rows.length) {
    const why = sample || live.length ? 'No sessions match. Try a longer period or another filter.' : 'No calls yet. Start one from the caller phone and it appears here.';
    body.innerHTML = `<tr><td colspan="6">${why}</td></tr>`;
  }
  if (animate) glide(body, { y: 4, duration: 240 });
  $('range').textContent = rows.length ? `${from + 1} to ${from + rows.length} of ${visible.length}` : '';
  $('prev').disabled = page === 0;
  $('next').disabled = from + pageRows() >= visible.length;
  $('download').disabled = !visible.length;
}

function showSession(r) {
  const facts = [
    ['Session', r.id.slice(0, 8)],
    ['Started', `${momentText(r.startedAt)} PKT`],
    ['Answered in', r.answeredAt ? secondsText(answerTime(r)) : 'Not yet'],
    ...(r.endedAt ? [['Ended', `${momentText(r.endedAt)} PKT`]] : []),
    ['Operator', r.operator ? escapeHtml(r.operator) : '—'],
    ['People flagged', r.flags],
    ['Status', stateLabel(r.status)],
  ];
  $('record').innerHTML = `<h2>${kindLabel(r.type)}</h2>
    <dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <div class="controls">${r.point ? '<button class="plain" id="focusMap">Show on map</button>' : ''}
    ${!sample && isOpen(r) ? '<a class="plain" href="/operator.html">Open operator desk</a>' : ''}</div>
    ${sample ? '' : `<div id="said" data-id="${escapeHtml(r.id)}">Loading what was said…</div>`}`;
  if (!sample) showSaid(r.id);
  if (r.point)
    $('focusMap').onclick = () => {
      $('detail').close();
      if (category && category !== r.type) category = '';
      renderMap();
      if (!mapIsShown()) {
        history.pushState(null, '', '#/map');
        openView();
      }
      $('coverage').scrollIntoView({ block: 'nearest' });
      map.setView(r.point, 15, { animate: false });
    };
  if (!$('detail').open) $('detail').showModal();
  else glide($('record'));
}

// The server asks for an operator's sign-in before this page. It may end while the page is open.
const SIGN_IN = '<a href="/login.html?next=/dashboard/admin.html">Sign in as an operator</a>';

// What the caller told, and every line of the call: the AI's, the operator's and the phone's.
const SPEAKER = { ai: 'AI voice', operator: 'Operator', user: 'Caller', gate: 'Stopped by the safety check' };
const slotName = (slot) => slot[0].toUpperCase() + slot.slice(1).replace(/_/g, ' ');
async function showSaid(id) {
  const response = await fetch(`/dashboard/call?id=${encodeURIComponent(id)}`, { cache: 'no-store' }).catch(() => null);
  const call = response?.ok ? await response.json() : null;
  const box = $('said');
  if (box?.dataset.id !== id) return; // another session was opened meanwhile
  if (response?.status === 401) return (box.innerHTML = `${SIGN_IN} to read what was said.`);
  if (!call) return (box.textContent = 'The details of this call are not kept.');
  const told = Object.entries(call.facts).filter(([slot]) => slot !== 'emergency_type');
  const answer = (value) => escapeHtml(typeof value === 'object' ? JSON.stringify(value) : value);
  box.innerHTML = `${
    told.length
      ? `<h3>What the caller told</h3><dl>${told.map(([slot, value]) => `<div><dt>${escapeHtml(slotName(slot))}</dt><dd>${answer(value)}</dd></div>`).join('')}</dl>`
      : ''
  }<h3>The call</h3><ol class="said">${
    call.log.map((line) => `<li class="${escapeHtml(line.who)}"><b>${SPEAKER[line.who] ?? escapeHtml(line.who)}</b><span dir="auto">${escapeHtml(line.text)}</span></li>`).join('') ||
    '<li>Nothing was said.</li>'
  }</ol>`;
}

function download() {
  const head = ['session', 'emergency', 'started', 'answered_in_seconds', 'people_flagged', 'operator', 'status'];
  const rows = visible.map((r) => [
    r.id,
    names[r.type][0],
    new Date(r.startedAt).toISOString(),
    r.answeredAt ? Math.round(answerTime(r) / SECOND) : '',
    r.flags,
    r.operator ?? '',
    statusLabel[r.status],
  ]);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([[head, ...rows].join('\n')], { type: 'text/csv' }));
  link.download = `bin-bole-${sample ? 'sample' : 'demo'}-sessions.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// --- The map -------------------------------------------------------------------

const map = dashboardMap('cityMap').map;
const pins = L.layerGroup().addTo(map);
const located = () => visible.filter((r) => r.point);
const mapped = () => located().filter((r) => !category || r.type === category);

const mapIsShown = () => map.getContainer().offsetParent !== null;

function fit() {
  if (!mapIsShown()) return; // it has no size yet: openView fits it once it is on the screen
  const points = mapped().map((r) => r.point);
  if (points.length) map.fitBounds(points, { padding: [40, 40], maxZoom: 14, animate: false });
  else map.setView(LAHORE, 11, { animate: false });
}

function renderMap(animate = true) {
  const all = located();
  if (!all.some((r) => r.type === category)) category = '';
  $('legend').replaceChildren(
    ...Object.keys(names).map((type) => {
      const count = all.filter((r) => r.type === type).length;
      const button = document.createElement('button');
      button.innerHTML = `${icon(type)}${names[type][0]} ${count}`;
      button.style.setProperty('--type', colors[type]);
      button.setAttribute('aria-pressed', category === type);
      button.disabled = !count;
      button.onclick = () => {
        category = category === type ? '' : type;
        renderMap();
      };
      return button;
    }),
  );
  const note = document.createElement('small');
  note.textContent = `${mapped().length} of ${visible.length} on the map`;
  $('legend').append(note);
  fit();
  drawPins();
  if (animate) glide(map.getPane('markerPane'), { y: 0, duration: 240 });
}

// Reports whose marks would touch become one mark with their number. Their places are not changed.
const TOUCHING = 46; // pixels
function groupsOnScreen() {
  const groups = mapped().map((r) => ({ rows: [r], at: map.project(r.point) }));
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < groups.length; i++) {
      for (let j = groups.length - 1; j > i; j--) {
        const [a, b] = [groups[i], groups[j]];
        if (a.at.distanceTo(b.at) > TOUCHING) continue;
        const total = a.rows.length + b.rows.length;
        a.at = a.at.multiplyBy(a.rows.length).add(b.at.multiplyBy(b.rows.length)).divideBy(total);
        a.rows.push(...b.rows);
        groups.splice(j, 1);
        merged = true;
      }
    }
  }
  return groups;
}

function drawPins() {
  pins.clearLayers();
  for (const { rows, at } of groupsOnScreen()) {
    const [first] = rows;
    const single = rows.length === 1;
    const label = single ? `${names[first.type][0]}, ${statusLabel[first.status]}` : `${rows.length} reports`;
    const size = single ? 32 : Math.min(48, 30 + Math.round(Math.sqrt(rows.length) * 3));
    const paint = single || category ? colors[first.type] : '#101d3a';
    const html = `<span style="--paint:${paint}">${single ? icon(first.type) : rows.length}</span>`;
    const symbol = L.divIcon({ className: 'incidentSymbol', iconSize: [size, size], html });
    const marker = L.marker(map.unproject(at), { icon: symbol, title: label, riseOnHover: true }).addTo(pins);
    marker.getElement().setAttribute('aria-label', label);
    marker.on('click', () => (single ? showSession(first) : openGroup(rows)));
  }
}

function openGroup(rows) {
  const bounds = L.latLngBounds(rows.map((r) => r.point));
  const oneSpot = bounds.getNorthEast().equals(bounds.getSouthWest());
  if (!oneSpot && map.getZoom() < map.getMaxZoom()) {
    const zoom = map.getBoundsZoom(bounds, false, [80, 80]);
    return map.setView(bounds.getCenter(), Math.max(map.getZoom() + 1, zoom), { animate: false });
  }
  $('record').innerHTML = `<h2>${rows.length} reports in this area</h2>`;
  for (const r of rows) {
    const button = document.createElement('button');
    button.className = 'plain pick';
    button.innerHTML = `${kindLabel(r.type)}${momentText(r.startedAt)}`;
    button.onclick = () => showSession(r);
    $('record').append(button);
  }
  $('detail').showModal();
}
// A click on the map itself opens it full size. Marks and buttons keep their own clicks, and a drag is not a click.
map.on('click', () => {
  const box = map.getContainer();
  if (!box.closest('dialog')) box.querySelector('.mapExpand').click();
});
map.on('zoomend', drawPins);
map.on('layoutchange', fit);

// --- Buttons and live data -------------------------------------------------------

const choose = (useSample) => () => {
  sample = useSample;
  render();
};
$('sample').onclick = choose(true);
$('actual').onclick = choose(false);
$('period').onchange = () => render();
$('filter').onchange = $('who').onchange = () => filter();
$('download').onclick = download;
$('fit').onclick = () => {
  category = '';
  renderMap();
};
const turnPage = (by) => () => {
  page += by;
  renderList(true);
};
$('prev').onclick = turnPage(-1);
$('next').onclick = turnPage(1);

// Each menu item opens a screen of its own. The address keeps it, so Back and a shared link work.
const VIEWS = {
  overview: 'City overview',
  reports: 'Reports',
  map: 'Incident map',
  sessions: 'Sessions',
  operators: 'Operator accounts',
};
function openView() {
  const wanted = location.hash.slice(2);
  view = Object.hasOwn(VIEWS, wanted) ? wanted : 'overview';
  document.body.dataset.view = view;
  $('heading').textContent = VIEWS[view];
  document.title = `Bin Bole · ${VIEWS[view]}`;
  for (const link of document.querySelectorAll('nav a')) {
    const here = link.hash === `#/${view}`;
    link.classList.toggle('selected', here);
    if (here) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  page = 0; // a screen of its own holds more rows
  if (view === 'operators') loadOperators();
  renderList();
  map.invalidateSize({ animate: false }); // the map's box has a new size
  fit();
  drawPins();
  window.scrollTo(0, 0);
  glide($('heading'), { y: 4 });
  for (const panel of document.querySelectorAll('main > dl, main > .columns')) {
    if (panel.offsetHeight) glide(panel, { y: 7 });
  }
}
window.onhashchange = openView;

// Redrawn only when a call changed, so the page and the map stay still while someone reads them.
let previous = '[]';
async function refresh() {
  try {
    const response = await fetch('/dashboard/activity', { cache: 'no-store' });
    if (response.status === 401) return location.reload(); // signed out: the server shows the sign-in instead
    if (!response.ok) throw Error('no activity');
    const text = await response.text();
    if (text === previous) return;
    previous = text;
    live = JSON.parse(text);
    if (!sample) render({ animate: false });
  } catch {
    if (!sample) $('caption').textContent = 'No connection. Showing the last calls received.';
    previous = ''; // draw again once it is back
  }
}
// --- Operator accounts --------------------------------------------------------------

async function loadOperators() {
  const body = $('people').tBodies[0];
  const response = await fetch('/dashboard/operators', { cache: 'no-store' }).catch(() => null);
  const list = await response?.json().catch(() => null);
  $('addOperator').hidden = response?.status === 401;
  if (response?.status === 401) {
    body.innerHTML = `<tr><td colspan="4">${SIGN_IN} to see and change the accounts.</td></tr>`;
    return;
  }
  if (!response?.ok) {
    body.innerHTML = `<tr><td colspan="4">${escapeHtml(list?.error ?? 'No connection. Try again.')}</td></tr>`;
    return;
  }
  body.innerHTML = list
    .map(
      (p) => `<tr><td>${escapeHtml(p.email)}</td><td>${dayText(Date.parse(p.createdAt))}</td>
        <td>${p.lastSignIn ? momentText(Date.parse(p.lastSignIn)) : 'Never'}</td>
        <td class="number"><button class="plain" data-id="${escapeHtml(p.id)}">Remove</button></td></tr>`,
    )
    .join('');
  for (const button of body.querySelectorAll('button')) button.onclick = () => removeOperator(button);
}

// The first press asks, a second one within 4 seconds removes: one stray click never does.
async function removeOperator(button) {
  if (!button.classList.contains('confirm')) {
    button.classList.add('confirm');
    button.textContent = 'Press again to remove';
    setTimeout(() => {
      button.classList.remove('confirm');
      button.textContent = 'Remove';
    }, 4000);
    return;
  }
  button.disabled = true;
  const done = await post('/dashboard/operators/remove', { id: button.dataset.id });
  if (done) notify(`${done.removed} can no longer sign in.`);
  loadOperators();
}

$('addOperator').onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  const added = await post('/dashboard/operators', { email: form.email.value, password: form.password.value });
  if (!added) return; // post said why
  notify(`${added.email} can sign in now.`);
  form.reset();
  loadOperators();
};

render();
openView();
refresh();
setInterval(refresh, 4000);
