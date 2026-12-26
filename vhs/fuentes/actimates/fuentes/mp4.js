// ===== 5. Lector MP4 mínimo para WebCodecs: recorre la cinta completa sin perder cuadros =====
class MP4{
  constructor(file){this.f=file}
  async rd(o,n){return new DataView(await this.f.slice(o,o+n).arrayBuffer())}
  static cc(d,o){return String.fromCharCode(d.getUint8(o),d.getUint8(o+1),d.getUint8(o+2),d.getUint8(o+3))}
  static*box(d,o,end){while(o+8<=end){let n=d.getUint32(o),h=8;const t=MP4.cc(d,o+4);if(n===1){n=Number(d.getBigUint64(o+8));h=16}if(n===0)n=end-o;if(n<h)return;yield{t,o:o+h,end:Math.min(end,o+n)};o+=n}}
  static find(d,b,path){for(const p of path.split('/')){let r=null;for(const c of MP4.box(d,b.o,b.end))if(c.t===p){r=c;break}if(!r)return null;b=r}return b}
  async open(){
    let o=0,mv=null;const S=this.f.size;
    while(o+8<=S){const d=await this.rd(o,16);let n=d.getUint32(0);const t=MP4.cc(d,4);if(n===1)n=Number(d.getBigUint64(8));if(n===0)n=S-o;if(n<8)break;
      if(t==='moov'){mv=await this.rd(o,n);break}o+=n}
    if(!mv)throw Error('No es un MP4 con índice (moov)');
    const root={o:8,end:mv.byteLength},F=(b,p)=>MP4.find(mv,b,p);
    for(const tr of MP4.box(mv,root.o,root.end)){if(tr.t!=='trak')continue;
      const hd=F(tr,'mdia/hdlr');if(!hd||MP4.cc(mv,hd.o+8)!=='vide')continue;
      const md=F(tr,'mdia/mdhd'),v=mv.getUint8(md.o);this.ts=mv.getUint32(md.o+(v?20:12));
      const st=F(tr,'mdia/minf/stbl'),sd=F(st,'stsd'),e=MP4.box(mv,sd.o+8,sd.end).next().value;
      this.w=mv.getUint16(e.o+24);this.h=mv.getUint16(e.o+26);this.fmt=e.t;
      const hx=n=>n.toString(16).padStart(2,'0').toUpperCase();
      for(const c of MP4.box(mv,e.o+78,e.end)){const b=new Uint8Array(mv.buffer.slice(c.o,c.end));
        if(c.t==='avcC'){this.desc=b;this.codec='avc1.'+hx(b[1])+hx(b[2])+hx(b[3])}
        if(c.t==='vpcC'){const p=n=>String(n).padStart(2,'0');this.codec=`vp09.${p(b[4])}.${p(b[5])}.${p(b[6]>>4)}`}
        if(c.t==='av1C'){this.desc=b;this.codec=`av01.${b[1]>>5}.${String(b[1]&31).padStart(2,'0')}M.08`}}
      if(!this.codec)throw Error('Códec de video no soportado para el escaneo: '+e.t);
      const u=(b,i)=>mv.getUint32(b.o+i*4);
      const sz=F(st,'stsz'),N=u(sz,2),fix=u(sz,1);this.n=N;this.size=new Uint32Array(N);for(let i=0;i<N;i++)this.size[i]=fix||u(sz,3+i);
      const co=F(st,'stco'),c6=F(st,'co64'),cn=u(co||c6,1),off=i=>co?u(co,2+i):Number(mv.getBigUint64(c6.o+8+i*8));
      const sc=F(st,'stsc'),sn=u(sc,1);this.off=new Float64Array(N);let s=0,k=0;
      for(let c=0;c<cn&&s<N;c++){while(k+1<sn&&u(sc,2+(k+1)*3)<=c+1)k++;let p=off(c);for(let q=u(sc,3+k*3);q-->0&&s<N;){this.off[s]=p;p+=this.size[s++]}}
      const tt=F(st,'stts');this.t=new Float64Array(N);let t=0;s=0;for(let i=0,n=u(tt,1);i<n;i++)for(let q=u(tt,2+i*2);q-->0&&s<N;){this.t[s++]=t;t+=u(tt,3+i*2)}this.dur=t/this.ts;
      const ct=F(st,'ctts');if(ct){s=0;for(let i=0,n=u(ct,1);i<n;i++){const o=mv.getInt32(ct.o+12+i*8);for(let q=u(ct,2+i*2);q-->0&&s<N;)this.t[s++]+=o}}
      this.key=new Uint8Array(N);const ss=F(st,'stss');if(ss)for(let i=0,n=u(ss,1);i<n;i++)this.key[u(ss,2+i)-1]=1;else this.key.fill(1);
      // lista de edición: el navegador resta el arranque, aquí igual
      const el=F(tr,'edts/elst');this.t0=0;if(el&&u(el,1)>0){const v1=mv.getUint8(el.o),m=v1?Number(mv.getBigInt64(el.o+16)):mv.getInt32(el.o+12);if(m>0)this.t0=m}
      return this}
    throw Error('El archivo no tiene pista de video')}
  time(i){return(this.t[i]-this.t0)/this.ts}
  // entrega los datos comprimidos en orden, leyendo el archivo por bloques
  async*samples(i=0,max=8e6){while(i<this.n){let a=this.off[i],b=a+this.size[i],j=i+1;
      while(j<this.n&&this.off[j]>=a&&this.off[j]+this.size[j]-a<max){b=Math.max(b,this.off[j]+this.size[j]);j++}
      const buf=new Uint8Array(await this.f.slice(a,b).arrayBuffer());for(;i<j;i++)yield{i,data:buf.subarray(this.off[i]-a,this.off[i]-a+this.size[i])}}}
}
if(typeof module!=='undefined')module.exports={...module.exports,MP4};
