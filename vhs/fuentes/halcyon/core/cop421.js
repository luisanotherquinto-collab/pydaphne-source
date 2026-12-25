// COP421 core (National COP400 family, 1K ROM / 64 nibbles RAM)
(function(g){'use strict';
class COP421{
 constructor(rom,io){this.rom=rom;this.io=io;this.ram=new Uint8Array(64);this.reset();}
 reset(){this.pc=0;this.a=0;this.b=0;this.c=0;this.g=0;this.q=0;this.en=0;this.sa=this.sb=this.sc=0;this.sio=0;this.skl=1;this.t=0;this.tdiv=0;this.skt=1;this.skip=false;this.lbi=false;this.so=0;this.io.g(0);this.io.d(0);}
 push(v){this.sc=this.sb;this.sb=this.sa;this.sa=v;} pop(){this.pc=this.sa;this.sa=this.sb;this.sb=this.sc;}
 wq(v){this.q=v;if(this.en&4)this.io.l(v);}
 tick(){ // one instruction cycle of serial + timer
  if(!(this.en&1)){const o=(this.en&8)?this.sio>>3&1:0;this.so=o;this.io.so(o);this.sio=(this.sio<<1|(this.io.si()&1))&15;}
  else{this.io.so(this.en>>3&1);}
  if(++this.tdiv===4){this.tdiv=0;this.t=this.t+1&255;if(!this.t)this.skt=1;}}
 step(){const R=this.ram,op=this.rom[this.pc];this.pc=this.pc+1&0x3ff;let n=1;
  const two=op===0x23||op===0x33||(op>=0x60&&op<0x64)||(op>=0x68&&op<0x6c);let x=0;
  if(two){this.tick();x=this.rom[this.pc];this.pc=this.pc+1&0x3ff;n=2;}
  if(this.skip){this.skip=false;this.tick();return n;}
  const isLBI=((op&0xc8)===0x08)||(op===0x33&&x&0x80);
  if(isLBI){if(!this.lbi){if(op===0x33)this.b=x&0x3f;else this.b=(op&0x30)|((op&15)+1&15);}this.lbi=true;this.tick();return n;}
  this.lbi=false;const m=R[this.b];const y=op&15;
  if(op<0x40&&(y>=4&&y<=7)){const r=op&0x30;let bd;
   if(y===5){this.a=m;this.b^=r;}else{R[this.b]=this.a;this.a=m;if(y===4){bd=(this.b+1)&15;this.b=(this.b&0x30|bd)^r;if(bd===0)this.skip=true;}else if(y===7){bd=(this.b-1)&15;this.b=(this.b&0x30|bd)^r;if(bd===15)this.skip=true;}else this.b^=r;}}
  else if(op>=0x80){
   if(op===0xbf){this.push(this.pc);this.pc=(this.pc&0x300)|this.a<<4|m;this.tick();n=2;const v=this.rom[this.pc];this.wq(v);this.pop();}
   else if(op===0xff){this.pc=(this.pc&0x300)|this.a<<4|m;this.tick();n=2;this.pc=(this.pc&0x300)|this.rom[this.pc];}
   else{const pg=this.pc>>6;if(pg===2||pg===3)this.pc=(this.pc&0x380)|(op&0x7f);else if(op>=0xc0)this.pc=(this.pc&0x3c0)|(op&0x3f);else{this.push(this.pc);this.pc=0x80|(op&0x3f);}}}
  else if(op>=0x70){R[this.b]=y;this.b=(this.b&0x30)|(this.b+1&15);}
  else if(op>=0x68){this.push(this.pc);this.pc=(op&3)<<8|x;} else if(op>=0x60){this.pc=(op&3)<<8|x;}
  else if(op>=0x51){this.a+=y;if(this.a>15){this.a&=15;this.skip=true;}}
  else switch(op){
   case 0x00:this.a=0;break;case 0x01:if(!(m&1))this.skip=true;break;case 0x02:this.a^=m;break;case 0x03:if(!(m&4))this.skip=true;break;
   case 0x10:{const t=(this.a^15)+m+this.c;if(t>15){this.c=1;this.skip=true;}else this.c=0;this.a=t&15;break;}
   case 0x11:if(!(m&2))this.skip=true;break;case 0x12:{const t=this.a&3;this.a=this.b>>4;this.b=t<<4|(this.b&15);break;}case 0x13:if(!(m&8))this.skip=true;break;
   case 0x20:if(this.c)this.skip=true;break;case 0x21:if(this.a===m)this.skip=true;break;case 0x22:this.c=1;break;
   case 0x23:if(x&0x80){const d=x&0x3f,t=this.a;this.a=R[d];R[d]=t;}else this.a=R[x&0x3f];break;
   case 0x30:{const t=this.a+m+this.c;if(t>15){this.c=1;this.skip=true;}else this.c=0;this.a=t&15;break;}
   case 0x31:this.a=this.a+m&15;break;case 0x32:this.c=0;break;
   case 0x33:{const G=()=>this.io.gin()&15;
    if(x>=0x60&&x<0x70){this.en=x&15;if(this.en&4)this.io.l(this.q);}else if(x>=0x50&&x<0x60){this.g=x&15;this.io.g(this.g);}
    else switch(x){case 0x01:if(!(G()&1))this.skip=true;break;case 0x11:if(!(G()&2))this.skip=true;break;case 0x03:if(!(G()&4))this.skip=true;break;case 0x13:if(!(G()&8))this.skip=true;break;
     case 0x21:if(!G())this.skip=true;break;case 0x2a:this.a=G();break;case 0x28:this.a=0;break;case 0x29:this.a=0;break;case 0x2c:R[this.b]=this.q>>4;this.a=this.q&15;break;
     case 0x2e:{const L=this.io.lin();R[this.b]=L>>4;this.a=L&15;break;}case 0x3a:this.g=m;this.io.g(m);break;case 0x3c:this.wq(this.a<<4|m);break;case 0x3e:this.io.d(this.b&15);break;}break;}
   case 0x40:this.a^=15;break;case 0x41:if(this.skt){this.skt=0;this.skip=true;}break;
   case 0x42:R[this.b]&=11;break;case 0x43:R[this.b]&=7;break;case 0x44:break;case 0x45:R[this.b]&=13;break;case 0x4c:R[this.b]&=14;break;
   case 0x46:R[this.b]|=4;break;case 0x47:R[this.b]|=2;break;case 0x4b:R[this.b]|=8;break;case 0x4d:R[this.b]|=1;break;
   case 0x48:this.pop();break;case 0x49:this.pop();this.skip=true;break;case 0x4a:this.a=this.a+10&15;break;case 0x4e:this.a=this.b&15;break;
   case 0x4f:{const t=this.sio;this.sio=this.a;this.a=t;this.skl=this.c;break;}case 0x50:this.b=(this.b&0x30)|this.a;break;}
  this.tick();return n;}
}
g.COP421=COP421;if(typeof module!=='undefined')module.exports=COP421;})(typeof window!=='undefined'?window:globalThis);
