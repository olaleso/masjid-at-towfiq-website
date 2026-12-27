import {publishedPrayerTimetable,publishedPrayerCoverage,publishedWeeklyJumuah} from "./published-prayer-timetable.mjs";
// At-Towfiiq live MasjidBox parser, adapted from the uploaded Al-Hidaya route.
const SOURCE_URL = "https://masjidbox.com/prayer-times/masjid-at-towfiiq";
const ZONE="Europe/London";
const NAMES=["Fajr","Dhuhr","Asr","Maghrib","Isha"];
// Legacy MasjidBox fallback for dates without a published annual timetable:
// the masjid previously confirmed 13:00. Published weekly Friday times below
// supersede this older fallback for the complete 2027 schedule.
export const MASJID_JUMUAH_IQAMAH="13:00";
export function isLondonFriday(date){
 return new Intl.DateTimeFormat("en-GB",{weekday:"long",timeZone:ZONE}).format(date)==="Friday";
}
// On ordinary days use today’s published MasjidBox Dhuhr, never a hard-coded time.
// On Fridays the masjid-confirmed Jumu’ah replaces the Dhuhr congregation.
export function dhuhrIqamah(date,publishedIqamah=null){
 return isLondonFriday(date)?MASJID_JUMUAH_IQAMAH:publishedIqamah;
}
const HOURS={Fajr:[0,12],Dhuhr:[10,16],Asr:[11,20],Maghrib:[14,23],Isha:[15,23],Jumuah:[10,17]};
export function londonDate(date) {
  const parts=new Intl.DateTimeFormat("en-GB",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:ZONE}).formatToParts(date);
  const p=Object.fromEntries(parts.map(item=>[item.type,item.value]));
  return p.year+"-"+p.month+"-"+p.day;
}
function londonMinutes(date) {
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:ZONE}).formatToParts(date).map(item=>[item.type,item.value]));
  return Number(p.hour)*60+Number(p.minute);
}
function dateKey(item) {
  const d=item?.hijri?.gregorian || item?.date;
  return typeof d==="string" ? d.slice(0,10) : "";
}
function following(iso) {
  const date=new Date(iso+"T12:00:00Z");
  date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}
