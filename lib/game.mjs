export const categories = ['Food','Transportation','Shopping','Entertainment','Groceries','Personal','Health','Education','Other'];
export const defaults = {
  names: ['You','Brother'], targets: [45000,25000], currency: 'NPR', zone: 'Asia/Kathmandu',
  startDay: 1, earliest: '06:30', latest: '22:00', randomness: 75, zero: 20,
  counts: [35,40,25], min: 150, max: 6000, theme: 'dark'
};
const sum = values => values.reduce((a,b) => a+b, 0);
const pad = n => String(n).padStart(2,'0');
const dateString = d => d.toISOString().slice(0,10);
const minutes = s => Number(s.slice(0,2))*60 + Number(s.slice(3));
const formatters = new Map();
export function wall(instant, zone) {
  if(!formatters.has(zone)) formatters.set(zone,new Intl.DateTimeFormat('en-CA',{
    timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }));
  const parts=Object.fromEntries(formatters.get(zone).formatToParts(instant).map(p=>[p.type,p.value]));
  return {day:parts.year+'-'+parts.month+'-'+parts.day,minute:+parts.hour*60 + +parts.minute,epoch:+instant};
}
const minuteMs=60000;
const wallMs=({day,minute})=>Date.parse(day)+minute*minuteMs;
export function releaseTime(day,minute,zone) {
  const nominal=wallMs({day,minute});
  const vicinity=[-36,0,36].map(hours=>nominal+hours*60*minuteMs);
  const offsets=new Set(vicinity.map(epoch=>wallMs(wall(new Date(epoch),zone))-epoch));
  const candidates=[...offsets].map(offset=>nominal-offset).sort((a,b)=>a-b);
  const exact=candidates.find(epoch=>wallMs(wall(new Date(epoch),zone))===nominal);
  if(exact!==undefined) return exact;
  // For a skipped civil time, release at the first valid minute after the gap.
  let lo=candidates[0],hi=candidates.at(-1);
  while(hi-lo>minuteMs) {
    const middle=Math.floor((lo+hi)/2/minuteMs)*minuteMs;
    if(wallMs(wall(new Date(middle),zone))>=nominal) hi=middle;
    else lo=middle;
  }
  return hi;
}
export function cycle(day, startDay) {
  const [y,m,d] = day.split('-').map(Number);
  const month = m-1-Number(d<startDay);
  return {key:dateString(new Date(Date.UTC(y,month,startDay))),end:dateString(new Date(Date.UTC(y,month+1,startDay)))};
}
export function daysBetween(key,end) {
  const days = [];
  for (let n=Date.parse(key); n<Date.parse(end); n+=86400000) days.push(dateString(new Date(n)));
  return days;
}
export function rng(seed) {
  let value = 2166136261;
  for (const c of seed) value = Math.imul(value ^ c.charCodeAt(0),16777619);
  return () => {
    value += 0x6D2B79F5;
    let t = Math.imul(value ^ value>>>15, value|1);
    t ^= t + Math.imul(t ^ t>>>7,t|61);
    return ((t ^ t>>>14)>>>0)/4294967296;
  };
}
function shuffle(items, random) {
  for (let i=items.length-1;i>0;i--) {
    const j = Math.floor(random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}
export function validate(s) {
  const integer = (v,min,max) => Number.isSafeInteger(v) && v>=min && v<=max;
  const time = s => typeof s === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
  if (typeof s !== 'object' || !s || !Array.isArray(s.names) || s.names.length!==2 ||
      !s.names.every(x=>typeof x==='string' && x.trim() && x.length<=32) ||
      !Array.isArray(s.targets) || s.targets.length!==2 || !s.targets.every(x=>integer(x,1,10000000)) ||
      typeof s.currency!=='string' || !/^[A-Z]{3}$/.test(s.currency) ||
      typeof s.zone!=='string' || !integer(s.startDay,1,28) ||
      !time(s.earliest) || !time(s.latest) || minutes(s.latest)-minutes(s.earliest)<2 ||
      !integer(s.randomness,0,100) || !integer(s.zero,0,96) ||
      !Array.isArray(s.counts) || s.counts.length!==3 || !s.counts.every(x=>integer(x,0,100)) || sum(s.counts)!==100 ||
      !integer(s.min,1,10000000) || !integer(s.max,s.min,10000000) || !['dark','light'].includes(s.theme))
    throw new Error('Check the settings. Unlock percentages must total 100 and the time range must span at least three distinct minutes.');
  try { wall(new Date(),s.zone); } catch { throw new Error('Enter a valid IANA time zone.'); }
  for (let length=1;length<=31;length++) {
    const funded = Math.max(1,length-Math.round(length*s.zero/100));
    if (length<28) continue;
    if (s.targets.some(t=>t<funded*s.min || t>funded*s.max))
      throw new Error('Each target must fit the daily allocation limits and zero-day percentage in a 28–31 day cycle.');
  }
  return structuredClone(s);
}
function allocate(days,target,s,random) {
  const desired = Math.max(1,days.length-Math.round(days.length*s.zero/100));
  // A settings transition can produce a short first cycle. Use the entire
  // calendar when needed and proportionally widen the feasible daily limits.
  const funded = Math.min(days.length,Math.max(desired,Math.ceil(target/s.max)));
  const count = Math.max(1,Math.min(funded,Math.floor(target/s.min)||1));
  const min = Math.min(s.min,Math.floor(target/count));
  const max = Math.max(s.max,Math.ceil(target/count));
  const active = shuffle([...days],random).slice(0,count);
  const amounts = new Map();
  let left = target;
  active.forEach((day,index)=>{
    const remaining=count-index-1;
    const lo=Math.max(min,left-remaining*max);
    const hi=Math.min(max,left-remaining*min);
    const spread=.12+s.randomness/43;
    const sample=left/(remaining+1)*Math.exp((random()-.52)*2*spread);
    const rounded=Math.round(sample/50)*50;
    const amount=Math.max(lo,Math.min(hi,rounded));
    amounts.set(day,amount);
    left-=amount;
  });
  return days.map(day=>{
    const amount=amounts.get(day)||0;
    const roll=random()*100;
    const sessions=Math.min(amount,roll<s.counts[0]?1:roll<s.counts[0]+s.counts[1]?2:3);
    const earliest=minutes(s.earliest), latest=minutes(s.latest);
    const times=new Set();
    while (times.size<sessions) times.add(earliest+Math.floor(random()*(latest-earliest+1)));
    let remaining=amount;
    return {day,unlocks:[...times].sort((a,b)=>a-b).map((minute,i)=>{
      const after=sessions-i-1;
      const unit=remaining>=50*(after+1)?50:1;
      const portion=after?Math.min(remaining-after,Math.max(unit,Math.round((remaining/(after+1))*(.5+random())/unit)*unit)):remaining;
      remaining-=portion;
      const epoch=releaseTime(day,minute,s.zone);
      const local=wall(new Date(epoch),s.zone);
      return {minute:local.day===day?local.minute:minute,epoch,original:portion,amount:portion};
    })};
  });
}
export const unlockedAt = (day,unlock,now) => Number.isFinite(now.epoch) && Number.isFinite(unlock.epoch)
  ? unlock.epoch<=now.epoch
  : day<now.day || (day===now.day && unlock.minute<=now.minute);
export function createMonth(key,end,settings,seed) {
  const days=daysBetween(key,end);
  return {key,end,settings,seed,accounts:settings.targets.map((target,i)=>({
    schedule:allocate(days,target,settings,rng(seed+'/'+key+'/'+i)),expenses:[],rejected:0
  }))};
}
export function ledger(month,player,now) {
  const account=month.accounts[player];
  const target=month.settings.targets[player];
  let unlocked=0,spent=0,next=null,balance=0;
  const byDay=Object.groupBy(account.expenses,e=>e.day);
  const days=account.schedule.map(({day,unlocks})=>{
    const sessions=unlocks.map(u=>({...u,open:unlockedAt(day,u,now)}));
    const open=sum(sessions.filter(u=>u.open).map(u=>u.amount));
    if(!next) {
      const upcoming=sessions.find(u=>!u.open);
      if(upcoming) next={day,...upcoming};
    }
    const dailySpent=sum((byDay[day]||[]).map(e=>e.amount));
    const carry=day<=now.day?balance:null;
    unlocked+=open;
    spent+=dailySpent;
    balance+=open-dailySpent;
    return {day,unlocks:sessions,open,spent:dailySpent,carry,allocation:sum(unlocks.map(u=>u.amount)),original:sum(unlocks.map(u=>u.original))};
  });
  const closed=now.day>=month.end;
  const achievements=[];
  if(days.some(d=>d.day<now.day && !d.unlocks.length && !d.spent)) achievements.push('Survival Day');
  if(days.some(d=>d.carry>0)) achievements.push('Smart Saver');
  if(spent && !account.rejected) achievements.push('Budget Master');
  if(spent===target) achievements.push('Monthly Finisher');
  if(closed && spent===target && !account.rejected) achievements.push('Perfect Record');
  return {target,spent,unlocked,locked:target-unlocked,remaining:target-spent,
    available:closed?0:balance,expired:closed?balance:0,days,next,closed,
    expenses:account.expenses,achievements,
    zeroDays:days.filter(d=>!d.allocation).length,
    sessions:sum(days.map(d=>d.unlocks.length))};
}
function rebalance(account,balance,now,settings) {
  // Shift locked amounts earlier when the available cushion is low, and later
  // when it is high. Exchange equal amounts across days, preserving the budget.
  const future=account.schedule.map(d=>({
    day:d.day, total:sum(d.unlocks.map(u=>u.amount)),
    slots:d.unlocks.filter(u=>!unlockedAt(d.day,u,now))
  })).filter(d=>d.slots.length);
  const early=future[0],late=future.at(-1);
  if(!early || early===late) return;
  const cushion=Math.round(sum(account.schedule.flatMap(d=>d.unlocks.map(u=>u.original)))/account.schedule.length);
  const [donor,receiver]=balance<cushion?[late,early]:[early,late];
  const from=donor.slots.reduce((a,b)=>a.amount>b.amount?a:b);
  const to=receiver.slots[0];
  const desired=Math.max(0,Math.floor(Math.abs(balance-cushion)/100)*50);
  const limit=Math.min(desired,from.amount-1,donor.total-settings.min,settings.max-receiver.total);
  const shift=Math.floor(limit/50)*50;
  if(shift<=0) return;
  from.amount-=shift;
  to.amount+=shift;
}
export function reviewAllocations(month,now) {
  if(month.reviewedDay===now.day || now.day<month.key || now.day>=month.end) return false;
  if(month.reviewedDay) for(const [player,account] of month.accounts.entries()) {
    rebalance(account,ledger(month,player,now).available,now,month.settings);
  }
  month.reviewedDay=now.day;
  return true;
}
export function spend(month,player,input,instant,id) {
  const {title,amount,category,notes=''}=input;
  if(typeof title!=='string'||!title.trim()||title.length>100||
      !Number.isSafeInteger(amount)||amount<1||!categories.includes(category)||
      typeof notes!=='string'||notes.length>500) throw new Error('Enter a title, category, and a positive whole-number amount.');
  const now=wall(instant,month.settings.zone);
  const account=month.accounts[player];
  if(!account || now.day<month.key || now.day>=month.end) throw new Error('This account is outside the active cycle.');
  if(account.expenses.some(e=>e.id===id)) return {duplicate:true};
  const {available}=ledger(month,player,now);
  if(amount>available) {
    account.rejected++;
    return {error:'Insufficient unlocked balance. You can currently spend only '+month.settings.currency+' '+available.toLocaleString('en-US')+'.'};
  }
  account.expenses.push({id,title:title.trim(),amount,category,notes:notes.trim(),day:now.day,minute:now.minute,instant:instant.toISOString()});
  rebalance(account,available-amount,now,month.settings);
  return {};
}
