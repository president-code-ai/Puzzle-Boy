'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const engine = require('../engine.js');

function load(context, ...files) {
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
}

function level(rows, exit, floor = 1) {
  return {rows, exit, floor, group:0, players:[{x:1,y:1}], blocks:[], rotors:[]};
}

function canvas() {
  const gradient = {addColorStop(){}};
  const context = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
      return (...args) => assert.ok(args.every(arg => typeof arg !== 'number' || Number.isFinite(arg)));
    }
  });
  return {getContext:()=>context, getBoundingClientRect:()=>({width:356,height:453,left:0,top:0})};
}

function renderContext(performance, reduced = false, sprite = null) {
  const context = vm.createContext({
    PuzzleEngine:engine, document:{getElementById:()=>sprite},
    performance, matchMedia:()=>({matches:reduced})
  });
  load(context, 'render.js');
  return context;
}

test('rapid turns keep every traversed corner and start from the visible position', () => {
  const context = renderContext({now:()=>0});
  const view = new context.PuzzleBoardView(canvas());
  let state = engine.create(level(['#####','#..##','##.##','##..#','#####'], {x:3,y:3}));
  view.draw(state);
  const move = direction => {
    const previous = state;
    state = engine.move(state,direction).state;
    assert.notEqual(state,previous);
    return {previous, origins:view.preparePlayerMotion(state,previous)};
  };
  const first = move(1);
  view.draw(state,first.previous,.2,'walk',first.origins);
  const visible = view.playerPoses[0];
  move(2);
  move(2);
  const last = move(1);
  for (let i=0;i<=100;i++) {
    view.draw(state,last.previous,i/100,'win',last.origins);
    const {x,y} = view.playerPoses[0];
    if (i===0) assert.deepEqual([x,y],[visible.x,visible.y]);
    const cell = view.cellAt((x+.5)*view.layout.tile+view.layout.ox,(y+.5)*view.layout.tile+view.layout.oy);
    assert.notEqual(engine.tile(state,cell.x,cell.y),'#');
  }
  assert.deepEqual([view.playerPoses[0].x,view.playerPoses[0].y],[3,3]);
});

test('the clear wave brightens successive floor tiles and sends up staggered beams', () => {
  let now=0,lit,cores,beams;
  const context=renderContext({now:()=>now});
  const view=new context.PuzzleBoardView(canvas());
  const state=engine.create(level(['############','#..~~......#','############'],{x:1,y:1}));
  state.filled.push('4,1');
  state.blocks.push({x:4,y:1,w:1,h:1,sunk:true});
  state.rotors.push({x:7,y:1,arms:[1]},{x:9,y:1,arms:[3]});
  const round=view.round;
  view.round=function(x,y,w,h,r,fill,stroke){
    if(fill==='#ffd781'){
      assert.ok(this.ctx.globalAlpha>0&&this.ctx.globalAlpha<=.88);
      lit.push([Math.floor(x),Math.floor(y)]);
    }
    if(fill==='#fff0b4')cores.push(this.ctx.globalAlpha);
    return round.call(this,x,y,w,h,r,fill,stroke);
  };
  const beam=view.clearBeam;
  view.clearBeam=function(tile,elapsed,primary){
    if(elapsed>0&&elapsed<1560)beams.push(tile.x);
    beam.call(this,tile,elapsed,primary);
  };
  function frame(time){
    now=time;
    lit=[];cores=[];beams=[];
    view.draw(state);
    return lit;
  }
  view.beginGoalEffect(state.level.exit,true,132);
  assert.deepEqual(frame(131),[]);
  assert.deepEqual(frame(166),[[1,1],[2,1]]);
  assert.deepEqual(beams,[1]);
  assert.deepEqual(frame(332),[[4,1],[5,1],[6,1]]);
  assert.ok(Math.max(...cores)>.4);
  assert.deepEqual(beams,[1,4,7]);
  assert.deepEqual(frame(592),[[8,1],[9,1],[10,1]]);
  assert.deepEqual(frame(822),[]);

  view.beginGoalEffect(state.level.exit);
  assert.deepEqual(frame(882),[]);
  view.reduced=true;
  view.beginGoalEffect(state.level.exit,true);
  assert.deepEqual(frame(942),[]);
  assert.deepEqual(beams,[]);
});

function shortStages(count = 2) {
  return Array.from({length:count},(_,i)=>level(['#####','#...#','#####'],{x:2,y:1},i+1));
}

