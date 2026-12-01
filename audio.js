(function(root){
  'use strict';
  // Short synthesized effects and the locally bundled KURA victory recording.
  class Effects {
    constructor(){this.enabled=true;this.context=null;this.master=null;this.last=0;this.winBuffer=null;this.winVoice=null;}
    unlock(){
      if(!this.enabled)return;
      try{
        const Audio=root.AudioContext||root.webkitAudioContext;if(!Audio)return;
        if(!this.context){this.context=new Audio();this.master=this.context.createGain();this.master.gain.value=.24;this.master.connect(this.context.destination);}
        if(this.context.state==='suspended')this.context.resume().catch(()=>{});
      }catch{this.enabled=false;}
    }
    toggle(){this.enabled=!this.enabled;if(this.enabled)this.unlock();else if(this.master&&this.context){this.stopWin();this.master.gain.cancelScheduledValues(this.context.currentTime);}return this.enabled;}
    tone(frequency,start,duration,type='sine',volume=.18,end=frequency){
      const a=this.context;if(!a||a.state!=='running'||!this.enabled)return;
      const o=a.createOscillator(),g=a.createGain(),t=a.currentTime+start;
      o.type=type;o.frequency.setValueAtTime(frequency,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+duration);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
      o.connect(g);g.connect(this.master);o.start(t);o.stop(t+duration+.02);o.onended=()=>{o.disconnect();g.disconnect();};
    }
    playWin(delay){
      const context=this.context;
      if(!this.winBuffer){
        const pcm=root.atob(root.KuraVictoryPcm);
        this.winBuffer=context.createBuffer(2,pcm.length/4,24000);
        for(let channel=0;channel<2;channel++){
          const samples=this.winBuffer.getChannelData(channel);
          for(let i=0;i<samples.length;i++){
            const offset=i*4+channel*2,word=pcm.charCodeAt(offset)|(pcm.charCodeAt(offset+1)<<8);
            samples[i]=((word<<16)>>16)/32768;
          }
        }
      }
      this.stopWin();
      const voice=context.createBufferSource(),gain=context.createGain();
      voice.buffer=this.winBuffer;
      gain.gain.value=.67;
      voice.connect(gain);
      gain.connect(this.master);
      this.winVoice={voice,gain};
      voice.onended=()=>{if(this.winVoice?.voice===voice)this.winVoice=null;voice.disconnect();gain.disconnect();};
      voice.start(context.currentTime+delay);
    }
    stopWin(){
      const playing=this.winVoice;
      if(!playing)return;
      this.winVoice=null;
      const now=this.context.currentTime;
      playing.gain.gain.setTargetAtTime(0,now,.008);
      playing.voice.stop(now+.045);
    }
    play(event,delay=0){
      if(!this.enabled||!this.context||this.context.state!=='running')return;
      const t=this.context.currentTime;if(t-this.last<.035&&event!=='win')return;this.last=t;
      switch(event){
        case 'walk':this.tone(240,0,.045,'sine',.1,170);break;
        case 'blocked':this.tone(110,0,.06,'triangle',.07,82);break;
        case 'push':this.tone(160,0,.11,'triangle',.2,65);this.tone(60,0,.12,'sine',.18);break;
        case 'rotate':this.tone(420,0,.14,'triangle',.12,720);this.tone(960,.08,.07,'sine',.12);break;
        case 'sink':this.tone(260,0,.24,'triangle',.2,45);this.tone(520,.13,.18,'sine',.12,1040);break;
        case 'undo':this.tone(650,0,.12,'sine',.14,330);break;
        case 'switch':this.tone(523,0,.065,'sine',.15);this.tone(784,.055,.1,'sine',.13);break;
        case 'exit':this.tone(659,0,.12);this.tone(988,.09,.2);break;
        case 'win':if(root.KuraVictoryPcm)this.playWin(delay);break;
      }
    }
    muteNow(){if(this.context&&this.master){this.stopWin();this.master.gain.setValueAtTime(0,this.context.currentTime);}}
    restoreVolume(){if(this.context&&this.master)this.master.gain.setValueAtTime(this.enabled?.24:0,this.context.currentTime);}
  }
  root.PuzzleEffects=Effects;
})(globalThis);
