// guion compartido: decide que tecla mandar segun el estado de la consola
(function(g){g.makeDemo=function(m){let ni=0,cool=0,done={},last=-1,seen=0;const NAME=['L','U','I','S','F3'];const ROUTE={0:'F3',1:'F3',2:'F4',8:'F2',11:'F4',10:'F4',23:'F1'};
 const M=m.mem,E={};for(const b of[0xd000,0xd800])for(let i=0;i<0x60;i++){const a=b+i*16;if(M[a]===255&&M[a+1]===255)continue;for(let c=3;c<7;c++)if(M[a+c])(E[i]=E[i]||[]).push(M[a+c]);}
 const D={0x1d:0,0x18:0};for(let k=0;k<30;k++)for(const i in E)for(const q of E[i])if(D[q]!=null&&(D[i]==null||D[i]>D[q]+1))D[i]=D[q]+1;const vis={};
 return function(say,t){ // devuelve tecla o null; llamar una vez por campo
  if(cool>0){cool--;return null;}const P=(k,c)=>{cool=c||60;return k;};
  if(/WANT TO PLAY/.test(say)&&!done.a&&m.ld.mode==='still'){done.a=1;cool=150;done.k='1';}
  else if(/SELECT 1, FOR/.test(say)&&!done.b){done.b=1;cool=230;done.k='1';}
  else if(/CAAN|PRESS/.test(say)&&!done.c){done.c=1;cool=130;done.k='F3';}
  else if(done.c&&m.mem[0xbe00]===1&&ni<5){if(!done.n){done.n=1;cool=200;return null;}return P(NAME[ni++],58);}
  else if(ni===5&&m.mem[0xbe00]===1&&/LUIS/.test(say)&&!done.d){done.d=1;cool=300;done.k='1';}
  else if(/VOICE PRINT/.test(say)&&!done.e){done.e=1;cool=150;done.k='0';}
  else if(/SELECT 1, 2/.test(say)&&!done.f){done.f=1;cool=200;done.k='1';}
  else if(done.k){const k=done.k;done.k=null;return P(k,30);}
  else if(done.f&&/LUCK/.test(say)===false||done.f){const s=m.mem[0xbc81];if(s!==last){last=s;seen=0;}if(m.ld.mode==='play'&&m.ld.frame>8838)seen=1;else if(m.ld.mode==='still'&&seen)seen++;if(seen>(s<2?2:48)&&m.ld.mode==='still'&&cool===0){const ix=m.cpu.ix;if(s<2){if(!done['s'+s]){done['s'+s]=1;return P('F3',60);}}else if(ix>=0xd000&&ix<0xe000){let b=null,bd=99;for(let c=0;c<4;c++){const q=M[ix+3+c];if(q&&D[q]!=null){const dd=D[q]+(vis[q]||0)*1.5;if(dd<bd){bd=dd;b=c;}}}if(b!=null&&seen<900){vis[M[ix+3+b]]=(vis[M[ix+3+b]]||0)+1;seen=1000;return P(['F1','F2','F3','F4'][b],60);}}}}
  return null;};};if(typeof module!=='undefined')module.exports=g.makeDemo;})(typeof window!=='undefined'?window:globalThis);
