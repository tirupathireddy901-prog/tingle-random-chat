'use strict';
const $=id=>document.getElementById(id),C=window.TINGLE;
const CATS={Languages:['Telugu','Hindi','English','Tamil','Kannada'],Fun:['Gaming','Music','Anime','Movies','Memes'],Life:['Friendship','Technology','Fitness','Travel','Food'],Learning:['Coding','Books','Startups','Science']};
const LS={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const S=Object.assign({theme:'violet',fs:16,sound:false,lang:'',mode:'text',cam:'',mic:'',fav:[],facing:'user',blur:true,relay:false,age:false},LS.get('tingle',{}));
const save=()=>LS.set('tingle',S);
let ws,pc,local,tags=[],mode='text',wantQueue=false,pending=[],tm,hb,tt,startAt=0,durT,typT=0,sentT=0,cat='Languages',actx,sentMsgs=new Map(),instEv,rtT,
    authed=false,loginReq=!!C.GOOGLE_CLIENT_ID,quiet=false,torch=false,spkMuted=false,shieldT;
const NO=()=>{};
const HAS_TURN=(C.ICE||[]).some(i=>/^turns?:/.test(i.urls));
const toast=t=>{const e=$('toast');e.textContent=t;e.style.display='block';clearTimeout(tt);tt=setTimeout(()=>e.style.display='none',4000)};
const show=id=>{for(const s of ['entry','searching','denied','err','banned','chat'])$(s).style.display=s===id?(s==='chat'?'flex':'grid'):'none';document.body.classList.toggle('chatting',id==='chat');if(id!=='chat')$('shield').classList.remove('on')};
const norm=s=>s.normalize('NFKC').trim().replace(/^#+/,'').toLowerCase().replace(/[^\p{L}\p{N}_]/gu,'');
const ask=(msg,ok='OK')=>new Promise(r=>{const d=$('dAsk');$('aMsg').textContent=msg;$('aOk').textContent=ok;d.returnValue='';d.onclose=()=>r(d.returnValue==='ok');d.showModal()});
function beep(f=660){if(!S.sound)return;try{actx=actx||new AudioContext();const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;g.gain.value=.05;o.connect(g);g.connect(actx.destination);o.start();o.stop(actx.currentTime+.12)}catch{}}
function applySettings(){document.documentElement.dataset.theme=S.theme;document.documentElement.style.setProperty('--fs',S.fs+'px')}
/* ---------- contact ---------- */
const MAIL=(C.CONTACT_EMAIL||'').trim();
for(const id of ['mail','mail2']){const a=$(id);if(MAIL){a.href='mailto:'+MAIL+'?subject='+encodeURIComponent('Tingle support');a.textContent=MAIL}else{a.removeAttribute('href');a.textContent='(set CONTACT_EMAIL in .env)'}}
$('nContact').onclick=()=>$('contact').scrollIntoView({behavior:'smooth'});
/* ---------- Google Sign-In (free) ---------- */
let cred=null;try{cred=sessionStorage.getItem('tg_cred')}catch{}
const jwt=t=>{try{return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))}catch{return null}};
const credOk=()=>{const p=cred&&jwt(cred);return !!p&&p.exp*1000>Date.now()+30000};
const mask=e=>{const [u,d]=String(e).split('@');return (u||'').slice(0,2)+'***@'+(d||'')};
function renderAuth(){const ok=credOk();
 $('auth').classList.toggle('hidden',ok||!loginReq);$('me').classList.toggle('hidden',!ok);$('nOut').classList.toggle('hidden',!ok);
 $('start').classList.toggle('hidden',loginReq&&!ok);if(ok)$('meMail').textContent=mask(jwt(cred).email)}
function setCred(t){cred=t;try{sessionStorage.setItem('tg_cred',t)}catch{}renderAuth();authed=false;if(ws&&ws.readyState===1)send({t:'auth',token:cred})}
function initGoogle(){if(!C.GOOGLE_CLIENT_ID)return;const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
 s.onload=()=>{try{google.accounts.id.initialize({client_id:C.GOOGLE_CLIENT_ID,callback:r=>setCred(r.credential),auto_select:true,cancel_on_tap_outside:false});
  google.accounts.id.renderButton($('gbtn'),{theme:'filled_black',size:'large',shape:'pill',text:'continue_with',width:Math.min(300,innerWidth-80)});if(!credOk())google.accounts.id.prompt()}catch{}};
 s.onerror=()=>toast('Could not load Google Sign-In. Check your internet.');document.head.append(s)}
