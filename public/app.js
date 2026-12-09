
const app=document.querySelector('#app'),modal=document.querySelector('#modal'),toast=document.querySelector('#toast');
const categories=['Food','Transportation','Shopping','Entertainment','Groceries','Personal','Health','Education','Other'];
const paths={
  overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  transactions:'<path d="M4 7h16M4 12h16M4 17h16M16 4l4 3-4 3M8 14l-4 3 4 3"/>',
  analytics:'<path d="M3 3v18h18M8 15v3m5-8v8m5-13v13"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3m0-14-3 3m-8 8-3 3"/>',
  bank:'<path d="M3 9h18L12 3 3 9Zm2 3v6m5-6v6m4-6v6m5-6v6M3 21h18"/>',
  wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M21 10h-5a2 2 0 0 0 0 4h5"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolt:'<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>'
};
const icon=(n,size=20)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[n]+'</svg>';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=v=>new Intl.NumberFormat('en-IN').format(v);
const money=v=>escape(state.settings.currency)+' '+number(v);
const dayLabel=(d,opts={month:'short',day:'numeric'})=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{...opts,timeZone:'UTC'});
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const pct=(a,b)=>b?Math.round(a/b*100):0;
const tabs={overview:'Overview',calendar:'Calendar',transactions:'Transactions',analytics:'Analytics',settings:'Settings'};
const subtitles={overview:'Track both accounts and plan around your next unlock.',calendar:'See every allocation and unlock across the cycle.',transactions:'Review and filter expenses from both accounts.',analytics:'Compare spending habits, categories and monthly outcomes.',settings:'Manage the rules for the next challenge cycle.'};
let key=sessionStorage.getItem('bank-key')||'',selected='',tab='overview',state,filter={player:'',category:'',search:''},pendingExpense=null;
let selectedDay='', busy=false, refreshVersion=0;

