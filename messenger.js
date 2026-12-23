'use strict';
const {BrowserWindow,ipcMain,session,app,shell}=require('electron'),path=require('path');
const URL_=process.env.MSGR_URL||'https://www.facebook.com/messages/';   // messenger.com was retired Apr 2026 and redirects here
const TEST=/^http:\/\/localhost[:/]/.test(process.env.MSGR_URL||'');
const okUrl=u=>{try{const h=new URL(u);return(h.protocol==='https:'&&/(^|\.)(facebook|messenger)\.com$/.test(h.hostname))||(TEST&&h.hostname==='localhost')}catch{return false}};
// Permissions: refuse only what a chat page never needs. Blocking *everything* can stall Facebook's own start-up checks.
const DENY=new Set(['media','geolocation','notifications','midi','midiSysex','display-capture','idle-detection','openExternal','hid','serial','usb','bluetooth']);
exports.permOk=n=>!DENY.has(n);
const s=(v,n)=>typeof v==='string'?v.slice(0,n):'',arr=(v,n)=>Array.isArray(v)?v.slice(0,n):[];
const safeUrl=u=>{try{const x=new URL(u);return(x.origin+x.pathname).replace(/\d{6,}/g,'<id>').slice(0,90)}catch{return String(u).slice(0,40)}};
const net={perm:[],nav:[],fail:[],http:[],con:[],proc:[]},push=(a,v,n=15)=>{a.push(v);if(a.length>n)a.shift()};
function clean(p){if(!p||typeof p!=='object')return null;switch(p.type){
  case'state':return{type:'state',state:['login','ready','loading','other','action','unreadable'].includes(p.state)?p.state:'loading',hint:s(p.hint,200)};
  case'diag':return{type:'diag',diag:s(p.diag,20000)};
  case'threads':return{type:'threads',threads:arr(p.threads,200).map(t=>({id:s(t.id,100),name:s(t.name,200),preview:s(t.preview,500),me:!!t.me,time:s(t.time,40)}))};
  case'history':return{type:'history',tid:s(p.tid,100),older:!!p.older,messages:arr(p.messages,250).map(m=>({id:s(m.id,60),me:!!m.me,text:s(m.text,5000)}))};
  case'older':return{type:'older',tid:s(p.tid,100)};
  case'sent':case'error':return{type:p.type,ref:s(p.ref,60),tid:s(p.tid,100),error:s(p.error,300)};
  default:return null}}