function game(reduced = false, stages = shortStages(), localStorage) {
  let now=0, id=0, view;
  const timers=new Map(), elements=new Map(), audio=[];
  const schedule=(fn,delay)=>{timers.set(++id,{fn,time:now+delay});return id;};
  function advance(duration) {
    const end=now+duration;
    while (timers.size) {
      const [next,event]=[...timers].sort(([,a],[,b])=>a.time-b.time)[0];
      if(event.time>end)break;
      timers.delete(next);now=event.time;event.fn(now);
    }
    now=end;
  }
  class Element {
    constructor(){this.children=[];this.listeners={};this.dataset={};this.isConnected=true;this.textContent='';}
    addEventListener(name,fn){this.listeners[name]=fn;}
    emit(name,event={}){this.listeners[name]?.({target:this,...event});}
    setAttribute(){}
    setPointerCapture(id){this.pointerCapture=id;}
    hasPointerCapture(id){return this.pointerCapture===id;}
    releasePointerCapture(id){this.pointerCapture=null;this.emit('lostpointercapture',{pointerId:id});}
    replaceChildren(...children){this.children=children;}
    append(...children){this.children.push(...children);}
    focus(){document.activeElement=this;}
    showModal(){this.open=true;}
    close(){this.open=false;schedule(()=>this.emit('close'),0);}
  }
  const document=new Element();
  document.hidden=false;
  document.getElementById=name=>{
    if(!elements.has(name))elements.set(name,new Element());
    return elements.get(name);
  };
  document.createElement=()=>new Element();
  const $=document.getElementById;
  const pad=$('dpad'),padCenter=90;
  const arrows=[0,1,2,3].map(dir=>Object.assign(new Element(),{
    dataset:{dir:String(dir)},classList:{add(){},remove(){}}
  }));
  pad.querySelectorAll=selector=>selector==='[data-dir]'?arrows:[];
  pad.getBoundingClientRect=()=>({left:0,top:0,width:padCenter*2,height:padCenter*2});
  Object.assign($('board'),canvas());
  document.activeElement=$('board');
  $('goal-celebration').hidden=true;
  const context=renderContext({now:()=>now},reduced,$('board-sprites'));
  const View=context.PuzzleBoardView;
  Object.assign(context,{
    document, window:new Element(), HTMLButtonElement:Element, localStorage,
    PUZZLE_LEVELS:stages,
    PuzzleBoardView:class extends View {constructor(board){super(board);view=this;}},
    PuzzleEffects:class {
      unlock(){} restoreVolume(){} play(...args){audio.push(args);} stopWin(){audio.push(['stop']);}
    },
    ResizeObserver:class {observe(){}}, setInterval(){},
    setTimeout:schedule, clearTimeout:key=>timers.delete(key),
    requestAnimationFrame:fn=>schedule(fn,16), cancelAnimationFrame:key=>timers.delete(key)
  });
  load(context,'app.js');
  function touch(type,target,x,y,pointerId=1){
    const event={isPrimary:pointerId===1,button:0,pointerId,pointerType:'touch',clientX:x,clientY:y,preventDefault(){}};
    if(type==='pointerdown')document.emit(type,event);
    $(target).emit(type,event);
  }
  return {$,advance,view,audio,touch,arrows,
    win:(repeat=false)=>document.emit('keydown',{key:'ArrowRight',repeat,preventDefault(){}}),
    hold:()=>touch('pointerdown','dpad',padCenter+55,padCenter),
    release:()=>touch('pointerup','dpad',padCenter+55,padCenter)
  };
}

function openStage() {
  return {...level(['#######','#.....#','#.....#','#.....#','#######'],{x:5,y:3}),players:[{x:1,y:2}]};
}

test('thumb pad turns within one touch, tolerates diagonal drift, and stops at the center or on release', () => {
  const {touch,$,advance,arrows,view}=game(false,[openStage()]);
  const moveCount=()=>Number($('moves').textContent);
  touch('pointerdown','dpad',90,90);
  advance(360);
  assert.equal(moveCount(),0);
  touch('pointermove','dpad',145,90);
  assert.equal(moveCount(),1);
  touch('pointermove','dpad',134,43);
  assert.equal(moveCount(),1);
  touch('pointermove','dpad',90,35);
  assert.equal(moveCount(),2);
  touch('pointermove','dpad',90,90);
  advance(500);
  assert.equal(moveCount(),2);
  assert.deepEqual([view.playerPoses[0].x,view.playerPoses[0].y],[2,1]);
  touch('pointerup','dpad',90,90);
  assert.equal($('dpad').hasPointerCapture(1),false);
  arrows[1].emit('click',{detail:0});
  assert.equal(moveCount(),3);
  touch('pointerdown','dpad',145,90);
  touch('pointercancel','dpad',145,90);
  advance(500);
  assert.equal(moveCount(),4);
});

