// ===== 7. Aplicación =====
const $=i=>document.getElementById(i),V=$('v'),fx=$('fx').getContext('2d');
$('bez').src=ASSETS.bezel;const segImg=new Image;segImg.src=ASSETS.seg;
const TT=[6,7,8,9,10,11];
const NAME={1:'Barney',3:'Arthur',4:'D.W.',6:'Teletubbies'};
const DOLL={1:{x:1487,on:1,lv:0,mt:[4,3,3],tg:[4,3,3],link:-9,box:[1405,690,1555,1070]},4:{x:1643,on:1,lv:0,mt:[4,3,3],tg:[4,3,3],link:-9,box:[1556,670,1733,1070]},
  3:{x:1818,on:1,lv:0,mt:[4,3,3],tg:[4,3,3],link:-9,box:[1734,685,1905,1070]},6:{x:256,on:1,lv:0,link:-9,code:null,hit:-9,box:[0,620,520,1070]}};
const S={live:false,sess:0,hold:false,mode:null,tapes:[],cur:-1,view:0,demoT:0,play:false,pf:null,dt:[],lastMt:-1,lastPf:0};
let rd=new StripReader,pk=new Packets,ph=new Phrases;
const now=()=>performance.now()/1000,mm=t=>{t=Math.max(0,t|0);return String(t/60|0).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
const say=(t)=>{$('msg').textContent=t||'';$('msg').hidden=!t};
const T=()=>S.mode==='demo'?S.demoT:V.currentTime,tape=()=>S.tapes[S.cur];

// ---- audio ----
let AC,gD,ehoh,chain={},live=[];
function audio(){if(!AC){AC=new(window.AudioContext||window.webkitAudioContext);
    const hp=new BiquadFilterNode(AC,{type:'highpass',frequency:180}),lp=new BiquadFilterNode(AC,{type:'lowpass',frequency:4300,Q:.5}),cm=new DynamicsCompressorNode(AC,{threshold:-9,ratio:5,attack:.003,release:.09});
    gD=new GainNode(AC,{gain:+$('vd').value});hp.connect(lp).connect(cm).connect(gD).connect(AC.destination);gD.input=hp;
    fetch(ASSETS.ehoh).then(r=>r.arrayBuffer()).catch(()=>Uint8Array.from(atob(ASSETS.ehoh.split(',')[1]),c=>c.charCodeAt(0)).buffer).then(b=>AC.decodeAudioData(b)).then(b=>ehoh=b)}
  if(AC.state==='suspended')AC.resume();return AC}
function track(n,g){live.push(n);n.g=g;n.onended=()=>{const i=live.indexOf(n);if(i>=0)live.splice(i,1)}}
function hush(){for(const n of live.splice(0))try{n.stop()}catch(e){}chain={};for(const g in DOLL)DOLL[g].lv=0}
// sube de 10 kHz a la frecuencia del navegador con curva cúbica y memoria entre tramas, para que no haya chasquidos
class Up{constructor(sr){this.r=sr/RATE;this.h=[0,0,0]}
  run(x){const n=Math.round(x.length*this.r),o=new Float32Array(n),s=[...this.h,...x];for(let i=0;i<n;i++){const p=i/this.r,k=p|0,f=p-k,a=s[k],b=s[k+1],c=s[k+2],d=s[k+3]??c;
      o[i]=.42*(b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a))))}this.h=s.slice(-3);return o}}
function voiceFrame(g,fr){const D=DOLL[g];if(!D||!D.on||!AC)return;let c=chain[g];const t=AC.currentTime;
  if(!c||t>c.next+.2)c=chain[g]={syn:new Synth,up:new Up(AC.sampleRate),next:t+.09};
  if(c.next<t+.008)c.next=t+.05;
  const x=c.up.run(c.syn.render(unpackFrame(fr))),b=AC.createBuffer(1,x.length,AC.sampleRate);b.copyToChannel(x,0);
  const n=AC.createBufferSource();n.buffer=b;n.connect(gD.input);n.start(c.next);track(n,g);level(g,x,c.next);c.next+=b.duration}
function level(g,x,at){let s=0;for(const v of x)s+=v*v;const l=Math.min(1,Math.sqrt(s/x.length)*4.5);(DOLL[g].q||=[]).push([at,l])}
// toca las frases de la lista según el reloj del video, trama por trama, aunque la frase todavía se esté leyendo
function pump(L,vt){const t=AC.currentTime;for(const p of L){if(p.t>vt+.12)break;if(!p.fr.length)continue;
    if(p._s!==S.sess){p._s=S.sess;p._k=Math.max(0,Math.floor((vt-p.t)/.02));if(p._k>=p.fr.length&&!p.open){p._k=1e9;continue}p._at=t+Math.max(.01,p.t+p._k*.02-vt);p._y=new Synth;p._u=new Up(AC.sampleRate);if(p._k<5)note(p.t,`${gname(p.genus)}  habla`)}
    const D=DOLL[p.genus];while(p._k<p.fr.length&&p._at<t+.25){if(p._at<t+.004)p._at=t+.02;const x=p._u.run(p._y.render(unpackFrame(p.fr[p._k++])));
      if(D&&D.on){const b=AC.createBuffer(1,x.length,AC.sampleRate);b.copyToChannel(x,0);const n=AC.createBufferSource();n.buffer=b;n.connect(gD.input);n.start(p._at);track(n,p.genus);level(p.genus,x,p._at)}p._at+=x.length/AC.sampleRate}}}
