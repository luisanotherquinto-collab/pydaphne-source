const $=id=>document.getElementById(id),v=$("v"),o=$("o"),g=o.getContext("2d"),img=g.createImageData(256,192);
/* posición de la capa TMS sobre el video de la cinta, medida contra capturas del hardware (Muppet Madness, correlación 0.91):
   256 pixeles = 89.55 % del ancho desde 5.13 %; 192 líneas = 80 % del alto desde 11.67 % (2 líneas de cuadro por línea TMS) */
const TMSR={l:.0513,t:.1167,w:.8955,h:.80},WIN={l:.0291,t:.0467,s:.94};let raw=false,fname="",scanOK=true;
function layout(){const vb=v.style,P=x=>x*100+"%";if(raw){Object.assign(vb,{left:"0",top:"0",width:"100%",height:"100%"});
    Object.assign(o.style,{left:P(TMSR.l),top:P(TMSR.t),width:P(TMSR.w),height:P(TMSR.h),opacity:.85})}
  else{Object.assign(vb,{width:P(1/WIN.s),height:P(1/WIN.s),left:P(-WIN.l/WIN.s),top:P(-WIN.t/WIN.s)});
    Object.assign(o.style,{left:P((TMSR.l-WIN.l)/WIN.s),top:P((TMSR.t-WIN.t)/WIN.s),width:P(TMSR.w/WIN.s),height:P(TMSR.h/WIN.s),opacity:1})}}
layout();
/* ---- marcas de la cinta (ver IVSCAN.Cues): full = lista del índice o del escaneo rápido (vale hasta hi, o entera si done);
   live = lo que se va viendo al reproducir. Cada marca es [segundo, estado, 1 si es solo el estado al caer ahí tras un salto] ---- */
const CU={full:null,done:false,hi:-1,live:[]};
function cueReset(){CU.full=null;CU.done=false;CU.hi=-1;CU.live=[];liveC=null}
function cueAt(t){const L=CU.full&&(CU.done||t<=CU.hi)?CU.full:CU.live;let lo=0,hi=L.length;while(lo<hi){const m=lo+hi>>1;if(L[m][0]<=t)lo=m+1;else hi=m}return lo?L[lo-1]:null}
let liveC=null;function cueLive(F,t){if(CU.done)return;if(!liveC){liveC=new IVSCAN.Cues();liveC.st=-1;liveC.cand=-1;
    liveC.on=(ct,q)=>{const L=CU.live,first=liveC.fresh!==false;liveC.fresh=false;let i=L.length;while(i&&L[i-1][0]>ct+.05)i--;const p=L[i-1];if(p&&p[1]===q)return;if(p&&ct-p[0]<.05){p[1]=q;return}L.splice(i,0,first?[ct,q,1]:[ct,q])}}
  liveC.push(F,t)}
/* ---- escaneo de la franja (en vivo) ---- */
const store=new IVSCAN.Store();const addB=b=>{const n=store.add(b);if(n)onNewBlock(n);return n};
// dos ensambladores: con capturas entrelazadas de 29.97 cuadros/s no se sabe qué campo va primero, así que se prueban los dos órdenes
let asm=new IVSCAN.Assembler(addB),asm2=new IVSCAN.Assembler(addB);
let sc=document.createElement("canvas"),sg=sc.getContext("2d",{willReadFrequently:true});
let lastMT=-1,fpsEst=0;
const aud={ctx:null,gain:null,next:0,on:false,dc:0,lp:0};
function scanFrame(now,md){
  if(!v.videoWidth)return;const W=v.videoWidth,VH=v.videoHeight,H=+$("nL").value||(VH>=470&&VH<=600?480:VH); // líneas reales (el navegador escala capturas anamórficas)
  const dt=md.mediaTime-lastMT;if(lastMT>=0&&dt>0)fpsEst=fpsEst?fpsEst*.95+(1/dt)*.05:1/dt;
  const playing=!v.paused;   // cualquier velocidad: el tiempo sale de mediaTime, no del reloj
  if(lastMT<0||dt<=0||dt>1.6/59.94||!playing)asm.gap();if(dt<0||dt>.5)liveC=null;lastMT=md.mediaTime;
  if(!playing||!scanOK)return;
  const x=Math.round(+$("nX").value*W),w=Math.max(4,Math.round(W*22/760)),ow=Math.round(W*40/760);
  if(sc.width!==64||sc.height!==H){sc.width=64;sc.height=H;sg.imageSmoothingEnabled=false}
  try{sg.drawImage(v,x,0,w,VH,0,0,22,H);if(aud.on)sg.drawImage(v,0,0,ow,VH,24,0,40,H)}catch(e){return}
  let d;try{d=sg.getImageData(0,0,64,H).data}catch(e){scanOK=false;osdMsg("El navegador no deja leer este video (ábrelo con el botón Abrir).");return}
  const rows=stripeRows(d,64,H);pushRows(asm,asm2,rows,md.mediaTime,fpsEst,cueLive);
  if(aud.on)optAudio(d,H,rows);
}
function stripeRows(d,stride,H){const rows=new Uint8Array(H);
  for(let y=0;y<H;y++){let s=0;for(let i=0;i<22;i++){const q=(y*stride+i)*4;s+=d[q]*.299+d[q+1]*.587+d[q+2]*.114}rows[y]=s/22}return rows}
