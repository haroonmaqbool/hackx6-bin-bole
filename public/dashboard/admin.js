// The sample records are generated locally and never enter the call server. Real calls are added on top of them.
const hour = 3600000;
const now = Date.now();
const open = (r) => ['preparing', 'ringing', 'active'].includes(r.status); // pending: nobody has decided yet
const decided = (r) => ['approved', 'rejected', 'resolved'].includes(r.status);
const timeStamp = (t) =>
  new Date(t).toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const localHour = Number(
  new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hourCycle: 'h23' }),
);
$('greeting').textContent =
  'Good ' + (localHour < 12 ? 'morning' : localHour < 17 ? 'afternoon' : 'evening') + ', Lahore.';
function fixtures() {
  let seed = 321;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = [];
  for (let i = 0; i < 120; i++) {
    const volume = [2, 4, 3, 1, 2, 5, 8, 6, 3, 1, 3, 7, 9, 6, 4, 2, 3, 4, 7, 10, 6, 3, 5, 7, 4, 2, 5, 8][i % 28];
    for (let j = 0; j < volume; j++) {
      const n = rows.length,
        startedAt = now - (i * 6 + rnd() * 6) * hour;
      const status =
        n < 9
          ? n < 3 ? 'ringing' : 'active'
          : rnd() < 0.82
            ? n < 21 ? 'approved' : 'resolved' // help for the older ones has long arrived
            : rnd() < 0.6 ? 'rejected' : 'ended';
      const type = [
        'medical',
        'medical',
        'medical',
        'medical',
        'accident',
        'accident',
        'accident',
        'fire',
        'fire',
        'violence',
      ][Math.floor(rnd() * 10)];
      const center = [
        [31.52, 74.35],
        [31.49, 74.31],
        [31.56, 74.32],
        [31.48, 74.39],
        [31.54, 74.38],
      ][n % 5];
      rows.push({
        id: 'S-' + (9800 - n),
        sample: true,
        startedAt,
        status,
        type,
        flags: rnd() < 0.22 ? 1 + Math.floor(rnd() * 3) : 0,
        point: center.map((x) => x + (rnd() - 0.5) * 0.055),
        answeredAt: status === 'ringing' ? null : startedAt + (4 + rnd() ** 2 * 44) * 1000,
      });
    }
  }
  return rows.sort((a, b) => b.startedAt - a.startedAt);
}
const sampleRows = fixtures();
let live = [],
  sample = true,
  offline = false,
  percent = false,
  page = 0,
  records = [],
  visible = [];
