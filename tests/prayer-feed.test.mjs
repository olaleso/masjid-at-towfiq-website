import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {londonDate,decodeMasjidboxState,parseTime,buildPayload,parseMasjidboxHtml,parseVisibleTimetable,isLondonFriday,dhuhrIqamah,usablePrayerPayload,officialPublishedPayload} from "../src/worker.mjs";
import {publishedPrayerTimetable,publishedPrayerCoverage,publishedWeeklyJumuah} from "../src/published-prayer-timetable.mjs";
const make=(date,bad=false)=>({
  hijri:{gregorian:date},
  fajr:date+"T05:12:00",dhuhr:date+"T12:01:00",asr:date+"T14:59:00",
  maghrib:date+(bad?"T00:00:00":"T16:42:00"),isha:date+"T18:31:00",
  iqamah:{fajr:date+"T05:35:00",dhuhr:date+"T12:45:00",asr:date+"T15:15:00",
    maghrib:date+(bad?"T00:00:00":"T16:45:00"),isha:date+"T18:45:00",jumuah:[date+"T13:35:00"]}
});
const state=entries=>({masjidbox:{masjidboxAthany:{verified:true,isStale:false,timetable:entries}}});
test("MasjidBox unicode state decoding",()=>assert.equal(decodeMasjidboxState("%7B%22x%22%3A%22%u0627%22%7D"),'{"x":"ا"}'));
test("00:00 and implausible times are never displayed",()=>{
  assert.equal(parseTime("2026-10-30T00:00:00","Maghrib"),null);
  assert.equal(parseTime("2026-10-30T12:00:00","Maghrib"),null);
  assert.equal(parseTime("2026-10-30T16:42:00","Maghrib"),"16:42");
  assert.equal(parseTime(["2026-10-30T00:00:00","2026-10-30T13:35:00"],"Jumuah"),"13:35");
});
test("uses London date and next published iqamah",()=>{
  const p=buildPayload(state([make("2026-10-30",true),make("2026-10-31")]),new Date("2026-10-30T12:00:00Z"));
  assert.equal(p.date,"2026-10-30");
  assert.equal(p.nextPrayer.name,"Dhuhr");
  assert.equal(p.prayers.find(x=>x.name==="Maghrib").begins,null);
  assert.equal(p.prayers.find(x=>x.name==="Maghrib").jamaah,null);
  assert.equal(p.jumuah,"13:00");
});
test("extracts actual encoded redux state from HTML",()=>{
  const encoded=encodeURIComponent(JSON.stringify(state([make("2026-10-30")])));
  const p=parseMasjidboxHtml("<script>window.REDUX_STATE = '"+encoded+"';</script>",new Date("2026-10-30T12:00:00Z"));
  assert.equal(p.prayers[0].jamaah,"05:35");
});
test("supports double-quoted encoded Redux payloads and plain JSON state",()=>{
 const now=new Date("2026-10-30T12:00:00Z");
 const payload=JSON.stringify(state([make("2026-10-30")]));
 const encoded=encodeURIComponent(payload);
 const doubleQuoted="<script>window.REDUX_STATE = \""+encoded+"\";</script>";
 const plain="<script>window.REDUX_STATE = "+payload+";</script>";
 assert.equal(parseMasjidboxHtml(doubleQuoted,now).prayers[0].jamaah,"05:35");
 assert.equal(parseMasjidboxHtml(plain,now).prayers[0].jamaah,"05:35");
});
test("unsupported embedded state does not fabricate times",()=>{
 assert.throws(()=>parseMasjidboxHtml("<script>window.REDUX_STATE = null;</script>"),/Unsupported/);
 assert.throws(()=>parseMasjidboxHtml("<html>nothing here</html>"),/unavailable/);
});
test("stale and missing data fail closed",()=>{
  assert.throws(()=>buildPayload(state([make("2026-10-29")]),new Date("2026-10-30T12:00:00Z")));
  const stale=state([make("2026-10-30")]);
  stale.masjidbox.masjidboxAthany.isStale=true;
  assert.throws(()=>buildPayload(stale,new Date("2026-10-30T12:00:00Z")));
});
test("date remains correct in London in late October",()=>assert.equal(londonDate(new Date("2026-10-30T23:30:00Z")),"2026-10-30"));