function playPhrase(p,off=0){const D=DOLL[p.genus];if(!D||!D.on)return;const A=audio();
  if(!p.pcm){const s=new Up(A.sampleRate).run(speak(p.fr));p.pcm=A.createBuffer(1,s.length,A.sampleRate);p.pcm.copyToChannel(s,0)}
  const n=A.createBufferSource();n.buffer=p.pcm;n.connect(gD.input);const at=A.currentTime+Math.max(0,-off);n.start(at,Math.max(0,off));track(n,p.genus);
  const x=p.pcm.getChannelData(0),w=A.sampleRate*.02|0;for(let i=Math.max(0,off*A.sampleRate|0);i+w<x.length;i+=w)level(p.genus,x.subarray(i,i+w),A.currentTime+(i/A.sampleRate-off))}
function rom(ix){const D=DOLL[6];D.code=ix;D.hit=now();if(!D.on||!AC||!ehoh)return;const n=AC.createBufferSource();n.buffer=ehoh;n.connect(gD);n.start();track(n,6)}
const quit=()=>S.mode&&(S.mode==='demo'?S.play:!V.paused);

// ---- mensajes ----
const hex=b=>b.map(x=>x.toString(16).padStart(2,'0').toUpperCase()).join(' ');
const gname=g=>TT.includes(g)?'Teletubbies':NAME[g]||'personaje '+g;let logN=[];
function note(t,s){logN.push(`${mm(t)}.${String(Math.floor(t%1*100)).padStart(2,'0')}  ${s}`);if(logN.length>160)logN.splice(0,60);logDirty=true}let logDirty=false;
function doMove(m){const D=DOLL[m.genus];if(D&&D.mt&&m.axis)D.tg[m.axis-1]=m.val}
function handle(m,t){const sc=tape()?.scan;
  if(m.type==='link'){const D=DOLL[TT.includes(m.genus)?6:m.genus];if(D)D.link=now();return}
  if(m.type==='unlink')return;
  if(m.type==='move'){doMove(m);if(m.axis)note(t,`${gname(m.genus)}  ${['','cabeza','brazo izq.','brazo der.'][m.axis]} ${m.val}   [${hex(m.b)}]`)}
  else if(m.type==='rom'){note(t,`Teletubbies  sonido ${m.index}   [${hex(m.b)}]`);rom(m.index);if(!sc)addRom(m,t)}
  else if(m.type==='voice'){if(!sc){voiceFrame(m.genus,m.frame);const o=ph.add({...m,t});if(ph.fresh===o&&o.fr.length===1){note(t,`${gname(m.genus)}  empieza a hablar`)}}}
  else note(t,'otro  ['+hex(m.b)+']')}
const near=(L,t,g)=>L.some(p=>p.genus===g&&Math.abs(p.t-t)<.35);
function addRom(m,t){const L=lst();if(!near(L,t,6)){L.push({t,genus:6,rom:m.index,fr:[]});L.sort((a,b)=>a.t-b.t);render()}}
function lst(){return S.mode==='demo'?(S.dl||=[]):tape()?.scan||(tape()?(tape().seen||=[]):[])}
function collect(t){ph.tick(t);if(!ph.done.length)return;const L=lst();for(const p of ph.done.splice(0))if(p.fr.length>4&&!near(L,p.t,p.genus))L.push(p);L.sort((a,b)=>a.t-b.t);render()}
function resetSignal(keep){hush();S.sess++;if(!keep){rd=new StripReader;pk=new Packets}else{rd.seq=-1;rd.last='';pk.cur=null}ph=new Phrases;for(const g of[1,3,4])DOLL[g].tg=[4,3,3];S.fired=null}

// ---- lectura de la franja en vivo ----
const W0=SW,sc=document.createElement('canvas');sc.width=W0;sc.height=480;const sx=sc.getContext('2d',{willReadFrequently:true});
let gray=new Uint8Array(W0*480);
function toGray(d){for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=(d[j]*77+d[j+1]*150+d[j+2]*29)>>8;return gray}
function feed(g,t,pf){const k0=pk.ok,b0=pk.bad,f=rd.frame(g,W0,480,pf);f.forEach((q,i)=>{if(q.gap)ph.gap(q.gap);for(const m of pk.push(q.W,t+i/59.94))handle(m,m.t)});rd.judge(pk.ok-k0,pk.bad-b0);if(f.length)S.sig=now();collect(t)}
function onFrame(_,m){V.requestVideoFrameCallback(onFrame);if(S.mode!=='tape'||V.paused&&!S.step||!V.videoWidth)return;
  const mt=m.mediaTime,n=m.presentedFrames-S.lastPf;if(S.lastMt>=0&&n>0&&mt>S.lastMt&&mt-S.lastMt<.5){S.dt.push((mt-S.lastMt)/n);if(S.dt.length>40)S.dt.shift();
    if(S.dt.length>=8){const q=[...S.dt].sort((a,b)=>a-b)[S.dt.length>>1],pf=q<.023;if(pf!==S.pf&&!tape().fps){S.pf=pf;if(S.live)rd=new StripReader}}
    if(n>1)S.skip=(S.skip||0)+n-1}
  S.lastMt=mt;S.lastPf=m.presentedFrames;if(S.pf===null&&S.live)return;
  try{const nat=V.videoHeight===480&&V.videoWidth<=720;sx.drawImage(V,0,0,nat?W0:W0*V.videoWidth/640,V.videoHeight,0,0,W0,480);toGray(sx.getImageData(0,0,W0,480).data);if(S.live)feed(gray,mt,S.pf);else watch(gray)}catch(e){say('El navegador no deja leer este video. Descárgalo y ábrelo como archivo.');}}
