// The Proof, for the projector. The server finds the tap behind each fact (agent/proof.js); this page only draws it.
// It sends nothing, so it cannot disturb a call.
const TYPES = { fire: 'Fire', medical: 'Medical emergency', accident: 'Accident', violence: 'Danger from a person' };
const YES_NO = { yes: 'Yes', no: 'No' };
// What each answer is called in English, for the room. An answer without a name here is shown as it is.
const NAMES = {
  emergency_type: ['What happened', TYPES],
  patient: ['Who needs help', { me: 'The caller', other: 'Someone else' }],
  conscious: ['Conscious', YES_NO],
  breathing: ['Breathing normally', YES_NO],
  bleeding: ['Heavy bleeding', YES_NO],
  floor: ['Floor', { 0: 'Ground', 6: '6 or above' }],
  people_count: ['People', { 4: '4 or more' }],
  injured: ['Someone injured', YES_NO],
  trapped: ['Trapped', YES_NO],
  age_group: ['Age', {}],
  fire_kind: ['Kind of fire', {}],
  medical_kind: ['What is wrong', { chest: 'Chest pain', collapse: 'Collapsed', birth: 'Giving birth' }],
  accident_kind: ['Kind of accident', { shock: 'Electric shock', collapse: 'Building collapsed' }],
  danger_kind: ['Kind of danger', { home: 'Violence at home', breakin: 'Break-in' }],
  attacker_near: ['Attacker near', YES_NO],
  safe_place: ['In a safe place', YES_NO],
  weapon: ['Weapon', { none: 'None seen' }],
};
const tidy = (text) => {
  const words = String(text).replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// The picture that was pressed, drawn by the phone's own code.
function pictureOf({ slot, value }) {
  if (slot === 'location') return icon('pin');
  if (slot === 'emergency_type') return drawing(value);
  try {
    return PICTURE_QUESTIONS[slot].choices([value]).answers.find((a) => String(a.value) === String(value)).picture;
  } catch {
    return icon('tap'); // an answer to the operator's own question
  }
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function factCard(fact) {
  const { slot, question, value, gps, traced, at } = fact;
  const name = question ?? (slot === 'location' ? 'Where' : (NAMES[slot]?.[0] ?? tidy(slot)));
  const place = gps ? 'Phone GPS' : 'Confirmed on the map';
  const answer = slot === 'location' ? place : question ? value : (NAMES[slot]?.[1][value] ?? tidy(value));
  const source = !traced ? 'No tap found' : gps ? 'Sent by the phone' : at === null ? 'Tapped' : `Tapped at ${clock(at)}`;
  return (
    `<div class="card${traced ? '' : ' none'}"><span class="shown">${pictureOf(fact)}</span>` +
    `<span><small dir="auto">${escapeHtml(name)}</small><b dir="auto">${escapeHtml(answer)}</b><i>${source}</i></span></div>`
  );
}

const rowHtml = ({ stopped, text, reason, facts }) =>
  stopped
    ? `<li class="stopped"><div class="card">${icon('shield')}<span><b>Stopped</b><i>Never spoken</i></span></div>` +
      `<p><q lang="ur">${escapeHtml(text)}</q><small>${escapeHtml(reason)}</small></p></li>`
    : `<li><div class="cards">${facts.map(factCard).join('')}</div><p><q lang="ur">${escapeHtml(text)}</q></p></li>`;

let call = { id: null, rows: [] };
let since = 0; // when the last news of this call came
let shownId = null;
let wasOver = false;

function render() {
  const { id, kind, counts, rows } = call;
  document.body.dataset.kind = kind ?? '';
  $('sign').innerHTML = kind ? drawing(kind) : '';
  $('kind').textContent = kind ? TYPES[kind] : 'Waiting for a call';
  $('facts').textContent = counts?.facts ?? 0;
  $('stopped').textContent = counts?.stopped ?? 0;
  $('title').textContent = !counts?.facts
    ? 'The proof'
    : counts.traced === counts.facts
      ? 'Every recognised fact came from the caller’s phone'
      : `${counts.traced} of ${counts.facts} recognised facts came from the caller’s phone`;
  $('empty').hidden = rows.length > 0;
  $('other').textContent = counts?.other
    ? `${counts.other} other ${counts.other === 1 ? 'line' : 'lines'} spoken, with no recognised fact: greetings, questions and the like.`
    : '';

  // Rows are only added, so what is being read never moves or appears twice. A changed one is drawn again.
  const list = $('rows');
  if (id !== shownId) list.replaceChildren();
  shownId = id;
  let added = false;
  rows.forEach((row, i) => {
    const html = rowHtml(row);
    if (!list.children[i]) {
      list.append(document.createElement('li'));
      added = true;
    }
    if (list.children[i].proof === html) return;
    list.children[i].outerHTML = html;
    list.children[i].proof = html;
  });
  while (list.children.length > rows.length) list.lastElementChild.remove();
  // The newest line is in view during the call. Once it is over, the reading starts at the top.
  if (call.over && !wasOver) list.scrollTop = 0;
  else if (added && !call.over) list.scrollTop = list.scrollHeight;
  wasOver = Boolean(call.over);
  tick();
}

// Runs until the operator knows what and where, then stands still.
function tick() {
  const { id, seconds, elapsed, over } = call;
  const running = seconds == null && !over;
  const now = id === null ? 0 : running ? elapsed + (performance.now() - since) / 1000 : seconds;
  $('seconds').textContent = now == null ? '–' : Math.floor(now); // it ended before they knew both
  $('unit').textContent = Math.floor(now) === 1 ? 'second' : 'seconds';
  document.body.classList.toggle('known', id !== null && seconds != null);
}
setInterval(tick, 200);

connect(
  {
    proof(news) {
      call = news;
      since = performance.now();
      render();
    },
  },
  'proof',
);
render();
