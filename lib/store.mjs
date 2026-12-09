import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {createMonth,cycle,defaults,ledger,reviewAllocations,spend,validate,wall} from './game.mjs';

const token = () => randomBytes(24).toString('base64url');

export function openStore(path) {
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS months (key TEXT PRIMARY KEY,body TEXT NOT NULL);`);
  const read=db.prepare('SELECT value FROM meta WHERE key=?');
  const write=db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)');
  const get=key=>JSON.parse(read.get(key)?.value ?? 'null');
  const put=(key,value)=>write.run(key,JSON.stringify(value));
  const latest=db.prepare('SELECT body FROM months ORDER BY key DESC LIMIT 1');
  const find=db.prepare('SELECT body FROM months WHERE key=?');
  const save=db.prepare('INSERT OR REPLACE INTO months VALUES(?,?)');
  const history=db.prepare('SELECT key,body FROM months ORDER BY key DESC');
  const saveMonth=month=>save.run(month.key,JSON.stringify(month));

  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result=fn(); db.exec('COMMIT'); return result; }
    catch(error) { db.exec('ROLLBACK'); throw error; }
  }

  const keys=atomic(()=>{
    if (!get('keys')) put('keys',[token(),token()]);
    if (!get('settings')) put('settings',defaults);
    if (!get('seed')) put('seed',token());
    return get('keys');
  });

  function advance(instant) {
    const settings=get('settings');
    const seed=get('seed');
    let month=JSON.parse(latest.get()?.body ?? 'null');
    if(!month) {
      const {key,end}=cycle(wall(instant,settings.zone).day,settings.startDay);
      month=createMonth(key,end,settings,seed);
      saveMonth(month);
    }
    while(wall(instant,month.settings.zone).day>=month.end) {
      const key=month.end;
      const end=cycle(key,settings.startDay).end;
      month=createMonth(key,end,settings,seed);
      saveMonth(month);
    }
    if(reviewAllocations(month,wall(instant,month.settings.zone))) saveMonth(month);
    return month;
  }

  function snapshot(player,requested,instant=new Date()) {
    return atomic(()=>{
      const active=advance(instant);
      const row=requested ? find.get(requested) : null;
      if(requested && !row) throw new Error('Month not found.');
      const month=row ? JSON.parse(row.body) : active;
      const now=wall(instant,month.settings.zone);
      const records=history.all().map(row=>{
        const entry=JSON.parse(row.body);
        return {key:row.key,currency:entry.settings.currency,spent:entry.accounts.map(a=>a.expenses.reduce((total,e)=>total+e.amount,0))};
      });
      return {player,active:active.key,now:{day:now.day,minute:now.minute},key:month.key,end:month.end,settings:month.settings,
        pending:get('settings'),history:records,accounts:[0,1].map(i=>ledger(month,i,now))};
    });
  }

  function expense(player,input,instant=new Date()) {
    if(player!==0 && player!==1) throw new Error('Sign in to a player account.');
    if(!input || typeof input.id!=='string' || !/^[a-zA-Z0-9-]{16,80}$/.test(input.id)) throw new Error('Invalid expense request ID.');
    if('player' in input) throw new Error('The signed-in account owns this expense.');
    return atomic(()=>{
      const month=advance(instant);
      if(input.cycle!==month.key) throw new Error('The active cycle changed. Open the current cycle to record this expense.');
      const result=spend(month,player,input,instant,input.id);
      saveMonth(month);
      return result;
    });
  }

  function settings(player,input,instant=new Date()) {
    if(player!==0) throw new Error('Only Player 1 can change game settings.');
    return atomic(()=>{
      advance(instant);
      const next=validate(input);
      put('settings',next);
      return next;
    });
  }

  return {keys,snapshot,expense,settings,close:()=>db.close()};
}
