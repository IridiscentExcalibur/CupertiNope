// The Facebook window must never appear before the Messages window is visible.
const{app,BrowserWindow,session}=require('electron'),http=require('http'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(__dirname,'mock.html'));
const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(String(html).replace('/*MODE*/',''))});
process.env.MSGR_URL='http://localhost:18766/messages/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let F=0;const ok=(n,c)=>{if(!c)F++;console.log((c?'PASS ':'FAIL ')+n)};
app.whenReady().then(async()=>{await new Promise(r=>srv.listen(18766,r));await session.fromPartition('persist:messenger').clearStorageData();
 const m=new BrowserWindow({show:false,width:600,height:400});await m.loadURL('about:blank');
 const M=require(path.join(root,'messenger.js'));M.init(()=>m);
 await sleep(3500);ok('Facebook window stays hidden while Messages is not on screen',!M.win().isVisible());
 m.show();let t=Date.now();while(!M.win().isVisible()&&Date.now()-t<4000)await sleep(100);
 ok('Facebook window appears (when it needs you) once Messages is shown',M.win().isVisible());
 app.exit(F?1:0)});
