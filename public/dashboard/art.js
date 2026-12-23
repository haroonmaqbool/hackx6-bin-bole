const $ = (id) => document.getElementById(id);
const names = {
  fire: ['Fire', 'آگ'],
  medical: ['Medical', 'طبی امداد'],
  accident: ['Accident', 'حادثہ'],
  violence: ['Violence', 'تشدد'],
};
const colors = { fire: '#d64a2d', medical: '#197a60', accident: '#b96a06', violence: '#5855b0' };
const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  rows: 'M4 4h16v16H4z M8 9h8 M8 14h8',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
  target: 'M21 12a9 9 0 1 1-9-9 M16 12a4 4 0 1 1-4-4 M12 12l9-9 M17 3v4h4',
  pin: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  locate: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 1v5m0 12v5M1 12h5m12 0h5 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v5m0-9v.5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',
};
const sym = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none"/></svg>`;
document.querySelectorAll('[data-symbol]').forEach((i) => (i.outerHTML = sym(i.dataset.symbol)));
let toastTimer;
function notify(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3500);
}
async function post(path, body = {}) {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    return result;
  } catch (error) {
    notify('Could not send. ' + error.message);
    return null;
  }
}
function flagsOnMap(view) {
  const layer = L.layerGroup().addTo(view.map);
  let prev = '';
  return (flags = [], loc, help) => {
    const signature = JSON.stringify([flags, loc, help?.startedAt]);
    if (signature === prev) return;
    prev = signature;
    layer.clearLayers();
    for (const f of flags) {
      const symbol = L.divIcon({
        className: 'personMarker',
        iconAnchor: [13, 35],
        iconSize: [46, 35],
        html: icon('person') + f.id,
      });
      L.marker(f, { icon: symbol, title: 'Person ' + f.id })
        .addTo(layer)
        .bindPopup('Person ' + f.id + ' · Caller flag');
    }
    if (flags.length)
      view.map.fitBounds([...flags, loc, help?.from].filter(Boolean), {
        padding: [52, 48],
        maxZoom: 17,
        animate: false,
      });
  };
}
function flagList(el, flags, action) {
  el.replaceChildren();
  for (const f of flags || []) {
    const button = document.createElement('button');
    button.innerHTML = icon('person') + ' Person ' + f.id;
    button.onclick = () => action(f);
    el.append(button);
  }
}
const coordinates = (p) => p.lat.toFixed(5) + ', ' + p.lng.toFixed(5);
const fieldNames = {
  patient: 'Who needs help',
  conscious: 'Conscious',
  bleeding: 'Heavy bleeding',
  floor: 'Floor',
  people_count: 'People',
  injured: 'Injured',
  trapped: 'Trapped',
  breathing: 'Breathing OK',
};
const statusLabel = {
  ringing: 'Ringing',
  active: 'On call',
  approved: 'Approved',
  rejected: 'Declined',
  ended: 'Ended',
  idle: 'Standby',
};


