/* ---- audio AC-3 / E-AC-3 de la cinta ----
   Chrome y Firefox no reproducen AC-3 dentro de un MP4 (VLC sí), y además el reproductor solo deja oír una pista. Cuando el
   MP4 trae audio AC-3 o E-AC-3, el video se silencia y aquí se decodifica cada pista con el decodificador de FFmpeg
   (ddcodec.js), sincronizada con el video por WebAudio. Se decodifican solo las dos pistas elegidas como A y B; la consola
   decide cuál suena (D0: 1 = A, 2 = B, 3 = las dos). */
const DDA=(()=>{
  /* Desplazador de tono para la pista B, sin cambiar su duración (sigue sincronizada con el video): dos lectores sobre una
     línea de retardo que avanzan a otra velocidad y se cruzan con ventanas sen² (la suma de las dos ganancias es siempre 1). */
  class Pitch{constructor(f,sr){this.f=f;this.W=Math.round(sr*0.04);this.N=8192;this.b=[new Float32Array(this.N),new Float32Array(this.N)];this.w=0;this.p=0}
    run(L,R){if(Math.abs(this.f-1)<1e-4)return;const N=this.N,W=this.W,b0=this.b[0],b1=this.b[1],dp=(this.f-1)/W;
      for(let i=0;i<L.length;i++){b0[this.w]=L[i];b1[this.w]=R[i];let yl=0,yr=0;
        for(let k=0;k<2;k++){let ph=this.p+k*.5;ph-=Math.floor(ph);const d=4+ph*W,pos=this.w-d+N,i0=Math.floor(pos),fr=pos-i0,a=i0%N,c=(i0+1)%N,g=Math.sin(Math.PI*ph)**2;
          yl+=g*(b0[a]+(b0[c]-b0[a])*fr);yr+=g*(b1[a]+(b1[c]-b1[a])*fr)}
        L[i]=yl;R[i]=yr;this.w=(this.w+1)%N;this.p-=dp;this.p-=Math.floor(this.p)}}}
  const S={on:false,src:null,tracks:[],sel:[0,1],ac:null,master:null,gain:[null,null],mix:1,muted:false,vol:1,pitchB:1.03,ps:null,
    gen:0,anchor:null,cur:[0,0],pre:[false,false],dec:[null,null],next:0,busy:false,srcs:[],err:""};
  const DECODABLE=c=>c==="ac-3"||c==="ec-3";
  const AHEAD=1.2,CHUNK=0.5,DRIFT=0.12;
  function label(t,i){return(i+1)+": "+(t.codec==="ec-3"?"E-AC-3":t.codec==="ac-3"?"AC-3":t.codec)+" "+t.channels+"c "+(t.rate/1000)+" kHz"+(DECODABLE(t.codec)?"":" (no)")}
  async function open(srcSpec){close();S.err="";
    try{const src=srcSpec instanceof Blob?PRESCAN.srcFile(srcSpec):await PRESCAN.srcURL(srcSpec);const moov=await PRESCAN.findMoov(src);if(!moov)return false;
      const M=PRESCAN.movie(moov);S.tracks=M.audio;if(!S.tracks.some(t=>DECODABLE(t.codec)))return false;
      S.src=src;const d=S.tracks.map((t,i)=>DECODABLE(t.codec)?i:-1).filter(i=>i>=0);S.sel=[d[0],d.length>1?d[1]:-1];S.on=true;return true}
    catch(e){S.err=String(e.message||e);return false}}
  function close(){stopAll();S.on=false;S.tracks=[];S.src=null;S.anchor=null;for(const d of S.dec)if(d)try{d.free()}catch(e){}S.dec=[null,null]}
  function ensureCtx(){if(S.ac)return;S.ac=new AudioContext({latencyHint:"playback"});S.master=S.ac.createGain();S.master.connect(S.ac.destination);
    for(let k=0;k<2;k++){S.gain[k]=S.ac.createGain();S.gain[k].connect(S.master)}applyGains(true)}
  function resume(){if(!S.on)return;ensureCtx();if(S.ac.state!=="running")S.ac.resume().catch(()=>{})}
  function stopAll(){S.gen++;for(const s of S.srcs)try{s.stop()}catch(e){}S.srcs=[];S.anchor=null;S.busy=false}
  // índice de la trama AC-3 que suena en el tiempo t (búsqueda binaria en los tiempos de presentación)
  function frameAt(T,t){let lo=0,hi=T.N-1;while(lo<hi){const m=lo+hi+1>>1;if(T.pts[m]<=t)lo=m;else hi=m-1}return lo}
  async function restart(vt,rate){stopAll();ensureCtx();const g=S.gen;
    // el tiempo vt del video se oye ahora: se ancla al reloj de audio menos la latencia de salida (lo que tarda en sonar)
    const lat=(S.ac.outputLatency||0)+(S.ac.baseLatency||0);S.anchor={ac:S.ac.currentTime,media:vt,rate,lat};S.next=vt;
    for(let k=0;k<2;k++){const ti=S.sel[k];if(ti<0||(k===1&&ti===S.sel[0]))continue;const T=S.tracks[ti];
      if(S.dec[k])try{S.dec[k].free()}catch(e){}S.dec[k]=await DDCODEC.decoder();if(g!==S.gen)return;
      const i=frameAt(T,vt);S.cur[k]=Math.max(0,i-1);S.pre[k]=i>0;if(k===1)S.ps=new Pitch(S.pitchB,T.rate)}}   // una trama de más al principio: arma el solapamiento de la MDCT y se descarta
  async function chunk(){const g=S.gen,a=S.anchor;if(!a)return;S.busy=true;let end=Infinity;
    try{for(let k=0;k<2;k++){const ti=S.sel[k];if(ti<0||(k===1&&ti===S.sel[0])||!S.dec[k])continue;const T=S.tracks[ti];
        let i0=S.cur[k],i1=i0;while(i1<T.N&&T.pts[i1]<S.next+CHUNK)i1++;if(i1<=i0){end=Math.min(end,T.dur);continue}
        const bufs=await Promise.all(Array.from({length:i1-i0},(_,j)=>S.src.read(T.off[i0+j],T.size[i0+j])));if(g!==S.gen)return;
        const L=[],R=[];let sr=T.rate,startT=null;
        // cada trama va en su sitio según su tiempo; una trama rota deja un hueco de silencio en vez de frenar el audio para siempre
        const at=[];let broke=false;
        bufs.forEach((b,j)=>{let r=null;try{r=S.dec[k].decode(b)}catch(e){broke=true}if(S.pre[k]&&j===0){S.pre[k]=false;return}if(startT===null)startT=T.pts[i0+j];
          if(!r||!r.channelData.length||!r.channelData[0])return;sr=r.sampleRate||sr;L.push(r.channelData[0]);R.push(r.channelData[1]||r.channelData[0]);at.push(T.pts[i0+j])});
        if(broke){try{S.dec[k].free()}catch(e){}S.dec[k]=await DDCODEC.decoder();if(g!==S.gen)return}
        S.cur[k]=i1;end=Math.min(end,i1<T.N?T.pts[i1]:T.dur);if(startT===null)continue;
        const n=Math.max(1,Math.round(((i1<T.N?T.pts[i1]:T.dur)-startT)*sr)),ab=S.ac.createBuffer(2,n,sr),c0=ab.getChannelData(0),c1=ab.getChannelData(1);
        for(let j=0;j<L.length;j++){const o=Math.round((at[j]-startT)*sr);if(o>=n)continue;const m=Math.min(L[j].length,n-o);c0.set(m<L[j].length?L[j].subarray(0,m):L[j],o);c1.set(m<R[j].length?R[j].subarray(0,m):R[j],o)}
        if(k===1&&S.ps)S.ps.run(c0,c1);   // tono de la pista B (el retardo medio de ~20 ms se compensa abajo)
        const s=S.ac.createBufferSource();s.buffer=ab;s.playbackRate.value=a.rate;s.connect(S.gain[k]);
        const when=a.ac+(startT-a.media)/a.rate-a.lat-(k===1&&S.ps&&S.pitchB!==1?(4+S.ps.W/2)/sr/a.rate:0),now=S.ac.currentTime;
        if(when>=now)s.start(when);else{const skip=(now-when)*a.rate;if(skip<n/sr)s.start(now,skip)}
        s.onended=()=>{const i=S.srcs.indexOf(s);if(i>=0)S.srcs.splice(i,1)};S.srcs.push(s)}
      if(g===S.gen)S.next=end===Infinity?S.next+CHUNK:end}
    catch(e){S.err=String(e.message||e);await new Promise(r=>setTimeout(r,400))}finally{if(g===S.gen)S.busy=false}} // si falla la lectura (red), se reintenta
  // se llama en cada cuadro de la interfaz
  function tick(v){if(!S.on||!S.ac||S.ac.state!=="running")return;
    if(v.paused||v.seeking||v.readyState<2){if(S.anchor)stopAll();return}
    const vt=v.currentTime,rate=v.playbackRate||1,a=S.anchor;
    if(!a||a.rate!==rate||Math.abs(a.media+(S.ac.currentTime-a.ac)*a.rate-vt)>DRIFT){if(!S.busy)restart(vt,rate);return}
    S.drift=a.media+(S.ac.currentTime-a.ac)*a.rate-vt;
    S.off=Math.abs(S.drift)>0.03?(S.off||0)+1:0;if(S.off>45&&!S.busy){S.off=0;restart(vt,rate);return}  // re-anclar si queda corrido
    if(!S.busy&&S.next<vt+AHEAD)chunk()}
  // D0 del guion: 0 = silencio, 1 = solo A, 2 = solo B, 3 = A y B juntas (cada una a 0.71 para no saturar)
  function applyGains(now){if(!S.ac)return;const t=S.ac.currentTime,tc=now?0.001:0.015,same=S.sel[1]===S.sel[0]||S.sel[1]<0,m=S.mix&3;
    const gA=same?(m?1:0):(m===3?.71:m&1?1:0),gB=same?0:(m===3?.71:m&2?1:0);
    S.gain[0].gain.setTargetAtTime(gA,t,tc);S.gain[1].gain.setTargetAtTime(gB,t,tc);
    S.master.gain.setTargetAtTime(S.muted?0:S.vol,t,tc)}
  function setMix(aud,muted){S.mix=aud&3;S.muted=!!muted;applyGains(false)}
  function setPitch(f){S.pitchB=f;stopAll()}
  function setSel(a,b){S.sel=[a,b];stopAll();applyGains(true)}
  return{open,close,resume,tick,setMix,setSel,setPitch,label,state:S,decodable:DECODABLE,Pitch}})();


