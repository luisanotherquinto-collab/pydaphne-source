// ===== 1. Franja -> bits -> palabras de 9 bits (patente US 6,742,188: tablas 1-4) =====
const LINES=215, ISDW_OK=[8,1,10,3,12,5,14,7];
const s4=(a,b,c,d,x,y,z)=>(x^b^c^d)|(y^a^b^d)<<1|(z^a^c^d)<<2;
const s5=(a,b,c,d,e,w,x,y,z)=>(w^a^b^c^d)|(x^a^b^d^e)<<1|(y^a^c^d^e)<<2|(z^b^c^d^e)<<3;
const F4=new Int8Array(8).fill(-1),F5=new Int8Array(16).fill(-1);
for(let k=0;k<7;k++){const b=[0,0,0,0,0,0,0];b[k]=1;F4[s4(...b)]=k}
for(let k=0;k<9;k++){const b=[0,0,0,0,0,0,0,0,0];b[k]=1;F5[s5(...b)]=k}
// v: brillo por renglón, y0: primer renglón de datos, th: umbral
function decodeField(v,y0,th,rows){
  const B=new Uint8Array(LINES);
  for(let i=0;i<LINES;i++){const y=y0+2*i;B[i]=y>=0&&y<rows&&v[y]>th?1:0}
  let err=0,bad=0;
  const h4=o=>{const s=s4(B[o],B[o+1],B[o+2],B[o+3],B[o+4],B[o+5],B[o+6]);if(s){err++;B[o+F4[s]]^=1}
    return B[o]|B[o+1]<<1|B[o+2]<<2|B[o+3]<<3};
  const h5=o=>{const s=s5(B[o],B[o+1],B[o+2],B[o+3],B[o+4],B[o+5],B[o+6],B[o+7],B[o+8]);
    if(s){err++;if(F5[s]>=0)B[o+F5[s]]^=1;else bad++}
    return B[o]|B[o+1]<<1|B[o+2]<<2|B[o+3]<<3|B[o+4]<<4};
  const isdw=h4(0),W=new Uint16Array(13),E=new Uint8Array(13);
  for(let i=0;i<13;i++){const q=err+4*bad;W[i]=h4(7+16*i)|h5(14+16*i)<<4;E[i]=err+4*bad-q}
  return {isdw,W,E,err,bad,y0};
}
// Deshace el reescalado vertical de algunas capturas: renglón(y) = mezcla lineal de líneas reales, y = a + b*línea.
// Mínimos cuadrados regularizados: (AtA + l*I) es tridiagonal, se resuelve en O(n).
const NL=440;
function unscale(v,rows,a,b){
  const D=new Float64Array(NL).fill(.02),U=new Float64Array(NL),R=new Float64Array(NL);
  for(let y=0;y<rows;y++){const p=(y-a)/b,k=Math.floor(p),f=p-k;if(k<0||k>=NL-1)continue;
    D[k]+=(1-f)*(1-f);D[k+1]+=f*f;U[k]+=f*(1-f);R[k]+=(1-f)*v[y];R[k+1]+=f*v[y]}
  for(let i=1;i<NL;i++){const m=U[i-1]/D[i-1];D[i]-=m*U[i-1];R[i]-=m*R[i-1]}
  R[NL-1]/=D[NL-1];for(let i=NL-2;i>=0;i--)R[i]=(R[i]-U[i]*R[i+1])/D[i];
  return R}
// Busca sola la franja: columna, renglón, umbral y escala vertical. g = Uint8Array rows*w (gris)
const SCALES=[[0,1],[-.875,1.0035]];
// Junta dos lecturas del mismo campo (otra columna u otro umbral): se queda con cada palabra más limpia
function mergeField(p,q){if(p.isdw!==q.isdw)return;for(let i=0;i<13;i++)if(q.E[i]<p.E[i]){p.W[i]=q.W[i];p.E[i]=q.E[i]}
  p.cost=0;p.err=0;for(const e of p.E){p.cost+=e;p.err+=e?1:0}}
