/* ---- Menú de cintas (frontend): se elige la cinta con el control, el teclado o tocando; al jugar entra en pantalla completa ----
   Las capturas MP4 de las cintas las pone quien juega (no vienen con la página). Con Chrome o Edge de escritorio se recuerdan
   (File System Access + IndexedDB); en los demás navegadores se vuelven a elegir en cada visita. */
const FE=(()=>{
  const T=[
    {id:"sesame1",title:"Sesame Street: Let's Learn to Play Together",ages:"3 a 6 años",kw:/together|learn.?to.?play/i,idx:"sesame1"},
    {id:"sesame2",title:"Sesame Street: Let's Play School",ages:"3 a 6 años",kw:/school/i},
    {id:"sesame3",title:"Magic on Sesame Street",ages:"3 a 6 años",kw:/magic/i},
    {id:"sesame4",title:"Sesame Street: Oscar's Letter Party",ages:"3 a 6 años",kw:/oscar|letter/i},
    {id:"muppet1",title:"Jim Henson's Muppets: Muppet Madness",ages:"4 a 8 años",kw:/madness/i,idx:"muppet1"},
    {id:"muppet2",title:"Muppets Studios Presents: You're the Director",ages:"4 a 8 años",kw:/director|studios?/i},
    {id:"disney",title:"Disney's Cartoon Arcade",ages:"4 a 8 años",kw:/disney|cartoon/i,idx:"disney"},
    {id:"rtcc",title:"Return to Cyber City (port homebrew)",ages:"juego de disparos con caminos · cinta de 25 min",kw:/cyber|rtcc/i,idx:"rtcc"},
    {id:"homebrew",title:"Homebrew u otra cinta",ages:"hecha con VMIV Studio o cualquier captura",kw:/vmiv|homebrew|night.?trap|studio/i}];
  const FALLBACK=[[/sesame|plaza/i,"sesame1"],[/muppet/i,"muppet1"]];
  const $=id=>document.getElementById(id);
  const S={i:6,zone:"shelf",bi:0,ci:0,files:{},meta:{},launched:false,input:document.documentElement.classList.contains("touch")?"touch":"key",open:false};
  try{const m=JSON.parse(localStorage.getItem("ivc:fe:meta")||"{}");for(const k in m)S.meta[k]={name:m[k].name,size:m[k].size}}catch(e){}
  try{const l=localStorage.getItem("ivc:fe:last");const k=T.findIndex(t=>t.id===l);if(k>=0)S.i=k}catch(e){}
  const saveMeta=()=>{try{const m={};for(const k in S.meta)m[k]={name:S.meta[k].name,size:S.meta[k].size};localStorage.setItem("ivc:fe:meta",JSON.stringify(m))}catch(e){}};
  // ---- IndexedDB para los "file handles" (solo navegadores con showOpenFilePicker) ----
  const DB=(()=>{let d=null;const open=()=>d||(d=new Promise((res,rej)=>{try{const r=indexedDB.open("ivc-fe",1);r.onupgradeneeded=()=>r.result.createObjectStore("h");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}catch(e){rej(e)}}));
    return{get:k=>open().then(db=>new Promise(res=>{const q=db.transaction("h").objectStore("h").get(k);q.onsuccess=()=>res(q.result||null);q.onerror=()=>res(null)})).catch(()=>null),
      set:(k,v)=>open().then(db=>new Promise(res=>{const t=db.transaction("h","readwrite");t.objectStore("h").put(v,k);t.oncomplete=()=>res(true);t.onerror=()=>res(false)})).catch(()=>false)}})();
  const canHandles=typeof window.showOpenFilePicker==="function";
  // ---- avisos ----
  function toast(msg,ms){const e=$("feToast");e.textContent=msg;e.classList.add("on");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("on"),ms||3800)}
  let tipEl=null;function tip(msg,ms){if(!tipEl){tipEl=document.createElement("div");tipEl.style.cssText="position:fixed;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);z-index:60;background:#000c;color:#fff;border:1px solid #7cf8;border-radius:10px;padding:7px 13px;font:13px system-ui;pointer-events:none;transition:opacity .4s;max-width:92vw;text-align:center";document.body.appendChild(tipEl)}
    tipEl.textContent=msg;tipEl.style.opacity=1;clearTimeout(tip.t);tip.t=setTimeout(()=>tipEl.style.opacity=0,ms||4500)}
  // ---- estante ----
  function build(){const sh=$("feShelf");sh.innerHTML="";
    T.forEach((t,k)=>{const d=document.createElement("div");d.className="tape";d.dataset.k=k;d.innerHTML='<img alt="" src="'+(FE_IMG["c_"+t.id]||"")+'"><span class="bd"></span>';
      d.onclick=()=>{S.input="touch";if(S.i===k&&S.zone==="shelf")launch();else{select(k);S.zone="shelf";focus()}};sh.appendChild(d)});
    $("feBg").style.backgroundImage="url("+FE_IMG.couch+")";render()}
  function badge(t){const f=S.files[t.id]||S.meta[t.id];return f?["ok","✓ MP4"]:IA.TAPES[t.id]?["idx","Archive.org"]:FE_IDX[t.idx]?["idx","índice incluido"]:["no","sin MP4"]}
  function render(){const t=T[S.i];[...$("feShelf").children].forEach((d,k)=>{d.classList.toggle("sel",k===S.i);const[c,txt]=badge(T[k]);const b=d.querySelector(".bd");b.className="bd "+c;b.textContent=txt});
    $("feTitle").textContent=t.title;const ix=FE_IDX[t.idx];
    $("feMeta").textContent=t.ages+" · "+(ix?ix.length+" bloques de programa incluidos (arranca sin escanear)":"sin índice: la consola lee la cinta mientras se reproduce");
    const f=S.files[t.id],m=S.meta[t.id];
    $("feFile").textContent=f?"MP4: "+f.name:m?(m.handle?"MP4 guardado: ":"Último MP4: ")+m.name+(m.handle?"":" (hay que volver a elegirlo)"):IA.TAPES[t.id]?"Se puede jugar desde Archive.org o con tu propio MP4":"Falta la captura MP4 de esta cinta: al jugar se te pide";
    hint();pads()}
  function hint(){const k=s=>"<kbd>"+s+"</kbd>";let h;
    if(S.input==="pad")h=k("◀")+k("▶")+" elegir · "+k("A")+" jugar · "+k("▼")+" opciones · en el juego "+k("Select")+" menú, "+k("Start")+" pausa";
    else if(S.input==="touch")h="Toca una cinta para elegirla y tócala otra vez para jugar · en el juego ☰ vuelve aquí";
    else h=k("←")+k("→")+" elegir · "+k("Enter")+" jugar · "+k("↓")+" opciones · en el juego "+k("Esc")+" menú, "+k("Z")+" acción, "+k("X")+k("C")+k("V")+k("B")+" botones 1-4";
    $("feHint").innerHTML=h}
  function pads(){const n=PAD.names();$("fePads").textContent=n.length?"🎮 "+n.join(" · "):"🎮 sin control · pulsa un botón del control"}
  function select(k){S.i=(k+T.length)%T.length;try{localStorage.setItem("ivc:fe:last",T[S.i].id)}catch(e){}render();
    const sh=$("feShelf"),el=sh.children[S.i];if(el)sh.scrollTo({left:el.offsetLeft-(sh.clientWidth-el.offsetWidth)/2,behavior:"smooth"})}
  // ---- foco para control y teclado: estante / botones / ventana de configuración ----
  const btns=()=>[...$("feBtns").children];
  const cfgBtns=()=>[...$(S.panel||"feCfg").querySelectorAll("button:not([disabled])")];
  function focus(){btns().forEach((b,k)=>b.classList.toggle("foc",S.zone==="btns"&&k===S.bi));cfgBtns().forEach((b,k)=>b.classList.toggle("foc",S.zone==="cfg"&&k===S.ci))}
  function nav(d){if(S.zone==="shelf"){if(d==="left")select(S.i-1);else if(d==="right")select(S.i+1);else if(d==="down"){S.zone="btns";S.bi=0}}
    else if(S.zone==="btns"){const n=btns().length;if(d==="left")S.bi=(S.bi+n-1)%n;else if(d==="right")S.bi=(S.bi+1)%n;else if(d==="up")S.zone="shelf"}
    else if(S.zone==="cfg"){const n=cfgBtns().length;if(d==="up"||d==="left")S.ci=(S.ci+n-1)%n;else S.ci=(S.ci+1)%n}
    focus()}
  function ok(){if(S.zone==="shelf")launch();else if(S.zone==="btns")btns()[S.bi].click();else if(S.zone==="cfg")cfgBtns()[S.ci].click()}
  function back(){if(S.zone==="cfg")S.panel==="feIA"?iaClose():closeCfg();else if(S.zone==="btns"){S.zone="shelf";focus()}}
  // ---- archivos ----
  function match(name){for(const t of T)if(t.kw.test(name))return t.id;for(const[re,id]of FALLBACK)if(re.test(name))return id;return null}
  async function assign(list,forId){const done=[];
    for(const it of list){const f=it.file;let id=forId||match(f.name)||"homebrew";
      S.files[id]=f;S.meta[id]={name:f.name,size:f.size,handle:it.handle||null};if(it.handle)DB.set(id,it.handle);
      done.push(T.find(t=>t.id===id).title.replace(/^.*?: /,"")+" ← "+f.name)}
    saveMeta();render();if(done.length)toast(done.join("\n"),5000);
    const first=list.length&&T.findIndex(t=>S.files[t.id]===list[0].file);if(first>=0)select(first)}
  const noGesture=()=>navigator.userActivation&&!navigator.userActivation.isActive;
  async function pick(forId){if(noGesture()){toast("El navegador solo abre archivos después de un toque o una tecla: pulsa Enter o toca la cinta");return}
    if(canHandles){try{const hs=await showOpenFilePicker({multiple:!forId,types:[{description:"Captura de la cinta",accept:{"video/*":[".mp4",".m4v",".mkv",".mov"]}}]});
        const list=[];for(const h of hs)list.push({file:await h.getFile(),handle:h});await assign(list,forId);return list.length}
      catch(e){if(e&&e.name==="AbortError")return 0}}
    S.pickFor=forId||null;$("feF").value="";$("feF").click();return 0}
  $("feF").onchange=e=>{const fs=[...e.target.files];if(fs.length){assign(fs.map(file=>({file})),S.pickFor).then(()=>{if(S.pickFor&&S.files[S.pickFor]&&S.autoStart){S.autoStart=false;launch()}})}};
  async function fileFor(t){if(S.files[t.id])return S.files[t.id];
    let h=S.meta[t.id]&&S.meta[t.id].handle;if(!h&&canHandles){h=await DB.get(t.id);if(h&&S.meta[t.id])S.meta[t.id].handle=h}
    if(h){try{let p=await h.queryPermission({mode:"read"});if(p!=="granted"){if(noGesture()){toast("Pulsa Enter o toca la cinta para dejar que la página lea "+h.name);return null}p=await h.requestPermission({mode:"read"})}
        if(p==="granted"){const f=await h.getFile();S.files[t.id]=f;return f}}catch(e){}}
    return null}
  // ---- jugar ----
  async function launch(){const t=T[S.i];const f=await fileFor(t);const a=IA.TAPES[t.id];
    if(!f&&a){await IA.ready;const g=await IA.saved(a[0],a[1]);if(g){iaStart(t,a[0],a[1],"guardada",g);return}if(IA.state.proxy){iaStart(t,a[0],a[1],"servidor");return}iaOpen();return}
    if(!f){S.autoStart=true;const n=await pick(t.id);if(n&&S.files[t.id]){S.autoStart=false;start(t,S.files[t.id])}return}
    start(t,f)}
  // ---- Archive.org (archive.js) ----
  const hasIdx=(i,f)=>{try{return!!localStorage.getItem("ivc2:"+IA.key(i,f))}catch(e){return false}};
  function iaStart(t,item,file,how,blob){const k=IA.key(item,file);$("feIA").hidden=true;
    if(how==="directo")start(t,null,{url:IA.url(item,IA.light(file)),key:k,blind:true});else if(blob)start(t,blob,{key:k});else start(t,null,{url:IA.url(item,file),key:k})}
  async function iaOpen(){const t=T[S.i],a=IA.TAPES[t.id];await IA.ready;const g=a&&await IA.saved(a[0],a[1]),ix=a&&(FE_IDX[t.idx]||hasIdx(a[0],a[1])),mb=a?" ("+(a[2]/1000).toFixed(1)+" GB)":"";
    $("iaTxt").textContent=!a?"Esta cinta no está en Archive. Pega abajo la dirección de otra.":IA.state.proxy?"Con servidor.py funciona completo: programas, marcas y las dos pistas de audio.":g?"Esta cinta ya está guardada en este navegador.":
      ix?"Directo empieza al instante, pero solo se oye la pista A. Guardarla en el navegador da las dos pistas y después juega sin internet.":"Esta cinta todavía no se ha leído: guárdala en el navegador, o abre la página con servidor.py, para que la consola lea sus programas.";
    const P=$("iaPlay"),V=$("iaSave");P.textContent=IA.state.proxy||g?"▶ Jugar":"▶ Jugar directo (solo pista A)";P.disabled=!a||!(IA.state.proxy||g||ix);
    V.hidden=!!g;V.textContent="⬇ Guardar en este navegador"+mb+" y jugar";V.disabled=!a||!IA.canSave();
    P.onclick=()=>iaStart(t,a[0],a[1],IA.state.proxy?"servidor":"directo",g);
    V.onclick=async()=>{if(IA.state.job){IA.cancel();return}try{const f=await IA.save(a[0],a[1],(n,m)=>{V.textContent=Math.floor(n/1e6)+" de "+Math.round(m/1e6)+" MB · tocar para cancelar"});iaStart(t,a[0],a[1],"guardada",f)}
      catch(e){if(!$("feIA").hidden)iaOpen();toast(e.name==="AbortError"?"Descarga cancelada":"No se pudo guardar: "+(e.message||e)+". Si la página bloquea Archive, usa la versión del zip.",6000)}};
    $("feIA").hidden=false;S.panel="feIA";S.zone="cfg";S.ci=0;focus()}
  function iaClose(){if(IA.state.job)IA.cancel();$("feIA").hidden=true;S.zone="shelf";focus()}
  $("feIAb").onclick=()=>iaOpen();$("iaNo").onclick=iaClose;$("iaPick").onclick=()=>{S.autoStart=true;$("feIA").hidden=true;S.zone="shelf";pick(T[S.i].id)};
  $("iaGo").onclick=async()=>{const p=IA.parse($("iaUrl").value);if(!p){toast("No es una dirección de archive.org");return}
    let file=p.file;try{if(!file){const l=await IA.list(p.item);const kw=l.find(x=>T[S.i].kw.test(x.file))||l[0];if(!kw){toast("Ese elemento no tiene MP4");return}file=kw.file}}catch(e){toast("No se pudo leer Archive.org: "+(e.message||e));return}
    const id=match(file)||"homebrew",t=T.find(x=>x.id===id);await IA.ready;const g=await IA.saved(p.item,file);
    if(IA.state.proxy||g)iaStart(t,p.item,file,"servidor",g);else if(hasIdx(p.item,file)||(IA.TAPES[id]&&IA.TAPES[id][1]===file&&FE_IDX[t.idx]))iaStart(t,p.item,file,"directo");
    else toast("Para una cinta sin leer hace falta servidor.py (en el zip) o el MP4 en tu equipo",6000)};
  function start(t,f,ia){S.launched=true;S.cur=t.id;hide();
    openURL(f?URL.createObjectURL(f):ia.url,ia?ia.key:f.name+"|"+f.size,f,ia&&ia.blind);
    v.onerror=ia&&ia.url?()=>{v.onerror=null;v.removeAttribute("src");show();toast(IA.state.proxy?"Archive.org no respondió. Prueba otra vez en un momento.":"Esta página no pudo abrir Archive.org (si la ves dentro de Claude, los videos de otros sitios están bloqueados). Con el zip y servidor.py sí funciona.",9000)}:null;
    const ix=ia&&IA.TAPES[t.id]&&ia.key!==IA.key(IA.TAPES[t.id][0],IA.TAPES[t.id][1])?null:FE_IDX[t.idx];if(ix&&store.list.length<ix.length){imp(ix);PS.done=true;psShow();try{localStorage.setItem("ivc2:done:"+fname,"1")}catch(e){}}
    setFs(true);realFs();DDA.resume();if(aud.ctx)aud.ctx.resume();
    const p=v.play();if(p&&p.catch)p.catch(()=>{});
    if(navigator.userActivation&&!navigator.userActivation.hasBeenActive)tip("Toca la pantalla o pulsa una tecla para activar el sonido y la pantalla completa",6000);
    else tip(t.title.replace(/^.*?: /,"")+" · "+(S.input==="pad"?"Select = menú · Start = pausa":S.input==="touch"?"☰ = menú":"Esc = menú · espacio = pausa"),3500)}
  function show(){S.open=true;if(typeof v!=="undefined"&&v.src)v.pause();setFs(false);$("fe").hidden=false;document.documentElement.classList.add("fsbody");
    S.zone="shelf";render();focus();setTimeout(()=>select(S.i),30)}
  function hide(){S.open=false;$("fe").hidden=true;document.documentElement.classList.remove("fsbody")}
  // ---- configuración del control ----
  function rowsCfg(){const m=PAD.map();$("feRows").innerHTML=PAD.FN.map(([fn,label])=>'<div class="row">'+label+'<span>'+((m[fn]||[]).map(i=>"botón "+i).join(", ")||"—")+'</span><button data-fn="'+fn+'">Asignar</button></div>').join("");
    $("feRows").querySelectorAll("button").forEach(b=>b.onclick=()=>{if(!PAD.count()){toast("Conecta el control y pulsa uno de sus botones primero");return}
      b.textContent="Pulsa un botón…";b.classList.add("wait");PAD.learn(b.dataset.fn,i=>{rowsCfg();focus();toast(PAD.FN.find(x=>x[0]===b.dataset.fn)[1]+" = botón "+i)})})}
  function openCfg(){rowsCfg();$("feCfg").hidden=false;S.panel="feCfg";S.zone="cfg";S.ci=0;focus()}
  function closeCfg(){PAD.cancelLearn();$("feCfg").hidden=true;S.zone="btns";focus()}
  $("feRst").onclick=()=>{PAD.reset();rowsCfg();focus();toast("Mapeo estándar restablecido")};$("feOk").onclick=closeCfg;
  $("fePlay").onclick=()=>launch();$("feLoad").onclick=()=>pick(null);$("feSet").onclick=()=>pick(T[S.i].id);$("fePad").onclick=openCfg;
  $("feDbg").onclick=()=>{S.launched=false;hide()};
  $("bMenu").onclick=()=>show();$("bM").onclick=e=>{e.stopPropagation();show()};
  // ---- entradas ----
  addEventListener("keydown",e=>{if(!S.open)return;if(e.target.tagName==="INPUT"&&e.target.type!=="file")return;S.input="key";
    const K={ArrowLeft:"left",ArrowRight:"right",ArrowUp:"up",ArrowDown:"down",KeyA:"left",KeyD:"right",KeyW:"up",KeyS:"down"}[e.code];
    if(K){nav(K);hint();e.preventDefault()}else if(e.code==="Enter"||e.code==="Space"||e.code==="KeyZ"){ok();e.preventDefault()}
    else if(e.code==="Escape"||e.code==="Backspace"||e.code==="KeyX"){back();e.preventDefault()}},true);
  $("fe").addEventListener("pointerdown",e=>{if(e.pointerType==="touch"){S.input="touch";hint()}});
  PAD.on((ev,a)=>{
    if(ev==="connect"||ev==="disconnect"){pads();const n=PAD.name(a.id);if(S.open)toast((ev==="connect"?"Control conectado: ":"Control desconectado: ")+n);else tip((ev==="connect"?"🎮 Control conectado: ":"🎮 Control desconectado: ")+n);return}
    if(S.open){if(ev==="nav"){S.input="pad";nav(a);hint()}
      else if(ev==="btn"){S.input="pad";hint();if(S.zone==="cfg"&&$("feCfg").querySelector(".wait"))return;
        if(a==="accion"||a==="pausa")ok();else if(a==="b1"||a==="menu")back()}
      return}
    // en el juego: la palanca y los botones de la consola
    if(ev==="dir"){keys.l=a[0]<0?1:0;keys.r=a[0]>0?1:0;keys.u=a[1]<0?1:0;keys.d=a[1]>0?1:0}
    else if(ev==="btnup"){if(a==="accion")rel(5);else if(a[0]==="b"&&a.length===2)rel(+a[1])}
    else if(ev==="btn"){if(a==="accion"){DDA.resume();btn(5)}else if(a[0]==="b"&&a.length===2)btn(+a[1]);else if(a==="pausa")play();else if(a==="menu")show()}});
  // un toque en el juego (pantalla completa "de CSS" porque se entró con el control) pide la pantalla completa real
  $("scr").addEventListener("pointerdown",()=>{if(S.launched&&isFs())realFs()});
  addEventListener("keydown",()=>{if(S.launched&&isFs()&&!S.open)realFs()});
  build();if(!new URLSearchParams(location.search).get("v"))setTimeout(show,0);
  return{start(){show()},show,hide,visible:()=>S.open,launched:()=>S.launched&&!S.open,T}})();

