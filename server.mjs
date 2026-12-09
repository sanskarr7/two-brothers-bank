import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {mkdirSync,createReadStream} from 'node:fs';
import {networkInterfaces} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore} from './lib/store.mjs';

const directory=process.env.BANK_DATA_DIR || fileURLToPath(new URL('./data/',import.meta.url));
const port=Number(process.env.PORT || 4173);
const host=process.env.BANK_HOST || '127.0.0.1';
const storePath=join(directory,'bank.sqlite');
mkdirSync(directory,{recursive:true});
const bank=openStore(storePath);
const assets=new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/styles.css',['styles.css','text/css']]]);
const json=(res,status,data)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(data));
const playerFor = key => bank.keys.findIndex(code=>{
  const supplied=Buffer.from(key ?? '');
  const expected=Buffer.from(code);
  return supplied.length===expected.length && timingSafeEqual(supplied,expected);
});
async function body(req) {
  let data='';
  for await (const chunk of req) {
    data+=chunk;
    if(data.length>10000) throw new Error('Request too large.');
  }
  try { return JSON.parse(data); } catch { throw new Error('Invalid request body.'); }
}

const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const asset=assets.get(url.pathname);
  if(req.method==='GET' && asset) {
    res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Cache-Control':'no-cache'});
    return createReadStream(new URL('./public/'+asset[0], import.meta.url)).pipe(res);
  }
  if(!url.pathname.startsWith('/api/')) return json(res,404,{error:'Page not found.'});
  const key=req.headers.authorization?.replace(/^Bearer /,'');
  const player=playerFor(key);
  if(player<0) return json(res,401,{error:'Enter the account access key printed by the server.'});
  try {
    if(req.method==='GET' && url.pathname==='/api/state') return json(res,200,bank.snapshot(player,url.searchParams.get('month')));
    if(req.method==='POST' && url.pathname==='/api/expenses') {
      const result=bank.expense(player,await body(req));
      return json(res,result.error?409:200,result);
    }
    if(req.method==='POST' && url.pathname==='/api/settings') return json(res,200,bank.settings(player,await body(req)));
    return json(res,404,{error:'Endpoint not found.'});
  } catch(error) {
    return json(res,400,{error:error.message});
  }
});

if(process.argv.includes('--keys')) {
  bank.keys.forEach((key,i)=>console.log('Player '+(i+1)+' access key: '+key));
  bank.close();
} else {
  server.listen(port,host,()=>{
    console.log('Two Brothers Bank: http://localhost:'+port);
    if(host==='0.0.0.0') for(const entry of Object.values(networkInterfaces()).flat()) {
      if(entry.family==='IPv4' && !entry.internal) console.log('LAN candidate: http://'+entry.address+':'+port);
    }
    console.log('Run node server.mjs --keys in a second terminal to retrieve the two access keys.');
  });
}