class StripReader{
  constructor(){this.reset()}
  reset(){this.lock=null;this.miss=0;this.fields=0;this.errs=0;this.lost=0;this.seq=-1;this.gaps=0;this.dup=0;this.half=0;this.last='';this.n=0;this.hist=[];this.cal=0}
  column(g,w,rows,x){const v=new Float32Array(rows);for(let y=0;y<rows;y++){const o=y*w+x;v[y]=(g[o]+g[o+1]+g[o+2])/3}return v}
  best(v,rows,par,th,ys){let b=null;for(const y of ys){if((y&1)!==par)continue;
      const r=decodeField(v,y,th,rows);if(!ISDW_OK.includes(r.isdw))continue;
      r.cost=r.err+4*r.bad;if(!b||r.cost<b.cost)b=r;if(r.cost===0&&r.W.some(q=>q))break}return b}
  // perField=true: 50/60 fps (un campo por cuadro). false: 25/30 fps (dos campos entrelazados)
  attempt(g,w,rows,pf,L,ys){
    let v=this.column(g,w,rows,L.x),n=rows;
    if(!pf&&L.b!==1){v=unscale(v,rows,L.a,L.b);n=NL}
    const a=this.best(v,n,0,L.th,ys),b=this.best(v,n,1,L.th,ys);
    if(pf){let r=null;const nx=this.seq>=0?ISDW_OK[(ISDW_OK.indexOf(this.seq)+1)%8]:-1;
      for(const q of[a,b])if(q){const c=q.cost-(q.isdw===nx?1.5:0);if(!r||c<r.cost)r={cost:c,f:[q],L}}
      return r}
    const f=[a,b].filter(r=>r&&r.cost<16);
    if(f.length===2){const d=(ISDW_OK.indexOf(f[1].isdw)-ISDW_OK.indexOf(f[0].isdw)+8)%8;
      if(d===7)f.reverse();                               // la secuencia de validación dice qué campo va primero
      else if(d!==1)f.splice(f[0].cost<=f[1].cost?1:0,1)}
    return f.length?{cost:f.reduce((s,r)=>s+r.cost,0)+(2-f.length)*16,f,L}:null}
  // contraste entre renglones claros y oscuros en la columna x: con varias columnas igual de limpias gana la más marcada
  contrast(g,w,rows,x){const v=this.column(g,w,rows,x);let hi=0,lo=0,a=0,b=0;for(let y=8;y<rows-60;y++){if(v[y]>70){hi+=v[y];a++}else{lo+=v[y];b++}}return a>8&&b>8?hi/a-lo/b:0}
  // un campo vacío (puros ceros) calza en varios renglones: sólo sirve para engancharse uno con contenido
  // en reposo sólo cambia la palabra de detección: 8 cuadros seguidos en secuencia ubican la franja antes de que alguien hable
  idle(g,w,rows,pf){const st=this.idl||(this.idl=new Map),X=[];for(let x=0;x+3<=Math.min(w,this.xmax||9);x+=2)X.push(x);const ys=[-2,-1,0,1,2,3,4,5,6,7,8];let win=null;
    for(const[a,b]of pf?[SCALES[0]]:SCALES)for(const x of X){let v=this.column(g,w,rows,x),n=rows,top=0;for(let y=0;y<22;y++)if(v[y]>top)top=v[y];const k=x+':'+b,s=st.get(k)||{i:-1,r:0};st.set(k,s);
      if(top<60){s.r=0;s.i=-1;continue}if(b!==1){v=unscale(v,rows,a,b);n=NL}
      let hit=null;for(const p of[0,1]){const q=this.best(v,n,p,50,ys);if(!q||q.cost>2)continue;const i=ISDW_OK.indexOf(q.isdw),d=s.i<0?0:(i-s.i+8)%8;if(!hit||d===(pf?1:2)){hit={i,d,y:q.y0};if(d===(pf?1:2))break}if(!pf)break}
      if(!hit){s.r=0;s.i=-1;continue}if(hit.d===(pf?1:2)){s.r++;s.y=Math.min(s.y??99,hit.y)}else{s.r=0;s.y=hit.y}s.i=hit.i;
      if(s.r>=8&&(!win||top>win.top))win={top,x,a,b,y:s.y}}
    if(win){this.lock={x:win.x,th:50,a:win.a,b:win.b,y:win.y};this.prov=pf?0:6;this.idl=null;this.miss=0;this.locks=(this.locks||0)+1;this.ema=0;this.gapE=0;this.cal=0;this.hist=[];this.seq=-1;this.last=''}}
  // el juez final es la suma de control: si fallan muchos paquetes, suelta la franja y la busca de nuevo (con pausa, por si la captura está dañada)
  judge(ok,bad){if(!ok&&!bad)return;this.jn=(this.jn||0)*.97+ok+bad;this.jb=(this.jb||0)*.97+bad;
    if(this.jn>14&&this.jb/this.jn>.3&&this.lock&&this.n>(this.jw||0)){this.jt=(this.jt||0)+1;this.jw=this.n+(this.jt>2?1500:120);this.jn=this.jb=0;this.lock=null;this.idl=null;this.prov=0;this.half=0;this.ema=0;this.gapE=0;this.miss=0;this.cal=0;this.hist=[]}}
  get signal(){return!!this.lock&&(this.gapE||0)<.3&&this.miss<30}
  static rich(q){return q.f.some(f=>f.W.reduce((n,z)=>n+(z?1:0),0)>=3)}
  frame(g,w,rows,pf){
    this.n++;if(!this.lock)this.idle(g,w,rows,pf);let r=null;const L=this.lock;
    if(L){const ys=[];for(let y=L.y-1;y<=L.y+2;y++)ys.push(y);
      if(!pf&&!this.prov&&this.ema>2.5&&this.half<40){this.prov=6;this.ema=0}   // suben los errores: vuelve a votar la escala
      if(this.prov&&this.active(g,w,rows,L.x)){      // primeros datos tras engancharse en reposo: confirma la escala vertical
        let m=null;if(this.prov===6)this.vote=SCALES.map(()=>0);SCALES.forEach(([a,b],i)=>{const q=this.attempt(g,w,rows,pf,{...L,a,b},[-2,-1,0,1,2,3,4,5]);this.vote[i]+=q?q.cost:40;if(q&&(!m||this.vote[i]<m.v))m={v:this.vote[i],cost:q.cost,a,b,y:Math.min(...q.f.map(f=>f.y0))}});
        if(m){L.a=m.a;L.b=m.b;L.y=m.y;this.prov--;ys.length=0;for(let y=L.y-1;y<=L.y+2;y++)ys.push(y)}}
      r=this.attempt(g,w,rows,pf,L,ys);
      if(!r||r.cost>2)for(const x of w>16?[L.x,L.x+1,L.x-1,L.x+2,L.x+3]:[L.x,L.x-1,L.x+1])for(const k of[1,.7,1.35]){
        if(x<0||x+3>w)continue;const q=this.attempt(g,w,rows,pf,{...L,x,th:L.th*k},ys);if(!q)continue;
        if(!r||q.cost<r.cost-8){const o=r;r=q;if(o)for(const f of r.f)for(const z of o.f)mergeField(f,z)}
        else for(const f of r.f)for(const z of q.f)mergeField(f,z);
        r.cost=r.f.reduce((s,f)=>s+f.cost,0)+(pf?0:(2-r.f.length)*16);if(r.cost<=0)break}
      if(r&&r.cost<=2&&r.L!==L&&StripReader.rich(r)){if(this.contrast(g,w,rows,r.L.x)>=this.contrast(g,w,rows,L.x)-4)L.x=r.L.x;L.th=Math.max(32,Math.min(95,L.th*.8+r.L.th*.2))}
      if(r&&StripReader.rich(r))this.ema=(this.ema||0)*.95+(r.cost-(!pf&&r.f.length===1&&L.b===1&&!this.prov?16:0))*.05;
      // muchos errores en modo entrelazado: guarda cuadros y recalibra la escala vertical
      if(!pf&&!(this.half>40)){if((!r||r.f.length===2&&r.cost>4||r.f.length<2&&(L.b!==1||this.prov>0))&&this.hist.length<6&&this.n%5===0&&this.active(g,w,rows,L.x))this.hist.push(g.slice());
        if(this.hist.length>=6&&this.cal<4){this.cal++;this.calibrate(w,rows)}}
    }
    if(((!r||r.cost>30)&&(!L||++this.miss>45)||this.ema>14||this.gapE>.35)&&this.n%2===0){
      const ys=[];for(let y=-4;y<20;y++)ys.push(y);let b=null;
      for(const[a,k]of pf?[SCALES[0]]:SCALES)for(let x=0;x+3<=Math.min(w,this.xmax||9);x++)for(const th of[35,50,65,90]){
        const q=this.attempt(g,w,rows,pf,{x,th,a,b:k},ys);if(!q||!StripReader.rich(q)||q.cost>14)continue;q.rank=q.cost*4-this.contrast(g,w,rows,x)*.12;if(!b||q.rank<b.rank)b=q}
      // sólo se engancha con una franja casi limpia: evita confundir imagen normal con datos
      if(b&&b.cost<(pf?4:7)){this.lock={...b.L,y:Math.min(...b.f.map(q=>q.y0))};r=b;this.miss=0;this.locks=(this.locks||0)+1;this.ema=0;this.gapE=0;this.cal=0;this.hist=[]}
      else if(L&&this.miss>300)this.lock=null}
    if(!r||r.cost>(pf?20:36)){this.lost++;this.last='';return[]}
    this.miss=0;
    const key=r.f.map(f=>f.isdw).join();                  // la secuencia tarda 4 cuadros en repetirse: igual al anterior = cuadro duplicado
    if(key===this.last){this.dup=(this.dup||0)+1;return[]}this.last=key;
    for(const f of r.f){this.fields++;f.gap=0;this.errs+=f.err;
      const d=this.seq<0?1:(ISDW_OK.indexOf(f.isdw)-ISDW_OK.indexOf(this.seq)+8)%8;
      if(d===2&&!pf&&r.f.length===1&&this.lock&&this.lock.b===1&&!this.prov){f.gap=1;if(StripReader.rich(r))this.half++;this.gapE=(this.gapE||0)*.95}   // captura con un campo dañado: se sigue con el otro
      else if(d!==1){this.gaps++;f.gap=(d+7)%8;this.gapE=(this.gapE||0)*.95+.05}else this.gapE=(this.gapE||0)*.95;
      this.seq=f.isdw}
    return r.f}
  active(g,w,rows,x){const v=this.column(g,w,rows,x);let n=0;for(let y=40;y<rows-60;y++)if(Math.abs(v[y]-v[y-1])>22)n++;return n>60}
  calibrate(w,rows){const ys=[-2,-1,0,1,2,3,4,5,6,7,8,9];let best=null;const L=this.lock;
    const score=(o)=>{let c=0;for(const h of this.hist){const q=this.attempt(h,w,rows,false,o,ys);c+=q?q.cost:40}return c};
    best={c:score(L),o:L};
    for(let b=.996;b<1.0065;b+=.0005)for(let a=-1;a<1;a+=.125){const o={...L,a,b:Math.abs(b-1)<1e-6?1:b},c=score(o);if(c<best.c)best={c,o}}
    const q=this.attempt(this.hist[0],w,rows,false,best.o,ys);if(q)best.o.y=Math.min(...q.f.map(f=>f.y0));
    this.lock=best.o;this.hist=[];this.ema=0}
}
// ===== 2. Palabras -> mensajes (US 6,415,439). Bytes de 8 bits empacados en palabras de 7, checksum mod 256 =====
class Packets{
  constructor(){this.cur=null;this.ok=0;this.bad=0;this.sub={1:1,2:3,3:4,4:6}}
  drop(){if(this.cur){this.cur=null;this.bad++}}
  push(W,t){const out=[];
    for(const w of W){
      if(!(w&256)){if(this.cur&&this.cur.d.length)this.bad++;this.cur=w===1?{t,d:[]}:null;continue}
      const c=this.cur;if(!c)continue;c.d.push(w&127);
      const L=c.d[0];if(L<2||L>12){this.drop();continue}
      if(c.d.length-1===Math.ceil(L*8/7)){
        const by=[];let acc=0,n=0;for(let i=1;i<c.d.length;i++){acc|=c.d[i]<<n;n+=7;if(n>=8){by.push(acc&255);acc>>=8;n-=8}}
        by.length=L;let s=0;for(const b of by)s+=b;this.cur=null;
        if(s&255){this.bad++;continue}
        this.ok++;by.pop();const m=this.parse(by,c.t);if(m)out.push(m)}}
    return out}
  parse(b,t){const ch=b[0]>>5,op=b[0]&31,m={t,b,ch,op};
    if(ch===7){
      if(op===2){m.type='link';m.genus=b[1]|b[2]<<8;m.sub=b[3];if(m.genus<6||m.sub!==4)this.sub[m.sub]=m.genus}
      else if(op===3){m.type='unlink';m.sub=b[1]}else m.type='ctrl';return m}
    m.genus=this.sub[ch]||0;
    if(op===3){m.type='move';m.axis=b[1]>>4&3;m.val=b[1]&7}
    else if(op===4)m.type='voice',m.frame=b.slice(1);
    else if(op===5&&b.length===6)m.type='voice',m.frame=b.slice(1);
    else if(op===6&&b.length===8)m.type='voice',m.frame=b.slice(1);
    else if(op===9){m.type='rom';m.index=b[1]|b[2]<<8}
    else m.type='otro';
    return m}
}
// ===== 3. Voz: tramas TI D6 (LPC-10) -> audio 10 kHz =====
const KB=[6,6,5,5,4,4,4,3,3,3], RATE=10000, FRAME=200;
function unpackFrame(by){
  if(!by||!by.length)return {e:0,p:0,k:null};
  let i=0;const get=n=>{let v=0;while(n--){v=v<<1|(by[i>>3]>>(i&7)&1);i++}return v};
  const e=get(4);if(e===0||e===15)return {e:0,p:0,k:null,stop:e===15};
  const rep=get(1),p=get(7),f={e,p,rep,k:null};if(rep)return f;
  f.k=[];const n=p?10:4;for(let j=0;j<n;j++)f.k.push(get(KB[j]));return f}