// un cuadro de 59.94/s es un campo; uno de 29.97/s trae los dos campos entrelazados, el segundo 1/59.94 s después
function pushRows(A,B,rows,t,fps,cue){const F=IVSCAN.fields(rows),th=+$("nTh").value;if(cue)cue(F,t);
  if(fps>40||F.length===1){A.push(IVSCAN.uart(F[0],th),t);return}
  const a=IVSCAN.uart(F[0],th),b=IVSCAN.uart(F[1],th),d=1/59.94;A.push(a,t);A.push(b,t+d);B.push(b,t);B.push(a,t+d)}
function optAudio(d,H,rows){if(!aud.ctx)return;let me=0,mo=0;for(let i=0;i<H;i++){const r=rows[i];if(r>40&&r<150){if(i&1)mo++;else me++}}const p=me>mo?1:0;
  const n=Math.min(240,(H-p)>>1),sr=n*59.94,buf=aud.ctx.createBuffer(1,n,sr),ch=buf.getChannelData(0);
  for(let i=0;i<n;i++){const y=p+2*i;let s=0;for(let k=24;k<64;k++){const q=(y*64+k)*4;s+=Math.min(1,Math.max(0,(d[q+1]-15)/160))}
    aud.dc+= (s-aud.dc)*0.002;let x=(s-aud.dc)/12;aud.lp+=(x-aud.lp)*0.5;ch[i]=Math.max(-1,Math.min(1,aud.lp))}
  const src=aud.ctx.createBufferSource();src.buffer=buf;src.connect(aud.gain);const t=aud.ctx.currentTime;
  if(aud.next<t+0.02||aud.next>t+0.25)aud.next=t+0.06;src.start(aud.next);aud.next+=n/sr}
function loopVF(){v.requestVideoFrameCallback((now,md)=>{scanFrame(now,md);loopVF()})}
if("requestVideoFrameCallback" in HTMLVideoElement.prototype)loopVF();
else{let lt=-1;(function f(){if(v.currentTime!==lt){lt=v.currentTime;scanFrame(0,{mediaTime:v.currentTime})}requestAnimationFrame(f)})()}
/* ---- escaneo rápido de la cinta entera (WebCodecs, ver prescan.js) ---- */
const PS={src:null,run:0,done:false,pct:0,n:0,err:"",t:0};
const pc=document.createElement("canvas");pc.width=22;const pg=pc.getContext("2d",{willReadFrequently:true});
function psShow(){const e=$("ps");if(!e)return;e.textContent=PS.err?"":PS.done?"⚡✓":PS.run?"⚡"+Math.floor(PS.pct*100)+"%":"";
  e.title=PS.err?"":"Escaneo rápido de toda la cinta: "+(PS.done?"terminado":Math.floor(PS.pct*100)+" %")+" · "+PS.n+" bloques nuevos"}
