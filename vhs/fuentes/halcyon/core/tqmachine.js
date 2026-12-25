// RDI board (Halcyon-class) : Z80A 4MHz + COP421L + SSI-263/Votrax + LD I/F
(function(g){'use strict';
const Z=g.Z80||(typeof require!=='undefined'&&require('./z80.js')),COP=g.COP421||(typeof require!=='undefined'&&require('./cop421.js'));
const KEYROWS=[['1','Q','F1','F2'],['2','W','A','Z'],['3','E','S','X'],['4','R','D','C'],['5','T','F','V'],['6','Y','G','B'],['7','U','H','N'],['8','I','J','M'],['9','O','K','F4'],['0','P','L','F3']];
const CMDDIG={0x3f:0,0x0f:1,0x8f:2,0x4f:3,0x2f:4,0xaf:5,0x6f:6,0x1f:7,0x9f:8,0x5f:9};
class LDV1000{ // protocol-level HLE; frames are DISC frames of the mounted side
 constructor(){this.frame=0;this.mode='park';this.status=0xfc;this.num=0;this.nd=0;this.target=0;this.stop=0;this.a1=1;this.a2=1;this.latch=0xff;this.last=0xff;this.seekWait=0;this.onseek=null;this.onmode=null;this.log=null;this.ext=false;this.speed=1;}
 set(m){if(this.mode!==m){this.mode=m;if(this.onmode)this.onmode(m);}}
 command(c){if(c===0xff){this.last=0xff;return;}if(c===this.last)return;this.last=c;
  if(c in CMDDIG){this.num=(this.num*10+CMDDIG[c])%100000;this.nd++;return;}
  const n=this.num;const L=this.log;
  switch(c){
   case 0xbf:this.num=0;this.nd=0;break;
   case 0xf7:this.target=n;this.num=0;this.nd=0;this.status=0x50;this.set('search');if(L)L('SEARCH',n);this.seekWait=8;if(this.onseek){this.ext=true;this.onseek(n);}break;
   case 0xf3:this.stop=n;this.num=0;this.nd=0;this.status=0x54;this.set('play');if(L)L('AUTOSTOP',n);break;
   case 0xfd:this.stop=0;this.status=0x64;this.speed=1;this.set('play');if(L)L('PLAY',this.frame);break;
   case 0xfb:this.status=0x65;this.set('still');if(L)L('STILL',this.frame);break;
   case 0xf6:this.frame++;this.status=0x65;this.set('still');if(this.onseek){this.onseek(this.frame,true);}break;
   case 0xfe:this.frame--;this.status=0x65;this.set('still');if(this.onseek){this.onseek(this.frame,true);}break;
   case 0xf4:this.a1=this.nd?n&1:this.a1^1;this.num=0;this.nd=0;if(L)L('AUDIO1',this.a1);break;
   case 0xfc:this.a2=this.nd?n&1:this.a2^1;this.num=0;this.nd=0;if(L)L('AUDIO2',this.a2);break;
   case 0xf9:this.set('park');this.status=0x7c;if(L)L('REJECT',0);break;
   default:if(L)L('CMD?'+c.toString(16),n);}}
 seekDone(ok){if(this.mode!=='search')return;this.ext=false;this.frame=this.target;this.status=ok===false?0x90:0xd0;this.set('still');}
 tickFrame(sync){ // once per video frame (29.97)
  if(this.mode==='search'&&!this.ext){if(--this.seekWait<=0)this.seekDone(true);return;}
  if(this.mode==='play'){if(sync!=null)this.frame=sync;else this.frame++;if(this.stop&&this.frame>=this.stop){this.frame=this.stop;this.stop=0;this.status=0x65;this.set('still');if(this.onseek)this.onseek(this.frame,true);}}}
}
class Machine{
 constructor(roms){this.roms=roms;this.mem=new Uint8Array(65536).fill(255);this.mem.set(roms.bios,0);if(roms.cart)this.mem.set(roms.cart,0xc000);this.hal=!!roms.sys;this.mem.fill(0,this.hal?0xa000:0x8000,0xc000);if(this.hal)this.mem.set(roms.sys,0x8000);
  this.disc={present:1,side:1};this.cartIn=!!roms.cart;this.tray=0;this.ontray=null;this.vru={ready:0,word:0,conf:0,busy:0,ok:0,mic:0,mode:0,sel:0,oncmd:null};
  this.dswA=0xf8;this.dswB=0xff;this.coin=0x30;this.keys={};this.ld=new LDV1000();this.digits=new Uint8Array(16).fill(15);this.onphon=null;this.onspeech=null;
  this.cpu=new Z({read:a=>this.mem[a],write:(a,v)=>{if(a>=0x8000&&a<0xc000&&!(this.hal&&a<0xa000)){this.mem[a]=v;this.act.ram++;}},in:p=>this.pin(p),out:(p,v)=>this.pout(p,v)});
  this.reset();}
 reset(){const s=this;this.cyc=0;this.rx=0;this.kbd=1;this.kclk=0;this.klatch=0;this.kdata=0;this.copL=0;this.latch=0;this.latchEn=0;this.copcmd=0;this.tint=1;this.dint=1;this.sreq=1;this.self=400000;this.selfq=0;this.phT=0;
  this.ssi={dr:0,p:0,i:0,r:0,t:0,c:0,a:0,f:0,mode:0};this.act={rom:0,ram:0,cop:0,io:0,ssi:0,ld:0,kbd:0,vru:0};
  this.cop=new COP(this.roms.cop,{g:v=>{s.latchEn=v>>3&1;},gin:()=>s.copcmd,d:v=>{if(!(v&1))s.tint=0;if(!(v&2)){s.dint=0;s.act.kbd++;}s.irq();},l:v=>{s.copL=v;},lin:()=>s.latchEn?0:s.latch,so:v=>s.kbclk(v),si:()=>s.kbd});
  this.tint=1;this.dint=1;this.cpu.reset();this.fieldCyc=0;this.field=0;this.copDebt=0;this.f5=0;this.irq();}
 postWord(w,c){this.vru.word=w;this.vru.conf=c||99;this.vru.ready=1;this.irq();}
 insert(cart){this.mem.fill(255,0xc000);if(cart)this.mem.set(cart,0xc000);this.cartIn=!!cart;}
 irq(){this.cpu.irq=!this.tint||!this.dint||!this.sreq||this.selfq||(this.hal&&!!this.vru.ready);}
 row(n){let v=0;const r=KEYROWS[n];for(let i=0;i<4;i++)if(this.keys[r[i]])v|=1<<i;return v;}
 kbclk(st){if(!this.kclk&&st){this.rx++;switch(this.rx){case 0:case 1:case 3:this.kbd=1;break;case 2:case 9:this.kbd=0;break;
   case 10:this.rx=0;this.kbd=1;this.klatch=(this.klatch+1)%10;this.kdata=this.row(this.klatch);break;case 4:this.kbd=this.klatch===9?1:0;break;default:this.kbd=this.kdata>>3&1;this.kdata=this.kdata<<1&255;}}this.kclk=st;}
 strobes(){const c=this.fieldCyc;let v=0xc0;if(this.ld.mode==='off')return v;if(c>2400&&c<2504)v&=~0x40;else if(c>2716&&c<2816)v&=~0x80;return v;}
 pin(p){this.act.io++;if(p<8)return (this.sreq?0:0x80);switch(p){case 0x40:if(this.selfq){this.selfq=0;this.irq();if(this.cpu.irq)this.self=33000;}return 0x83|(this.cartAbsent?0x40:0)|this.dint<<5|this.tint<<4|8|this.sreq<<2;case 0x80:this.act.cop++;return this.latchEn?this.copL:this.latch;
   case 0xf0:this.act.ld++;return this.ld.status;case 0xf1:return this.strobes()|this.coin|(this.dswB&15);case 0xf2:return this.dswA;
   case 0x61:return (this.disc.present?1:0)|(this.disc.side===2?2:0)|4|(this.cartIn?8:0);case 0x62:return this.vru.ready<<7|this.vru.mic<<2|this.vru.ok<<1|this.vru.busy;case 0x63:{const w=this.vru.word;this.vru.ready=0;this.irq();return w;}case 0x64:return this.vru.conf;}return 0xff;}
 pout(p,v){this.act.io++;if(p<8){this.ssiw(p,v);return;}switch(p){case 0x20:this.copcmd=v>>5&7;break;case 0x40:break;case 0x80:this.latch=v;this.act.cop++;break;case 0xa0:this.tint=1;this.irq();break;case 0xc0:this.dint=1;this.irq();break;
   case 0x62:this.act.vru++;this.vru.mode=v;if(this.vru.oncmd)this.vru.oncmd(v,this.vru.sel);break;case 0x65:this.vru.sel=v;break;case 0x66:this.tray=v;if(this.ontray)this.ontray(v);break;case 0x67:this.dswA=v;break;
   case 0xf3:this.self=33000;break;case 0xf4:this.f4=v;break;case 0xf5:this.f5=v;if(v&0x20){this.act.ld++;this.ld.command(this.f4);}break;
   case 0xf6:this.digits[v>>4&7]=v&15;break;case 0xf7:this.digits[8+(v>>4&7)]=v&15;break;}}
 ssiw(o,v){const s=this.ssi;this.act.ssi++;switch(o){
  case 0:{const ft=4096*(16-s.r)/2;const pt=ft*(4-(v>>6&3));s.dr=v>>6&3;s.p=v&63;this.sreq=1;this.irq();if(!s.c||1){if(s.mode!==0||s.c===0||1)this.phT=(s.mode===2?ft:pt)*4;}if(s.c){}else if(this.onphon)this.onphon(s.p,pt/1e6,s.i,s.a,s.f);break;}
  case 1:s.i=v<<3|s.i&0x803;break;case 2:s.i=(v>>3&1)<<11|s.i&0x7f8|v&7;s.r=v>>4;break;
  case 3:if(s.c&&!(v&0x80)){s.mode=s.dr;}if(v&0x80&&!s.c&&this.onspeech)this.onspeech(0);if(!(v&0x80)&&s.c&&this.onspeech)this.onspeech(1);s.c=v>>7;s.t=v>>4&7;s.a=v&15;break;default:s.f=v;}}
 run(cycles){const cpu=this.cpu;const end=cpu.cyc+cycles;while(cpu.cyc<end){const b=cpu.cyc;cpu.step();const d=cpu.cyc-b;this.fieldCyc+=d;
   if(this.self>0){this.self-=d;if(this.self<=0){this.self=0;this.selfq=1;this.irq();}}
   if(this.phT>0){this.phT-=d;if(this.phT<=0){this.phT=0;if(!(this.ssi.mode===0&&this.ssi.dr===0&&this.ssi.c)){this.sreq=0;this.irq();}}}
   this.copDebt+=d;while(this.copDebt>=32){this.copDebt-=32*this.cop.step();}
   if(this.fieldCyc>=66733){this.fieldCyc-=66733;this.field^=1;if(!this.field&&!this.noLdTick)this.ld.tickFrame(this.ldsync?this.ldsync():null);if(this.onfield)this.onfield();}}}
}
Machine.KEYROWS=KEYROWS;g.HMachine=Machine;g.LDV1000=LDV1000;if(typeof module!=='undefined')module.exports={Machine,LDV1000,KEYROWS};})(typeof window!=='undefined'?window:globalThis);