test('board gestures ignore drift, long touches and extra fingers but accept a deliberate tap and swipe', () => {
  const {touch,$,advance,view}=game(false,[openStage()]);
  const moveCount=()=>Number($('moves').textContent);
  const {tile,ox,oy}=view.layout,x=ox+2.5*tile,y=oy+2.5*tile;
  touch('pointerdown','board',x,y);
  touch('pointermove','board',x+14,y);
  touch('pointerup','board',x,y);
  assert.equal(moveCount(),0);
  touch('pointerdown','board',x,y);
  advance(420);
  touch('pointerup','board',x,y);
  assert.equal(moveCount(),0);
  touch('pointerdown','board',x,y);
  touch('pointerdown','board',x+28,y,2);
  touch('pointerup','board',x,y);
  touch('pointerup','board',x+28,y,2);
  assert.equal(moveCount(),0);
  touch('pointerdown','board',x,y);
  touch('pointerup','board',x,y);
  assert.equal(moveCount(),1);
  touch('pointerdown','board',x,y);
  touch('pointermove','board',x+35,y);
  touch('pointerup','board',x+35,y);
  assert.equal(moveCount(),2);
  assert.equal(view.zoom,false);
  $('zoom').emit('click');
  assert.equal(view.zoom,true);
});

function progressStorage() {
  const stage='puzzle-boy.progress.v1.stage',clear=i=>`puzzle-boy.progress.v1.clear.${i}`;
  const values=new Map();
  const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  return {storage,stage,clear};
}

function selectStage($,floor){
  $('stages').emit('click');
  const stageGrid=$('panel-body').children.find(child=>child.className==='stage-group');
  stageGrid.children[floor-1].emit('click');
}

test('reopening skips a clear saved before the result and resumes an unfinished selected stage', () => {
  const {storage,stage,clear}=progressStorage();
  const stages=shortStages(4);
  const first=game(false,stages,storage);
  first.win();
  assert.equal(storage.getItem(clear(0)),'1');
  assert.ok(!first.$('panel').open);

  const reopened=game(false,stages,storage);
  assert.equal(reopened.$('floor-number').textContent,'02');
  assert.equal(reopened.$('completed').textContent,'1');
  selectStage(reopened.$,4);
  assert.equal(storage.getItem(stage),'3');
  selectStage(reopened.$,1);
  assert.equal(reopened.$('floor-number').textContent,'01');
  assert.equal(storage.getItem(stage),'3');

  const continued=game(false,stages,storage);
  assert.equal(continued.$('floor-number').textContent,'04');
  assert.equal(continued.$('moves').textContent,'0');
});

test('the next action reflects clears from other tabs, wraps to unfinished stages, and ends after all clears', () => {
  const {storage,stage,clear}=progressStorage();
  const stages=shortStages(4);
  const first=game(false,stages,storage);
  const second=game(false,stages,storage);
  selectStage(second.$,2);
  first.win();
  first.advance(912);
  second.win();
  first.$('panel-actions').children[0].emit('click');
  assert.equal(first.$('floor-number').textContent,'03');
  assert.equal(storage.getItem(clear(0)),'1');
  assert.equal(storage.getItem(clear(1)),'1');

  selectStage(first.$,4);
  first.win();
  first.advance(912);
  first.$('panel-actions').children[0].emit('click');
  assert.equal(first.$('floor-number').textContent,'03');
  first.win();
  first.advance(912);
  assert.deepEqual(first.$('panel-actions').children.map(b=>b.textContent),['閉じる']);
  const complete=game(false,stages,storage);
  assert.equal(complete.$('floor-number').textContent,'03');
  assert.equal(complete.$('completed').textContent,'4');
  assert.equal(storage.getItem(stage),'2');
});

test('invalid or unavailable progress storage does not prevent play', () => {
  const {storage,stage,clear}=progressStorage();
  storage.setItem(stage,'999');
  storage.setItem(clear(0),'broken');
  storage.setItem(clear(999),'1');
  const corrupt=game(false,shortStages(),storage);
  assert.equal(corrupt.$('floor-number').textContent,'01');
  assert.equal(corrupt.$('completed').textContent,'0');
  const deny=()=>{throw Error('Storage unavailable');};
  const unavailable=game(false,shortStages(),{getItem:deny,setItem:deny});
  unavailable.win();
  unavailable.advance(912);
  unavailable.$('panel-actions').children[0].emit('click');
  assert.equal(unavailable.$('floor-number').textContent,'02');
  assert.equal(unavailable.$('completed').textContent,'1');
});

