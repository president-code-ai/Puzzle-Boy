(function(root){
  'use strict';
  const E=root.PuzzleEngine;
  const sprites=root.document.getElementById('board-sprites');
  const lerp=(a,b,t)=>a+(b-a)*t;
  const noise=(x,y)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);};
  const clamp=t=>Math.min(1,Math.max(0,t));
  const smooth=t=>t*t*(3-2*t);
  const stoneFallDuration=105,stoneImpactDuration=310;
  const inside=(block,x,y)=>x>=block.x&&x<block.x+block.w&&y>=block.y&&y<block.y+block.h;
  function playerPose(player,previous,origin,progress){
    const resting={x:player.x,y:player.y,hop:0,lean:0,route:[]};
    if(!previous||progress>=1)return resting;
    const from=origin||previous;
    const route=origin?.route||[player];
    const distances=route.map((point,i)=>{
      const start=route[i-1]||from;
      return Math.hypot(point.x-start.x,point.y-start.y);
    });
    const total=distances.reduce((sum,value)=>sum+value,0);
    if(!total)return resting;
    let advance=progress*total,index=0;
    while(index<distances.length-1&&advance>=distances[index])advance-=distances[index++];
    const start=route[index-1]||from,end=route[index];
    const phase=distances[index]?advance/distances[index]:1;
    const step=Math.sin(phase*Math.PI);
    return {
      x:lerp(start.x,end.x,phase),y:lerp(start.y,end.y,phase),
      hop:lerp(from.hop||0,0,progress)+step*.047,
      lean:lerp(from.lean||0,0,progress)+step*Math.sign(end.x-start.x)*.105,
      route:route.slice(index)
    };
  }
  class BoardView{
    constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.zoom=false;this.camera=null;this.layout=null;this.arrival=null;this.stoneDrops=[];this.motionQuery=root.matchMedia('(prefers-reduced-motion: reduce)');this.reduced=this.motionQuery.matches;this.motionQuery.addEventListener?.('change',e=>{this.reduced=e.matches;});}
    preparePlayerMotion(state,previous){
      // Keep the turns still ahead of the sprite, even if another input arrives before it is drawn.
      this.playerPoses=state.players.map((player,i)=>{
        const from=this.playerPoses?.[i]||previous.players[i];
        const route=[...(from.route||[])];
        const end=route.at(-1)||from;
        if(end.x!==player.x||end.y!==player.y)route.push({x:player.x,y:player.y});
        return {...from,route};
      });
      return this.playerPoses;
    }
    stoneTravel(progress){return smooth(clamp((progress-.14)/.86));}
    beginStoneDrop(state,previous,now,slide){
      if(this.reduced)return;
      const index=state.blocks.findIndex((block,i)=>block.sunk&&!previous.blocks[i].sunk);
      if(index<0)return;
      const via=previous.blocks[index],from=this.blockPoses?.[index]||via;
      const unfinished=Math.hypot(via.x-from.x,via.y-from.y);
      const impact=slide+stoneFallDuration;
      this.stoneDrops.push({block:state.blocks[index],from,via,split:unfinished/(unfinished+1),startedAt:now,slide,impact,duration:impact+stoneImpactDuration});
    }
    settleOccupiedDrops(state,now){
      for(const drop of this.stoneDrops){
        if(now>=drop.startedAt+drop.impact)continue;
        const occupies=([x,y])=>inside(drop.block,x,y);
        const actor=state.players.some(p=>!p.out&&inside(drop.block,p.x,p.y));
        const stone=state.blocks.some(b=>!b.sunk&&E.blockCells(b).some(occupies));
        const rotor=state.rotors.some(r=>E.rotorCells(r).some(occupies));
        if(actor||stone||rotor)drop.startedAt=now-drop.impact;
      }
    }
    hasStoneDrop(now=performance.now()){
      return !this.reduced&&this.stoneDrops.some(drop=>now<drop.startedAt+drop.duration);
    }
    timeUntilStoneLanding(now=performance.now()){
      if(this.reduced)return 0;
      return this.stoneDrops.reduce((wait,drop)=>Math.max(wait,drop.startedAt+drop.impact-now),0);
    }
    clearStoneDrops(){this.stoneDrops.length=0;}
    beginGoalEffect(exit,full=false,delay=0){
      const duration=this.reduced?180:full?2350:450;
      this.arrival={x:exit.x,y:exit.y,full,startedAt:performance.now()+delay,duration};
      return delay+(this.reduced?180:full?780:duration);
    }
    clearGoalEffect(){this.arrival=null;}
    hasGoalEffect(now=performance.now()){return !!this.arrival&&now<this.arrival.startedAt+this.arrival.duration;}
    clearTileWave(state,elapsed,openHoles){
      const arrival=this.arrival,progress=elapsed/690;
      if(!arrival?.full||this.reduced||progress<=0||progress>=1)return;
      const rows=state.level.rows,width=rows[0].length,height=rows.length;
      const x=arrival.x+.5,y=arrival.y+.5;
      const reach=Math.hypot(Math.max(x,width-x),Math.max(y,height-y));
      const band=Math.max(1.45,reach*.19),radius=(reach+band)*progress;
      const power=Math.min(1,progress*14)*(1-progress*.24);
      const c=this.ctx;
      c.save();
      for(let row=0;row<height;row++)for(let col=0;col<width;col++){
        const distance=Math.hypot(col-arrival.x,row-arrival.y);
        const strength=1-Math.abs(distance-radius)/band;
        if(strength<=0)continue;
        const tile=E.tile(state,col,row);
        if(tile==='#'||tile==='~'||openHoles.some(drop=>inside(drop.block,col,row)))continue;
        c.globalAlpha=strength**.72*power*.88;
        this.round(col+.032,row+.032,.936,.918,.045,'#ffd781');
        c.globalAlpha=strength**2*power*.74;c.lineWidth=.035;
        this.round(col+.087,row+.075,.826,.81,.035,'#fff0b4','#fff8dc');
      }
      c.restore();
    }
    goalEffect(state,elapsed,openHoles){
      const arrival=this.arrival;if(!arrival)return;
      if(elapsed<0)return;
      if(elapsed>=arrival.duration){this.arrival=null;return;}
      const c=this.ctx,x=arrival.x+.5,y=arrival.y+.5;
      const p=clamp(elapsed/arrival.duration),pulse=clamp(elapsed/800);
      const radius=this.reduced?1.4:arrival.full?1.25+pulse*2:.8+p*1.5;
      const glow=c.createRadialGradient(x,y,0,x,y,radius);
      glow.addColorStop(0,'#fff5cbef');glow.addColorStop(.45,'#f8d47c64');glow.addColorStop(1,'#edc57600');
      c.save();
      c.globalAlpha=this.reduced?.68:arrival.full?Math.sin(pulse*Math.PI)*.9:Math.sin(Math.PI*p)*.9;
      this.oval(x,y,radius,radius*.85,glow);
      if(this.reduced){c.restore();return;}
      if(!arrival.full){
        c.strokeStyle='#ffe5a6';c.lineWidth=.05*(1-p)+.015;c.beginPath();
        c.ellipse(x,y,.42+p*1.6,.28+p*1.1,0,0,Math.PI*2);c.stroke();
        for(let i=0;i<9;i++){
          const angle=i*2.39996,reach=.35+p*(1.2+(i%3)*.3);
          const px=x+Math.cos(angle)*reach,py=y+Math.sin(angle)*reach-p*.45,r=(.09+(i%3)*.025)*(1-p*.65);
          this.path([[px-r,py],[px,py-r*1.5],[px+r,py],[px,py+r*1.5]],i%3?'#ffe6a3':'#bde3bb');
        }
        c.restore();return;
      }
      const rows=state.level.rows.length,cols=state.level.rows[0].length;
      const edge=clamp((elapsed-90)/1490),shine=Math.min(1,edge*5)*(1-edge)**1.2;
      c.globalAlpha=shine*.39;c.lineWidth=.24;
      this.round(-.14,-.16,cols+.28,rows+.31,.22,null,'#ffbb57');
      c.globalAlpha=shine;c.lineWidth=.073;
      this.round(-.14,-.16,cols+.28,rows+.31,.22,null,'#fff2b7');
      this.clearBeams(state,elapsed,openHoles);
      this.confetti(elapsed,cols,rows);
      c.restore();
    }
    clearBeams(state,elapsed,openHoles){
      const origin=this.arrival;
      const anchors=[origin];
      const bridges=state.blocks.filter(b=>b.sunk)
        .map(b=>({x:b.x+Math.floor((b.w-1)/2),y:b.y+Math.floor((b.h-1)/2)}));
      for(const tile of [...bridges,...state.rotors]){
        if(anchors.length===3)break;
        if(openHoles.some(drop=>inside(drop.block,tile.x,tile.y)))continue;
        if(anchors.every(a=>Math.hypot(a.x-tile.x,a.y-tile.y)>=1.8))anchors.push(tile);
      }
      const reach=Math.hypot(state.level.rows[0].length,state.level.rows.length);
      anchors.forEach((tile,i)=>{
        const age=elapsed-Math.hypot(tile.x-origin.x,tile.y-origin.y)/reach*410;
        this.clearBeam(tile,age,i===0);
      });
    }
    clearBeam(tile,elapsed,primary){
      const t=elapsed/1560;
      if(t<=0||t>=1)return;
      const c=this.ctx,x=tile.x+.5,y=tile.y+.57;
      const fade=Math.min(1,t*12)*(1-t)**1.28*(primary?1:.86);
      const top=y-(primary?3.85:3.05)-Math.sin(Math.PI*t)*.88;
      const light=c.createLinearGradient(x,top,x,y);
      light.addColorStop(0,'#ffe9a100');light.addColorStop(.44,'#ffca6964');light.addColorStop(1,'#ffe5a2ea');
      c.globalAlpha=fade;
      this.path([[x-1.07,top],[x+1.07,top],[x+.21,y],[x-.21,y]],light);
      this.path([[x-.39,top],[x+.39,top],[x+.09,y],[x-.09,y]],light);
      const radius=.40+t*1.32;
      c.strokeStyle='#fff0b7';c.lineWidth=.052*(1-t*.55);
      c.beginPath();c.ellipse(x,y,radius,radius*.39,0,0,Math.PI*2);c.stroke();
      c.globalAlpha=fade*.52;
      c.beginPath();c.ellipse(x,y,radius*.74,radius*.28,0,0,Math.PI*2);c.stroke();
      c.globalAlpha=fade;
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4+t*.5;
        const distance=.14+t*(.73+noise(tile.x+i,tile.y)*.8);
        const px=x+Math.cos(angle)*distance;
        const py=y-.26-t*(1+noise(i,tile.x+tile.y)*2.4)+Math.sin(angle)*distance*.25;
        const size=(i%3===0?.082:.056)*(1-t*.62);
        this.path([[px,py-size*1.65],[px+size,py],[px,py+size*1.65],[px-size,py]],'#fff4cb');
      }
    }
    confetti(elapsed,cols,rows){
      const c=this.ctx,colors=['#ffe099','#fff1c7','#efac68','#b4e6c8','#faf4dc'];
      for(let i=0;i<52;i++){
        const age=(elapsed-145-noise(i,2)*470)/1000;
        if(age<=0||age>1.5)continue;
        const side=i%2?1:-1;
        const x=(side<0?.25:cols-.25)-side*age*cols*(.17+noise(i,3)*.42);
        const y=rows*(.65+noise(i,4)*.3)-age*(3.7+noise(i,5)*4.4)+age*age*3.45;
        const size=.084+noise(i,6)*.074;
        c.save();c.translate(x,y);c.rotate(age*(i%3-1)*5+i);
        c.globalAlpha=Math.min(1,age*9,(1.5-age)*3);
        c.fillStyle=colors[i%colors.length];
        c.fillRect(-size/2,-size,size*(.44+.56*Math.abs(Math.cos(age*8+i))),size*1.55);
        c.restore();
      }
    }
    resize(){const box=this.canvas.getBoundingClientRect(),d=Math.min(root.devicePixelRatio||1,2);this.width=box.width;this.height=box.height;this.dpr=d;if(this.canvas.width!==Math.round(box.width*d)||this.canvas.height!==Math.round(box.height*d)){this.canvas.width=Math.round(box.width*d);this.canvas.height=Math.round(box.height*d);} }
    round(x,y,w,h,r,fill,stroke){const c=this.ctx;c.beginPath();c.roundRect(x,y,w,h,Math.max(0,r));if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}}
    oval(x,y,rx,ry,fill){const c=this.ctx;c.beginPath();c.ellipse(x,y,Math.max(0,rx),Math.max(0,ry),0,0,Math.PI*2);c.fillStyle=fill;c.fill();}
    path(points,fill,stroke){const c=this.ctx;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}}
    draw(s,previous=null,progress=1,event='walk',origins=null){
      this.resize();if(!this.width||!this.height)return;
      const c=this.ctx;c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.width,this.height);
      const rows=s.level.rows,cols=rows[0].length,h=rows.length;
      const gutter=Math.max(14,this.width*.07),vertical=82+this.height*.08;
      const tile=Math.max(1,Math.min((this.width-2*gutter)/cols,(this.height-vertical)/h))*(this.zoom?1.8:1);
      const poses=s.players.map((player,i)=>playerPose(player,previous?.players[i],origins?.[i],progress));
      this.playerPoses=poses;
      const following=poses[s.active],oldFocus=origins?.[previous?.active]||previous?.players[previous.active]||following;
      const px=previous?.active!==s.active?lerp(oldFocus.x,following.x,progress):following.x;
      const py=previous?.active!==s.active?lerp(oldFocus.y,following.y,progress):following.y;
      let ox=(this.width-cols*tile)/2,oy=(this.height-h*tile)/2+4;
      if(this.zoom){ox=Math.min(16,Math.max(this.width-cols*tile-16,this.width/2-(px+.5)*tile));oy=Math.min(55,Math.max(this.height-h*tile-35,this.height/2-(py+.5)*tile));}
      this.layout={tile,ox,oy,cols,rows:h};
      c.save();c.translate(ox,oy);c.scale(tile,tile);c.lineWidth=.035;
      c.save();c.shadowColor='#020b0ae0';c.shadowBlur=tile*.55*this.dpr;c.shadowOffsetY=tile*.21*this.dpr;
      this.round(-.16,-.07,cols+.32,h+.29,.22,'#101e1a');c.restore();
      this.round(-.14,-.16,cols+.28,h+.31,.21,'#213932','#9bb69250');
      const now=performance.now();
      this.stoneDrops=this.reduced?[]:this.stoneDrops.filter(drop=>now<drop.startedAt+drop.duration);
      const openHoles=this.stoneDrops.filter(drop=>now<drop.startedAt+drop.impact);
      for(let y=0;y<h;y++)for(let x=0;x<cols;x++)this.floor(s,x,y,openHoles.length>0&&openHoles.some(drop=>inside(drop.block,x,y)));
      const arrivalElapsed=this.arrival?now-this.arrival.startedAt:-1;
      this.clearTileWave(s,arrivalElapsed,openHoles);
      this.exit(s.level.exit);
      for(let y=0;y<h;y++)for(let x=0;x<cols;x++)if(rows[y][x]==='#')this.wall(x,y,rows);
      this.blockPoses=s.blocks.map((b,i)=>{
        const old=previous?.blocks[i];
        return b.sunk||!old?b:{...b,x:lerp(old.x,b.x,progress),y:lerp(old.y,b.y,progress)};
      });
      for(const pose of this.blockPoses)if(!pose.sunk)this.block(pose,1);
      for(const drop of this.stoneDrops)this.drawStoneDrop(drop,now-drop.startedAt);
      s.rotors.forEach((r,i)=>{const old=previous?.rotors[i];let offset=0;if(old&&progress<1&&event==='rotate'){const d=(r.arms[0]-old.arms[0]+4)%4;offset=(d===3?-1:d)*(1-progress)*(-Math.PI/2);}this.rotor(r,offset);});
      s.players.forEach((p,i)=>{const old=previous?.players[i];if(p.out&&(!old||old.out||progress===1))return;this.person(poses[i],i,i===s.active,p.out?1-progress**3:1);});
      this.goalEffect(s,arrivalElapsed,openHoles);
      c.restore();
    }
    floor(s,x,y,openHole=false){
      const c=this.ctx,t=openHole?'~':E.tile(s,x,y),variation=noise(x,y);
      if(t==='#')return;
      if(t==='~'){
        this.round(x+.014,y+.014,.972,.972,.065,'#263b37');
        const depth=c.createLinearGradient(x,y+.08,x,y+.91);
        depth.addColorStop(0,'#050f10');depth.addColorStop(.8,'#0c1a1d');depth.addColorStop(1,'#17383a');
        this.round(x+.055,y+.08,.89,.85,.045,depth);
        if(variation>.4)this.oval(x+.5,y+.79,.28,.018,'#68c0af38');
        return;
      }
      const shade=Math.round(107+variation*15);
      this.round(x+.012,y+.012,.976,.976,.045,`rgb(${shade+9},${shade+12},${shade+1})`);
      this.round(x+.038,y+.038,.924,.89,.039,'#c8c7a410');
      c.fillStyle='#e7e4bd33';c.fillRect(x+.095,y+.045,.8,.022);
      c.fillStyle='#050e0b35';c.fillRect(x+.07,y+.925,.86,.033);
      if(variation>.66){
        c.strokeStyle='#303a333a';c.lineWidth=.018;c.beginPath();
        c.moveTo(x+.08,y+.64);c.lineTo(x+.18,y+.7);c.lineTo(x+.17,y+.79);c.lineTo(x+.24,y+.83);c.stroke();
      }
      if(s.filled.includes(`${x},${y}`)){
        this.round(x+.052,y+.052,.896,.89,.06,'#b09267','#342e23');
        this.round(x+.15,y+.15,.70,.69,.05,null,'#e4c38975');
      }
    }
    wall(x,y,rows){
      const c=this.ctx,n=noise(x,y),edge=rows[y+1]?.[x]!=='#';
      c.save();c.translate(x,y);c.lineWidth=.024;
      this.round(.015,-.035,.97,1.015,.075,edge?'#192e2e':'#223937');
      const face=c.createLinearGradient(0,0,.74,.77);
      face.addColorStop(0,n>.5?'#718776':'#657f73');face.addColorStop(.29,'#4b695f');face.addColorStop(1,'#304b46');
      this.round(.026,-.105,.948,.924,.082,face,'#91a99160');
      this.path([[.04,.08],[.14,-.065],[.84,-.065],[.94,.04],[.86,.11],[.16,.11]],'#b3c1a024');
      this.path([[.05,.69],[.17,.76],[.82,.76],[.95,.68],[.95,.79],[.05,.79]],'#0a211d58');
      if(n>.54){
        this.oval(.25,.12,.16,.075,'#83934e9f');this.oval(.16,.19,.092,.05,'#738545aa');this.oval(.35,.1,.08,.04,'#a2a96660');
      }
      if(edge){c.fillStyle='#a9b29625';c.fillRect(.12,.84,.76,.024);}
      c.restore();
    }
    drawStoneDrop(drop,elapsed){
      const {block,from,via,split,slide,impact}=drop;
      if(elapsed<slide){
        const travel=this.stoneTravel(elapsed/slide);
        const first=travel<split;
        const start=first?from:via,end=first?via:block;
        const phase=first?travel/split:(travel-split)/(1-split);
        this.block({...block,x:lerp(start.x,end.x,phase),y:lerp(start.y,end.y,phase)},1);
        return;
      }
      if(elapsed>=impact){
        this.stoneImpact(block,clamp((elapsed-impact)/stoneImpactDuration));
        return;
      }
      const fall=(elapsed-slide)/stoneFallDuration,depth=fall**1.6;
      const c=this.ctx,{x,y,w,h}=block,cx=x+w/2,bottom=y+h*.88;
      c.save();
      c.beginPath();c.roundRect(x+.021,y-.105,w-.042,h+.067,.08);c.clip();
      c.translate(cx,bottom+depth*.12);c.scale(1-depth*.08,1-depth*.68);c.translate(-cx,-bottom);
      this.block(block,1-smooth(clamp((fall-.66)/.34)));
      c.restore();
    }
    stoneImpact(block,progress){
      const c=this.ctx,{x,y,w,h}=block,cx=x+w/2,cy=y+h/2;
      const fade=(1-progress)**2,spread=1-(1-progress)**2;
      c.save();c.globalAlpha=fade*.2;
      this.round(x+.075,y+.08,w-.15,h-.16,.06,'#fff0bd');
      c.globalAlpha=fade*.67;c.lineWidth=.045*(1-progress)+.012;
      this.round(x+.06-spread*.16,y+.06-spread*.12,w-.12+spread*.32,h-.12+spread*.24,.09,null,'#f6d9a0');
      for(let i=0;i<14;i++){
        const angle=i*2.39996,pace=.27+noise(i,8)*.38,rise=.17+noise(i,5)*.36;
        const px=cx+Math.cos(angle)*(w*.4+pace*spread);
        const py=cy+Math.sin(angle)*(h*.38+pace*spread*.66)-Math.sin(progress*Math.PI)*rise;
        const size=(.034+noise(i,9)*.060)*(1-progress*.64);
        c.globalAlpha=fade*(.40+noise(i,7)*.45);
        this.oval(px,py,size,size*.62,i%3?'#e4c197':'#a69b7c');
      }
      c.restore();
    }
    block(b,alpha){
      const c=this.ctx,{x,y,w,h}=b;c.save();c.translate(x,y);c.globalAlpha=alpha;c.lineWidth=.026;
      this.round(.075,.065,w-.08,h-.025,.11,'#0f1714a0');
      this.round(.045,-.035,w-.09,h+.01,.08,'#67492f');
      const stone=c.createLinearGradient(0,0,w,h);
      stone.addColorStop(0,'#f0d7a1');stone.addColorStop(.52,'#ccaa77');stone.addColorStop(1,'#b48d5f');
      this.round(.045,-.093,w-.09,h-.106,.082,stone,'#ffe7af');
      this.round(.125,-.005,w-.25,h-.275,.043,null,'#775936aa');
      this.round(.16,.028,w-.32,h-.341,.038,null,'#fff1c352');
      c.strokeStyle='#795f3e7a';
      for(let i=1;i<w;i++){c.beginPath();c.moveTo(i,-.078);c.lineTo(i,h-.207);c.stroke();}
      for(let i=1;i<h;i++){c.beginPath();c.moveTo(.054,i-.14);c.lineTo(w-.054,i-.14);c.stroke();}
      for(let row=0;row<h;row++)for(let col=0;col<w;col++){
        const cx=col+.5,cy=row+.35;
        this.path([[cx-.145,cy],[cx,cy-.145],[cx+.145,cy],[cx,cy+.145]],'#805c3d','#f1d5a0');
        this.oval(cx,cy,.046,.046,'#edc98d');
      }
      c.restore();
    }
    rotor(r,offset){const c=this.ctx,x=r.x+.5,y=r.y+.5;c.save();c.translate(x,y);this.oval(.03,.1,.34,.29,'#122b2370');c.rotate(offset);
      r.arms.forEach(a=>{c.save();c.rotate(a*Math.PI/2);c.lineWidth=.024;
        this.round(-.247,-1.385,.494,1.48,.09,'#16403c');
        const enamel=c.createLinearGradient(-.24,-1.1,.24,-.8);
        enamel.addColorStop(0,'#b5e8d4');enamel.addColorStop(.23,'#6cd3bc');enamel.addColorStop(.72,'#3b9686');enamel.addColorStop(1,'#2f776e');
        this.round(-.226,-1.422,.452,1.45,.07,enamel,'#b7dabe8c');
        this.round(-.073,-1.24,.146,.91,.047,'#14565081','#a0decc82');
        this.round(-.195,-1.344,.39,.13,.038,'#e1b77c','#74563c');this.oval(0,-1.279,.042,.042,'#795b3c');
        c.restore();
      });
      this.oval(0,-.045,.305,.305,'#b79b5b');this.oval(0,-.08,.25,.25,'#e4c681');this.oval(0,-.1,.16,.16,'#897444');this.oval(-.02,-.125,.105,.105,'#c5ad70');c.strokeStyle='#ecd89a';c.lineWidth=.025;c.beginPath();c.moveTo(-.06,-.15);c.lineTo(.04,-.07);c.stroke();c.restore();
    }
    exit(e){
      const c=this.ctx,x=e.x,y=e.y;c.save();c.translate(x,y);c.lineWidth=.032;
      const glow=c.createRadialGradient(.5,.48,.3,.5,.48,.75);
      glow.addColorStop(0,'#ffd77aa6');glow.addColorStop(1,'#ffd77a00');
      this.oval(.5,.48,.75,.75,glow);
      this.round(.045,.045,.91,.9,.12,'#635035','#f1c877');
      for(let i=0;i<4;i++){
        const yy=.14+i*.175;
        this.round(.135,yy,.73,.166,.03,['#fff1bb','#f6d999','#e6bc7b','#d2a36a'][i]);
        c.fillStyle='#99663c';c.fillRect(.145,yy+.132,.71,.039);
      }
      c.lineJoin='round';c.lineCap='round';c.lineWidth=.055;
      this.path([[.5,.28],[.715,.51],[.63,.51],[.63,.66],[.37,.66],[.37,.51],[.285,.51]],'#3e2b26','#fff2c6');
      c.restore();
    }
    person(pose,index,active,alpha){
      const {x,y,hop,lean}=pose,c=this.ctx,frame=index%4;
      c.save();c.globalAlpha=alpha;c.translate(x,y);
      this.oval(.52,.81,.36,.14,'#0a1d17ac');
      if(active){
        c.beginPath();c.ellipse(.5,.81,.419,.16,0,0,Math.PI*2);
        c.lineWidth=.075;c.strokeStyle='#252219';c.stroke();
        c.lineWidth=.038;c.strokeStyle='#ffe291';c.stroke();
      }
      c.save();c.translate(.5,.81);c.rotate(lean);c.translate(-.5,-.81);
      if(sprites?.naturalWidth){
        const size=sprites.naturalWidth/2;
        c.drawImage(sprites,(frame%2)*size,Math.floor(frame/2)*size,size,size,-.005,-.156-hop,1.01,1.01);
      }else{
        this.oval(.5,.44-hop,.289,.345,['#ffcf7e','#a5d382','#d2aae1','#ec9e70'][frame]);
        this.oval(.41,.41-hop,.03,.044,'#374335');this.oval(.59,.41-hop,.03,.044,'#374335');
      }
      c.restore();
      if(active){
        c.lineWidth=.027;
        this.path([[.402,-.178-hop],[.598,-.178-hop],[.5,-.076-hop]],'#ffe291','#302619');
      }
      c.restore();
    }
    cellAt(clientX,clientY){if(!this.layout)return null;const r=this.canvas.getBoundingClientRect(),{tile,ox,oy}=this.layout;const x=Math.floor((clientX-r.left-ox)/tile),y=Math.floor((clientY-r.top-oy)/tile);return{x,y};}
  }
  root.PuzzleBoardView=BoardView;
})(globalThis);
