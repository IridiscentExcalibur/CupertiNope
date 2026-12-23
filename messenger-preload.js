'use strict';
// Runs inside the hidden facebook.com window. It only observes the page and fills the composer;
// it never reads cookies/tokens and cannot talk to the network itself.
const {ipcRenderer}=require('electron');
const TEST=process.argv.includes('--msgr-test');
if(/(^|\.)(facebook|messenger)\.com$/.test(location.hostname)||(TEST&&location.hostname==='localhost')){
// ===== ADAPTER: the only part that knows Facebook's DOM. If Meta changes the page, tune these. =====
const SEL={composer:'[role="textbox"][contenteditable="true"],[contenteditable="true"][data-lexical-editor="true"],[contenteditable="true"][aria-label*="essage"],[role="main"] [contenteditable="true"]',main:'[role="main"]',send:'[aria-label="Press enter to send"],[aria-label="Send"]',dialog:'[role="dialog"]',email:'input[name="email"],#email,input[type="email"]',nav:'[role="navigation"]'};
const LIST_LABEL=/thread|chats?|conversations?/i;                              // aria-label of the chat-list panel ("Thread list")
const THREAD=/^\/(messages\/)?(e2ee\/)?t\/([\w.-]+)/;                          // /messages/t/<id>, /messages/e2ee/t/<id>
const TIME=/^(\d+\s?(s|m|h|d|w|min|hr|hrs|yr)|now|yesterday|today|mon|tue|wed|thu|fri|sat|sun)\b/i;
// Date/time separators ("Dec 15, 2026, 7:50 PM", "Sent on November 3 at 8:00 PM", "Today 7:50 PM") are not messages.
// shortcut: English month/day names only, add locale names if Facebook runs in another language.
const DATEWORD=/\b(today|yesterday|mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i,STAMP=/^(?:(?:today|yesterday|mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|sent|on|at|am|pm|\d{1,4}|[:,./\-\s])+$/i;
const isStamp=t=>t.length<50&&STAMP.test(t)&&(/\d:\d\d/.test(t)||(DATEWORD.test(t)&&/\d/.test(t)));
// Event lines Facebook draws between messages ("Dana replied to you", "You reacted ❤️ to…", "Dana sent a photo") are labels, not messages.
// shortcut: English wording only. A reply label is followed by a quote of the original, which history() skips once (an image-only quote would also eat the reply).
const SYS=/^(?:you|[^\n.!?]{1,40}) (?:replied to (?:you|yourself|[^\n.!?]{1,40})|reacted .{0,40}|forwarded a message|unsent a message|sent (?:an? )?(?:attachment|photo|sticker|gif|video|voice message|link|file))$/i;
const NOISE=/^(sent|seen|delivered|edited|unsent|reply|replied|forwarded|active( now| today| \d+\s?\w+ ago)?|enter|message|aa)$/i;
const UNREADABLE_MS=TEST?3000:15000;
// ===================================================================================================
const t0=Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),emit=p=>ipcRenderer.send('msgr:event',p);
const wait=async(f,ms=6000)=>{const t=Date.now();for(;;){const v=f();if(v)return v;if(Date.now()-t>ms)return null;await sleep(120)}};
const hash=s=>{let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return h.toString(36)};
const rect=e=>e.getBoundingClientRect();
const openId=()=>{const m=location.pathname.match(THREAD);return m&&m[3]};
const tid=a=>{try{const m=new URL(a.getAttribute('href')||'',location.href).pathname.match(THREAD);return m&&m[3]}catch(e){return null}};
const links=()=>[...document.querySelectorAll('a[href]')].filter(tid);
const leafEls=root=>[...root.querySelectorAll('span[dir="auto"],div[dir="auto"]')].filter(x=>!x.querySelector('[dir="auto"]'));
// Facebook's rows carry accessibility text ("Group chat: ") and sometimes a hidden second copy of the name; show the name once.
// shortcut: English labels only, and a real name made of two identical halves ("Bora Bora") would lose one half.
const dd=t=>{const h=t.length>>1;if(h>=3&&t.length%2===0&&t.slice(0,h)===t.slice(h))return t.slice(0,h);const w=t.split(/\s+/),k=w.length>>1;return k>=1&&w.length%2===0&&w.slice(0,k).join(' ')===w.slice(k).join(' ')?w.slice(0,k).join(' '):t};
const tidy=t=>dd(t.replace(/^(?:group ?chat|chat|conversation|unread message|new message)\s*[:：]\s*/i,'').trim());
const clean=t=>t&&!/^[·•|]$/.test(t);
const lines=e=>{const l=leafEls(e).map(x=>x.textContent.trim()).filter(clean);return l.length?l:e.innerText.split('\n').map(x=>x.trim()).filter(clean)};
const hasAvatar=e=>!!e.querySelector('img,svg,[role="img"]');
function press(el){for(const t of['pointerdown','mousedown','pointerup','mouseup','click'])el.dispatchEvent(new(t[0]==='p'?PointerEvent:MouseEvent)(t,{bubbles:true,cancelable:true,view:window,button:0}))}
function listRoot(){return[...document.querySelectorAll(SEL.nav)].find(n=>LIST_LABEL.test(n.getAttribute('aria-label')||''))||null}
// Chat-list entries. Strategy A: links to /t/<id> (real ids). Strategy B: repeated clickable boxes inside the chat-list panel.
function candidates(){const root=listRoot();if(!root)return[];
  const sel='[role="link"],[role="button"],[role="listitem"],[role="row"],[role="option"],[role="gridcell"],[role="treeitem"],[tabindex]';
  let c=[...root.querySelectorAll(sel)].filter(e=>e.getAttribute('role')!=='tab'&&lines(e).length>=1);
  c=c.filter(e=>!c.some(o=>o!==e&&o.contains(e)));
  c=c.filter(e=>{const n=lines(e).length;return n<=8&&(n>=2||hasAvatar(e))});
  if(!c.length){const set=new Set();                                              // structural fallback: climb from each text to its repeated-row ancestor
    for(const lf of leafEls(root)){let x=lf,best=null;while(x&&x!==root){if(lines(x).length>8)break;const p=x.parentElement;if(p&&p.children.length>=3&&lines(x).length>=2)best=x;x=p}if(best)set.add(best)}
    c=[...set].filter(e=>![...set].some(o=>o!==e&&o.contains(e)))}
  return c}
function build(els){const out=[],cnt={};
  for(const el of els){const L=lines(el);if(!L.length)continue;L[0]=tidy(L[0]);
    const time=L.length>2&&TIME.test(L[L.length-1])?L.pop():'',prev=L.slice(1).map(dd).join(' '),a=el.matches('a[href]')?el:el.querySelector('a[href]'),real=a&&tid(a);
    let id=real||'n:'+hash(L[0]);if(!real){cnt[id]=(cnt[id]||0)+1;if(cnt[id]>1)id+='.'+cnt[id]}
    if(out.some(o=>o.id===id))continue;out.push({el,id,name:L[0],preview:prev,me:/^You:/i.test(prev),time})}
  return out.slice(0,200)}
let memo=null,memoT=0;
const items=()=>{if(memo&&Date.now()-memoT<250)return memo;const a=links();let r=a.length?build(a):[];if(!r.length)r=build(candidates());memoT=Date.now();return memo=r};
const fresh=()=>{memo=null};
function dialogText(){return[...document.querySelectorAll(SEL.dialog)].map(d=>d.innerText.trim()).find(Boolean)||''}
function state(){const p=location.pathname,onMsg=/^\/messages/.test(p);
  if(onMsg&&items().length)return 'ready';
  if(/^\/(login|checkpoint|two_step_verification|recover)/.test(p)||(document.querySelector('input[type="password"]')&&(!onMsg||document.querySelector(SEL.email))))return 'login';
  if(dialogText()||document.querySelector('input[type="password"]'))return 'action';
  if(!onMsg)return 'other';
  return Date.now()-t0>UNREADABLE_MS?'unreadable':'loading'}
const realOf={};                                                             // list id -> real /t/<id>, learned only after the pane's header confirmed that chat
const heads=main=>{const mb=rect(main);return[...main.querySelectorAll('*')].slice(0,150).filter(e=>!e.children.length&&rect(e).top<mb.top+130).map(e=>tidy(e.textContent)).filter(Boolean)};
function currentId(){const its=items(),main=document.querySelector(SEL.main),r=openId();
  if(main){const hd=heads(main),m=its.filter(x=>hd.includes(x.name));if(m.length)return(m.find(x=>realOf[x.id]===r)||m[0]).id}   // what the pane shows beats the address bar (which changes first)
  const sel=its.find(x=>x.el.matches('[aria-current],[aria-selected="true"]')||x.el.querySelector('[aria-current],[aria-selected="true"]'));if(sel)return sel.id;
  const k=r&&Object.keys(realOf).find(k=>realOf[k]===r);return k||(its.find(x=>x.id===r)||{}).id||null}
function history(){const main=document.querySelector(SEL.main),id=currentId();if(!main||!id)return[];
  const mb=rect(main),box=document.querySelector(SEL.composer),name=(items().find(x=>x.id===id)||{}).name,seen={},out=[];let quote=false;
  for(const e of leafEls(main)){if(box&&box.contains(e))continue;
    if(e.closest('[role="textbox"],button,[role="button"],[role="banner"],h1,h2,[role="heading"],[role="navigation"]'))continue;
    const text=e.innerText.trim(),r=rect(e);if(!text||!r.width||NOISE.test(text)||isStamp(text))continue;
    if(SYS.test(text)){quote=/ replied to /i.test(text);continue}if(quote){quote=false;continue}
    if(r.top<mb.top+130&&text===name)continue;
    const me=(mb.right-r.right)<(r.left-mb.left),k=(me?'m':'t')+text;seen[k]=(seen[k]||0)+1;
    out.push({id:hash(id+k+seen[k]),me,text:text.slice(0,5000)})}
  return out.slice(-200)}
function shape(n,d){if(d<0)return'…';const t=n.tagName.toLowerCase()+(n.getAttribute('role')?'['+n.getAttribute('role')+']':'')+(n.hasAttribute('tabindex')?'{ti}':'')+(n.hasAttribute('dir')?'{dir}':'')+(n.hasAttribute('aria-label')?'{L}':'')+(n.getAttribute('contenteditable')==='true'?'{ce}':'');
  const k=[...n.children];if(!k.length)return t;const p=k.slice(0,3).map(c=>shape(c,d-1));if(k.length>3)p.push('+'+(k.length-3)+' more');return t+'('+p.join(',')+')'}
function diag(){const q=s=>document.querySelectorAll(s).length,lm=['navigation','grid','main','dialog','textbox','banner','complementary','feed','list','region','tablist'],root=listRoot(),main=document.querySelector(SEL.main),its=items();
  const cnt=r=>({a:r.querySelectorAll('a[href]').length,link:r.querySelectorAll('[role="link"]').length,button:r.querySelectorAll('[role="button"]').length,listitem:r.querySelectorAll('[role="listitem"]').length,row:r.querySelectorAll('[role="row"]').length,tabindex:r.querySelectorAll('[tabindex]').length,img:r.querySelectorAll('img,svg').length,dirAuto:r.querySelectorAll('[dir="auto"]').length});
  return{ua:navigator.userAgent.replace(/\(.*?\)/,'(…)'),brands:((navigator.userAgentData&&navigator.userAgentData.brands)||[]).map(b=>b.brand+' '+b.version).join(', '),visibility:document.visibilityState,focused:document.hasFocus(),page:location.origin+location.pathname.replace(/\d{6,}/g,'<id>'),title:document.title.replace(/^\(\d+\)\s*/,'(n) ').slice(0,60),state:lastS,secondsOnPage:Math.round((Date.now()-t0)/1000),
    counts:{anchors:q('a[href]'),threadLinks:links().length,navigation:q('[role="navigation"]'),grid:q('[role="grid"]'),rows:q('[role="row"]'),main:q('[role="main"]'),textbox:q('[role="textbox"]'),editable:q('[contenteditable="true"]'),dialogs:q(SEL.dialog),password:q('input[type="password"]')},
    chatsFound:its.length,lastError:lastErr,composer:(()=>{const b=document.querySelector(SEL.composer);return b?{tag:b.tagName.toLowerCase(),role:b.getAttribute('role'),label:(b.getAttribute('aria-label')||'').slice(0,30),textLen:b.innerText.length,sendButtons:document.querySelectorAll(SEL.send).length}:null})(),aliases:Object.keys(realOf).length,openChat:currentId()?'yes':'no',sampleChat:its[0]?{textLengths:lines(its[0].el).map(t=>t.length),shape:shape(its[0].el,6)}:null,
    listPanel:root?{label:(root.getAttribute('aria-label')||'').slice(0,30),counts:cnt(root),shape:shape(root,9).slice(0,3500)}:null,
    mainPanel:main?{counts:cnt(main),shape:shape(main,8).slice(0,3500)}:null,
    dialogText:[...document.querySelectorAll(SEL.dialog)].map(d=>d.innerText.trim().slice(0,100)),
    outline:[...document.querySelectorAll(lm.map(r=>`[role="${r}"]`).join(','))].slice(0,40).map(e=>({tag:e.tagName.toLowerCase(),role:e.getAttribute('role'),label:(e.getAttribute('aria-label')||'').replace(/ with .*$/i,' with …').slice(0,40)}))}}
let lastS='',lastT='',lastH='';
// A chat switch is not instant: for a moment Facebook shows the NEW chat's header over the OLD chat's messages. Filing that under the new
// chat is the "messages jump into the wrong chat" bug. So after a switch, report history only once ~0.7s has passed AND it differs from
// what the chat we just left was showing. (shortcut: two chats with identical windows get delayed 3s, then accepted.)
let tag='',tagT=0,leftFp='',lastFp='';
function safeHistory(){const id=currentId();if(!id)return null;const h=history(),fp=h.map(m=>(m.me?1:0)+m.text).join('\n');
  if(id!==tag){leftFp=lastFp;tag=id;tagT=Date.now();setTimeout(sched,750)}
  lastFp=fp;const age=Date.now()-tagT;
  if(age<700||(age<3000&&fp&&fp===leftFp))return null;
  return{id,h}}
function poke(){if(document.readyState==='loading')return;fresh();const st=state();if(st!==lastS){lastS=st;emit({type:'state',state:st,hint:st==='action'?dialogText().slice(0,120):''});emit({type:'diag',diag:JSON.stringify(diag())})}
  if(st!=='ready')return;
  const t=items().map(({el,...r})=>r),tk=JSON.stringify(t);if(tk!==lastT){lastT=tk;emit({type:'threads',threads:t})}
  const sh=safeHistory();if(sh){const hk=sh.id+JSON.stringify(sh.h);if(hk!==lastH){lastH=hk;emit({type:'history',tid:sh.id,messages:sh.h})}}}
let tm=0,lastRun=0;const sched=()=>{if(tm)return;tm=setTimeout(()=>{tm=0;lastRun=Date.now();poke()},Math.max(350,1200-(Date.now()-lastRun)))};
window.addEventListener('DOMContentLoaded',()=>{new MutationObserver(sched).observe(document.documentElement,{subtree:true,childList:true,characterData:true});setInterval(poke,TEST?1000:4000);poke()});
let failOpen={id:'',t:0},lastErr='';
const scroller=()=>{const main=document.querySelector(SEL.main);if(!main)return null;
  return[main,...main.querySelectorAll('*')].filter(e=>{const o=getComputedStyle(e).overflowY;return(o==='auto'||o==='scroll')&&e.scrollHeight>e.clientHeight+20}).sort((a,b)=>b.clientHeight-a.clientHeight)[0]||null};
function sendHistory(older){const sh=safeHistory();if(!sh)return;lastH=sh.id+JSON.stringify(sh.h);emit({type:'history',tid:sh.id,messages:sh.h,older:!!older})}
// Facebook only keeps the messages near the scroll position in the page. Scroll up in steps, reporting each window; the app stitches them together.
async function loadOlder(id){await openThread(id);const sc=scroller();if(!sc){emit({type:'older',tid:id});return}                       // nothing scrolls = the whole chat is already on screen
  for(let i=0,stuck=0;i<8&&stuck<2;i++){const h=sc.scrollHeight;sc.scrollTop=0;await sleep(1100);fresh();sendHistory(true);stuck=sc.scrollHeight===h?stuck+1:0}
  sc.scrollTop=sc.scrollHeight;await sleep(900);fresh();sendHistory(false);emit({type:'older',tid:id})}
async function openThread(id){if(!/^[\w.:-]{1,100}$/.test(String(id)))throw new Error('bad conversation id');fresh();
  if(failOpen.id===id&&Date.now()-failOpen.t<8000)throw new Error(lastErr||'could not open conversation');
  let it=items().find(x=>x.id===id);
  if(!it){const root=listRoot();if(root){const sc=[root,...root.querySelectorAll('*')].find(x=>x.scrollHeight>x.clientHeight+20&&getComputedStyle(x).overflowY!=='visible');if(sc)sc.scrollTop=0;await sleep(700);fresh();it=items().find(x=>x.id===id)}}
  if(!it)throw new Error('that chat is not currently listed - scroll to it in the Facebook window once');
  if(currentId()===id&&document.querySelector(SEL.composer))return;
  const ok=()=>currentId()===id&&document.querySelector(SEL.composer)&&(!realOf[id]||!openId()||openId()===realOf[id]);
  press(it.el);
  if(!await wait(ok,3000)){fresh();const again=items().find(x=>x.id===id);if(again)again.el.click();
    if(!await wait(ok,2500)){failOpen={id,t:Date.now()};throw new Error('could not open the right conversation (locked, or Facebook showed another one)')}}
  if(openId())realOf[id]=openId();
  await sleep(500)}
const key=(box,t,shift)=>box.dispatchEvent(new KeyboardEvent(t,{key:'Enter',code:'Enter',keyCode:13,which:13,shiftKey:!!shift,bubbles:true,cancelable:true}));
const input=o=>ipcRenderer.invoke('msgr:input',o);                          // trusted keyboard input performed by the main process
async function compose(text){const box=await wait(()=>document.querySelector(SEL.composer),6000);if(!box)throw new Error('message box not found on the page');
  box.focus();await input({op:'focus'});document.execCommand('selectAll');document.execCommand('delete');
  const lines=text.split('\n');
  const len=()=>box.innerText.replace(/\u200b/g,'').length;
  for(let i=0;i<lines.length;i++){
    if(i){document.execCommand('insertLineBreak');await sleep(80)}
    if(!lines[i])continue;
    const before=len(),sent=await input({op:'text',text:lines[i]});                  // wait until the text has actually landed before the next step
    if(!sent||!await wait(()=>len()>before,1500))document.execCommand('insertText',false,lines[i])}
  await sleep(250);
  const empty=()=>!box.isConnected||!box.innerText.replace(/\u200b/g,'').trim();
  if(empty())throw new Error('could not type into the message box');
  await input({op:'enter'});
  if(!await wait(empty,3000)){key(box,'keydown');key(box,'keypress');key(box,'keyup');
    if(!await wait(empty,2500)){const b=document.querySelector(SEL.send);if(b)b.click();
      if(!await wait(empty,2500))throw new Error('Facebook did not accept the message (text typed but Enter/Send had no effect)')}}}
let q=Promise.resolve(),lastSend=0;
async function run(c){if(!c||typeof c.type!=='string')return;fresh();
  if(c.type==='goto'){if(!/^\/messages/.test(location.pathname))location.assign('/messages/');return}
  if(c.type==='diag')return emit({type:'diag',diag:JSON.stringify(diag())});
  if(c.type==='older')return loadOlder(c.tid);
  if(c.type==='list'){lastT='';return poke()}
  if(c.type==='open'){await openThread(c.tid);lastH='';return poke()}
  if(c.type==='send'){if(typeof c.text!=='string'||!c.text.trim()||c.text.length>5000)throw new Error('invalid message');
    const gap=1200-(Date.now()-lastSend);if(gap>0)await sleep(gap);await openThread(c.tid);if(currentId()!==c.tid)throw new Error('the open chat changed, nothing was sent');await compose(c.text);lastSend=Date.now();
    emit({type:'sent',ref:c.ref,tid:c.tid});lastH='';sched()}}
ipcRenderer.on('msgr:cmd',(_e,c)=>{q=q.then(()=>run(c)).catch(e=>{lastErr=String(e&&e.message||e);emit({type:'error',ref:c&&c.ref,tid:c&&c.tid,error:lastErr});emit({type:'diag',diag:JSON.stringify(diag())})})});
}
