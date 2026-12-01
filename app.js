(function(){
  'use strict';
  const E=globalThis.PuzzleEngine,levels=globalThis.PUZZLE_LEVELS,$=id=>document.getElementById(id);
  const board=$('board'),dpad=$('dpad');
  const arrows=new Map([...dpad.querySelectorAll('[data-dir]')].map(button=>[Number(button.dataset.dir),button]));
  const view=new globalThis.PuzzleBoardView(board),audio=new globalThis.PuzzleEffects();
  const groups=['やさしい','ふつう','むずかしい'];
  const stepDuration=132,stoneSlideDuration=170;
  const stageKey='puzzle-boy.progress.v1.stage';
  const clearKey=i=>`puzzle-boy.progress.v1.clear.${i}`;
  const completed=new Set();
  readClearedStages();
  const saved=savedStage();
  let index=completed.has(saved)?nextUncleared(saved)??saved:saved;
  let state=E.create(levels[index]),history=[],frame=0,routeTimer=0,toastTimer=0,holdTimer=0,goalTimer=0,heldPointer=null,heldDirection=null,gesture=null,elapsed=0,clockStart=performance.now(),pendingWin=false,returnFocus=null;
  const tips=['扉の羽を横から押すと、くるりと回転。','石は押せるけれど、引けない。穴を埋めて道を作ろう。','回転する扉のまわりには、空間が必要。','石がすべて穴に重なると、沈んで道になる。','扉と石を組み合わせて、道を開こう。','仲間を切り替えて、全員を出口へ。'];
  function isStage(i){return Number.isInteger(i)&&i>=0&&i<levels.length;}
  function savedStage(){
    try{
      const value=globalThis.localStorage.getItem(stageKey),i=Number(value);
      if(isStage(i)&&String(i)===value)return i;
    }catch{}
    return 0;
  }
  function readClearedStages(){
    // Each clear has its own key so simultaneous clears in different tabs cannot overwrite one another.
    try{
      for(let i=0;i<levels.length;i++)if(globalThis.localStorage.getItem(clearKey(i))==='1')completed.add(i);
    }catch{}
  }
  function storeProgress(key,value){
    try{globalThis.localStorage.setItem(key,value);}catch{}
  }
  function nextUncleared(after){
    for(let offset=1;offset<=levels.length;offset++){
      const i=(after+offset)%levels.length;
      if(!completed.has(i))return i;
    }
    return null;
  }
  function setText(id,text){$(id).textContent=String(text);}
  function announce(text){setText('announcement',text);}
  function toast(text){clearTimeout(toastTimer);setText('toast',text);$('toast').hidden=false;toastTimer=setTimeout(()=>{$('toast').hidden=true;},1700);announce(text);}
  function stopRoute(){clearTimeout(routeTimer);routeTimer=0;}
  function stopHold(){
    const pointer=heldPointer;
    heldPointer=null;setPadDirection(null);
    if(pointer!==null&&dpad.hasPointerCapture(pointer))dpad.releasePointerCapture(pointer);
  }
  function stopInput(){
    stopRoute();stopHold();
    const pointer=gesture?.id;gesture=null;
    if(pointer!==undefined&&board.hasPointerCapture(pointer))board.releasePointerCapture(pointer);
  }
  function remember(){history.push(state);if(history.length>10000)history.shift();}
  function nowTime(){return elapsed+(clockStart===null?0:performance.now()-clockStart);}
  function pauseClock(){if(clockStart!==null){elapsed+=performance.now()-clockStart;clockStart=null;}}
  function resumeClock(){if(clockStart===null&&!state.won&&!document.hidden&&!$('panel').open)clockStart=performance.now();}
  function timeLabel(ms){const seconds=Math.floor(ms/1000);return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;}
  function sync(){
    setText('level-number',String(state.level.group+1).padStart(2,'0'));setText('floor-number',String(state.level.floor).padStart(2,'0'));setText('difficulty',groups[state.level.group]);setText('moves',state.moves);setText('completed',completed.size);setText('timer',timeLabel(nowTime()));
    const remaining=state.players.filter(p=>!p.out).length;setText('mission',state.won?'みんな、出口に到着！':state.players.length>1?`全員を出口へ · あと${remaining}人`:'出口の階段をめざそう');
    $('switch').hidden=remaining<2;$('undo').disabled=history.length===0;$('reset').disabled=history.length===0;
    setText('tip',state.players.length>1?tips[5]:(tips[index]||'石と回転扉を動かして、出口への道を作ろう。'));
    const p=state.players[state.active];$('board').setAttribute('aria-label',`レベル${state.level.group+1}、${state.level.floor}面。${state.moves}歩。操作中の仲間${state.active+1}は左から${p.x+1}、上から${p.y+1}マス。方向キーで移動、Zで戻す、Cで切替。`);
  }
  function draw(previous=null,event='walk'){
    const start=performance.now(),current=state;
    const duration=event==='sink'?stoneSlideDuration:stepDuration;
    if(previous){
      view.settleOccupiedDrops(current,start);
      if(event==='sink')view.beginStoneDrop(current,previous,start,duration);
    }
    const origins=previous&&!view.reduced?view.preparePlayerMotion(state,previous):null;
    cancelAnimationFrame(frame);
    frame=0;
    if((!previous||view.reduced)&&!view.hasGoalEffect()&&!view.hasStoneDrop()){view.draw(state);return;}
    function tick(t){
      frame=0;
      if(state!==current)return;
      const p=!previous||view.reduced?1:Math.min(1,Math.max(0,(t-start)/duration));
      const travel=event==='sink'?view.stoneTravel(p):p*.74+p*p*(3-2*p)*.26;
      view.draw(current,previous,travel,event,origins);
      if(p<1||view.hasGoalEffect(t)||view.hasStoneDrop(t))frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  }
  $('board-sprites').addEventListener('load',()=>{if(!frame)draw();});
  function cancelGoal(){clearTimeout(goalTimer);goalTimer=0;pendingWin=false;view.clearGoalEffect();audio.stopWin();$('goal-celebration').hidden=true;}
  function settleWin(){
    if(!pendingWin||goalTimer||!state.won||document.hidden||$('panel').open)return;
    pendingWin=false;
    $('goal-celebration').hidden=true;
    showWin();
  }
  function finish(delay){
    pauseClock();
    completed.add(index);storeProgress(clearKey(index),'1');readClearedStages();
    sync();stopInput();pendingWin=true;
    $('goal-celebration').hidden=false;announce('クリア！ みんな、出口に到着しました');
    const finished=state;
    goalTimer=setTimeout(()=>{goalTimer=0;if(state===finished)settleWin();},delay);
  }
  function step(d){
    if($('panel').open||document.hidden||state.won)return false;
    audio.unlock();audio.restoreVolume();const before=state,result=E.move(state,d);
    const landing=view.reduced?0:stepDuration;
    audio.play(result.event,result.event==='win'?landing/1000:0);
    if(result.state===state)return false;
    remember();state=result.state;
    const arrival=result.event==='exit'||result.event==='win';
    const resultDelay=arrival?view.beginGoalEffect(state.level.exit,state.won,landing):0;
    sync();draw(before,result.event);
    if(result.event==='exit')toast('ひとり到着！ 次の仲間を動かそう');
    if(state.won)finish(resultDelay);return true;
  }
  function undo(){if(!history.length)return;stopInput();cancelGoal();view.clearStoneDrops();closePanel();state=history.pop();resumeClock();audio.unlock();audio.restoreVolume();audio.play('undo');sync();draw();announce('1手戻しました');}
  function load(next){
    if(!isStage(next))return;
    stopInput();cancelGoal();view.clearStoneDrops();closePanel();clearTimeout(toastTimer);$('toast').hidden=true;cancelAnimationFrame(frame);
    index=next;state=E.create(levels[index]);history=[];elapsed=0;clockStart=null;view.zoom=false;
    readClearedStages();
    if(!completed.has(index))storeProgress(stageKey,String(index));
    $('zoom').setAttribute('aria-pressed','false');$('zoom').setAttribute('aria-label','盤面を拡大する');
    resumeClock();sync();draw();announce(`レベル${state.level.group+1}、${state.level.floor}面を開始`);
  }
  function element(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
  function action(label,callback,primary=false){const b=element('button',label,`action${primary?' primary':''}`);b.addEventListener('click',callback);$('panel-actions').append(b);return b;}
  function openPanel(kind,kicker,title){stopInput();pauseClock();$('panel').dataset.kind=kind;returnFocus=document.activeElement;setText('panel-kicker',kicker);setText('panel-title',title);$('panel-body').replaceChildren();$('panel-actions').replaceChildren();$('close-panel').hidden=kind==='win';$('panel').showModal();}
  function closePanel(){
    const panel=$('panel');
    if(panel.open){
      if(panel.dataset.kind==='win'){cancelGoal();draw();}
      panel.close();
    }
    resumeClock();
  }
  function showWin(){
    readClearedStages();
    setText('completed',completed.size);
    openPanel('win','',completed.size===levels.length?'全30面、クリア！':'ステージクリア！');
    const body=$('panel-body'),medal=element('div','✦','clear-art');medal.setAttribute('aria-hidden','true');body.append(medal);
    const stats=element('div',undefined,'clear-stats');for(const [label,value]of [['歩数',`${state.moves} 歩`],['タイム',timeLabel(nowTime())]]){const col=element('div');col.append(element('span',label,'eyebrow'),element('strong',value));stats.append(col);}body.append(stats);
    const clearedIndex=index;
    const button=nextUncleared(index)===null?action('閉じる',closePanel,true):action('次のステージへ',()=>{
      if(!$('panel').open||index!==clearedIndex||!state.won)return;
      readClearedStages();
      const next=nextUncleared(index);
      if(next===null){setText('completed',completed.size);closePanel();}
      else load(next);
    },true);
    button.focus({preventScroll:true});
  }
  function confirmLoad(next){
    if(!history.length||state.won){load(next);return;}
    closePanel();openPanel('reset','START OVER',next===index?'最初からやり直す？':'この面を離れる？');$('panel-body').append(element('p',next===index?'この面の操作を戻し、最初の配置から始めます。':'この面の途中経過は消えます。クリアした面の印は残ります。'));action('続ける',closePanel);action(next===index?'やり直す':'移動する',()=>load(next),true);
  }
  function showStages(){
    readClearedStages();
    setText('completed',completed.size);
    openPanel('stages','SELECT FLOOR','次は、どの階へ？');
    for(let g=0;g<3;g++){const h=element('h2',`LEVEL ${String(g+1).padStart(2,'0')}　${groups[g]}`),grid=element('div',undefined,'stage-group');for(let f=0;f<10;f++){const n=g*10+f,b=element('button',String(f+1).padStart(2,'0'),`${index===n?'current ':''}${completed.has(n)?'cleared':''}`);b.setAttribute('aria-label',`レベル${g+1} ${f+1}面${completed.has(n)?' クリア済み':''}`);if(index===n)b.setAttribute('aria-current','true');b.addEventListener('click',()=>confirmLoad(n));grid.append(b);}$('panel-body').append(h,grid);}
    $('panel-body').append(element('p','全30面を選べます。✓はクリア済みです。'));action('戻る',closePanel);
  }
  function showHelp(){
    openPanel('help','HOW TO PLAY','道を作って、出口へ。');
    const items=[['↗','階段に着いたらクリア','仲間がいる面では、全員を階段まで連れていきます。'],['✣','扉は、横から押して回す','軸は動きません。回転する先に石や壁があると回せません。'],['▣','石を押して、穴を埋める','石は1個ずつ押せます。引いたり、石を回転させたりはできません。石の全体が穴に重なると沈み、道になります。'],['↶','何度でも、試せる','「1手戻す」で直前へ。「やり直す」で最初の配置へ戻れます。']];
    for(const [glyph,title,description]of items){const row=element('div',undefined,'help-item'),text=element('div');text.append(element('strong',title),element('p',description));row.append(element('span',glyph,'glyph'),text);$('panel-body').append(row);}
    $('panel-body').append(element('h2','操作'),element('p','丸い十字キーは長押しで連続移動し、指を離さず滑らせると方向を変えられます。中央に戻すと止まります。盤面ではスワイプで移動でき、床を軽くタップするとそこまで歩きます。隣の石や扉をタップすると、その方向に押します。盤面の拡大は虫眼鏡を押します。'),element('p','PC：方向キー / WASDで移動、Zで戻す、C / Spaceで仲間切替、Rでやり直し確認。音は最初の操作から鳴ります。'),element('p','時間制限はありません。説明・面選択を開いている間や、別タブを見ている間は時計が止まります。クリア済みの面と挑戦中の面はこのブラウザに保存され、次回は挑戦中の面の初期配置から始まります。'));
    const details=element('details'),summary=element('summary','制作・再現について');details.append(summary,element('p','初代ゲームボーイ版「パズルボーイ」のひとりでパズル（3段階×10面）を参考にした非公式のブラウザ実装です。トライアル・通信対戦は収録していません。画像・効果音は新しく描画・合成しています。原作ROMは使用していません。'),element('p','盤面の元データ：Copyright (c) 2019, Press Play On Tape / BSD 3-Clause。原作との実機完全一致は未検証です。外部通信・広告・アクセス解析はありません。'));
    const link=element('a','出典とライセンス','source-link');link.href='THIRD_PARTY_NOTICES.txt';link.target='_blank';link.rel='noopener noreferrer';details.append(link);$('panel-body').append(details);action('遊ぶ',closePanel,true);
  }
  function changePlayer(){stopInput();const next=E.switchPlayer(state);if(next===state)return;remember();state=next;audio.unlock();audio.restoreVolume();audio.play('switch');sync();draw();toast(`仲間 ${state.active+1} に切り替え`);}
  $('stages').addEventListener('click',showStages);$('help').addEventListener('click',showHelp);$('undo').addEventListener('click',undo);$('reset').addEventListener('click',()=>confirmLoad(index));$('switch').addEventListener('click',changePlayer);$('close-panel').addEventListener('click',closePanel);
  $('panel').addEventListener('cancel',e=>{e.preventDefault();closePanel();});$('panel').addEventListener('close',()=>{if($('panel').open)return;resumeClock();if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});settleWin();});
  $('sound').addEventListener('click',()=>{const enabled=audio.toggle();audio.restoreVolume();setText('sound-label',enabled?'ON':'OFF');$('sound').setAttribute('aria-pressed',String(enabled));$('sound').setAttribute('aria-label',enabled?'効果音をオフにする':'効果音をオンにする');if(enabled)audio.play('switch');});
  $('zoom').addEventListener('click',()=>{stopInput();view.zoom=!view.zoom;$('zoom').setAttribute('aria-pressed',String(view.zoom));$('zoom').setAttribute('aria-label',view.zoom?'盤面全体を表示する':'盤面を拡大する');draw();if(view.zoom)toast('拡大表示 · 人物に合わせて移動します');});
  function padDirection(e){
    const rect=dpad.getBoundingClientRect();
    const dx=e.clientX-rect.left-rect.width/2,dy=e.clientY-rect.top-rect.height/2;
    const radius=Math.min(rect.width,rect.height)/2,distance=Math.hypot(dx,dy);
    if(!radius||distance<radius*.3||distance>radius*1.2)return null;
    if(heldDirection!==null){
      const [x,y]=E.DIRS[heldDirection];
      const forward=dx*x+dy*y,sideways=Math.abs(dx*y-dy*x);
      if(forward>0&&sideways<forward*1.18)return heldDirection;
    }
    return Math.abs(dx)>Math.abs(dy)?dx>0?1:3:dy>0?2:0;
  }
  function setPadDirection(direction){
    if(direction===heldDirection)return;
    clearTimeout(holdTimer);
    if(heldDirection!==null)arrows.get(heldDirection).classList.remove('is-held');
    heldDirection=direction;
    if(direction===null)return;
    arrows.get(direction).classList.add('is-held');
    const pointer=heldPointer;
    const active=()=>heldPointer===pointer&&heldDirection===direction;
    function repeat(){
      if(!active())return;
      step(direction);
      if(active())holdTimer=setTimeout(repeat,Math.max(155,view.timeUntilStoneLanding()));
    }
    step(direction);
    if(active())holdTimer=setTimeout(repeat,320);
  }
  dpad.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||heldPointer!==null||gesture||$('panel').open||state.won)return;
    e.preventDefault();stopRoute();heldPointer=e.pointerId;dpad.setPointerCapture(e.pointerId);
    setPadDirection(padDirection(e));
  });
  dpad.addEventListener('pointermove',e=>{if(e.pointerId===heldPointer)setPadDirection(padDirection(e));});
  for(const event of ['pointerup','pointercancel'])dpad.addEventListener(event,e=>{if(e.pointerId===heldPointer)stopHold();});
  dpad.addEventListener('lostpointercapture',e=>{if(e.target===dpad&&e.pointerId===heldPointer)stopHold();});
  for(const button of arrows.values())button.addEventListener('click',e=>{if(e.detail===0){stopInput();step(Number(button.dataset.dir));}});
  document.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!e.isPrimary)stopInput();},true);
  for(const target of [board,dpad])target.addEventListener('contextmenu',e=>e.preventDefault());
  const keys={ArrowUp:0,w:0,W:0,ArrowRight:1,d:1,D:1,ArrowDown:2,s:2,S:2,ArrowLeft:3,a:3,A:3};
  let lastKeyTime=0;
  document.addEventListener('keydown',e=>{
    if($('panel').open||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    if(e.target instanceof HTMLButtonElement&&(e.key===' '||e.key==='Enter'))return;
    if(e.key in keys){e.preventDefault();stopInput();const now=performance.now();if(!e.repeat||(now-lastKeyTime>=135&&!view.timeUntilStoneLanding(now))){step(keys[e.key]);lastKeyTime=now;}return;}
    if(e.repeat)return;
    if(e.key==='z'||e.key==='Z'){e.preventDefault();undo();}else if(e.key==='c'||e.key==='C'||e.key===' '){e.preventDefault();changePlayer();}else if(e.key==='r'||e.key==='R'){e.preventDefault();confirmLoad(index);}
  });
  const tapSlop=10;
  board.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||heldPointer!==null||gesture||$('panel').open||state.won)return;
    if(e.pointerType==='touch')e.preventDefault();
    stopRoute();
    const x=e.clientX,y=e.clientY;
    gesture={id:e.pointerId,x,y,lastX:x,lastY:y,tap:true,started:performance.now(),cell:view.cellAt(x,y)};
    board.setPointerCapture(e.pointerId);audio.unlock();
  });
  board.addEventListener('pointermove',e=>{
    if(!gesture||e.pointerId!==gesture.id)return;
    if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>tapSlop)gesture.tap=false;
    const dx=e.clientX-gesture.lastX,dy=e.clientY-gesture.lastY;
    if(Math.hypot(dx,dy)<25)return;
    gesture.tap=false;
    step(Math.abs(dx)>Math.abs(dy)?dx>0?1:3:dy>0?2:0);
    if(gesture){gesture.lastX=e.clientX;gesture.lastY=e.clientY;}
  });
  board.addEventListener('pointerup',e=>{
    if(!gesture||e.pointerId!==gesture.id)return;
    const was=gesture;gesture=null;
    if(!was.tap||$('panel').open||heldPointer!==null||Math.hypot(e.clientX-was.x,e.clientY-was.y)>tapSlop)return;
    if(e.pointerType==='touch'&&performance.now()-was.started>360)return;
    const cell=view.cellAt(e.clientX,e.clientY);
    if(!cell||cell.x!==was.cell?.x||cell.y!==was.cell?.y)return;
    const friend=state.players.findIndex(p=>!p.out&&p.x===cell.x&&p.y===cell.y);if(friend>=0&&friend!==state.active){const next=E.switchPlayer(state,friend);if(next!==state){remember();state=next;audio.play('switch');sync();draw();}return;}
    const p=state.players[state.active],dx=cell.x-p.x,dy=cell.y-p.y;if(Math.abs(dx)+Math.abs(dy)===1){step(dx===1?1:dx===-1?3:dy===1?2:0);return;}
    const route=E.walkPath(state,cell.x,cell.y);if(!route?.length){if(E.tile(state,cell.x,cell.y)==='~')toast('穴には入れません。石で道を作ろう');return;}
    function walk(){if(!route.length||$('panel').open)return;const d=route.shift();if(!step(d))return;if(route.length&&!state.won)routeTimer=setTimeout(walk,145);}walk();
  });
  for(const event of ['pointercancel','lostpointercapture'])board.addEventListener(event,e=>{if(gesture?.id===e.pointerId)gesture=null;});
  window.addEventListener('blur',()=>{stopInput();pauseClock();audio.muteNow();});window.addEventListener('focus',()=>{resumeClock();audio.restoreVolume();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopInput();pauseClock();audio.muteNow();}else{resumeClock();audio.restoreVolume();settleWin();}});
  new ResizeObserver(()=>{if(!frame)draw();}).observe(board);
  setInterval(()=>{if(!document.hidden)setText('timer',timeLabel(nowTime()));},500);
  sync();draw();
})();