if(V.requestVideoFrameCallback)V.requestVideoFrameCallback(onFrame);else say('Este navegador no permite leer cuadro por cuadro. Usa Chrome, Edge, Safari o Firefox reciente.');

// ---- señal de prueba ----
let demoF=null;const cx=$('card').getContext('2d',{willReadFrequently:true});
function card(t){const c=cx,cols=['#c4c4c4','#c4c400','#00c4c4','#00c400','#c400c4','#c40000','#0000c4'];c.fillStyle='#101010';c.fillRect(0,0,640,480);cols.forEach((k,i)=>{c.fillStyle=k;c.fillRect(16+i*89.2,0,90,300)});
  c.fillStyle='#000';c.fillRect(0,0,16,440);c.fillRect(16,300,624,180);c.fillStyle='#fff';c.textAlign='center';c.font='600 34px system-ui,sans-serif';c.fillText('Señal de prueba',328,358);
  c.font='22px system-ui,sans-serif';const w=t<1?'Conectando…':t<3?'Canal 1':t<4?'':t<6?'Canal 2':t<7?'':t<9?'Canal 3':t>10&&t<12?'Canal 4: sonido guardado':'';c.fillText(w,328,398);c.fillStyle='#777';c.font='16px system-ui,sans-serif';c.fillText('a  e  i  o  u',328,430)}
function demoStep(dt){if(!S.play)return;const a=Math.floor(S.demoT*59.94);S.demoT+=dt;const b=Math.min(Math.floor(S.demoT*59.94),demoF.length);
  for(let f=a;f<b;f++){const B=demoF[f],o=7+f%2;gray.fill(10);for(let i=0;i<LINES;i++)if(B[i])gray.fill(185,(o+2*i)*W0,(o+2*i)*W0+11);feed(gray,f/59.94,true)}
  card(S.demoT);cx.fillStyle='#ddd';const B=demoF[Math.min(b,demoF.length-1)];for(let i=0;i<LINES;i++)if(B[i])cx.fillRect(0,7+2*i,11,2);
  if(b>=demoF.length){S.play=false;S.demoT=0;ui()}}
function startDemo(){audio();halt();S.hold=false;S.live=false;V.pause();demoF||=buildDemo();S.mode='demo';S.demoT=0;S.play=true;S.dl=[];resetSignal();$('hint').hidden=true;$('card').hidden=false;V.style.visibility='hidden';render();ui()}

// ---- cintas ----
async function addFiles(fs){const js=[...fs].filter(f=>/\.json$/i.test(f.name)),vs=[...fs].filter(f=>!/\.json$/i.test(f.name));
  for(const f of vs)S.tapes.push({file:f,name:f.name,url:URL.createObjectURL(f)});
  if(vs.length)load(S.tapes.length-vs.length);
  for(const f of js)try{const j=JSON.parse(await f.text());if(j.formato!=='actimates-sim')throw 0;const t=S.tapes.find(t=>t.name===j.cinta)||tape();if(!t){say('Inserta primero la cinta “'+j.cinta+'” y luego su archivo de datos.');continue}
      t.scan=j.frases.map(p=>({...p,fr:p.fr.map(h=>h?h.match(/../g).map(x=>parseInt(x,16)):[])}));t.moves=j.movimientos||[];say('');render();ui()}catch(e){say('Ese JSON no es de este simulador.')}}
function load(i,at,quiet){S.cur=i;S.mode='tape';S.play=false;S.pf=null;S.dt=[];S.lastMt=-1;const t=tape();if(t.fps)S.pf=t.fps>45;resetSignal();say('');V.src=t.url;V.style.visibility='';$('card').hidden=true;$('hint').hidden=true;
  const s=$('tapes');s.innerHTML='';S.tapes.forEach((q,k)=>s.add(new Option(`${k+1}. ${q.name}`,k)));s.value=i;s.hidden=S.tapes.length<2;if(at)V.currentTime=at;audio();S.want=!quiet;setup(t).then(()=>{if(S.cur===i&&!quiet)V.play().catch(()=>{})});guide();render();ui()}