function stoneLevel(row='#..~~...#'){
  return {...level(['#########',row,'#########'],{x:7,y:1}),blocks:[{x:2,y:1,w:2,h:1}]};
}

function observeStoneFrames(view){
  let frame;
  const {draw,floor,block,stoneImpact}=view;
  view.draw=function(...args){
    frame={open:[],filled:[],blocks:[],impacts:[],clips:0};
    return draw.apply(this,args);
  };
  view.floor=function(state,x,y,open){
    if(open)frame.open.push([x,y]);
    if(!open&&state.filled.includes(`${x},${y}`))frame.filled.push([x,y]);
    return floor.call(this,state,x,y,open);
  };
  view.block=function(stone,opacity){
    frame.blocks.push({x:stone.x,w:stone.w,opacity});
    return block.call(this,stone,opacity);
  };
  view.stoneImpact=function(stone,progress){
    frame.impacts.push(progress);
    return stoneImpact.call(this,stone,progress);
  };
  view.ctx.clip=()=>{frame.clips++;};
  return ()=>frame;
}

test('a wide stone braces, slides with the player, drops into open tiles, then settles as a bridge', () => {
  const {advance,view,win,audio}=game(false,[stoneLevel()]);
  const frame=observeStoneFrames(view);
  win();
  advance(16);
  assert.deepEqual(audio.at(-1),['sink',0]);
  assert.deepEqual(frame().blocks,[{x:2,w:2,opacity:1}]);
  assert.deepEqual(frame().open,[[3,1],[4,1]]);
  assert.equal(view.playerPoses[0].x,1);

  advance(80);
  const stone=frame().blocks[0];
  assert.ok(stone.x>2&&stone.x<3);
  assert.ok(Math.abs(stone.x-view.playerPoses[0].x-1)<1e-12);
  advance(160);
  assert.deepEqual(frame().open,[[3,1],[4,1]]);
  assert.equal(frame().clips,1);
  assert.equal(frame().blocks[0].x,3);
  assert.ok(frame().blocks[0].opacity<1);

  advance(32);
  assert.deepEqual(frame().open,[]);
  assert.deepEqual(frame().filled,[[3,1],[4,1]]);
  assert.deepEqual(frame().blocks,[]);
  assert.equal(frame().impacts.length,1);
  advance(320);
  assert.equal(view.hasStoneDrop(),false);
  assert.deepEqual(frame().impacts,[]);
});

test('rapid movement settles its bridge before entry, Undo clears the fall, and reduced motion skips it', () => {
  const fast=game(false,[stoneLevel()]);
  const frame=observeStoneFrames(fast.view);
  fast.win();
  fast.win();
  fast.advance(16);
  assert.equal(fast.$('moves').textContent,'2');
  assert.deepEqual(frame().open,[]);
  assert.deepEqual(frame().filled,[[3,1],[4,1]]);

  const reverted=game(false,[stoneLevel()]);
  const revertedFrame=observeStoneFrames(reverted.view);
  reverted.win();
  reverted.advance(208);
  reverted.$('undo').emit('click');
  reverted.advance(600);
  assert.equal(reverted.view.hasStoneDrop(),false);
  assert.deepEqual(revertedFrame().blocks,[{x:2,w:2,opacity:1}]);
  assert.deepEqual(revertedFrame().filled,[]);

  const reduced=game(true,[stoneLevel()]);
  const reducedFrame=observeStoneFrames(reduced.view);
  reduced.win();
  assert.equal(reduced.view.hasStoneDrop(),false);
  assert.deepEqual(reducedFrame().filled,[[3,1],[4,1]]);
  assert.deepEqual(reducedFrame().impacts,[]);

  const ordinary=game(false,[stoneLevel('#..~....#')]);
  ordinary.win();
  ordinary.advance(160);
  assert.equal(ordinary.view.hasStoneDrop(),false);
  assert.deepEqual(ordinary.audio.at(-1),['push',0]);

  const chain=game(false,[stoneLevel('#...~~..#')]);
  const chainFrame=observeStoneFrames(chain.view);
  chain.win();
  chain.advance(48);
  const x=chainFrame().blocks[0].x;
  assert.ok(x>2&&x<3);
  chain.win();
  chain.advance(16);
  assert.equal(chainFrame().blocks[0].x,x);
  assert.deepEqual(chainFrame().open,[[4,1],[5,1]]);

  const held=game(false,[stoneLevel()]);
  held.win();
  held.advance(160);
  held.win(true);
  assert.equal(held.$('moves').textContent,'1');
  held.advance(120);
  held.win(true);
  assert.equal(held.$('moves').textContent,'2');

  const touch=game(false,[stoneLevel('#...~~..#')]);
  touch.hold();
  touch.advance(475);
  assert.equal(touch.$('moves').textContent,'2');
  assert.ok(touch.view.timeUntilStoneLanding()>0);
  touch.advance(120);
  assert.equal(touch.$('moves').textContent,'3');
  touch.release();
  touch.advance(600);
  assert.equal(touch.$('moves').textContent,'3');

  const reset=game(false,[stoneLevel()]);
  reset.win();
  reset.advance(208);
  reset.$('reset').emit('click');
  reset.$('panel-actions').children.at(-1).emit('click');
  reset.advance(600);
  assert.equal(reset.$('moves').textContent,'0');
  assert.equal(reset.view.hasStoneDrop(),false);
});

