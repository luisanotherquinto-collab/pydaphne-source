// ===== Lector MPEG-2 (ISO/IEC 13818-2) que sólo reconstruye el borde izquierdo de la imagen =====
// Cada fila de macrobloques empieza con su propio código de inicio, así que tras las primeras columnas se salta a la siguiente.
const M2=(()=>{const NC=4,ST=NC*16,H=480;
  const mk=(L,bits)=>{const t=new Int32Array(1<<bits).fill(-1);for(const[c,n,v]of L){const a=c<<(bits-n);for(let i=0;i<1<<(bits-n);i++)t[a+i]=v<<5|n}return t};
  const pr=(A,f)=>{const o=[];for(let i=0;i<A.length;i+=2)if(A[i+1])o.push([A[i],A[i+1],f(i/2)]);return o};
  const dc=D=>mk(D[0].map((c,i)=>[c,D[1][i],i]),12);
  const rl=B=>mk(pr(B,i=>i),16);
  const T={ai:mk(pr(M2T.AI.slice(0,68),i=>i+1),11),cbp:mk(pr(M2T.CBP,i=>i),9),mv:mk(pr(M2T.MV,i=>i),10),dl:dc(M2T.DL),dc:dc(M2T.DC),b14:rl(M2T.B14),b15:rl(M2T.B15),
    // banderas: 1 intra, 2 patrón, 4 atrás, 8 adelante, 16 cuantizador
    p:mk([[3,5,1],[1,2,2],[1,3,8],[1,1,10],[1,6,17],[1,5,18],[2,5,26]],6),b:mk([[3,5,1],[2,3,4],[3,3,6],[2,4,8],[3,4,10],[2,2,12],[3,2,14],[1,6,17],[2,6,22],[3,6,26],[2,5,30]],6)};
  const ZZ=[0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
  const C=new Float64Array(64);for(let u=0;u<8;u++)for(let x=0;x<8;x++)C[u*8+x]=(u?Math.SQRT1_2*Math.SQRT2:Math.SQRT1_2)*Math.cos((2*x+1)*u*Math.PI/16)/2;
  const tmp=new Float64Array(64);
  function idct(b){for(let r=0;r<8;r++){const o=r*8;for(let x=0;x<8;x++){let s=0;for(let u=0;u<8;u++)if(b[o+u])s+=b[o+u]*C[u*8+x];tmp[o+x]=s}}
    for(let c=0;c<8;c++){for(let y=0;y<8;y++){let s=0;for(let v=0;v<8;v++)s+=tmp[v*8+c]*C[v*8+y];b[y*8+c]=Math.round(s)}}}
  class Dec{
    constructor(out){this.out=out;this.im=Uint8Array.from(M2T.IM);this.nm=new Uint8Array(64).fill(16);this.setup=false;this.reset()}
    reset(){this.f=null;this.g=null;this.held=null;this.cur=null;this.second=false;this.pic=null;this.need=2;this.lastT=null}
    // ---- bits ----
    peek(n){const p=this.p,b=this.d,i=p>>3,s=p&7;return((((b[i]<<24|b[i+1]<<16|b[i+2]<<8|b[i+3])<<s|(s?b[i+4]>>(8-s):0))>>>0)>>>(32-n))}
    get(n){if(!n)return 0;const v=this.peek(n);this.p+=n;return v}
    vlc(t,n){const v=t[this.peek(n)];if(v<0)throw 1;this.p+=v&31;return v>>5}
    // ---- unidades (de código de inicio a código de inicio) ----
    unit(d,code,pts){this.d=d;this.p=0;
      if(code===0xB3){this.w=this.get(12);this.h=this.get(12);this.get(4);this.rate=[0,24000/1001,24,25,30000/1001,30,50,60000/1001,60][this.get(4)]||29.97;this.get(18+1+10+1);
        if(this.get(1)){for(const z of ZZ)this.im[z]=this.get(8)}else this.im=Uint8Array.from(M2T.IM);if(this.get(1)){for(const z of ZZ)this.nm[z]=this.get(8)}else this.nm.fill(16);this.setup=true}
      else if(code===0xB5){const id=this.get(4);
        if(id===8&&this.pic){const c=this.pic;c.fc=[[this.get(4),this.get(4)],[this.get(4),this.get(4)]];c.dcp=this.get(2);c.st=this.get(2+1-1);c.tff=this.get(1);c.fpfd=this.get(1);c.cmv=this.get(1);c.qt=this.get(1);c.ivf=this.get(1);c.alt=this.get(1);c.rff=this.get(1);c.scan=c.alt?M2T.ALT:ZZ;this.begin(c)}
        else if(id===3){if(this.get(1))for(const z of ZZ)this.im[z]=this.get(8);if(this.get(1))for(const z of ZZ)this.nm[z]=this.get(8)}}
      else if(code===0){this.finish();const tr=this.get(10),ty=this.get(3);this.pic={ty,tr,pts}}
      else if(code===0xB8)this.get(1);
      else if(code>=1&&code<=0xAF&&this.cur&&this.pic&&this.pic.fc&&!this.skip){try{this.slice(code)}catch(e){this.bad=(this.bad||0)+1;if(e!==1)throw e}}}
    begin(c){if(c.st!==3&&this.second&&this.half&&this.half.st!==c.st){this.second=false;this.isSecond=true;c.half=this.half}
      else{this.isSecond=false;if(!this.setup){this.skip=true;return}
        if(c.ty===1)this.need=Math.min(this.need,1);this.skip=c.ty===2&&!this.g||c.ty===3&&(!this.f||!this.g);
        this.cur={y:new Uint8Array(ST*H),t:c.pts,ty:c.ty,rff:c.rff};if(this.g&&c.ty!==1)this.cur.y.set(this.g.y);
        this.second=c.st!==3;this.half=c}}
    finish(){const c=this.cur;if(!c||this.second&&this.pic&&this.pic.st!==3)return;this.cur=null;if(this.skip){this.second=false;return}
      if(c.ty===3)this.emit(c);else{if(this.held)this.emit(this.held);this.held=c;this.f=this.g;this.g=c}this.second=false}
    emit(c){const per=1/(this.rate||29.97);let t=c.t;if(t==null)t=this.lastT==null?null:this.lastT+per*(this.lastR?1.5:1);if(t==null)return;this.lastT=t;this.lastR=c.rff;this.out(c.y,t)}
    flush(){this.finish();if(this.held){this.emit(this.held);this.held=null}}
    // ---- filas ----
    slice(code){const c=this.pic,fp=c.st===3;let y=code-1,x=-1,first=true;const rows=(this.h+15>>4)/(fp?1:2);if(y>=rows)return;
      let qs=this.get(5);const setq=q=>this.q=c.qt?M2T.NL[q]:q*2;setq(qs);if(this.peek(1)){this.get(9);while(this.get(1))this.get(8)}else this.get(1);
      const pmv=[[[0,0],[0,0]],[[0,0],[0,0]]],zero=()=>{for(const a of pmv)for(const b of a)b[0]=b[1]=0};this.dcv=1<<(7+c.dcp);let dcY=this.dcv,dcC=0,prev={fl:0};
      while(true){let inc=0;while(true){const v=this.peek(11);if(v===8){this.get(11);inc+=33}else if(v===15)this.get(11);else break}
        inc+=this.vlc(T.ai,11);if(first)x+=inc;
        else{for(let k=1;k<inc;k++){x++;if(x>=NC)return;dcY=this.dcv;if(c.ty===2){zero();this.predict(x,y,{fl:8,fm:fp?2:1,mv:[[[0,0]],[[0,0]]],fs:[[c.st===2?1:0],[0]],dm:0})}else this.predict(x,y,{fl:prev.fl&12,fm:fp?2:1,mv:[[pmv[0][0].slice()],[pmv[0][1].slice()]],fs:[[c.st===2?1:0],[c.st===2?1:0]],dm:0})}x++}
        first=false;if(x>=NC)return;
        let fl;if(c.ty===1)fl=this.get(1)?1:(this.get(1),17);else fl=this.vlc(c.ty===2?T.p:T.b,6);
        let mt=2,dt=0;const mo=fl&12;if(mo)mt=fp?(c.fpfd?2:this.get(2)):this.get(2);else if(!fp)mt=1;
        if(fp&&!c.fpfd&&fl&3)dt=this.get(1);
        if(fl&16)setq(this.get(5));
        const m={fl:mo,fm:mt,mv:[[],[]],fs:[[],[]],dm:0,dmv:null};
        const vecs=s=>{const n=fp?(mt===1?2:1):(mt===2?2:1),field=fp?mt!==2:true,sel=fp?mt===1:mt!==3;
          for(let r=0;r<n;r++){if(sel)m.fs[s][r]=this.get(1);const P=pmv[r][s],half=fp&&field;const h=this.mvc(c.fc[s][0],P[0]);let dx=0,dy=0;if(mt===3)dx=this.dmc();const v=this.mvc(c.fc[s][1],half?P[1]>>1:P[1]);if(mt===3)dy=this.dmc();
            m.mv[s][r]=[h,v];P[0]=h;P[1]=half?v*2:v;if(mt===3)m.dmv=[dx,dy]}
          if(n===1){pmv[1][s][0]=pmv[0][s][0];pmv[1][s][1]=pmv[0][s][1]}};
        if(fl&8||fl&1&&c.cmv)vecs(0);if(fl&4)vecs(1);if(fl&1&&c.cmv)this.get(1);
        if(fl&1){if(!c.cmv)zero()}else{dcY=this.dcv;
          if(c.ty===2&&!mo){zero();m.fl=8;m.fm=fp?2:1;m.mv[0]=[[0,0]];m.fs[0]=[c.st===2?1:0]}
          this.predict(x,y,m)}
        prev=m;let cbp=fl&1?63:fl&2?this.vlc(T.cbp,9):0;
        for(let b=0;b<6;b++){if(!(cbp&(32>>b)))continue;const B=this.B||(this.B=new Float64Array(64));B.fill(0);
          if(fl&1){const n=this.vlc(b<4?T.dl:T.dc,12);let d=0;if(n){d=this.get(n);if(d<1<<(n-1))d+=1-(1<<n)}if(b<4){dcY+=d;B[0]=dcY*(8>>c.dcp)}this.coef(B,1,true,c.ivf?T.b15:T.b14,c.scan,b<4)}
          else this.coef(B,0,false,T.b14,c.scan,b<4);
          if(b<4)this.put(x,y,b,dt,fl&1,B)}}}
    mvc(fc,p){const k=this.vlc(T.mv,10);if(!k)return p;const sg=this.get(1),r=fc-1,f=1<<r;let d=(k-1)*f+1;if(r)d+=this.get(r);if(sg)d=-d;const L=16*f;let v=p+d;if(v<-L)v+=2*L;else if(v>=L)v-=2*L;return v}
    dmc(){return this.get(1)?(this.get(1)?-1:1):0}
    coef(B,i,intra,tb,scan,keep){let s=intra?B[0]:0,q=this.q,M=intra?this.im:this.nm,first=!intra;
      while(true){let run,lev;
        if(first&&this.peek(1)){this.get(1);run=0;lev=this.get(1)?-1:1}
        else{const k=this.vlc(tb,16);if(k===112)break;if(k===111){run=this.get(6);lev=this.get(12);if(lev>2047)lev-=4096}else{run=M2T.RN[k];lev=M2T.LV[k];if(this.get(1))lev=-lev}}
        first=false;i+=run;if(i>63)throw 1;if(keep){const z=scan[i];let v=intra?Math.trunc(2*lev*M[z]*q/32):Math.trunc((2*lev+(lev>0?1:-1))*M[z]*q/32);v=v>2047?2047:v<-2048?-2048:v;B[z]=v;s+=v}i++}
      if(keep){if(!(s&1))B[63]+=B[63]&1?-1:1;idct(B)}}
    put(x,y,b,dt,intra,B){const Y=this.cur.y,st=this.pic.st;let o,s;const bx=x*16+(b&1)*8;
      if(st===3){if(dt){s=ST*2;o=(y*16+(b>>1))*ST+bx}else{s=ST;o=(y*16+(b>>1)*8)*ST+bx}}else{s=ST*2;o=(y*32+(b>>1)*16+(st===2?1:0))*ST+bx}
      for(let j=0,k=0;j<8;j++,o+=s){if(o>=Y.length)return;for(let i=0;i<8;i++,k++){const v=B[k]+(intra?0:Y[o+i]);Y[o+i]=v<0?0:v>255?255:v}}}
    // bloque de 16xh con medio píxel; en líneas de campo si step=2
    mc(R,sx,sy,off,step,h,vx,vy,D){const px=sx*2+vx,py=sy*2+vy,ix=px>>1,iy=py>>1,hx=px&1,hy=py&1,my=(H/step|0)-1;
      const X=i=>i<0?0:i>=ST?ST-1:i;for(let j=0;j<h;j++){let a=iy+j,b=a+hy;a=a<0?0:a>my?my:a;b=b<0?0:b>my?my:b;const A=(a*step+off)*ST,Bb=(b*step+off)*ST;
        for(let i=0;i<16;i++){const u=X(ix+i),w=X(ix+i+hx);D[j*16+i]=hx?(hy?R[A+u]+R[A+w]+R[Bb+u]+R[Bb+w]+2>>2:R[A+u]+R[A+w]+1>>1):(hy?R[A+u]+R[Bb+u]+1>>1:R[A+u])}}}
    predict(x,y,m){const c=this.pic,Y=this.cur.y,fp=c.st===3,A=this.A||(this.A=[new Int32Array(256),new Int32Array(256),new Int32Array(256)]);
      const refs=[c.ty===3?this.f:this.g,this.g];if(!refs[0]||!refs[1])return;
      const parts=[];   // [y dentro del bloque, alto, línea inicial, paso]
      if(fp){if(m.fm===2)parts.push([0,16,0,1]);else parts.push([0,8,0,2],[1,8,1,2])}else if(m.fm===2)parts.push([0,8,0,2],[8,8,0,2]);else parts.push([0,16,0,2]);
      parts.forEach(([p0,h,l0,step],r)=>{let n=0;
        for(let s=0;s<2;s++){if(!(m.fl&(s?4:8)))continue;const D=A[n++],R=refs[s].y;
          if(fp&&m.fm===2)this.mc(R,x*16,y*16,0,1,16,m.mv[s][0][0],m.mv[s][0][1],D);
          else if(fp&&m.fm===1){const v=m.mv[s][r]||m.mv[s][0];this.mc(R,x*16,y*8,m.fs[s][r]||0,2,8,v[0],v[1],D)}
          else if(m.fm===3){const v=m.mv[s][0],k=fp?r:(c.st===2?1:0),d=m.dmv;this.mc(R,x*16,fp?y*8:y*16,k,2,h,v[0],v[1],D);
            const mul=fp?((k===0)===!!c.tff?1:3):1,g=q=>(q*mul+(q>0?1:0))>>1,O=!fp&&this.isSecond?this.cur.y:R,E=A[2];this.mc(O,x*16,fp?y*8:y*16,1-k,2,h,g(v[0])+d[0],g(v[1])+d[1]+(k?1:-1),E);for(let i=0;i<h*16;i++)D[i]=D[i]+E[i]+1>>1}
          else{const sel=m.fs[s][m.fm===2?r:0]||0,me=c.st===2?1:0,v=m.mv[s][m.fm===2?r:0],Rr=c.ty===2&&this.isSecond&&sel!==me?this.cur.y:R;this.mc(Rr,x*16,y*16+p0,sel,2,h,v[0],v[1],D)}}
        if(!n)return;const P=A[0],Q=A[1];let o=fp?(y*16+l0)*ST+x*16:(y*32+p0*2+(c.st===2?1:0))*ST+x*16;
        for(let j=0;j<h;j++,o+=ST*step)for(let i=0;i<16;i++)Y[o+i]=n>1?P[j*16+i]+Q[j*16+i]+1>>1:P[j*16+i]})}
  }
  // ---- contenedor MPEG-PS: recibe bytes en cualquier corte, entrega unidades de video ----
  class PS{
    constructor(out){this.dec=new Dec(out);this.reset()}
    reset(){this.b=new Uint8Array(0);this.es=new Uint8Array(1<<20);this.n=0;this.marks=[];this.start=-1;this.dec.reset();this.scan=0}
    push(d){let b=d;if(this.b.length){b=new Uint8Array(this.b.length+d.length);b.set(this.b);b.set(d,this.b.length)}let i=0;const N=b.length;
      while(i+9<N){if(b[i]||b[i+1]||b[i+2]!==1){i++;continue}const id=b[i+3];
        if(id===0xBA){const L=(b[i+4]&0xC0)===0x40?14:12;if(i+L>N)break;i+=(b[i+4]&0xC0)===0x40?14+(b[i+13]&7):12;continue}
        if(id<0xBB){i+=4;continue}
        const L=b[i+4]<<8|b[i+5];if(i+6+L>N)break;
        if(id===0xE0){const hl=b[i+8],o=i+9;let pts=null;if(b[i+7]&0x80)pts=PS.pts(b,o);this.add(b.subarray(o+hl,i+6+L),pts)}
        i+=6+L}
      this.b=b.slice(i)}
    static pts(b,o){return((b[o]>>1&7)*1073741824+(b[o+1]<<22|(b[o+2]>>1)<<15|b[o+3]<<7|b[o+4]>>1))/90000}
    add(d,pts){if(this.n+d.length+8>this.es.length){const e=new Uint8Array(Math.max(this.es.length*2,this.n+d.length+8));e.set(this.es.subarray(0,this.n));this.es=e}
      if(pts!=null)this.marks.push([this.n,pts]);this.es.set(d,this.n);this.n+=d.length;const E=this.es;let i=Math.max(0,this.scan);
      while(true){i=E.indexOf(1,Math.max(i,2));if(i<0||i>=this.n-1){this.scan=Math.max(2,this.n-1);break}
        if(E[i-1]||E[i-2]){i++;continue}
        if(this.start>=0){const c=E[this.start+3];let p=null;if(c===0&&this.marks.length){let k=-1;for(let j=0;j<this.marks.length&&this.marks[j][0]<=this.start;j++)k=j;if(k>=0){p=this.marks[k][1];this.marks.splice(0,k+1)}}
          this.dec.unit(E.subarray(this.start+4,i-2),c,p)}
        this.start=i-2;i+=2}
      if(this.start>1<<19){const k=this.start;E.copyWithin(0,k,this.n);this.n-=k;this.start=0;this.scan-=k;for(const m of this.marks)m[0]-=k}}
    flush(){if(this.start>=0)this.dec.unit(this.es.subarray(this.start+4,this.n),this.es[this.start+3],null);this.dec.flush()}
  }
  return{PS,Dec,NC,ST}})();
if(typeof module!=='undefined')module.exports={...module.exports,M2};