V.onerror=()=>{if(S.mode==='tape')say('El navegador no puede abrir este video. Conviértelo a MP4 (H.264) sin recortar el borde izquierdo ni cambiar la altura.')};
V.onseeking=()=>{resetSignal(true);S.lastMt=-1;if(!S.live&&S.mode==='tape')reach(true)};V.onpause=()=>{if(!S.hold)hush();S.sess++;ui()};V.onplay=()=>{S.lastMt=-1;S.sess++;ui()};V.onloadedmetadata=ui;
V.onended=()=>{if(S.cur+1<S.tapes.length)load(S.cur+1)};
function toggle(){audio();if(S.hold){S.hold=false;S.want=false;ui();return}if(S.mode==='demo'){S.play=!S.play;if(S.play&&S.demoT===0)resetSignal();if(!S.play)hush();ui()}else if(S.mode){S.want=V.paused;V.paused?V.play():V.pause()}}
// ---- lectura adelantada en tiempo real ----
let AH=null;const nap=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(t){halt();S.live=false;rd=new StripReader;if(t.src===undefined){t.src=null;
    if(t.mpg)t.src=new MpgSource(t.mpg,t.len);else try{const s=new Mp4Source(t.net||t.file);await s.open();t.src=s;t.xm=s.m.w>640&&s.m.w<=720&&s.m.h===480?15:9}catch(e){t.why=e.message||String(e)}}
  if(tape()!==t)return;S.live=!t.src;rd.xmax=t.mpg?15:t.xm||9;if(!S.live)reach(true)}
function halt(){if(AH){AH.dead=true;AH.src.stop();AH=null}}
// en una cinta en línea sólo se baja el original cuando el programa trae código
function needed(){const t=tape();if(!t.mpg)return true;const v=V.currentTime;if(t.guide&&t.guide.some(g=>v>g[0]-12&&v<g[1]+5))return true;return S.see>.45}
function reach(fresh){const t=tape();if(!t||!t.src)return;if(!needed()){halt();return}if(AH&&!fresh)return;halt();const me=AH={src:t.src,dead:false,ph:new Phrases,ev:[],pk:new Packets,L:[],t0:V.currentTime,err:null};
  const R=rd;R.seq=-1;R.last='';t.src.at=V.currentTime;const ring=[];if(t.net&&(S.want||!V.paused)){S.hold=true;S.holdT=now();V.pause();ui()}
  const eat=(fs,z)=>fs.forEach((q,i)=>{if(q.gap)me.ph.gap(q.gap);for(const m of me.pk.push(q.W,z+i/59.94)){if(m.type==='voice'){if(!t.scan){const o=me.ph.add(m);if(!o.open){o.open=true;me.L.push(o)}}}else me.ev.push(m)}});
  const emit=(g,z,pf)=>{if(me.dead)return;if(t.src===me.src&&me===AH){if(z>me.t0+.5&&!me.go)me.go=true;gray.set(g)}
    const l0=R.locks,k0=me.pk.ok;let fs=R.frame(g,SW,480,pf);if(R.locks!==l0&&ring.length){R.seq=-1;R.last='';me.pk.cur=null;for(const[a,u]of ring)eat(R.frame(a,SW,480,pf),u);R.last='';fs=R.frame(g,SW,480,pf)}
    const b0=me.pk.bad;eat(fs,z);R.judge(me.pk.ok-k0,me.pk.bad-b0);if(R.lock&&me.pk.ok>k0)ring.length=0;else{ring.push([g.slice(),z]);if(ring.length>150)ring.shift()}
    me.ph.tick(z);for(const o of me.ph.done.splice(0))o.open=false;pk=me.pk};
  const wait=async at=>{while(!me.dead&&at()-V.currentTime>LEAD)await nap(50)};
  t.src.run(V.currentTime,emit,wait).then(()=>{if(!me.dead){for(const o of me.ph.flush())o.open=false;me.end=true}}).catch(e=>{if(me.dead||e.name==='AbortError')return;me.err=e;S.hold=false;say('Se cortó la lectura de la franja: '+(e.message||e));if(AH===me){AH=null;if(!t.mpg)S.live=true}if(S.want)V.play()})}
const lead=()=>AH?AH.src.at-V.currentTime:0;
function ahead(){const t=tape();if(S.mode!=='tape'||S.live||!t||V.seeking)return;
  if(tick%30===0&&(!V.paused||S.hold)){const n=needed();if(n&&!AH&&!AH?.end)reach(true);else if(!n&&AH&&t.mpg)halt()}
  if(S.hold){if(!AH||AH.end||lead()>1.2||now()-S.holdT>20){S.hold=false;if(S.want)V.play().catch(()=>{})}return}
  if(!AH)return;if(!V.paused&&t.net&&!AH.end&&lead()<.15&&now()-S.holdT>2){S.hold=true;S.holdT=now();V.pause();return}
  if(V.paused)return;const v=V.currentTime;AH.ev.sort((a,b)=>a.t-b.t);while(AH.ev.length&&AH.ev[0].t<=v){const m=AH.ev.shift();if(m.t>v-.6)handle(m,m.t)}
  if(!t.scan){pump(AH.L,v);const L=lst();let ch=false;for(const p of AH.L)if(!p.open&&!p.in&&p.t<v&&p.fr.length>4){p.in=true;if(!near(L,p.t,p.genus)){L.push(p);ch=true}}if(ch){L.sort((a,b)=>a.t-b.t);render()}}
  if(rd.signal)S.sig=now()}
// mira la imagen ligera para saber si el programa trae franja (la detecta aunque esté borrosa)
S.see=0;const eye=new StripReader;function watch(g){if(!tape()?.mpg)return;let hit=0;for(const x of[7,9,11]){const v=eye.column(g,SW,480,x);let top=0,blk=0;for(let y=0;y<18;y++)top=Math.max(top,v[y]);for(let y=24;y<430;y++)if(v[y]<22)blk++;
    if(top>70&&blk>120)for(const p of[0,1]){const q=eye.best(v,480,p,50,[-2,-1,0,1,2,3,4,5]);if(q&&q.cost<=3)hit=1}}S.see+=(hit-S.see)*.03;if(!AH)gray.set(g)}
