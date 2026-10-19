'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let base=localStorage.getItem('tg_admin_url')||'',tok=sessionStorage.getItem('tg_admin_tok')||'',tab='overview',timer,q='';
$('url').value=base;
async function api(path,body){
  const r=await fetch(base.replace(/\/$/,'')+'/admin/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+tok,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({error:'Bad response'}));if(!r.ok)throw new Error(j.error||r.status);return j}
$('go').onclick=async()=>{base=$('url').value.trim();tok=$('tok').value;$('lerr').textContent='';
  if(!/^https:\/\//.test(base)&&!/^http:\/\/localhost/.test(base))return $('lerr').textContent='Use your https:// Worker URL';
  try{await api('overview');localStorage.setItem('tg_admin_url',base);sessionStorage.setItem('tg_admin_tok',tok);start()}catch(e){$('lerr').textContent=e.message==='Failed to fetch'?'Cannot reach the server (check the URL / ADMIN_ORIGINS)':e.message}};
$('out').onclick=()=>{sessionStorage.removeItem('tg_admin_tok');tok='';clearInterval(timer);$('app').classList.add('hide');$('login').classList.remove('hide');$('tok').value=''};
const TABS=[['overview','Overview'],['reports','Reports'],['bans','Bans'],['users','Users'],['live','Live']];
let counts={};
function nav(){$('nav').innerHTML=TABS.map(([k,l])=>`<button data-t="${k}" class="${k===tab?'on':''}">${l}${k==='reports'&&counts.r?`<i>${counts.r}</i>`:''}${k==='bans'&&counts.b?`<i>${counts.b}</i>`:''}</button>`).join('')}
$('nav').onclick=e=>{const b=e.target.closest('button');if(!b)return;tab=b.dataset.t;nav();load()};
function start(){$('login').classList.add('hide');$('app').classList.remove('hide');nav();load();clearInterval(timer);timer=setInterval(()=>{if(!document.hidden&&tab!=='users')load()},5000)}
const ago=t=>{const s=Math.floor((Date.now()-t)/1000);return s<60?s+'s ago':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':Math.floor(s/86400)+'d ago'};
const dur=s=>s<60?s+'s':s<3600?Math.floor(s/60)+'m':Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m';
const bars=a=>a.length?a.map(x=>`<div class="bar"><span>#${esc(x.tag)}</span><div><i style="width:${Math.max(4,x.n/a[0].n*100)}%"></i></div><b>${x.n}</b></div>`).join(''):'<span class="m">Nothing yet</span>';
const ev=a=>a&&a.length?`<details><summary>Chat evidence (${a.length})</summary><div class="ev">${a.map(m=>`<div><span class="${m.from==='reporter'?'a':'b'}">${m.from==='reporter'?'Reporter':'Reported'}</span> ${m.blocked?`<span class="x">blocked: ${esc(m.blocked)}</span> `:''}${esc(m.text)}</div>`).join('')}</div></details>`:'';
async function load(){
  const v=$('view');
  try{
    const o=await api('overview');counts={r:o.totals.openReports,b:o.totals.pendingBans};nav();$('stamp').textContent='updated '+new Date().toLocaleTimeString();
    if(tab==='overview'){const t=o.totals;v.innerHTML=`<div class="grid">${[['Online now',o.online],['Signed in',o.signedIn],['Searching',o.searching],['In chat',o.inChat],['Text / Audio / Video',o.inChatByMode.text+' / '+o.inChatByMode.audio+' / '+o.inChatByMode.video],['Total users',t.users],['Open reports',t.openReports],['Pending bans',t.pendingBans],['All bans',t.bans],['Chats started',t.chats],['Messages sent',t.messages],['Messages blocked',t.blockedMessages]].map(([l,n])=>`<div class="stat"><b>${esc(n)}</b><span>${l}</span></div>`).join('')}</div>
      <div class="two"><div class="panel"><h2>Live interests</h2><h3>People searching or chatting right now</h3>${bars(o.liveInterests)}</div><div class="panel"><h2>Top interests (all time)</h2><h3>Counted every time someone searches</h3>${bars(o.topInterests)}</div></div>
      <div class="m">Counters since ${new Date(t.since).toLocaleDateString()}. Live numbers reset when the server restarts; users, bans and reports are stored.</div>`}
    else if(tab==='reports'){const r=(await api('reports?status=open')).reports;v.innerHTML=`<div class="panel"><h2>Open reports (${r.length})</h2>${r.length?r.map(x=>`<div class="item"><div class="row"><span class="chip bad">${esc(x.reason)}</span><span class="chip">${esc(x.mode)}</span><span class="m">${ago(x.ts)}</span></div>
      <div>Reported: <b>${esc(x.reportedEmail||'guest')}</b> <span class="m">by ${esc(x.reporterEmail||x.reporter)}</span></div>${ev(x.evidence)}
      <div class="row"><button class="bad sm" data-a="rban" data-id="${esc(x.id)}">Ban account</button><button class="alt sm" data-a="rdis" data-id="${esc(x.id)}">Dismiss</button></div></div>`).join(''):'<span class="m">No open reports 🎉</span>'}</div>`}
    else if(tab==='bans'){const b=(await api('bans')).bans;v.innerHTML=`<div class="panel"><h2>Ban a Google account</h2><div class="row"><input id="bemail" placeholder="user@gmail.com (must have signed in once)" style="flex:1;min-width:220px"><input id="breason" placeholder="Reason" style="flex:1;min-width:160px"><button class="bad" data-a="mban">Ban</button></div></div>
      <div class="panel"><h2>Bans (${b.length})</h2><div class="m">Pending = active immediately, waiting for your review. Confirm to keep it, or lift it if it was a mistake.</div>${b.length?b.map(x=>`<div class="item"><div class="row"><b>${esc(x.email||x.sub)}</b><span class="chip ${esc(x.status)}">${esc(x.status)}</span><span class="chip">${esc(x.source)}</span><span class="m">${ago(x.ts)}</span></div><div class="m">${esc(x.reason)}</div>${ev(x.evidence)}
      <div class="row">${x.status==='pending'?`<button class="bad sm" data-a="bconf" data-sub="${esc(x.sub)}">Confirm ban</button>`:''}<button class="ok sm" data-a="unban" data-sub="${esc(x.sub)}">Lift ban</button></div></div>`).join(''):'<span class="m">No bans</span>'}</div>`}
    else if(tab==='users'){if(!$('uq')){v.innerHTML=`<div class="panel"><input id="uq" placeholder="Search by email…"><div id="ul" class="scroll"></div></div>`;$('uq').oninput=e=>{q=e.target.value;users()};$('uq').value=q}users()}
    else if(tab==='live'){const s=(await api('live')).sessions;v.innerHTML=`<div class="panel"><h2>Live sessions (${s.length})</h2><div class="scroll"><table><tr><th>Session</th><th>Account</th><th>Mode</th><th>State</th><th>Interests</th><th>Connected</th></tr>${s.map(x=>`<tr><td>${esc(x.id)}</td><td>${esc(x.email)}</td><td>${esc(x.mode)}</td><td>${esc(x.state)}</td><td>${x.tags.map(t=>'#'+esc(t)).join(' ')}</td><td>${dur(x.secs)}</td></tr>`).join('')}</table></div></div>`}
  }catch(e){if(/Unauthorized|Too many/.test(e.message)){$('out').click();$('lerr').textContent=e.message}else v.innerHTML=`<div class="panel err">${esc(e.message)}</div>`}}
async function users(){const r=await api('users?q='+encodeURIComponent(q));$('ul').innerHTML=`<div class="m" style="margin:6px 0">${r.total} users total · showing ${r.users.length}</div><table><tr><th>Email</th><th>Visits</th><th>Last seen</th><th>Reports</th><th>Status</th><th></th></tr>${r.users.map(x=>`<tr><td>${esc(x.email)} ${x.online?'<span class="chip ok">online</span>':''}</td><td>${x.visits}</td><td>${ago(x.last)}</td><td>${x.reports}</td><td>${x.banned?`<span class="chip ${esc(x.banned)}">${esc(x.banned)} ban</span>`:'<span class="chip ok">ok</span>'}</td><td>${x.banned?`<button class="ok sm" data-a="unban" data-sub="${esc(x.sub)}">Lift</button>`:`<button class="bad sm" data-a="uban" data-sub="${esc(x.sub)}">Ban</button>`}</td></tr>`).join('')}</table>`}
$('view').onclick=async e=>{const b=e.target.closest('button[data-a]');if(!b)return;const a=b.dataset.a,sub=b.dataset.sub,id=b.dataset.id;
  try{
    if(a==='rban'){if(!confirm('Ban this Google account?'))return;await api('report/resolve',{id,action:'ban'})}
    else if(a==='rdis')await api('report/resolve',{id,action:'dismiss'});
    else if(a==='bconf')await api('ban/confirm',{sub});
    else if(a==='unban'){if(!confirm('Lift this ban?'))return;await api('unban',{sub})}
    else if(a==='uban'){const r=prompt('Reason for ban?');if(r===null)return;await api('ban',{sub,reason:r||'Banned by admin'})}
    else if(a==='mban'){const email=$('bemail').value.trim();if(!email)return;await api('ban',{email,reason:$('breason').value||'Banned by admin'})}
    load()}catch(err){alert(err.message)}};
if(tok&&base)api('overview').then(start).catch(()=>{});
