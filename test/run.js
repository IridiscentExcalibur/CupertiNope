const{app,BrowserWindow}=require('electron'),http=require('http'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(__dirname,'mock.html'));
let mode='normal';let hits=0;const srv=http.createServer((q,r)=>{if(q.url.startsWith('/__fail')){q.socket.destroy();return}if(q.url.startsWith('/messages'))hits++;r.setHeader('content-type','text/html');r.end(String(html).replace('/*MODE*/','window.__MODE='+JSON.stringify(mode)+';'))});const listening=new Promise(r=>srv.listen(18765,r));
process.env.MSGR_URL='http://localhost:18765/messages/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let P=0,F=0;
const ok=(n,c,x='')=>{c?P++:F++;console.log((c?'PASS ':'FAIL ')+n+(c?'':'  -> '+x))};
const until=async(f,ms=9000)=>{const t=Date.now();while(Date.now()-t<ms){try{const v=await f();if(v)return v}catch(e){}await sleep(150)}return null};
process.on('unhandledRejection',e=>console.log('UNHANDLED',e&&e.message));
app.whenReady().then(async()=>{
 await listening;
 await require('electron').session.fromPartition('persist:messenger').clearStorageData();await require('electron').session.defaultSession.clearStorageData();
 const main=new BrowserWindow({width:1100,height:700,show:true,webPreferences:{contextIsolation:true,preload:path.join(root,'preload.js')}});
 const M=require(path.join(root,'messenger.js'));M.init(()=>main);
 await main.loadFile(path.join(root,'renderer','index.html'));
 const R=s=>main.webContents.executeJavaScript(s),H=s=>M.win().webContents.executeJavaScript(s);
 const txt=m=>`dec(${m}.html)`;
 ok('no fake contacts or bots at startup',await R("S.cs.length==0&&!S.cs.some(c=>c.name=='Darla')"));
 ok('empty list explains what to do (login)',await until(async()=>(await R("$('#list').innerText")).includes('Log in to Facebook')));
 ok('login window appears when logged out',await until(()=>M.win().isVisible()));
 ok('renderer sees state=login',await until(async()=>(await R('S.mg.st'))=='login'));
 if(process.env.SHOT){await sleep(800);fs.writeFileSync(process.env.SHOT+'a.png',(await main.webContents.capturePage()).toPNG())}
 await H("document.getElementById('loginbtn').click()");
 ok('login window hides after login',await until(()=>!M.win().isVisible()));
 ok('renderer sees state=ready',await until(async()=>(await R('S.mg.st'))=='ready'));
 ok('conversations created from the thread list',await until(async()=>(await R("S.cs.filter(c=>c.msgr).map(c=>c.name).sort().join()"))=='Alice Mock,Bob Mock'));
 ok('preview placeholder shown before opening',await R("!!mc('100').msgs.find(m=>m.prev)"));
 await R("op(mc('100').id)");
 const hist="mc('100').msgs.filter(m=>m.t=='text'&&!m.prev).map(m=>(m.me?'>':'<')+dec(m.html)).join('|')";
 ok('history loads on open (directions correct)',await until(async()=>(await R(hist))=='<Hey, are you free later?|>Yes, after 5|<Great, see you then'),await R(hist));
 ok('placeholder replaced; date separator not imported',await R("!mc('100').msgs.some(m=>m.prev)&&!mc('100').msgs.some(m=>dec(m.html||'').includes('Today 10:21'))"));
 await R("$('#in').textContent='hello from the app';inp();send();1");
 ok('message reaches the Facebook page',await until(async()=>(await H('window.__sent')).includes('hello from the app')),JSON.stringify(await H('window.__sent')));
 ok('delivery state becomes Sent',await until(async()=>(await R("(mc('100').msgs.find(m=>dec(m.html)=='hello from the app')||{}).st"))=='s'));
 await sleep(1500);
 const cnt=await R("mc('100').msgs.filter(m=>dec(m.html)=='hello from the app').length");
 ok('no duplicate after the page echoes it back',cnt==1,cnt);
 ok('local message linked to remote id',await R("!!mc('100').msgs.find(m=>dec(m.html)=='hello from the app').mid"));
 await R("$('#in').innerHTML='line one<div>line two</div>';inp();send();1");
 ok('multi-line message keeps its line break',await until(async()=>(await H('window.__sent')).includes('line one\nline two')),JSON.stringify(await H('window.__sent')));
 await sleep(1800);
 {const n=await R("mc('100').msgs.filter(m=>m.t=='text'&&dec(m.html).includes('line two')).length");ok('multi-line message not duplicated by history echo',n==1,n)}
 await H("window.__incoming('100','ping from alice')");
 ok('incoming message in the open chat appears',await until(async()=>await R("mc('100').msgs.some(m=>!m.me&&dec(m.html)=='ping from alice')")));
 await H("window.__incoming('101','new in bob')");
 ok('incoming in another chat -> unread + preview',await until(async()=>await R("mc('101').unread==1&&mc('101').msgs.some(m=>m.prev&&dec(m.html)=='new in bob')")));
 await R("op(mc('101').id)");
 ok('opening it merges real history without duplicates',await until(async()=>await R("mc('101').msgs.filter(m=>dec(m.html)=='new in bob').length==1&&!mc('101').msgs.some(m=>m.prev)")));
 await R("op(mc('100').id);mine({t:'cash',amt:'5'});1");
 ok('unsupported message type is refused, not faked',await R("mc('100').msgs.some(m=>m.t=='sys'&&/Only text/.test(m.tx))&&!mc('100').msgs.some(m=>m.t=='cash')"));
 await H("window.__breakBox()");
 const t0=Date.now();
 await R("$('#in').textContent='will fail';inp();send();1");
 ok('failed send is flagged with a reason',await until(async()=>(await R("(mc('100').msgs.find(m=>dec(m.html||'')=='will fail')||{}).st"))=='f',14000),await R("JSON.stringify(mc('100').msgs.slice(-2))"));
 console.log('   (failure surfaced after '+Math.round((Date.now()-t0)/100)/10+'s)');
 ok('UI shows "Not delivered"',await R("document.querySelector('#msgs').innerText.includes('Not delivered')"));
 ok('the failure reason is shown, not hidden',await R("/Not delivered — \\S/.test(document.querySelector('#msgs').innerText)"),await R("document.querySelector('#msgs').innerText.slice(-120)"));
 const r=await R("(()=>{try{const m=mc('100').msgs.find(m=>dec(m.html||'')=='will fail');mcm({preventDefault(){},clientX:5,clientY:5},m.id);return $('#pop').innerText.includes('Try Again')||$('#pop').innerText}catch(e){return 'ERR '+e.message}})()");
 ok('Try Again offered on the failed message',r===true,String(r));
 // --- privacy: diagnostics must not contain chat text or names
 await R("op(mc('100').id);MS_=0;window.msgr.diag();1");await sleep(1500);
 {const d=await R("S.mg.diag||''");ok('diagnostics collected',d.includes('threadLinks')&&d.includes('"state": "ready"')||d.includes('"state":"ready"'),d.slice(0,200));
  {const j=JSON.parse(d),m=j.main||{};ok('hang diagnostics: console errors, failed requests and denied permissions are recorded',!!j.main&&m.con.some(x=>/mock boom/.test(x))&&m.fail.some(x=>/ERR_/.test(x))&&m.perm.includes('notifications'),JSON.stringify(m).slice(0,300));
  ok('diagnostics report browser brands / visibility',typeof j.brands==='string'&&typeof j.visibility==='string',JSON.stringify([j.brands,j.visibility]))}
 ok('permission policy: harmless allowed, camera/mic/notifications denied',M.permOk('clipboard-sanitized-write')&&M.permOk('storage-access')&&M.permOk('fullscreen')&&!M.permOk('notifications')&&!M.permOk('media')&&!M.permOk('geolocation'));
 {const h0=hits;await R("window.msgr.reload();1");ok('Reload reloads the Facebook page',await until(()=>hits>h0,6000))}
 ok('diagnostics contain no message text or names',!/Hey, are you free|Alice Mock|Bob Mock|hello from the app/.test(d),d.slice(0,300))}
 // --- other page layouts / blockers
 mode='abs';await M.win().loadURL('http://localhost:18765/messages/');
 ok('alternate layout: absolute /e2ee/ links + leaf spans parsed',await until(async()=>await R("(()=>{const c=mc('200');return !!c&&c.name=='Carol Abs'&&c.msgs.some(m=>dec(m.html)=='Absolute link hello')})()")));
 await R("op(mc('200').id)");
 ok('alternate layout: history opens by the right id',await until(async()=>await R("mc('200').hist==1&&mc('200').msgs.some(m=>!m.me&&dec(m.html)=='Absolute link hello'&&!m.prev)")));
 mode='noanchor';await M.win().loadURL('http://localhost:18765/messages/');
 ok('no-link layout (as seen on real Facebook): chats found by structure',await until(async()=>(await R("S.cs.filter(c=>c.tid&&c.tid.startsWith('n:')).map(c=>c.name).sort().join()"))=='Dana Nolink,Eli Nolink,Long Larry,Weekend Crew'),await R("S.cs.map(c=>c.name).join()"));
 ok('tabs / "Message requests" are not turned into chats',await R("!S.cs.some(c=>['Unread','Message requests'].includes(c.name))"));
 ok('chat preview + direction parsed from the list',await R("(()=>{const c=S.cs.find(c=>c.name=='Dana Nolink');return c.msgs.some(m=>m.prev&&m.me==1&&dec(m.html)=='ten again')})()"));
 await R("op(S.cs.find(c=>c.name=='Dana Nolink').id)");
 ok('history: real messages kept; date separators, "replied to" labels, quoted originals, reaction/photo lines dropped',await until(async()=>(await R("S.cs.find(c=>c.name=='Dana Nolink').msgs.filter(m=>m.t=='text'&&!m.prev).map(m=>(m.me?'>':'<')+dec(m.html)).join('|')"))=='<Hi from Dana|>Hello Dana|<Lunch tomorrow?|<5 pm|>10|<Saturday works|<Yes after five|>ten again'),await R("S.cs.find(c=>c.name=='Dana Nolink').msgs.map(m=>dec(m.html||'')).join('|')"));
 await R("$('#in').textContent='sent without links';inp();send();1");
 ok('no-link layout: sending works through the message box',await until(async()=>(await H('window.__sent')).includes('sent without links')),JSON.stringify(await H('window.__sent')));
 // --- long chat: Facebook keeps only a window of it in the page
 const exp=[];for(let i=1;i<=60;i++)exp.push((i%3==0?'>':'<')+(i%7==0?'ok':'msg '+i));
 const larry="S.cs.find(c=>c.name=='Long Larry').msgs.filter(m=>m.t=='text'&&!m.prev).map(m=>(m.me?'>':'<')+dec(m.html)).join('|')";
 await R("op(S.cs.find(c=>c.name=='Long Larry').id)");
 ok('long chat: first load gives the recent window only',await until(async()=>{const n=(await R(larry)).split('|').length;return n>=15&&n<45}),await R(larry));
 await R("$('#msgs').scrollTop=0;1");      // the user scrolls to the top of the chat IN THE APP
 ok('long chat: scrolling to the top in the app loads ALL 60 messages, in order, none missing or duplicated',await until(async()=>(await R(larry))==exp.join('|'),30000),(await R(larry)).split('|').length+' msgs: '+(await R(larry)).slice(0,120));
 await H("document.getElementById('sc').scrollTop=0");await sleep(3500);
 ok('long chat: scrolling the Facebook pane by hand loses nothing and adds nothing',(await R(larry))==exp.join('|'),(await R(larry)).split('|').length);
 await H("document.getElementById('sc').scrollTop=1e6");await sleep(2500);await H("window.__incomingLong('fresh one')");
 ok('long chat: a new message is added once, at the end',await until(async()=>(await R(larry))==exp.join('|')+'|<fresh one'),(await R(larry)).split('|').slice(-3).join('|'));
 // a send must never land in another chat: Facebook "does not switch" -> error, nothing typed anywhere
 await H("window.__freeze=1");
 await R("op(S.cs.find(c=>c.name=='Eli Nolink').id);$('#in').textContent='must not leak';inp();send();1");
 ok('if Facebook shows another chat, the send fails instead of going there',await until(async()=>(await R("(S.cs.find(c=>c.name=='Eli Nolink').msgs.find(m=>dec(m.html||'')=='must not leak')||{}).st"))=='f',14000));
 ok('nothing leaked into the open chat',!(await H('window.__sent')).includes('must not leak'));
 await H("window.__freeze=0");await sleep(9000);await R("window.msgr.open(S.cs.find(c=>c.name=='Eli Nolink').tid);1");
 ok('switching chats keeps histories separate',await until(async()=>(await R("(()=>{const e=S.cs.find(c=>c.name=='Eli Nolink'),d=S.cs.find(c=>c.name=='Dana Nolink');return e.hist==1&&e.msgs.some(m=>dec(m.html||'')=='Eli here'&&!m.prev)&&!e.msgs.some(m=>/Dana|Hello|Lunch|sent without/.test(dec(m.html||'')))&&!d.msgs.some(m=>dec(m.html||'')=='Eli here'&&!m.prev)})()"))));
 ok('address bar changed like real Facebook (/messages/t/<id>/)',(await H('location.pathname'))=='/messages/t/9002/',await H('location.pathname'));
 await H("document.querySelector('[data-k=n2]').remove()");
 await R("window.msgr.open(S.cs.find(c=>c.name=='Eli Nolink').tid);1");
 ok('a chat missing from the list gives a clear reason',await until(async()=>await R("S.cs.find(c=>c.name=='Eli Nolink').msgs.some(m=>m.t=='sys'&&/not currently listed/.test(m.tx))"),12000),await R("JSON.stringify(S.cs.find(c=>c.name=='Eli Nolink').msgs.filter(m=>m.t=='sys').map(m=>m.tx))"));
 mode='pin';await M.win().loadURL('http://localhost:18765/messages/');
 ok('PIN prompt -> state=action and window shown',await until(async()=>(await R('S.mg.st'))=='action'&&M.win().isVisible()));
 ok('hint from Facebook is passed through',(await R('S.mg.hint')).includes('PIN'),await R('S.mg.hint'));
 await R("S.cs=[];rL();1");
 ok('status card tells the user what Facebook wants',(await R("$('#list').innerText")).includes('needs a step'),await R("$('#list').innerText"));
 M.win().hide();mode='broken';await M.win().loadURL('http://localhost:18765/messages/');
 ok('unreadable page -> state=unreadable and window shown',await until(async()=>(await R('S.mg.st'))=='unreadable'&&M.win().isVisible(),12000));
 ok('status card explains it is unreadable',(await R("$('#list').innerText")).includes('can’t read'),await R("$('#list').innerText"));
 await R("mdiag();1");
 ok('Details dialog shows diagnostics (threadLinks 0, state unreadable)',await until(async()=>{const t=await R("($('#modal').style.display=='grid'&&$('#dg'))?$('#dg').value:''");return t.includes('"threadLinks": 0')&&t.includes('unreadable')}),await R("($('#dg')||{}).value"));
 if(process.env.SHOT){await sleep(600);fs.writeFileSync(process.env.SHOT+'b.png',(await main.webContents.capturePage()).toPNG())}
 await R("$('#modal').style.display='none';1");
 // --- after login Facebook lands on Home: go to Messages ONCE, then never fight the user
 await H("localStorage.clear()");mode='home';await M.win().loadURL('http://localhost:18765/messages/');
 ok('home flow: login window shown',await until(async()=>M.win().isVisible()&&(await R('S.mg.st'))=='login'));
 await H("document.getElementById('loginbtn').click()");
 ok('after login (lands on Home) the app opens Messages by itself',await until(async()=>(await H('location.pathname'))=='/messages/'&&(await R('S.mg.st'))=='ready',12000),await H('location.pathname'));
 await H("location.assign('/')");await sleep(6000);
 ok('browsing to Home is NOT forced back to Messages',(await H('location.pathname'))=='/',await H('location.pathname'));
 await H("location.href='https://evil.example/'");await sleep(1200);
 ok('navigation away from facebook.com is blocked',M.win().webContents.getURL().startsWith('http://localhost'),M.win().webContents.getURL());
 M.win().show();M.win().close();await sleep(300);
 ok('closing the login window hides it (not destroyed)',!M.win().isDestroyed()&&!M.win().isVisible());
 ok('main window has no Node access; bridge exposes only 10 calls',await R("typeof require=='undefined'&&typeof process=='undefined'&&Object.keys(window.msgr).sort().join()=='diag,link,login,older,onEvent,open,refresh,reload,send,status'"));
 if(process.env.SHOT){await R("$('#msgs').scrollTop=1e5;1");await sleep(1500);fs.writeFileSync(process.env.SHOT+'1.png',(await main.webContents.capturePage()).toPNG());await R('stg();1');await sleep(900);fs.writeFileSync(process.env.SHOT+'2.png',(await main.webContents.capturePage()).toPNG())}
 console.log(`\n${P} passed, ${F} failed`);app.exit(F?1:0)});