// con la cinta escaneada, las voces salen de la lista con su tiempo exacto
function timeline(){const s=tape()?.scan;if(S.mode!=='tape'||!s||V.paused||V.seeking)return;const t=V.currentTime;
  pump(s,t)}

// ---- escaneo completo con WebCodecs ----
let scanning=null;
async function scan(){const tp=tape();if(!tp)return;if(scanning){scanning.stop=true;return}
  if(!window.VideoDecoder){say('El escaneo completo necesita WebCodecs (Chrome, Edge o Safari reciente). La lectura en vivo sí funciona.');return}
  const me=scanning={stop:false};V.pause();$('scan').textContent='Cancelar escaneo';$('prog').hidden=false;say('');
  let dec;try{
    const m=await new MP4(tp.file).open();const cfg={codec:m.codec,codedWidth:m.w,codedHeight:m.h};if(m.desc)cfg.description=m.desc;
    if(!(await VideoDecoder.isConfigSupported(cfg)).supported)throw Error('Este navegador no decodifica '+m.codec);
    const fps=m.n/m.dur,pf=fps>45,R=new StripReader,P=new Packets,H=new Phrases,mv=[],rm=[];let n=0,chain=Promise.resolve(),err=null,pend=0;const t00=now();
    R.xmax=tp.xm||9;const g=new Uint8Array(W0*480),rdF=frameReader(m);
    const one=async fr=>{try{const t=fr.timestamp/1e6;await rdF(fr,g);
        fr.close();n++;pend--;if(t<-1e-4)return;
        // al engancharse, vuelve a leer lo guardado desde el último paquete bueno: así no se pierde el inicio de la frase
        const L0=R.locks,k0=P.ok;let fs=R.frame(g,W0,480,pf);
        if(R.locks!==L0&&ring.length){R.seq=-1;R.last='';P.cur=null;for(const[a,u]of ring)eat(R.frame(a,W0,480,pf),u);R.last='';fs=R.frame(g,W0,480,pf)}
        const b0=P.bad;eat(fs,t);R.judge(P.ok-k0,P.bad-b0);if(P.ok>k0)ring.length=0;else{ring.push([g.slice(),t]);if(ring.length>240)ring.shift()}H.tick(t)}
      catch(e){try{fr.close()}catch(_){}err=e}};
    const ring=[],eat=(fs,t)=>fs.forEach((f,i)=>{if(f.gap)H.gap(f.gap);for(const x of P.push(f.W,t+i/59.94)){if(x.type==='voice')H.add(x);else if(x.type==='move')mv.push([+x.t.toFixed(3),x.genus,x.axis,x.val]);else if(x.type==='rom')rm.push({t:x.t,genus:6,rom:x.index,fr:[]})}});
    dec=new VideoDecoder({output:f=>{pend++;chain=chain.then(()=>one(f))},error:e=>err=e});dec.configure(cfg);let go=false,last=0;
    for await(const s of m.samples()){if(me.stop||err)break;if(!go&&!m.key[s.i])continue;go=true;
      dec.decode(new EncodedVideoChunk({type:m.key[s.i]?'key':'delta',timestamp:Math.round(m.time(s.i)*1e6),data:s.data}));
      while((dec.decodeQueueSize>24||pend>12)&&!err&&!me.stop)await new Promise(r=>setTimeout(r,2));
      if(now()-last>.2){last=now();const k=n/m.n,el=now()-t00;$('pg').value=k;$('pt').textContent=`${mm(k*m.dur)} de ${mm(m.dur)} · ${H.done.length} frases · faltan ${mm(k>.01?el/k-el:0)}`;await new Promise(r=>setTimeout(r))}}
    if(err)throw err;if(!me.stop){await dec.flush();await chain;if(err)throw err;
      const old=tp.scan||tp.seen||[];tp.scan=[...H.flush().filter(p=>p.fr.length>3),...rm].sort((a,b)=>a.t-b.t);for(const p of tp.scan){const o=old.find(o=>o.txt&&o.genus===p.genus&&Math.abs(o.t-p.t)<.2);if(o)p.txt=o.txt}
      if(R.lock){rd=new StripReader;rd.lock={...R.lock}}$('pg').value=1;tp.moves=mv;tp.fps=fps;S.pf=pf;S.sess++;const lost=H.done.reduce((s,p)=>s+p.lost,0);
      tp.info=`${R.fields} campos, ${P.ok} paquetes buenos, ${P.bad} dañados`+(R.dup?`, ${R.dup} cuadros duplicados en la captura`:'')+(lost?`, ${lost} tramas de voz rellenadas`:'');
      say(tp.scan.length?'':'No encontré la franja de datos. Revisa que el borde izquierdo del video no esté recortado.');$('pt').textContent='Listo: '+tp.info;S.fired=null}
    else $('pt').textContent='Escaneo cancelado'}
  catch(e){say('No se pudo escanear: '+(e.message||e)+'. La lectura en vivo puede funcionar de todos modos.');$('pt').textContent=''}
  try{dec&&dec.state!=='closed'&&dec.close()}catch(e){}
  scanning=null;$('scan').textContent='Escanear cinta completa';render();ui()}