function prescan(){if(!PS.src||!$("cPre").checked||PS.done)return;const my=++PS.run;PS.err="";PS.pct=0;PS.n=0;psShow();
  const cb=b=>{if(addB(b))PS.n++},A=new IVSCAN.Assembler(cb),A2=new IVSCAN.Assembler(cb),C=new IVSCAN.Cues();let fps=60;CU.full=C.list;CU.hi=-1;CU.done=false;
  PRESCAN.run(PS.src,(f,t)=>{if(my!==PS.run)return;PS.t=t;CU.hi=t-.2;const W=f.displayWidth,VH=f.displayHeight,H=+$("nL").value||(VH>=470&&VH<=600?480:VH);
      if(pc.height!==H){pc.height=H;pg.imageSmoothingEnabled=false}
      const x=Math.round(+$("nX").value*W),w=Math.max(4,Math.round(W*22/760));pg.drawImage(f,x,0,w,VH,0,0,22,H);
      pushRows(A,A2,stripeRows(pg.getImageData(0,0,22,H).data,22,H),t,fps,(F,tt)=>C.push(F,tt))},
    (p,T)=>{if(my!==PS.run)return;fps=T.N/T.dur;PS.pct=p;psShow();if(CS.redo&&PS.t>=CS.t)redoSoon()})
  .then(r=>{if(my!==PS.run)return;PS.run=0;if(r.stopped)return;PS.done=true;CU.done=true;psShow();redoSoon();saveCache();try{localStorage.setItem("ivc2:done:"+fname,"1")}catch(e){}
      osdMsg("Escaneo rápido terminado: "+store.list.length+" bloques")})
  .catch(e=>{if(my!==PS.run)return;PS.run=0;PS.err=String(e.message||e);psShow();redoSoon();console.log("escaneo rápido no disponible:",PS.err)})}
function prescanStop(){PRESCAN.stop();PS.run=0;psShow()}
/* ---- consola ---- */
let con=new IVHLE(store.list);const CS={t:-1,snaps:[],live:false,seed:1,inp:[],redo:false};
const isHdr=b=>b.bytes[0]===0xAE||b.bytes[0]===0xB2||b.bytes[0]===0xAD;
function onNewBlock(b){saveCache();drawList();
  if(CS.t<0||b.tgo>CS.t)return;
  if(b.tgo>CS.t-1.5){startBlock(b);return}  // llegó tarde (justo en su cuenta 0)
  // llegó un bloque más viejo que la posición actual (el escaneo rápido todavía iba atrás): las fotos posteriores ya no
  // sirven y la consola se rehace con él, como si hubiera visto la cinta desde el principio
  // (si el escaneo rápido sigue atrás de la reproducción, se espera a que la alcance para rehacer una sola vez)
  CS.snaps=CS.snaps.filter(s=>s.t<b.tgo);CS.redo=true;if(!(PS.run&&PS.t<CS.t))redoSoon()}
function redoSoon(){clearTimeout(redoSoon.t);redoSoon.t=setTimeout(()=>{if(CS.redo&&CS.t>=0){CS.redo=false;rebuild(CS.t)}},300)}
function startBlock(b){const k=b.uid;if(isHdr(b)&&!CS.snaps.find(s=>Math.abs(s.t-b.tgo)<.01)){CS.snaps.push({t:b.tgo-1e-4,j:con.snapshot()});CS.snaps.sort((a,c)=>a.t-c.t)}
  con.start(k);b.ran=1}
/* Las entradas del jugador se anotan con su tiempo; al rehacer el estado (bloque nuevo que llegó atrás, o volver hacia
   atrás en la cinta) se repiten igual, y RND usa una semilla guardada en el estado, así la partida sale idéntica. */
function advance(t,live){CS.live=live;let n=0,k=0;if(!live){let lo=0,hi=CS.inp.length;while(lo<hi){const m=lo+hi>>1;if(CS.inp[m].t<CS.t)lo=m+1;else hi=m}k=lo;
    con.joy=[0,0];for(let i=k-1;i>=0;i--)if(CS.inp[i].j){con.joy=CS.inp[i].j.slice();break}}
  while(CS.t<t&&n++<200000){const t1=CS.t+1/59.94;for(const b of store.list){if(b.tgo>CS.t&&b.tgo<=t1)startBlock(b)}
    if(!live){while(k<CS.inp.length&&CS.inp[k].t<t1){const e=CS.inp[k++];if(e.j)con.joy=e.j.slice();else conBtn(e.b)}}
    const cu=cueAt(t1);con.cue=cu?cu[1]:0;if(cu&&cu[2]&&cu[0]>CS.t-.1)con.s.cueL=cu[1];con.frame();CS.t=t1}}
const conBtn=b=>b<0?con.release(-b):con.press(b); // los botones se anotan al apretar (b) y al soltar (-b)
// D4(n): efecto de sonido de la consola. El tono real no se conoce: aquí es un pitido corto (más agudo con n mayor)
let sfx=null;function beep(n){if(muteAll||!CS.live)return;try{sfx=sfx||new AudioContext();const o=sfx.createOscillator(),gn=sfx.createGain(),t=sfx.currentTime;
  o.type="square";o.frequency.value=330+n*110;gn.gain.setValueAtTime(.08,t);gn.gain.exponentialRampToValueAtTime(.001,t+.12);o.connect(gn).connect(sfx.destination);o.start(t);o.stop(t+.13)}catch(e){}}
