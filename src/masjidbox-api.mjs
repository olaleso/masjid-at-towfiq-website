// At-Towfiiq's own times from the official Masjidbox API, using the masjid's key.
// https://hub.masjidbox.com/docs/masjid/quickstart
export const API_URL="https://hub.masjidbox.com/v1/masjid/prayer-times/weekly";
const ZONE="Europe/London";
const NAMES=["Fajr","Dhuhr","Asr","Maghrib","Isha"];
const format=(locale,options,date)=>new Intl.DateTimeFormat(locale,{timeZone:ZONE,...options}).format(date);

// dhuhrRule(now, published) is the site's own Dhuhr iqamah rule
export function buildApiPayload(body,now=new Date(),dhuhrRule=(date,published)=>published) {
  // en-CA formats a date as YYYY-MM-DD
  const today=format("en-CA",{year:"numeric",month:"2-digit",day:"2-digit"},now);
  const clock=format("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"},now);
  const days=Array.isArray(body?.data)?body.data:[];
  const index=days.findIndex(day=>day.date===today);
  if(index<0) throw Error("No timetable for "+today);
  const prayers=NAMES.map(name=>{
    const time=days[index].prayers?.[name.toLowerCase()];
    const published=time?.iqamah??null;
    return {name,begins:time?.athan??null,jamaah:name==="Dhuhr"?dhuhrRule(now,published):published};
  });
  let next=prayers.find(p=>p.jamaah&&p.jamaah>clock);
  const fajr=days[index+1]?.prayers?.fajr?.iqamah;
  if(!next&&fajr) next={name:"Fajr tomorrow",jamaah:fajr};
  return {
    date:today,
    // "Tuesday 8 December 2026"
    displayDate:format("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"},now).replace(",",""),
    prayers,
    nextPrayer:next?{name:next.name,time:next.jamaah}:null,
    sourceFormat:"masjidbox-api"
  };
}

export async function fetchApiPayload(key,now,dhuhrRule) {
  const response=await fetch(API_URL,{
    headers:{Accept:"application/json",Authorization:"Bearer "+key},
    signal:AbortSignal.timeout(10000)
  });
  if(!response.ok) throw Error("Masjidbox API HTTP "+response.status);
  return buildApiPayload(await response.json(),now,dhuhrRule);
}