test("supports MasjidBox hour and minute split into separate HTML elements",()=>{
 const now=new Date("2026-11-29T13:26:00Z");
 const parts=[
  "Sunday, November 29, 2026",
  "Prayer times Masjid At-Towfiiq",
  "24 Punch Street, Bolton, UK",
  "Fajr <span>6</span><span>30</span> Athan <span>6</span><span>15</span>",
  "Shuruq <span>8</span><span>00</span>",
  "Dhuhr <span>12</span><span>35</span> Athan <span>12</span><span>03</span>",
  "Asr <span>14</span><span>30</span> Athan <span>14</span><span>08</span>",
  "Maghrib <span>15</span><span>59</span> Athan <span>15</span><span>59</span>",
  "Isha <span>18</span><span>30</span> Athan <span>17</span><span>40</span>",
  "Jumuah <span>13</span><span>35</span> Iqamah <span>14</span><span>00</span>"
 ];
 const p=parseVisibleTimetable("<html><body>"+parts.join(" ")+"</body></html>",now);
 assert.deepEqual(p.prayers.map(x=>x.jamaah),["06:30","12:35","14:30","15:59","18:30"]);
 assert.deepEqual(p.prayers.map(x=>x.begins),["06:15","12:03","14:08","15:59","17:40"]);
 assert.equal(p.jumuah,"13:00");
 assert.equal(parseVisibleTimetable(parts.join(" ").replace("Fajr <span>6</span><span>30</span>","Fajr —"),now).prayers[0].jamaah,null);
});
test("reads only today's five published iqamah times from the named mosque page",()=>{
 const now=new Date("2026-11-29T13:26:00Z");
 const page='<html><body>Sunday, November 29, 2026 Prayer times Masjid At-Towfiiq 24 Punch Street, Bolton, UK '+
  'Fajr 6:30 Athan 6:15 Shuruq 8:00 Dhuhr 12:35 Athan 12:03 '+
  'Asr 14:30 Athan 14:08 Maghrib 15:59 Athan 15:59 Isha 18:30 Athan 17:40 Jumuah 13:35 Iqamah 14:00</body></html>';
 const result=parseVisibleTimetable(page,now);
 assert.deepEqual(result.prayers.map(p=>p.jamaah),["06:30","12:35","14:30","15:59","18:30"]);
 assert.deepEqual(result.prayers.map(p=>p.begins),["06:15","12:03","14:08","15:59","17:40"]);
 assert.equal(result.jumuah,"13:00");
 assert.equal(result.verified,false);
 assert.equal(result.nextPrayer.name,"Asr");
 assert.throws(()=>parseVisibleTimetable(page,new Date("2026-11-30T13:26:00Z")),/date/);
 assert.equal(parseVisibleTimetable(page.replace("Maghrib 15:59","Maghrib —"),now).prayers[3].jamaah,null);
});

test("public prayer diagnostics expose only safe upstream response facts",()=>{
 const worker=readFileSync(new URL("../src/worker.mjs",import.meta.url),"utf8");
 assert.match(worker,/\/api\/public\/prayer-times\/diagnostics/);
 assert.match(worker,/hasReduxState:false/);
 assert.match(worker,/hasTodayDate:false/);
 assert.match(worker,/hasVisibleFajr:false/);
 assert.match(worker,/hasHydrationState:false/);
 assert.match(worker,/diagnosticsUrl:"\/api\/public\/prayer-times\/diagnostics"/);
 assert.doesNotMatch(worker,/rawHtml:/);
});

