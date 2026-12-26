/* ---- Archive.org: jugar las cintas sin bajarlas a mano ----
   Archive deja VER sus videos desde cualquier página, pero la dirección que admite saltos (Range) no trae permiso CORS, así que
   una página no puede leer la franja ni el audio AC-3. Tres caminos, del mejor al más simple:
   1. con servidor.py (en el zip) la página pide /ia/<elemento>/<archivo> a su propio servidor, que lo trae de Archive: todo funciona;
   2. guardar la cinta entera en el almacén privado del navegador (OPFS) por /cors/, que sí da permiso pero solo entero;
   3. ver directo la copia ligera (.ia.mp4, audio AAC, solo la pista A) usando los programas ya guardados de esa cinta. */
const IA=(()=>{
  const SS="sesame-street-view-master-interactive-vision",MM="muppet-madness-vmiv",DC="disney-cartoon-arcade-dvd-remaster-vmiv";
  const TAPES={sesame1:[SS,"Sesame Lets Play Together VMIV.mp4",1044],sesame2:[SS,"Sesame Lets Play School VMIV.mp4",1044],sesame3:[SS,"Magic on Sesame Street VMIV.mp4",1166],
    sesame4:[SS,"Oscars Letter Party VMIV.mp4",1102],muppet1:[MM,"Muppet Madness VMIV.mp4",1205],muppet2:[MM,"Muppet Director VMIV.mp4",1177],disney:[DC,"Disney Cartoon Arcade VHS Remaster VMIV.mp4",1248]};
  const S={proxy:false,job:null};const enc=f=>f.split("/").map(encodeURIComponent).join("/"),HOST="https://archive.org/";
  // acepta /details/x, /download/x, /download/x/archivo.mp4 y /embed/x (igual que PyDaphne)
  function parse(u){try{const x=new URL(u.trim().replace(/^(?!https?:)/,"https://"));if(!/(^|\.)archive\.org$/i.test(x.hostname))return null;const p=x.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      if(!/^(details|download|embed|cors)$/.test(p[0]||"")||!/^[\w.-]+$/.test(p[1]||""))return null;const f=p.slice(2).join("/");return{item:p[1],file:/\.(mp4|m4v)$/i.test(f)?f:null}}catch(e){return null}}
  async function list(item){const r=await fetch(HOST+"metadata/"+item);const j=await r.json();
    return(j.files||[]).filter(f=>/\.(mp4|m4v)$/i.test(f.name)&&!/\.ia\.mp4$/i.test(f.name)&&f.source!=="derivative").map(f=>({file:f.name,mb:Math.round(f.size/1e6)})).sort((a,b)=>b.mb-a.mb)}
  const key=(i,f)=>"ia:"+i+"/"+f,light=f=>f.replace(/\.(mp4|m4v)$/i,".ia.mp4");
  const url=(i,f)=>S.proxy?"/ia/"+i+"/"+enc(f):HOST+"download/"+i+"/"+enc(f);
  const ready=/^https?:$/.test(location.protocol)?fetch("/ia/ok",{cache:"no-store"}).then(r=>r.ok?r.text():"").then(t=>{S.proxy=/^(ivision|actimates)$/.test(t.trim())}).catch(()=>{}):Promise.resolve();
  // ---- almacén del navegador ----
  const slot=(i,f)=>(i+"__"+f).replace(/[^\w.-]+/g,"_");
  const dir=async()=>{if(!(navigator.storage&&navigator.storage.getDirectory))throw new Error("sin almacén");return(await navigator.storage.getDirectory()).getDirectoryHandle("cintas",{create:true})};
  const canSave=()=>!!(navigator.storage&&navigator.storage.getDirectory&&window.FileSystemFileHandle&&FileSystemFileHandle.prototype.createWritable);
  async function saved(i,f){try{const h=await(await dir()).getFileHandle(slot(i,f)),x=await h.getFile();return x.size>1e6?x:null}catch(e){return null}}
  async function save(i,f,onP){const ab=new AbortController();S.job=ab;const d=await dir(),n=slot(i,f);let w=null;
    try{const r=await fetch(HOST+"cors/"+i+"/"+enc(f),{signal:ab.signal});if(!r.ok)throw new Error("Archive respondió "+r.status);const tot=+r.headers.get("Content-Length")||0;
      if(navigator.storage.estimate&&tot){const e=await navigator.storage.estimate();if(e.quota-e.usage<tot*1.02)throw new Error("no hay espacio en el navegador para "+Math.round(tot/1e6)+" MB")}
      if(navigator.storage.persist)navigator.storage.persist().catch(()=>{});
      const h=await d.getFileHandle(n,{create:true});w=await h.createWritable();const rd=r.body.getReader();let got=0,t=0;
      for(;;){const{done,value}=await rd.read();if(done)break;await w.write(value);got+=value.length;if(performance.now()-t>250){t=performance.now();onP(got,tot)}}
      if(tot&&got!==tot)throw new Error("la descarga se cortó");await w.close();w=null;S.job=null;return h.getFile()}
    catch(e){S.job=null;if(w)try{await w.abort()}catch(_){}try{await d.removeEntry(n)}catch(_){}throw e}}
  return{TAPES,parse,list,key,light,url,ready,canSave,saved,save,state:S,cancel:()=>{if(S.job)S.job.abort()}}})();
