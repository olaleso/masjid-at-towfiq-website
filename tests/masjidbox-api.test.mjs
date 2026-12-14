import test from "node:test";
import assert from "node:assert/strict";
import {buildApiPayload} from "../src/masjidbox-api.mjs";

const day=(date,over={})=>({date,prayers:{
  fajr:{athan:"06:28",iqamah:"06:40"},dhuhr:{athan:"12:07",iqamah:"12:35"},
  asr:{athan:"14:04",iqamah:"14:30"},maghrib:{athan:"15:53",iqamah:"15:53"},
  isha:{athan:"17:34",iqamah:"18:30"},...over}});
const body={timezone:"Europe/London",data:[day("2026-12-08"),day("2026-12-09")]};

test("maps today's athan and iqamah to the site's rows",()=>{
  const p=buildApiPayload(body,new Date("2026-12-08T10:00:00Z"));
  assert.equal(p.date,"2026-12-08");
  assert.equal(p.displayDate,"Tuesday 8 December 2026");
  assert.deepEqual(p.prayers[1],{name:"Dhuhr",begins:"12:07",jamaah:"12:35"});
  assert.deepEqual(p.nextPrayer,{name:"Dhuhr",time:"12:35"});
});
test("after isha the next prayer is tomorrow's fajr",()=>{
  const p=buildApiPayload(body,new Date("2026-12-08T22:00:00Z"));
  assert.deepEqual(p.nextPrayer,{name:"Fajr tomorrow",time:"06:40"});
});
test("a missing iqamah stays empty",()=>{
  const p=buildApiPayload({data:[day("2026-12-08",{asr:{athan:"14:04",iqamah:null}})]},new Date("2026-12-08T10:00:00Z"));
  assert.equal(p.prayers[2].jamaah,null);
});
test("fails when today is not in the answer",()=>{
  assert.throws(()=>buildApiPayload(body,new Date("2026-12-20T10:00:00Z")),/No timetable for 2026-12-20/);
});
test("the site's Dhuhr rule applies before the next prayer is chosen",()=>{
  // Friday 12:45: past the published 12:35, before the 13:00 the site shows
  const p=buildApiPayload({data:[day("2026-12-11")]},new Date("2026-12-11T12:45:00Z"),()=>"13:00");
  assert.equal(p.prayers[1].jamaah,"13:00");
  assert.deepEqual(p.nextPrayer,{name:"Dhuhr",time:"13:00"});
});