test('landing times the fanfare and leaves the celebration visible behind the single next action', () => {
  const {$,advance,view,audio,win}=game();
  win();
  assert.deepEqual(audio.at(-1),['win',.132]);
  assert.equal(view.arrival.startedAt,132);
  assert.equal($('goal-celebration').hidden,false);
  advance(911);
  assert.ok(!$('panel').open);
  advance(1);
  assert.equal($('panel').open,true);
  assert.equal($('close-panel').hidden,true);
  assert.ok(view.hasGoalEffect());
  const buttons=$('panel-actions').children;
  assert.deepEqual(buttons.map(button=>button.textContent),['次のステージへ']);
  buttons[0].emit('click');
  buttons[0].emit('click');
  assert.equal($('floor-number').textContent,'02');
  assert.equal($('moves').textContent,'0');
  assert.equal(view.hasGoalEffect(),false);
  assert.deepEqual(audio.at(-1),['stop']);
  win();
  advance(912);
  assert.deepEqual($('panel-actions').children.map(button=>button.textContent),['閉じる']);
});

test('undo cancels pending results and reduced motion shows the result with a short static glow', () => {
  const normal=game();
  normal.win();
  normal.$('undo').emit('click');
  normal.advance(3000);
  assert.ok(!normal.$('panel').open);
  assert.equal(normal.$('moves').textContent,'0');
  assert.equal(normal.view.hasGoalEffect(),false);
  assert.ok(normal.audio.some(([event])=>event==='stop'));
  const reduced=game(true);
  reduced.win();
  assert.deepEqual(reduced.audio.at(-1),['win',0]);
  assert.equal(reduced.view.arrival.duration,180);
  reduced.advance(180);
  assert.equal(reduced.$('panel').open,true);
  assert.equal(reduced.view.hasGoalEffect(),false);
});

test('the original stereo PCM schedules and stops through the game audio controls', () => {
  const scheduled=[], stops=[];
  const gain=()=>({gain:{setTargetAtTime(){},setValueAtTime(){},cancelScheduledValues(){}},connect(){},disconnect(){}});
  const audioContext={
    state:'running',currentTime:4,createGain:gain,
    createBuffer(channels,length,rate){
      assert.deepEqual([channels,length,rate],[2,75600,24000]);
      const samples=Array.from({length:channels},()=>new Float32Array(length));
      return {samples,getChannelData:channel=>samples[channel]};
    },
    createBufferSource(){return {connect(){},disconnect(){},start:at=>scheduled.push(at),stop:at=>stops.push(at)};}
  };
  const context=vm.createContext({atob});
  load(context,'victory-audio.js','audio.js');
  const effects=new context.PuzzleEffects();
  effects.context=audioContext;effects.master=gain();
  effects.play('win',.132);
  const [left,right]=effects.winBuffer.samples;
  assert.ok(left.some((sample,i)=>sample!==right[i]));
  assert.ok(left.every(sample=>Number.isFinite(sample)&&Math.abs(sample)<1));
  assert.deepEqual(scheduled,[4.132]);
  effects.toggle();
  assert.equal(effects.winVoice,null);
  effects.play('win');
  assert.deepEqual(scheduled,[4.132]);
  assert.deepEqual(stops,[4.045]);
});