async function signOut(){try{google.accounts.id.disableAutoSelect()}catch{}cred=null;authed=false;try{sessionStorage.removeItem('tg_cred')}catch{}
 try{ws&&ws.close()}catch{}cleanupCall();stopLocal();stopTimers();renderAuth();show('entry');connect()}
$('out').onclick=$('nOut').onclick=signOut;
setInterval(()=>{if(cred&&!credOk()){try{google.accounts.id.prompt()}catch{}}},60000);
/* ---------- interests ---------- */
$('cat').replaceChildren(...Object.values(CATS).flat().map(t=>Object.assign(document.createElement('option'),{value:t})));
function drawTags(){
 $('sel').replaceChildren(...tags.map(t=>{const b=document.createElement('button');b.className='chip on';b.textContent='#'+t+' ✕';b.setAttribute('aria-label','Remove '+t);b.onclick=()=>{tags=tags.filter(x=>x!==t);drawTags()};return b}));
 $('tabs').replaceChildren(...Object.keys(CATS).map(k=>{const b=document.createElement('button');b.className='chip'+(k===cat?' on':'');b.textContent=k;b.onclick=()=>{cat=k;drawTags()};return b}));
 $('sug').replaceChildren(...CATS[cat].filter(s=>!tags.includes(norm(s))).map(s=>{const b=document.createElement('button');b.className='chip';b.textContent='#'+s;b.onclick=()=>addTag(s);return b}));
}
function addTag(v){const t=norm(v);if(t.length<2||t.length>24||tags.includes(t))return;if(tags.length>=5)return toast('Maximum 5 interests');tags.push(t);drawTags()}
$('tag').onkeydown=e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();addTag($('tag').value);$('tag').value=''}};
$('favSave').onclick=()=>{S.fav=[...tags];save();toast(tags.length?'Favorites saved on this device':'Favorites cleared')};
$('favLoad').onclick=()=>{if(!S.fav.length)return toast('No favorites saved yet');tags=[...S.fav];drawTags()};
/* ---------- messages ---------- */
const clock=ts=>new Date(ts||Date.now()).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
function addMsg(text,cls,ts){
 const d=document.createElement('div');d.className='m '+cls;
 if(cls==='sys'){d.textContent=text}else{
  const s=document.createElement('span');s.textContent=text;const sm=document.createElement('small');sm.textContent=clock(ts);const who=document.createElement('b');who.textContent=cls==='me'?'You':'Stranger';d.append(who,s,sm)}
 const box=$('msgs'),near=box.scrollHeight-box.scrollTop-box.clientHeight<80;box.append(d);if(near||cls==='me')box.scrollTop=box.scrollHeight;return d}
const send=o=>{if(ws&&ws.readyState===1){ws.send(JSON.stringify(o));return true}return false};
function sendText(){
 const v=$('txt').value.trim();if(!v)return;if(v.length>500)return toast('Max 500 characters');
 const cid=Date.now()+Math.random();const d=addMsg(v,'me');const st=d.querySelector('small');st.textContent+=' · sending…';
 if(!send({t:'chat:message',text:v,cid})){d.classList.add('bad');st.textContent+=' · not sent';return toast('Not connected')}
 const to=setTimeout(()=>{d.classList.add('bad');st.textContent=clock()+' · not delivered'},8000);sentMsgs.set(cid,{d,st,to});$('txt').value=''}
/* ---------- websocket ---------- */
function connect(){
 if(quiet)return;
 try{ws=new WebSocket(C.WS_URL)}catch{return fail('Invalid server address in config.js')}
 const mine=ws;authed=false;
 ws.onopen=()=>{clearInterval(hb);hb=setInterval(()=>send({t:'session:heartbeat'}),15000);if(credOk())send({t:'auth',token:cred})};
 ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}onMsg(m)};
 ws.onclose=()=>{if(ws!==mine)return;authed=false;clearInterval(hb);const was=$('chat').style.display==='flex'||$('searching').style.display==='grid';cleanupCall();$('online').textContent='Offline';if(was&&!quiet)fail('The connection to the server was lost.')};
 ws.onerror=NO}