let win=null,state='loading',quitting=false,sawLogin=false,pendingShow=false,t0=Date.now();
const NEED=['login','action','unreadable'];
exports.win=()=>win;
exports.init=getMain=>{
  app.on('before-quit',()=>{quitting=true});
  const ses=session.fromPartition('persist:messenger');                      // cookies/login persist here
  ses.setPermissionRequestHandler((_w,p,cb)=>{if(DENY.has(p))push(net.perm,p);cb(!DENY.has(p))});
  ses.setPermissionCheckHandler((_w,p)=>!DENY.has(p));
  const hosts=['*://*.facebook.com/*','*://*.fbcdn.net/*','*://*.messenger.com/*'].concat(TEST?['*://localhost/*']:[]);
  ses.webRequest.onErrorOccurred({urls:hosts},d=>push(net.fail,d.error+' '+safeUrl(d.url),20));
  ses.webRequest.onCompleted({urls:hosts},d=>{if(d.statusCode>=400)push(net.http,d.statusCode+' '+safeUrl(d.url),20)});
  win=new BrowserWindow({width:520,height:780,show:false,title:'Facebook — complete any step shown, then your chats will appear in Messages',autoHideMenuBar:true,
    webPreferences:{partition:'persist:messenger',preload:path.join(__dirname,'messenger-preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,
      backgroundThrottling:false,additionalArguments:TEST?['--msgr-test']:[]}});
  const wc=win.webContents;wc.setAudioMuted(true);
  wc.setUserAgent(wc.getUserAgent().replace(/\sElectron\/\S+/,'').replace(/\smessages\/\S+/i,''));
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  const guard=(e,u)=>{if(!okUrl(u)){e.preventDefault();push(net.nav,'blocked '+safeUrl(u))}};wc.on('will-navigate',guard);wc.on('will-redirect',guard);
  wc.on('console-message',(_e,level,msg,_l,src)=>{if(level>=3)push(net.con,safeUrl(src)+': '+String(msg).replace(/\d{6,}/g,'#').slice(0,140),12)});
  wc.on('did-fail-load',(_e,code,desc,url,main)=>{if(main)push(net.proc,'load-failed '+code+' '+desc+' '+safeUrl(url))});
  wc.on('render-process-gone',(_e,d)=>push(net.proc,'renderer-gone '+d.reason));wc.on('unresponsive',()=>push(net.proc,'unresponsive'));wc.on('responsive',()=>push(net.proc,'responsive again'));
  win.on('close',e=>{if(!quitting){e.preventDefault();win.hide()}});            // keep it alive; just hide
  // The Facebook window may only appear once the Messages window is on screen (never on its own, never first).
  const showFb=()=>{const m=getMain();if(m&&!m.isDestroyed()&&m.isVisible())win.show();else pendingShow=true};
  const m0=getMain();if(m0)m0.on('show',()=>{if(pendingShow&&NEED.includes(state)){pendingShow=false;win.show()}});
  const to=()=>{const m=getMain();if(m&&!m.isDestroyed())return m.webContents};
  ipcMain.on('msgr:event',(e,raw)=>{if(!win||e.sender!==wc)return;const p=clean(raw);if(!p)return;
    if(p.type==='state'){state=p.state;
      if(state==='login'||state==='action')sawLogin=true;
      if(NEED.includes(state)){showFb()}else if(state==='ready'){pendingShow=false;if(win.isVisible())win.hide()}
      // Facebook lands on the home page right after login: send it to Messages ONCE. Never again, so you can browse freely.
      if(state==='other'&&sawLogin){sawLogin=false;wc.send('msgr:cmd',{type:'goto'})}}
    if(p.type==='diag'){try{const d=JSON.parse(p.diag);d.main={loading:wc.isLoading(),url:safeUrl(wc.getURL()),windowVisible:win.isVisible(),minutesAlive:Math.round((Date.now()-t0)/6e4),...net};p.diag=JSON.stringify(d).slice(0,20000)}catch(_e){}}
    const t=to();if(t)t.send('msgr:event',p)});
  const fromMain=e=>{const m=getMain();return!!m&&e.sender===m.webContents};
  ipcMain.handle('msgr:cmd',(e,c)=>{if(!fromMain(e)||!c||!['send','open','list','diag','older'].includes(c.type))return false;
    wc.send('msgr:cmd',{type:c.type,tid:s(c.tid,100),text:s(c.text,5000),ref:s(c.ref,60)});return true});
  ipcMain.handle('msgr:input',(e,c)=>{if(!win||e.sender!==wc||!c)return false;                     // trusted keyboard input for the hidden page only
    switch(c.op){case'focus':wc.focus();return true;
      case'text':if(typeof c.text!=='string'||c.text.length>5000)return false;wc.insertText(c.text);return true;
      case'enter':case'shiftEnter':{const m=c.op==='shiftEnter'?['shift']:[];wc.sendInputEvent({type:'keyDown',keyCode:'Enter',modifiers:m});wc.sendInputEvent({type:'char',keyCode:'\r',modifiers:m});wc.sendInputEvent({type:'keyUp',keyCode:'Enter',modifiers:m});return true}
      default:return false}});
  ipcMain.handle('msgr:login',e=>{if(!fromMain(e))return false;win.show();return true});
  ipcMain.handle('msgr:reload',e=>{if(!fromMain(e))return false;t0=Date.now();wc.reloadIgnoringCache();return true});
  ipcMain.handle('msgr:link',(e,u)=>{if(!fromMain(e)||!/^https?:\/\//i.test(u))return false;shell.openExternal(u);return true});
  ipcMain.handle('msgr:status',e=>fromMain(e)?state:'loading');
  win.loadURL(URL_);
};