export function decodeMasjidboxState(source) {
  return decodeURIComponent(source.replace(/%u([0-9a-f]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16))));
}
export function parseTime(value,prayer) {
  for(const item of (Array.isArray(value)?value:[value])) {
    if(typeof item!=="string") continue;
    const m=/(?:T|^)([0-2]\d):([0-5]\d)(?:\D|$)/.exec(item);
    if(!m) continue;
    const hour=Number(m[1]),minute=Number(m[2]);
    const [low,high]=HOURS[prayer]||[0,23];
    if(hour>23 || (hour===0&&minute===0) || hour<low || hour>high) continue;
    return String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0");
  }
  return null;
}
const minutes=time=>time?Number(time.slice(0,2))*60+Number(time.slice(3,5)):-1;
export function buildPayload(state,now=new Date()) {
  const feed=state?.masjidbox?.masjidboxAthany;
  if(!feed || !Array.isArray(feed.timetable) || feed.isStale===true) throw Error("MasjidBox timetable missing or stale");
  const today=londonDate(now);
  const current=feed.timetable.find(item=>dateKey(item)===today);
  if(!current) throw Error("No timetable for today's London date");
  const prayers=NAMES.map(name=>{
    const key=name.toLowerCase();
    const published=parseTime(current.iqamah?.[key],name);
    return {name,begins:parseTime(current[key],name),jamaah:name==="Dhuhr"?dhuhrIqamah(now,published):published};
  });
  if(!prayers.some(p=>p.begins||p.jamaah)) throw Error("No usable prayer time values");
  let next=prayers.find(p=>p.jamaah&&minutes(p.jamaah)>londonMinutes(now));
  if(!next) {
    const tomorrow=feed.timetable.find(item=>dateKey(item)===following(today));
    const fajr=parseTime(tomorrow?.iqamah?.fajr,"Fajr");
    if(fajr) next={name:"Fajr tomorrow",jamaah:fajr};
  }
  const friday=feed.timetable.find(item=>{
    const key=dateKey(item);
    return key>=today && /^\d{4}-\d{2}-\d{2}$/.test(key) && new Date(key+"T12:00:00Z").getUTCDay()===5 && parseTime(item.iqamah?.jumuah||item.jumuah,"Jumuah");
  });
  return {
    date:today,
    displayDate:new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:ZONE}).format(now),
    prayers,jumuah:MASJID_JUMUAH_IQAMAH,
    nextPrayer:next?{name:next.name,time:next.jamaah}:null,
    sourceUrl:SOURCE_URL,verified:feed.verified===true
  };
}
// The committee's printed 2027 timetable is the primary schedule whenever
// a date is covered. It is independent of MasjidBox availability and Cloudflare
// outbound requests. Never calculate or borrow missing dates from another year.
export function officialPublishedPayload(now=new Date()) {
 const today=londonDate(now);
 const published=publishedPrayerTimetable(today);
 if(!published)return null;
 // The latest requested weekly Jumu'ah schedule follows the printed Friday
 // Dhuhr Jamaat times. They change between GMT and BST. Do not assume 13:00
 // or repeat today's Dhuhr value for a different upcoming Friday.
 const weeklyJumuah=publishedWeeklyJumuah(today);
 const current=published.prayers.map(p=>p.name==="Dhuhr"&&isLondonFriday(now)&&weeklyJumuah?
   {...p,jamaah:weeklyJumuah.time}:p);
 const next=current.find(p=>p.jamaah&&minutes(p.jamaah)>londonMinutes(now));
 const followingDay=publishedPrayerTimetable(following(today));
 const nextPrayer=next?{name:next.name,time:next.jamaah}:
  followingDay?{name:"Fajr tomorrow",time:followingDay.prayers[0].jamaah}:null;
 // The annual booklet has no separate Friday-specific Jumu'ah column. Its
 // Friday Dhuhr jamaat is the only documented weekly congregation schedule.
 // Include the Friday date to avoid displaying a past week's time.
 const jumuah=weeklyJumuah?.time||null;
 const jumuahDate=weeklyJumuah?.date||null;
 return {
  date:today,
  displayDate:new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:ZONE}).format(now),
  prayers:current,jumuah,jumuahDate,
  jumuahBasis:weeklyJumuah?"Friday Dhuhr Jamaat in the published masjid timetable":null,
  nextPrayer,
  sunrise:published.sunrise,
  sourceFormat:published.sourceFormat,
  sourceUrl:null,
  verified:published.sourceFormat!=="cross-checked-2026",
  notice:published.sourceFormat==="cross-checked-2026"?
   "28 December time cross-checked with adjacent dates; confirm with the masjid before relying on it.":
   "Official Masjid At-Towfiiq published timetable; subject to committee changes."
 };
}
// MasjidBox does not provide a public API. Its page has used several variants
// of the encoded Redux assignment; accept those formats without assuming that
// a generic prayer calculator is equivalent to the mosque's own Jamaah times.
export function extractMasjidboxState(html) {
  const assign=html.match(/window\.REDUX_STATE\s*=\s*/);
  if(!assign) throw Error("MasjidBox embedded timetable state unavailable");
  const raw=html.slice(assign.index+assign[0].length).trimStart();
  let value;
  // Support encoded single/double quoted strings (including escaped quotes).
  if(raw.startsWith("'")||raw.startsWith('"')){
    const quote=raw[0];let escaped=false;let end=-1;
    for(let i=1;i<raw.length;i++){
      if(escaped){escaped=false;continue;}
      if(raw[i]==="\\"){escaped=true;continue;}
      if(raw[i]===quote){end=i;break;}
    }
    if(end<0)throw Error("MasjidBox state string not terminated");
    const literal=raw.slice(1,end);
    value=literal.replace(/\\(['"\\])/g,"$1");
  }else if(raw.startsWith("{")){
    // Embedded plain object/JSON is accepted only when it is valid JSON.
    // Bracket matching also avoids capturing unrelated page scripts.
    let depth=0,inString=false,escape=false,end=-1;
    for(let i=0;i<raw.length;i++){
      const ch=raw[i];
      if(inString){
        if(escape)escape=false;
        else if(ch==="\\")escape=true;
        else if(ch==='"')inString=false;
      }else if(ch==='"')inString=true;
      else if(ch==="{")depth++;
      else if(ch==="}"&&!--depth){end=i+1;break;}
    }
    if(end<0)throw Error("MasjidBox JSON state incomplete");
    value=raw.slice(0,end);
  }else throw Error("Unsupported MasjidBox state serialization");
  let decoded=value;
  if(/%[0-9a-f]{2}|%u[0-9a-f]{4}/i.test(decoded))decoded=decodeMasjidboxState(decoded);
  try{return JSON.parse(decoded);}
  catch{throw Error("MasjidBox embedded state is not valid JSON");}
}
export function parseMasjidboxHtml(html,now=new Date()) {
  return buildPayload(extractMasjidboxState(html),now);
}
// Safe last-resort reader for the mosque's own publicly displayed HTML.
// Use only when the page explicitly states today's date, and when every
// prayer section has its own valid congregation time. Never calculate times.
export function parseVisibleTimetable(html,now=new Date()) {
  // Read a structured, public date/time attribute before stripping HTML.
  // A published time may be inside <time datetime="2026-11-29T06:30:00">.
  const text=String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
    .replace(/<time\b([^>]*)>/gi,(_,attrs)=>{
      const stamp=attrs.match(/\bdatetime\s*=\s*["']([^"']+)["']/i)?.[1];
      return stamp ? " "+stamp+" " : " ";
    })
    .replace(/<[^>]+>/g," ")
    .replace(/&nbsp;|&#160;/gi," ")
    .replace(/&amp;/gi,"&")
    .replace(/&#0*58;|&#x0*3a;|&colon;/gi,":")
    .replace(/&(?:#39|apos);/gi,"'")
    .replace(/\s+/g," ").trim();
  const today=londonDate(now);
  const longDate=new Intl.DateTimeFormat("en-US",{
    timeZone:ZONE,weekday:"long",month:"long",day:"numeric",year:"numeric"
  }).format(now);
  if(!text.toLowerCase().includes(longDate.toLowerCase())&&!text.includes(today))
    throw Error("Published MasjidBox page does not confirm today's date");
  const header=/Prayer times Masjid At-Towfiiq/i.exec(text);
  if(!header)throw Error("MasjidBox page does not identify At-Towfiiq");
  // Ignore navigation and previous contextual prayer mentions.
  const content=text.slice(header.index+header[0].length);
  const clock=/\b(?:20\d{2}-\d{2}-\d{2}T)?([01]?\d|2[0-3])\s*(?::|\s+)\s*([0-5]\d)(?=\b|$)/gi;
  const time=(part,name)=>{
    if(!part)return null;
    return parseTime(String(part[1]).padStart(2,"0")+":"+part[2],name);
  };
  const prayers=[];
  let cursor=0;
  // On Fridays MasjidBox replaces the weekday Dhuhr row with Jumuah
  // (Fajr, Shuruq, Jumuah, Asr, Maghrib, Isha). Do not reject the entire
  // timetable because the ordinary Dhuhr label is absent.
  const isFriday=isLondonFriday(now);
  const fridayJumuahRow=isFriday&&!/\\bDhuhr\\b/i.test(content);
  const publishedNames=fridayJumuahRow?["Fajr","Jumuah","Asr","Maghrib","Isha"]:NAMES;
  const labels=[...publishedNames, ...(fridayJumuahRow?[]:["Jumuah"])];
  for(let i=0;i<NAMES.length;i++){
    const name=NAMES[i],publishedName=publishedNames[i];
    const pattern=new RegExp("\\b"+publishedName+"\\b","gi");
    pattern.lastIndex=cursor;
    let selected=null,position=-1;
    for(const match of content.matchAll(pattern)){
      const after=content.slice(match.index+match[0].length);
      // Do not read another prayer's times. Fajr may be followed by
      // Shuruq, which is a separate sunrise entry.
      let stop=Math.min(190,after.length);
      for(const later of [...labels.slice(i+1),"Shuruq"]){
        const next=after.search(new RegExp("\\b"+later+"\\b","i"));
        if(next>=0)stop=Math.min(stop,next);
      }
      const section=after.slice(0,stop);
      const athanPosition=section.search(/\bAthan\b/i);
      const beforeAthan=athanPosition<0?section:section.slice(0,athanPosition);
      // Do not treat an Athan-only clock as an Iqamah.
      const main=[...beforeAthan.matchAll(clock)].find(parts=>time(parts,name));
      if(!main)continue;
      // For Friday, use the mosque-confirmed Jumuah congregation time,
      // not MasjidBox's conflicting 14:00 entry. Treat this as the Dhuhr
      // position in the five-prayer banner; do not invent an Athan time.
      const fridayDhuhr=fridayJumuahRow&&name==="Dhuhr";
      const published=time(main,name);
      const jamaah=name==="Dhuhr"?dhuhrIqamah(now,published):published;
      const followingAthan=athanPosition>=0?section.slice(athanPosition):"";
      const athanParts=[...followingAthan.matchAll(clock)].find(parts=>time(parts,fridayDhuhr?"Jumuah":name));
      let begins=time(athanParts,fridayDhuhr?"Jumuah":name);
      if(name==="Dhuhr"&&begins&&minutes(begins)>minutes(jamaah))begins=null;
      selected={name,begins,jamaah};
      position=match.index+match[0].length;
      break;
    }
    // Preserve verified rows even when a changed MasjidBox layout omits
    // one prayer. Do not invent a time from Athan, a nearby prayer or yesterday.
    if(!selected){
      prayers.push({name,begins:null,jamaah:null});
      continue;
    }
    prayers.push(selected);
    cursor=position;
  }
  const friday=content.match(/\bJumuah\b([\s\S]{0,110})/i);
  let jumuah=null;
  if(friday){
    const iqamahLabel=friday[1].match(/\bIqamah\b([\s\S]{0,40})/i);
    const parts=iqamahLabel?[...iqamahLabel[1].matchAll(clock)][0]:null;
    jumuah=time(parts,"Jumuah");
  }
  // At least one published congregation time (not the Friday-only local
  // override) must have been read from the mosque's page.
  if(!prayers.some(p=>p.jamaah&&(p.name!=="Dhuhr"||!isFriday)))
    throw Error("No valid published congregation times for today's mosque page");
  const unavailable=prayers.filter(p=>!p.jamaah).map(p=>p.name);
  const next=prayers.find(p=>minutes(p.jamaah)>londonMinutes(now));
  return {date:today,unavailablePrayers:unavailable,displayDate:new Intl.DateTimeFormat("en-GB",{
    weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:ZONE
  }).format(now),prayers,jumuah:MASJID_JUMUAH_IQAMAH,
    nextPrayer:next?{name:next.name,time:next.jamaah}:null,
    sourceUrl:SOURCE_URL,verified:false,sourceFormat:"published-page"};
}

// Cache only same-day, already-validated mosque timetables. A temporary
// change to MasjidBox HTML must not blank a timetable that was verified today.
// Never reuse a prior day's times; iqamah can change each day.
export function usablePrayerPayload(data,today=londonDate(new Date())){
 return !!data&&data.date===today&&Array.isArray(data.prayers)&&
  data.prayers.length===5&&NAMES.every((name,i)=>
   data.prayers[i]?.name===name &&
   (!data.prayers[i].jamaah || !!parseTime(data.prayers[i].jamaah,name)) &&
   (!data.prayers[i].begins || !!parseTime(data.prayers[i].begins,name))) &&
  data.prayers.some(x=>!!x.jamaah);
}
async function cachedTimetable(request,today=londonDate(new Date())){
 if(typeof caches==="undefined"||!caches.default)return null;
 try{
  const key=new Request(new URL("/__internal/verified-prayers/"+today,request.url).toString());
  const response=await caches.default.match(key);
  if(!response)return null;
  const value=await response.json();
  return usablePrayerPayload(value,today)?value:null;
 }catch{return null;}
}
async function storeVerifiedTimetable(request,payload){
 if(typeof caches==="undefined"||!caches.default||!usablePrayerPayload(payload,payload.date))return;
 try{
  const key=new Request(new URL("/__internal/verified-prayers/"+payload.date,request.url).toString());
  await caches.default.put(key,new Response(JSON.stringify(payload),{
   headers:{"Content-Type":"application/json","Cache-Control":"public, max-age=86400"}
  }));
 }catch(err){console.warn("Same-day prayer cache unavailable:",err instanceof Error?err.message:String(err));}
}

function json(body,status=200,cache="no-store") {
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":cache,"X-Content-Type-Options":"nosniff"}});
}
export default {
  async fetch(request,env) {
    // Serve the public Madrasah under its own hostname using the existing
    // static-assets Worker. Other hostnames, including the masjid, are unchanged.
    const incoming=new URL(request.url);
    // Eliminate duplicate Madrasah pages on the Masjid hostname:
    // public Madrasah content has one canonical hostname for Google.
    if((incoming.hostname==="attowfiqmasjid.org"||incoming.hostname==="www.attowfiqmasjid.org")&&
       (incoming.pathname==="/madrasah"||incoming.pathname.startsWith("/madrasah/"))){
      const suffix=incoming.pathname.slice("/madrasah".length)||"/";
      return Response.redirect("https://madrasah.attowfiqmasjid.org"+suffix+incoming.search,301);
    }
    if(incoming.hostname==="madrasah.attowfiqmasjid.org") {
      if(request.method!=="GET"&&request.method!=="HEAD")
        return new Response("Method not allowed",{status:405});
      if(incoming.pathname.startsWith("/api/"))
        return new Response("Not found",{status:404});
      const assetPath=incoming.pathname.startsWith("/madrasah/")
        ?incoming.pathname
        :"/madrasah"+(incoming.pathname==="/"?"/":incoming.pathname);
      const assetUrl=new URL(incoming.href);
      assetUrl.pathname=assetPath;
      const assetResponse=await env.ASSETS.fetch(new Request(assetUrl.toString(),request));
      // The admission form stays noindex regardless of static _headers rewrite behaviour.
      if(incoming.pathname==="/apply"||incoming.pathname.startsWith("/apply/")||
         incoming.pathname==="/madrasah/apply"||incoming.pathname.startsWith("/madrasah/apply/")){
        const protectedResponse=new Response(assetResponse.body,assetResponse);
        protectedResponse.headers.set("X-Robots-Tag","noindex, nofollow");
        return protectedResponse;
      }
      return assetResponse;
    }


    // Community feature flag and approved events come from the existing portal.
    // The masjid website preserves its current design when the portal flag is OFF
    // or the upstream community feed cannot be reached.
    if(incoming.pathname==="/api/public/community"){
      if(request.method!=="GET")return json({error:"Method not allowed"},405);
      try{
        const response=await fetch("https://portal.attowfiqmasjid.org/api/public/masjid-community",
          {headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error("Community feed HTTP "+response.status);
        if(Number(response.headers.get("content-length")||0)>70000)throw Error("Community feed too large");
        const feed=await response.json();
        if(feed?.enabled!==true)return json({enabled:false,events:[],announcements:[]},200,"public, max-age=15, s-maxage=30");
        const cleanEvent=e=>({
          id:String(e.id||"").slice(0,60),title:String(e.title||"").slice(0,120),
          body:String(e.body||"").slice(0,1200),event_date:String(e.event_date||"").slice(0,10),
          event_time:String(e.event_time||"").slice(0,5),location:String(e.location||"").slice(0,160)
        });
        const cleanNotice=e=>({
          id:String(e.id||"").slice(0,60),title:String(e.title||"").slice(0,120),
          body:String(e.body||"").slice(0,1200),pinned:e.pinned===true
        });
        if(!Array.isArray(feed.events)||!Array.isArray(feed.announcements))
          throw Error("Invalid community feed");
        const events=feed.events.filter(x=>typeof x.title==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.event_date)).slice(0,9).map(cleanEvent);
        const announcements=feed.announcements.filter(x=>typeof x.title==="string").slice(0,5).map(cleanNotice);
        return json({enabled:true,events,announcements},200,"public, max-age=15, s-maxage=30");
      }catch(err){
        console.error("Masjid community feed unavailable",err instanceof Error?err.message:String(err));
        return json({enabled:false,events:[],announcements:[]},200,"public, max-age=5");
      }
    }
    if(incoming.pathname==="/api/public/gallery"){
      if(request.method!=="GET")return json({error:"Method not allowed"},405);
      try{
        const response=await fetch("https://portal.attowfiqmasjid.org/api/public/masjid-photos",
          {headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error("Photo feed HTTP "+response.status);
        const payload=await response.json();
        if(!Array.isArray(payload.items))throw Error("Invalid gallery feed");
        const items=payload.items.slice(0,12).filter(p=>
          /^[a-f0-9-]{36}$/.test(p.id)&&typeof p.title==="string"&&typeof p.alt==="string"
        ).map(p=>({id:p.id,title:p.title.slice(0,120),alt:p.alt.slice(0,160),
          featured:p.featured===true,updated_at:typeof p.updated_at==="string"?p.updated_at:null}));
        return json({items},200,"public, max-age=30, s-maxage=60");
      }catch(err){
        console.error("Masjid gallery feed unavailable",err instanceof Error?err.message:String(err));
        return json({error:"Gallery temporarily unavailable"},503);
      }
    }
    if(incoming.pathname.startsWith("/api/public/gallery/photo/")){
      if(request.method!=="GET")return new Response("Method not allowed",{status:405});
      const pid=incoming.pathname.slice("/api/public/gallery/photo/".length);
      if(!/^[a-f0-9-]{36}$/.test(pid))return new Response("Photo not found",{status:404});
      try{
        const response=await fetch("https://portal.attowfiqmasjid.org/api/public/masjid-photo/"+pid,
          {headers:{Accept:"image/jpeg"},signal:AbortSignal.timeout(8000)});
        if(!response.ok)return new Response("Photo not found",{status:response.status===404?404:503});
        if(response.headers.get("content-type")?.split(";")[0]!=="image/jpeg")throw Error("Invalid image response");
        const bytes=await response.arrayBuffer();
        if(bytes.byteLength<500||bytes.byteLength>250000)throw Error("Invalid image size");
        return new Response(bytes,{status:200,headers:{
          "Content-Type":"image/jpeg","Cache-Control":"public, max-age=60, s-maxage=120",
          "X-Content-Type-Options":"nosniff"
        }});
      }catch(err){
        console.error("Masjid photograph unavailable",err instanceof Error?err.message:String(err));
        return new Response("Photo unavailable",{status:503});
      }
    }
    if(new URL(request.url).pathname==="/api/public/videos") {
      if(request.method!=="GET")return json({error:"Method not allowed"},405);
      try{
        const response=await fetch("https://portal.attowfiqmasjid.org/api/public/masjid-videos",
          {headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error("Portal public feed HTTP "+response.status);
        if(Number(response.headers.get("content-length")||0)>60_000)throw Error("Oversized video response");
        const payload=await response.json();
        if(!Array.isArray(payload.items))throw Error("Invalid portal feed");
        const items=payload.items.slice(0,30).filter(v=>typeof v.youtube_id==="string" && /^[A-Za-z0-9_-]{11}$/.test(v.youtube_id) && typeof v.title==="string").map(v=>({
          id:String(v.id||"").slice(0,100),
          youtube_id:v.youtube_id,
          title:String(v.title).slice(0,140),
          description:String(v.description||"").slice(0,450),
          category:["Khutbah","Lecture","Qur’an","Community"].includes(v.category)?v.category:"Lecture",
          published_at:typeof v.published_at==="string"?v.published_at:null,
          featured:v.featured===true
        }));
        return json({items},200,"public, max-age=30, s-maxage=60");
      }catch(err){
        console.error("Masjid video feed unavailable:",err instanceof Error?err.message:String(err));
        return json({error:"Video library temporarily unavailable"},503);
      }
    }
    if(incoming.pathname==="/api/public/prayer-times"||
       incoming.pathname==="/api/public/prayer-times/diagnostics") {
      if(request.method!=="GET")return json({error:"Method not allowed"},405);
      const diagnostics=incoming.pathname.endsWith("/diagnostics");
      const official=officialPublishedPayload();
      if(official){
        if(diagnostics)return json({
         checkedAt:new Date().toISOString(),parseStatus:"official-published-timetable",
         sourceFormat:official.sourceFormat,sourceDate:official.date,
         prayersFound:official.prayers.filter(p=>p.jamaah).length,
         jumuah:official.jumuah,jumuahDate:official.jumuahDate,
         source:"Masjid At-Towfiiq 2027 annual timetable and supplied Dec 2026 screenshots",
         coverage:publishedPrayerCoverage(),upstreamStatus:null,upstreamUsed:false
        },200,"no-store");
        return json(official,200,"public, max-age=30, s-maxage=60");
      }
      // Return only structural facts about the upstream response. Never send
      // raw HTML, tokens, cookies, scripts or any arbitrary page contents.
      const info={checkedAt:new Date().toISOString(),sourceUrl:SOURCE_URL,
        upstreamStatus:null,contentType:null,htmlLength:0,
        hasReduxState:false,hasVisibleFajr:false,hasVisibleIsha:false,
        hasMasjidName:false,hasTodayDate:false,hasClockTime:false,
        hasHydrationState:false,finalHost:null,parseStatus:"unavailable",reason:null};
      try{
        const upstream=await fetch(SOURCE_URL,{
          headers:{Accept:"text/html,application/xhtml+xml", "Accept-Language":"en-GB,en;q=0.9"},
          redirect:"follow",signal:AbortSignal.timeout(10000)
        });
        info.upstreamStatus=upstream.status;
        info.contentType=(upstream.headers.get("content-type")||"").split(";")[0].slice(0,60);
        info.finalHost=new URL(upstream.url).hostname;
        if(!upstream.ok)throw Error("MasjidBox HTTP "+upstream.status);
        if(info.contentType!=="text/html"&&info.contentType!=="application/xhtml+xml")
          throw Error("MasjidBox returned a non-HTML response");
        if(Number(upstream.headers.get("content-length")||0)>3_000_000)
          throw Error("Upstream page too large");
        const html=await upstream.text();
        if(html.length>3_000_000)throw Error("Upstream page too large");
        info.htmlLength=html.length;
        info.hasReduxState=/window\.REDUX_STATE\s*=/.test(html);
        info.hasVisibleFajr=/\bFajr\b/i.test(html);
        info.hasVisibleIsha=/\bIsha\b/i.test(html);
        info.hasMasjidName=/Masjid At-Towfiiq/i.test(html);
        info.hasTodayDate=html.includes(londonDate(new Date())) ||
          html.includes(new Intl.DateTimeFormat("en-US",{
            timeZone:ZONE,weekday:"long",month:"long",day:"numeric",year:"numeric"
          }).format(new Date()));
        info.hasClockTime=/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.test(html);
        info.hasHydrationState=/__NEXT_DATA__|__NUXT__|__next_f|__data\s*=|application\/ld\+json/i.test(html);
        let payload;
        try{payload=parseMasjidboxHtml(html);info.parseStatus="embedded-state";}
        catch(stateError){
          try{payload=parseVisibleTimetable(html);info.parseStatus="published-html";}
          catch(visibleError){throw Error("Redux: "+stateError.message+"; published page: "+visibleError.message);}
        }
        if(!usablePrayerPayload(payload))throw Error("Timetable did not contain today's valid prayer records");
        await storeVerifiedTimetable(request,payload);
        if(diagnostics)return json({...info,prayersFound:payload.prayers.filter(p=>p.jamaah).length,
          unavailablePrayers:payload.unavailablePrayers||[],sourceDate:payload.date},200,"no-store");
        return json(payload,200,"public, max-age=30, s-maxage=60");
      }catch(err){
        info.reason=err instanceof Error?err.message.slice(0,220):"Unknown feed issue";
        console.error("At-Towfiiq prayer feed unavailable:",info.reason);
        const saved=await cachedTimetable(request);
        if(saved){
          if(diagnostics)return json({...info,parseStatus:"cached-today",sourceDate:saved.date,
            prayersFound:saved.prayers.filter(p=>p.jamaah).length},200,"no-store");
          return json({...saved,sourceFormat:"cached-today",notice:"Last verified timetable for today"},
            200,"public, max-age=15");
        }
        if(diagnostics)return json(info,200,"no-store");
        return json({error:"Live prayer timetable temporarily unavailable",sourceUrl:SOURCE_URL,
          reason:info.reason,diagnosticsUrl:"/api/public/prayer-times/diagnostics"},503);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
