// Reconocedor de voz entrenable: banco de 16 filtros (ASA-16) + DTW, como el par ASA-16 / MC6803 de la consola
(function(g){'use strict';
const NB=16,FR=.016;
class VRU{constructor(vr,onlog){this.v=vr;this.log=onlog||(()=>{});this.tpl={};this.bands=new Float32Array(NB);this.st=0;this.buf=[];this.noise=1e-5;this.mute=0;this.key='halcyon_vp_';this.cart='x';vr.oncmd=(c,s)=>this.cmd(c,s);this.fft=null;this.lev=0;this.acc=new Float32Array(0);}
 load(cart){this.cart=cart;try{this.tpl=JSON.parse(localStorage.getItem(this.key+cart)||'{}');}catch(e){this.tpl={};}}
 save(){try{localStorage.setItem(this.key+this.cart,JSON.stringify(this.tpl));}catch(e){}}
 count(){return Object.keys(this.tpl).length;}
 cmd(c,sel){this.st=0;this.buf=[];if(c===3){this.tpl={};this.save();}if(c===1){this.v.busy=1;this.v.ok=0;this.sel=sel;this.t0=this.time||0;if(!this.v.mic){this.v.busy=0;}}}
 async mic(ctx){const s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});this.stream=s;const src=ctx.createMediaStreamSource(s);const sp=ctx.createScriptProcessor(1024,1,1);src.connect(sp);const z=ctx.createGain();z.gain.value=0;sp.connect(z);z.connect(ctx.destination);sp.onaudioprocess=e=>this.feed(e.inputBuffer.getChannelData(0),ctx.sampleRate);this.v.mic=1;this.sp=sp;this.src=src;}
 setRate(sr){this.sr=sr;this.hop=Math.round(sr*FR);this.N=1024;const N=this.N;this.win=new Float32Array(N);for(let i=0;i<N;i++)this.win[i]=.5-.5*Math.cos(2*Math.PI*i/N);this.cos=new Float32Array(N/2);this.sin=new Float32Array(N/2);for(let i=0;i<N/2;i++){this.cos[i]=Math.cos(2*Math.PI*i/N);this.sin[i]=Math.sin(2*Math.PI*i/N);}
  const lo=180,hi=6400,mel=f=>2595*Math.log10(1+f/700),im=m=>700*(Math.pow(10,m/2595)-1);this.edge=[];for(let b=0;b<=NB+1;b++)this.edge.push(im(mel(lo)+(mel(hi)-mel(lo))*b/(NB+1))*N/sr);}
 feed(x,sr){if(this.sr!==sr)this.setRate(sr);const a=new Float32Array(this.acc.length+x.length);a.set(this.acc);a.set(x,this.acc.length);let p=0;while(p+this.N<=a.length){this.frame(a.subarray(p,p+this.N));p+=this.hop;}this.acc=a.slice(p);}
 spec(x){const N=this.N,re=new Float32Array(N),im=new Float32Array(N);for(let i=0,j=0;i<N;i++){re[j]=x[i]*this.win[i];let m=N>>1;while(m>=1&&j&m){j^=m;m>>=1;}j|=m;}
  for(let s=2;s<=N;s<<=1){const h=s>>1,q=N/s;for(let i=0;i<N;i+=s)for(let k=0;k<h;k++){const c=this.cos[k*q],d=-this.sin[k*q],l=i+k,r=l+h,tr=re[r]*c-im[r]*d,ti=re[r]*d+im[r]*c;re[r]=re[l]-tr;im[r]=im[l]-ti;re[l]+=tr;im[l]+=ti;}}
  const o=new Float32Array(NB);for(let b=0;b<NB;b++){const a=this.edge[b],m=this.edge[b+1],z=this.edge[b+2];let e=0,w=0;for(let k=Math.ceil(a);k<z;k++){const g=k<m?(k-a)/(m-a):(z-k)/(z-m);e+=g*(re[k]*re[k]+im[k]*im[k]);w+=g;}o[b]=e/(w||1)/N;}return o;}
 frame(x){this.time=(this.time||0)+FR;let e=0;for(let i=0;i<x.length;i++)e+=x[i]*x[i];e/=x.length;const s=this.spec(x);for(let b=0;b<NB;b++){const d=Math.max(0,Math.min(1,(Math.log10(s[b]+1e-9)+6.5)/5));this.bands[b]=Math.max(d,this.bands[b]*.8);}this.lev=Math.min(1,Math.sqrt(e)*8);
  if(this.mute>0){this.mute-=FR;this.st=0;this.buf=[];return;}
  const th=Math.max(this.noise*6,2.5e-5);if(this.st===0){this.noise+=(Math.min(e,this.noise*3)-this.noise)*.03;}
  const f=Array.from(s,v=>Math.log(v+1e-8));
  if(this.v.mode!==1&&this.v.mode!==2)return;
  if(this.v.mode===1&&this.v.busy&&this.st===0&&this.time-this.t0>5){this.v.busy=0;this.v.ok=0;this.log('sin voz');return;}
  if(this.st===0){this.pre=(this.pre||[]).slice(-4);this.pre.push(f);if(e>th){if(++this.up>=2){this.st=1;this.buf=this.pre.slice();this.sil=0;this.pre=[];}}else this.up=0;}
  else{this.buf.push(f);if(e<th)this.sil++;else this.sil=0;if(this.sil>18||this.buf.length>150){const b=this.buf.slice(0,this.buf.length-Math.max(0,this.sil-3));this.st=0;this.up=0;this.buf=[];if(b.length>=8)this.done(b);}}}
 norm(b){const n=b.length,o=[];let mx=-99;const mean=new Float32Array(NB);for(const f of b){let s=0;for(let k=0;k<NB;k++){mean[k]+=f[k]/n;s+=f[k];}mx=Math.max(mx,s/NB);}
  for(const f of b){let s=0;for(let k=0;k<NB;k++)s+=f[k];s/=NB;const r=[];for(let k=0;k<NB;k++)r.push(+(((f[k]-s)*.75+(f[k]-mean[k])*.25)).toFixed(2));r.push(+((s-mx)*.9).toFixed(2));o.push(r);}return o;}
 dtw(a,b){const n=a.length,m=b.length;if(n>m*2.2||m>n*2.2)return 99;let p=new Float32Array(m+1).fill(1e9);p[0]=0;const D=(x,y)=>{let s=0;for(let k=0;k<x.length;k++){const d=x[k]-y[k];s+=d*d;}return Math.sqrt(s);};for(let i=1;i<=n;i++){const q=new Float32Array(m+1).fill(1e9);const c=i*m/n,w=Math.max(8,m*.28);for(let j=Math.max(1,Math.floor(c-w));j<=Math.min(m,Math.ceil(c+w));j++){const d=D(a[i-1],b[j-1]);q[j]=Math.min(p[j-1]+2*d,p[j]+d,q[j-1]+d);}p=q;}return p[m]/(n+m);}
 match(x){let r=[];for(const k in this.tpl){let b=99;for(const t of this.tpl[k])b=Math.min(b,this.dtw(x,t));r.push([b,+k]);}r.sort((a,b)=>a[0]-b[0]);return r;}
 done(b){const x=this.norm(b);if(this.v.mode===1&&this.v.busy){(this.tpl[this.sel]=this.tpl[this.sel]||[]).push(x);if(this.tpl[this.sel].length>3)this.tpl[this.sel].shift();this.save();this.v.ok=1;this.v.busy=0;this.log('huella '+this.name(this.sel));return;}
  if(this.v.mode===2){const r=this.match(x);if(!r.length)return;const d=r[0][0],d2=r[1]?r[1][0]:d*2;const conf=Math.max(0,Math.min(99,Math.round((d2/d-1)*220+30)));if(d<5.2&&d2/d>1.04){this.log(this.name(r[0][1])+'  '+conf+'%');this.post(r[0][1],conf);}else this.log('no entendi ('+this.name(r[0][1])+'?)');}}
 post(k,c){if(this.onword)this.onword(k,c);}
 name(k){return (this.names&&this.names[k])||String.fromCharCode(k);}
}
g.HVRU=VRU;if(typeof module!=='undefined')module.exports=VRU;})(typeof window!=='undefined'?window:globalThis);