const map = dashboardMap('cityMap', { zoomControl: true }).map;
const pins = L.layerGroup().addTo(map);
const share = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const points = (rows) => rows.filter((r) => r.point);
let category = "";
const mapped = () => points(visible).filter(r => !category || r.type === category);
const fit = () => {
  if (mapped().length)
    map.fitBounds(
      mapped().map((r) => r.point),
      { padding: [49, 53], maxZoom: 14, animate: false },
    );
  else map.setView(LAHORE, 11);
};
function bucket(rows, n, span, until) {
  const bins = Array(n).fill(0);
  for (const r of rows) bins[Math.max(0, Math.min(n - 1, n - 1 - Math.floor(((until - r.startedAt) * n) / span)))]++;
  return bins;
}
function breakdown() {
  const groups = Object.keys(names)
    .map((type) => [type, records.filter((r) => r.type === type).length])
    .sort((a, b) => b[1] - a[1]);
  $('types').innerHTML = groups
    .map(
      (
        [type, count],
        i,
      ) => `<div><b>${names[type][0]}</b><strong>${percent ? share(count, records.length) : count}</strong>
    <div class="tower"><div style="height:${(count / (groups[0][1] || 1)) * 100}%;--tone:${['#727ab9', '#929bcf', '#b1b8e1', '#cbd0ea'][i]}"></div></div></div>`,
    )
    .join('');
  $('breakdown').textContent = percent ? 'Show count' : 'Show %';
}
// keep: new data arrived while someone is looking, so their page and map view stay where they are.
function render(keep = false) {
  $('sample').setAttribute('aria-pressed', sample);
  $('actual').setAttribute('aria-pressed', !sample);
  $('caption').textContent = sample
    ? 'Made-up sample reports from across Lahore' + (live.length ? ', plus ' + live.length + (live.length === 1 ? ' real call.' : ' real calls.') : '. Real calls are added as they come in.')
    : 'Real calls only · Current call and up to 100 recent sessions since server start.';
  if (offline) $('caption').textContent += ' Disconnected: showing the last known calls.';
  const days = Number($('period').value),
    span = days * 24 * hour,
    until = Date.now();
  records = (sample ? [...live, ...sampleRows] : live).filter((r) => r.startedAt > until - span);
  const count = records.length,
    n = days === 7 ? 28 : days === 1 ? 24 : 30;
  const bins = bucket(records, n, span, until),
    max = Math.max(1, ...bins);
  $('count').textContent = count;
  $('interval').textContent = days === 1 ? 'Hourly' : days === 7 ? 'Every 6 hours' : 'Daily';
  $('plot').innerHTML = bins
    .map((x, i) => {
      const time = timeStamp(until - span + (i * span) / n);
      const label = days === 1 ? time.slice(-5) : time.slice(0, 6);
      return `<div tabindex="0" data-value="${x}" aria-label="${time}, ${x} reports"><div style="height:${((x ? Math.max(1, Math.round((x / max) * 14)) : 0) / 14) * 100}%"></div>${i % (days === 7 ? 4 : days === 1 ? 4 : 5) === 0 ? '<small>' + label + '</small>' : ''}</div>`;
    })
    .join('');
  breakdown();
  const answered = records.filter((r) => r.answeredAt);
  const onTime = answered.filter((r) => r.answeredAt - r.startedAt <= 30000).length;
  const decisions = records.filter(decided).length;
  const flags = sum(records.map((r) => r.flags));
  const flagged = records.filter((r) => r.flags);
  function spark(rows) {
    const values = bucket(rows, 12, span, until),
      peak = Math.max(1, ...values);
    return (
      '<div class="spark" aria-hidden="true">' +
      values.map((x) => `<i style="height:${Math.max(5, (100 * x) / peak)}%"></i>`).join('') +
      '</div>'
    );
  }
  const undecided = records.filter((r) => r.status === 'ended');
  $('statuses').innerHTML = [
    ['Pending', open, 'Waiting for a decision'],
    ['Approved', (r) => r.status === 'approved', 'Help approved, not there yet'],
    ['Declined', (r) => r.status === 'rejected', 'No help sent'],
    ['Resolved', (r) => r.status === 'resolved', 'Help arrived, call closed'],
  ]
    .map(([label, test, note]) => {
      const n = records.filter(test).length;
      return `<article><h3>${label}</h3><div class="value"><strong>${n}</strong><span>${share(n, count)}</span></div><p>${note}</p></article>`;
    })
    .join('');
  const meter = (v, t) => `<progress value="${v}" max="${t || 1}"></progress>`;
  $('targets').innerHTML = [
    ['Ended early', undecided.length, 'Closed before a decision', spark(undecided)],
    ['People flagged', flags, flagged.length + ' sessions with flags', spark(flagged)],
    [
      '30s answer goal',
      share(onTime, answered.length),
      onTime + ' of ' + answered.length + ' answered within 30s',
      meter(onTime, answered.length),
    ],
    ['Decision rate', share(decisions, count), decisions + ' of ' + count + ' reviewed', meter(decisions, count)],
  ]
    .map(
      ([label, num, note, viz]) =>
        `<article><h3>${label}</h3><div class="value"><strong>${num}</strong>${viz}</div><p>${note}</p></article>`,
    )
    .join('');
  filter(keep);
}
function filter(keep = false) {
  const f = $('filter').value;
  visible = records.filter((r) => !f || (f === 'open' ? open(r) : f === 'flags' ? r.flags > 0 : r.status === f));
  if (!points(visible).some(r=>r.type===category)) category='';
  refreshMap(keep);
  page = keep ? Math.min(page, Math.max(0, Math.ceil(visible.length / 5) - 1)) : 0;
  list();
}
function refreshMap(keep = false) {
  const located=points(visible);
  $('legend').replaceChildren();
  for(const k of Object.keys(names)){
    const button=document.createElement('button');
    button.type='button';
    const count=located.filter(r=>r.type===k).length;
    button.innerHTML=icon(k)+names[k][0]+' <b>'+count+'</b>';
    button.setAttribute('aria-pressed',category===k);
    button.style.setProperty('--type',colors[k]);
    button.disabled=!count;
    button.onclick=()=>{category=category===k?'':k;refreshMap()};
    $('legend').append(button);
  }
  const summary=document.createElement('small');
  summary.textContent=mapped().length+' of '+visible.length+' reports mapped'+(category?' · '+names[category][0]+' only':'');
  $('legend').append(summary);
  if (!keep) fit();
  paintReports();
}