test("reads labelled times with layout text and HTML datetime attributes",()=>{
  const now=new Date("2026-11-29T13:00:00Z");
  const body='<h1>Prayer times Masjid At-Towfiiq</h1><p>Sunday, November 29, 2026</p>'+
    '<p>The prayer of Asr is in 01 Hours 05 Minutes</p>'+
    '<section>Fajr <span>Iqamah</span> <time datetime="2026-11-29T06:30:00">6:30</time> Athan 6:15</section>'+
    '<section>Shuruq 8:00</section>'+
    '<section>Dhuhr congregation <b>12</b><b>35</b> Athan 12:03</section>'+
    '<section>Asr congregational time <b>14:30</b> Athan 14:08</section>'+
    '<section>Maghrib 15:59 Athan 15:59</section>'+
    '<section>Isha <span>18</span><span>30</span> Athan 17:40</section>'+
    '<div>Jumuah 13:35 Iqamah 14:00</div>';
  const result=parseVisibleTimetable(body,now);
  assert.deepEqual(result.prayers.map(x=>x.jamaah),["06:30","12:35","14:30","15:59","18:30"]);
  assert.equal(result.prayers[0].begins,"06:15");
  assert.equal(result.jumuah,"13:00");
});
test("will not mistake Athan-only clock for Iqamah",()=>{
  const now=new Date("2026-11-29T13:00:00Z");
  const html="Prayer times Masjid At-Towfiiq Sunday, November 29, 2026 Fajr Athan 06:15 Shuruq 08:00 Dhuhr 12:35 Athan 12:03 Asr 14:30 Athan 14:08 Maghrib 15:59 Athan 15:59 Isha 18:30 Athan 17:40";
  assert.equal(parseVisibleTimetable(html,now).prayers[0].jamaah,null);
});

test("masjid-confirmed Jumuah time overrides ambiguous feed values in both parsers",()=>{
 const p=buildPayload(state([make("2026-10-30")]),new Date("2026-10-30T12:00:00Z"));
 assert.equal(p.jumuah,"13:00");
 const html="Prayer times Masjid At-Towfiiq Sunday, November 29, 2026 "+
  "Fajr 06:30 Athan 06:15 Shuruq 08:00 Dhuhr 12:35 Athan 12:03 "+
  "Asr 14:30 Athan 14:08 Maghrib 15:59 Athan 15:59 Isha 18:30 Athan 17:40 "+
  "Jumuah 13:35 Iqamah 14:00";
 const v=parseVisibleTimetable(html,new Date("2026-11-29T13:00:00Z"));
 assert.equal(v.jumuah,"13:00");
 assert.equal(v.prayers.length,5);
 assert.equal(v.prayers[0].jamaah,"06:30");
});

test("Friday MasjidBox page replaces Dhuhr with Jumuah without blanking daily banner",()=>{
 const now=new Date("2026-12-04T21:39:00Z");
 // Reproduces the published Friday 4 Dec layout: no Dhuhr row.
 const html="<h1>Friday, December 4, 2026</h1><h2>Prayer times Masjid At-Towfiiq</h2>"+
  "<p>24 Punch Street, Bolton, UK</p><div>The prayer of Fajr is in 08 Hours 46 Minutes</div>"+
  "<section>Fajr <span>6:40</span> Athan 6:22</section>"+
  "<section>Shuruq 8:07</section>"+
  "<section>Jumuah <b>14:00</b> Athan 13:35</section>"+
  "<section>Asr 14:30 Athan 14:05</section>"+
  "<section>Maghrib 15:55 Athan 15:55</section>"+
  "<section>Isha 18:30 Athan 17:36</section>"+
  "<footer>Jumuah 13:35 Iqamah 14:00</footer>";
 const result=parseVisibleTimetable(html,now);
 assert.deepEqual(result.prayers.map(p=>p.name),["Fajr","Dhuhr","Asr","Maghrib","Isha"]);
 assert.deepEqual(result.prayers.map(p=>p.jamaah),["06:40","13:00","14:30","15:55","18:30"]);
 assert.equal(result.prayers[1].begins,null,"Do not show published 13:35 Athan later than confirmed 13:00 congregation");
 assert.equal(result.jumuah,"13:00");
 assert.equal(result.nextPrayer,null);
});
test("Friday Dhuhr replacement applies only on actual Fridays",()=>{
 const now=new Date("2026-12-05T12:00:00Z");
 const html="Saturday, December 5, 2026 Prayer times Masjid At-Towfiiq "+
  "Fajr 6:40 Athan 6:22 Shuruq 8:07 Jumuah 14:00 Athan 13:35 "+
  "Asr 14:30 Athan 14:05 Maghrib 15:55 Athan 15:55 Isha 18:30 Athan 17:36";
 assert.equal(parseVisibleTimetable(html,now).prayers[1].jamaah,null);
});


