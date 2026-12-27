/* Native At-Towfiiq prayer dock. Times come from the masjid's MasjidBox listing via our Worker. */
(() => {
 "use strict";
 const NAMES=["Fajr","Dhuhr","Asr","Maghrib","Isha"];
 const $=id=>document.getElementById(id);
 const panel=$("prayerDockPanel"),toggle=$("prayerDockToggle"),bar=$("prayerDockTimes");
 const rows=$("prayerDockRows"),displayDate=$("prayerDockDate"),jumuah=$("prayerDockJumuah"),jumuahWeek=$("prayerDockJumuahWeek");
 if(!panel||!toggle||!bar||!rows||!displayDate||!jumuah)return;
 let loading=false;
 const CACHE_KEY="at-towfiiq-prayer-payload-v3";
 const localDay=()=>{
   const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
   const val=t=>parts.find(p=>p.type===t)?.value||"";
   return [val("year"),val("month"),val("day")].join("-");
 };
 function validToday(data){
   return data?.date===localDay()&&Array.isArray(data.prayers)&&data.prayers.length===5&&
    NAMES.every(name=>data.prayers.some(p=>p.name===name))&&
    data.prayers.some(p=>p.jamaah);
 }
 function readToday(){
   try{const data=JSON.parse(localStorage.getItem(CACHE_KEY)||"null");return validToday(data)?data:null;}
   catch{return null;}
 }
 function saveToday(data){
   if(!validToday(data))return;
   try{localStorage.setItem(CACHE_KEY,JSON.stringify(data));}catch{}
 }
 function display(data,cached=false){
   const prayers=NAMES.map(name=>data.prayers.find(p=>p.name===name)||{name,begins:null,jamaah:null});
   render(prayers,data.nextPrayer?.name||"");
   jumuah.textContent=data.jumuah||"—";
   if(jumuahWeek){
     const iso=data.jumuahDate;
     const friday=typeof iso==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?
       new Date(iso+"T12:00:00Z"):null;
     jumuahWeek.textContent=friday&&!Number.isNaN(friday.getTime())?
       "· "+new Intl.DateTimeFormat("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"Europe/London"}).format(friday):"";
   }
   jumuah.title=data.jumuahBasis||"";
   const missing=prayers.filter(p=>!p.jamaah).length;
   displayDate.textContent=data.displayDate+
    (data.sourceFormat?.startsWith("official-printed")?" · Official masjid timetable":data.sourceFormat==="published-masjid-2026"?" · Masjid published times":data.sourceFormat==="cross-checked-2026"?" · Please confirm today’s times with masjid":"")+
    (cached?" · Last verified today":missing?" · "+missing+" prayer"+(missing===1?"":"s")+" unavailable":"");
 }
 function render(list,next){
   bar.replaceChildren(...list.map(p=>{
     const el=document.createElement("span");
     if(p.name===next)el.classList.add("next");
     const name=document.createElement("small");name.textContent=p.name;
     const time=document.createElement("strong");time.textContent=p.jamaah||"—";
     el.append(name,time);return el;
   }));
   rows.replaceChildren(...list.map(p=>{
     const el=document.createElement("div");
     el.className="at-prayer-row"+(p.name===next?" next":"");
     const name=document.createElement("strong");name.textContent=p.name;
     const begins=document.createElement("span");begins.textContent=p.begins||"—";
     const congregation=document.createElement("b");congregation.textContent=p.jamaah||"—";
     el.append(name,begins,congregation);return el;
   }));
 }
 function empty(message) {
   render(NAMES.map(name=>({name,begins:null,jamaah:null})),"");
   jumuah.textContent="—";
   if(jumuahWeek)jumuahWeek.textContent="";
   jumuah.title="";
   displayDate.textContent=message;
 }
 async function refresh() {
   if(loading)return;
   loading=true;
   try {
     const response=await fetch("/api/public/prayer-times",{cache:"no-store"});
     if(!response.ok){
       const body=await response.json().catch(()=>({}));
       throw Error(typeof body.reason==="string"?body.reason:"Upstream timetable unavailable");
     }
     const data=await response.json();
     if(!Array.isArray(data.prayers)||data.prayers.length!==5||!data.displayDate)throw Error("Invalid timetable");
     if(!validToday(data))throw Error("Prayer data is not verified for today's London date");
     saveToday(data);
     display(data,data.sourceFormat==="cached-today");
   }catch(err){
     const saved=readToday();
     if(saved)display(saved,true);
     else empty("Timetable temporarily unavailable · Contact the masjid");
     console.warn("At-Towfiq timetable:",err instanceof Error?err.message:String(err));
   }finally{loading=false;}
 }
 function setOpen(open,focus=true) {
   panel.hidden=!open;
   toggle.setAttribute("aria-expanded",String(open));
   if(focus)(open?$("prayerDockClose"):toggle).focus();
 }
 toggle.addEventListener("click",()=>setOpen(panel.hidden));
 $("prayerDockClose").addEventListener("click",()=>setOpen(false));
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!panel.hidden)setOpen(false);});
 document.addEventListener("pointerdown",e=>{
   if(!panel.hidden&&!$("prayerDock").contains(e.target))setOpen(false,false);
 });
 const previous=readToday();
 if(previous)display(previous,true);
 else empty("Loading today's iqamah…");
 refresh();
 setInterval(refresh,5*60*1000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
})();