function rebuild(t){con=new IVHLE(store.list,CS.seed);con.onSound=beep;con.ops=+$("nOps").value||60;const sn=CS.snaps.filter(s=>s.t<=t).pop();
  if(sn){con.restore(sn.j);CS.t=sn.t}else{CS.t=Math.max(0,(store.list[0]?store.list[0].tgo:t)-0.01);if(CS.t>t)CS.t=t}
  advance(t,false)}
function conSync(t){if(CS.t<0||t<CS.t-0.3||t>CS.t+3){CS.inp=CS.inp.filter(e=>e.t<t);rebuild(t)}  // salto: las entradas "del futuro" ya no pasaron
  const j=[keys.r-keys.l,keys.d-keys.u];if(j[0]!==con.joy[0]||j[1]!==con.joy[1])CS.inp.push({t:CS.t,j});con.joy=j;
  while(btnQ.length){const b=btnQ.shift();CS.inp.push({t:CS.t,b});conBtn(b)}advance(t,true)}
/* ---- entrada ---- */
const keys={u:0,d:0,l:0,r:0};const btnQ=[];const rel=b=>{btnQ.push(-b)};addEventListener("blur",()=>{for(let b=1;b<=5;b++)rel(b)});const btn=b=>{btnQ.push(b);for(const e of [document.querySelector('#bt'+b),document.querySelector('#h'+b)])if(e){e.classList.add('act');setTimeout(()=>e.classList.remove('act'),150)}};
// 5 botones del control: 1-4 + el rojo de acción (5). Z = rojo, X C V B = 1-4, o las teclas 1-5
const BK={KeyZ:5,Enter:5,ControlLeft:5,ControlRight:5,KeyX:1,KeyC:2,KeyV:3,KeyB:4,Digit1:1,Digit2:2,Digit3:3,Digit4:4,Digit5:5,Numpad1:1,Numpad2:2,Numpad3:3,Numpad4:4,Numpad5:5};
const KM={ArrowUp:"u",KeyW:"u",ArrowDown:"d",KeyS:"d",ArrowLeft:"l",KeyA:"l",ArrowRight:"r",KeyD:"r"};
addEventListener("keydown",e=>{if(e.target.tagName==="INPUT"||e.target.tagName==="SELECT"||(typeof FE!=="undefined"&&FE.visible()))return;if(KM[e.code]){keys[KM[e.code]]=1;e.preventDefault()}
  else if(BK[e.code]){if(!e.repeat)btn(BK[e.code]);e.preventDefault()}
  else if(e.code==="Space"){e.preventDefault();play()}else if(e.code==="KeyF")fs();
  else if(e.code==="Comma"||e.code==="Period"){v.pause();v.currentTime=Math.max(0,v.currentTime+(e.code==="Comma"?-1:1)/59.94)}});
addEventListener("keyup",e=>{if(KM[e.code])keys[KM[e.code]]=0;else if(BK[e.code])rel(BK[e.code])});
$("scr").addEventListener("pointerdown",e=>{if(v.src&&!v.paused)btn(5)});["pointerup","pointercancel"].forEach(x=>$("scr").addEventListener(x,()=>{if(v.src)rel(5)}));
(()=>{const dp=$("dp"),ids={};const upd=()=>{keys.u=keys.d=keys.l=keys.r=0;const r=dp.getBoundingClientRect();
  Object.values(ids).forEach(p=>{const x=p.x-r.left-r.width/2,y=p.y-r.top-r.height/2;if(Math.hypot(x,y)<12)return;if(Math.abs(x)>Math.abs(y)*.5)x<0?keys.l=1:keys.r=1;if(Math.abs(y)>Math.abs(x)*.5)y<0?keys.u=1:keys.d=1});
  ["u","d","l","r"].forEach(k=>dp.querySelector("."+k).classList.toggle("act",!!keys[k]))};
  dp.onpointerdown=e=>{e.preventDefault();dp.setPointerCapture(e.pointerId);ids[e.pointerId]={x:e.clientX,y:e.clientY};upd()};
  dp.onpointermove=e=>{if(ids[e.pointerId]){ids[e.pointerId]={x:e.clientX,y:e.clientY};upd()}};
  dp.onpointerup=dp.onpointercancel=e=>{delete ids[e.pointerId];upd()};
  for(let b=1;b<=5;b++){const f=$("bt"+b);f.onpointerdown=e=>{e.preventDefault();try{f.setPointerCapture(e.pointerId)}catch(_){}btn(b)};f.onpointerup=f.onpointercancel=()=>rel(b)}})();