// ---- guardar ----
function save(n,b){const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2e4)}
const base=()=>S.mode==='demo'?'prueba':tape().name.replace(/\.[^.]+$/,'');const dur=()=>S.mode==='demo'?demoF.length/59.94:V.duration||0;
function wavOut(){const L=lst().filter(p=>p.fr.length),end=Math.max(dur(),...L.map(p=>p.t+p.fr.length*.02+.1)),x=new Float32Array(Math.ceil(end*RATE)+400);for(const p of L){const s=speak(p.fr),o=Math.round(p.t*RATE);for(let i=0;i<s.length&&o+i<x.length;i++)x[o+i]+=s[i]*.5}
  const b=new DataView(new ArrayBuffer(44+x.length*2)),w=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');b.setUint32(4,36+x.length*2,1);w(8,'WAVEfmt ');b.setUint32(16,16,1);b.setUint16(20,1,1);b.setUint16(22,1,1);b.setUint32(24,RATE,1);b.setUint32(28,RATE*2,1);b.setUint16(32,2,1);b.setUint16(34,16,1);w(36,'data');b.setUint32(40,x.length*2,1);
  for(let i=0;i<x.length;i++)b.setInt16(44+i*2,Math.max(-1,Math.min(1,x[i]))*32767,1);save(base()+'_voces.wav',new Blob([b],{type:'audio/wav'}))}
function srtOut(){const f=t=>{const h=t/3600|0;return`${String(h).padStart(2,'0')}:${mm(t%3600)},${String(Math.floor(t%1*1000)).padStart(3,'0')}`};
  save(base()+'.srt',new Blob([lst().map((p,i)=>`${i+1}\n${f(p.t)} --> ${f(p.t+Math.max(1,p.fr.length*.02))}\n${NAME[p.genus]}: ${p.txt||(p.rom!=null?'[sonido '+p.rom+']':'[voz]')}\n`).join('\n')],{type:'text/plain'}))}
function jsonOut(){save(base()+'_actimates.json',new Blob([JSON.stringify({formato:'actimates-sim',cinta:S.mode==='demo'?'prueba':tape().name,codificacion:'TI D6 LPC-10, 10 kHz, 20 ms por trama',info:tape()?.info,frases:lst().map(p=>({t:+p.t.toFixed(3),genus:p.genus,personaje:NAME[p.genus],rom:p.rom,txt:p.txt,lost:p.lost,fr:p.fr.map(b=>b.map(x=>x.toString(16).padStart(2,'0')).join(''))})),movimientos:tape()?.moves||[]})],{type:'application/json'}))}

// ---- lista ----
function render(){const L=lst(),B=$('list');B.innerHTML='';$('empty').hidden=L.length>0;const fr=document.createDocumentFragment();
  L.forEach(p=>{const d=document.createElement('div');d.className='ph';const b=document.createElement('button');b.textContent='▶';b.setAttribute('aria-label','Oír');b.onclick=()=>{audio();p.rom!=null?rom(p.rom):playPhrase(p)};
    const t=document.createElement('button');t.className='t';t.textContent=mm(p.t);t.title='Ir a este momento';t.onclick=()=>{if(S.mode==='tape')V.currentTime=Math.max(0,p.t-1.5)};
    const n=document.createElement('span');n.textContent=p.genus===6?'Teletub.':NAME[p.genus];const i=document.createElement('input');i.value=p.txt||'';i.placeholder=p.rom!=null?'sonido '+p.rom:(p.fr.length*.02).toFixed(1)+' s de voz';i.setAttribute('aria-label','Qué dice');i.oninput=()=>p.txt=i.value;
    d.append(b,t,n,i);p.el=d;fr.append(d)});B.append(fr);ui()}
function ui(){const m=S.mode,p=quit();$('play').disabled=!m;$('play').textContent=S.hold?'Cargando…':p?'Pausa':'Reproducir';$('scan').disabled=m!=='tape'||!!tape()?.net;$('scan').title=tape()?.net?'Sólo para archivos en tu equipo; en línea la detección es en tiempo real':'';const n=lst().length;$('wav').disabled=!lst().some(p=>p.fr.length);$('srt').disabled=$('json').disabled=!n}

// ---- dibujo ----
const SEG=[63,6,91,79,102,109,125,7,127,111];
function digits(){const t=T()||0,h=t/3600|0,m=(t/60|0)%60,s=t%60|0,p=n=>String(n).padStart(2,'0');const str=!S.mode?'------':S.view?p(h)+p(m)+p(s):p(S.mode==='demo'?0:S.cur+1)+p(Math.min(99,t/60|0))+p(s);
  ASSETS.digs.forEach((D,i)=>{const c=str[i],on=c==='-'?64:SEG[+c];D.forEach((r,k)=>{const lit=k<7?on>>k&1:(i===1||i===3)&&S.mode&&(!quit()||t%1<.5);fx.globalAlpha=lit?1:.13;fx.drawImage(segImg,r[0]-1,r[1]-1,r[2]+2,r[3]+2,680+r[0]-1,938+r[1]-1,r[2]+2,r[3]+2)})});fx.globalAlpha=1}
