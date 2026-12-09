
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMonth,cycle,defaults,ledger,releaseTime,reviewAllocations,spend,unlockedAt,validate,wall} from '../lib/game.mjs';
import {openStore} from '../lib/store.mjs';

const make=(seed='fixed',key='2026-12-01',end='2027-01-01',settings=defaults)=>createMonth(key,end,settings,seed);
const sum=items=>items.reduce((total,n)=>total+n,0);
const input=amount=>({title:'Lunch',amount,category:'Food'});
const local=(d,minute)=>new Date(Date.parse(d+'T00:00:00Z')+(minute-345)*60000);
function fixture() {
  const month=make();
  const first=month.accounts[0].schedule.find(d=>d.unlocks.length);
  return {month,first,instant:local(first.day,first.unlocks[0].minute)};
}
for(const [p,target] of defaults.targets.entries()) test('Exact monthly allocation for Player '+(p+1),()=>{
  for(let i=0;i<75;i++){
    const a=make(String(i)).accounts[p];
    assert.equal(sum(a.schedule.flatMap(d=>d.unlocks.map(u=>u.amount))),target);
    for(const d of a.schedule) {
      const amount=sum(d.unlocks.map(u=>u.amount));
      assert.ok(!amount || amount>=defaults.min && amount<=defaults.max);
      assert.ok(d.unlocks.every(u=>Number.isSafeInteger(u.amount)&&u.amount>0));
      assert.equal(new Set(d.unlocks.map(u=>u.minute)).size,d.unlocks.length);
    }
  }
});
test('Seed is reproducible, schedules vary between players and cycles',()=>{
  const month=make();
  assert.deepEqual(month,make());
  const pattern=a=>a.schedule.map(d=>d.unlocks);
  assert.notDeepEqual(pattern(month.accounts[0]),pattern(month.accounts[1]));
  assert.notDeepEqual(pattern(month.accounts[0]),pattern(make('fixed','2027-01-01','2027-02-01').accounts[0]));
  assert.notDeepEqual(pattern(month.accounts[0]),pattern(make('different').accounts[0]));
});
for(const sessions of [0,1,2,3]) test('Schedule supports '+sessions+' unlocks in a day',()=>{
  const settings=structuredClone(defaults);
  if(sessions) settings.counts=[1,2,3].map(n=>n===sessions?100:0);
  const month=make('fixed','2026-12-01','2027-01-01',settings);
  for(const a of month.accounts){
    assert.ok(a.schedule.some(d=>d.unlocks.length===sessions));
    if(sessions) assert.ok(a.schedule.every(d=>[0,sessions].includes(d.unlocks.length)));
    else assert.ok(a.schedule.filter(d=>!d.unlocks.length).every(d=>sum(d.unlocks.map(u=>u.amount))===0));
  }
});
test('Locked and over-balance spending are rejected, unlocked spending succeeds',()=>{
  const {month,first,instant}=fixture();
  const amount=first.unlocks[0].amount;
  assert.match(spend(month,0,input(1),new Date(+instant-60000),'a').error,/NPR 0/);
  assert.match(spend(month,0,input(amount+1),instant,'b').error,/Insufficient unlocked balance/);
  assert.deepEqual(spend(month,0,input(amount),instant,'c'),{});
  assert.equal(ledger(month,0,wall(instant,defaults.zone)).available,0);
  assert.throws(()=>spend(month,0,input(1.5),instant,'x'),/whole-number/);
});
test('Carry-forward on zero days matches prior unlocked money and expires at rollover',()=>{
  const {month,first,instant}=fixture();
  spend(month,0,input(1),instant,'a');
  const zero=month.accounts[0].schedule.find(d=>d.day>first.day && d.unlocks.length===0);
  const result=ledger(month,0,{day:zero.day,minute:0});
  assert.equal(result.available,result.unlocked-1);
  assert.equal(result.days.find(d=>d.day===zero.day).carry,result.available);
  const close=ledger(month,0,{day:month.end,minute:0});
  assert.equal(close.expired,44999);
  assert.equal(close.available,0);
  assert.equal(ledger(make('fixed','2027-01-01','2027-02-01'),0,{day:'2027-01-01',minute:0}).available,0);
});
test('Rebalancing conserves the budget and never changes released sessions',()=>{
  const {month,first,instant}=fixture();
  const before=structuredClone(month.accounts[0].schedule);
  spend(month,0,input(first.unlocks[0].amount),instant,'a');
  const after=month.accounts[0].schedule;
  assert.notDeepEqual(before,after);
  assert.deepEqual(after.find(d=>d.day===first.day).unlocks[0],first.unlocks[0]);
  for(const [i,d] of after.entries()) {
    assert.deepEqual(d.unlocks.map(u=>u.original),before[i].unlocks.map(u=>u.original));
    for(const [j,u] of d.unlocks.entries()) if(d.day<first.day || d.day===first.day&&u.minute<=first.unlocks[0].minute) {
      assert.deepEqual(u,before[i].unlocks[j]);
    }
  }
  assert.equal(sum(after.flatMap(d=>d.unlocks.map(u=>u.amount))),45000);
  const a=ledger(month,0,wall(instant,defaults.zone));
  assert.equal(a.available+a.locked+a.spent,45000);
});
test('Both players can reach their exact monthly target and earn the achievement',()=>{
  const month=make();
  const day='2026-12-31',minute=23*60;
  const instant=local(day,minute);
  for(const player of [0,1]){
    const target=defaults.targets[player];
    for(let n=0;n<target;n+=500) assert.deepEqual(spend(month,player,input(500),instant,String(n)),{});
    assert.ok(ledger(month,player,{day:month.end,minute:0}).achievements.includes('Perfect Record'));
    assert.match(spend(month,player,input(1),instant,'extra').error,/NPR 0/);
  }
});
test('Underspending triggers one daily review while keeping released allocations intact',()=>{
  const month=make();
  reviewAllocations(month,{day:'2026-12-01',minute:0});
  const time={day:'2026-12-09',minute:0};
  const before=structuredClone(month.accounts[0].schedule);
  assert.equal(reviewAllocations(month,time),true);
  assert.notDeepEqual(month.accounts[0].schedule,before);
  assert.deepEqual(month.accounts[0].schedule.filter(d=>d.day<time.day),before.filter(d=>d.day<time.day));
  assert.equal(sum(month.accounts[0].schedule.flatMap(d=>d.unlocks.map(u=>u.amount))),45000);
  assert.equal(reviewAllocations(month,time),false);
});
test('Month lengths include leap February and configurable start days',()=>{
  for(const [ym,length] of [['2024-02',29],['2026-02',28],['2026-04',30],['2026-12',31]]) {
    const {key,end}=cycle(ym+'-03',1);
    assert.equal(make('other',key,end).accounts[1].schedule.length,length);
  }
  assert.deepEqual(cycle('2027-01-09',10),{key:'2026-12-10',end:'2027-01-10'});
});
test('Kathmandu midnight differs from UTC, including the 45-minute offset',()=>{
  const fields=(iso,zone)=>{const {day,minute}=wall(new Date(iso),zone);return {day,minute};};
  assert.deepEqual(fields('2026-12-31T18:14:59Z',defaults.zone),{day:'2026-12-31',minute:1439});
  assert.deepEqual(fields('2026-12-31T18:15:00Z',defaults.zone),{day:'2027-01-01',minute:0});
  assert.deepEqual(fields('2026-12-31T18:15:00Z','UTC'),{day:'2026-12-31',minute:1095});
});
test('A daylight-saving gap releases at the first valid minute and a fallback never relocks money',()=>{
  const zone='America/New_York',day='2026-11-01';
  assert.equal(releaseTime('2026-03-08',150,zone),Date.parse('2026-03-08T07:00:00Z'));
  const epoch=releaseTime(day,90,zone);
  assert.equal(epoch,Date.parse('2026-11-01T05:30:00Z'));
  assert.equal(unlockedAt(day,{epoch,minute:90},wall(new Date('2026-11-01T06:05:00Z'),zone)),true);
});
test('SQLite history, isolated writes, retries and next-cycle settings survive restart',()=>{
  const folder=mkdtempSync(join(tmpdir(),'two-brothers-'));
  const path=join(folder,'test.sqlite');
  let store=openStore(path);
  try {
    const last=new Date('2026-12-31T18:14:59Z'),newMonth=new Date('2026-12-31T18:15:00Z');
    const state=store.snapshot(0,'',last);
    const expense={...input(500),cycle:state.key,id:'1111111111111111'};
    assert.throws(()=>store.expense(0,{...expense,player:1},last),/signed-in account/);
    assert.throws(()=>store.expense(2,expense,last),/Sign in/);
    assert.deepEqual(store.expense(0,expense,last),{});
    assert.deepEqual(store.expense(0,expense,last),{duplicate:true});
    assert.equal(store.snapshot(1,'',last).accounts[1].spent,0);
    assert.throws(()=>store.settings(1,defaults,last),/Only Player 1/);
    store.settings(0,{...defaults,targets:[40000,20000],startDay:10},last);
    assert.equal(store.snapshot(0,'',last).accounts[0].target,45000);
    const keys=store.keys;
    store.close();
    store=openStore(path);
    assert.deepEqual(store.keys,keys);
    const active=store.snapshot(1,'',newMonth);
    assert.equal(active.key,'2027-01-01');
    assert.equal(active.end,'2027-01-10');
    assert.equal(active.accounts[0].target,40000);
    assert.equal(active.accounts[0].available,0);
    assert.throws(()=>store.expense(0,expense,newMonth),/active cycle changed/);
    const old=store.snapshot(0,'2026-12-01',newMonth);
    assert.equal(old.accounts[0].spent,500);
    assert.equal(old.accounts[0].expired,44500);
    assert.equal(old.history.length,2);
  } finally {
    store.close();
    rmSync(folder,{recursive:true,force:true});
  }
});
test('Settings reject impossible allocations and invalid configuration',()=>{
  assert.deepEqual(validate(defaults),defaults);
  assert.throws(()=>validate({...defaults,max:200}),/must fit/);
  assert.throws(()=>validate({...defaults,counts:[40,40,40]}),/total 100/);
  assert.throws(()=>validate({...defaults,zone:'Invalid/Zone'}),/time zone/);
});
