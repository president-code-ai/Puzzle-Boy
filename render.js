(function(root){
  'use strict';
  const E=root.PuzzleEngine;
  const sprites=root.document.getElementById('board-sprites');
  const lerp=(a,b,t)=>a+(b-a)*t;
  const noise=(x,y)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);};
  class BoardView{
    constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.zoom=false;this.camera=null;this.layout=null;this.arrival=null;this.motionQuery=root.matchMedia('(prefers-reduced-motion: reduce)');this.reduced=this.motionQuery.matches;this.motionQuery.addEventListener?.('change',e=>{this.reduced=e.matches;});}
    beginGoalEffect(exit,full=false){const duration=this.reduced?180:full?850:450;this.arrival={x:exit.x,y:exit.y,full,startedAt:performance.now(),duration};return duration;}
    clearGoalEffect(){this.arrival=null;}
    hasGoalEffect(now=performance.now()){return !!this.arrival&&now<this.arrival.startedAt+this.arrival.duration;}
    goalEffect(){
      const a=this.arrival;if(!a)return;const p=Math.max(0,Math.min(1,(performance.now()-a.startedAt)/a.duration));if(p>=1){this.arrival=null;return;}
      const c=this.ctx;c.save();c.translate(a.x+.5,a.y+.5);c.globalAlpha=this.reduced?.55:Math.sin(Math.PI*p)*.9;
      const radius=this.reduced?1.1:.8+p*1.5,glow=c.createRadialGradient(0,0,0,0,0,radius);glow.addColorStop(0,'#fff2bc9c');glow.addColorStop(.4,'#f8d47c50');glow.addColorStop(1,'#edc57600');this.oval(0,0,radius,radius,glow);
      if(!this.reduced){
        c.strokeStyle='#ffe5a6';c.lineWidth=.05*(1-p)+.015;c.beginPath();c.ellipse(0,0,.42+p*1.6,.28+p*1.1,0,0,Math.PI*2);c.stroke();
        for(let i=0;i<(a.full?16:9);i++){const angle=i*2.39996,reach=.35+p*(1.2+(i%3)*.3),x=Math.cos(angle)*reach,y=Math.sin(angle)*reach-p*.45,r=(.09+(i%3)*.025)*(1-p*.65);c.fillStyle=i%3?'#ffe6a3':'#bde3bb';this.path([[x-r,y],[x,y-r*1.5],[x+r,y],[x,y+r*1.5]],c.fillStyle);}
      }
      c.restore();
    }
    resize(){const box=this.canvas.getBoundingClientRect(),d=Math.min(root.devicePixelRatio||1,2);this.width=box.width;this.height=box.height;this.dpr=d;if(this.canvas.width!==Math.round(box.width*d)||this.canvas.height!==Math.round(box.height*d)){this.canvas.width=Math.round(box.width*d);this.canvas.height=Math.round(box.height*d);} }
    round(x,y,w,h,r,fill,stroke){const c=this.ctx;c.beginPath();c.roundRect(x,y,w,h,Math.max(0,r));if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}}
    oval(x,y,rx,ry,fill){const c=this.ctx;c.beginPath();c.ellipse(x,y,Math.max(0,rx),Math.max(0,ry),0,0,Math.PI*2);c.fillStyle=fill;c.fill();}
    path(points,fill,stroke){const c=this.ctx;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}}
    draw(s,previous=null,progress=1,event='walk'){
      this.resize();if(!this.width||!this.height)return;
      const c=this.ctx;c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.width,this.height);
      const rows=s.level.rows,cols=rows[0].length,h=rows.length;
      const gutter=Math.max(14,this.width*.07),vertical=82+this.height*.08;
      const tile=Math.max(1,Math.min((this.width-2*gutter)/cols,(this.height-vertical)/h))*(this.zoom?1.8:1);
      const p=s.players[s.active],oldp=previous?.players[s.active];
      const px=oldp?lerp(oldp.x,p.x,progress):p.x,py=oldp?lerp(oldp.y,p.y,progress):p.y;
      let ox=(this.width-cols*tile)/2,oy=(this.height-h*tile)/2+4;
      if(this.zoom){ox=Math.min(16,Math.max(this.width-cols*tile-16,this.width/2-(px+.5)*tile));oy=Math.min(55,Math.max(this.height-h*tile-35,this.height/2-(py+.5)*tile));}
      this.layout={tile,ox,oy,cols,rows:h};
      c.save();c.translate(ox,oy);c.scale(tile,tile);c.lineWidth=.035;
      c.save();c.shadowColor='#020b0ae0';c.shadowBlur=tile*.55*this.dpr;c.shadowOffsetY=tile*.21*this.dpr;
      this.round(-.16,-.07,cols+.32,h+.29,.22,'#101e1a');c.restore();
      this.round(-.14,-.16,cols+.28,h+.31,.21,'#213932','#9bb69250');
      for(let y=0;y<h;y++)for(let x=0;x<cols;x++)this.floor(s,x,y);
      this.exit(s.level.exit);
      for(let y=0;y<h;y++)for(let x=0;x<cols;x++)if(rows[y][x]==='#')this.wall(x,y,rows);
      s.blocks.forEach((b,i)=>{const old=previous?.blocks[i];if(b.sunk&&(!old||old.sunk||progress===1))return;const x=old?lerp(old.x,b.x,progress):b.x,y=old?lerp(old.y,b.y,progress):b.y;this.block({...b,x,y},b.sunk?1-progress:1);});
      s.rotors.forEach((r,i)=>{const old=previous?.rotors[i];let offset=0;if(old&&progress<1&&event==='rotate'){const d=(r.arms[0]-old.arms[0]+4)%4;offset=(d===3?-1:d)*(1-progress)*(-Math.PI/2);}this.rotor(r,offset);});
      s.players.forEach((p,i)=>{const old=previous?.players[i];if(p.out&&(!old||old.out||progress===1))return;const x=old?lerp(old.x,p.x,progress):p.x,y=old?lerp(old.y,p.y,progress):p.y;const hop=old&&(old.x!==p.x||old.y!==p.y)?Math.sin(progress*Math.PI)*.09:0;this.person(x,y,i,i===s.active,p.out?1-progress:1,hop);});
      this.goalEffect();
      c.restore();
    }
    floor(s,x,y){
      const c=this.ctx,t=E.tile(s,x,y),variation=noise(x,y);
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
    person(x,y,index,active,alpha,hop){
      const c=this.ctx,frame=index%4;c.save();c.globalAlpha=alpha;c.translate(x,y);
      this.oval(.52,.81,.36,.14,'#0a1d17ac');
      if(active){
        c.beginPath();c.ellipse(.5,.81,.419,.16,0,0,Math.PI*2);
        c.lineWidth=.075;c.strokeStyle='#252219';c.stroke();
        c.lineWidth=.038;c.strokeStyle='#ffe291';c.stroke();
      }
      if(sprites?.naturalWidth){
        const size=sprites.naturalWidth/2;
        c.drawImage(sprites,(frame%2)*size,Math.floor(frame/2)*size,size,size,-.005,-.156-hop,1.01,1.01);
      }else{
        this.oval(.5,.44-hop,.289,.345,['#ffcf7e','#a5d382','#d2aae1','#ec9e70'][frame]);
        this.oval(.41,.41-hop,.03,.044,'#374335');this.oval(.59,.41-hop,.03,.044,'#374335');
      }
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