class Synth{
  constructor(){this.b=new Float64Array(11);this.cur=null;this.ppc=0;this.kc=new Float64Array(10);this.seed=1;this.lp=0}
  target(f){const t={e:f.e?D6.E[f.e]:0,v:f.p>0,p:f.p?D6.P[f.p]*2:0,k:new Float64Array(10),sil:!f.e};
    if(f.k)f.k.forEach((c,j)=>t.k[j]=D6.K[j][c]/2048);else t.k.set(this.kc);
    this.kc.set(t.k);return t}
  // devuelve 200 muestras: interpola de la trama anterior a la nueva, como el programa de ejemplo de TI
  render(f){const n=this.target(f),out=new Float32Array(FRAME);
    let a=this.cur;if(!a)a={e:0,v:n.v,p:n.p,k:n.k,sil:true};
    if(n.sil){n.v=a.v;n.p=a.p;n.k=a.k}
    if(a.sil&&!n.sil){a={e:0,v:n.v,p:n.p,k:n.k}}
    const interp=a.v===n.v;let k=new Float64Array(10),e=0,p=0;
    for(let i=0;i<FRAME;i++){
      if(i%10===0){const u=interp?i/FRAME:1;e=a.e+(n.e-a.e)*(interp?u:1);p=(a.p||n.p)+((n.p||a.p)-(a.p||n.p))*u;
        for(let j=0;j<10;j++)k[j]=a.k[j]+(n.k[j]-a.k[j])*u}
      let x;
      if(n.v){this.ppc-=32;if(this.ppc<0)this.ppc+=Math.max(0x142,p);
        x=this.ppc<0x140?D6.X[this.ppc>>1]:0}
      else{this.seed=(this.seed*1103515245+12345)&0x7fffffff;x=this.seed>>16&1?0x580:-0x580}
      let y=x/4096*e/128;const b=this.b;
      for(let j=9;j>=0;j--){y-=k[j]*b[j];b[j+1]=b[j]+k[j]*y}
      b[0]=y;out[i]=y;
      if(!isFinite(y)||Math.abs(y)>50){b.fill(0);out[i]=0}
    }
    this.cur=n;return out}
}
// ===== 4. Tramas de voz sueltas -> frases por personaje, con relleno de lo perdido =====
// La cinta manda hasta 60 tramas/s y el chip gasta 50/s: el muñeco las guarda en una cola y las toca seguidas.
class Phrases{
  constructor(){this.open={};this.done=[]}
  gap(n){for(const g in this.open)this.open[g].gap+=n}
  add(m){let o=this.open[m.genus];const end=o&&o.t+o.fr.length*.02;
    if(!o||m.t>Math.max(end,o.last)+.25){if(o)this.done.push(o);
      o=this.open[m.genus]={t:m.t,genus:m.genus,fr:[],mv:[],gap:0,lost:0,last:m.t};this.fresh=o}
    else if(o.gap&&o.fr.length){const L=o.fr[o.fr.length-1],n=Math.min(o.gap,Math.round((m.t-o.last)*50)-1,6);
      for(let i=0;i<n;i++){o.fr.push(L);o.lost++}}
    o.gap=0;o.last=m.t;o.fr.push(m.frame);return o}
  tick(t){for(const g in this.open){const o=this.open[g];if(t>o.last+.3&&t>o.t+o.fr.length*.02+.25){this.done.push(o);delete this.open[g]}}}
  flush(){for(const g in this.open)this.done.push(this.open[g]);this.open={};return this.done}
}
function speak(fr){const S=new Synth,o=new Float32Array(FRAME*(fr.length+1));fr.forEach((b,i)=>o.set(S.render(unpackFrame(b)),i*FRAME));o.set(S.render({e:0}),fr.length*FRAME);return o}
if(typeof module!=='undefined')module.exports={decodeField,unscale,StripReader,Packets,Phrases,speak,unpackFrame,Synth,LINES,ISDW_OK,s4,s5};