// Shared cartography for the three dashboard screens. Keep the base app's map implementation intact.
function dashboardMap(id,options={}) {
  const view=makeMap(id,{...options,zoomControl:false});
  const map=view.map, root=map.getContainer();
  map.attributionControl.setPrefix(false);
  map.eachLayer(layer=>{
    if(!(layer instanceof L.TileLayer))return;
    map.attributionControl.removeAttribution(layer.options.attribution);
    layer.options.attribution='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
    map.attributionControl.addAttribution(layer.options.attribution);
    const missing=new Set();
    const check=()=>root.classList.toggle('missingTiles',missing.size>0);
    layer.on('tileerror',e=>{missing.add(e.tile);check()});
    layer.on('tileunload tileload',e=>{missing.delete(e.tile);check()});
  });
  // Apply the palette only to street tiles. The text, pins and controls keep their original contrast.
  root.insertAdjacentHTML('beforeend',`<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <defs><filter id="streetInk" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
    <feColorMatrix values=".96 -.21 .25 0 0   .05 .93 .02 0 .018   -.34 .59 .75 0 .015   0 0 0 1 0"/>
    <feComponentTransfer>
      <feFuncR type="table" tableValues=".08 .13 .26 .39 .52 .67 .75 .89 1"/>
      <feFuncG type="table" tableValues=".13 .21 .31 .45 .58 .71 .80 .915 1"/>
      <feFuncB type="table" tableValues=".19 .27 .37 .52 .65 .76 .84 .915 1"/>
    </feComponentTransfer>
  </filter>
  <filter id="nightInk" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
    <feColorMatrix values="-.4 -.35 -.25 0 1   -.55 -.14 -.31 0 1  -.5 -.38 -.12 0 1  0 0 0 1 0"/>
    <feComponentTransfer>
      <feFuncR type="table" tableValues=".24 .09 .15 .22 .29 .41 .58 .77 .97"/>
      <feFuncG type="table" tableValues=".36 .16 .24 .37 .48 .59 .71 .86 .99"/>
      <feFuncB type="table" tableValues=".46 .235 .32 .45 .56 .68 .8 .91 1"/>
    </feComponentTransfer>
  </filter></defs></svg>
  <div class="tileWarning" role="status">Some map tiles unavailable</div>`);
  const glyphs={
    day:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    night:'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
    expand:'M4 10V4h6M14 4h6v6M4 14v6h6m4 0h6v-6',
    collapse:'M10 4v6H4m10-6v6h6M4 14h6v6m4 0v-6h6',
  };
  Object.assign(paths,glyphs);
  const control=L.control({position:'topleft'});
  control.onAdd=()=>{
    const div=L.DomUtil.create('div','mapStyles');
    for(const key of ['day','night']){
      const button=document.createElement('button');
      button.innerHTML=sym(key);button.type='button';
      button.title=key==='day'?'Day map':'Night map';
      button.setAttribute('aria-label',button.title);
      button.onclick=()=>setNight(key==='night');
      div.append(button);
    }
    L.DomEvent.disableClickPropagation(div);
    return div;
  };
  control.addTo(map);
  function setNight(night){
    root.classList.toggle('night',night);
    Array.from(control.getContainer().children).forEach((el,i)=>el.setAttribute('aria-pressed',i===Number(night)));
    try{localStorage.setItem('binbole-map',night?'night':'day')}catch{}
  }
  let night=false;
  try{night=localStorage.getItem('binbole-map')==='night'}catch{}
  setNight(night);
  const size=L.control({position:'topright'});
  const expand=document.createElement('button');
  size.onAdd=()=>{L.DomEvent.disableClickPropagation(expand);return expand};
  size.addTo(map);expand.classList.add('mapExpand');expand.type='button';
  function sizeIcon(big){
    expand.innerHTML=sym(big?'collapse':'expand');
    expand.title=big?'Close expanded map':'Expand map';
    expand.setAttribute('aria-label',expand.title);
    expand.setAttribute('aria-expanded',big);
  }
  sizeIcon(false);
  const dialog=document.createElement('dialog');
  dialog.className='wideMap';dialog.setAttribute('aria-label','Expanded map');
  const anchor=document.createComment('Map position');
  document.body.append(dialog);
  function resize(){
    map.invalidateSize({pan:true,animate:false});
    map.fire('layoutchange');
    expand.focus({preventScroll:true});
  }
  expand.onclick=()=>{
    if(dialog.open){dialog.close();return}
    root.before(anchor);
    dialog.append(root);sizeIcon(true);
    dialog.showModal();resize();
  };
  dialog.onclose=()=>{anchor.replaceWith(root);sizeIcon(false);resize()};
  L.control.zoom({position:'bottomright'}).addTo(map);
  L.control.scale({position:'bottomleft',imperial:false,maxWidth:72}).addTo(map);
  const observer=new ResizeObserver(()=>map.invalidateSize({animate:false}));
  observer.observe(root);
  map.on('unload',()=>observer.disconnect());

  // The context ring is a screen-sized accent, never an estimated GPS radius.
  let point=null,trail=null;
  const place=view.show;
  view.show=(loc,opts)=>{
    place(loc,opts);
    point=loc;
    if(trail && point)trail.setLatLngs([trail.getLatLngs()[0],point]);
    map.eachLayer(marker=>{
      if(!(marker instanceof L.Marker)||!marker.getElement())return;
      const el=marker.getElement();
      if(el.classList.contains('personMarker'))return;
      const ambulance=marker.options.zIndexOffset===1000;
      el.classList.toggle('rescueVan',ambulance);
      el.classList.toggle('primaryPin',!ambulance);
      el.setAttribute('aria-label',ambulance?'Simulated ambulance':root.closest('.marking')?'Person location':'Caller location');
    });
  };
  const drive=view.drive;
  view.drive=help=>{
    drive(help);
    if(trail){trail.remove();trail=null}
    if(help&&point){
      trail=L.polyline([help.from,point],{color:'#00856b',weight:4,dashArray:'3 9',interactive:false,opacity:.88}).addTo(map);
      map.eachLayer(m=>{
        if(m instanceof L.Marker && m.options.zIndexOffset===1000){
          m.getElement()?.classList.add('rescueVan');
          m.getElement()?.setAttribute('aria-label','Simulated ambulance');
        }
      });
    }
  };
  return view;
}

