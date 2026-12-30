"use strict";
const $=id=>document.getElementById(id);
const COLORS={restaurant:"#C0392B",fast_food:"#E67E22",cafe:"#6D4C41"};
const CAT_KEYS={restaurant:"r",fast_food:"f",cafe:"c"};
const R_MIN=0.5, R_MAX=9.5;

/* ---------- map and base layers ---------- */
const imgB=[[BND.south,BND.west],[BND.north,BND.east]];
const map=L.map("map",{zoomControl:false,preferCanvas:true,zoomSnap:0.25,maxZoom:17,minZoom:10});
L.control.zoom({position:"topright"}).addTo(map);
map.setView([(BND.south+BND.north)/2,(BND.west+BND.east)/2],11);
const saved=L.imageOverlay("base.jpg",imgB);
/* Live map: OpenStreetMap's tiles, sharper when zoomed in but fetched over the network. */
const live=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  {maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
function store(k,v){try{localStorage.setItem(k,v);}catch(e){}}
function load(k){try{return localStorage.getItem(k);}catch(e){return null;}}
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
map.setMaxBounds(L.latLngBounds(imgB).pad(0.6));  /* room to slide the circle clear of the panel */

const centre=DATA.house, HLL=[centre.lat,centre.lon];
const circle=L.circle(HLL,{radius:5000,color:"#14323c",weight:2,dashArray:"6 6",
  fillColor:"#14323c",fillOpacity:.06,interactive:false}).addTo(map);
const centreIcon=L.divIcon({className:"",iconSize:[30,30],iconAnchor:[15,15],
  html:'<div style="width:26px;height:26px;border-radius:50%;background:#14323c;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:15px">&#9733;</div>'});
L.marker(HLL,{icon:centreIcon,zIndexOffset:1000}).addTo(map)
  .bindPopup("<span class='nm'>Beddington Heights</span><br><span class='meta'>"+centre.addr+"</span>");

/* ---------- places ---------- */
function esc(s){return String(s||"").replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
/* OpenStreetMap cuisine tags look like "asian;vietnamese" or "coffee_shop": make them readable. */
function cuisine(c){return String(c||"").replace(/_/g," ").split(/\s*[;,]\s*/).filter(Boolean).join(", ");}
function fold(s){return String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");}

const TKEY="restaurantMapTried";
let tried=new Set(); try{tried=new Set(JSON.parse(load(TKEY)||"[]"));}catch(e){}
function saveTried(){store(TKEY,JSON.stringify([...tried]));}

const SRC={restaurant:DATA.restaurants,fast_food:DATA.fastfood,cafe:DATA.cafes};
const groups={}, items={}, byId={};
for(const k in SRC){
  groups[k]=L.markerClusterGroup({chunkedLoading:true,maxClusterRadius:45,showCoverageOnHover:false});
  items[k]=SRC[k].map(p=>{
    const o={k:k,d:p.d,p:p,id:k+"|"+p.lat+","+p.lon,c:cuisine(p.c)};
    o.words=fold(p.n+" "+o.c).split(/[^a-z0-9]+/).filter(Boolean);
    o.m=L.circleMarker([p.lat,p.lon],{radius:6,color:"#fff",weight:1.2,fillColor:COLORS[k],fillOpacity:.95})
      .bindPopup(()=>popup(o));
    byId[o.id]=o;
    return o;
  });
}
function popup(o){
  const p=o.p, q=p.lat+","+p.lon, bits=[];
  if(o.c) bits.push(esc(o.c)); bits.push(p.d+" km away");
  return "<span class='nm'>"+esc(p.n)+"</span><br><span class='meta'>"+bits.join(" &middot; ")+"</span><br>"+
    "<a href='https://www.google.com/maps/search/?api=1&query="+q+"' target='_blank' rel='noopener'>Open in Maps &#8599;</a>"+
    " &nbsp; <a href='https://www.google.com/maps/dir/?api=1&destination="+q+"' target='_blank' rel='noopener'>Directions &#8599;</a>"+
    "<label class='tried'><input type='checkbox' data-id='"+esc(o.id)+"'"+(tried.has(o.id)?" checked":"")+"> Tried it</label>";
}
function styleTried(o){
  o.m.setStyle(tried.has(o.id)?{fillColor:"#9aa8ac",fillOpacity:.55,radius:5}:{fillColor:COLORS[o.k],fillOpacity:.95,radius:6});
}
for(const id in byId) styleTried(byId[id]);

/* ---------- state (kept in the page link so it can be shared) ---------- */
const state={radius:5,enabled:{restaurant:true,fast_food:false,cafe:false},q:"",hide:false};
function readHash(){
  const h=new URLSearchParams(location.hash.slice(1));
  const r=parseFloat(h.get("r"));
  if(r>=R_MIN&&r<=R_MAX) state.radius=Math.round(r*4)/4;
  if(h.has("c")){const c=h.get("c"); for(const k in CAT_KEYS) state.enabled[k]=c.includes(CAT_KEYS[k]);}
  if(h.has("q")) state.q=h.get("q").slice(0,60);
  state.hide=h.get("hide")==="1";
}
function writeHash(){
  const h=new URLSearchParams();
  h.set("r",state.radius);
  h.set("c",Object.keys(CAT_KEYS).filter(k=>state.enabled[k]).map(k=>CAT_KEYS[k]).join(""));
  if(state.q) h.set("q",state.q);
  if(state.hide) h.set("hide","1");
  history.replaceState(null,"","#"+h.toString());
}

/* ---------- filtering ---------- */
function matches(o){
  if(o.d>state.radius+1e-9) return false;
  if(state.hide&&tried.has(o.id)) return false;
  /* every search word must start a word in the name or cuisine, so "pho" finds pho but not "Taphouse" */
  if(state.q){for(const w of fold(state.q).split(/[^a-z0-9]+/).filter(Boolean)) if(!o.words.some(x=>x.startsWith(w))) return false;}
  return true;
}
function shown(){
  const out=[]; for(const k in items) if(state.enabled[k]) for(const o of items[k]) if(matches(o)) out.push(o);
  return out.sort((a,b)=>a.d-b.d||(a.id<b.id?-1:a.id>b.id?1:0));
}
function counts(){
  for(const k in items){let c=0; for(const o of items[k]) if(matches(o)) c++; $("n_"+k).textContent=c;}
}
function rebuild(){
  for(const k in items){
    const g=groups[k];
    if(state.enabled[k]){
      g.clearLayers(); g.addLayers(items[k].filter(matches).map(o=>o.m));
      if(!map.hasLayer(g)) map.addLayer(g);
    } else if(map.hasLayer(g)) map.removeLayer(g);
  }
}
function triedLabel(){
  let inside=0,done=0;
  for(const k in items) if(state.enabled[k]) for(const o of items[k]) if(o.d<=state.radius+1e-9){inside++; if(tried.has(o.id)) done++;}
  $("triedLbl").textContent=done+" of "+inside+" tried";
}
let msgTimer=0;
function say(t){$("msg").textContent=t; clearTimeout(msgTimer); if(t) msgTimer=setTimeout(()=>$("msg").textContent="",6000);}

/* ---------- list of what's shown, nearest first ---------- */
const LIST_MAX=60;
function renderList(){
  const ol=$("list"); if(ol.hidden) return;
  const all=shown(), rows=all.slice(0,LIST_MAX);
  ol.innerHTML=rows.length?rows.map(o=>
    "<li class='"+(tried.has(o.id)?"done":"")+"'><button type='button' data-go='"+esc(o.id)+"'>"+
    "<span class='dot' style='background:"+COLORS[o.k]+"'></span>"+
    "<span class='ln'>"+esc(o.p.n)+(o.c?" <span class='lc'>"+esc(o.c)+"</span>":"")+"</span>"+
    "<span class='ld'>"+o.d.toFixed(1)+" km</span></button></li>").join("")+
    (all.length>LIST_MAX?"<li class='empty'>Showing the nearest "+LIST_MAX+" of "+all.length+". Shrink the circle or search to narrow it.</li>":"")
    :"<li class='empty'>Nothing matches. Try a bigger circle, another category or a different search.</li>";
}
$("list").addEventListener("click",e=>{
  const b=e.target.closest("[data-go]"); if(b) focusPlace(byId[b.dataset.go]);
});
$("listBtn").addEventListener("click",()=>{
  const ol=$("list"), open=ol.hidden; ol.hidden=!open;
  $("listBtn").setAttribute("aria-expanded",open); renderList();
});

/* ---------- highlight and "next nearest" ---------- */
let hl=null, lastShown=null;
function focusPlace(o){
  if(hl) map.removeLayer(hl);
  hl=L.marker([o.p.lat,o.p.lon],{interactive:false,zIndexOffset:900,
    icon:L.divIcon({className:"",iconSize:[34,34],iconAnchor:[17,17],html:'<div class="hl"></div>'})}).addTo(map);
  /* the pin is only on the map if its category is switched on and it passes the filters */
  if(map.hasLayer(groups[o.k])&&groups[o.k].hasLayer(o.m)) groups[o.k].zoomToShowLayer(o.m,()=>o.m.openPopup());
  else {map.setView([o.p.lat,o.p.lon],Math.max(map.getZoom(),15)); L.popup().setLatLng([o.p.lat,o.p.lon]).setContent(popup(o)).openOn(map);}
}
function nextNearest(){
  const list=shown().filter(o=>!tried.has(o.id));
  if(!list.length){say(state.q?"Nothing untried matches your search inside the circle.":"You've tried everything in the circle. Widen it to find more."); return;}
  /* the first place after the last one shown, so ticking one off doesn't skip the next */
  const after=lastShown?list.find(x=>x.d>lastShown.d||(x.d===lastShown.d&&x.id>lastShown.id)):null;
  const o=after||list[0]; lastShown=o; say("");
  focusPlace(o);
}
$("nextBtn").addEventListener("click",nextNearest);

/* ---------- ticking places off ---------- */
document.addEventListener("change",e=>{
  const id=e.target.dataset&&e.target.dataset.id; if(!id||!byId[id]) return;
  e.target.checked?tried.add(id):tried.delete(id);
  saveTried(); styleTried(byId[id]); triedLabel(); renderList();
  if(state.hide){counts(); rebuild();}
});

/* ---------- controls ---------- */
function fitCircle(){
  const pr=document.querySelector(".panel").getBoundingClientRect(), phone=innerWidth<=600;
  const pad=phone?{paddingTopLeft:[10,10],paddingBottomRight:[10,Math.max(10,innerHeight-pr.top+10)]}
                 :{paddingTopLeft:[pr.right+10,10],paddingBottomRight:[10,10]};
  map.fitBounds(L.latLng(HLL).toBounds(state.radius*2000),pad);
}
function refresh(){counts(); rebuild(); triedLabel(); renderList(); writeHash();}
function resetNext(){lastShown=null; if(hl){map.removeLayer(hl);hl=null;}}

const slider=$("radius");
function showRadius(){$("radlbl").textContent=state.radius.toFixed(1); circle.setRadius(state.radius*1000);}
let last=0;
slider.addEventListener("input",()=>{
  state.radius=parseFloat(slider.value); showRadius(); counts(); triedLabel();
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
$("hideTried").addEventListener("change",e=>{state.hide=e.target.checked; resetNext(); refresh();});
window.addEventListener("hashchange",()=>{$("minBtn").addEventListener("click",()=>{
  const min=document.querySelector(".panel").classList.toggle("min");
  $("minBtn").setAttribute("aria-expanded",!min);
});
readHash(); syncControls(); refresh(); fitCircle();});

function syncControls(){
  slider.value=state.radius; showRadius();
  for(const k in items) $("c_"+k).checked=state.enabled[k];
  $("q").value=state.q; $("hideTried").checked=state.hide;
}
$("minBtn").addEventListener("click",()=>{
  const min=document.querySelector(".panel").classList.toggle("min");
  $("minBtn").setAttribute("aria-expanded",!min);
});
readHash(); syncControls(); refresh(); fitCircle();
