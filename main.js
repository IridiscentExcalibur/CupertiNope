const{app,BrowserWindow,nativeTheme,Menu}=require('electron'),path=require('path'),fs=require('fs');
Menu.setApplicationMenu(null);
// The Facebook window is hidden most of the time: stop Windows/Chromium from freezing it as "occluded" or "background".
for(const f of['disable-renderer-backgrounding','disable-background-timer-throttling','disable-backgrounding-occluded-windows'])app.commandLine.appendSwitch(f);
app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');
const log=m=>{if(process.env.MSGR_TEST_LOG)try{fs.appendFileSync(process.env.MSGR_TEST_LOG,m+'\n')}catch(e){}};
const dark=()=>nativeTheme.shouldUseDarkColors,
bg=()=>dark()?'#17171a':'#fbfbfd',
ov=()=>({color:'#00000000',symbolColor:dark()?'#ffffff':'#1c1c1e',height:44});
let main=null;
if(!app.requestSingleInstanceLock()){log('second-instance-exit');app.quit()}         // only ever one copy: it shares one saved Facebook login
else{
  app.on('second-instance',()=>{log('second-instance');if(main&&!main.isDestroyed()){if(main.isMinimized())main.restore();main.show();main.focus()}});
  app.whenReady().then(()=>{
    const sf=path.join(app.getPath('userData'),'window.json');let z={};try{z=JSON.parse(fs.readFileSync(sf))}catch(e){}
    main=new BrowserWindow({width:z.width||1060,height:z.height||720,minWidth:380,minHeight:520,title:'Messages',show:false,
      backgroundColor:bg(),titleBarStyle:'hidden',titleBarOverlay:ov(),webPreferences:{contextIsolation:true,preload:path.join(__dirname,'preload.js')}});
    main.on('close',()=>{try{fs.writeFileSync(sf,JSON.stringify(main.getNormalBounds()))}catch(e){}});
    main.webContents.on('will-navigate',e=>e.preventDefault());main.webContents.setWindowOpenHandler(()=>({action:'deny'}));   // a dropped file or link must not replace the app
    main.loadFile(path.join(__dirname,'renderer','index.html'));require('./messenger').init(()=>main);
    main.once('ready-to-show',()=>{main.show();log('main-shown')});
    setTimeout(()=>{if(main&&!main.isDestroyed()&&!main.isVisible()){main.show();log('main-shown-fallback')}},5000);   // never leave the user with only the Facebook window
    main.webContents.on('render-process-gone',()=>{try{main.reload()}catch(e){}});
    main.on('closed',()=>{main=null;app.quit()});                                  // closing Messages quits the app, including the hidden Facebook window
    nativeTheme.on('updated',()=>{if(!main||main.isDestroyed())return;main.setBackgroundColor(bg());try{main.setTitleBarOverlay(ov())}catch(e){}main.webContents.invalidate()});
  });
  app.on('window-all-closed',()=>app.quit());
  app.on('quit',()=>log('quit'));
}