function fail(msg){$('emsg').textContent=msg+' Check your internet connection and try again.';stopTimers();show('err')}
function stopTimers(){clearInterval(tm);clearInterval(durT);clearInterval(rtT)}
const REJ={abuse:'Message blocked. Please keep it respectful.',sexual:'Sexual content is not allowed here.',child:'Blocked. This message broke our child-safety rules.',personal:'For your safety, do not share phone numbers, emails or social handles.',minor:'Tingle is for adults (18+) only.',link:'Links are not allowed',repeat:'Duplicate message',too_long:'Message too long'};
async function onMsg(m){
 switch(m.t){
  case 'hello':if(m.online)$('online').textContent=m.online+' online now';loginReq=!!m.login;renderAuth();if(!loginReq&&wantQueue){wantQueue=false;queue()}break;
  case 'stats':$('online').textContent=m.online+' online now';break;
  case 'auth:ok':authed=true;if(wantQueue){wantQueue=false;queue()}break;
  case 'auth:fail':cred=null;authed=false;try{sessionStorage.removeItem('tg_cred')}catch{}renderAuth();wantQueue=false;show('entry');toast('Please sign in with Google again.');break;
  case 'auth:replaced':quiet=true;cleanupCall();stopLocal();stopTimers();show('entry');toast('You signed in on another device or tab.');setTimeout(()=>{quiet=false;connect()},1500);break;
  case 'banned':quiet=true;cleanupCall();stopLocal();stopTimers();wantQueue=false;show('banned');break;
  case 'queue:joined':{const s=Date.now();clearInterval(tm);tm=setInterval(()=>$('swait').textContent=`Waiting ${Math.floor((Date.now()-s)/1000)}s · ${tags.map(t=>'#'+t).join(' ')||'anyone'}`,500);break}
  case 'match:found':matched(m);break;
  case 'match:cancelled':stopTimers();show('entry');toast(m.reason==='timeout'?'Nobody is available right now. Please try again in a moment.':'Search cancelled');break;
  case 'session:ended':ended(m.reason);break;
  case 'chat:message':addMsg(m.text,'them',m.ts);beep(880);$('typing').textContent='';break;
  case 'chat:typing':$('typing').textContent='Stranger is typing…';clearTimeout(typT);typT=setTimeout(()=>$('typing').textContent='',3000);break;
  case 'chat:sent':{const x=sentMsgs.get(m.cid);if(x){clearTimeout(x.to);x.st.textContent=clock()+' · ✓ delivered';sentMsgs.delete(m.cid)}break}
  case 'chat:rejected':{const x=sentMsgs.get(m.cid);if(x){clearTimeout(x.to);x.d.classList.add('bad');x.st.textContent=clock()+' · blocked';sentMsgs.delete(m.cid)}toast(REJ[m.reason]||'Message not sent');break}
  case 'signal:offer':if(pc){await pc.setRemoteDescription({type:'offer',sdp:m.sdp});await flush();const a=await pc.createAnswer();await pc.setLocalDescription(a);send({t:'signal:answer',sdp:a.sdp})}break;
  case 'signal:answer':if(pc){await pc.setRemoteDescription({type:'answer',sdp:m.sdp});await flush()}break;
  case 'signal:ice':if(pc){if(pc.remoteDescription)await pc.addIceCandidate(m.candidate).catch(NO);else pending.push(m.candidate)}break;
  case 'error':if(m.code==='auth_required'){wantQueue=false;show('entry');renderAuth()}toast(m.msg);break}}
function layoutFor(){
 const call=mode!=='text',dock=$('dock');$('stage').style.display=call?'block':'none';$('stage').classList.toggle('audio',mode==='audio');
 if(call){$('stage').append(dock);dock.classList.remove('flat')}else{$('chat').insertBefore(dock,$('form'));dock.classList.add('flat')}
 $('r1').classList.toggle('hidden',!call);for(const id of ['cam','flip','flash'])$(id).classList.toggle('hidden',mode!=='video');
 $('local').classList.toggle('hidden',mode!=='video')}
