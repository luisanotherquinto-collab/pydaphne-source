/* Controles externos (Gamepad API): Bluetooth o USB, en PC y en el teléfono (Chrome, Edge, Firefox, Safari 14.5+).
   Junta todos los controles conectados. Mapeo estándar: cruceta o palanca izquierda = palanca de la consola,
   A = botón de acción, B X Y = 1 2 3, LB/RB = 4, LT/RT = acción, Select = menú, Start = pausa.
   Se puede cambiar en el menú (Configurar control); se guarda en el navegador. */
const PAD=(()=>{
  const FN=[["accion","Acción (botón blanco grande)"],["b1","Botón 1 (rojo)"],["b2","Botón 2 (amarillo)"],["b3","Botón 3 (azul)"],
            ["b4","Botón 4 (verde)"],["pausa","Pausa / seguir"],["menu","Volver al menú"]];
  const DEF={accion:[0,6,7],b1:[1],b2:[2],b3:[3],b4:[4,5],pausa:[9],menu:[8]};
  const S={map:null,prev:new Set(),dir:[0,0],nav:{k:null,t:0,n:0},learn:null,onLearn:null,ids:new Map(),used:0};
  try{S.map=JSON.parse(localStorage.getItem("ivc:padmap")||"null")}catch(e){}
  if(!S.map||typeof S.map!=="object")S.map=JSON.parse(JSON.stringify(DEF));
  const save=()=>{try{localStorage.setItem("ivc:padmap",JSON.stringify(S.map))}catch(e){}};
  const pads=()=>{try{return navigator.getGamepads?[...navigator.getGamepads()].filter(g=>g&&g.connected!==false):[]}catch(e){return[]}};
  // cruceta "hat" de mandos no estándar (eje 9 en muchos mandos Bluetooth genéricos): -1 arriba ... 1 arriba-izquierda, >1 = suelta
  const HAT=[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
  function read(){const gs=pads();let x=0,y=0;const on=new Set();
    for(const g of gs){const B=i=>{const b=g.buttons[i];return!!b&&(b.pressed||b.value>.5)},std=g.mapping==="standard";
      const ax=g.axes[0]||0,ay=g.axes[1]||0;if(ax<-.45)x=-1;if(ax>.45)x=1;if(ay<-.45)y=-1;if(ay>.45)y=1;
      if(std){if(B(14))x=-1;if(B(15))x=1;if(B(12))y=-1;if(B(13))y=1}
      else if(g.axes.length>9){const h=g.axes[9];if(Math.abs(h)<=1.01){const d=HAT[Math.round((h+1)/2*7)&7];x=d[0]||x;y=d[1]||y}}
      g.buttons.forEach((b,i)=>{if(b&&(b.pressed||b.value>.5)&&!(std&&i>=12&&i<=15))on.add(i)})}
    return{x,y,on,n:gs.length,gs}}
  const has=(fn,on)=>(S.map[fn]||[]).some(i=>on.has(i));
  const listeners=new Set();const emit=(ev,arg)=>listeners.forEach(f=>{try{f(ev,arg)}catch(e){console.error(e)}});
  function poll(){const r=read();
    if(r.n){const fresh=[...r.on].filter(i=>!S.prev.has(i));
      if(S.learn&&fresh.length){S.map[S.learn]=[fresh[0]];save();const f=S.onLearn;S.learn=null;S.onLearn=null;if(f)f(fresh[0])}
      else{for(const[fn]of FN)if(has(fn,r.on)&&!has(fn,S.prev))emit("btn",fn);else if(!has(fn,r.on)&&has(fn,S.prev))emit("btnup",fn);
        if(fresh.length||r.x||r.y)S.used=performance.now()}
      // dirección: cambio (para el juego) y repetición (para los menús)
      if(r.x!==S.dir[0]||r.y!==S.dir[1]){S.dir=[r.x,r.y];emit("dir",S.dir)}
      const k=r.y<0?"up":r.y>0?"down":r.x<0?"left":r.x>0?"right":null,now=performance.now();
      if(k!==S.nav.k){S.nav={k,t:now,n:0};if(k)emit("nav",k)}
      else if(k&&now-S.nav.t>(S.nav.n?140:420)){S.nav.t=now;S.nav.n++;emit("nav",k)}
      S.prev=r.on}
    else if(S.dir[0]||S.dir[1]){S.dir=[0,0];emit("dir",S.dir)}
    requestAnimationFrame(poll)}
  addEventListener("gamepadconnected",e=>{S.ids.set(e.gamepad.index,e.gamepad.id);emit("connect",e.gamepad)});
  addEventListener("gamepaddisconnected",e=>{S.ids.delete(e.gamepad.index);emit("disconnect",e.gamepad)});
  requestAnimationFrame(poll);
  const name=id=>String(id||"").replace(/\s*\((?:STANDARD GAMEPAD|Vendor:)[^)]*\)/ig," ").replace(/\s+/g," ").trim()||"Control";
  return{FN,DEF,on:f=>listeners.add(f),off:f=>listeners.delete(f),learn(fn,cb){S.learn=fn;S.onLearn=cb},cancelLearn(){S.learn=null;S.onLearn=null},
    reset(){S.map=JSON.parse(JSON.stringify(DEF));save()},map:()=>S.map,count:()=>pads().length,names:()=>pads().map(g=>name(g.id)),
    recent:ms=>performance.now()-S.used<(ms||8000),name}})();

