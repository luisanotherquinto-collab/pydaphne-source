/* IVHLE: firmware de la consola en alto nivel. Corre el bytecode de los bloques (tareas + manejadores B5/B2)
   y escribe una VRAM de 16 KB como lo haría el 8051 sobre el TMS9128:
   patrones 0x0000 · atributos de sprites 0x0A00 · colores 0x0B00 · nombres 0x0C00 · patrones de sprites 0x1000 */
const VR={PG:0x0000,SA:0x0A00,CT:0x0B00,NT:0x0C00,SG:0x1000};
function rleAll(d,i,want){const out=[];while(i<d.length&&(want==null||out.length<want)){const c=d[i];if(c&0x80){const n=(c&0x7F)+3;for(let k=0;k<n;k++)out.push(d[i+1]);i+=2}else{for(let k=0;k<=c;k++)out.push(d[i+1+k]);i+=c+2}}return want==null?out:out.slice(0,want)}
class IVHLE{
  /* ops: instrucciones por campo de video (1/59.94 s). Medido en el aparato (Disney, partida completa grabada): el bucle de
     espera del horno da ~3600 instrucciones/s = 60 por campo; mover fichas (BLIT/CAPTURE) cuesta aparte.
     seed: semilla del generador de RND (va dentro del estado, así una repetición desde una foto da los mismos números) */
  constructor(blocks,seed){this.B=blocks;this.M=new Map();this.nmC=new Map();this.ops=60;this.cue=0;this.seed=(seed>>>0)||0x2545F491;this.reset()}
  rnd(){let x=this.s.rng>>>0||0x2545F491;x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;this.s.rng=x;return x/4294967296}
  reset(){const s={rng:this.seed,v:new Array(256).fill(0),res:{},cap:{},capN:0,vram:new Array(16384).fill(0),disp:0,
      spr:Array.from({length:32},()=>({y:-999*8,x:-999*8,vy:0,vx:0,dirty:1,cols:null})),
      cnt:{},lay:Array.from({length:64},()=>({c:0,dy:0,dx:0})), // cnt: capas del objeto cargado en cada ranura; lay: color y desplazamiento de cada capa
      tasks:[],h5:null,h2:null,h4:null,ah:null,r5:0,r2:0,arm:0,cueL:0,bud:0,fc:0,joyon:0,joyspd:16,joyspr:0,joytrk:0,joypr:0x0808,mask:null,bump:0xFFFF,aud:1,tmr:null,tmrRate:2,tmrCnt:0};
    this.s=s;this.joy=[0,0];this.key=0;this.held=0;this.heldT=0;this.unknown={}}
  // botones: press(1..5) -> código 49..53 ('1'..'5'); 53 es el botón de acción. release() lo suelta
  press(b){this.key=48+b;this.held=48+b;this.down=1;this.heldT=6;if(b<5)this.s.v[0x69+b]=1;else this.s.fireP=1}
  release(b){if(this.held===48+b){this.down=0;if(this.heldT<=0)this.held=0}}
  snapshot(){return JSON.stringify(this.s)}
  restore(j){this.s=JSON.parse(j)}
  bytes(u){let b=this.M.get(u);if(!b){b=this.B.find(x=>x.uid===u);this.M.set(u,b)}return b.bytes} // los bloques se nombran por uid (el orden de la lista cambia al llegar bloques nuevos)
  data(x){const s=this.s;if(s.cap[x])return s.cap[x];
    if(x>=0x10000&&x<0x7F000000){const k=Math.floor((x-0x10000)/0x10000),a=(x-0x10000)%0x10000;const p=this.bytes(k);const n=p[a-2]|p[a-1]<<8;return p.subarray(a,a+n)}
    const r=s.res[x];return r!=null&&r!==x?this.data(r):null}
  /* Cada bloque nuevo reemplaza al programa principal. Los manejadores son globales: hay un solo B5 (reloj) y un solo B2 (marca
     de la cinta); declarar uno lo reemplaza y declararlo vacío (B5 01 00 AF) lo apaga, así que siguen vivos aunque cambie el
     programa. Una cabecera AE/AD, o el arranque típico B2 01 00 AF (manejador vacío), apaga los manejadores, esconde los
     sprites y suelta el cursor. */
  start(k){const s=this.s,b=this.bytes(k);
    if(b[0]===0xAE||b[0]===0xAD||(b[0]===0xB2&&b[1]===1&&b[2]===0&&b[3]===0xAF)){s.h5=s.h2=s.h4=s.ah=null;s.r5=s.r2=0;s.spr.forEach(p=>{p.y=p.x=-999*8;p.vx=p.vy=0;p.cols=null;p.dirty=1});
      s.joyon=0;s.joyspr=0;s.joytrk=0;s.mask=null;s.bump=0xFFFF;s.tmr=null;s.tmrRate=2;s.tmrCnt=0}
    s.tasks=[{k,pc:0,st:[],halted:0}]}
  static ilen(p,a){const c=p[a];if(c===0x8B)return 3+(p[a+1]|p[a+2]<<8);if(c===0xAC)return 2+4*(p[a+1]+1);if(c<0x80)return 1;if(c===0x80)return 3;
    if(c===0x84||c===0x86||c===0x8A||c===0x88)return 2;if(c>=0xA2&&c<=0xAB)return(c&1)?2:3;
    if(c===0xAD||c===0xAE||c===0xB2||c===0xB4||c===0xB5)return 3;return 1} // AD/AE: 2 bytes; B2/B4/B5: largo16 del cuerpo
  // ---- VDP ----
  vw(a,v){this.s.vram[a&0x3FFF]=v&255}
  loadImage(d){const first=d[0],cnt=d[1]+1,nc=((first+cnt-1)>>3)-(first>>3)+1; /* un byte de color por cada grupo de 8 fichas que toca la imagen */
    for(let j=0;j<nc;j++)this.vw(VR.CT+(((first>>3)+j)&31),d[2+j]);
    const o=rleAll(d,2+nc,cnt*8);for(let t=0;t<cnt;t++)for(let r=0;r<8;r++)this.vw(VR.PG+((first+t)&255)*8+r,o[t*8+r]||0)}
  blit(d,row,col){if(!d||d.length<4)return;const c0=(d[0]&0x7F)+col,r0=d[1]+row,w=d[2],h=d[3];const nm=(d[0]&0x80)?rleAll(d,4,w*h):d.slice(4,4+w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const rr=r0+y,cc=c0+x;if(rr>=0&&rr<24&&cc>=0&&cc<32)this.vw(VR.NT+rr*32+cc,nm[y*w+x]||0)}}
  names(d){if(!d||d.length<4)return null;const w=d[2],h=d[3];return{w,h,nm:(d[0]&0x80)?rleAll(d,4,w*h):Array.from(d.slice(4,4+w*h))}}
  // bloque de fichas descomprimido, con memoria para los datos fijos de la cinta
  dec(x){const s=this.s;let r=x,g=0;while(!s.cap[r]&&!(r>=0x10000&&r<0x7F000000)&&s.res[r]!=null&&s.res[r]!==r&&g++<8)r=s.res[r];
    if(s.cap[r]||r<0x10000||r>=0x7F000000)return this.names(this.data(r));let A=this.nmC.get(r);if(!A){A=this.names(this.data(r));if(this.nmC.size>200)this.nmC.clear();this.nmC.set(r,A)}return A}
  sameTiles(a,b){const A=this.names(a),Bn=this.names(b);if(!A||!Bn||A.w!==Bn.w||A.h!==Bn.h)return false;for(let i=0;i<A.nm.length;i++)if((A.nm[i]|0)!==(Bn.nm[i]|0))return false;return true}
  capture(h,w,row,col){const s=this.s,a=[0,0,w,h];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const rr=row+y,cc=col+x;a.push(rr>=0&&rr<24&&cc>=0&&cc<32?s.vram[VR.NT+rr*32+cc]:0)}
    const hd=0x7F000000+(s.capN++&0xFFFF);s.cap[hd]=a;if(s.capN%64===0){ // tira las capturas que ya nadie nombra
      const use=new Set(Object.values(s.res));for(const t of [...s.tasks,s.ah])if(t)t.st.forEach(x=>use.add(x));for(const k of Object.keys(s.cap))if(+k!==hd&&!use.has(+k))delete s.cap[k]}
    return hd}
  // objeto: [tamaño|n] n colores, n pares (dy,dx), RLE de patrones. Bit 7 = 16x16 (32 bytes por capa); sin él, 8x8
  // (8 bytes por capa, se ponen en el cuadrante superior izquierdo del patrón de 16x16). n = 5 bits (Muppet usa 16 capas).
  touch(a,n){this.s.spr.forEach((p,k)=>{const c=this.s.cnt[k]||0;if(k<a+n&&k+c>a)p.dirty=1})}
  defObj(d,slot){slot&=63;const s=this.s,n=d[0]&0x1F,sz=d[0]&0x80?32:8,pat=rleAll(d,1+3*n,sz*n);
    for(let L=0;L<n;L++){const h=(slot+L)&63;for(let i=0;i<32;i++)this.vw(VR.SG+h*32+i,sz===32?(pat[L*32+i]||0):(i<8?(pat[L*8+i]||0):0));s.lay[h]={c:d[1+L],dy:d[1+n+2*L],dx:d[2+n+2*L]}}
    s.cnt[slot]=n;if(slot<32)s.spr[slot].cols=null;this.touch(slot,n)}
  /* C9(a,b): INTERCAMBIA las capas del objeto a con las que empiezan en b (patrones, colores y desplazamientos); tantas como
     tenga a. Repetirlo deshace el cambio: Disney abre y cierra las manos con (8,0) y (0,8), y anima el fantasma con (10,4) en
     cada tick; Muppet cambia dos capas de la canasta con (14,12). Antes se tomaba como "el sprite b muestra a". */
  swapObj(a,b){a&=63;b&=63;const s=this.s,V=s.vram,n=s.cnt[a]||s.cnt[b]||1;if(a===b)return n;
    for(let L=0;L<n;L++){const p=(a+L)&63,q=(b+L)&63;for(let i=0;i<32;i++){const x=VR.SG+p*32+i,y=VR.SG+q*32+i,t=V[x];V[x]=V[y];V[y]=t}const t=s.lay[p];s.lay[p]=s.lay[q];s.lay[q]=t}
    if(s.cnt[a]&&!s.cnt[b]&&!this.inside(b))s.cnt[b]=n;this.touch(a,n);this.touch(b,n);return n}
  inside(b){for(let k=0;k<b;k++)if((this.s.cnt[k]||0)>b-k)return true;return false}
  // C7(k,o): copia el objeto o a la ranura k (Muppet 41: siete bichos iguales que luego cambian cada uno por su lado)
  copyObj(k,o){k&=63;o&=63;const s=this.s,V=s.vram,n=s.cnt[o]||1;if(k!==o)for(let L=0;L<n;L++){const p=(o+L)&63,q=(k+L)&63;for(let i=0;i<32;i++)V[VR.SG+q*32+i]=V[VR.SG+p*32+i];s.lay[q]=Object.assign({},s.lay[p])}
    s.cnt[k]=n;if(k<32)s.spr[k].cols=null;this.touch(k,n);return n}
  // tabla de atributos: el sprite lógico n con un objeto de k capas ocupa los sprites de hardware n..n+k-1
  updateSAT(){const s=this.s,V=s.vram,mg=s.disp&32?2:1;const used=new Array(32).fill(0);
    for(let n=0;n<32;n++){const p=s.spr[n],k=s.cnt[n]|0;if(!k||p.y<-900*8)continue;const X=p.x>>3,Y=p.y>>3;
      for(let L=0;L<k&&n+L<32;L++){const h=n+L,o=s.lay[h];if(used[h])continue;used[h]=1;const a=VR.SA+h*4;let x=X+o.dx*mg,y=Y+o.dy*mg-1,ec=0;
        if(x<0){x+=32;ec=0x80}if(x<0||x>255||y<-16*mg||y>191){V[a]=0xC0;continue}
        y&=255;if(y===0xD0)y=0xD1;V[a]=y;V[a+1]=x;V[a+2]=h*4;V[a+3]=(p.dirty?(p.cols&&p.cols.length?(p.cols[L]!=null?p.cols[L]:p.cols[0]):o.c)&15:V[a+3]&15)|ec}
      p.dirty=0}
    for(let h=0;h<32;h++)if(!used[h])V[VR.SA+h*4]=0xC0}
  // ---- intérprete ----
  step(t){const s=this.s;s.bud--;const p=this.bytes(t.k),a=t.pc;if(a>=p.length){t.halted=1;return 1}const c=p[a],st=t.st,S=x=>{x&=0xFFFF;return x>=0x8000?x-0x10000:x},pop=()=>st.length?st.pop():0;
    if(c===0x8B){const ln=p[a+1]|p[a+2]<<8;st.push(0x10000+t.k*0x10000+a+3);t.pc=a+3+ln;return}
    const n=IVHLE.ilen(p,a);let nx=a+n;const B=()=>{const b=pop(),x=pop();return[x,b]};
    if(c<0x80)st.push(c);
    else if(c===0x80)st.push(p[a+1]|p[a+2]<<8);
    else if(c===0x82){const x=pop();st.push(x,x)}
    else if(c===0x84)st.push(s.v[p[a+1]]&0xFFFF);
    else if(c===0x86)s.v[p[a+1]]=S(pop());
    else if(c===0x8A){const x=pop();s.res[p[a+1]]=x<0x10000&&s.res[x]!=null?s.res[x]:x} // guarda el bloque, no el nombre: así dos recursos se pueden intercambiar
    else if(c===0x88)st.push(p[a+1]);
    else if(c===0x91)st.push((-pop())&0xFFFF);
    else if(c===0x8F)st.push((~pop())&0xFFFF); // 8F: complemento bit a bit (Muppet borra bits con x AND NOT m; con 0/-1 también sirve de NO lógico)
    else if(c===0x8D||c===0x8E||c===0x90||c===0x92||c===0x93||(c>=0x94&&c<=0x9B)){const[x,b]=B(),X=x&0xFFFF,Y=b&0xFFFF;let r;const T=s.tmr===null?1:0xFFFF; // cierto = -1 (los programas comparan banderas con -1)
      switch(c){case 0x8D:r=X&Y;break;case 0x8E:r=X|Y;break;case 0x90:r=(x+b)&0xFFFF;break;case 0x92:r=(x-b)&0xFFFF;break;case 0x93:r=Math.imul(x,b)&0xFFFF;break;
        case 0x94:r=Y?Math.floor(X/Y):0;break;case 0x95:r=Y?X%Y:0;break;case 0x96:r=X===Y?T:0;break;case 0x97:r=X!==Y?T:0;break;
        // 98 = menor o igual, 99 = menor: así las cajas de choque salen simétricas y la pelota se borra bien (las cintas caseras viejas, sin SETTIMER, los usaban al revés)
        case 0x98:r=(T===1?S(x)<S(b):S(x)<=S(b))?T:0;break;case 0x99:r=(T===1?S(x)<=S(b):S(x)<S(b))?T:0;break;
        case 0x9A:r=S(x)>=S(b)?T:0;break;default:r=S(x)>S(b)?T:0}st.push(r)}
    else if(c===0x9C){const[x,b]=B();st.push(this.sameTiles(this.data(x),this.data(b))?(s.tmr===null?1:0xFFFF):0)} // 9C: ¿dos bloques de fichas iguales? (rompecabezas)
    else if(c===0x9D){pop();pop();st.push(0)}
    else if(c>=0xA2&&c<=0xAB){let r=(c&1)?p[a+1]:(p[a+1]|p[a+2]<<8);if(c&1){if(r>=0x80)r-=0x100}else if(r>=0x8000)r-=0x10000;const tg=a+n+r;
      if(c<=0xA3)nx=tg;else if(c<=0xA5){if(!pop())nx=tg}else if(c<=0xA7){if(pop())nx=tg}else{const[x,b]=B();if((c<=0xA9)===((x&0xFFFF)===(b&0xFFFF)))nx=tg}}
    else if(c===0xAC){const x=pop()&0xFFFF;for(let k=0;k<=p[a+1];k++){const e=a+2+4*k;if((p[e]|p[e+1]<<8)===x){let r=p[e+2]|p[e+3]<<8;if(r>=0x8000)r-=0x10000;nx=e+4+r}}}
    else if(c===0xB2||c===0xB4||c===0xB5){const L=p[a+1]|p[a+2]<<8,h={k:t.k,pc:a+3};if(c===0xB5)s.h5=h;else if(c===0xB2)s.h2=h;else s.h4=h;nx=a+3+L} // declara un manejador global: B5 por tick, B2 segundo, B4 de salida (no se corre aquí)
    else if(c===0xAD||c===0xAE){}
    else if(c===0xAF){if(t.inH)return 1;t.halted=1} // fin del manejador (por este tick) o del programa principal (los manejadores siguen)
    else if(c===0xB7){const lo=S(pop()),hi=S(pop()),a0=Math.min(lo,hi),a1=Math.max(lo,hi);st.push((a0+Math.floor(this.rnd()*(a1-a0+1)))&0xFFFF)}
    else if(c===0xCD){const d=this.data(pop());if(d){this.loadImage(d);s.bud-=(d[1]+1)*2.4}}
    else if(c===0xCF){const col=S(pop()),row=S(pop()),x=pop();const d=this.data(x);this.blit(d,row,col);if(d&&d.length>3)s.bud-=d[2]*d[3]*.6}
    else if(c===0xC3){const col=S(pop()),row=S(pop()),w=S(pop()),h=S(pop());st.push(this.capture(h,w,row,col));s.bud-=h*w*.6}
    else if(c===0xCB){const idx=S(pop()),d=this.data(pop());if(d&&(d[0]&0x1F)){this.defObj(d,idx);s.bud-=(d[0]&0x1F)*(d[0]&0x80?9:3)}}
    else if(c===0xD2){const k=S(pop())&31,x=S(pop()),y=S(pop());s.spr[k].y=y*8;s.spr[k].x=x*8;s.bud-=8}
    else if(c===0xCA){const k=S(pop()),vx=S(pop()),vy=S(pop()),sp=s.spr[k&31];sp.vy=vy;sp.vx=vx;s.bud-=6}
    else if(c===0xC9){const b=S(pop()),a=S(pop());s.bud-=this.swapObj(a,b)*4}
    else if(c===0xBF||c===0xC0){const k=pop()&31,p=s.spr[k],hid=p.y<-900*8;st.push((hid?(c===0xBF?0:192):((c===0xBF?p.x:p.y)>>3))&0xFFFF)} // escondido = x 0, y 192 (Space Quest suelta el asteroide siguiente cuando el anterior pasa y > -16)
    else if(c===0xBB){const[jx,jy]=this.joy;st.push((jy<0?8:0)|(jy>0?1:0)|(jx<0?4:0)|(jx>0?2:0))} // BB: 8 = arriba, 1 = abajo, 4 = izquierda, 2 = derecha (Disney: 2 suma a x; Sesame y Muppet: 8 resta a y)
    else if(c===0xBC){st.push(this.key);this.key=0} // tecla pendiente (y la consume)
    else if(c===0xBD)st.push(this.held); // BD: tecla que sigue apretada (0 al soltarla): Disney espera a que se suelte para abrir las manos
    else if(c===0xB9){const cc=S(pop()),r=S(pop()),A=this.dec(pop());st.push(A&&cc>=0&&r>=0?(A.nm[r*A.w+cc]|0):0)} // B9(blq,fila,col): ficha guardada (el bloque puede venir comprimido: mapas de choque del laberinto, zonas de los rompecabezas)
    else if(c===0xC7){const o=S(pop()),k=S(pop());s.bud-=this.copyObj(k,o)*3}
    else if(c===0xD4){const n=pop();if(this.onSound)this.onSound(n)} // D4(n): efecto de sonido de la consola (tono aproximado)
    else if(c===0xC1)st.push((s.tmr|0)&0x7FFF) // C1: temporizador descendente
    else if(c===0xBA){st.push(s.bump&0xFFFF);s.bump=0xFFFF} // BA: ficha donde la máscara frenó al cursor (desplazamiento en la tabla de nombres), o -1 si no chocó: el golf descubre así los obstáculos
    else if(c===0xBE)st.push(s.aud) // BE: pista de audio elegida (Muppet: BE == 2 -> redibuja la opción del botón 1)
    else if(c===0xB8){const v=pop()&0xFFFF,A=this.dec(pop());let r=0xFFFF;if(A)for(let i=0;i<A.nm.length;i++)if((A.nm[i]|0)===v){r=i;break}st.push(r)} // B8(blq,valor): posición del valor entre los nombres del bloque, o -1
    else if(c===0xC2){st.push(0x80|(s.coll?0x20:0));s.coll=0} // C2: estado del VDP; bit 5 = dos sprites se tocan (se borra al leer)
    else if(c===0xCC){const k=S(pop())&31,d=this.data(pop());if(d&&d.length>1){s.spr[k].cols=Array.from(d.slice(1,1+(d[0]&15)));s.spr[k].dirty=1}} // CC(colores,n): recolorea el sprite n
    else if(c===0xCE){const d=this.data(pop());if(d&&d.length>2){const f=d[0],n=d[1]+1,g0=f>>3,g1=(f+n-1)>>3;for(let g=g0;g<=g1&&2+g-g0<d.length;g++)this.vw(VR.CT+(g&31),d[2+g-g0])}} // CE: carga solo la tabla de colores
    else if(c===0xC4){const ad=pop()&0x3FFF;st.push(s.vram[ad])}
    else if(c===0xC5){const ad=pop()&0x3FFF,val=pop()&0xFF;s.vram[ad]=val}
    else if(c===0x81)st.push(0);
    /* D1(máscara,punta,velocidad,modo): la máscara son 96 bytes, un bit por ficha (32 x 24): el cursor solo entra donde hay un 1.
       nil = seguir con la misma. punta = byte bajo x, alto y desde la esquina del sprite. modo = sprite<<4 | bit 0 lo mueve el
       joystick | bit 2 solo sobre el camino de tinta transparente. */
    else if(c===0xD1){const f=pop(),spd=pop(),pr=pop(),mk=pop();s.joyon=f&1;s.joyspr=(f>>4)&15;s.joytrk=(f&4)?1:0;s.joypr=pr&0xFFFF;if(spd)s.joyspd=spd;
      if(mk){const d=this.data(mk);if(d&&d.length>=96)s.mask=Array.from(d.slice(0,96))}else if((pr&0xFFFF)===0x7F80)s.mask=null}
    else if(c===0xD3){s.disp=pop()&0xFF;if(!(s.disp&1))s.spr.forEach(p=>{p.y=p.x=-999*8;p.vx=p.vy=0})} // D3(modo): bit 0 sprites (al apagarlos se esconden todos: así desaparecen las notas que sobran en Jump and Jive), 0x10 fichas, 0x20 sprites dobles
    else if(c===0xC6){const r=pop(),v=pop();s.tmr=v&0x7FFF;s.tmrRate=Math.max(1,r);s.tmrCnt=0} // C6(valor,periodo): cada periodo/30 s baja el contador que lee C1 y corre B5; con valor 0 el reloj (y B5) queda parado
    else if(c===0xC8){s.v[0x6A]=s.v[0x6B]=s.v[0x6C]=s.v[0x6D]=0;this.key=0} // C8: borra los botones memorizados (v6A-v6D) que el firmware anota al pulsar 1-4
    else if(c===0xD0){s.aud=pop()&3;s.arm=1} // D0(n): pista de audio de la cinta (1 = A, 2 = B, 3 = las dos), en el acto; además arma B2 para la próxima marca
    else this.unknown[c]=(this.unknown[c]||0)+1;
    t.pc=nx;if(t.pc>=p.length)t.halted=1}
  /* Un campo de video de trabajo del 8051. Un solo procesador: el manejador que empezó termina antes que nada (aunque tarde varios
     campos), luego los pendientes (B2 de la marca, B5 del reloj) y con lo que sobra, el programa principal. Los programas caseros
     que nunca llaman a SETTIMER conservan el tick fijo de 15 Hz, más velocidad y v09 = 1 en el tick en que se pulsa acción. */
  slice(){const s=this.s,free=s.tmr===null;s.bud=Math.min(s.bud,0)+(free?Math.max(300,this.ops):this.ops);let g=0;
    while(s.bud>0&&g++<20000){
      if(!s.ah){if(s.r2){s.r2=0;if(s.h2)s.ah={k:s.h2.k,pc:s.h2.pc,st:[],inH:1,b2:1,halted:0}}else if(s.r5){s.r5=0;if(free){s.v[9]=s.fireP?1:0;s.fireP=0}if(s.h5)s.ah={k:s.h5.k,pc:s.h5.pc,st:[],inH:1,halted:0}}}
      if(s.ah){const h=s.ah;if(this.step(h)||h.halted)s.ah=null;continue}
      const t=s.tasks[0];if(!t||t.halted){if(s.r2||s.r5)continue;break}this.step(t)}}
  /* Marcas de la cinta: cada campo trae en su sincronía un número de 0 a 3; cue = número del campo par + 4 * el del impar.
     Con cue 0 no hay marcas y B2, si AUDIO lo armó, corre en el campo siguiente (así se vuelve periódico cuando termina con otro
     AUDIO). Si no, B2 espera a que cambie a un par distinto (0/3, 3/0, 1/2, 2/1): es el momento exacto de cada frase o pregunta.
     Dos números iguales (3/3, 1/1, 2/2) son reposo entre marcas. */
  frame(){const s=this.s;s.fc++;const q=this.cue|0;
    if(s.arm&&(q===0||(q!==s.cueL&&(q&3)!==(q>>2&3)))){s.arm=0;if(s.h2)s.r2=1}s.cueL=q;
    if(this.heldT>0&&--this.heldT===0&&!this.down)this.held=0;
    if(s.fc%2===0){if(s.tmr===null){if(++s.tmrCnt>=2){s.tmrCnt=0;if(s.h5&&!s.ah)s.r5=1}}
      else if(s.tmr>0&&++s.tmrCnt>=s.tmrRate){s.tmrCnt=0;s.tmr--;if(s.h5&&(!s.ah||s.ah.b2))s.r5=1}}
    this.slice();
    const jn=s.joyspr|0,c=s.spr[jn];if(s.joyon&&c.y>-900*8)this.joyMove(c); // solo si el sprite está en pantalla (si no, el cursor aparecería en 0,0)
    for(let i=0;i<32;i++){if(i===jn&&s.joyon)continue;const p=s.spr[i];if(!p.vx&&!p.vy)continue;p.x+=p.vx;p.y+=p.vy;if(p.vy>0&&p.y>=191*8&&p.y<224*8){p.y=191*8;p.vy=0}if(p.y<-32*8)p.y+=256*8;if(p.vx)p.x=((p.x%2048)+2048)%2048} /* las coordenadas son bytes: al subir de y = -32 reaparece por abajo (las moscas de Bunsen) y x da la vuelta; al bajar se detiene en y = 191, fuera de la pantalla (Sesame espera spry == 191; Space Quest borra ahí el asteroide) */this.updateSAT();if(this.collide())s.coll=1}
  /* El firmware mueve con el joystick el sprite elegido por D1. Con el bit 2 del modo solo avanza mientras su punta (D1:
     byte bajo = x, alto = y desde la esquina del sprite) cae sobre un pixel encendido de tinta transparente: el camino
     invisible que dibuja el programa (Space Quest: fichas 10-17 en las columnas del laberinto y en los cruces; huevos de
     Animal: la ficha 21 llena el cuadro y el borde no la tiene, así la mira no sale del cuadro). */
  joyMove(c){const s=this.s,[jx,jy]=this.joy,sp=s.joyspd;if(!jx&&!jy)return;
    const px=s.joypr&255,py=s.joypr>>8;
    if(s.mask&&!s.joytrk){const at=(X,Y)=>{const x=(X>>3)+px,y=(Y>>3)+py;return x<0||x>255||y<0||y>191?-1:(y>>3)*32+(x>>3)},on=t=>t>=0&&(s.mask[t>>3]>>(7-(t&7)))&1;
      const out=!on(at(c.x,c.y)); // si el programa lo puso fuera de la máscara, se le deja volver
      const go=(X,Y)=>{X=Math.max(-px*8,Math.min((255-px)*8,X));Y=Math.max(-py*8,Math.min((191-py)*8,Y));const t=at(X,Y);if(on(t)||out){c.x=X;c.y=Y}else if(t>=0)s.bump=t};
      if(jx)go(c.x+jx*sp,c.y);if(jy)go(c.x,c.y+jy*sp);return}
    if(!s.joytrk){c.x=Math.max(0,Math.min(240*8,c.x+jx*sp));c.y=Math.max(0,Math.min(176*8,c.y+jy*sp));return}
    const ok=(X,Y)=>{const x=(X>>3)+px,y=(Y>>3)+py;if(x<0||x>255||y<0||y>191)return false;const t=s.vram[VR.NT+(y>>3)*32+(x>>3)];
      return !(s.vram[VR.CT+(t>>3)]>>4)&&((s.vram[VR.PG+t*8+(y&7)]>>(7-(x&7)))&1)};
    /* Al frenar anota la ficha contra la que topó (BA): en el juego de las notas, tocar una cuerda le quita velocidad al micrófono.
       Si el camino cambió debajo del sprite y quedó fuera, solo puede volver hacia donde haya camino cerca. */
    const out=!ok(c.x,c.y),near=(X,Y,dx,dy)=>{for(let k=1;k<=16;k++)if(ok(X+dx*k*8,Y+dy*k*8))return true;return false};
    const hit=(X,Y)=>{const x=(X>>3)+px,y=(Y>>3)+py;if(x>=0&&x<256&&y>=0&&y<192)s.bump=(y>>3)*32+(x>>3)};
    if(jy){const ny=Math.max(-16*8,Math.min(191*8,c.y+jy*sp));if(ok(c.x,ny)||(out&&near(c.x,c.y,0,jy)))c.y=ny;else hit(c.x,ny)}
    if(jx){const nx=Math.max(0,Math.min(255*8,c.x+jx*sp));if(ok(nx,c.y)||(out&&near(c.x,c.y,jx,0)))c.x=nx;else hit(nx,c.y)}}
  // coincidencia de sprites: dos sprites de hardware visibles con un pixel de patrón en común (sin importar el color)
  collide(){if(!(this.s.disp&1))return 0;const V=this.s.vram,L=[];for(let h=0;h<32;h++){const a=VR.SA+h*4;let y=V[a];if(y===0xD0)break;if(y===0xC0)continue;y=(y+1)&255;if(y>=192&&y<240)continue;if(y>=240)y-=256;
      let x=V[a+1];if(V[a+3]&0x80)x-=32;const pb=VR.SG+(V[a+2]&0xFC)*8,rows=[];for(let r=0;r<16;r++)rows.push(V[pb+r]<<8|V[pb+16+r]);L.push({x,y,rows})} // (con sprites dobles se compara a mitad de tamaño)
    const mg=this.s.disp&32?1:0;if(mg)for(const e of L){e.x>>=1;e.y>>=1}
    for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){const A=L[i],B=L[j],dx=B.x-A.x,dy=B.y-A.y;if(dx<=-16||dx>=16||dy<=-16||dy>=16)continue;
      for(let r=Math.max(0,dy);r<Math.min(16,16+dy);r++){const ya=(A.y+r)<<mg;if(ya<0||ya>=192)continue;const a=A.rows[r],b=B.rows[r-dy];if((dx>=0?a&(b>>dx):a&(b<<-dx))&0xFFFF)return 1}}
    return 0}
}
/* TMS9128 en Graphics I: dibuja la VRAM (fichas + 32 sprites 16x16, máx. 4 por línea) sobre fondo transparente */
const TMSRGB=[[0,0,0],[0,0,0],[33,200,66],[94,220,120],[84,85,237],[125,118,252],[212,82,77],[66,235,245],[252,85,84],[255,121,120],[212,193,84],[230,206,128],[33,176,59],[201,91,186],[204,204,204],[255,255,255]];
// mode = último D3: 0 (o 0x20) = solo el video de la cinta; cualquier otro valor muestra las fichas; bit 0 = sprites
// (Muppet usa 1 y 3 con fichas visibles en el hardware: el contador de Bunsen, Space Quest) · bit 5 = sprites dobles
function tmsRender(img,V,mode,limit){const d=img.data;d.fill(0);
  const put=(x,y,ci)=>{const o=(y*256+x)*4,c=TMSRGB[ci];d[o]=c[0];d[o+1]=c[1];d[o+2]=c[2];d[o+3]=255};
  if(mode&~32)for(let r=0;r<24;r++)for(let cl=0;cl<32;cl++){const t=V[VR.NT+r*32+cl],cb=V[VR.CT+(t>>3)],fg=cb>>4,bg=cb&15;if(!fg&&!bg)continue;
    for(let y=0;y<8;y++){const pv=V[VR.PG+t*8+y];for(let b=0;b<8;b++){const ci=(pv>>(7-b))&1?fg:bg;if(ci)put(cl*8+b,r*8+y,ci)}}}
  // bit 5 del modo (0x20) = sprites al doble: 32x32 en pantalla (los marcos de selección de Sesame ocupan un cuarto de pantalla)
  const mask=new Uint8Array(256),mg=mode&32?1:0,H=16<<mg;
  if(mode&1)for(let y=0;y<192;y++){mask.fill(0);let cnt=0;
    for(let i=0;i<32;i++){const a=VR.SA+i*4,Y=V[a];if(Y===0xD0)break;let yy=Y>=0xE0-(mg<<4)+1?Y-255:Y+1;const row=y-yy;if(row<0||row>=H)continue;
      if(++cnt>4&&limit)break;const col=V[a+3]&15;let x=V[a+1];if(V[a+3]&0x80)x-=32;const pt=(V[a+2]&0xFC)*8,rw=row>>mg;
      const L=V[VR.SG+pt+rw],R=V[VR.SG+pt+16+rw];
      for(let b=0;b<H;b++){const q=b>>mg,bit=q<8?(L>>(7-q))&1:(R>>(15-q))&1;const xx=x+b;if(!bit||xx<0||xx>255||mask[xx]||!col)continue;mask[xx]=1;put(xx,y,col)}}}}
