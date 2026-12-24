const damascusClock = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Asia/Damascus', hourCycle:'h23', hour:'2-digit', minute:'2-digit'
});

export function validSchedule(schedule) {
  const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (typeof schedule.open!=='string' || typeof schedule.close!=='string' || !time.test(schedule.open) || !time.test(schedule.close)) return false;
  if (minutes(schedule.close)-minutes(schedule.open)<60) return false;
  if (![schedule.acceptHours,schedule.prepareHours].every(n=>Number.isInteger(n)&&n>=1&&n<=48)) return false;
  if (!Array.isArray(schedule.off) || schedule.off.length>6 || !schedule.off.every(n=>Number.isInteger(n)&&n>=0&&n<=6)) return false;
  if (!Array.isArray(schedule.holidays) || schedule.holidays.length>100) return false;
  return schedule.holidays.every(date=>typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date);
}

function minutes(time) {
  const [hour,minute]=time.split(':').map(Number);
  return hour*60+minute;
}

// Each interval is stored in UTC. A deadline consumes only open intervals.
export function workingWindows(start,hours,schedule) {
  const windows=[];
  let remaining=hours*3600000;
  const day=new Date(start);
  day.setUTCHours(0,0,0,0);
  const open=minutes(schedule.open);
  const close=minutes(schedule.close);
  for (let i=0;remaining>0 && i<730;i++,day.setUTCDate(day.getUTCDate()+1)) {
    if (schedule.off.includes(day.getUTCDay()) || schedule.holidays.includes(day.toISOString().slice(0,10))) continue;
    const offset=minutes(damascusClock.format(day));
    const from=Math.max(start,day.getTime()+(open-offset)*60000);
    const until=Math.min(day.getTime()+(close-offset)*60000,from+remaining);
    if (until<=from) continue;
    windows.push([from,until]);
    remaining-=until-from;
  }
  return remaining===0 ? windows : [];
}

export function timeLeft(windows,now) {
  return windows.reduce((sum,[from,until])=>sum+Math.max(0,until-Math.max(now,from)),0);
}
