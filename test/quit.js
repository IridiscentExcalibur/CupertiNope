// Runs the real main.js, then closes the Messages window: the whole app (incl. hidden Facebook window) must exit.
const{app,BrowserWindow}=require('electron');
require('../main.js');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let quit=false;app.on('quit',()=>{quit=true});
app.whenReady().then(async()=>{await sleep(5000);
 const wins=BrowserWindow.getAllWindows(),main=wins.find(w=>w.webContents.getURL().endsWith('index.html')),fb=wins.find(w=>w!==main);
 console.log((wins.length==2?'PASS ':'FAIL ')+'two windows exist (Messages + hidden Facebook)');
 console.log((main&&main.isVisible()?'PASS ':'FAIL ')+'Messages window is visible');
 console.log((fb&&!fb.isVisible()?'PASS ':'FAIL ')+'Facebook window is hidden');
 setTimeout(()=>{console.log('FAIL closing Messages did not quit the app within 4s (hidden leftover process)');process.exit(1)},4000);
 main.close()});
