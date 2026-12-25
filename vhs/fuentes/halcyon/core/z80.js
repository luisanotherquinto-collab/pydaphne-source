// Z80 core (HALCYON clone) - all documented + common undocumented opcodes
(function(g){'use strict';
const SZ=new Uint8Array(256),SZP=new Uint8Array(256);
for(let i=0;i<256;i++){let p=0;for(let b=0;b<8;b++)p^=i>>b&1;SZ[i]=(i&0xA8)|(i?0:0x40);SZP[i]=SZ[i]|(p?0:4);}
// flags: S80 Z40 Y20 H10 X08 P04 N02 C01
class Z80{
 constructor(bus){this.bus=bus;this.r=new Uint8Array(8);/*B C D E H L - A*/this.reset();}
 reset(){this.r.fill(0xff);this.f=0xff;this.pc=0;this.sp=0xffff;this.ix=0xffff;this.iy=0xffff;this.i=0;this.R=0;this.iff1=this.iff2=0;this.im=0;this.halted=false;this.irq=false;this.nmi=false;this.ei=0;this.cyc=0;this.alt=[255,255,255,255,255,255,255,255];this.af2=0xffff;}
 rd(a){return this.bus.read(a&0xffff);} wr(a,v){this.bus.write(a&0xffff,v&255);}
 r16(a){return this.rd(a)|this.rd(a+1)<<8;} w16(a,v){this.wr(a,v);this.wr(a+1,v>>8);}
 fetch(){const v=this.bus.read(this.pc);this.pc=this.pc+1&0xffff;return v;}
 f16(){const l=this.fetch();return l|this.fetch()<<8;}
 push(v){this.sp=this.sp-1&0xffff;this.wr(this.sp,v>>8);this.sp=this.sp-1&0xffff;this.wr(this.sp,v);}
 pop(){const l=this.rd(this.sp);this.sp=this.sp+1&0xffff;const h=this.rd(this.sp);this.sp=this.sp+1&0xffff;return l|h<<8;}
 get bc(){return this.r[0]<<8|this.r[1];} set bc(v){this.r[0]=v>>8;this.r[1]=v;}
 get de(){return this.r[2]<<8|this.r[3];} set de(v){this.r[2]=v>>8;this.r[3]=v;}
 get hl(){return this.r[4]<<8|this.r[5];} set hl(v){this.r[4]=v>>8;this.r[5]=v;}
 get af(){return this.r[7]<<8|this.f;} set af(v){this.r[7]=v>>8;this.f=v&255;}
 alu(op,v){const a=this.r[7];let t,c;
  switch(op){
   case 0:case 1:c=op&&(this.f&1);t=a+v+c;this.f=SZ[t&255]|(t>>8&1)|((a^v^t)&0x10)|(((a^t)&(v^t)&0x80)>>5);this.r[7]=t;break;
   case 2:case 3:case 7:c=op===3?this.f&1:0;t=a-v-c;this.f=(SZ[t&255])|(t>>8&1)|2|((a^v^t)&0x10)|(((a^v)&(a^t)&0x80)>>5);if(op===7)this.f=(this.f&~0x28)|(v&0x28);else this.r[7]=t;break;
   case 4:t=a&v;this.r[7]=t;this.f=SZP[t]|0x10;break;
   case 5:t=a^v;this.r[7]=t;this.f=SZP[t];break;
   case 6:t=a|v;this.r[7]=t;this.f=SZP[t];break;}}
 inc(v){v=v+1&255;this.f=(this.f&1)|SZ[v]|((v&15)?0:0x10)|(v===0x80?4:0);return v;}
 dec(v){const h=(v&15)?0:0x10;v=v-1&255;this.f=(this.f&1)|2|SZ[v]|h|(v===0x7f?4:0);return v;}
 add16(a,b){const t=a+b;this.f=(this.f&0xC4)|(t>>16&1)|((a^b^t)>>8&0x10)|(t>>8&0x28);return t&0xffff;}
 rot(op,v){let c;switch(op){
  case 0:c=v>>7;v=v<<1|c;break;case 1:c=v&1;v=v>>1|c<<7;break;case 2:c=v>>7;v=v<<1|(this.f&1);break;case 3:c=v&1;v=v>>1|(this.f&1)<<7;break;
  case 4:c=v>>7;v=v<<1;break;case 5:c=v&1;v=v>>1|(v&0x80);break;case 6:c=v>>7;v=v<<1|1;break;case 7:c=v&1;v=v>>1;break;}
  v&=255;this.f=SZP[v]|c;return v;}
 cond(c){const f=this.f;switch(c){case 0:return !(f&0x40);case 1:return !!(f&0x40);case 2:return !(f&1);case 3:return !!(f&1);case 4:return !(f&4);case 5:return !!(f&4);case 6:return !(f&0x80);default:return !!(f&0x80);}}
 step(){
  if(this.nmi){this.nmi=false;this.halted=false;this.iff2=this.iff1;this.iff1=0;this.push(this.pc);this.pc=0x66;this.cyc+=11;return;}
  if(this.irq&&this.iff1&&!this.ei){this.halted=false;this.iff1=this.iff2=0;this.push(this.pc);if(this.im===2)this.pc=this.r16(this.i<<8|0xff);else this.pc=0x38;this.cyc+=13;return;}
  this.ei=0;if(this.halted){this.cyc+=4;return;}
  this.R=(this.R&0x80)|(this.R+1&0x7f);this.exec(this.fetch(),0);}
 exec(op,ix){ // ix:0 HL,1 IX,2 IY
  const r=this.r;const x=op>>6,y=op>>3&7,z=op&7;
  const HL=()=>ix===0?this.hl:ix===1?this.ix:this.iy;const sHL=v=>{v&=0xffff;if(ix===0)this.hl=v;else if(ix===1)this.ix=v;else this.iy=v;};
  const ea=()=>{if(!ix)return this.hl;const d=this.fetch()<<24>>24;this.cyc+=8;return HL()+d&0xffff;};
  const g8=n=>{if(ix&&n===4)return HL()>>8;if(ix&&n===5)return HL()&255;return r[n];};
  const s8=(n,v)=>{if(ix&&n===4)sHL(HL()&255|(v&255)<<8);else if(ix&&n===5)sHL(HL()&0xff00|v&255);else r[n]=v;};
  if(x===1){if(op===0x76){this.halted=true;this.cyc+=4;return;}
   if(z===6){r[y]=this.rd(ea());this.cyc+=7;}else if(y===6){this.wr(ea(),r[z]);this.cyc+=7;}else{s8(y,g8(z));this.cyc+=4;}return;}
  if(x===2){if(z===6){this.alu(y,this.rd(ea()));this.cyc+=7;}else{this.alu(y,g8(z));this.cyc+=4;}return;}
  if(x===0){switch(z){
   case 0:if(y===0){this.cyc+=4;}else if(y===1){const t=this.af;this.af=this.af2;this.af2=t;this.cyc+=4;}
    else if(y===2){const d=this.fetch()<<24>>24;r[0]--;if(r[0]){this.pc=this.pc+d&0xffff;this.cyc+=13;}else this.cyc+=8;}
    else{const d=this.fetch()<<24>>24;if(y===3||this.cond(y-4)){this.pc=this.pc+d&0xffff;this.cyc+=12;}else this.cyc+=7;}return;
   case 1:{const p=y>>1;if(y&1){const b=p===0?this.bc:p===1?this.de:p===2?HL():this.sp;sHL(this.add16(HL(),b));this.cyc+=11;}
    else{const v=this.f16();if(p===0)this.bc=v;else if(p===1)this.de=v;else if(p===2)sHL(v);else this.sp=v;this.cyc+=10;}return;}
   case 2:switch(y){case 0:this.wr(this.bc,r[7]);this.cyc+=7;return;case 1:r[7]=this.rd(this.bc);this.cyc+=7;return;case 2:this.wr(this.de,r[7]);this.cyc+=7;return;case 3:r[7]=this.rd(this.de);this.cyc+=7;return;
    case 4:this.w16(this.f16(),HL());this.cyc+=16;return;case 5:sHL(this.r16(this.f16()));this.cyc+=16;return;case 6:this.wr(this.f16(),r[7]);this.cyc+=13;return;case 7:r[7]=this.rd(this.f16());this.cyc+=13;return;}
   case 3:{const p=y>>1,d=y&1?-1:1;if(p===0)this.bc=this.bc+d&0xffff;else if(p===1)this.de=this.de+d&0xffff;else if(p===2)sHL(HL()+d);else this.sp=this.sp+d&0xffff;this.cyc+=6;return;}
   case 4:if(y===6){const a=ea();this.wr(a,this.inc(this.rd(a)));this.cyc+=11;}else{s8(y,this.inc(g8(y)));this.cyc+=4;}return;
   case 5:if(y===6){const a=ea();this.wr(a,this.dec(this.rd(a)));this.cyc+=11;}else{s8(y,this.dec(g8(y)));this.cyc+=4;}return;
   case 6:if(y===6){const a=ea();this.wr(a,this.fetch());this.cyc+=10;}else{s8(y,this.fetch());this.cyc+=7;}return;
   case 7:this.cyc+=4;{const a=r[7];switch(y){
    case 0:r[7]=a<<1|a>>7;this.f=(this.f&0xC4)|(a>>7)|(r[7]&0x28);return;case 1:r[7]=a>>1|a<<7;this.f=(this.f&0xC4)|(a&1)|(r[7]&0x28);return;
    case 2:r[7]=a<<1|(this.f&1);this.f=(this.f&0xC4)|(a>>7)|(r[7]&0x28);return;case 3:r[7]=a>>1|(this.f&1)<<7;this.f=(this.f&0xC4)|(a&1)|(r[7]&0x28);return;
    case 4:{let c=this.f&1,t=0;const n=this.f&2,h=this.f&0x10;if(h||(a&15)>9)t|=6;if(c||a>0x99){t|=0x60;c=1;}const v=(n?a-t:a+t)&255;r[7]=v;this.f=SZP[v]|n|c|((a^v)&0x10);return;}
    case 5:r[7]=~a;this.f=(this.f&0xC5)|0x12|(r[7]&0x28);return;case 6:this.f=(this.f&0xC4)|1|(a&0x28);return;case 7:this.f=(this.f&0xC4)|((this.f&1)?0x10:1)|(a&0x28);return;}}
  }return;}
  switch(z){
   case 0:if(this.cond(y)){this.pc=this.pop();this.cyc+=11;}else this.cyc+=5;return;
   case 1:{const p=y>>1;if(!(y&1)){const v=this.pop();if(p===0)this.bc=v;else if(p===1)this.de=v;else if(p===2)sHL(v);else this.af=v;this.cyc+=10;}
    else if(p===0){this.pc=this.pop();this.cyc+=10;}else if(p===1){for(let i=0;i<6;i++){const t=r[i];r[i]=this.alt[i];this.alt[i]=t;}this.cyc+=4;}else if(p===2){this.pc=HL();this.cyc+=4;}else{this.sp=HL();this.cyc+=6;}return;}
   case 2:{const a=this.f16();if(this.cond(y))this.pc=a;this.cyc+=10;return;}
   case 3:switch(y){case 0:this.pc=this.f16();this.cyc+=10;return;
    case 1:{if(ix){const d=this.fetch()<<24>>24,o=this.fetch(),a=HL()+d&0xffff;let v=this.rd(a);const X=o>>6,Y=o>>3&7,Z=o&7;this.cyc+=19;
       if(X===0)v=this.rot(Y,v);else if(X===1){const t=v&(1<<Y);this.f=(this.f&1)|0x10|(t?(t&0x80):0x44)|(a>>8&0x28);return;}else if(X===2)v&=~(1<<Y);else v|=1<<Y;this.wr(a,v);if(Z!==6)r[Z]=v;return;}
      const o=this.fetch(),X=o>>6,Y=o>>3&7,Z=o&7;let v=Z===6?this.rd(this.hl):r[Z];this.cyc+=Z===6?15:8;
      if(X===0)v=this.rot(Y,v);else if(X===1){const t=v&(1<<Y);this.f=(this.f&1)|0x10|(t?(t&0x80):0x44)|(v&0x28);return;}else if(X===2)v&=~(1<<Y);else v|=1<<Y;if(Z===6)this.wr(this.hl,v);else r[Z]=v;return;}
    case 2:this.bus.out(this.fetch(),r[7],this);this.cyc+=11;return;case 3:r[7]=this.bus.in(this.fetch(),this);this.cyc+=11;return;
    case 4:{const v=this.r16(this.sp);this.w16(this.sp,HL());sHL(v);this.cyc+=19;return;}
    case 5:{const t=this.de;this.de=this.hl;this.hl=t;this.cyc+=4;return;}
    case 6:this.iff1=this.iff2=0;this.cyc+=4;return;case 7:this.iff1=this.iff2=1;this.ei=1;this.cyc+=4;return;}
   case 4:{const a=this.f16();if(this.cond(y)){this.push(this.pc);this.pc=a;this.cyc+=17;}else this.cyc+=10;return;}
   case 5:{const p=y>>1;if(!(y&1)){this.push(p===0?this.bc:p===1?this.de:p===2?HL():this.af);this.cyc+=11;return;}
    if(p===0){const a=this.f16();this.push(this.pc);this.pc=a;this.cyc+=17;return;}
    if(p===1||p===3){this.cyc+=4;this.exec(this.fetch(),p===1?1:2);return;}
    this.ed(this.fetch());return;}
   case 6:this.alu(y,this.fetch());this.cyc+=7;return;
   case 7:this.push(this.pc);this.pc=y*8;this.cyc+=11;return;}}
 ed(op){const r=this.r,x=op>>6,y=op>>3&7,z=op&7;
  if(x===1){switch(z){
   case 0:{const v=this.bus.in(r[1],this);if(y!==6)r[y]=v;this.f=(this.f&1)|SZP[v];this.cyc+=12;return;}
   case 1:this.bus.out(r[1],y===6?0:r[y],this);this.cyc+=12;return;
   case 2:{const p=y>>1,b=p===0?this.bc:p===1?this.de:p===2?this.hl:this.sp,a=this.hl,c=this.f&1;let t;
     if(y&1){t=a+b+c;this.f=(t>>16&1)|((a^b^t)>>8&0x10)|(((a^t)&(b^t)&0x8000)>>13);}else{t=a-b-c;this.f=(t>>16&1)|2|((a^b^t)>>8&0x10)|(((a^b)&(a^t)&0x8000)>>13);}
     t&=0xffff;this.f|=(t>>8&0xA8)|(t?0:0x40);this.hl=t;this.cyc+=15;return;}
   case 3:{const a=this.f16(),p=y>>1;if(y&1){const v=this.r16(a);if(p===0)this.bc=v;else if(p===1)this.de=v;else if(p===2)this.hl=v;else this.sp=v;}else this.w16(a,p===0?this.bc:p===1?this.de:p===2?this.hl:this.sp);this.cyc+=20;return;}
   case 4:{const a=r[7];r[7]=0;this.alu(2,a);this.cyc+=8;return;}
   case 5:this.pc=this.pop();this.iff1=this.iff2;this.cyc+=14;return;
   case 6:this.im=[0,0,1,2,0,0,1,2][y];this.cyc+=8;return;
   case 7:switch(y){case 0:this.i=r[7];this.cyc+=9;return;case 1:this.R=r[7];this.cyc+=9;return;
     case 2:case 3:r[7]=y===2?this.i:this.R;this.f=(this.f&1)|SZ[r[7]]|(this.iff2?4:0);this.cyc+=9;return;
     case 4:{const m=this.rd(this.hl),a=r[7];this.wr(this.hl,m>>4|a<<4);r[7]=a&0xf0|m&15;this.f=(this.f&1)|SZP[r[7]];this.cyc+=18;return;}
     case 5:{const m=this.rd(this.hl),a=r[7];this.wr(this.hl,m<<4|a&15);r[7]=a&0xf0|m>>4;this.f=(this.f&1)|SZP[r[7]];this.cyc+=18;return;}
     default:this.cyc+=8;return;}}}
  if(x===2&&z<4&&y>=4){const d=y&1?-1:1,rep=y>=6;this.cyc+=16;let again=false;
   if(z===0){const v=this.rd(this.hl);this.wr(this.de,v);this.hl=this.hl+d&0xffff;this.de=this.de+d&0xffff;this.bc=this.bc-1&0xffff;const n=v+r[7];this.f=(this.f&0xC1)|(this.bc?4:0)|(n&8)|((n&2)<<4);again=rep&&this.bc!==0;}
   else if(z===1){const v=this.rd(this.hl),t=r[7]-v&255,h=(r[7]^v^t)&0x10;this.hl=this.hl+d&0xffff;this.bc=this.bc-1&0xffff;const n=t-(h?1:0);this.f=(this.f&1)|2|(t&0x80)|(t?0:0x40)|h|(this.bc?4:0)|(n&8)|((n&2)<<4);again=rep&&this.bc!==0&&t!==0;}
   else if(z===2){const v=this.bus.in(r[1],this);this.wr(this.hl,v);this.hl=this.hl+d&0xffff;r[0]--;this.f=SZ[r[0]]|(v>>6&2);again=rep&&r[0]!==0;}
   else{const v=this.rd(this.hl);r[0]--;this.bus.out(r[1],v,this);this.hl=this.hl+d&0xffff;this.f=SZ[r[0]]|(v>>6&2);again=rep&&r[0]!==0;}
   if(again){this.pc=this.pc-2&0xffff;this.cyc+=5;}return;}
  this.cyc+=8;}
}
g.Z80=Z80;if(typeof module!=='undefined')module.exports=Z80;})(typeof window!=='undefined'?window:globalThis);