async function api(path,body) {
  const response=await fetch('/api/'+path,{headers:{Authorization:'Bearer '+key,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  const data=await response.json();
  if(!response.ok) throw Object.assign(new Error(data.error),{status:response.status});
  return data;
}
function notify(message) {
  toast.textContent=message;
  toast.classList.add('visible');
  clearTimeout(notify.timer);
  notify.timer=setTimeout(()=>toast.classList.remove('visible'),4500);
}
function login(message='') {
  document.documentElement.dataset.theme='dark';
  app.innerHTML='<main class="login"><form id="signin" class="panel"><div class="brand-icon">'+icon('bank',25)+'</div><span class="eyebrow">MONTHLY SURVIVAL CHALLENGE</span><h1>Two Brothers Bank</h1><p>Sign in with your player access key.</p><label>Access key<input name="key" type="password" required autocomplete="current-password"></label><p class="error" role="alert">'+escape(message)+'</p><button class="primary">Sign in</button></form></main>';
}
async function refresh() {
  const version=++refreshVersion;
  const requested=selected;
  const credential=key;
  try {
    const result=await api('state'+(requested?'?month='+encodeURIComponent(requested):''));
    if(version!==refreshVersion || requested!==selected || key!==credential) return;
    const changed=JSON.stringify(state)!==JSON.stringify(result);
    state=result;
    if(changed && !modal.open && tab!=='settings' && !document.activeElement.closest?.('#filters')) render();
    return true;
  } catch(e) {
    if(version!==refreshVersion || key!==credential) return;
    if(e.status===401){key='';sessionStorage.removeItem('bank-key');login(e.message);}
    else if(!state) login(e.message);
    else notify(e.message);
  }
}
const live=()=>state.key===state.active && !state.accounts[0].closed;
const name=i=>escape(state.settings.names[i]);
const period=()=>dayLabel(state.key,{month:'long',year:'numeric'});
const metric=(label,value,symbol,detail)=>'<article class="panel metric"><div><span>'+label+'</span><i>'+icon(symbol,18)+'</i></div><strong>'+value+'</strong><small>'+detail+'</small></article>';
const progress=(spent,target)=>'<div class="progress" role="progressbar" aria-label="Monthly spending progress" aria-valuenow="'+pct(spent,target)+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+pct(spent,target)+'%"></span></div>';
function render() {
  document.documentElement.dataset.theme=state.pending.theme;
  const view={overview,calendar,transactions,analytics,settings}[tab];
  app.innerHTML='<div class="shell"><aside class="sidebar"><div class="brand"><div class="brand-icon">'+icon('bank',23)+'</div><div><b>Two Brothers<span>Bank</span></b><small>Survival Challenge</small></div></div><div class="nav-label">WORKSPACE</div><nav>'+Object.entries(tabs).map(([id,text])=>'<button data-tab="'+id+'" '+(id===tab?'aria-current="page"':'')+'>'+icon(id,18)+text+'</button>').join('')+'</nav><div class="sidebar-foot"><div class="avatar">'+icon('user',18)+'</div><div><b>'+escape(state.pending.names[state.player])+'</b><small>Player '+(state.player+1)+'</small></div><button class="quiet" data-action="logout" title="Sign out" aria-label="Sign out">↪</button></div></aside><main><header class="top"><div class="breadcrumb">Workspace <span>/</span> '+tabs[tab]+'</div><div class="top-actions"><label class="month-picker">'+icon('calendar',17)+'<select aria-label="Challenge cycle" id="month"><option value="">Current cycle</option>'+state.history.map(r=>'<option value="'+r.key+'" '+(selected===r.key?'selected':'')+'>'+dayLabel(r.key,{day:'numeric',month:'short',year:'numeric'})+'</option>').join('')+'</select></label><button class="primary" data-action="expense" '+(live()?'':'disabled')+'>'+icon('plus',18)+' Add expense</button></div></header><div class="main-content"><div class="page-title"><div><div class="eyebrow">'+escape(period().toUpperCase())+' CHALLENGE</div><h1>'+tabs[tab]+'</h1><p>'+subtitles[tab]+'</p></div><span class="date-pill"><span></span>'+escape(dayLabel(state.now.day,{weekday:'short',day:'numeric',month:'short'}))+' · '+time(state.now.minute)+'</span></div>'+view()+'</div></main></div>';
}
function account(a,i) {
  const today=a.days.find(d=>d.day===state.now.day);
  return '<article class="panel account p'+i+'"><div class="account-head"><div class="avatar">'+icon('user',20)+'</div><div><h3>'+name(i)+'</h3><small>PLAYER '+(i+1)+'</small></div><span class="badge">'+(a.closed?'Completed':i===state.player?'Your account':'Player account')+'</span></div><div class="balance"><span>'+ (a.closed?'EXPIRED BALANCE':'AVAILABLE TO SPEND')+'</span><strong>'+money(a.closed?a.expired:a.available)+'</strong></div><div class="progress-label"><span>'+money(a.spent)+' spent</span><span>'+pct(a.spent,a.target)+'%</span></div>'+progress(a.spent,a.target)+'<div class="account-stats">'+[['Monthly target',a.target],['Remaining target',a.remaining],['Today’s allocation',today?.allocation||0],['Today’s spending',today?.spent||0]].map(([label,v])=>'<div><small>'+label+'</small><b>'+money(v)+'</b></div>').join('')+'</div><div class="account-next">'+icon('clock',16)+' '+(a.next?'Next unlock · '+dayLabel(a.next.day)+' at '+time(a.next.minute)+' · '+money(a.next.amount):'No upcoming unlocks')+'</div></article>';
}
function overview() {
  const [a,b]=state.accounts;
  const total=a.target+b.target,spent=a.spent+b.spent;
  const remaining=Math.max(0,Math.round((Date.parse(state.end)-Date.parse(state.now.day))/86400000)-1);
  return '<section class="metrics">'+metric('Monthly budget',money(total),'wallet','Combined spending target')+metric('Total spent',money(spent),'transactions',pct(spent,total)+'% of monthly budget')+metric('Remaining target',money(total-spent),'target','Across both accounts')+metric('Days remaining',remaining,'calendar','After today in this cycle')+'</section><section class="section"><div class="section-head"><h2>Player accounts</h2><button class="text-button" data-tab="calendar">View schedule</button></div><div class="pair">'+state.accounts.map(account).join('')+'</div></section><section class="section pair">'+dailyChart()+unlockPanel()+'</section><section class="section panel section-card"><div class="section-head"><h2>Recent expenses</h2><button class="text-button" data-tab="transactions">View all</button></div>'+expenseTable(allExpenses().slice(0,5))+'</section>';
}
function dailyChart() {
  const [first,second]=state.accounts.map(a=>a.days);
  const peak=Math.max(1,...first.map((d,i)=>Math.max(d.spent,second[i].spent)));
  return '<article class="panel section-card"><div class="section-head"><div><h2>Daily spending</h2><p>Recorded expenses by day</p></div><div class="legend"><span>'+name(0)+'</span><span>'+name(1)+'</span></div></div><div class="chart" role="group" aria-label="Daily spending by player">'+first.map((d,i)=>'<button class="bar-group" data-day="'+d.day+'" title="'+dayLabel(d.day)+' · '+money(d.spent)+' / '+money(second[i].spent)+'" aria-label="'+dayLabel(d.day)+' '+money(d.spent)+' and '+money(second[i].spent)+'"><i style="height:'+pct(d.spent,peak)+'%"></i><i style="height:'+pct(second[i].spent,peak)+'%"></i></button>').join('')+'</div><div class="axis"><span>'+dayLabel(first[0].day)+'</span><span>'+dayLabel(first.at(-1).day)+'</span></div></article>';
}
function unlockPanel() {
  return '<article class="panel section-card"><div class="section-head"><div><h2>Money unlocks</h2><p>'+escape(state.settings.zone)+'</p></div><span class="module-icon">'+icon('bolt',19)+'</span></div>'+state.accounts.map((a,i)=>{
    const today=a.days.find(d=>d.day===state.now.day);
    return '<div class="unlock-row"><div><b>'+name(i)+'</b><span>'+ (a.next?dayLabel(a.next.day)+' · '+time(a.next.minute)+' · '+money(a.next.amount):'Schedule completed')+'</span></div><dl><div><dt>Locked</dt><dd>'+money(a.locked)+'</dd></div><div><dt>Unlocked</dt><dd>'+money(a.unlocked)+'</dd></div><div><dt>Carry-in today</dt><dd>'+money(today?.carry||0)+'</dd></div></dl></div>';
  }).join('')+'</article>';
}
function calendar() {
  const [first,second]=state.accounts.map(a=>a.days);
  const offset=(new Date(first[0].day+'T12:00Z').getUTCDay()+6)%7;
  return '<section class="panel section-card"><div class="section-head"><div><h2>Allocation calendar</h2><p>'+dayLabel(state.key)+' to '+dayLabel(first.at(-1).day)+' · '+escape(state.settings.zone)+'</p></div><div class="legend"><span>'+name(0)+'</span><span>'+name(1)+'</span></div></div><div class="calendar-scroll"><div class="calendar">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>'<div class="weekday">'+d+'</div>').join('')+'<div class="blank"></div>'.repeat(offset)+first.map((d,i)=>{
    const status=d.day===state.now.day?'Today':d.day<state.now.day?'Completed':'Upcoming';
    return '<button class="calendar-day '+(status==='Today'?'today':'')+'" data-day="'+d.day+'"><span class="cell-head"><b>'+Number(d.day.slice(-2))+'</b><small>'+status+'</small></span>'+[d,second[i]].map((entry,p)=>'<span class="cell-account p'+p+'"><b>'+money(entry.allocation)+'</b> <small>'+ (entry.unlocks.length?entry.unlocks.length+'× · '+entry.unlocks.map(u=>time(u.minute)).join(' / '):'Zero allocation')+'</small><small>Spent '+number(entry.spent)+' · Carry '+(entry.carry===null?'—':number(entry.carry))+'</small></span>').join('')+'</button>';
  }).join('')+'</div></div></section>';
}
function allExpenses() {
  return state.accounts.flatMap((a,player)=>a.expenses.map(e=>({...e,player}))).sort((a,b)=>b.instant.localeCompare(a.instant));
}
function expenseTable(rows) {
  if(!rows.length) return '<div class="empty">'+icon('wallet',24)+'<p>No expenses to display.</p></div>';
  return '<div class="table-wrap"><table><thead><tr><th>Expense</th><th>Player</th><th>Category</th><th>Date and time</th><th>Amount</th></tr></thead><tbody>'+rows.map(e=>'<tr><td><button class="text-button" data-id="'+e.id+'" data-player="'+e.player+'">'+escape(e.title)+'</button></td><td>'+name(e.player)+'</td><td>'+escape(e.category)+'</td><td>'+dayLabel(e.day)+' · '+time(e.minute)+'</td><td><b>'+money(e.amount)+'</b></td></tr>').join('')+'</tbody></table></div>';
}
const option=(value,caption,selected)=>'<option value="'+escape(value)+'" '+(value===selected?'selected':'')+'>'+escape(caption)+'</option>';
function filteredRows() {
  const q=filter.search.toLowerCase();
  return allExpenses().filter(e=>(filter.player===''||Number(filter.player)===e.player)&&
    (!filter.category||filter.category===e.category)&&(!q||(e.title+' '+e.notes).toLowerCase().includes(q)));
}
function transactions() {
  return '<section class="panel section-card"><h2>Expense history</h2><div id="filters" class="form-grid"><label>Search<input name="search" value="'+escape(filter.search)+'" placeholder="Title or notes"></label><label>Player<select name="player">'+option('','Both players',filter.player)+state.settings.names.map((n,i)=>option(String(i),n,filter.player)).join('')+'</select></label><label>Category<select name="category">'+option('','All categories',filter.category)+categories.map(c=>option(c,c,filter.category)).join('')+'</select></label></div><div id="expense-results">'+expenseTable(filteredRows())+'</div></section>';
}
function analytics() {
  const list=allExpenses(), spent=list.reduce((n,e)=>n+e.amount,0);
  const comparison=state.accounts.map((a,i)=>'<div class="comparison p'+i+'"><div class="progress-label"><b>'+name(i)+'</b><span>'+money(a.spent)+' / '+money(a.target)+'</span></div>'+progress(a.spent,a.target)+'</div>').join('');
  const categoryBars=categories.map(c=>{
    const amount=list.filter(e=>e.category===c).reduce((n,e)=>n+e.amount,0);
    return amount?'<div class="comparison"><div class="progress-label"><span>'+c+'</span><b>'+money(amount)+'</b></div>'+progress(amount,spent)+'</div>':'';
  }).join('');
  const peak=Math.max(1,...state.history.flatMap(h=>h.spent));
  return '<section class="pair">'+dailyChart()+'<article class="panel section-card"><h2>Player comparison</h2>'+comparison+'</article><article class="panel section-card"><h2>Monthly spending</h2>'+[...state.history].reverse().map(h=>'<div class="comparison"><button class="text-button" data-month="'+h.key+'">'+dayLabel(h.key,{month:'short',year:'numeric',day:'numeric'})+'</button>'+h.spent.map((v,i)=>'<div class="history-bar p'+i+'">'+progress(v,peak)+'<b>'+escape(h.currency)+' '+number(v)+'</b></div>').join('')+'</div>').join('')+'</article><article class="panel section-card"><h2>Spending by category</h2>'+(categoryBars||'<div class="empty">No recorded spending yet.</div>')+'</article></section><section class="section"><h2>Cycle results</h2><div class="pair">'+state.accounts.map((a,i)=>'<article class="panel section-card p'+i+'"><h3>'+name(i)+'</h3><dl class="summary">'+[['Total spent',money(a.spent)],['Monthly target',money(a.target)],[a.closed?'Unused at close':'Remaining target',money(a.closed?a.expired:a.remaining)],['Zero-money days',a.zeroDays],['Unlock sessions',a.sessions],['Transactions',a.expenses.length],['Average per elapsed day',money(Math.round(a.spent/Math.max(1,a.days.filter(d=>d.day<=state.now.day).length)))]].map(([label,v])=>'<div><dt>'+label+'</dt><dd>'+v+'</dd></div>').join('')+'</dl><h3>Achievements</h3><div class="tags">'+(a.achievements.map(t=>'<span class="badge">'+t+'</span>').join('')||'<span>No achievements yet.</span>')+'</div></article>').join('')+'</div></section>';
}
function settings() {
  const s=state.pending;
  const input=(key,label,type='text',attributes='')=>'<label>'+label+'<input name="'+key+'" type="'+type+'" value="'+escape(s[key])+'" required '+attributes+'></label>';
  return '<form id="rules" class="panel section-card"><div class="section-head"><div><h2>Challenge rules</h2><p>'+(state.player===0?'Theme changes apply immediately. Game rules apply at the next cycle.':'Player 1 manages game rules.')+'</p></div></div><fieldset '+(state.player?'disabled':'')+'><div class="form-grid">'+[0,1].map(i=>'<label>Player '+(i+1)+' name<input name="name'+i+'" required maxlength="32" value="'+escape(s.names[i])+'"></label><label>Player '+(i+1)+' monthly target<input name="target'+i+'" required type="number" min="1" max="10000000" value="'+s.targets[i]+'"></label>').join('')+input('currency','Currency code','text','maxlength="3"')+input('zone','Time zone')+input('startDay','Cycle start day (1–28)','number','min="1" max="28"')+input('earliest','Earliest unlock','time')+input('latest','Latest unlock','time')+input('randomness','Allocation randomness (%)','number','min="0" max="100"')+input('zero','Zero-allocation days (%)','number','min="0" max="96"')+s.counts.map((count,i)=>'<label>'+ (i+1)+' unlock'+(i?'s':'')+' (% of funded days)<input name="count'+i+'" required type="number" min="0" max="100" value="'+count+'"></label>').join('')+input('min','Minimum daily allocation','number','min="1" max="10000000"')+input('max','Maximum daily allocation','number','min="1" max="10000000"')+'<label>Theme<select name="theme">'+option('dark','Dark',s.theme)+option('light','Light',s.theme)+'</select></label></div><p class="error" role="alert"></p><button class="primary">Save settings</button></fieldset></form>';
}
function dialog(title,content) {
  modal.innerHTML='<div class="section-head"><h2>'+title+'</h2><button class="quiet" type="button" data-action="close" aria-label="Close">×</button></div>'+content;
  if(!modal.open) modal.showModal();
}
function showDay(day) {
  selectedDay=day;
  const date=dayLabel(day,{weekday:'long',day:'numeric',month:'long'});
  dialog(date,state.accounts.map((a,i)=>{
    const d=a.days.find(d=>d.day===day);
    if(!d) return '';
    return '<div class="day-detail p'+i+'"><h3>'+name(i)+'</h3><p>'+money(d.allocation)+' scheduled'+(d.allocation!==d.original?' · Originally '+money(d.original):'')+' · '+d.unlocks.length+' unlocks</p><p>'+money(d.spent)+' spent · Carry-in '+(d.carry===null?'Pending':money(d.carry))+'</p>'+(!d.unlocks.length?'<span class="badge">ZERO ALLOCATION</span>':d.unlocks.map(u=>{
      const status=u.open?(day<state.now.day?'COMPLETED':'UNLOCKED'):'LOCKED';
      return '<div class="session"><span>'+time(u.minute)+'</span><b>'+money(u.amount)+(u.original!==u.amount?' <small>(originally '+money(u.original)+')</small>':'')+'</b><span class="badge '+status.toLowerCase()+'">'+status+'</span></div>';
    }).join(''))+'</div>';
  }).join(''));
}
function showExpense() {
  if(!live()) return;
  dialog('Record an expense','<p>'+name(state.player)+' · '+money(state.accounts[state.player].available)+' available</p><form id="expense-form"><label>Expense title<input name="title" required maxlength="100" autofocus placeholder="e.g. Lunch"></label><div class="form-grid"><label>Amount ('+escape(state.settings.currency)+')<input name="amount" required type="number" min="1" step="1"></label><label>Category<select name="category">'+categories.map(c=>option(c,c,'')).join('')+'</select></label></div><label>Notes <small>optional</small><textarea name="notes" maxlength="500" rows="3"></textarea></label><p class="error" role="alert"></p><button class="primary">Record expense</button></form>');
}
function showTransaction(id,player) {
  const e=state.accounts[player].expenses.find(e=>e.id===id);
  if(!e) return;
  dialog(escape(e.title),'<dl class="summary">'+[['Amount',money(e.amount)],['Player',name(player)],['Category',escape(e.category)],['Date',dayLabel(e.day)+' · '+time(e.minute)],['Notes',escape(e.notes||'—')]].map(([label,v])=>'<div><dt>'+label+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>');
}
function chooseMonth(month) {
  selected=month;
  refresh().then(()=>{if(state)render();});
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b) return;
  if(b.dataset.tab){tab=b.dataset.tab;render();window.scrollTo(0,0);}
  if(b.dataset.action==='expense') showExpense();
  if(b.dataset.action==='close') modal.close();
  if(b.dataset.action==='logout'){sessionStorage.removeItem('bank-key');key='';state=null;selected='';tab='overview';filter={player:'',category:'',search:''};login();}
  if(b.dataset.day) showDay(b.dataset.day);
  if(b.dataset.id) showTransaction(b.dataset.id,Number(b.dataset.player));
  if(b.dataset.month) chooseMonth(b.dataset.month);
});
modal.addEventListener('close',()=>{selectedDay='';if(state)render();});
document.addEventListener('change',e=>{if(e.target.id==='month') chooseMonth(e.target.value);});
document.addEventListener('input',e=>{
  if(!e.target.closest('#filters')) return;
  filter[e.target.name]=e.target.value;
  document.querySelector('#expense-results').innerHTML=expenseTable(filteredRows());
});
document.addEventListener('submit',async e=>{
  e.preventDefault();
  if(busy) return;
  const form=e.target,values=Object.fromEntries(new FormData(form)),error=form.querySelector('.error');
  const button=form.querySelector('button.primary');
  if(!button) return;
  busy=true;button.disabled=true;error.textContent='';
  try {
    if(form.id==='signin'){
      key=values.key.trim(); selected='';
      state=await api('state');
      sessionStorage.setItem('bank-key',key);
      render();
    }
    if(form.id==='expense-form'){
      const input={...values,amount:Number(values.amount),cycle:state.key};
      const signature=JSON.stringify(input);
      if(pendingExpense?.signature!==signature) pendingExpense={signature,id:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')};
      try {await api('expenses',{...input,id:pendingExpense.id});}
      catch(e){if(e.status) pendingExpense=null;throw e;}
      pendingExpense=null;
      selected='';modal.close();notify('Expense recorded.');
      await refresh();
    }
    if(form.id==='rules'){
      const rules={...state.pending};
      for(const name of ['currency','zone','earliest','latest','theme']) rules[name]=values[name].trim();
      rules.currency=rules.currency.toUpperCase();
      for(const name of ['startDay','randomness','zero','min','max']) rules[name]=Number(values[name]);
      rules.names=[values.name0.trim(),values.name1.trim()];
      rules.targets=[Number(values.target0),Number(values.target1)];
      rules.counts=[0,1,2].map(i=>Number(values['count'+i]));
      state.pending=await api('settings',rules);render();notify('Settings saved.');
    }
  } catch(e2) {
    error.textContent=e2.message;
    if(form.id==='signin') key='';
  } finally {busy=false;button.disabled=false;}
});
if(key) refresh();else login();
setInterval(async()=>{
  if(!key||busy) return;
  const previous=state?.now.day+' '+state?.now.minute;
  await refresh();
  if(selectedDay && previous!==state?.now.day+' '+state?.now.minute) showDay(selectedDay);
},10000);