function pad(){} // los controles externos van por PAD (gamepad.js) y el menú (frontend.js)
/* ---- video / UI ---- */
function osdMsg(s){$("osd").textContent=s;clearTimeout(osdMsg.t);osdMsg.t=setTimeout(()=>$("osd").textContent="",4000)}
/* openURL(dirección, nombre para la caché, archivo, sinFranja): sinFranja = el video viene de otro sitio que no deja leer sus
   pixeles (Archive.org directo): se usa el índice guardado y no se toca la franja */
function openURL(u,name,file,blind){prescanStop();v.src=u;fname=name||u;scanOK=!blind;cueReset();sc=document.createElement("canvas");sg=sc.getContext("2d",{willReadFrequently:true});$("drop").style.display="none";asm.gap();CS.t=-1;CS.snaps=[];CS.inp=[];CS.seed=(Math.random()*4294967296)>>>0||1;store.list.length=0;loadCache();drawList();
  DDA.close();$("dda").hidden=true;(blind?Promise.resolve(false):DDA.open(file||u)).then(ok=>{if(!ok)return;fillTracks();DDA.resume();applyAudio();
    osdMsg("Audio "+DDA.state.tracks.map(t=>t.codec.toUpperCase()).join(", ")+": se decodifica en la página (A = pista "+(DDA.state.sel[0]+1)+", B = pista "+(DDA.state.sel[1]+1||"—")+")")});
  PS.src=blind?null:file||u;PS.done=false;try{PS.done=localStorage.getItem("ivc2:done:"+fname)==="1"&&store.list.length>0}catch(e){}psShow();setTimeout(prescan,800);
  v.play().catch(()=>{})}
$("bOpen").onclick=()=>$("fv").click();$("fv").onchange=e=>{const f=e.target.files[0];if(f)openURL(URL.createObjectURL(f),f.name+"|"+f.size,f)};
$("scr").ondragover=e=>e.preventDefault();$("scr").ondrop=e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f&&f.type.startsWith("video"))openURL(URL.createObjectURL(f),f.name+"|"+f.size,f);else if(f)impFile(f)};
function play(){if(!v.src)return $("fv").click();if(aud.on&&aud.ctx)aud.ctx.resume();DDA.resume();v.paused?v.play():v.pause()}
$("bP").onclick=play;v.onplay=()=>$("bP").textContent="❚❚";v.onpause=()=>$("bP").textContent="▶";
v.onseeking=()=>{asm.gap();asm2.gap()};
$("seek").oninput=e=>{if(v.duration)v.currentTime=e.target.value/1000*v.duration};
const fmt=t=>(t/60|0)+":"+String((t%60)|0).padStart(2,"0");
$("bA").onclick=e=>{muteAll=!muteAll;e.target.classList.toggle("on",!muteAll);applyAudio()};
$("bB").onclick=e=>{aud.on=!aud.on;e.target.classList.toggle("on",aud.on);if(aud.on&&!aud.ctx){aud.ctx=new AudioContext();aud.gain=aud.ctx.createGain();aud.gain.gain.value=.8;aud.gain.connect(aud.ctx.destination)}if(aud.ctx)aud.ctx.resume()};
$("bRaw").onclick=e=>{raw=!raw;e.target.classList.toggle("on",raw);layout()};
$("bI").onclick=e=>{const i=$("info");i.hidden=!i.hidden;e.target.classList.toggle("on",!i.hidden);drawList()};
// pantalla completa: la imagen sola (4:3) y, en táctil, los controles encima; si el navegador no tiene la API (iPhone) queda el modo CSS
if(matchMedia("(pointer:coarse)").matches||"ontouchstart" in window)document.documentElement.classList.add("touch");
const isFs=()=>$("app").classList.contains("fs");
function setFs(on){$("app").classList.toggle("fs",on);document.documentElement.classList.toggle("fsbody",on)}
function fs(){const a=$("app");
  if(isFs()){setFs(false);if(document.fullscreenElement||document.webkitFullscreenElement)(document.exitFullscreen||document.webkitExitFullscreen).call(document);return}
  setFs(true);realFs()}
