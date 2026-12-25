/* ---- escaneo rápido de toda la cinta (WebCodecs) ----
   Lee el MP4 directamente (sin el reproductor), decodifica cada cuadro con VideoDecoder más rápido que el tiempo real y pasa
   la franja por el mismo receptor. No pierde cuadros aunque el navegador se atrase al reproducir, así que arma también los
   bloques grandes con pocas copias y las capturas a 30 cuadros/s entrelazadas. Si el archivo no es MP4 (H.264/H.265) o el
   navegador no tiene WebCodecs, queda solo el escaneo en vivo. */
const PRESCAN=(()=>{
  const u32=(b,o)=>(b[o]<<24|b[o+1]<<16|b[o+2]<<8|b[o+3])>>>0,u16=(b,o)=>b[o]<<8|b[o+1],i32=(b,o)=>b[o]<<24|b[o+1]<<16|b[o+2]<<8|b[o+3];
  const u64=(b,o)=>u32(b,o)*4294967296+u32(b,o+4),typ=(b,o)=>String.fromCharCode(b[o],b[o+1],b[o+2],b[o+3]);
  function boxes(b,s,e){const L=[];while(s+8<=e){let n=u32(b,s),h=8;const t=typ(b,s+4);if(n===1){n=u64(b,s+8);h=16}else if(n===0)n=e-s;if(n<h||s+n>e)break;L.push({t,s:s+h,e:s+n});s+=n}return L}
  const kid=(b,x,t)=>boxes(b,x.s,x.e).find(c=>c.t===t),path=(b,x,...ts)=>{for(const t of ts){if(!x)return null;x=kid(b,x,t)}return x};
  function srcFile(f){return{size:f.size,read:(o,l)=>f.slice(o,o+l).arrayBuffer().then(a=>new Uint8Array(a))}}
  async function srcURL(u){const r=await fetch(u,{headers:{Range:"bytes=0-0"}});const cr=r.headers.get("Content-Range");await r.arrayBuffer();
    const size=cr?+cr.split("/")[1]:+r.headers.get("Content-Length");if(!size||r.status!==206)throw new Error("el servidor no admite rangos");
    return{size,read:(o,l)=>fetch(u,{headers:{Range:"bytes="+o+"-"+(o+l-1)}}).then(r=>r.arrayBuffer()).then(a=>new Uint8Array(a))}}
  async function findMoov(src){let o=0;while(o+8<=src.size){const h=await src.read(o,16);let n=u32(h,0);const t=typ(h,4);if(n===1)n=u64(h,8);else if(n===0)n=src.size-o;
      if(t==="moov")return src.read(o,n);if(n<8)break;o+=n}return null}
  function hevcCodec(c){const b1=c[1],sp=["","A","B","C"][b1>>6],tier=b1&32?"H":"L",prof=b1&31;let comp=u32(c,2),rev=0;for(let i=0;i<32;i++){rev=(rev<<1|comp&1)>>>0;comp>>>=1}
    const cons=Array.from(c.slice(6,12));while(cons.length&&!cons[cons.length-1])cons.pop();
    return"hvc1."+sp+prof+"."+rev.toString(16)+"."+tier+c[12]+(cons.length?"."+cons.map(x=>x.toString(16)).join("."):"")}
  // tabla de muestras de una pista: desplazamiento, tamaño, tiempo de presentación (s) y si es muestra clave
  function table(m,tk,mts){const md=kid(m,tk,"mdia"),mh=kid(m,md,"mdhd"),v1=m[mh.s]===1,ts=u32(m,mh.s+(v1?20:12));
    let shift=0;const el=path(m,tk,"edts","elst");
    if(el){const ev=m[el.s],n=u32(m,el.s+4);let o=el.s+8,empty=0;for(let i=0;i<n;i++){const dur=ev?u64(m,o):u32(m,o),mt=ev?i32(m,o+12):i32(m,o+4);o+=ev?20:12;
        if(mt===-1){empty+=dur/mts;continue}shift=-mt/ts+empty;break}}
    const st=path(m,md,"minf","stbl");if(!st)return{err:"pista sin tabla"};const g=t=>kid(m,st,t);
    const sz=g("stsz");if(!sz)return{err:"MP4 fragmentado"};const fixed=u32(m,sz.s+4),N=u32(m,sz.s+8);if(!N)return{err:"MP4 fragmentado"};
    const size=new Uint32Array(N);for(let i=0;i<N;i++)size[i]=fixed||u32(m,sz.s+12+4*i);
    const co=g("stco")||g("co64"),c64=co.t==="co64",nc=u32(m,co.s+4),choff=new Float64Array(nc);for(let i=0;i<nc;i++)choff[i]=c64?u64(m,co.s+8+8*i):u32(m,co.s+8+4*i);
    const sc=g("stsc"),ns=u32(m,sc.s+4),off=new Float64Array(N);let si=0;
    for(let k=0;k<ns;k++){const fc=u32(m,sc.s+8+12*k)-1,spc=u32(m,sc.s+12+12*k),last=k+1<ns?u32(m,sc.s+8+12*(k+1))-1:nc;
      for(let c=fc;c<last&&si<N;c++){let o=choff[c];for(let j=0;j<spc&&si<N;j++){off[si]=o;o+=size[si];si++}}}
    const pts=new Float64Array(N),tt=g("stts");let d=0;si=0;for(let k=0,n=u32(m,tt.s+4);k<n;k++){const cnt=u32(m,tt.s+8+8*k),dl=u32(m,tt.s+12+8*k);for(let j=0;j<cnt&&si<N;j++){pts[si++]=d;d+=dl}}
    const ct=g("ctts");if(ct){si=0;for(let k=0,n=u32(m,ct.s+4);k<n;k++){const cnt=u32(m,ct.s+8+8*k),of=m[ct.s]?i32(m,ct.s+12+8*k):u32(m,ct.s+12+8*k);for(let j=0;j<cnt&&si<N;j++)pts[si++]+=of}}
    for(let i=0;i<N;i++)pts[i]=pts[i]/ts+shift;
    const key=new Uint8Array(N),ss=g("stss");if(ss){for(let k=0,n=u32(m,ss.s+4);k<n;k++)key[u32(m,ss.s+8+4*k)-1]=1}else key.fill(1);
    const sd=g("stsd"),e0=sd.s+8;return{N,size,off,pts,key,dur:d/ts,e0,et:typ(m,e0+4),ee:e0+u32(m,e0)}}
  // pistas de la película: la de video (para el escaneo rápido) y las de audio (para el audio AC-3 / E-AC-3)
  function movie(m){const root={s:8,e:m.length},mvhd=kid(m,root,"mvhd");const mts=mvhd?u32(m,mvhd.s+(m[mvhd.s]===1?20:12)):1000;
    const out={video:null,audio:[]};
    for(const tk of boxes(m,8,m.length).filter(x=>x.t==="trak")){const md=kid(m,tk,"mdia"),hd=md&&kid(m,md,"hdlr");if(!hd)continue;const h=typ(m,hd.s+8);
      if(h==="vide"&&!out.video){const T=table(m,tk,mts);if(T.err){out.video={err:T.err};continue}
        const e0=T.e0,cw=u16(m,e0+32),ch=u16(m,e0+34);let codec=null,desc=null;
        for(const c of boxes(m,e0+86,T.ee)){const p=m.slice(c.s,c.e);
          if(c.t==="avcC"){codec=T.et+"."+[1,2,3].map(i=>p[i].toString(16).padStart(2,"0")).join("");desc=p}
          else if(c.t==="hvcC"){codec=hevcCodec(p).replace(/^hvc1/,T.et==="hev1"?"hev1":"hvc1");desc=p}}
        out.video=codec?Object.assign(T,{codec,desc,cw,ch}):{err:"códec "+T.et}}
      else if(h==="soun"){const T=table(m,tk,mts);if(T.err)continue;const e0=T.e0;
        out.audio.push(Object.assign(T,{codec:T.et,channels:u16(m,e0+24),rate:u32(m,e0+32)>>>16}))}}
    return out}
  function track(m){const M=movie(m);return M.video||{err:"sin pista de video"}}
  /* run(fuente, alCuadro(cuadro, t), progreso(fracción)) -> promesa; stop() la corta */
  let stopFlag=false;
  async function run(srcSpec,onFrame,onProg){stopFlag=false;
    if(!("VideoDecoder" in window))throw new Error("el navegador no tiene WebCodecs");
    const src=srcSpec instanceof Blob?srcFile(srcSpec):await srcURL(srcSpec);
    const moov=await findMoov(src);if(!moov)throw new Error("no es un MP4 (sin moov)");
    const T=track(moov);if(!T||T.err)throw new Error(T?T.err:"pista no válida");
    const cfg={codec:T.codec,description:T.desc,codedWidth:T.cw,codedHeight:T.ch,optimizeForLatency:false};
    const sup=await VideoDecoder.isConfigSupported(cfg).catch(()=>({supported:false}));if(!sup.supported)throw new Error("el navegador no decodifica "+T.codec);
    let err=null,pend=0;const dec=new VideoDecoder({output:f=>{pend--;try{onFrame(f,f.timestamp/1e6)}finally{f.close()}},error:e=>err=e});dec.configure(cfg);
    const MAXB=4<<20;let i=0;onProg&&onProg(0,T);   // primero avisa cuántos cuadros por segundo tiene (campos sueltos o entrelazados)
    while(i<T.N&&!stopFlag&&!err){let j=i,lo=T.off[i],hi=lo+T.size[i];  // lote de cuadros contiguos en el archivo
      while(j+1<T.N&&T.off[j+1]===T.off[j]+T.size[j]&&T.off[j+1]+T.size[j+1]-lo<=MAXB){j++;hi=T.off[j]+T.size[j]}
      const buf=await src.read(lo,hi-lo);
      for(let k=i;k<=j;k++){while((dec.decodeQueueSize>6||pend>10)&&!err)await new Promise(r=>setTimeout(r,2));
        const o=T.off[k]-lo;dec.decode(new EncodedVideoChunk({type:T.key[k]?"key":"delta",timestamp:Math.round(T.pts[k]*1e6),data:buf.subarray(o,o+T.size[k])}));pend++}
      i=j+1;onProg&&onProg(i/T.N,T)}
    if(!err&&!stopFlag)await dec.flush().catch(e=>err=e);dec.close();if(err)throw err;return{frames:T.N,stopped:stopFlag}}
  return{run,stop:()=>{stopFlag=true},track,movie,findMoov,srcFile,srcURL}})();


