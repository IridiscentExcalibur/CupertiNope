// Reproduces: open chat 1, then immediately chat 2 -> chat 1's messages must never be filed under chat 2 (or the reverse).
const{app,BrowserWindow,session}=require('electron'),http=require('http'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(__dirname,'mock.html'));
const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(String(html).replace('/*MODE*/','window.__MODE="noanchor";'))});
process.env.MSGR_URL='http://localhost:18767/messages/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let F=0;const ok=(n,c,x='')=>{if(!c)F++;console.log((c?'PASS ':'FAIL ')+n+(c?'':'  -> '+x))};
const until=async(f,ms=9000)=>{const t=Date.now();while(Date.now()-t<ms){try{const v=await f();if(v)return v}catch(e){}await sleep(150)}return null};
app.whenReady().then(async()=>{await new Promise(r=>srv.listen(18767,r));await session.fromPartition('persist:messenger').clearStorageData();
 const main=new BrowserWindow({width:1100,height:700,show:true,webPreferences:{contextIsolation:true,preload:path.join(root,'preload.js')}});
 const M=require(path.join(root,'messenger.js'));M.init(()=>main);await main.loadFile(path.join(root,'renderer','index.html'));
 const R=s=>main.webContents.executeJavaScript(s),H=s=>M.win().webContents.executeJavaScript(s);
 await until(()=>M.win().isVisible());await H("document.getElementById('loginbtn').click()");
 await until(async()=>(await R("S.cs.filter(c=>c.tid&&c.tid.startsWith('n:')).length"))>=3);
 await H("window.__stale=1");
 // sample every 40ms: any message that belongs to the OTHER chat is a violation
 await R(`window.__v=[];const DANA=['Hi from Dana','Hello Dana','Lunch tomorrow?','5 pm','Saturday works','Yes after five','ten again'],ELI=['Eli here'];
  setInterval(()=>{const g=n=>S.cs.find(c=>c.name==n),tx=c=>c.msgs.filter(m=>m.t=='text').map(m=>dec(m.html));
   tx(g('Eli Nolink')).forEach(t=>{if(DANA.includes(t))window.__v.push('Dana text in Eli: '+t)});tx(g('Dana Nolink')).forEach(t=>{if(ELI.includes(t))window.__v.push('Eli text in Dana: '+t)});tx(g('Long Larry')).forEach(t=>{if(DANA.includes(t)||ELI.includes(t))window.__v.push('leak into Larry: '+t)})},40);1`);
 const id=n=>`S.cs.find(c=>c.name=='${n}').id`;
 await R(`op(${id('Dana Nolink')});op(${id('Eli Nolink')});1`);                      // O(c1) then X O(c2)
 await sleep(7000);
 await R(`op(${id('Dana Nolink')});1`);await sleep(6000);
 await R(`op(${id('Eli Nolink')});op(${id('Dana Nolink')});op(${id('Eli Nolink')});1`);  // rapid triple switch
 await sleep(8000);
 const v=await R('window.__v');
 ok('no message ever filed under the wrong chat during quick switches',v.length==0,JSON.stringify([...new Set(v)]).slice(0,300));
 ok('each chat still gets its own history',await R("S.cs.find(c=>c.name=='Dana Nolink').msgs.some(m=>dec(m.html||'')=='Hi from Dana')&&S.cs.find(c=>c.name=='Eli Nolink').msgs.some(m=>dec(m.html||'')=='Eli here'&&!m.prev)"));
 app.exit(F?1:0)});