// pantalla completa del navegador para toda la página (el menú y el juego viven dentro); sin un toque o tecla reciente el navegador la niega
function realFs(){const d=document.documentElement,r=d.requestFullscreen||d.webkitRequestFullscreen;
  if(!(document.fullscreenElement||document.webkitFullscreenElement)&&r){try{const p=r.call(d,{navigationUI:"hide"});if(p&&p.catch)p.catch(()=>{})}catch(e){}}
  if(screen.orientation&&screen.orientation.lock)screen.orientation.lock("landscape").catch(()=>{})}
const fsChange=()=>{if(!(document.fullscreenElement||document.webkitFullscreenElement)&&isFs()){if(typeof FE!=="undefined"&&FE.launched())FE.show();else setFs(false)}};
document.addEventListener("fullscreenchange",fsChange);document.addEventListener("webkitfullscreenchange",fsChange);
addEventListener("keydown",e=>{if(e.code==="Escape"&&isFs()&&!(typeof FE!=="undefined"&&FE.visible())){if(typeof FE!=="undefined"&&FE.launched())FE.show();else setFs(false)}});
$("bX").onclick=e=>{e.stopPropagation();fs()};
$("bF").onclick=fs;
$("nOps").onchange=()=>{CS.snaps=[];CS.t=-1};
/* ---- índice de bloques: caché local, importar / exportar (mismo formato que ivtape / tape_blocks.json) ---- */
const b64=u=>{let s="";for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const exp=()=>store.list.map(b=>({blk:b.blk,id:b.id,pages:b.pages,tgo:+b.tgo.toFixed(3),t0:+(b.t0||0).toFixed(3),per:b.per,copies:b.copies,len:b.len,data:b64(b.bytes)}));
const withCues=a=>{if(a.length&&CU.done&&CU.full)a[0].cues=CU.full;return a}; // las marcas viajan en el primer bloque, así los índices viejos siguen sirviendo
function imp(arr){let n=0;if(arr[0]&&arr[0].cues){CU.full=arr[0].cues;CU.done=true}arr.forEach(e=>{const by=unb64(e.data);if(store.add({blk:e.blk,id:e.id,pages:e.pages,len:by.length,bytes:by,tgo:e.tgo,t0:e.t0||e.tgo,per:e.per||0}))n++});
  CS.snaps=[];CS.t=-1;saveCache();drawList();osdMsg(n+" bloques importados")}
function impFile(f){f.text().then(t=>imp(JSON.parse(t))).catch(()=>osdMsg("Índice no válido"))}
$("bImp").onclick=()=>$("fj").click();$("fj").onchange=e=>{if(e.target.files[0])impFile(e.target.files[0])};
let DL=null;try{if(window.claude&&claude.use)claude.use("downloads").then(d=>DL=d).catch(()=>{})}catch(e){}
$("bExp").onclick=async()=>{const txt=JSON.stringify(withCues(exp())),fn="indice_bloques_iv.json";
  if(DL){try{await DL.save({filename:fn,data:txt})}catch(e){osdMsg("No se guardó el índice")}return}
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([txt],{type:"application/json"}));a.download=fn;a.click()};
$("bClr").onclick=()=>{try{localStorage.removeItem("ivc2:"+fname);localStorage.removeItem("ivc2:done:"+fname)}catch(e){}store.list.length=0;cueReset();CS.snaps=[];CS.t=-1;PS.done=false;drawList();prescan()};
$("cPre").onchange=e=>{if(e.target.checked)prescan();else prescanStop()};
function saveCache(){try{localStorage.setItem("ivc2:"+fname,JSON.stringify(withCues(exp())))}catch(e){}}
function loadCache(){try{const j=localStorage.getItem("ivc2:"+fname);if(j){imp(JSON.parse(j));osdMsg(store.list.length+" bloques de la caché")}}catch(e){}}
function drawList(){if($("info").hidden)return;$("lst").innerHTML="<table><tr><td>#</td><td>cuenta 0</td><td>blq</td><td>id</td><td>bytes</td><td>copias</td><td></td></tr>"+
  store.list.map((b,i)=>`<tr class="${b.ran?"ran":""}"><td>${i}</td><td>${fmt(b.tgo)}.${String(Math.round(b.tgo%1*100)).padStart(2,"0")}</td><td>${b.blk}</td><td>${b.id}</td><td>${b.len}</td><td>${b.copies}</td><td>${isHdr(b)?"programa":"tarea"}</td></tr>`).join("")+"</table>"}