function gauge(x,y,r,a,lab,on){const c=fx;c.lineWidth=3;c.strokeStyle=on?'#355c25':'#262a24';c.beginPath();c.arc(x,y,r,Math.PI*1.12,Math.PI*1.88);c.stroke();c.strokeStyle=on?'#46ff00':'#444';c.lineWidth=4;c.lineCap='round';c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);c.stroke();c.fillStyle='#98a093';c.font='17px system-ui,sans-serif';c.textAlign='center';c.fillText(lab,x,y+24)}
function draw(dt){const c=fx,A=AC?AC.currentTime:0,n=now();c.clearRect(0,0,1920,1080);digits();let talk=0;
  for(const g in DOLL){const D=DOLL[g];while(D.q&&D.q.length&&D.q[0][0]<=A)D.tl=D.q.shift()[1],D.ta=n;if(!D.ta||n-D.ta>.05)D.tl=0;D.lv+=((D.tl||0)-D.lv)*Math.min(1,dt*28);
    if(+g===6)D.lv=Math.max(0,1-(n-D.hit)/1.25);if(D.lv>.06)talk=+g,S.tk=n;const y=+g===6?928:912,link=n-D.link<4&&S.mode;
    if(!D.on){c.fillStyle='rgba(0,0,0,.62)';const b=D.box;c.fillRect(b[0],b[1],b[2]-b[0],y-b[1]-8)}
    c.textAlign='center';c.font='600 21px system-ui,sans-serif';c.fillStyle=D.on?(D.lv>.06?'#46ff00':'#e9ece6'):'#6b7166';const nm=NAME[g]+(D.on?'':' (apagado)');c.fillText(nm,D.x,y+16);
    c.fillStyle=link?'#46ff00':'#2c3129';c.beginPath();c.arc(D.x-c.measureText(nm).width/2-14,y+9,5,0,7);c.fill();
    for(let i=0;i<12;i++){c.fillStyle=i/12<D.lv?(i>9?'#ff4a2b':i>7?'#ffd21f':'#46ff00'):'#1b1f19';c.fillRect(D.x-66+i*11,y+30,8,13)}
    if(D.mt){for(let i=0;i<3;i++)D.mt[i]+=(D.tg[i]-D.mt[i])*Math.min(1,dt*13);gauge(D.x-50,y+92,24,-Math.PI/2-(D.mt[2]-3.5)/3.5*1.1,'der.',D.on);gauge(D.x,y+92,24,-Math.PI/2+(D.mt[0]-4)/3*1.0,'cabeza',D.on);gauge(D.x+50,y+92,24,-Math.PI/2+(D.mt[1]-3.5)/3.5*1.1,'izq.',D.on)}
    else{c.fillStyle=D.lv>0?'#46ff00':'#98a093';c.font='19px system-ui,sans-serif';c.fillText(D.code==null?'Esperando código de sonido':'Sonido guardado n.º '+D.code,D.x,y+70)}}
  if($('onscr').ariaPressed==='true'&&talk){if(S.ovg!==talk){S.ovg=talk;$('ov').src=ASSETS.ov[talk]}$('ov').className='on'}else if(n-(S.tk||0)>.6)$('ov').className=''}
const st=$('strip').getContext('2d');let last=now(),tick=0;
function strip(){const im=st.createImageData(430,60);const x=rd.lock?rd.lock.x:0;for(let i=0;i<430;i++){const o=(6+i)*W0+x,v=S.mode?(gray[o]+gray[o+1]+gray[o+2])/3:0;for(let y=0;y<60;y++){const k=(y*430+i)*4;im.data[k]=v*.27;im.data[k+1]=v;im.data[k+2]=0;im.data[k+3]=255}}st.putImageData(im,0,0)}
function sk(){const c=$('sk'),r=c.getBoundingClientRect(),d=devicePixelRatio||1,w=r.width*d|0,h=r.height*d|0;if(c.width!==w||c.height!==h){c.width=w;c.height=h}const q=c.getContext('2d');q.clearRect(0,0,w,h);q.fillStyle='#2a2e28';q.fillRect(0,h*.46,w,h*.08);const D=dur0();if(!D)return;q.fillStyle='#46ff00';q.fillRect(0,h*.46,w*T()/D,h*.08);
  for(const p of lst()){q.fillStyle={1:'#c04fc0',3:'#f0b428',4:'#f0567f',6:'#58a8ff'}[p.genus];q.fillRect(w*p.t/D,h*.18,Math.max(2*d,w*p.fr.length*.02/D),h*.2)}q.beginPath();q.fillStyle='#e9ece6';q.arc(w*T()/D,h*.5,7*d,0,7);q.fill()}