test("Dhuhr takes its live MasjidBox iqamah on every non-Friday day",()=>{
 const days=["2026-12-03","2026-12-05","2026-12-06","2026-12-07","2026-12-08","2026-12-09","2026-12-10"];
 for(const [n,day] of days.entries()){
  const at=new Date(day+"T12:00:00Z");
  const source=n%2===0?"12:35":"12:50";
  assert.equal(isLondonFriday(at),false);
  assert.equal(dhuhrIqamah(at,source),source);
  const entry=make(day);
  entry.iqamah.dhuhr=day+"T"+source+":00";
  const payload=buildPayload(state([entry]),at);
  assert.equal(payload.prayers.find(p=>p.name==="Dhuhr").jamaah,source);
  assert.equal(payload.jumuah,"13:00");
 }
 const friday=new Date("2026-12-04T12:00:00Z");
 assert.equal(isLondonFriday(friday),true);
 assert.equal(dhuhrIqamah(friday,"12:35"),"13:00");
 assert.equal(buildPayload(state([make("2026-12-04")]),friday).prayers[1].jamaah,"13:00");
});
test("Saturday HTML reader uses published Dhuhr, not a fixed mosque-wide time",()=>{
 const now=new Date("2026-12-05T12:00:00Z");
 const base='Saturday, December 5, 2026 Prayer times Masjid At-Towfiiq '+
  'Fajr 06:40 Athan 06:22 Shuruq 08:07 Dhuhr %TIME% Athan 12:03 '+
  'Asr 14:30 Athan 14:05 Maghrib 15:55 Athan 15:55 Isha 18:30 Athan 17:36';
 for(const published of ["12:35","12:45","13:00"]){
  const result=parseVisibleTimetable(base.replace("%TIME%",published),now);
  assert.equal(result.prayers[1].name,"Dhuhr");
  assert.equal(result.prayers[1].jamaah,published);
  assert.equal(result.prayers[1].begins,"12:03");
  assert.equal(result.jumuah,"13:00");
 }
});
test("non-Friday missing published Dhuhr does not fabricate a fallback",()=>{
 const day="2026-12-05",now=new Date(day+"T12:00:00Z");
 const entry=make(day);delete entry.iqamah.dhuhr;
 assert.equal(buildPayload(state([entry]),now).prayers[1].jamaah,null);
 assert.equal(dhuhrIqamah(now,null),null);
 const html='Saturday, December 5, 2026 Prayer times Masjid At-Towfiiq '+
  'Fajr 06:40 Athan 06:22 Shuruq 08:07 Dhuhr Athan 12:03 '+
  'Asr 14:30 Athan 14:05 Maghrib 15:55 Athan 15:55 Isha 18:30 Athan 17:36';
 assert.equal(parseVisibleTimetable(html,now).prayers[1].jamaah,null);
});
test("London timezone determines the Friday exception even across BST midnight",()=>{
 assert.equal(dhuhrIqamah(new Date("2026-07-02T23:15:00Z"),"12:38"),"13:00","Friday in BST");
 assert.equal(dhuhrIqamah(new Date("2026-07-03T23:15:00Z"),"12:41"),"12:41","Saturday in BST");
});

