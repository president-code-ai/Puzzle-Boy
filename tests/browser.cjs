'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');
const {solve}=require('../tools/solve.cjs'),levels=require('../levels.js');
const root=path.resolve(__dirname,'..');
const localURL=pathToFileURL(path.join(root,'index.html')).href;
const pagesURL='https://president-code-ai.github.io/Puzzle-Boy/';
const testURL=process.env.PUZZLE_BOY_TEST_URL||localURL;
const artPaths=['assets/art/grove.jpg','assets/art/lantern-spirits.png'];
if(![localURL,pagesURL,pagesURL+'index.html?v=2'].includes(testURL))throw Error('Unsupported test URL');
const hosted=testURL!==localURL,out=path.join(root,'.verification',hosted?'pages':'local');
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,timeout=15000){const t=Date.now();while(Date.now()-t<timeout){if(await fn())return;await sleep(70);}throw Error('Condition timed out');}
async function main(){
  if(process.env.PUZZLE_BOY_BROWSER_APPROVED!=='1')throw Error('Explicit browser/OS side effect approval required.');
  fs.mkdirSync(out,{recursive:true});const profile=fs.mkdtempSync(path.join(out,'edge-profile-')),temp=path.join(out,'tmp');fs.mkdirSync(temp,{recursive:true});const log=fs.openSync(path.join(out,'edge.log'),'a');
  const child=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-breakpad','--disable-crash-reporter','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',`--user-data-dir=${profile}`,`--disk-cache-dir=${path.join(profile,'cache')}`,'about:blank'],{env:{...process.env,TEMP:temp,TMP:temp},stdio:['ignore',log,log],windowsHide:true});
  let ws,seq=0;const pending=new Map(),errors=[],requests=[],passed=[];
  child.on('error',e=>errors.push(String(e)));
  try{
    const portfile=path.join(profile,'DevToolsActivePort');let connection;await until(()=>{try{const lines=fs.readFileSync(portfile,'utf8').trim().split(/\r?\n/);if(!/^\d+$/.test(lines[0])||Number(lines[0])<1||Number(lines[0])>65535||!lines[1]?.startsWith('/devtools/browser/'))return false;connection=lines;return true;}catch(e){if(['ENOENT','EBUSY','EACCES'].includes(e.code))return false;throw e;}});const [port,endpoint]=connection;ws=new WebSocket(`ws://127.0.0.1:${port}${endpoint}`);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
    ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error')errors.push(m.params.entry);else if(m.method==='Network.requestWillBeSent')requests.push(m.params.request.url);});
    function command(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},15000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
    const browser=await command('Browser.getVersion');const {targetId}=await command('Target.createTarget',{url:'about:blank'}),{sessionId}=await command('Target.attachToTarget',{targetId,flatten:true});const c=(m,p)=>command(m,p,sessionId);
    await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Log.enable');
    const evaluate=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
    const click=async selector=>{const p=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing element '+${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);await c('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});await c('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});};
    const key=async key=>{const code={Escape:27,ArrowUp:38,ArrowRight:39,ArrowDown:40,ArrowLeft:37}[key]||key.toUpperCase().charCodeAt(0);const fields={key,code:key.length===1?'Key'+key.toUpperCase():key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code};await c('Input.dispatchKeyEvent',{type:'keyDown',...fields});await c('Input.dispatchKeyEvent',{type:'keyUp',...fields});};
    const snap=()=>evaluate(`({moves:Number(document.getElementById('moves').textContent),floor:document.getElementById('floor-number').textContent,level:document.getElementById('level-number').textContent,modal:document.getElementById('panel').open,title:document.getElementById('panel-title').textContent,timer:document.getElementById('timer').textContent})`);
    const reload=async()=>{
      await evaluate('window.__beforeReload=true');await c('Page.reload',{ignoreCache:true});
      await until(()=>evaluate(`!window.__beforeReload&&document.readyState==='complete'&&document.getElementById('board')?.getAttribute('aria-label').startsWith('レベル')&&document.getElementById('moves').textContent==='0'`));
    };
    const shot=async name=>{const {data}=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(data,'base64'));};
    const size=async(width,height)=>{await c('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await sleep(120);};
    const go=async n=>{await click('#stages');await click(`.stage-group:nth-of-type(${Math.floor(n/10)+1}) button:nth-child(${n%10+1})`);if((await snap()).modal)await click('#panel-actions .primary');};
    await size(390,844);await c('Page.navigate',{url:testURL});await until(()=>evaluate(`document.readyState==='complete'&&typeof PuzzleEngine==='object'&&document.getElementById('board').width>0`));
    assert.deepEqual(await evaluate(`(()=>{const image=document.getElementById('board-sprites');return [image.naturalWidth,image.naturalHeight];})()`),[384,384]);
    const baseURL=new URL('.',testURL).href;
    assert.ok(artPaths.every(file=>requests.includes(baseURL+file)),JSON.stringify(requests));
    const backgroundSize=await evaluate(`(async()=>{
      const style=getComputedStyle(document.querySelector('.board-shell')).backgroundImage;
      const background=new Image();background.src=${JSON.stringify(baseURL+artPaths[0])};
      if(!style.includes(background.src))throw Error('Generated background is not applied to the board');
      await background.decode();
      return [background.naturalWidth,background.naturalHeight];
    })()`);
    assert.deepEqual(backgroundSize,[1440,960]);
    passed.push('local generated background and four-frame sprite atlas load');await shot('mobile-first');
    assert.equal((await snap()).floor,'01');assert.equal((await snap()).modal,false);passed.push(`${hosted?'Pages HTTPS':'file://'} directly opens first board without title/start screen`);
    for(const [w,h]of [[280,500],[320,480],[320,568],[375,667],[390,844],[430,932],[844,390],[667,375],[1280,900],[1600,1000]]){
      await size(w,h);assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,`Horizontal overflow ${w}x${h}`);
      const bounds=await evaluate(`['board','zoom','reset','undo',...['0','1','2','3'].map(n=>'dir'+n)].map(id=>{const e=id.startsWith('dir')?document.querySelector('[data-dir="'+id.slice(3)+'"]'):document.getElementById(id),r=e.getBoundingClientRect();return{id,x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom};})`);
      assert.ok(bounds.every(b=>b.y>=0&&b.bottom<=h),JSON.stringify({w,h,bounds}));assert.ok(bounds.filter(b=>b.id!=='board').every(b=>b.width>=44&&b.height>=44));
      assert.equal(await evaluate(`(()=>{const label=document.querySelector('#reset span');return label.textContent==='やり直す'&&label.getBoundingClientRect().width>0&&getComputedStyle(label).visibility==='visible';})()`),true,`Restart label hidden ${w}x${h}`);
      assert.equal(await evaluate(`(()=>{const a=document.getElementById('dpad').getBoundingClientRect(),b=document.getElementById('undo').getBoundingClientRect();return a.left>=b.right||a.right<=b.left||a.bottom<=b.top||a.top>=b.bottom;})()`),true,`Controls overlap ${w}x${h}`);
      if(w<h&&w<900)assert.equal(await evaluate(`(()=>{const r=document.getElementById('dpad').getBoundingClientRect();return Math.abs(r.left+r.width/2-innerWidth/2)<=1;})()`),true,`Pad is not centered ${w}x${h}`);
    }passed.push('compact and full-height phone portraits, landscapes, desktop: board and 44px controls fit');
    await size(1280,900);await shot('desktop-first');const desktopBounds=await evaluate(`document.getElementById('board').getBoundingClientRect().toJSON()`);
    await size(1600,1000);const wideBounds=await evaluate(`document.getElementById('board').getBoundingClientRect().toJSON()`);
    assert.ok(wideBounds.width>desktopBounds.width&&wideBounds.height>desktopBounds.height);passed.push('board grows with a larger viewport');await size(390,844);
    await key('ArrowUp');assert.equal((await snap()).moves,1);await click('#undo');assert.equal((await snap()).moves,0);passed.push('keyboard walk and undo');
    await key('ArrowUp');await click('#reset');await click('#panel-actions button:first-child');assert.equal((await snap()).moves,1);await click('#reset');await click('#panel-actions .primary');assert.equal((await snap()).moves,0);passed.push('reset confirmation cancel and accept');
    await click('#help');const before=await snap();await key('ArrowUp');await sleep(1000);const after=await snap();assert.equal(after.moves,before.moves);assert.equal(after.timer,before.timer);await key('Escape');assert.equal((await snap()).modal,false);passed.push('modal blocks shortcuts and pauses clock; Escape closes');
    await click('#sound');assert.equal(await evaluate(`document.getElementById('sound').getAttribute('aria-pressed')`),'false');await click('#sound');assert.equal(await evaluate(`document.getElementById('sound').getAttribute('aria-pressed')`),'true');passed.push('sound toggle works');
    const solution=solve(levels[0]).actions;assert.ok(solution);
    const solveFirst=async()=>{for(const d of solution)await key(['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','c'][d]);};
    await solveFirst();assert.equal(await evaluate(`document.getElementById('goal-celebration').hidden`),false);assert.equal((await snap()).modal,false);const goal=await snap();await key('ArrowRight');await sleep(380);assert.equal((await snap()).moves,goal.moves);assert.equal((await snap()).timer,goal.timer);await shot('mobile-goal-arrival');await until(async()=>(await snap()).modal);assert.equal(await evaluate(`document.getElementById('goal-celebration').hidden`),true);assert.equal((await snap()).title,'ステージクリア！');assert.deepEqual(await evaluate("[...document.querySelectorAll('#panel-actions button')].map(b=>b.textContent)"),['次のステージへ']);assert.equal(await evaluate("document.getElementById('close-panel').hidden&&document.activeElement===document.querySelector('#panel-actions .primary')"),true);assert.equal(await evaluate(`document.getElementById('completed').textContent`),'1');await shot('mobile-clear');await click('#panel-actions .primary');assert.equal((await snap()).floor,'02');passed.push('goal glow and clear badge precede results; input/time freeze; result opens once, next floor works');
    await reload();assert.equal((await snap()).floor,'02');assert.equal(await evaluate(`document.getElementById('completed').textContent`),'1');passed.push('the unfinished stage and clear mark survive a reload');
    await go(0);await solveFirst();await click('#undo');await sleep(950);assert.equal((await snap()).modal,false);assert.equal((await snap()).moves,solution.length-1);assert.equal(await evaluate(`document.getElementById('goal-celebration').hidden`),true);passed.push('undo during arrival cancels pending result and removes effects');
    await key(['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'][solution.at(-1)]);await click('#stages');await click('.stage-group button:nth-child(2)');await sleep(950);assert.equal((await snap()).floor,'02');assert.equal((await snap()).moves,0);assert.equal((await snap()).modal,false);assert.equal(await evaluate(`document.getElementById('goal-celebration').hidden`),true);passed.push('stage selection during arrival cannot open stale results on the next floor');
    await go(0);await solveFirst();await click('#help');await sleep(950);assert.equal((await snap()).title,'道を作って、出口へ。');await click('#close-panel');await until(async()=>(await snap()).modal&&(await snap()).title==='ステージクリア！');await key('Escape');await sleep(100);assert.equal((await snap()).modal,false);passed.push('help opened during arrival keeps focus and defers the result until help closes');
    await go(5);await shot('mobile-friends');assert.equal((await snap()).floor,'06');assert.equal(await evaluate(`document.getElementById('switch').hidden`),false);const label=await evaluate(`document.getElementById('board').getAttribute('aria-label')`);await click('#switch');assert.notEqual(await evaluate(`document.getElementById('board').getAttribute('aria-label')`),label);await click('#undo');assert.equal(await evaluate(`document.getElementById('board').getAttribute('aria-label')`),label);passed.push('multi-player floor switch and undo');
    for(const [w,h]of [[280,500],[320,568],[667,375]]){
      await size(w,h);
      const fits=await evaluate(`(()=>{
        const pad=document.getElementById('dpad').getBoundingClientRect();
        return ['undo','switch'].every(id=>{
          const button=document.getElementById(id).getBoundingClientRect();
          return button.width>=44&&button.height>=44&&button.left>=0&&button.right<=innerWidth
            &&button.top>=0&&button.bottom<=innerHeight
            &&(button.right<=pad.left||button.left>=pad.right||button.bottom<=pad.top||button.top>=pad.bottom);
        });
      })()`);
      assert.equal(fits,true,`Multi-player controls do not fit ${w}x${h}`);
    }
    await size(390,844);
    await go(28);await shot('mobile-hard');await click('#zoom');assert.equal(await evaluate(`document.getElementById('zoom').getAttribute('aria-pressed')`),'true');await shot('mobile-hard-zoom');await click('#zoom');passed.push('large hard floor renders and zoom toggles');
    await go(29);await shot('mobile-final');assert.equal((await snap()).floor,'10');assert.equal((await snap()).level,'03');passed.push('final original floor selectable');
    await go(0);await c('Emulation.setTouchEmulationEnabled',{enabled:true});const rect=await evaluate(`(()=>{const r=document.getElementById('board').getBoundingClientRect();return{x:r.x+r.width*.6,y:r.y+r.height*.6};})()`);await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...rect,id:1}]});await c('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x,y:rect.y-35,id:1}]});await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal((await snap()).moves,1);await click('#undo');passed.push('real emulated touch swipe walks and undo works');
    const up=await evaluate(`(()=>{const r=document.querySelector('[data-dir="0"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...up,id:2}]});await sleep(500);await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal((await snap()).moves,1);const stopped=(await snap()).moves;await sleep(400);assert.equal((await snap()).moves,stopped);passed.push('touch D-pad hold, collision and release stop');
    await click('#undo');
    const pad=await evaluate(`(()=>{const r=document.getElementById('dpad').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,r:r.width/2};})()`);
    const padTouch=(type,x,y)=>c('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:3}]});
    await padTouch('touchStart',pad.x,pad.y-pad.r*.62);assert.equal((await snap()).moves,1);
    await padTouch('touchMove',pad.x-pad.r*.62,pad.y);assert.equal((await snap()).moves,2);
    await padTouch('touchMove',pad.x,pad.y);
    await sleep(370);assert.equal((await snap()).moves,2);
    await padTouch('touchEnd');
    const scale=await evaluate('visualViewport.scale');
    for(let i=0;i<2;i++){await padTouch('touchStart',pad.x,pad.y);await padTouch('touchEnd');}
    await sleep(380);
    assert.equal(await evaluate('visualViewport.scale'),scale);assert.equal((await snap()).moves,2);
    assert.equal(await evaluate(`getComputedStyle(document.documentElement).touchAction==='manipulation'&&getComputedStyle(document.getElementById('dpad')).touchAction==='none'&&!document.querySelector('.board-shell').contains(document.getElementById('zoom'))`),true);
    passed.push('thumb turns without lifting and stops at center; double-tap does not zoom');
    const audioResult=await evaluate(`(async()=>{const results=[];for(const event of ['walk','blocked','push','rotate','sink','undo','switch','exit','win']){const context=new OfflineAudioContext(1,44100,44100),fx=new PuzzleEffects();fx.context=new Proxy(context,{get(target,key){if(key==='state')return 'running';const v=Reflect.get(target,key,target);return typeof v==='function'?v.bind(target):v;}});fx.master=context.createGain();fx.master.gain.value=.24;fx.master.connect(context.destination);fx.last=-1;fx.play(event);const data=(await context.startRendering()).getChannelData(0);let energy=0,peak=0,finite=true;for(const v of data){energy+=v*v;peak=Math.max(peak,Math.abs(v));finite=finite&&Number.isFinite(v);}results.push({event,energy,peak,finite});}return results;})()`);assert.ok(audioResult.every(r=>r.finite&&r.energy>0&&r.peak<1),JSON.stringify(audioResult));passed.push('eight synthesized effects and the original clear recording produce finite nonzero unclipped offline audio');
    await evaluate(`(()=>{const canvas=document.createElement('canvas');canvas.style.width='343px';canvas.style.height='400px';document.body.append(canvas);const view=new PuzzleBoardView(canvas);for(const level of PUZZLE_LEVELS){const s=PuzzleEngine.create(level);for(const zoom of [false,true]){view.zoom=zoom;view.beginGoalEffect(level.exit,true);view.arrival.startedAt-=view.arrival.duration*.4;view.draw(s);const p=s.players[0],r=canvas.getBoundingClientRect(),l=view.layout,c=view.cellAt(r.left+l.ox+(p.x+.5)*l.tile,r.top+l.oy+(p.y+.5)*l.tile);if(c.x!==p.x||c.y!==p.y)throw Error('Coordinate mismatch '+level.id);}}view.clearGoalEffect();if(view.hasGoalEffect())throw Error('Uncleared effect');canvas.remove();return true;})()`);passed.push('all 30 boards and goal effects draw at both zooms; tap coordinates round trip');
    await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await reload();await go(0);assert.equal(await evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`),true);await solveFirst();await until(async()=>(await snap()).modal);assert.equal(await evaluate(`document.getElementById('goal-celebration').hidden`),true);const reduced=await evaluate(`(()=>{const canvas=document.createElement('canvas'),v=new PuzzleBoardView(canvas);v.beginGoalEffect(PUZZLE_LEVELS[0].exit,true);return{reduced:v.reduced,duration:v.arrival.duration,animation:getComputedStyle(document.getElementById('goal-celebration')).animationName};})()`);assert.equal(reduced.reduced,true);assert.equal(reduced.duration,180);assert.equal(reduced.animation,'none');await click('#panel-actions button:first-child');passed.push('reduced motion uses short static glow, skips particles and badge animation, result stays accessible');
    assert.equal(errors.length,0,JSON.stringify(errors));const network=requests.filter(u=>/^https?:|^wss?:/.test(u));if(hosted)assert.deepEqual([...new Set(network)].sort(),[testURL,...['style.css?v=3','levels.js','engine.js','render.js?v=3','victory-audio.js','audio.js?v=3','app.js?v=3',...artPaths].map(file=>baseURL+file)].sort());else assert.equal(network.length,0);passed.push('expected local/Pages resources only, zero JavaScript or CSP errors');
    const report={browser:browser.product,passed,errors,requests,limitations:'Audio graph is exercised but sound is not heard by headless automation. Actual smartphone/Safari not tested.'};fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await command('Browser.close').catch(()=>{});
  }finally{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Session ended'));}pending.clear();ws?.close();if(child.exitCode===null){await Promise.race([new Promise(r=>child.once('exit',r)),sleep(2000)]);if(child.exitCode===null)child.kill();}fs.closeSync(log);}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
