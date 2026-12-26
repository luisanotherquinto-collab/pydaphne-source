// ===== Lectura adelantada: decodifica la franja unos segundos antes que la imagen =====
// Un "archivo" que vive en internet: misma interfaz que File.slice, con Range
class NetFile{constructor(url,size){this.url=url;this.size=size;this.name=decodeURIComponent(url.split('/').pop())}
  slice(a,b){return{arrayBuffer:()=>this.get(a,b)}}
  async get(a,b,sig){b=Math.min(b,this.size);for(let k=0;;k++)try{const r=await fetch(this.url,{headers:{Range:`bytes=${a}-${b-1}`},signal:sig});if(r.status!==206&&!(r.status===200&&a===0))throw Error('Archive respondió '+r.status);const d=await r.arrayBuffer();if(d.byteLength!==b-a)throw Error('descarga cortada');return d}
    catch(e){if(e.name==='AbortError'||k>=3)throw e;await new Promise(r=>setTimeout(r,400*(k+1)))}}}
const SW=24,LEAD=8;                       // columnas que se analizan, segundos de adelanto
// Fuente MPEG-2 (MPG original de Archive)
class MpgSource{
  constructor(file,dur){this.f=file;this.dur=dur;this.t0=null;this.g=new Uint8Array(SW*480)}
  async pts(p){const b=new Uint8Array(await this.f.get(p,p+262144,this.ab.signal));for(let i=0;i+20<b.length;i++)if(!b[i]&&!b[i+1]&&b[i+2]===1&&b[i+3]===0xE0&&(b[i+6]&0xC0)===0x80&&b[i+7]&0x80)return M2.PS.pts(b,i+9);return null}
  async run(t,emit,wait){this.ab=new AbortController;const S=this.f.size,sig=this.ab.signal;if(this.t0===null)this.t0=await this.pts(0)||0;
    let a=0,b=S,ta=this.t0,tb=this.dur+this.t0,p=0;const T=t+this.t0;           // busca el byte por marca de tiempo
    for(let n=0;n<8&&T>this.t0+2;n++){p=Math.max(0,Math.min(S-3e5,Math.floor((a+(b-a)*(T-1.6-ta)/(tb-ta))/2048)*2048));const x=await this.pts(p);if(x===null||x<=T-.6&&x>T-5)break;if(x<T){a=p;ta=x}else{b=p;tb=x}if(p<=0)break}
    const g=this.g,ps=new M2.PS((y,tt)=>{const z=tt-this.t0;if(z<t-.05)return;for(let j=0;j<480;j++)for(let i=0;i<SW;i++){const v=(y[j*M2.ST+i]-16)*1.164;g[j*SW+i]=v<0?0:v>255?255:v}this.at=z;emit(g,z,false)});
    this.at=t;let next=null;const N=2e6;const pull=q=>q<S?this.f.get(q,q+N,sig):null;
    while(!sig.aborted&&p<S){const d=new Uint8Array(await(next||pull(p)));p+=N;next=pull(p);if(next)next.catch(()=>{});for(let i=0;i<d.length;i+=262144){ps.push(d.subarray(i,i+262144));await new Promise(r=>setTimeout(r));if(sig.aborted)return;await wait(()=>this.at)}}
    ps.flush()}
  stop(){this.ab&&this.ab.abort()}
}
// Fuente MP4 con WebCodecs (archivo local o en internet)
function frameReader(m){const c=document.createElement('canvas');c.width=SW;c.height=480;const q=c.getContext('2d',{willReadFrequently:true});let buf=null;const nat=m.h===480&&m.w<=720;
  return async(fr,g)=>{if(nat&&fr.format&&/^(I420|NV12)/.test(fr.format)){const r={x:fr.visibleRect.x,y:fr.visibleRect.y,width:SW,height:480},z=fr.allocationSize({rect:r});if(!buf||buf.length<z)buf=new Uint8Array(z);
      const L=await fr.copyTo(buf,{rect:r}),s=L[0].stride,o=L[0].offset;for(let y=0;y<480;y++)for(let x=0;x<SW;x++){const v=(buf[o+y*s+x]-16)*1.164;g[y*SW+x]=v<0?0:v>255?255:v}}
    else{q.drawImage(fr,0,0,nat?SW:SW*m.w/640,m.h,0,0,SW,480);const d=q.getImageData(0,0,SW,480).data;for(let i=0,j=0;i<g.length;i++,j+=4)g[i]=(d[j]*77+d[j+1]*150+d[j+2]*29)>>8}}}