/* ---- pistas de audio A/B: el guion elige cuál se oye con D0 (Sesame Street ramifica las respuestas así) ---- */
const ab=new Audio();ab.preload="auto";let abOK=false,muteAll=false,lastAud=-1;
const trkName=t=>["—","A","B","A+B"][t&3];
function applyAudio(){const tr=con.s.aud&3;let usedTracks=false;$("trk").textContent=trkName(tr);
  if(DDA.state.on){v.muted=true;ab.muted=true;DDA.setMix(tr,muteAll);return}
  if(v.audioTracks&&v.audioTracks.length>1){for(let i=0;i<v.audioTracks.length;i++)v.audioTracks[i].enabled=(i===0&&(tr&1))||(i===1&&(tr&2));usedTracks=true}
  v.muted=muteAll||!tr||(!usedTracks&&abOK&&!(tr&1));ab.muted=muteAll||!abOK||!(tr&2)||usedTracks}
function syncAB(){if(!abOK)return;if(v.paused!==ab.paused){v.paused?ab.pause():ab.play().catch(()=>{})}
  if(Math.abs(ab.currentTime-v.currentTime)>0.15)ab.currentTime=v.currentTime}
$("fb").onchange=e=>{const f=e.target.files[0];if(!f)return;ab.src=URL.createObjectURL(f);abOK=true;osdMsg("Pista B cargada: "+f.name);applyAudio()};
$("bLB").onclick=()=>$("fb").click();
/* ---- bucle de pantalla ---- */
let lastList=0;
(function loop(){pad();
  DDA.tick(v);if(DDA.state.on&&!v.paused&&DDA.state.ac&&DDA.state.ac.state!=="running"&&!muteAll&&performance.now()-(loop.hint||0)>4000){loop.hint=performance.now();osdMsg("Toca la pantalla o pulsa una tecla para activar el sonido")}
  if(v.src&&v.readyState>=2){conSync(v.currentTime);tmsRender(img,con.s.vram,con.s.disp,$("cLim").checked);g.putImageData(img,0,0);if(con.s.aud!==lastAud){lastAud=con.s.aud;applyAudio()}syncAB()}
  if(v.duration){$("seek").value=v.currentTime/v.duration*1000;$("tm").textContent=fmt(v.currentTime)+"/"+fmt(v.duration)}
  if(!$("info").hidden){const s=asm.stats;$("st").textContent=`campos ${s.fields} · con datos ${s.data} · cabeceras ${s.hdr} · copias OK ${s.ok} / rotas ${s.bad} · bloques ${store.list.length} · ${fpsEst.toFixed(1)} cuadros/s · tareas ${con.s.tasks.map(t=>"#"+store.list.findIndex(b=>b.uid===t.k)).join(" ")} · v01=${con.s.v[1]} v03=${con.s.v[3]}`;
    if(performance.now()-lastList>1000){lastList=performance.now();drawList()}}
  requestAnimationFrame(loop)})();
/* ---- audio AC-3 / E-AC-3 (ddaudio.js) ---- */
function fillTracks(){const S=DDA.state,o=(sel,none)=>(none?'<option value="-1">ninguna</option>':"")+S.tracks.map((t,i)=>'<option value="'+i+'"'+(DDA.decodable(t.codec)?"":" disabled")+'>'+DDA.label(t,i)+'</option>').join("");
  $("sA").innerHTML=o(0,false);$("sB").innerHTML=o(1,true);$("sA").value=S.sel[0];$("sB").value=S.sel[1];$("dda").hidden=!S.on}
$("sA").onchange=$("sB").onchange=()=>{DDA.setSel(+$("sA").value,+$("sB").value);applyAudio()};
(()=>{let f=1.03;try{const x=localStorage.getItem("ivc:pitchB");if(x)f=+x}catch(e){}
  const show=()=>$("pBv").textContent=(f>=1?"+":"")+((f-1)*100).toFixed(1)+" %";$("pB").value=f;DDA.state.pitchB=f;show();
  $("pB").oninput=e=>{f=+e.target.value;show();DDA.setPitch(f);try{localStorage.setItem("ivc:pitchB",String(f))}catch(e){}}})();
