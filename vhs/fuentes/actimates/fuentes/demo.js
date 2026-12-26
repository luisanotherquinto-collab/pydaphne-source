// ===== 6. Codificador: genera una franja válida para la señal de prueba (contenido original) =====
function encodeMsg(by){const b=[...by],s=b.reduce((a,c)=>a+c,0);b.push((256-s%256)&255);
  const W=[1,256|b.length];let acc=0,n=0;for(const x of b){acc|=x<<n;n+=8;while(n>=7){W.push(256|acc&127);acc>>=7;n-=7}}if(n)W.push(256|acc&127);return W}
function encodeField(isdw,W){const B=new Uint8Array(LINES);
  const p=(o,b)=>{for(let i=0;i<b.length;i++)B[o+i]=b[i]},bit=(v,i)=>v>>i&1;
  const a4=(o,v)=>{const[a,b,c,d]=[0,1,2,3].map(i=>bit(v,i));p(o,[a,b,c,d,b^c^d,a^b^d,a^c^d])};
  const a5=(o,v)=>{const[a,b,c,d,e]=[0,1,2,3,4].map(i=>bit(v,i));p(o,[a,b,c,d,e,a^b^c^d,a^b^d^e,a^c^d^e,b^c^d^e])};
  a4(0,isdw);for(let i=0;i<13;i++){a4(7+16*i,W[i]&15);a5(14+16*i,W[i]>>4)}return B}
function packFrame(e,p,k){let bits=[];const put=(v,n)=>{while(n--)bits.push(v>>n&1)};put(e,4);put(0,1);put(p,7);k.forEach((c,j)=>put(c,KB[j]));
  const o=new Array(7).fill(0);bits.forEach((b,i)=>o[i>>3]|=b<<(i&7));return o}
function vowelK(F){let a=[1];const bw=[70,90,130,200,260];F.concat([3500,4400].slice(0,5-F.length)).forEach((f,i)=>{const r=Math.exp(-Math.PI*bw[i]/RATE),q=[1,-2*r*Math.cos(2*Math.PI*f/RATE),r*r],n=new Array(a.length+2).fill(0);a.forEach((x,m)=>q.forEach((y,z)=>n[m+z]+=x*y));a=n});
  const k=[];for(let m=10;m>0;m--){const g=a[m];k[m-1]=g;const n=a.slice(0,m);for(let i=1;i<m;i++)n[i]=(a[i]-g*a[m-i])/(1-g*g);a=n}
  return k.map((v,j)=>{let b=0;D6.K[j].forEach((t,i)=>{if(Math.abs(t/2048-v)<Math.abs(D6.K[j][b]/2048-v))b=i});return b})}
function buildDemo(){
  const V=[[730,1090,2440],[530,1840,2480],[270,2290,3010],[570,840,2410],[300,870,2240]].map(vowelK),F=[];const q=[];
  const at=(t,b)=>q.push({t,w:encodeMsg(b)});
  for(let t=.2;t<14;t+=1.2){[1,2,3,4].forEach((c,i)=>at(t+i*.02,[0xE3,c]));[[1,1],[3,2],[4,3],[6,4],[7,4],[8,4],[9,4]].forEach(([g,c],i)=>at(t+.35+i*.017,[0xE2,g,0,c]))}
  const pi=h=>{let b=1;D6.P.forEach((p,i)=>{if(i&&Math.abs(RATE*16/p-h)<Math.abs(RATE*16/D6.P[b]-h))b=i});return b};
  const talk=(t,ch,f0)=>{let n=0;V.forEach((k,v)=>{for(let i=0;i<16;i++,n++){const e=i<2?6:i>12?5:10;at(t+n*.02,[ch<<5|6,...packFrame(e,pi(f0*(1.12-.02*v-.006*i)),k)]);if(i===0||i===8){at(t+n*.02,[ch<<5|3,0x20|(i?2:6)]);at(t+n*.02,[ch<<5|3,0x30|(i?6:2)])}if(i===4)at(t+n*.02,[ch<<5|3,0x10|(v%2?6:2)])}});at(t+n*.02,[ch<<5|4]);[0x14,0x23,0x33,0].forEach((m,i)=>at(t+n*.02+.1+i*.05,[ch<<5|3,m]))};
  talk(1,1,190);talk(4,2,290);talk(7,3,390);at(10.2,[0x89,1,0]);
  q.sort((a,b)=>a.t-b.t);let buf=[],i=0;const N=Math.round(13*59.94);
  for(let f=0;f<N;f++){while(i<q.length&&q[i].t<=f/59.94)buf.push(...q[i++].w);const W=buf.splice(0,13);while(W.length<13)W.push(0);F.push(encodeField(ISDW_OK[f%8],W))}
  return F}
if(typeof module!=='undefined')module.exports={...module.exports,buildDemo,encodeMsg,encodeField};