// Merge close screen positions until badges no longer collide. The original coordinates
// remain untouched, including multiple archived reports at the same rounded location.
function paintReports(){
  pins.clearLayers();
  const groups=mapped().map(r=>({rows:[r],p:map.project(r.point)}));
  let again=true;
  while(again){
    again=false;
    for(let i=0;i<groups.length;i++){
      const g=groups[i];
      for(let j=groups.length-1;j>i;j--){
        const other=groups[j];
        if(g.p.distanceTo(other.p)>49)continue;
        const n=g.rows.length, m=other.rows.length;
        g.p=g.p.multiplyBy(n).add(other.p.multiplyBy(m)).divideBy(n+m);
        g.rows.push(...other.rows);
        groups.splice(j,1);again=true;
      }
    }
  }
  for(const {rows,p} of groups){
    const single=rows.length===1;
    const label=single?names[rows[0].type][0]+' · '+statusLabel[rows[0].status]:rows.length+' reports';
    const size=single?33:rows.length>=10?48:41;
    let percent=0;
    const segments=Object.keys(names).flatMap(type=>{
      const n=rows.filter(r=>r.type===type).length;
      if(!n)return [];
      const start=percent;
      percent+=n/rows.length*100;
      return [colors[type]+' '+start+'% '+percent+'%'];
    });
    const paint=single?colors[rows[0].type]:'conic-gradient('+segments.join(',')+')';
    const symbol=L.divIcon({className:'incidentSymbol',iconSize:[size,size],
      html:'<span style="--ring:'+paint+'" class="'+(single?'individual':'grouped')+'"><b>'+(single?icon(rows[0].type):rows.length)+'</b></span>'});
    const marker=L.marker(map.unproject(p),{icon:symbol,title:label,riseOnHover:true}).addTo(pins);
    marker.getElement().setAttribute('aria-label',label);
    marker.on('click',()=>{
      if(single)return detail(rows[0]);
      const bounds=L.latLngBounds(rows.map(r=>r.point));
      if(map.getZoom()>=map.getMaxZoom()||bounds.getNorthEast().equals(bounds.getSouthWest())){
        $('record').innerHTML='<h2>'+label+' in this area</h2>';
        for(const r of rows){
          const button=document.createElement('button');
          button.textContent=names[r.type][0]+' · '+timeStamp(r.startedAt);
          button.onclick=()=>detail(r);
          $('record').append(button);
        }
        $('detail').showModal();
      }else{
        const zoom=map.getBoundsZoom(bounds,false,[115,120]);
        map.setView(bounds.getCenter(),Math.max(map.getZoom()+1,zoom),{animate:false});
      }
    });
  }
}
map.on('zoomend',paintReports);
map.on('layoutchange',fit);
function list() {
  $('list').replaceChildren();
  for (const r of visible.slice(page * 5, page * 5 + 5)) {
    const row = document.createElement('button');
    row.className = 'item';
    row.innerHTML = `<span class="tile ${r.type}">${icon(r.type)}</span><span>${names[r.type][0]}<small>${timeStamp(r.startedAt)}${sample && !r.sample ? ' · <span class="realCall">Real call</span>' : ''}</small></span>
      <span class="flagCount">${r.flags ? icon('flag') + ' ' + r.flags : ''}</span><span class="badge ${r.status}">${statusLabel[r.status]}</span>›`;
    row.onclick = () => detail(r);
    $('list').append(row);
  }
  if (!visible.length) $('list').textContent = 'No matching sessions in this period.';
  $('range').textContent = visible.length
    ? page * 5 + 1 + '–' + Math.min(visible.length, page * 5 + 5) + ' of ' + visible.length
    : '0 sessions';
  $('prev').disabled = page === 0;
  $('next').disabled = (page + 1) * 5 >= visible.length;
}
function detail(r) {
  $('record').innerHTML = `<h2>${names[r.type][0]} · ${statusLabel[r.status]}</h2>
    <p>${r.sample ? 'Sample' : 'Real'} session · ${r.id.slice(0, 8)}</p><p>${timeStamp(r.startedAt)} PKT</p>
    <p>${r.answeredAt ? 'Answered in ' + Math.round((r.answeredAt - r.startedAt) / 1000) + ' seconds' : 'No answer recorded'}</p>
    <p>People flagged · ${r.flags}</p>${r.point ? '<button id="focusMap">Show on map</button>' : 'Location unavailable'}
    ${!r.sample && !r.endedAt ? '<a href="operator.html">Open operator view ↗</a>' : ''}`;
  if (r.point)
    $('focusMap').onclick = () => {
      $('detail').close();
      if(category&&category!==r.type){category='';refreshMap()}
      $('coverage').scrollIntoView({ block: 'center' });
      map.setView(r.point, 15);
    };
  $('detail').showModal();
}
$('sample').onclick = () => {
  sample = true;
  render();
};
$('actual').onclick = () => {
  sample = false;
  render();
};
$('breakdown').onclick = () => {
  percent = !percent;
  breakdown();
};
$('period').onchange = () => render();
$('filter').onchange = () => filter();
$('fit').onclick = ()=>{category='';refreshMap()};
const toSignIn = () => location.replace('/login.html?next=/dashboard/admin.html');
$('signOut').onclick = () => post('/logout').then(toSignIn);
$('prev').onclick = () => {
  page--;
  list();
};
$('next').onclick = () => {
  page++;
  list();
};
function nav() {
  document
    .querySelectorAll('nav a')
    .forEach((a) => a.classList.toggle('selected', a.hash === (location.hash || '#overview')));
}
window.onhashchange = nav;
nav();
let previous;
async function refresh() {
  try {
    const response = await fetch('activity', { cache: 'no-store' });
    if (response.status === 401) return toSignIn();
    if (!response.ok) throw Error();
    const data = await response.json();
    const key = JSON.stringify(data) + Math.floor(Date.now() / 60000);
    if (previous === key) return;
    previous = key;
    live = data;
    offline = false;
    render(true);
  } catch {
    if (!offline) {
      offline = true;
      render(true);
    }
    previous = null;
  }
}
render();
refresh();
setInterval(refresh, 4000);