test("missing one prayer cannot blank the remaining verified same-day mosque rows",()=>{
 const now=new Date("2026-12-14T12:00:00Z");
 const html="Monday, December 14, 2026 Prayer times Masjid At-Towfiiq "+
  "Fajr 06:40 Athan 06:22 Shuruq 08:07 Dhuhr — Athan 12:02 "+
  "Asr 14:30 Athan 14:02 Maghrib 15:54 Athan 15:54 Isha 18:30 Athan 17:34";
 const payload=parseVisibleTimetable(html,now);
 assert.equal(payload.date,"2026-12-14");
 assert.deepEqual(payload.prayers.map(x=>x.jamaah),["06:40",null,"14:30","15:54","18:30"]);
 assert.deepEqual(payload.unavailablePrayers,["Dhuhr"]);
 assert.equal(usablePrayerPayload(payload,"2026-12-14"),true);
 assert.equal(usablePrayerPayload(payload,"2026-12-15"),false);
 assert.equal(payload.jumuah,"13:00");
});
test("reject entirely absent current-day source data without borrowing times from another day",()=>{
 const now=new Date("2026-12-14T12:00:00Z");
 const html="Monday, December 14, 2026 Prayer times Masjid At-Towfiiq "+
  "Fajr — Shuruq — Dhuhr — Asr — Maghrib — Isha —";
 assert.throws(()=>parseVisibleTimetable(html,now),/No valid published congregation/);
 const yesterday=buildPayload(state([make("2026-12-13")]),new Date("2026-12-13T12:00:00Z"));
 assert.equal(usablePrayerPayload(yesterday,"2026-12-14"),false);
});
test("Worker exposes same-day verified edge cache and website only restores today's prior response",()=>{
 const worker=readFileSync(new URL("../src/worker.mjs",import.meta.url),"utf8");
 const client=readFileSync(new URL("../public/prayer-live.js",import.meta.url),"utf8");
 assert.match(worker,/function cachedTimetable\(/);
 assert.match(worker,/function storeVerifiedTimetable\(/);
 assert.match(worker,/sourceFormat:"cached-today"/);
 assert.match(worker,/usablePrayerPayload\(value,today\)/);
 assert.match(client,/localStorage\.getItem\(CACHE_KEY\)/);
 assert.match(client,/localStorage\.setItem\(CACHE_KEY/);
 assert.match(client,/data\?\.date===localDay\(\)/);
 assert.match(client,/Last verified today/);
 assert.match(client,/if\(saved\)display\(saved,true\)/);
});


test("published 2027 schedule covers every day exactly and never borrows outside its period",()=>{
 const coverage=publishedPrayerCoverage();
 assert.equal(coverage.days,365);
 assert.deepEqual(coverage.december2026,["2026-12-27","2026-12-28","2026-12-29","2026-12-30","2026-12-31"]);
 for(let month=1;month<=12;month++){
  const days=new Date(Date.UTC(2027,month,0)).getUTCDate();
  for(let day=1;day<=days;day++){
   const date="2027-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
   const record=publishedPrayerTimetable(date);
   assert.ok(record,"Missing official date "+date);
   assert.equal(record.prayers.length,5);
   assert.deepEqual(record.prayers.map(p=>p.name),["Fajr","Dhuhr","Asr","Maghrib","Isha"]);
   for(const p of record.prayers){
    assert.match(p.begins,/^\d{2}:\d{2}$/);
    assert.match(p.jamaah,/^\d{2}:\d{2}$/);
   }
   assert.equal(record.prayers[3].begins,record.prayers[3].jamaah,
    "The printed Maghrib adhan is the congregation time");
   assert.equal(record.sourceFormat,"official-printed-2027");
  }
 }
 for(const date of ["2026-12-26","2028-01-01","2027-02-29","2027-13-01","invalid"])
  assert.equal(publishedPrayerTimetable(date),null,"No extrapolation for "+date);
});

test("printed schedule accurately represents the turn of 2027, Ramadan and UK clock changes",()=>{
 const jan1=publishedPrayerTimetable("2027-01-01");
 assert.deepEqual(jan1.prayers.map(p=>p.jamaah),["06:55","12:35","14:30","16:03","18:30"]);
 assert.equal(jan1.prayers[0].begins,"06:46");
 assert.equal(jan1.sunrise,"08:26");
 assert.equal(publishedPrayerTimetable("2027-02-08").prayers[0].jamaah,"06:18");
 assert.equal(publishedPrayerTimetable("2027-03-09").prayers[0].jamaah,"05:10");
 assert.equal(publishedPrayerTimetable("2027-03-27").prayers[1].jamaah,"12:35");
 assert.equal(publishedPrayerTimetable("2027-03-28").prayers[1].jamaah,"13:35");
 assert.equal(publishedPrayerTimetable("2027-03-28").prayers[0].begins,"05:17");
 assert.equal(publishedPrayerTimetable("2027-10-30").prayers[1].jamaah,"13:35");
 assert.equal(publishedPrayerTimetable("2027-10-31").prayers[1].jamaah,"12:35");
 assert.equal(publishedPrayerTimetable("2027-12-31").prayers[0].jamaah,"06:55");
});

test("supplied late December 2026 screenshots are dated precisely and do not use 2027 values",()=>{
 const sunday=publishedPrayerTimetable("2026-12-27");
 const monday=publishedPrayerTimetable("2026-12-28");
 assert.deepEqual(sunday.prayers.map(p=>p.jamaah),["06:55","12:35","14:30","15:58","18:30"]);
 assert.deepEqual(monday.prayers.map(p=>p.jamaah),["06:55","12:35","14:30","15:59","18:30"]);
 assert.equal(sunday.prayers[1].begins,"12:16");
 assert.equal(monday.prayers[2].begins,"14:10");
 assert.equal(monday.sourceFormat,"cross-checked-2026");
 assert.equal(officialPublishedPayload(new Date("2026-12-28T12:00:00Z")).verified,false);
 assert.match(officialPublishedPayload(new Date("2026-12-28T12:00:00Z")).notice,/confirm with the masjid/);
 const a=publishedPrayerTimetable("2026-12-29");
 const b=publishedPrayerTimetable("2026-12-30");
 const c=publishedPrayerTimetable("2026-12-31");
 assert.deepEqual(a.prayers.map(p=>p.jamaah),["06:55","12:35","14:30","16:00","18:30"]);
 assert.deepEqual(b.prayers.map(p=>p.jamaah),["06:55","12:35","14:30","16:01","18:30"]);
 assert.deepEqual(c.prayers.map(p=>p.jamaah),["06:55","12:35","14:30","16:02","18:30"]);
 assert.equal(b.sourceFormat,"published-masjid-2026");
});

test("Worker uses local publication without MasjidBox request, including Jumuah schedule",()=>{
 const d=officialPublishedPayload(new Date("2027-01-01T12:00:00Z"));
 assert.equal(d.sourceFormat,"official-printed-2027");
 assert.equal(d.jumuah,"12:35");
 assert.equal(d.jumuahDate,"2027-01-01");
 assert.equal(d.prayers[1].jamaah,"12:35");
 assert.equal(d.verified,true);
 const summer=officialPublishedPayload(new Date("2027-04-01T12:00:00Z"));
 assert.equal(summer.prayers[1].jamaah,"13:35");
 assert.equal(summer.jumuah,"13:35");
 assert.equal(summer.jumuahDate,"2027-04-02");
 const fridaySummer=officialPublishedPayload(new Date("2027-04-02T12:00:00Z"));
 assert.equal(fridaySummer.prayers[1].jamaah,"13:35");
 assert.equal(fridaySummer.jumuah,"13:35");
 const winter=officialPublishedPayload(new Date("2027-11-01T12:00:00Z"));
 assert.equal(winter.jumuah,"12:35");
 assert.equal(winter.jumuahDate,"2027-11-05");
 assert.equal(winter.prayers[1].jamaah,"12:35");
 assert.equal(officialPublishedPayload(new Date("2028-01-01T12:00:00Z")),null);
 const worker=readFileSync(new URL("../src/worker.mjs",import.meta.url),"utf8");
 const client=readFileSync(new URL("../public/prayer-live.js",import.meta.url),"utf8");
 assert.ok(worker.indexOf("const official=officialPublishedPayload()")<worker.indexOf("const upstream=await fetch(SOURCE_URL"));
 assert.match(worker,/parseStatus:"official-published-timetable"/);
 assert.match(client,/Official masjid timetable/);
 assert.match(client,/at-towfiiq-prayer-payload-v3/);
 assert.doesNotMatch(client,/data.jumuah\|\|"13:00"/);
});


test("each of the 53 Fridays in 2027 uses its own published Dhuhr Jamaat as Jumu'ah",()=>{
 let fridayCount=0;
 for(let month=1;month<=12;month++){
  const days=new Date(Date.UTC(2027,month,0)).getUTCDate();
  for(let day=1;day<=days;day++){
   const date=new Date(Date.UTC(2027,month-1,day));
   const iso=date.toISOString().slice(0,10);
   const daysToFriday=(5-date.getUTCDay()+7)%7;
   date.setUTCDate(date.getUTCDate()+daysToFriday);
   const upcomingDate=date.toISOString().slice(0,10);
   const record=publishedWeeklyJumuah(iso);
   assert.ok(record,"No Friday for "+iso);
   assert.equal(record.date,upcomingDate,"Next upcoming Friday for "+iso);
   assert.equal(record.time,publishedPrayerTimetable(record.date).prayers[1].jamaah,
    "Weekly Jumu'ah must follow the next Friday's printed congregation, not today's Dhuhr");
   if(day===new Date(Date.UTC(2027,month-1,day)).getUTCDate()&&
      new Date(Date.UTC(2027,month-1,day)).getUTCDay()===5){
    fridayCount++;
    const payload=officialPublishedPayload(new Date(iso+"T12:00:00Z"));
    assert.equal(payload.jumuah,record.time);
    assert.equal(payload.prayers[1].jamaah,record.time);
    assert.equal(payload.jumuahDate,iso);
    assert.match(payload.jumuahBasis,/Friday Dhuhr Jamaat/);
   }
  }
 }
 assert.equal(fridayCount,53);
});

test("Jumu'ah for upcoming Friday transitions with British Summer Time without any fixed 13:00",()=>{
 const cases=[
  ["2026-12-27","2027-01-01","12:35"],
  ["2027-03-26","2027-03-26","12:35"],
  ["2027-03-27","2027-04-02","13:35"],
  ["2027-04-02","2027-04-02","13:35"],
  ["2027-10-29","2027-10-29","13:35"],
  ["2027-10-30","2027-11-05","12:35"],
  ["2027-11-05","2027-11-05","12:35"],
  ["2027-12-31","2027-12-31","12:35"]
 ];
 for(const [today,friday,time] of cases){
  const result=publishedWeeklyJumuah(today);
  assert.deepEqual({date:result?.date,time:result?.time},{date:friday,time});
  const payload=officialPublishedPayload(new Date(today+"T10:00:00Z"));
  assert.equal(payload.jumuah,time);
  assert.equal(payload.jumuahDate,friday);
 }
 assert.equal(publishedWeeklyJumuah("2028-01-01"),null);
 const client=readFileSync(new URL("../public/prayer-live.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../public/index.html",import.meta.url),"utf8");
 assert.match(client,/jumuahWeek\.textContent/);
 assert.match(client,/data\.jumuahDate/);
 assert.match(html,/id="prayerDockJumuahWeek"/);
});