function matched(m){
 stopTimers();show('chat');$('msgs').replaceChildren();sentMsgs.clear();$('conn').textContent='Connected';beep(520);layoutFor();
 addMsg('You are now chatting with a random stranger. Say hi! Do not share personal details.'+(m.shared.length?' Shared interests: '+m.shared.map(t=>'#'+t).join(' '):''),'sys');
 startAt=Date.now();durT=setInterval(()=>{const s=Math.floor((Date.now()-startAt)/1000);$('dur').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')},1000);
 $('q').textContent=mode==='text'?'text only':'connecting…';
 spkMuted=false;$('remote').muted=false;$('mSpk').textContent="🔊 Mute stranger's audio";
 const tr=local?.getAudioTracks()[0];$('mic').classList.toggle('off',tr?tr.enabled===false:false);const vt=local?.getVideoTracks()[0];$('cam').classList.toggle('off',vt?vt.enabled===false:false);
 if(mode!=='text')startCall(m.initiator)}
function ended(reason){
 cleanupCall();stopTimers();$('conn').textContent='Disconnected';
 if(reason==='you_skipped'||reason==='blocked'){queue();return}
 addMsg(reason==='partner_skipped'?'Stranger has skipped you.':'Stranger has disconnected.','sys');addMsg('Press Next (Alt+N) to find someone new.','sys');$('typing').textContent='';beep(330)}
function queue(){show('searching');$('swait').textContent='';if(!send({t:'queue:join',mode,tags}))fail('Not connected to the server.')}
/* ---------- webrtc (1080p, adapts to the network) ---------- */
const flush=async()=>{for(const c of pending.splice(0))await pc.addIceCandidate(c).catch(NO)};
async function tuneSenders(){if(!pc)return;for(const s of pc.getSenders()){if(s.track?.kind!=='video')continue;try{s.track.contentHint='motion';const p=s.getParameters();if(!p.encodings||!p.encodings.length)p.encodings=[{}];p.encodings[0].maxBitrate=4500000;p.encodings[0].maxFramerate=30;p.degradationPreference='balanced';await s.setParameters(p)}catch{}}}
async function startCall(initiator){
 pc=new RTCPeerConnection({iceServers:C.ICE,iceTransportPolicy:(S.relay&&HAS_TURN)?'relay':'all'});const mine=pc;
 local.getTracks().forEach(t=>pc.addTrack(t,local));
 pc.ontrack=e=>{const r=$('remote');r.srcObject=e.streams[0];if(e.track.kind==='video'&&S.blur&&mode==='video'){r.classList.add('hide');$('reveal').classList.add('on')}};
 pc.onicecandidate=e=>e.candidate&&send({t:'signal:ice',candidate:e.candidate});
 pc.onconnectionstatechange=async()=>{if(pc!==mine)return;const s=pc.connectionState;
  if(s==='connected'){$('conn').textContent='Connected';tuneSenders();clearInterval(rtT);rtT=setInterval(quality,3000);quality()}
  if(s==='disconnected'){$('conn').textContent='Reconnecting…';setTimeout(async()=>{if(pc===mine&&pc.connectionState!=='connected'&&initiator){try{const o=await pc.createOffer({iceRestart:true});await pc.setLocalDescription(o);send({t:'signal:offer',sdp:o.sdp})}catch{}}},4000)}
  if(s==='failed'){$('conn').textContent='Media failed';addMsg('Media connection failed. Strict networks need a TURN server. You can keep texting or press Next.','sys')}};
 if(initiator){const o=await pc.createOffer();await pc.setLocalDescription(o);send({t:'signal:offer',sdp:o.sdp})}}
$('reveal').onclick=()=>{$('remote').classList.remove('hide');$('reveal').classList.remove('on')};
const resLabel=h=>!h?'':h>=1000?'1080p':h>=700?'720p':h>=460?'480p':h>=300?'360p':h+'p';
async function quality(){if(!pc)return;try{const st=await pc.getStats();let rtt=null,h=0,fps=0,lim='';
 st.forEach(r=>{if(r.type==='candidate-pair'&&r.nominated&&r.currentRoundTripTime!=null)rtt=r.currentRoundTripTime;if(r.type==='inbound-rtp'&&r.kind==='video'){h=r.frameHeight||h;fps=r.framesPerSecond||fps}if(r.type==='outbound-rtp'&&r.kind==='video'&&r.qualityLimitationReason&&r.qualityLimitationReason!=='none')lim=r.qualityLimitationReason});
 const net=rtt==null?'':rtt<.15?'good':rtt<.4?'fair':'poor';$('q').textContent=[resLabel(h),fps?Math.round(fps)+'fps':'',net&&'network '+net,lim&&'adapting'].filter(Boolean).join(' · ')||'quality: n/a'}catch{}}
function cleanupCall(){if(pc){pc.ontrack=pc.onicecandidate=pc.onconnectionstatechange=null;pc.close();pc=null}pending=[];const r=$('remote');r.srcObject=null;r.classList.remove('hide');$('reveal').classList.remove('on');clearInterval(rtT)}
function stopLocal(){if(local){local.getTracks().forEach(t=>t.stop());local=null}$('local').srcObject=null;torch=false;$('flash').classList.remove('lit')}
const HD={width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:30}};
async function getMedia(){
 const a={echoCancellation:true,noiseSuppression:true,autoGainControl:true,...(S.mic?{deviceId:{exact:S.mic}}:{})};
 const v=mode==='video'?{...HD,...(S.cam?{deviceId:{exact:S.cam}}:{facingMode:{ideal:S.facing}})}:false;
 try{return await navigator.mediaDevices.getUserMedia({audio:a,video:v})}
 catch(e){if(e.name==='OverconstrainedError'){S.mic=S.cam='';save();return navigator.mediaDevices.getUserMedia({audio:true,video:mode==='video'?HD:false})}throw e}}
async function fillDevices(){try{const d=await navigator.mediaDevices.enumerateDevices();const f=(id,kind,key)=>{const s=$(id);s.replaceChildren(Object.assign(document.createElement('option'),{value:'',textContent:'Default'}),...d.filter(x=>x.kind===kind).map((x,i)=>Object.assign(document.createElement('option'),{value:x.deviceId,textContent:x.label||kind+' '+(i+1)})));s.value=S[key]};f('sMic','audioinput','mic');f('sCam','videoinput','cam')}catch{}}
/* ---------- start flow ---------- */
async function begin(){
 if(loginReq&&!credOk()){renderAuth();show('entry');return toast('Please sign in with Google first')}
 if(!$('age').checked){show('entry');return toast('Please confirm you are 18+ and accept the terms')}
 mode=document.querySelector('input[name=mode]:checked').value;Object.assign(S,{mode,age:true});save();
 if(S.lang&&!tags.includes(norm(S.lang))&&tags.length<5)tags.push(norm(S.lang));
 stopLocal();
 if(mode!=='text'){
  try{local=await getMedia();$('local').srcObject=local;$('local').classList.toggle('rear',S.facing==='environment');fillDevices()}
  catch(e){$('dmsg').textContent=e.name==='NotAllowedError'?'Permission was denied for '+(mode==='video'?'camera and microphone.':'the microphone.'):e.name==='NotFoundError'?'No camera or microphone was found on this device.':'Could not start your devices ('+e.name+').';return show('denied')}}
 show('searching');
 if(ws&&ws.readyState===1&&(authed||!loginReq))queue();else{wantQueue=true;if(!ws||ws.readyState>1)connect();else if(ws.readyState===1&&credOk())send({t:'auth',token:cred})}}
$('start').onclick=begin;$('dRetry').onclick=begin;$('dText').onclick=()=>{document.querySelector('input[name=mode][value=text]').checked=true;begin()};
$('eRe').onclick=()=>{show('searching');wantQueue=true;try{ws&&ws.close()}catch{}quiet=false;connect()};
$('eHome').onclick=$('nHome').onclick=async()=>{if($('chat').style.display==='flex'&&!await ask('Leave this chat and go back to the start screen?','Leave'))return;goHome()};
function goHome(){send({t:'user:skip'});send({t:'queue:leave'});cleanupCall();stopLocal();stopTimers();$('msgs').replaceChildren();show('entry')}
$('cancel').onclick=()=>send({t:'queue:leave'});
/* ---------- call controls ---------- */
$('skip').onclick=()=>send({t:'user:skip'});
$('end').onclick=async()=>{if(await ask('End this chat?','End chat'))goHome()};
$('report').onclick=()=>{const d=$('dRep');d.returnValue='';d.onclose=()=>{if(d.returnValue==='ok'){send({t:'user:report',reason:$('rReason').value});toast('Report sent. Thank you.')}};d.showModal()};
$('mBlock').onclick=async()=>{$('dMore').close();if(await ask('Block this user and leave the chat? You will not be matched with them again.','Block'))send({t:'user:block'})};
$('mClr').onclick=()=>{$('dMore').close();$('msgs').replaceChildren()};
$('more').onclick=()=>$('dMore').showModal();
function tog(kind){const ts=kind==='a'?local?.getAudioTracks():local?.getVideoTracks();if(!ts?.length)return toast('Not available in this mode');ts.forEach(t=>t.enabled=!t.enabled);$(kind==='a'?'mic':'cam').classList.toggle('off',!ts[0].enabled);toast((kind==='a'?'Microphone ':'Camera ')+(ts[0].enabled?'on':'off'))}
$('mic').onclick=()=>tog('a');$('cam').onclick=()=>tog('v');
$('mSpk').onclick=()=>{spkMuted=!spkMuted;$('remote').muted=spkMuted;$('mSpk').textContent=spkMuted?"🔈 Unmute stranger's audio":"🔊 Mute stranger's audio";$('dMore').close()};
async function flip(){
 if(mode!=='video'||!local)return;const old=local.getVideoTracks()[0];if(!old)return;
 const was=old.enabled,cur=old.getSettings().deviceId,next=S.facing==='user'?'environment':'user';
 let devs=[];try{devs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput')}catch{}
 const grab=async c=>(await navigator.mediaDevices.getUserMedia({video:{...HD,...c}})).getVideoTracks()[0];
 old.stop();local.removeTrack(old);let nt,facing=next;
 try{nt=await grab({facingMode:{exact:next}})}catch{
  try{const i=devs.findIndex(d=>d.deviceId===cur),nd=devs[(i+1)%devs.length];if(devs.length<2||!nd)throw 0;nt=await grab({deviceId:{exact:nd.deviceId}});facing=/back|rear|environment/i.test(nd.label)?'environment':'user'}
  catch{try{nt=await grab(cur?{deviceId:{exact:cur}}:{});facing=S.facing}catch{}toast('This device has only one camera')}}
 if(!nt)return toast('Camera unavailable');
 nt.enabled=was;local.addTrack(nt);const snd=pc?.getSenders().find(s=>s.track===old||s.track?.kind==='video');if(snd)await snd.replaceTrack(nt).catch(NO);
 await tuneSenders();$('local').srcObject=local;S.facing=facing;$('local').classList.toggle('rear',facing==='environment');torch=false;$('flash').classList.remove('lit');save()}
$('flip').onclick=flip;
$('flash').onclick=async()=>{const t=local?.getVideoTracks()[0],caps=t?.getCapabilities?.();
 if(!caps||!('torch' in caps))return toast('Flash works on the back camera of supported phones. Tap Flip first.');
 const on=!torch;try{await t.applyConstraints({advanced:[{torch:on}]});torch=on;$('flash').classList.toggle('lit',on)}catch{toast('Flash is not available right now')}};
async function fs(){try{const el=$('chat');if(document.fullscreenElement||document.webkitFullscreenElement)await(document.exitFullscreen||document.webkitExitFullscreen).call(document);else await(el.requestFullscreen||el.webkitRequestFullscreen).call(el)}catch{toast('Fullscreen is not available here')}$('dMore').close()}
$('mFs').onclick=fs;
function panic(){try{send({t:'user:skip'});ws&&ws.close()}catch{}cleanupCall();stopLocal();$('msgs').replaceChildren();try{sessionStorage.clear();localStorage.removeItem('tingle')}catch{}location.replace('https://www.wikipedia.org/')}
$('mPanic').onclick=panic;
$('send').onclick=sendText;
$('txt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendText()}};
$('txt').oninput=()=>{if(Date.now()-sentT>2000){sentT=Date.now();send({t:'chat:typing'})}};
document.addEventListener('keydown',e=>{if(!e.altKey||$('chat').style.display!=='flex')return;const k=e.key.toLowerCase();
 if(k==='n')$('skip').click();else if(k==='m')$('mic').click();else if(k==='v')$('cam').click();else if(k==='e')$('end').click();else if(k==='x')panic();else return;e.preventDefault()});
window.addEventListener('beforeunload',()=>{try{ws&&ws.close()}catch{}stopLocal()});
/* ---------- privacy protections (best effort: browsers cannot fully block OS screenshots or recorders) ---------- */
const inChat=()=>document.body.classList.contains('chatting');
const shield=(on,ms)=>{clearTimeout(shieldT);$('shield').classList.toggle('on',on&&inChat());if(on&&ms)shieldT=setTimeout(()=>$('shield').classList.remove('on'),ms)};
document.addEventListener('visibilitychange',()=>shield(document.hidden));
window.addEventListener('blur',()=>shield(true));window.addEventListener('focus',()=>shield(false));
document.addEventListener('keyup',e=>{if(e.key==='PrintScreen'&&inChat()){try{navigator.clipboard.writeText(' ')}catch{}shield(true,2500);toast('Screenshots are not allowed in chats.')}});
document.addEventListener('keydown',e=>{if(inChat()&&((e.ctrlKey||e.metaKey)&&['p','s'].includes(e.key.toLowerCase())||(e.metaKey&&e.shiftKey&&['3','4','5'].includes(e.key)))){e.preventDefault();shield(true,2500);toast('Saving or printing is disabled in chats.')}});
for(const ev of ['contextmenu','dragstart','copy','cut'])document.addEventListener(ev,e=>{if(inChat()&&e.target.id!=='txt')e.preventDefault()});
/* ---------- settings / pwa / share ---------- */
const openSet=()=>{$('sTheme').value=S.theme;$('sFs').value=S.fs;$('sLang').value=S.lang;$('sSound').checked=S.sound;$('sBlur').checked=S.blur;$('sRelay').checked=S.relay;fillDevices();$('dSet').showModal()};
$('nSet').onclick=openSet;$('mSet').onclick=()=>{$('dMore').close();openSet()};
$('relayRow').classList.toggle('hidden',!HAS_TURN);
$('sTheme').onchange=e=>{S.theme=e.target.value;applySettings();save()};$('sFs').oninput=e=>{S.fs=+e.target.value;applySettings();save()};
$('sLang').onchange=e=>{S.lang=e.target.value;save()};$('sSound').onchange=e=>{S.sound=e.target.checked;save();beep()};
$('sBlur').onchange=e=>{S.blur=e.target.checked;save()};$('sRelay').onchange=e=>{S.relay=e.target.checked;save();toast('Applies to your next call')};
$('sMic').onchange=e=>{S.mic=e.target.value;save();toast('Applies to your next chat')};$('sCam').onchange=e=>{S.cam=e.target.value;save();toast('Applies to your next chat')};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();instEv=e});
$('nInst').onclick=async()=>{if(instEv){instEv.prompt();instEv=null}else await ask('To install: open this page in Chrome (Android) and choose menu ⋮ → "Add to Home screen" / "Install app". On iPhone use Share → "Add to Home Screen". Needs HTTPS.','Got it')};
$('nShare').onclick=async()=>{const url=location.origin+location.pathname;try{if(navigator.share)await navigator.share({title:'Tingle',url});else{await navigator.clipboard.writeText(url);toast('Link copied')}}catch{}};
document.querySelectorAll('.pop>*').forEach(e=>e.addEventListener('click',()=>e.closest('details').open=false));
if('serviceWorker'in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(NO);
/* ---------- init ---------- */
$('age').checked=!!S.age;document.querySelector(`input[name=mode][value=${S.mode}]`).checked=true;
delete S.gmail;delete S.name;S.fav=Array.isArray(S.fav)?S.fav:[];save();applySettings();drawTags();renderAuth();show('entry');
$('online').textContent='Connecting…';initGoogle();connect();