// Editorial pictograms. Each illustration uses the same ink outline and offset shadow.
const wheel = (x) =>
  `<circle cx="${x}" cy="121" r="17" fill="#243335"/><circle cx="${x}" cy="121" r="8" fill="#fffcf0"/>`;
const art = {
  fire: `<path d="M70 80V47H49v51m-18 36V84l49-37 45 40v47z" fill="#fff1d9"/><path d="M17 86L81 37l58 48-8 11-51-41-56 43Z" fill="#ec532f"/><path d="M47 134v-29h20v29" fill="#57473b"/><path fill="#ff6432" d="M129 141C76 142 60 106 87 70q-3 18 11 23C86 60 130 45 112 10q47 17 44 70 14-11 10-34 52 73-10 93Z"/><path fill="#ffc736" d="M129 141Q93 132 109 99l10 10q13-13 12-42 52 67-2 74Z"/><path stroke="none" fill="#fff5c3" d="M128 139q-12-8 7-31 17 28-7 31"/><path fill="#fd5420" stroke="none" d="M83 29Q71 18 91 4q-3 19-8 25m96 5q-17-4-18-22Z"/>`,
  medical: `<path d="M19 40h99q7 0 7 8v12h32l28 37 12 4v21H19Z" fill="#fffef5"/><path fill="#3eaa91" d="M19 94h109V60h29l28 37 12 4v21H19Z"/><path d="M138 70h14l18 24h-32Z" fill="#23565b"/><path d="M77 49h14v12h12v14H91v12H77V75H65V61h12Z" stroke="none" fill="#eb522b"/><rect x="101" y="28" width="19" height="12" rx="4" fill="#fe5832"/><path d="M110 17V8m-16 13-7-7m40 7 7-7" stroke="#d74125"/><path d="M23 112h167M27 40v53"/><path d="M5 58h39M1 72h29M6 86h11" stroke="#205a47"/>${wheel(56)}${wheel(158)}`,
  accident: `<g transform="rotate(9 93 106)"><path fill="#ef9a17" d="M12 114v-25l17-7 19-35q4-7 13-7h48q9 0 14 7l23 33 29 5 12 13-11 8 7 14H12Z"/><path fill="#395560" d="M42 79l17-28h21v28Zm49 0V51h21l20 28Z"/><path stroke="#afdad4" d="M64 56l-10 17m51-16-10 14"/><path d="M99 92h12m-87 17h132"/><path fill="#fffade" d="M152 89l18 4-6 9-13-4Z"/>${wheel(46)}${wheel(140)}</g><path d="M158 64l-13-29 22 11 9-33 7 29 24-13-14 26 20 10-26 8" fill="#ff6343"/><path d="M15 137h68m-30 8h44"/>`,
  violence: `<path d="M117 145q-66-17-70-108 34-2 70-24 22 16 69 24-1 86-69 108Z" fill="#8293ee"/><path d="M117 131Q69 110 61 48q32-4 56-21Z" fill="#5369c5" stroke="none"/><path fill="#fff9e9" d="M94 104 78 80q-4-11 7-10l14 13V46q6-10 12 0v22-32q6-10 12 0v32-26q6-10 12 0v30-17q6-9 12 0v33q-1 27-28 29-16 0-25-13Z"/><path d="M27 71h-16m21-17-15-7m15 40-14 8m175-42 13-9m-9 24h14"/>`,
};
const drawing = (kind) =>
  `<svg class="drawing" viewBox="0 0 220 158" aria-hidden="true"><ellipse cx="111" cy="140" rx="91" ry="7" fill="currentColor" opacity=".15"/><g stroke="#24302c" stroke-linejoin="round" stroke-linecap="round" stroke-width="4.1">${art[kind]}</g></svg>`;
