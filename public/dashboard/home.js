const clips={
  medical:['627e0abfed06a721f3709e242e9995fa967b268d','یہاں طبی ایمرجنسی ہے۔','There’s a medical emergency here.'],
  fire:['10ae69a4cef438a9eec783a921fa009c211da499','یہاں آگ لگی ہے۔','There’s a fire here.'],
  accident:['5587ffc373926b0035b8801d801ee0125b8a62b4','یہاں حادثہ ہوا ہے۔','There’s been an accident here.'],
  violence:['85d32d5647b9c46279624cfe0a58e4b8c7ada4d9','انہیں کسی سے خطرہ ہے۔','Someone is threatening them.']
};
const voice=$('voice');
let current;
function select(kind){
  const [id,text,translation]=clips[kind];
  const changed=current && current!==kind;
  current=kind;
  voice.src='/audio/'+id+'.mp3';
  $('spoken').textContent=$('phrase').textContent=text;
  $('translation').textContent=translation;
  $('chosen').className=kind;
  $('chosen').innerHTML=drawing(kind);
  if(changed) glide($('spoken'), {y:4});
  document.querySelectorAll('#preview button').forEach(b=>b.setAttribute('aria-pressed',b.className===kind));
}
async function listen(){
  try{await voice.play()}catch(e){if(e.name!=='AbortError')notify('Voice preview unavailable. The Urdu text is shown on screen.')}
}
for(const kind of ['fire','medical','accident','violence']){
  const b=document.createElement('button');b.className=kind;
  b.innerHTML='<strong>'+names[kind][0]+'</strong><span lang="ur">'+names[kind][1]+'</span>'+drawing(kind);
  b.setAttribute('aria-label','Hear the '+names[kind][0]+' example in Urdu');
  b.onclick=()=>{select(kind);listen()};$('preview').append(b);
}
select('medical');
document.querySelectorAll('.listen').forEach(b=>b.onclick=()=>voice.paused?listen():voice.pause());
function reflectAudio(){
  document.body.classList.toggle('playing',!voice.paused);
  document.querySelector('.listenLabel').textContent=voice.paused?'Hear the voice':'Pause voice';
  document.querySelector('.sample button').setAttribute('aria-label',voice.paused?'Play Urdu voice preview':'Pause Urdu voice preview');
}
voice.onplay=voice.onpause=voice.onended=reflectAudio;
for(const wave of document.querySelectorAll('.wave')){
  wave.innerHTML=[5,11,18,8,14,24,12,6,17,10,5].map((v,i)=>'<i style="height:'+v+'px;animation-delay:-'+i*0.18+'s"></i>').join('');
}
// The contour lines follow the uneven profile of a sound wave around the phone.
for(let i=0;i<26;i++){
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  const points=[];
  for(let j=0;j<=240;j++){
    const t=j*Math.PI/120;
    const r=162+8.8*i+Math.sin(t*3+i*.065)*32+Math.cos(t*5)*13;
    points.push((345+r*Math.cos(t)).toFixed(1)+','+(353+.87*r*Math.sin(t)).toFixed(1));
  }
  path.setAttribute('d','M'+points.join('L')+'Z');$('contours').append(path);
}
document.querySelectorAll('[data-step]').forEach(button=>button.onclick=()=>{
  document.querySelectorAll('[data-step]').forEach(b=>b.setAttribute('aria-pressed',b===button));
  document.querySelectorAll('.scene').forEach((s,i)=>s.hidden=i!==Number(button.dataset.step));
});
const menu=$('menu');
function toggle(open){$('links').classList.toggle('show',open);menu.setAttribute('aria-expanded',open)}
menu.onclick=()=>toggle(menu.getAttribute('aria-expanded')!=='true');
$('links').onclick=()=>toggle(false);
window.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)});

// Reveal each group once. Content is visible even without a scroll observer.
if ('IntersectionObserver' in window && !calm.matches) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      glide(entry.target, { y: 12, duration: 440 });
    }
  });
  document.querySelectorAll('.section h2, .explain, .teamRow p, .desks, .faq > div').forEach(el => observer.observe(el));
}