["pointerdown","keydown","touchend"].forEach(ev=>addEventListener(ev,()=>DDA.resume(),{capture:true}));
/* ---- carcasa del televisor y control dibujado: los botones de colores y la perilla se pueden tocar ---- */
(()=>{let sk=innerWidth>=700;try{const x=localStorage.getItem("ivc:skin");if(x!==null)sk=x==="1"}catch(e){}
  const set=on=>{$("app").classList.toggle("noskin",!on);$("bSkin").classList.toggle("on",on);try{localStorage.setItem("ivc:skin",on?"1":"0")}catch(e){}};set(sk);
  $("bSkin").onclick=()=>set($("app").classList.contains("noskin"));
  for(let b=1;b<=5;b++){const h=$("h"+b);h.onpointerdown=e=>{e.preventDefault();DDA.resume();try{h.setPointerCapture(e.pointerId)}catch(_){}btn(b)};h.onpointerup=h.onpointercancel=()=>rel(b)}
  $("hKey").onpointerdown=e=>{e.preventDefault();play()};
  const k=$("hKnob");let pid=null;const dir=e=>{const r=k.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
      keys.u=keys.d=keys.l=keys.r=0;if(Math.hypot(x,y)>.12){if(Math.abs(x)>Math.abs(y)*.5)x<0?keys.l=1:keys.r=1;if(Math.abs(y)>Math.abs(x)*.5)y<0?keys.u=1:keys.d=1}};
  k.onpointerdown=e=>{e.preventDefault();pid=e.pointerId;k.setPointerCapture(pid);k.classList.add("act");dir(e)};
  k.onpointermove=e=>{if(e.pointerId===pid)dir(e)};
  k.onpointerup=k.onpointercancel=e=>{if(e.pointerId!==pid)return;pid=null;k.classList.remove("act");keys.u=keys.d=keys.l=keys.r=0}})();
/* ---- descargas: driver HLE de MAME y manual (en el zip están en descargas/) ---- */
function zipStore(files){const crcT=new Uint32Array(256).map((_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^c>>>1:c>>>1;return c>>>0});
  const crc=b=>{let c=~0;for(const x of b)c=crcT[(c^x)&255]^c>>>8;return~c>>>0},enc=new TextEncoder(),parts=[],cen=[];let off=0;
  const le=(n,w)=>{const a=new Uint8Array(w);for(let i=0;i<w;i++)a[i]=n>>>8*i&255;return a};
  for(const f of files){const nm=enc.encode(f.name),d=f.data,c=crc(d);
    const h=[le(0x04034b50,4),le(20,2),le(0x800,2),le(0,2),le(0,4),le(c,4),le(d.length,4),le(d.length,4),le(nm.length,2),le(0,2),nm];
    cen.push([le(0x02014b50,4),le(20,2),le(20,2),le(0x800,2),le(0,2),le(0,4),le(c,4),le(d.length,4),le(d.length,4),le(nm.length,2),le(0,2),le(0,2),le(0,2),le(0,2),le(0,4),le(off,4),nm]);
    for(const x of h){parts.push(x);off+=x.length}parts.push(d);off+=d.length}
  let cs=0;const co=off;for(const c of cen)for(const x of c){parts.push(x);cs+=x.length}
  parts.push(le(0x06054b50,4),le(0,2),le(0,2),le(files.length,2),le(files.length,2),le(cs,4),le(co,4),le(0,2));return new Blob(parts,{type:"application/zip"})}
async function download(kind){const PDF="descargas/Secretos_de_View-Master_Interactive_Vision_decodificados.pdf";
  if(DL){try{if(kind==="pdf"){const b=await (await fetch(PDF)).blob();await DL.save({filename:"Secretos_de_View-Master_Interactive_Vision_decodificados.pdf",data:b})}
      else{const get=async n=>{let r=await fetch("descargas/"+n);if(!r.ok)r=await fetch("descargas/"+n+".txt");if(!r.ok)throw new Error(n);return new Uint8Array(await r.arrayBuffer())};  // en la página publicada van como .txt
        await DL.save({filename:"ivision_hle_mame.zip",data:zipStore([{name:"ivision.cpp",data:await get("ivision.cpp")},{name:"ivision_mame.patch",data:await get("ivision_mame.patch")}])})}}
    catch(e){if(!e||e.code!=="declined")osdMsg("No se pudo descargar ("+((e&&e.code)||e)+")")}return}
  const a=document.createElement("a");a.href=kind==="pdf"?PDF:"descargas/ivision.cpp";a.download=kind==="pdf"?"Secretos_de_View-Master_Interactive_Vision_decodificados.pdf":"ivision.cpp";a.target="_blank";document.body.appendChild(a);a.click();a.remove()}
$("dCpp").onclick=()=>download("cpp");$("dPdf").onclick=()=>download("pdf");
const q=new URLSearchParams(location.search).get("v");if(q){openURL(q,q)} // sin ?v= se abre el menú de cintas (frontend.js)

