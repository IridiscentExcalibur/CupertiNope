// Settings and local chats survive a reload.
const{app,BrowserWindow}=require('electron'),path=require('path');
app.whenReady().then(async()=>{const w=new BrowserWindow({show:false}),f=path.join(__dirname,'..','renderer','index.html'),R=s=>w.webContents.executeJavaScript(s),load=()=>w.loadFile(f,{query:{demo:'1'}});
 await load();await R("localStorage.clear();saved='';S.cs[0].name='Zed';S.set.snd=0;save();1");await load();
 const ok=await R("S.cs[0].name=='Zed'&&S.set.snd==0");await R("localStorage.clear();saved=JSON.stringify(0);save=()=>{};1");console.log((ok?'PASS':'FAIL')+' state survives reload');app.exit(ok?0:1)});
