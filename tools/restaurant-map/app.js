"use strict";
const $=id=>document.getElementById(id);
const COLORS={restaurant:"#C0392B",fast_food:"#E67E22",cafe:"#6D4C41"};
const CAT_KEYS={restaurant:"r",fast_food:"f",cafe:"c"};
const R_MIN=0.5, R_MAX=14.5, UNKNOWN="?";
const SMALL_DATA_KM=9.5;   /* fast food and cafes were only collected out to here */
const STATUS_LABEL={want:"Want to try",tried:"Tried",avoid:"Avoid"};

/* ---------- storage ---------- */
function store(k,v){try{localStorage.setItem(k,v);return true;}catch(e){return false;}}
function load(k){try{return localStorage.getItem(k);}catch(e){return null;}}

/* ---------- map and base layers ---------- */
const imgB=[[BND.south,BND.west],[BND.north,BND.east]];
const map=L.map("map",{zoomControl:false,preferCanvas:true,zoomSnap:0.25,maxZoom:17,minZoom:9});
L.control.zoom({position:"topright"}).addTo(map);
map.setView([(BND.south+BND.north)/2,(BND.west+BND.east)/2],11);
const saved=L.imageOverlay("base.jpg",imgB);
/* Live map: OpenStreetMap's tiles, sharper when zoomed in but fetched over the network. */
const live=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  {maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
function setBase(mode){
  const isLive=mode==="live";
  if(isLive){map.removeLayer(saved);live.addTo(map);map.setMaxZoom(19);}
  else{map.removeLayer(live);saved.addTo(map);map.setMaxZoom(17);}
  $("m_live").setAttribute("aria-pressed",isLive);
  $("m_image").setAttribute("aria-pressed",!isLive);
  store("restaurantMapBase",mode);
}
setBase(load("restaurantMapBase")==="live"?"live":"image");
$("m_image").addEventListener("click",()=>setBase("image"));
$("m_live").addEventListener("click",()=>setBase("live"));
map.setMaxBounds(L.latLngBounds(imgB).pad(3));  /* loose: room to slide the whole circle clear of the panel at the widest radius */

const centre=DATA.house, HLL=[centre.lat,centre.lon];
const circle=L.circle(HLL,{radius:5000,color:"#14323c",weight:2,dashArray:"6 6",
  fillColor:"#14323c",fillOpacity:.06,interactive:false}).addTo(map);
const centreIcon=L.divIcon({className:"",iconSize:[30,30],iconAnchor:[15,15],
  html:'<div style="width:26px;height:26px;border-radius:50%;background:#14323c;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:15px">&#9733;</div>'});
L.marker(HLL,{icon:centreIcon,zIndexOffset:1000,title:"Centre of the circle"}).addTo(map)
  .bindPopup("<span class='nm'>Beddington Heights</span><br><span class='meta'>"+centre.addr+"</span>");

/* ---------- helpers ---------- */
function esc(s){return String(s||"").replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
/* OpenStreetMap cuisine tags look like "asian;vietnamese" or "coffee_shop": make them readable. */
function cuisineTokens(c){return String(c||"").toLowerCase().replace(/_/g," ").split(/\s*[;,]\s*/).map(x=>x.trim()).filter(Boolean);}
function fold(s){return String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1);}
let msgTimer=0;
function say(t){const el=$("msg"); if(!el) return; el.textContent=t; clearTimeout(msgTimer); if(t) msgTimer=setTimeout(()=>el.textContent="",7000);}

/* ---------- your marks: status (want / tried / avoid), rating and note per place ---------- */
const PKEY="restaurantMapPlaces";
let marks=null;
try{marks=JSON.parse(load(PKEY)||"null");}catch(e){marks=null;}
if(!marks||typeof marks!=="object"){
  /* first run on this version: carry over the earlier "Tried it" ticks */
  marks={};
  try{for(const id of JSON.parse(load("restaurantMapTried")||"[]")) marks[id]={s:"tried",t:Date.now()};}catch(e){}
  if(Object.keys(marks).length) saveMarks();
}
function saveMarks(){
  if(!store(PKEY,JSON.stringify(marks))) say("Couldn't save on this device (private browsing?). Use Back up to keep your marks.");
}
function mark(id){return marks[id]||{};}
function setMark(id,patch){
  const m=Object.assign({},marks[id]||{},patch,{t:Date.now()});
  for(const k of ["s","r","n"]) if(m[k]===undefined||m[k]===""||m[k]===null) delete m[k];
  if(m.s||m.r||m.n) marks[id]=m; else delete marks[id];
  saveMarks();
}

/* ---------- places ---------- */
const SRC={restaurant:DATA.restaurants,fast_food:DATA.fastfood,cafe:DATA.cafes};
const groups={}, items={}, byId={};
for(const k in SRC){
  groups[k]=L.markerClusterGroup({chunkedLoading:true,maxClusterRadius:45,showCoverageOnHover:false});
  items[k]=SRC[k].map(p=>{
    const o={k:k,d:p.d,p:p,id:k+"|"+p.lat+","+p.lon,cu:cuisineTokens(p.c)};
    o.c=o.cu.join(", ");
    o.words=fold(p.n+" "+o.c).split(/[^a-z0-9]+/).filter(Boolean);
    o.m=L.circleMarker([p.lat,p.lon],{radius:6,color:"#fff",weight:1.2,fillColor:COLORS[k],fillOpacity:.95})
      .bindPopup(()=>popup(o),{maxWidth:260,minWidth:220});
    o.m._place=o;
    byId[o.id]=o;
    return o;
  });
}
function info(p){
  const bits=[];
  if(p.a) bits.push(esc(p.a));
  if(p.ph) bits.push("<a href='tel:"+esc(p.ph.replace(/[^0-9+]/g,""))+"'>"+esc(p.ph)+"</a>");
  if(p.w&&/^https?:\/\//.test(p.w)) bits.push("<a href='"+esc(p.w)+"' target='_blank' rel='noopener nofollow'>Website &#8599;</a>");
  return bits.length?"<div class='info'>"+bits.join(" &middot; ")+"</div>":"";
}
function stars(r,id){
  let h="<div class='stars' role='group' aria-label='Your rating'>";
  for(let i=1;i<=5;i++) h+="<button type='button' data-star='"+i+"' data-id='"+esc(id)+"' class='"+(r>=i?"on":"")+"' aria-label='"+i+" star"+(i>1?"s":"")+"' aria-pressed='"+(r===i)+"'>&#9733;</button>";
  return h+"</div>";
}
function popup(o){
  const p=o.p, q=p.lat+","+p.lon, bits=[], m=mark(o.id);
  if(o.c) bits.push(esc(cap(o.c))); bits.push(p.d+" km from the centre");
  let h="<span class='nm'>"+esc(p.n)+"</span><br><span class='meta'>"+bits.join(" &middot; ")+"</span><br>"+
    "<a href='https://www.google.com/maps/search/?api=1&query="+q+"' target='_blank' rel='noopener'>Open in Maps &#8599;</a>"+
    " &nbsp; <a href='https://www.google.com/maps/dir/?api=1&destination="+q+"' target='_blank' rel='noopener'>Directions &#8599;</a>"+
    info(p)+
    "<div class='status' role='group' aria-label='Your status for this place'>";
  for(const s of ["want","tried","avoid"]) h+="<button type='button' data-set='"+s+"' data-s='"+s+"' data-id='"+esc(o.id)+"' aria-pressed='"+(m.s===s)+"'>"+STATUS_LABEL[s]+"</button>";
  h+="</div>";
  if(m.s==="tried"||m.r) h+=stars(m.r||0,o.id);
  h+="<textarea data-note='"+esc(o.id)+"' maxlength='500' placeholder='Note: favourite dish, who recommended it…' aria-label='Your note'>"+esc(m.n||"")+"</textarea>";
  return h;
}
const STYLE_NONE=k=>({radius:6,color:"#fff",weight:1.2,fillColor:COLORS[k],fillOpacity:.95});
const STYLES={
  want:k=>({radius:7,color:"#f1c40f",weight:3,fillColor:COLORS[k],fillOpacity:.95}),
  tried:()=>({radius:5,color:"#fff",weight:1.2,fillColor:"#2e7d32",fillOpacity:.75}),
  avoid:()=>({radius:4,color:"#fff",weight:1,fillColor:"#555",fillOpacity:.4})
};
function styleMark(o){const s=mark(o.id).s; o.m.setStyle(s?STYLES[s](o.k):STYLE_NONE(o.k));}
for(const id in byId) styleMark(byId[id]);

/* ---------- state (kept in the page link so it can be shared) ---------- */
const SHOWS=["all","untried","want","tried","avoid","every"];
const state={radius:5,enabled:{restaurant:true,fast_food:false,cafe:false},q:"",show:"all",cu:new Set()};
function readHash(){
  const h=new URLSearchParams(location.hash.slice(1));
  const r=parseFloat(h.get("r"));
  if(r>=R_MIN&&r<=R_MAX) state.radius=Math.round(r*4)/4;
  if(h.has("c")){const c=h.get("c"); for(const k in CAT_KEYS) state.enabled[k]=c.includes(CAT_KEYS[k]);}
  state.q=(h.get("q")||"").slice(0,60);
  state.show=SHOWS.includes(h.get("s"))?h.get("s"):(h.get("hide")==="1"?"untried":"all");
  state.cu=new Set((h.get("cu")||"").split("|").filter(Boolean).slice(0,20));
}
function writeHash(){
  const h=new URLSearchParams();
  h.set("r",state.radius);
  h.set("c",Object.keys(CAT_KEYS).filter(k=>state.enabled[k]).map(k=>CAT_KEYS[k]).join(""));
  if(state.q) h.set("q",state.q);
  if(state.show!=="all") h.set("s",state.show);
  if(state.cu.size) h.set("cu",[...state.cu].join("|"));
  history.replaceState(null,"","#"+h.toString());
}

/* ---------- filtering ---------- */
function statusOk(o){
  const s=mark(o.id).s;
  switch(state.show){
    case "all": return s!=="avoid";
    case "untried": return s!=="tried"&&s!=="avoid";
    case "every": return true;
    default: return s===state.show;
  }
}
function searchOk(o){
  /* every search word must start a word in the name or cuisine, so "pho" finds pho but not "Taphouse" */
  if(!state.q) return true;
  for(const w of fold(state.q).split(/[^a-z0-9]+/).filter(Boolean)) if(!o.words.some(x=>x.startsWith(w))) return false;
  return true;
}
function cuisineOk(o){
  if(!state.cu.size) return true;
  if(!o.cu.length) return state.cu.has(UNKNOWN);
  return o.cu.some(t=>state.cu.has(t));
}
function matches(o,skipCuisine){
  return o.d<=state.radius+1e-9 && statusOk(o) && searchOk(o) && (skipCuisine||cuisineOk(o));
}
const byDist=(a,b)=>a.d-b.d||(a.id<b.id?-1:a.id>b.id?1:0);
function shown(){
  const out=[]; for(const k in items) if(state.enabled[k]) for(const o of items[k]) if(matches(o)) out.push(o);
  return out.sort(byDist);
}
function counts(){
  for(const k in items){let c=0; for(const o of items[k]) if(matches(o)) c++; $("n_"+k).textContent=c;}
}
function rebuild(){
  for(const k in items){
    const g=groups[k];
    if(state.enabled[k]){
      g.clearLayers(); g.addLayers(items[k].filter(o=>matches(o)).map(o=>o.m));
      if(!map.hasLayer(g)) map.addLayer(g);
    } else if(map.hasLayer(g)) map.removeLayer(g);
  }
}
function statusLabel(){
  let inside=0,tried=0,want=0;
  for(const k in items) if(state.enabled[k]) for(const o of items[k]) if(o.d<=state.radius+1e-9){
    inside++; const s=mark(o.id).s; if(s==="tried") tried++; else if(s==="want") want++;
  }
  $("triedLbl").textContent=tried+" of "+inside+" tried"+(want?" · "+want+" to try":"");
}

/* ---------- cuisine chips (multi-select; "Unknown" for places with no cuisine tag) ---------- */
const CHIP_MAX=12;
function renderChips(){
  const tally={}; let unknown=0;
  for(const k in items) if(state.enabled[k]) for(const o of items[k]) if(matches(o,true)){
    if(!o.cu.length) unknown++; for(const t of new Set(o.cu)) tally[t]=(tally[t]||0)+1;
  }
  const top=Object.keys(tally).sort((a,b)=>tally[b]-tally[a]||a.localeCompare(b)).slice(0,CHIP_MAX);
  for(const t of state.cu) if(t!==UNKNOWN&&!top.includes(t)) top.push(t);   /* keep selected chips visible */
  let h=state.cu.size?"<button type='button' class='chip clear' data-cu=''>Clear &times;</button>":"";
  for(const t of top) h+="<button type='button' class='chip' data-cu='"+esc(t)+"' aria-pressed='"+state.cu.has(t)+"'>"+esc(cap(t))+"<small>"+(tally[t]||0)+"</small></button>";
  if(unknown||state.cu.has(UNKNOWN)) h+="<button type='button' class='chip' data-cu='"+UNKNOWN+"' aria-pressed='"+state.cu.has(UNKNOWN)+"'>Unknown<small>"+unknown+"</small></button>";
  $("chips").innerHTML=h;
}
$("chips").addEventListener("click",e=>{
  const b=e.target.closest("[data-cu]"); if(!b) return;
  const t=b.dataset.cu;
  if(!t) state.cu.clear(); else if(state.cu.has(t)) state.cu.delete(t); else state.cu.add(t);
  resetNext(); refresh();
});

/* ---------- list of what's shown, nearest first ---------- */
const LIST_MAX=60;
function renderList(){
  const ol=$("list"); if(ol.hidden) return;
  const all=shown(), rows=all.slice(0,LIST_MAX);
  ol.innerHTML=rows.length?rows.map(o=>{
    const m=mark(o.id);
    return "<li class='"+(m.s==="tried"?"done":"")+"'><button type='button' data-go='"+esc(o.id)+"'>"+
      "<span class='dot' style='background:"+COLORS[o.k]+"'></span>"+
      "<span class='ln'>"+esc(o.p.n)+(o.c?" <span class='lc'>"+esc(o.c)+"</span>":"")+
      (m.s?"<span class='st st-"+m.s+"'>"+STATUS_LABEL[m.s]+"</span>":"")+
      (m.r?"<span class='stars-s' aria-label='"+m.r+" stars'>"+"&#9733;".repeat(m.r)+"</span>":"")+"</span>"+
      "<span class='ld'>"+o.d.toFixed(1)+" km</span></button></li>";
  }).join("")+
    (all.length>LIST_MAX?"<li class='empty'>Showing the nearest "+LIST_MAX+" of "+all.length+". Shrink the circle, pick a cuisine or search to narrow it.</li>":"")
    :"<li class='empty'>Nothing matches. Try a bigger circle, another category, fewer cuisines or a different search.</li>";
}
$("list").addEventListener("click",e=>{
  const b=e.target.closest("[data-go]"); if(b) focusPlace(byId[b.dataset.go]);
});
$("listBtn").addEventListener("click",()=>{
  const ol=$("list"), open=ol.hidden; ol.hidden=!open;
  $("listBtn").setAttribute("aria-expanded",open); renderList();
});

/* ---------- highlight, "next nearest" and "pick for me" ---------- */
let hl=null, lastShown=null, openPopup=null;
map.on("popupopen",e=>{
  openPopup=e.popup;
  /* Leaflet's auto-pan doesn't know about the panel: nudge the map so the card isn't hidden behind it */
  requestAnimationFrame(()=>{
    const el=e.popup.getElement(), panel=document.querySelector(".panel"); if(!el) return;
    const r=el.getBoundingClientRect(), pr=panel.getBoundingClientRect();
    if(innerWidth<=600){
      const over=r.bottom-(pr.top-8);
      const dy=Math.min(over,r.top-8);   /* never push the top of the card off the screen */
      if(dy>0) map.panBy([0,dy]);
    } else if(r.left<pr.right+8&&r.top<pr.bottom){
      map.panBy([r.left-(pr.right+8),0]);
    }
  });
});
map.on("popupclose",e=>{if(openPopup===e.popup) openPopup=null;});
function focusPlace(o){
  if(needRebuild){needRebuild=false; rebuild();}
  if(hl) map.removeLayer(hl);
  hl=L.marker([o.p.lat,o.p.lon],{interactive:false,zIndexOffset:900,
    icon:L.divIcon({className:"",iconSize:[34,34],iconAnchor:[17,17],html:'<div class="hl"></div>'})}).addTo(map);
  /* the pin is only on the map if its category is switched on and it passes the filters */
  if(map.hasLayer(groups[o.k])&&groups[o.k].hasLayer(o.m)) groups[o.k].zoomToShowLayer(o.m,()=>o.m.openPopup());
  else {
    map.setView([o.p.lat,o.p.lon],Math.max(map.getZoom(),15));
    const pp=L.popup({maxWidth:260,minWidth:220}).setLatLng([o.p.lat,o.p.lon]).setContent(popup(o));
    pp._place=o; pp.openOn(map);
  }
}
function candidates(){return shown().filter(o=>{const s=mark(o.id).s; return s!=="tried"&&s!=="avoid";});}
const NONE_LEFT="Nothing untried matches inside the circle. Widen it or loosen the filters.";
function nextNearest(){
  const list=candidates();
  if(!list.length){say(NONE_LEFT); return;}
  /* the first place after the last one shown, so marking one tried doesn't skip the next */
  const after=lastShown?list.find(x=>byDist(x,lastShown)>0):null;
  const o=after||list[0]; lastShown=o; say("");
  focusPlace(o);
}
function pickForMe(){
  const list=candidates(); if(!list.length){say(NONE_LEFT); return;}
  const want=list.filter(o=>mark(o.id).s==="want"), pool=want.length?want:list;
  const o=pool[Math.floor(Math.random()*pool.length)];
  say(want.length?"Picked from your "+want.length+" want-to-try place"+(want.length>1?"s":"")+".":"Picked at random from "+list.length+" untried place"+(list.length>1?"s":"")+".");
  lastShown=null; focusPlace(o);
}
$("nextBtn").addEventListener("click",nextNearest);
$("pickBtn").addEventListener("click",pickForMe);

/* ---------- editing marks from a pin's card ---------- */
function placeOfPopup(){
  if(!openPopup) return null;
  return openPopup._place||(openPopup._source&&openPopup._source._place)||null;
}
function afterMarkChange(o,rerender){
  styleMark(o); statusLabel(); renderList();
  if(rerender&&openPopup&&placeOfPopup()===o) openPopup.setContent(popup(o));
  /* keep the open card on screen even if the new status filters the pin out; refresh the rest */
  counts(); renderChips();
  if(state.show==="every") return;
  if(openPopup&&placeOfPopup()===o) needRebuild=true; else rebuild();
}
/* a status change can filter out the pin whose card is open: redraw once the card closes */
let needRebuild=false;
map.on("popupclose",()=>{
  if(needRebuild) setTimeout(()=>{if(needRebuild&&!openPopup){needRebuild=false; rebuild();}},50);
});
document.addEventListener("click",e=>{
  const sb=e.target.closest("[data-set]");
  if(sb&&byId[sb.dataset.id]){
    const o=byId[sb.dataset.id], s=sb.dataset.set;
    setMark(o.id,{s:mark(o.id).s===s?undefined:s});      /* tap the active status again to clear it */
    afterMarkChange(o,true); return;
  }
  const st=e.target.closest("[data-star]");
  if(st&&byId[st.dataset.id]){
    const o=byId[st.dataset.id], r=+st.dataset.star;
    setMark(o.id,{r:mark(o.id).r===r?undefined:r});
    afterMarkChange(o,true);
  }
});
let noteTimer=0;
document.addEventListener("input",e=>{
  const id=e.target.dataset&&e.target.dataset.note; if(!id||!byId[id]) return;
  clearTimeout(noteTimer);
  const v=e.target.value.slice(0,500);
  noteTimer=setTimeout(()=>{setMark(id,{n:v.trim()?v:undefined}); renderList();},300);
});

/* ---------- back up and restore ---------- */
$("exportBtn").addEventListener("click",()=>{
  const n=Object.keys(marks).length;
  if(!n){say("Nothing to back up yet. Mark a place first."); return;}
  const blob=new Blob([JSON.stringify({app:"pullan-restaurant-map",version:1,exported:new Date().toISOString(),places:marks},null,1)],{type:"application/json"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob); a.download="restaurant-map-backup-"+new Date().toISOString().slice(0,10)+".json";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  say("Backed up "+n+" place"+(n>1?"s":"")+".");
});
$("importBtn").addEventListener("click",()=>$("importFile").click());
$("importFile").addEventListener("change",async e=>{
  const f=e.target.files[0]; e.target.value=""; if(!f) return;
  try{
    if(f.size>2e6) throw new Error("too big");
    const j=JSON.parse(await f.text());
    if(!j||j.app!=="pullan-restaurant-map"||!j.places||typeof j.places!=="object") throw new Error("not a backup");
    let added=0;
    for(const id in j.places){
      const m=j.places[id]; if(!byId[id]||!m||typeof m!=="object") continue;
      const clean={};
      if(["want","tried","avoid"].includes(m.s)) clean.s=m.s;
      if(Number.isInteger(m.r)&&m.r>=1&&m.r<=5) clean.r=m.r;
      if(typeof m.n==="string"&&m.n.trim()) clean.n=m.n.slice(0,500);
      clean.t=Number.isFinite(m.t)?m.t:0;
      if(!(clean.s||clean.r||clean.n)) continue;
      if(!marks[id]||(marks[id].t||0)<=clean.t){marks[id]=clean; added++;}   /* the newer mark wins */
    }
    saveMarks(); for(const id in byId) styleMark(byId[id]); refresh();
    say("Restored "+added+" place"+(added===1?"":"s")+".");
  }catch(err){say("That file isn't a restaurant map backup.");}
});

/* ---------- controls ---------- */
function fitCircle(){
  const pr=document.querySelector(".panel").getBoundingClientRect(), phone=innerWidth<=600;
  const pad=phone?{paddingTopLeft:[10,10],paddingBottomRight:[10,Math.max(10,innerHeight-pr.top+10)]}
                 :{paddingTopLeft:[pr.right+10,10],paddingBottomRight:[10,10]};
  map.fitBounds(L.latLng(HLL).toBounds(state.radius*2000),pad);
}
function coverNote(){$("cover").hidden=!(state.radius>SMALL_DATA_KM&&(state.enabled.fast_food||state.enabled.cafe));}
function refresh(){counts(); rebuild(); statusLabel(); renderChips(); renderList(); coverNote(); writeHash();}
function resetNext(){lastShown=null; if(hl){map.removeLayer(hl);hl=null;}}

const slider=$("radius");
function showRadius(){$("radlbl").textContent=state.radius.toFixed(1); circle.setRadius(state.radius*1000);}
let last=0;
slider.addEventListener("input",()=>{
  state.radius=parseFloat(slider.value); showRadius(); counts(); statusLabel(); coverNote();
  const now=Date.now(); if(now-last>160){last=now; rebuild();}
});
slider.addEventListener("change",()=>{resetNext(); refresh(); fitCircle();});
for(const k in items){
  $("c_"+k).addEventListener("change",e=>{state.enabled[k]=e.target.checked; resetNext(); refresh();});
}
let qTimer=0;
$("q").addEventListener("input",e=>{
  clearTimeout(qTimer);
  qTimer=setTimeout(()=>{state.q=e.target.value.trim().slice(0,60); resetNext(); refresh();},150);
});
$("show").addEventListener("change",e=>{state.show=e.target.value; resetNext(); refresh();});
window.addEventListener("hashchange",()=>{readHash(); syncControls(); refresh(); fitCircle();});
$("minBtn").addEventListener("click",()=>{
  const min=document.querySelector(".panel").classList.toggle("min");
  $("minBtn").setAttribute("aria-expanded",!min);
});

function syncControls(){
  slider.value=state.radius; showRadius();
  for(const k in items) $("c_"+k).checked=state.enabled[k];
  $("q").value=state.q; $("show").value=state.show;
}
readHash(); syncControls(); refresh(); fitCircle();
