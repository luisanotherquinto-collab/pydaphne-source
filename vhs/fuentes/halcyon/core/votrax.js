// Votrax SC-01 (port of the MAME die-level simulation by O. Galibert, BSD-3) driven with SSI-263 timing
(function(g){'use strict';
const GW=[0,-4/7,1,6/7,5/7,4/7,3/7,2/7,1/7];
const MAP=[0x03,0x2c,0x3b,0x3c,0x22,0x21,0x29,0x27,0x20,0x05,0x01,0x00,0x2e,0x2f,0x15,0x15,0x13,0x26,0x35,0x17,0x36,0x16,0x28,0x37,0x32,0x32,0x31,0x23,0x3a,0x2b,0x2b,0x2b,0x18,0x18,0x18,0x2d,0x0e,0x1e,0x1c,0x25,0x2a,0x19,0x03,0x03,0x1b,0x03,0x03,0x12,0x1f,0x07,0x11,0x0f,0x1d,0x38,0x39,0x0c,0x0d,0x14,0x08,0x34,0x28,0x37,0x02,0x18];
class Votrax{constructor(rom,clock){this.clk=clock||720000;this.s=this.clk/18;this.c=this.clk/36;this.tab=[];
  for(let i=0;i<64;i++){const b=n=>rom[i*8+(n>>3)]>>(n&7)&1;const bs=(...a)=>a.reduce((v,n)=>v<<1|b(n),0);
   const ph=bs(61,60,59,58,57,56);let dur=0;for(const n of[37,38,39,40,41,42,43])dur=dur<<1|(b(n)^1);
   this.tab[ph]={f1:bs(0,7,14,21),va:bs(1,8,15,22),f2:bs(2,9,16,23),fc:bs(3,10,17,24),f2q:bs(4,11,18,25),f3:bs(5,12,19,26),fa:bs(6,13,20,27),cld:bs(34,32,30,28),vd:bs(35,33,31,29),cl:b(36),dur,pause:ph===3||ph===0x3e};}
  this.reset();}
 reset(){this.p=this.tab[0x3f];this.cfa=this.cfc=this.cva=this.cf1=this.cf2=this.cf2q=this.cf3=0;this.lim=100;this.pt=0;this.ticks=0;this.pitch=0;this.clo=0;this.uc=0;this.ccl=1;this.ns=0;this.cn=0;this.infl=1;this.ph=0;
  const z=()=>new Float64Array(4);for(const k of['v1','v2','v3','n1','n2','n3','n4','a1','a2','a3','a4','a5','a6'])this[k]=z();this.q=[];this.n=0;this.commit(true);}
 say(ssi,dur){this.q.push([MAP[ssi],dur]);} // queued by sample accurate caller
 set(ph,dur){this.p=this.tab[ph]||this.tab[0x3f];this.ph=ph;this.pt=0;this.ticks=0;this.lim=Math.max(1,Math.round((dur||.05)*this.c/16));if(this.p.cld===0)this.ccl=this.p.cl;}
 caps(v,a){let t=0;for(let i=0;i<a.length;i++)if(v>>i&1)t+=a[i];return t;}
 std(c1t,c1b,c2t,c2b,c3,c4){const C=this.c,S=this.s,k0=c1t/(C*c1b),k1=c4*c2t/(C*c1b*c3),k2=c4*c2b/(C*C*c1b*c3);const f=Math.sqrt(Math.abs(k0*k1-k2))/(2*Math.PI*k2),zc=2*Math.PI*f/Math.tan(Math.PI*f/S),m0=zc*k0,m1=zc*k1,m2=zc*zc*k2;
  const b0=1+m1+m2;return [(1+m0)/b0,(3+m0)/b0,(3-m0)/b0,(1-m0)/b0,(3+m1-m2)/b0,(3-m1-m2)/b0,(1-m1+m2)/b0];}
 commit(force){this.fa=this.cfa>>4;this.fc=this.cfc>>4;this.va=this.cva>>4;
  if(force||this.f1!==this.cf1>>4){this.f1=this.cf1>>4;this.F1=this.std(11247,11797,949,52067,2280+this.caps(this.f1,[2546,4973,9861,19724]),166272);}
  if(force||this.f2!==this.cf2>>3||this.f2q!==this.cf2q>>4){this.f2=this.cf2>>3;this.f2q=this.cf2q>>4;this.F2=this.std(24840,29154,829+this.caps(this.f2q,[1390,2965,5875,11297]),38180,2352+this.caps(this.f2,[833,1663,3164,6327,12654]),34270);}
  if(force||this.f3!==this.cf3>>4){this.f3=this.cf3>>4;this.F3=this.std(0,17594,868,18828,8480+this.caps(this.f3,[2226,4485,9056,18111]),50019);}
  if(force){this.F4=this.std(0,28810,1165,21457,8558,7289);const C=this.c,S=this.s;let k=23131/(C*1122)*(150/4000),f=1/(2*Math.PI*k),zc=2*Math.PI*f/Math.tan(Math.PI*f/S),m=zc*k;this.FX=[1/(1+m),(1-m)/(1+m)];
   const c1=15500,c2t=14854,c2b=8450,c3=9523,c4=14083,k0=c2t*c3*c2b/c4,k1=c2t*(C*c2b),k2=c1*c2t*c3/(C*c4);f=Math.sqrt(1/k2)/(2*Math.PI);zc=2*Math.PI*f/Math.tan(Math.PI*f/S);const m0=zc*k0,m1=zc*k1,m2=zc*zc*k2,b0=1+m1+m2;this.FN=[m0/b0,-m0/b0,(2-2*m2)/b0,(1-m1+m2)/b0];}}
 chip(){const p=this.p;if(this.ticks!==16){if(++this.pt>=this.lim){this.pt=0;this.ticks++;if(this.ticks===p.cld)this.ccl=p.cl;}}
  if(++this.uc===0x30)this.uc=0;const I=(r,t)=>(r-(r>>3)+(t<<1))&255;
  if(this.uc===0x28&&(!p.pause||!(this.fa||this.va))){this.cfc=I(this.cfc,p.fc);this.cf1=I(this.cf1,p.f1);this.cf2=I(this.cf2,p.f2);this.cf2q=I(this.cf2q,p.f2q);this.cf3=I(this.cf3,p.f3);}
  if(!(this.uc&15)){if(this.ticks>=p.vd)this.cfa=I(this.cfa,p.fa);if(this.ticks>=p.cld)this.cva=I(this.cva,p.va);}
  if(!this.ccl&&(this.fa||this.va))this.clo=0;else if(this.clo!==28)this.clo++;
  this.pitch=this.pitch+1&255;if(this.pitch===((0xe0^(this.infl<<5)^(this.f1<<1))+2))this.pitch=0;if((this.pitch&0xf9)===8)this.commit(false);
  const inp=this.cn&&this.ns!==0x7fff?1:0;this.ns=(this.ns<<1&0x7ffe)|inp;this.cn=((this.ns>>14^this.ns>>13)&1)^1;}
 sample(){if(++this.n&1)this.chip();const sh=(v,h)=>{h[3]=h[2];h[2]=h[1];h[1]=h[0];h[0]=v;};
  const ap=(x,y,F)=>x[0]*F[0]+x[1]*F[1]+x[2]*F[2]+x[3]*F[3]-y[0]*F[4]-y[1]*F[5]-y[2]*F[6];
  let v=this.pitch>=72?0:GW[this.pitch>>3];sh(v*this.va/15,this.v1);v=ap(this.v1,this.v2,this.F1);sh(v,this.v2);v=ap(this.v2,this.v3,this.F2);sh(v,this.v3);
  let n=1e4*((this.pitch&0x40?this.cn:0)?1:-1)*this.fa/15;sh(n,this.n1);n=this.n1[0]*this.FN[0]+this.n1[2]*this.FN[1]-this.n2[0]*this.FN[2]-this.n2[1]*this.FN[3];sh(n,this.n2);
  sh(v,this.a1);let q=ap(this.a1,this.a2,this.F3);sh(q,this.a2);q+=n*(5+(15^this.fc))/20;sh(q,this.a3);q=ap(this.a3,this.a4,this.F4);sh(q,this.a4);
  q=q*(7^(this.clo>>2))/7;const o=q*this.FX[0]-this.a6[0]*this.FX[1];sh(o,this.a6);return o*.35;}
}
Votrax.MAP=MAP;g.Votrax=Votrax;if(typeof module!=='undefined')module.exports=Votrax;})(typeof window!=='undefined'?window:globalThis);
