let state = { status: 'idle' },
  chosen,
  step = 'pick',
  pin = null,
  person = null,
  gpsRequest = 0,
  online = false;
let questionKey, pendingPoint, viewSession;
const workspace = document.querySelector('.workspace');
const view = dashboardMap('pinMap', {
  zoomControl: true,
  onPick: (p) => {
    if (step !== 'live') setPin(p, true);
  },
});
// Keyboard users can pan with arrow keys, then mark the center.
$('pinMap').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target === $('pinMap') && step !== 'live') setPin(view.map.getCenter(), true);
});
const drawFlags = flagsOnMap(view);
// Someone in danger may be hiding: their phone must stay silent.
const buzz = (pattern) => {
  if (chosen !== 'violence') navigator.vibrate?.(pattern);
};
const active = () => state.status !== 'idle';
const personal = () => person !== null;
function setPin(p, manual) {
  gpsRequest++;
  pin = { lat: p.lat, lng: p.lng, confirmed: true, accuracy: p.accuracy };
  view.show(pin, { placing: false, follow: !manual });
  if (manual) view.map.panInside(pin, { paddingTopLeft: [45, 66], paddingBottomRight: [45, 32], animate: false });
  paintPin();
}
function paintPin() {
  $('clear').hidden = !pin || step === 'live' || personal();
  $('place').textContent = pin
    ? personal()
      ? 'Person’s position'
      : step === 'live'
        ? 'Location shared'
        : 'Location selected'
    : personal()
      ? 'Tap to flag a person'
      : 'Location not shared';
  $('locationNote').textContent = pin
    ? coordinates(pin)
    : step === 'live'
      ? 'You can still share your location.'
      : 'Tap the map to place a flag.';
  $('confirmCall').innerHTML =
    step === 'confirm'
      ? icon('phone') + (pin ? 'Start demo call' : 'Call without location')
      : icon('check') + (personal() ? 'Share person flag' : 'Share location');
  $('confirmCall').disabled = !online || (step === 'edit' && !pin);
}
$('gps').onclick = () => {
  const token = ++gpsRequest;
  const fail = () => {
    if (token === gpsRequest) $('locationNote').textContent = 'GPS unavailable. Tap the map instead.';
  };
  if (!navigator.geolocation) return fail();
  $('locationNote').textContent = 'Finding your location…';
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      if (token === gpsRequest)
        setPin({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }, false);
    },
    fail,
    { enableHighAccuracy: true, timeout: 10000 },
  );
};
$('clear').onclick = () => {
  pin = null;
  gpsRequest++;
  view.show(null);
  paintPin();
};
function show(next) {
  step = next;
  for(const el of document.querySelectorAll('[data-phase]')){
    if(el.dataset.phase===(step==='edit'?'confirm':step))el.setAttribute('aria-current','step');
    else el.removeAttribute('aria-current');
  }
  workspace.dataset.step = step;
  workspace.classList.toggle('marking', personal());
  $('pick').hidden = step !== 'pick';
  $('live').hidden = step !== 'live';
  $('commit').hidden = $('confirm').hidden = !['edit', 'confirm'].includes(step);
  $('gps').hidden = step === 'live' || personal();
  $('tools').hidden = step !== 'live' || state.status === 'rejected';
  $('flags').hidden = step !== 'live';
  $('remove').hidden = !person?.id;
  $('mapTitle').textContent = personal() ? 'Person needing help' : step === 'live' ? 'Session map' : 'Your location';
  $('reviewTitle').textContent = personal()
    ? 'Where are they?'
    : step === 'edit'
      ? 'Where are you?'
      : 'Check your location';
  $('reviewNote').textContent = personal()
    ? 'Tap the map to flag another person for the operator. Your own location stays the same.'
    : step === 'edit'
      ? 'Tap to move your flag or use GPS.'
      : 'Tap the map to place your flag or use GPS. You can also call without a location.';
  $('selection').innerHTML = chosen
    ? `<span class="tile ${chosen}">${icon(chosen)}</span>${names[chosen][0]} <b lang="ur">${names[chosen][1]}</b>`
    : '';
  view.resize();
  view.map.eachLayer((layer) => {
    if (layer.options.draggable && layer instanceof L.Marker)
      step === 'live' ? layer.dragging.disable() : layer.dragging.enable();
  });
  paintPin();
  window.scrollTo(0, 0);
}
function edit(f = null) {
  person = f;
  pin = personal() ? (f.id ? { ...f } : null) : state.location;
  view.drive(null);
  drawFlags([], null);
  view.show(pin, { placing: false });
  show('edit');
  if (!pin && state.location) view.map.setView(state.location, 17);
}
$('move').onclick = () => edit();
$('addFlag').onclick = () => edit({});
function back() {
  gpsRequest++;
  person = null;
  if (active()) {
    show('live');
    renderLive();
  } else show('pick');
}
async function save(remove = false) {
  if (pendingPoint) return;
  const session = state.id;
  pendingPoint = true;
  gpsRequest++;
  const result =
    step === 'confirm'
      ? await post('/start', { emergency_type: chosen, ...pin })
      : personal()
        ? await post('/flag', { ...pin, session, id: person.id, remove })
        : await post('/location', { ...pin, session });
  pendingPoint = false;
  if (result && step === 'edit' && session === state.id) {
    back();
    notify(remove ? 'Flag removed' : 'Shared with operator');
  }
}
$('confirmCall').onclick = () => save();
$('remove').onclick = () => save(true);
for (const kind of ['fire', 'medical', 'accident', 'violence']) {
  const b = document.createElement('button');
  b.className = kind;
  b.innerHTML = `<strong>${names[kind][0]}</strong><span lang="ur">${names[kind][1]}</span>${sym('arrow')}${drawing(kind)}`;
  b.onclick = () => {
    chosen = kind;
    show('confirm');
  };
  $('choices').append(b);
}
const questions = {
  patient: ['medical', 'Who needs help?', 'مدد کس کو چاہیے؟'],
  conscious: ['lying', 'Are they conscious?', 'کیا ہوش میں ہے؟'],
  bleeding: ['bleeding', 'Heavy bleeding?', 'کیا خون زیادہ بہہ رہا ہے؟'],
  floor: ['building', 'Which floor?', 'کون سی منزل؟'],
  people_count: ['people', 'How many people?', 'کتنے لوگ ہیں؟'],
  injured: ['injured', 'Is anyone injured?', 'کیا کوئی زخمی ہے؟'],
  trapped: ['trapped', 'Are you trapped?', 'کیا آپ پھنسے ہوئے ہیں؟'],
  breathing: ['lungs', 'Breathing normally?', 'کیا سانس ٹھیک ہے؟'],
};
function tap(slot, value) {
  buzz(50);
  return post('/tap', { slot, value });
}
function ask(slot) {
  if (slot === questionKey) return;
  questionKey = slot;
  const box = $('question');
  box.hidden = !slot;
  if (!slot) return;
  const [image, title, urdu] = questions[slot];
  box.innerHTML = `<div class="query">${icon(image)}<div><h2>${title}</h2><b lang="ur">${urdu}</b></div></div><div class="answers"></div>`;
  const add = (label, v, cls = '') => {
    const b = document.createElement('button');
    b.className = cls;
    b.innerHTML = label;
    b.onclick = () => tap(slot, v);
    box.querySelector('.answers').append(b);
  };
  box.dataset.slot = slot;
  if (slot === 'patient') {
    add(icon('phoneInHand') + ' Me · میں', 'me');
    add(icon('people') + ' Someone else · کوئی اور', 'other');
  } else if (slot === 'floor' || slot === 'people_count') {
    for (let i = slot === 'floor' ? 0 : 1; i <= (slot === 'floor' ? 6 : 4); i++) {
      add(
        (slot === 'floor' ? '' : icon('person').repeat(i)) +
          (i === 0 ? 'G' : i) +
          (i === (slot === 'floor' ? 6 : 4) ? '+' : ''),
        String(i),
      );
    }
  } else {
    add(icon(slot === 'conscious' ? 'unconscious' : 'cross') + ' No · نہیں', 'no', 'no');
    add(icon(slot === 'conscious' ? 'awake' : 'check') + ' Yes · ہاں', 'yes', 'yes');
  }
  const skip = document.createElement('button');
  skip.innerHTML = icon('question') + ' Not sure · معلوم نہیں';
  skip.className = 'skip';
  skip.onclick = () => post('/skip', { slot });
  box.append(skip);
  buzz([120, 70, 120]);
}
const quick = {
  breathing: ['lungs', 'Can’t breathe', 'no'],
  conscious: ['unconscious', 'Unconscious', 'no'],
  injured: ['injured', 'Injured', 'yes'],
  trapped: ['trapped', 'Trapped', 'yes'],
  bleeding: ['bleeding', 'Heavy bleeding', 'yes'],
};
const bar = {
  medical: ['breathing', 'conscious', 'bleeding'],
  fire: ['breathing', 'injured', 'trapped'],
  accident: ['conscious', 'bleeding', 'trapped'],
  violence: ['injured', 'bleeding', 'trapped'],
};
function renderLive() {
  const s = state,
    done = ['approved', 'rejected'].includes(s.status);
  pin = s.location;
  view.show(pin, { placing: false, follow: !s.help });
  view.drive(s.help);
  view.map.eachLayer((layer) => {
    if (layer instanceof L.Marker) layer.dragging?.disable();
  });
  drawFlags(s.flags, pin, s.help);
  flagList($('flags'), s.flags, (f) => (s.status === 'rejected' ? view.map.setView(f, 17) : edit(f)));
  $('place').textContent = pin ? 'Location shared' : 'Location not shared';
  $('locationNote').textContent = s.help
    ? 'Simulated ambulance · Demo only'
    : pin
      ? coordinates(pin)
      : 'No location sent to the operator.';
  $('callType').textContent = names[chosen][0];
  $('status').className = 'badge ' + s.status;
  $('status').textContent = s.status === 'ringing' ? 'Calling operator…' : statusLabel[s.status];
  $('todo').innerHTML = (s.screenIcons || []).map(icon).join('');
  $('screen').textContent = s.screen;
  $('urgent').hidden = done;
  $('finish').hidden = !done;
  $('tools').hidden = s.status === 'rejected';
  $('actions').replaceChildren();
  for (const key of bar[chosen]) {
    const [pic, label, v] = quick[key],
      b = document.createElement('button');
    b.innerHTML = icon(pic) + label;
    if (s.facts[key] === v) {
      b.disabled = true;
      b.innerHTML += icon('check');
    }
    b.onclick = () => tap(key, v);
    $('actions').append(b);
  }
  $('said').replaceChildren();
  for (const l of s.log.filter((l) => ['operator', 'ai'].includes(l.who))) {
    const p = document.createElement('p');
    p.textContent = l.text;
    p.dir = 'auto';
    $('said').append(p);
  }
  $('transcript').hidden = !$('said').childElementCount;
  ask(done ? null : s.pending);
}
const events = new EventSource('/events');
events.onerror = () => {
  online = false;
  $('network').textContent = 'Disconnected · Reconnecting…';
  $('confirmCall').disabled = true;
};
events.addEventListener('state', (e) => {
  const s = JSON.parse(e.data);
  online = true;
  $('network').textContent = 'Connected to demo';
  const changed = viewSession !== s.id;
  viewSession = s.id;
  state = s;
  if (changed) {
    gpsRequest++;
    pin = person = null;
    questionKey = null;
    view.drive(null);
    view.show(null);
    drawFlags([], null);
    view.map.setView(LAHORE, 11);
    $('question').hidden = true;
  }
  if (!active()) {
    if (changed) show('pick');
    else paintPin();
    return;
  }
  chosen = s.facts.emergency_type;
  if (step === 'edit' && !changed && s.status !== 'rejected') {
    paintPin();
    return;
  }
  if (step !== 'live') {
    person = null;
    show('live');
  }
  renderLive();
});
show('pick');