class Mp4Source{
  constructor(file){this.f=file}
  async open(){if(this.m)return this.m;const m=await new MP4(this.f).open(),cfg={codec:m.codec,codedWidth:m.w,codedHeight:m.h};if(m.desc)cfg.description=m.desc;
    if(!window.VideoDecoder)throw Error('sin WebCodecs');if(!(await VideoDecoder.isConfigSupported(cfg)).supported)throw Error('Este navegador no decodifica '+m.codec);this.cfg=cfg;return this.m=m}
  async run(t,emit,wait){const me=this.job={stop:false};const m=await this.open(),pf=m.n/m.dur>45,rdF=frameReader(m),g=new Uint8Array(SW*480);let err=null,pend=0,chain=Promise.resolve();this.at=t;
    let i0=0;for(let i=0;i<m.n&&m.time(i)<=t+.5;i++)if(m.key[i]&&m.time(i)<=t)i0=i;
    const dec=new VideoDecoder({output:f=>{pend++;chain=chain.then(async()=>{try{const z=f.timestamp/1e6;if(!me.stop&&z>=t-.02){await rdF(f,g);this.at=z;emit(g,z,pf)}}catch(e){err=e}f.close();pend--})},error:e=>err=e});dec.configure(this.cfg);
    try{for await(const s of m.samples(i0,1.5e6)){if(me.stop||err)break;dec.decode(new EncodedVideoChunk({type:m.key[s.i]?'key':'delta',timestamp:Math.round(m.time(s.i)*1e6),data:s.data}));
        while((dec.decodeQueueSize>16||pend>10)&&!err&&!me.stop)await new Promise(r=>setTimeout(r,3));await wait(()=>this.at)}
      if(!me.stop&&!err){await dec.flush();await chain}}finally{if(dec.state!=='closed')dec.close()}
    if(err&&!me.stop)throw err}
  stop(){if(this.job)this.job.stop=true}
}
// ---- cintas de Archive ----
const IA=(()=>{const S={ok:false},HOST='https://archive.org/',enc=f=>f.split('/').map(encodeURIComponent).join('/');
  const ready=/^https?:$/.test(location.protocol)?fetch('/ia/ok',{cache:'no-store'}).then(r=>r.ok?r.text():'').then(t=>{S.ok=t.trim()==='actimates'}).catch(()=>{}):Promise.resolve();
  // tramos donde se comprobó señal: [inicio, fin, nombre en la ficha de Archive]
  const GUIDE={tape6:[[10,1610,'Teletubbies: Flamenco Guitar'],[5496,7166,"Barney: It's Tradition"],[7316,8906,'Arthur: Bully for Binky'],[12658,14248,"Arthur's Tooth"]],
    tape5_201908:[[7238,8832,'Barney: Circle of Friends'],[9062,10650,"Arthur: DW's Imaginary Friend"]]};
  function parse(u){u=u.trim();if(/^[\w.-]+$/.test(u))return{item:u};try{const x=new URL(u.replace(/^(?!https?:)/,'https://'));if(!/(^|\.)archive\.org$/i.test(x.hostname))return null;const p=x.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if(!/^(details|download|embed|cors)$/.test(p[0]||'')||!/^[\w.-]+$/.test(p[1]||''))return null;const f=p.slice(2).join('/');return{item:p[1],file:/\.(mp4|m4v)$/i.test(f)?f:null}}catch(e){return null}}
  // elige qué se ve (MP4) y de dónde se lee la franja (MPG original si existe)
  async function open(item,file){const r=await fetch(HOST+'metadata/'+item);const j=await r.json(),F=j.files||[];if(!F.length)throw Error('Archive no encontró “'+item+'”.');
    const mp=F.filter(f=>/\.(mp4|m4v)$/i.test(f.name)&&!/\.ia\.mp4$/i.test(f.name)),pick=file?mp.filter(f=>f.name===file):mp;if(!pick.length)throw Error('“'+item+'” no tiene un MP4 que el navegador pueda reproducir.');
    return pick.map(f=>{const b=f.name.replace(/\.[^.]+$/,''),o=f.source!=='original'&&F.find(q=>q.source==='original'&&/\.mpe?g$/i.test(q.name)&&q.name.replace(/\.[^.]+$/,'')===b);
      const t={name:f.name,item,url:'/ia/'+item+'/'+enc(f.name),net:new NetFile('/ia/'+item+'/'+enc(f.name),+f.size),guide:GUIDE[item]||null};if(o)t.mpg=new NetFile('/ia/'+item+'/'+enc(o.name),+o.size);t.len=+f.length||0;return t})}
  return{state:S,ready,parse,open,GUIDE}})();