const dur0=()=>S.mode==='demo'?demoF.length/59.94:S.mode?V.duration||0:0;
function loop(){const n=now(),dt=Math.min(.1,n-last);last=n;if(S.mode==='demo')demoStep(dt);ahead();timeline();draw(dt);
  if(++tick%6===0){strip();sk();const D=dur0();$('time').textContent=mm(T()||0)+' / '+mm(D);$('seek').setAttribute('aria-valuetext',mm(T()||0));
    const net=tape()?.net&&S.mode==='tape'?(AH?` · franja ${Math.max(0,lead()).toFixed(1)} s adelantada`:tape().mpg?' · este programa no trae código, se ahorra internet':''):'';
    $('stat').innerHTML=!S.mode?'Sin señal':S.hold?'Trayendo la franja de Archive…':n-(S.sig||0)<1.5?`<b>Señal ActiMates</b> · ${pk.ok} paquetes buenos, ${pk.bad} dañados · ${rd.errs} bits corregidos`+(S.live&&S.skip>30?` · tu equipo saltó ${S.skip} cuadros`:'')+(rd.half>60?' · a esta captura le falta uno de cada dos campos: habrá voces incompletas':'')+net:(quit()?(AH||S.live?'Buscando la franja de datos…':'Sin franja en este programa')+(AH?net:''):'En pausa');guideNow();
    if(logDirty){logDirty=false;const l=$('log');l.textContent=logN.join('\n');l.scrollTop=l.scrollHeight}
    const t=T();for(const p of lst())if(p.el)p.el.classList.toggle('now',t>=p.t&&t<p.t+Math.max(.8,p.fr.length*.02))}
  requestAnimationFrame(loop)}

// ---- controles ----
$('open').onclick=$('open2').onclick=()=>$('file').click();$('file').onchange=e=>{addFiles(e.target.files);e.target.value=''};$('demo').onclick=startDemo;$('play').onclick=toggle;$('scan').onclick=scan;$('wav').onclick=wavOut;$('srt').onclick=srtOut;$('json').onclick=jsonOut;$('tapes').onchange=e=>load(+e.target.value);
$('vt').oninput=e=>V.volume=+e.target.value;V.volume=.7;$('vd').oninput=e=>{if(gD)gD.gain.value=+e.target.value};
$('over').onclick=e=>{const b=e.currentTarget,o=b.ariaPressed!=='true';b.ariaPressed=o;$('tv').classList.toggle('fill',o)};$('onscr').onclick=e=>{const b=e.currentTarget;b.ariaPressed=b.ariaPressed!=='true'};
$('fs').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen?.();
const jump=x=>{const r=$('seek').getBoundingClientRect(),t=Math.max(0,Math.min(1,(x-r.left)/r.width))*dur0();if(S.mode==='demo'){S.demoT=t;resetSignal(true)}else if(S.mode)V.currentTime=t};
let drag=false;$('seek').onpointerdown=e=>{drag=true;$('seek').setPointerCapture(e.pointerId);jump(e.clientX)};$('seek').onpointermove=e=>drag&&jump(e.clientX);$('seek').onpointerup=()=>drag=false;
$('seek').onkeydown=e=>{const d={ArrowLeft:-5,ArrowRight:5}[e.key];if(d&&S.mode==='tape'){V.currentTime+=d;e.preventDefault()}};
$('fx').onclick=e=>{const r=$('fx').getBoundingClientRect(),x=(e.clientX-r.left)*1920/r.width,y=(e.clientY-r.top)*1080/r.height;
  if(x>680&&x<1330&&y>938){S.view^=1;return}
  if(x>539&&x<1413&&y>149&&y<936){if(S.mode)toggle();return}
  for(const g in DOLL){const b=DOLL[g].box;if(x>=b[0]&&x<b[2]&&y>=b[1]&&y<b[3]){const D=DOLL[g];D.on^=1;if(!D.on)for(const n of live.filter(n=>n.g===+g))try{n.stop()}catch(e){}}}};
$('tv').onclick=e=>{if(S.mode&&e.target.tagName!=='BUTTON')toggle()};
addEventListener('keydown',e=>{if(e.code==='Space'&&!/INPUT|BUTTON|SELECT/.test(e.target.tagName)){e.preventDefault();toggle()}});
addEventListener('dragover',e=>e.preventDefault());addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length)addFiles(e.dataTransfer.files)});
// ---- en línea ----
function guide(){const t=S.mode==='tape'&&tape(),B=$('guide');B.innerHTML='';B.hidden=!(t&&t.guide);if(!t||!t.guide)return;t.guide.forEach(g=>{const b=document.createElement('button');b.textContent=`${hms(g[0])}  ${g[2]}`;b.onclick=()=>{audio();S.want=true;V.currentTime=g[0];if(V.paused&&!S.hold)V.play().catch(()=>{})};g.el=b;B.append(b)})}
const hms=t=>`${t/3600|0}:${mm(t%3600)}`;
function guideNow(){const t=S.mode==='tape'&&tape();if(t&&t.guide)for(const g of t.guide)g.el&&g.el.setAttribute('aria-pressed',V.currentTime>=g[0]&&V.currentTime<g[1])}
async function online(u){const p=IA.parse(u||'');if(!p){say('Pega un enlace de archive.org, por ejemplo archive.org/details/tape6');return}
  await IA.ready;if(!IA.state.ok){$('need').hidden=false;$('need').scrollIntoView({block:'nearest'});return}
  audio();say('Abriendo '+p.item+'…');try{const L=await IA.open(p.item,p.file),k=S.tapes.length;S.tapes.push(...L);say('');load(k,L[0].guide?L[0].guide[0][0]:0)}catch(e){say(e.message||String(e))}}
$('ia').onsubmit=e=>{e.preventDefault();online($('iau').value)};for(const b of document.querySelectorAll('[data-ia]'))b.onclick=()=>online(b.dataset.ia);
segImg.onload=()=>requestAnimationFrame(loop);ui();
if(/[?&]ia=/.test(location.search))online(new URLSearchParams(location.search).get('ia'));
