/* IVSCAN: lee la franja de datos de cada campo de video como el receptor de la consola
   (8N1, LSB primero, invertido, 1 bit por línea) y arma los bloques con CRC-16/MCRF4XX. */
const IVSCAN=(()=>{
  function crc16(d,a,n){let c=0xFFFF;for(let i=a;i<a+n;i++){c^=d[i];for(let k=0;k<8;k++)c=(c&1)?(c>>>1)^0x8408:c>>>1}return c}
  // filas (luma media de la franja, H líneas) -> lista de campos (240 líneas c/u)
  function fields(rows){const H=rows.length;let me=0,mo=0;for(let i=0;i<H;i++){const v=rows[i];if(v>40&&v<150){if(i&1)mo++;else me++}}
    const pick=p=>{const o=new Uint8Array(240);for(let i=0;i<240&&p+2*i<H;i++)o[i]=rows[p+2*i];return o};
    if(Math.max(me,mo)>3*Math.min(me,mo)+4)return[pick(me>mo?1:0)];
    return[pick(0),pick(1)]}
  /* Sincronía de cada campo: un byte 8N1 con un nibble y su complemento (87 96 A5 B4 en los campos pares; 78 69 5A 4B en los
     impares). Un bit del nibble dice la paridad y los otros dos llevan un número de 0 a 3. Con 0 en los dos campos no hay marcas;
     si no, cada cambio es una marca puesta por el estudio (el instante de una frase, una pregunta o un paso del juego) y dispara
     el manejador B2. */
  const SY=[];for(let q=0;q<8;q++){const h=8|q&3,b=q<4?h<<4|(~h&15):(~h&15)<<4|h;let t="1";for(let k=0;k<8;k++)t+=b>>k&1?"0":"1";SY.push(t+"10")}
  function sync(f){let mx=0,mn=255;for(let i=0;i<16;i++){if(f[i]>mx)mx=f[i];if(f[i]<mn)mn=f[i]}if(mx-mn<50)return null;const th=(mx+mn)/2;
    // en estas cintas el campo impar arranca en la línea 0 o 1 y el par una más abajo; si no, se busca con más margen
    for(const wide of [0,1]){let best=-1,at=0,n=0;for(let q=0;q<8;q++){const lo=wide?-1:q<4?1:0,hi=wide?4:q<4?2:1;for(let s=lo;s<=hi;s++){let ok=s<1||f[s]>th;for(let k=1;k<11&&ok;k++)if((f[s+k]>th?"1":"0")!==SY[q][k])ok=false;if(ok){best=q;at=s;n++}}}
      if(n===1)return{par:best>>2,alt:best&3,at};if(n>1)return null}
    return null}
  function uart(f,th){const bits=new Uint8Array(f.length);for(let i=0;i<f.length;i++)bits[i]=f[i]>th?1:0;
    // con la sincronía reconocida, los datos empiezan 11 líneas después de su primer bit: sin buscar no hay ambigüedad en los campos cortos
    const sy=sync(f);if(sy){const o=[];let i=sy.at+11;while(i+10<=bits.length&&bits[i]===1&&bits[i+9]===0&&o.length<20){let v=0;for(let k=0;k<8;k++)v|=bits[i+1+k]<<k;o.push(v^0xFF);i+=10}o.ch=sy.par?0:sy.alt+1;return o}
    let best=[],bs=-1;for(let s=0;s<24;s++){const o=[];let i=s;while(i+10<=bits.length&&bits[i]===1&&bits[i+9]===0){let v=0;for(let k=0;k<8;k++)v|=bits[i+1+k]<<k;o.push(v^0xFF);i+=10}
      // empate: preferir el arranque de datos normal (líneas 10-13); en algunas cintas el patrón de sincronía de las
      // líneas 0-10 también se lee como un byte válido y engañaba a los campos cortos (Muppet Madness)
      const pref=x=>x>=10&&x<=13;
      const sync=bs>=0&&bs<=3&&(best[0]===0x3C||best[0]===0x5A);
      if(o.length>best.length||(o.length&&o.length===best.length&&pref(s)&&!pref(bs)&&!sync)){best=o;bs=s}}
    // el campo 1 empieza con un byte de sincronía que dice el canal de datos: 3C = canal A, 5A = canal B (Sesame Street usa los dos)
    let ch=0;if(best.length&&bs<=3){if(best[0]===0x3C){ch=1;best=best.slice(1)}else if(best[0]===0x5A){ch=2;best=best.slice(1)}}
    if(best.length>20)best=best.slice(0,20); // un campo lleva 20 bytes; el ruido del final a veces parecía un byte 21 y corría todo el bloque
    best.ch=ch;return best}
  // junta los campos en una lista de cambios [segundo, estado]; un estado cuenta cuando se ve en dos cuadros seguidos
  class Cues{constructor(){this.f=[0,0];this.st=0;this.cand=0;this.n=0;this.ct=0;this.list=[]}
    push(fs,t){for(const f of fs){const r=sync(f);if(!r)continue;this.f[r.par]=r.alt;const q=this.f[0]|this.f[1]<<2;if(q===this.st){this.cand=q;this.n=0;continue}
        if(q!==this.cand){this.cand=q;this.n=1;this.ct=t}else this.n++;if(this.n>=3){this.st=q;this.n=0;this.list.push([+this.ct.toFixed(3),q]);if(this.on)this.on(this.ct,q)}}}}
  /* Ensamblador por posición: cada copia del carrusel ocupa campos consecutivos de 20 bytes. Un campo perdido (cuadro
     saltado por el navegador) se rellena con el mismo campo de otra copia, así basta con ver la transmisión una vez. */
  class Assembler{
    constructor(onBlock){this.onBlock=onBlock;this.win=[];this.M=new Map();this.stats={fields:0,data:0,hdr:0,ok:0,bad:0}}
    gap(){}
    push(b,t){const S=this.stats;S.fields++;if(b.length>=2)S.data++;
      this.win=this.win.filter(w=>t-w.th<w.maxT);
      if(b.length>=5&&crc16(b,0,3)===(b[3]|b[4]<<8)){S.hdr++;const key=(b[0]>>4)+":"+b[1]+":"+b[2];let m=this.M.get(key);
        // otra copia del mismo bloque trae una cuenta menor; si la cuenta sube (o la anterior ya era 0) es un bloque nuevo con la misma clave
        const cd=b[0]&15,lastCd=m&&m.hdrs.length?m.hdrs[m.hdrs.length-1][1]:16;
        if(!m||(m.done&&(t-m.lastH>8||cd>=lastCd))){m={key,npg:b[2],blk:b[0]>>4,id:b[1],f:[],done:false,hdrs:[]};this.M.set(key,m)}
        // una "cabecera" con CRC válido puede ser datos de otro bloque (Muppet Madness: d2 00 00 84 03): también se vota como datos
        for(const w of this.win){if(w.m.done||w.m===m)continue;const j=Math.round((t-w.th)*59.94);if(j>=1&&j<w.maxPer){this.vote(w.m,j,b);this.tryAsm(w.m)}}
        m.lastH=t;m.hdrs.push([t,b[0]&15]);if(m.done)return;
        const maxPer=Math.ceil((5+m.npg*240+242)/20)+1;this.win.push({m,th:t,maxT:(maxPer+.5)/59.94,maxPer});
        this.vote(m,0,b.slice(5));this.tryAsm(m);return}
      if(!b.length)return;
      for(const w of this.win){if(w.m.done)continue;const j=Math.round((t-w.th)*59.94);if(j>=1&&j<w.maxPer){this.vote(w.m,j,b);this.tryAsm(w.m)}}}
    // cada posición de campo junta lo que vio en todas las copias; gana la versión más repetida
    vote(m,j,b){const k=b.join(",");const V=m.f[j]||(m.f[j]=new Map());const e=V.get(k);if(e)e.n++;else V.set(k,{b,n:1})}
    best(m,j,alt){const V=m.f[j];if(!V)return null;const full=j&&15+20*j<=m.npg*240?20:0,a=[...V.values()].sort((x,y)=>((y.b.length===full)-(x.b.length===full))*(full?1:0)||y.n-x.n);return(a[alt]||a[0]).b}
    tryAsm(m){const f=m.f;if(!f[0])return;
      // posiciones del flujo: campo 0 = 15 bytes (tras la cabecera), los demás 20
      const fieldOf=s=>s<15?0:1+Math.floor((s-15)/20),startOf=j=>j?15+20*(j-1):0;
      const build=(alts)=>{const buf=[];let j=0;while(f[j]){const b=this.best(m,j,alts[j]||0);if(buf.length!==startOf(j))break;for(const x of b)buf.push(x);j++}return buf};
      const pageOK=(buf,o,n)=>o+n+2<=buf.length&&crc16(buf,o,n)===(buf[o+n]|buf[o+n+1]<<8);
      const tryPage=(o,n,alts)=>{let buf=build(alts);if(pageOK(buf,o,n))return buf;if(buf.length<o+n+2)return null;
        for(let q=fieldOf(o);q<=fieldOf(o+n+1);q++){if(!f[q]||f[q].size<2)continue;const a2=alts.slice();a2[q]=1;const b2=build(a2);if(pageOK(b2,o,n)){alts[q]=1;return b2}}
        // con pocas copias y todas con daños distintos: combinar las versiones enteras de los campos de esta página (hasta 2048 mezclas)
        const q0=fieldOf(o),q1=fieldOf(o+n+1),V=[];let mix=1;for(let q=q0;q<=q1;q++){const L=f[q]?[...f[q].values()].filter(x=>x.b.length===(q?20:15)).length:0;V.push(Math.max(1,L));mix*=Math.max(1,L)}
        if(mix>1&&mix<=2048)for(let c=1;c<mix;c++){const a2=alts.slice();let r=c;for(let i=0;i<V.length;i++){a2[q0+i]=r%V[i];r=Math.floor(r/V[i])}const b2=build(a2);if(pageOK(b2,o,n)){for(let i=0;i<V.length;i++)alts[q0+i]=a2[q0+i];return b2}}
        return null};
      const alts=[];let buf=build(alts);
      for(let p=0;p<m.npg;p++){const o=p*240;if(buf.length<o+240)return;const r=tryPage(o,238,alts);if(!r){this.stats.bad++;return}buf=r}
      const o=m.npg*240;
      const finalL=b=>{for(let L=0;L<=237&&o+L+2<=b.length;L++)if(crc16(b,o,L)===(b[o+L]|b[o+L+1]<<8))return L;return -1};
      buf=build(alts);let L=finalL(buf);
      if(L<0){const last=f.length-1;for(let q=fieldOf(o);q<=last&&L<0;q++){const n=f[q]?f[q].size:0;for(let a=1;a<n&&L<0;a++){const a2=alts.slice();a2[q]=a;const b2=build(a2);const l2=finalL(b2);if(l2>=0){buf=b2;L=l2}}}}
      // bloque de páginas completas sin página final (Muppet Madness): la copia termina justo después de la última página.
      // Se acepta cuando el espacio entre cabeceras confirma ese largo.
      if(L<0&&m.npg>0&&buf.length>=o){const hs=m.hdrs;for(let k=1;k<hs.length&&L<0;k++){const dc=hs[k-1][1]-hs[k][1];if(dc<=0)continue;
        const pobs=Math.round((hs[k][0]-hs[k-1][0])*59.94/dc);if(pobs===Math.ceil((5+o)/20))L=-2}}
      if(L>=0||L===-2){const noFinal=L===-2;if(noFinal)L=0;{
        const pay=[];for(let p=0;p<m.npg;p++)pay.push(...buf.slice(p*240,p*240+238));pay.push(...buf.slice(o,o+L));
        m.done=true;this.stats.ok++;const npg=m.npg,per=Math.ceil((5+npg*240+(noFinal?0:L+2))/20),h=m.hdrs[m.hdrs.length-1];
        this.onBlock({blk:m.blk,cd:h[1],id:m.id,pages:npg,len:pay.length,bytes:Uint8Array.from(pay),t0:m.hdrs[0][0],per,tgo:h[0]+(h[1]+1)*per/59.94});return}}}
  }
  // almacén: une copias del mismo bloque
  class Store{constructor(){this.list=[];this.uid=0}
    add(b){const eq=(x,y)=>x.length===y.length&&x.every((v,i)=>v===y[i]);const same=this.list.find(x=>x.blk===b.blk&&x.id===b.id&&x.len===b.len&&Math.abs(x.tgo-b.tgo)<1&&eq(x.bytes,b.bytes));
      if(same){same.copies++;return null}b.copies=b.copies||1;b.uid=this.uid++;this.list.push(b);this.list.sort((x,y)=>x.tgo-y.tgo);return b}}
  return{crc16,fields,uart,sync,Cues,Assembler,Store}})();


