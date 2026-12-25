// Placa virtual HAL-2 + banco de pruebas, dibujado en canvas 1920x1080
(function(g){'use strict';
const B={x:36,y:150,w:1236,h:716};
const CH=[ // id,x,y,w,h,label,sub,kind, act
 ['U1',604,34,44,150,'ASA-16','P00700980','dip','vru'],['U2',604,196,44,126,'SSI-263AP','T 8429','dip','ssi'],
 ['U30',1120,28,44,126,'COP421L','TQ-COP','dip','cop'],
 ['U35',86,470,52,150,'6264','NVRAM 8K','eprom','ram'],['U33',152,470,52,150,'27256','BIOS U33','label','rom'],['U34',218,470,52,150,'2764','SYS U34','label','sys'],
 ['U32',330,430,58,232,'Z80A CPU','Z8400A PS','dip','cpu'],
 ['U20',748,456,58,220,'MC6803P','VRU','dip','vru'],['U41',930,500,56,158,'6264','VOICE RAM','eprom','vru'],['U42',1002,500,56,158,'6264','VOICE RAM','eprom','vru'],['U40',1010,316,52,130,'2764','','orange','vru'],
 ['U21',420,430,30,104,'LS138','I/O DEC','dip','io'],['U22',420,552,30,104,'LS245','DATA','dip','cpu'],['U23',470,430,30,104,'LS373','ADDR','dip','cpu'],['U24',470,552,30,104,'LS138','MEM DEC','dip','rom'],
 ['U25',520,430,30,104,'LS374','LD OUT','dip','ld'],['U26',520,552,30,104,'LS244','LD IN','dip','ld'],['U16',570,430,30,104,'LS174','COP CMD','dip','cop'],['U17',570,552,30,104,'LS374','COP LAT','dip','cop'],
 ['U27',620,430,30,104,'LS374','SOFT DIP','dip','io'],['U28',620,552,30,104,'LS244','DIP IN','dip','io'],['U29',690,430,30,104,'LS74','IRQ FF','dip','irq'],['U31',690,552,30,104,'NE555','INTRQ','dip','irq'],
 ['U10',440,300,28,92,'LS04','','dip','cpu'],['U11',490,300,28,92,'LS32','','dip','cpu'],['U12',540,300,28,92,'LS00','','dip','irq'],['U13',700,300,28,92,'LS157','','dip','vru'],['U14',750,300,28,92,'LS157','','dip','vru'],['U15',800,300,28,92,'LS245','','dip','vru'],['U18',850,300,28,92,'LS374','','dip','vru'],['U19',900,300,28,92,'LS138','','dip','vru'],
 ['U3',470,60,30,88,'LM324','','dip','ssi'],['U4',530,60,26,70,'LM386','SPK','dip','ssi'],['U5',850,456,30,96,'LS04','','dip','vru'],['U6',850,570,30,96,'LS14','EXT','dip','ld']];
const PT=(()=>{const m={};for(const c of CH)m[c[0]]=c;return m;})();
let S=null;const F='"IBM Plex Mono",monospace',D='Michroma,sans-serif';
function rr(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
function poly(){return new Path2D('M60 0H1176V170H1236V520H1176V716H300V700H20V430H0V250H20V20H60Z');}
let seed=7;const R=()=>(seed=(seed*16807)%2147483647)/2147483647;
function chip(c,k){const[id,x,y,w,h,l,sub,kind]=k;const n=Math.max(4,Math.round(h/11));
 c.fillStyle='#b9bcb4';for(let i=0;i<n;i++){const py=y+6+i*(h-12)/(n-1);c.fillRect(x-5,py-1.6,w+10,3.2);}
 c.fillStyle='rgba(0,0,0,.45)';c.fillRect(x+3,y+4,w,h);const gr=c.createLinearGradient(x,0,x+w,0);
 const cer=kind!=='dip';gr.addColorStop(0,cer?'#3a3136':'#1b1c1e');gr.addColorStop(.18,cer?'#544850':'#2c2e31');gr.addColorStop(1,cer?'#352c31':'#141517');c.fillStyle=gr;c.fillRect(x,y,w,h);
 c.fillStyle='#0c0d0e';c.beginPath();c.arc(x+w/2,y,5,0,Math.PI);c.fill();
 if(kind==='label'||kind==='orange'){c.fillStyle='#eceae2';c.fillRect(x+4,y+22,w-8,h-44);if(kind==='orange'){c.fillStyle='#f0642a';c.beginPath();c.arc(x+w/2,y+h/2,20,0,7);c.fill();c.fillStyle='#4a1505';c.font='600 9px '+F;c.textAlign='center';c.fillText('1985',x+w/2,y+h/2-1);c.fillText('VRU-2',x+w/2,y+h/2+10);}}
 else if(kind==='eprom'){c.fillStyle='#8d7f86';c.beginPath();c.arc(x+w/2,y+h/2,0,0,7);c.fill();}
 c.save();c.translate(x+w/2,y+h/2);c.rotate(-Math.PI/2);c.textAlign='center';c.textBaseline='middle';const big=w>40;
 if(kind==='label'){c.fillStyle='#1a2c8a';c.font='700 17px '+F;c.fillText(id,0,-7);c.font='600 10px '+F;c.fillText(l+' '+(id==='U33'?'32K':'8K'),0,10);}
 else if(kind!=='orange'){c.fillStyle='#c9ccc6';c.font=(big?'600 13px ':'600 11px ')+F;c.fillText(l,0,sub?(big?-7:-5):0);if(sub){c.fillStyle='#8f938e';c.font=(big?'11px ':'9px ')+F;c.fillText(sub,0,big?9:7);}}c.restore();
 c.fillStyle='rgba(235,245,225,.85)';c.font='600 9px '+F;c.textAlign='left';c.textBaseline='alphabetic';c.fillText(id,x,y-8);}
function cap(c,x,y,r){c.fillStyle='rgba(0,0,0,.4)';c.beginPath();c.arc(x+3,y+4,r,0,7);c.fill();c.fillStyle='#17181a';c.beginPath();c.arc(x,y,r,0,7);c.fill();c.fillStyle='#c7cace';c.beginPath();c.arc(x,y,r*.78,0,7);c.fill();c.strokeStyle='#8d9196';c.lineWidth=1;c.beginPath();c.moveTo(x-r*.5,y);c.lineTo(x+r*.5,y);c.moveTo(x,y-r*.5);c.lineTo(x,y+r*.5);c.stroke();}
function res(c,x,y,v){c.strokeStyle='#c9ccc6';c.lineWidth=1.4;c.beginPath();if(v){c.moveTo(x,y-12);c.lineTo(x,y+12);}else{c.moveTo(x-12,y);c.lineTo(x+12,y);}c.stroke();c.fillStyle='#cfa978';if(v)c.fillRect(x-2.8,y-7,5.6,14);else c.fillRect(x-7,y-2.8,14,5.6);const col=['#7b3f1a','#111','#c22','#c9a227','#2a5db0','#e67e22'];for(let i=0;i<4;i++){c.fillStyle=col[R()*6|0];if(v)c.fillRect(x-2.8,y-5.5+i*3.4,5.6,1.5);else c.fillRect(x-5.5+i*3.4,y-2.8,1.5,5.6);}}
function sink(c,x,y,l){c.fillStyle='rgba(0,0,0,.45)';c.fillRect(x+6,y+8,128,112);c.fillStyle='#101112';c.fillRect(x,y,128,112);c.fillStyle='#1d1f21';for(let i=0;i<8;i++){c.fillRect(x+4+i*15.6,y-12,9,26);c.fillRect(x+4+i*15.6,y+98,9,26);}c.strokeStyle='#2b2d30';c.strokeRect(x+20,y+20,88,72);c.fillStyle='#a9adb2';c.fillRect(x+48,y+30,32,24);c.fillStyle='#17181a';c.fillRect(x+44,y+52,40,26);c.fillStyle='#17181a';c.beginPath();c.arc(x+64,y+40,5,0,7);c.fill();c.fillStyle='#c9ccc6';c.font='600 9px '+F;c.textAlign='center';c.fillText(l,x+64,y+69);}
function bench(c){const W=1920,H=1080;c.fillStyle='#14161b';c.fillRect(0,0,W,H);const gl=c.createRadialGradient(620,520,80,620,520,1100);gl.addColorStop(0,'#2b3038');gl.addColorStop(1,'#101217');c.fillStyle=gl;c.fillRect(0,0,W,H);
 c.save();c.globalAlpha=.09;c.translate(0,0);for(let i=0;i<6;i++){c.fillStyle='#3a57ff';c.beginPath();const x=-500+i*420;c.moveTo(x,0);c.lineTo(x+120,0);c.lineTo(x+900,1080);c.lineTo(x+700,1080);c.fill();}c.restore();}
function stat(){seed=7;const cv=document.createElement('canvas');cv.width=1920;cv.height=1080;const c=cv.getContext('2d');bench(c);
 // titulo
 c.fillStyle='#e9eefc';c.font='24px '+D;c.textAlign='left';c.textBaseline='alphabetic';c.fillText('HALCYON',44,66);c.fillStyle='#7f8cff';c.font='13px '+D;c.fillText('CLON HAL-2',222,66);c.fillStyle='#8b93a6';c.font='14px '+F;c.fillText('placa virtual en tiempo real  /  Z80A 4 MHz + COP421L + SSI-263 + ASA-16',44,96);
 c.save();c.translate(B.x,B.y);const P=poly();c.save();c.shadowColor='rgba(0,0,0,.7)';c.shadowBlur=40;c.shadowOffsetY=18;c.fillStyle='#0b5a34';c.fill(P);c.restore();
 const gr=c.createLinearGradient(0,0,B.w,B.h);gr.addColorStop(0,'#13784a');gr.addColorStop(.5,'#0d6a3f');gr.addColorStop(1,'#0a5734');c.fillStyle=gr;c.fill(P);c.save();c.clip(P);
 // pistas
 c.lineCap='round';for(let i=0;i<360;i++){let x=20+R()*1180,y=10+R()*690;c.strokeStyle=i%3?'rgba(60,170,112,.42)':'rgba(5,52,30,.55)';c.lineWidth=1.6;c.beginPath();c.moveTo(x,y);const v=R()<.5;for(let k=0;k<3;k++){const d=(R()-.5)*190;if(v===(k%2===0))y+=d;else x+=d;c.lineTo(x,y);const e=(R()<.5?-1:1)*8;x+=e;y+=Math.abs(e);c.lineTo(x,y);}c.stroke();c.fillStyle='#c5cfae';c.beginPath();c.arc(x,y,2.4,0,7);c.fill();c.fillStyle='#0a4a2c';c.beginPath();c.arc(x,y,1,0,7);c.fill();}
 for(let b=0;b<8;b++){c.strokeStyle='rgba(84,196,136,.55)';c.lineWidth=1.7;c.beginPath();c.moveTo(76,640+b*5);c.lineTo(720+b*4,640+b*5+28*0);c.lineTo(735+b*4,655+b*5);c.lineTo(1120,655+b*5);c.stroke();c.beginPath();c.moveTo(80,452-b*4);c.lineTo(1080+b*5,452-b*4);c.lineTo(1100+b*5,432-b*4);c.lineTo(1100+b*5,200);c.stroke();}
 c.fillStyle='rgba(13,84,50,.9)';c.fillRect(706,26,250,226);for(let i=0;i<24;i++){c.strokeStyle='rgba(70,180,120,.35)';c.strokeRect(712+i*4.6,32+i*4,238-i*9.2,214-i*8);}
 c.restore();c.strokeStyle='rgba(160,235,190,.35)';c.lineWidth=2;c.stroke(P);
 for(const[x,y]of[[84,24],[1150,24],[40,680],[1150,690],[470,690]]){c.fillStyle='#d9d3b0';c.beginPath();c.arc(x,y,9,0,7);c.fill();c.fillStyle='#14161b';c.beginPath();c.arc(x,y,5,0,7);c.fill();}
 // conector de expansion dorado
 c.fillStyle='#0a5734';c.fillRect(-14,440,30,250);for(let i=0;i<22;i++){c.fillStyle='#d8b24a';c.fillRect(-14,446+i*11,30,7);}
 for(let i=0;i<3;i++){c.fillStyle='#121316';c.fillRect(100+i*58,26,46,110);c.fillStyle='#24262a';c.fillRect(104+i*58,26,10,110);c.fillStyle='#aeb3b8';c.save();c.translate(128+i*58,81);c.rotate(-Math.PI/2);c.font='600 10px '+F;c.textAlign='center';c.fillText('2200uF 25V',0,4);c.restore();}
 sink(c,96,178,'7805');sink(c,250,178,'7812');cap(c,400,70,15);cap(c,404,120,13);cap(c,420,200,15);cap(c,690,250,14);cap(c,700,70,16);cap(c,1090,210,13);cap(c,300,400,12);
 c.fillStyle='#2b6ee0';c.fillRect(500,170,26,26);c.fillStyle='#e8ecf4';c.beginPath();c.arc(513,183,7,0,7);c.fill();c.fillStyle='#d8dcd4';c.font='600 9px '+F;c.textAlign='left';c.fillText('VOZ',499,208);
 for(let i=0;i<34;i++)res(c,430+(i%7)*24,222+((i/7)|0)*13*1.0,0);for(let i=0;i<16;i++)res(c,560+(i%2)*18,170+(i>>1)*16,1);for(let i=0;i<12;i++)res(c,980+(i%6)*20,206+((i/6)|0)*28,1);for(let i=0;i<14;i++)res(c,100+i*22,664,1);
 for(let i=0;i<26;i++){c.fillStyle='#d9822b';c.beginPath();c.ellipse(424+i*27,416,6,4,0,0,7);c.fill();}
 c.fillStyle='#f1efe6';c.fillRect(746,54,170,82);c.fillStyle='#1b1b1b';c.font='700 14px '+F;c.textAlign='left';c.fillText('HAL-2 CPU BOARD',756,76);c.font='600 12px '+F;c.fillText('700-0017-00 CLON',756,96);c.fillText('S/N 00001 REV A',756,114);c.fillText('TELETRONICS',756,130);
 c.fillStyle='#c4cac2';c.fillRect(960,600+70,110,10);
 for(const k of CH)chip(c,k);
 // conector de cartucho + LD DIN + leds
 c.fillStyle='#0d0e10';c.fillRect(1206,196,44,308);for(let i=0;i<25;i++){c.fillStyle='#caa642';c.fillRect(1210,204+i*12,10,6);}
 c.fillStyle='#e9f5e6';c.font='600 9px '+F;c.fillText('J2 CARTUCHO',1128,164);c.fillText('J3 LD I/O',1096,560);c.fillText('J5 TECLADO',1096,660);c.fillText('J4 MIC',1010,20);
 c.fillStyle='#17181b';c.beginPath();c.arc(1130,600,28,0,7);c.fill();c.strokeStyle='#7d8288';c.lineWidth=3;c.stroke();for(let i=0;i<8;i++){const a=.6+i*.72;c.fillStyle='#d8b24a';c.beginPath();c.arc(1130+Math.cos(a)*16,600+Math.sin(a)*16,3,0,7);c.fill();}
 c.fillStyle='#e8e6df';c.fillRect(1090,670,84,14);for(let i=0;i<7;i++){c.fillStyle='#8b8b86';c.fillRect(1094+i*12,674,5,6);}
 c.fillStyle='#e9f5e6';['+5','+12','-12','RUN'].forEach((t,i)=>c.fillText(t,350+i*26,166));c.restore();
 // paneles
 const pan=(x,y,w,h,t)=>{c.fillStyle='rgba(9,11,16,.82)';rr(c,x,y,w,h,8);c.fill();c.strokeStyle='rgba(126,140,255,.28)';c.lineWidth=1.2;c.stroke();c.fillStyle='#8f9bff';c.font='11px '+D;c.textAlign='left';c.fillText(t,x+14,y+22);};
 c.fillStyle='#0a0b0d';rr(c,1306,30,584,452,16);c.fill();c.strokeStyle='#2c3038';c.lineWidth=2;c.stroke();
 pan(1306,498,584,200,'REPRODUCTOR LASERDISC');pan(1306,712,584,150,'TABLERO LED / MODO');
 pan(36,884,420,176,'Z80');pan(470,884,410,176,'VOZ SSI-263 / VOTRAX SC-01');pan(894,884,398,176,'RECONOCEDOR DE VOZ ASA-16');pan(1306,876,584,184,'BUS / ANALIZADOR');
 return cv;}
const SEG=[0x3f,6,0x5b,0x4f,0x66,0x6d,0x7d,7,0x7f,0x6f,0x77,0x7c,0x39,0x5e,0x79,0];
function digit(c,x,y,h,v,on){const w=h*.55,t=h*.11,m=SEG[v]||0;const s=[[x+t,y,w-2*t,t],[x+w-t,y+t,t,h/2-t*1.5],[x+w-t,y+h/2+t/2,t,h/2-t*1.5],[x+t,y+h-t,w-2*t,t],[x,y+h/2+t/2,t,h/2-t*1.5],[x,y+t,t,h/2-t*1.5],[x+t,y+h/2-t/2,w-2*t,t]];for(let i=0;i<7;i++){c.fillStyle=m>>i&1?on:'rgba(255,60,40,.08)';c.fillRect(...s[i]);}}
const PH=["PA","E","E1","Y","YI","AY","IE","I","A","AI","EH","EH1","AE","AE1","AH","AH1","W","O","OU","OO","IU","IU1","U","U1","UH","UH1","UH2","UH3","ER","R","R1","R2","L","L1","LF","W","B","D","KV","P","T","K","HV","HVC","HF","HFC","HN","Z","S","J","SCH","V","F","THV","TH","M","N","NG",":A",":OH",":U",":UH","E2","LB"];
const glow={};
function draw(c,m,st){ // st: {video,hist,phon,say,vband,wave,cart,disc,on,pcs,time}
 if(!S)S=stat();c.drawImage(S,0,0);const a=m.act,L=m.ld;const on=st.on;
 const mx={cpu:on?1:0,rom:1,sys:1,ram:900,cop:300,io:500,ssi:40,ld:60,irq:200,vru:1};
 const lv={cpu:on?.85:0,rom:st.pcs.rom,sys:st.pcs.sys,ram:Math.min(1,a.ram/260),cop:Math.min(1,.25*on+a.cop/12),io:Math.min(1,a.io/60),ssi:Math.min(1,a.ssi/16),ld:Math.min(1,a.ld/8),irq:Math.min(1,.2*on+(m.irqs||0)/14),vru:st.vlev||0,cart:st.pcs.cart};
 for(const k in lv)glow[k]=Math.max(lv[k],(glow[k]||0)*.82);
 c.save();c.translate(B.x,B.y);
 // cartucho
 if(m.cartIn){c.fillStyle='rgba(0,0,0,.5)';c.fillRect(1226,206,0,0);}
 c.globalCompositeOperation='screen';
 // buses
 const t=st.time*60;const bus=(pts,lev,col)=>{if(lev<.03)return;for(let b=0;b<8;b++){c.strokeStyle=col;c.globalAlpha=lev*(.25+.6*((Math.sin(t*.9+b*2.3)+1)/2));c.lineWidth=2;c.beginPath();pts(b);c.stroke();}c.globalAlpha=1;};
 bus(b=>{c.moveTo(76,640+b*5);c.lineTo(720+b*4,640+b*5);c.lineTo(735+b*4,655+b*5);c.lineTo(1120,655+b*5);},glow.cpu*.9,'#ffcf5a');
 bus(b=>{c.moveTo(80,452-b*4);c.lineTo(1080+b*5,452-b*4);c.lineTo(1100+b*5,432-b*4);c.lineTo(1100+b*5,200);},glow.cpu*.7+glow.cart*.3,'#59d7ff');
 const colr={vru:'#ff6ad5',ssi:'#ff9d3b',cop:'#7dff8a',ram:'#ffd257',rom:'#59d7ff',sys:'#59d7ff',cpu:'#ffffff',io:'#b6a4ff',ld:'#ff5a4e',irq:'#fff27a'};
 for(const k of CH){const l=glow[k[8]]||0;if(l<.04)continue;const cx=k[1]+k[3]/2,cy=k[2]+k[4]/2,r=k[4]*.75;const gr=c.createRadialGradient(cx,cy,2,cx,cy,r);gr.addColorStop(0,colr[k[8]]);gr.addColorStop(1,'rgba(0,0,0,0)');c.globalAlpha=l*.5;c.fillStyle=gr;c.fillRect(cx-r,cy-r,2*r,2*r);}
 c.globalAlpha=1;c.globalCompositeOperation='source-over';
 [on,on,on,on&&(st.time*4&1)].forEach((q,i)=>{c.fillStyle=q?'#9dff3c':'#1c3a16';c.save();if(q){c.shadowColor='#9dff3c';c.shadowBlur=18;}c.fillRect(352+i*26,172,12,18);c.restore();});
 c.restore();
 if(m.cartIn){c.save();c.translate(1238,330);c.shadowColor='rgba(0,0,0,.6)';c.shadowBlur=16;const cg=c.createLinearGradient(0,0,64,0);cg.addColorStop(0,'#3b3e48');cg.addColorStop(1,'#22242b');c.fillStyle=cg;rr(c,0,0,62,342,6);c.fill();c.shadowBlur=0;c.strokeStyle='#5a5f6e';c.lineWidth=1.5;c.stroke();c.fillStyle='#5a58e8';c.fillRect(12,2,9,338);c.save();c.translate(46,171);c.rotate(-Math.PI/2);c.textAlign='center';c.fillStyle='#e9ecf6';c.font='13px '+D;c.fillText(st.cart,0,0);c.restore();if(glow.cart>.05){c.globalAlpha=glow.cart*.7;c.fillStyle='#59d7ff';c.fillRect(2,20,5,300);}c.restore();}
 // tv
 if(st.video){try{c.drawImage(st.video,1326,50,544,412);}catch(e){}}else if(st.hole!==true){c.fillStyle='#05060a';c.fillRect(1326,50,544,412);}
 // reproductor
 c.textAlign='left';const X=1306,Y=498;c.fillStyle='#17191d';rr(c,X+16,Y+36,552,148,6);c.fill();c.fillStyle='#0c0d10';c.fillRect(X+30,Y+50,300,8);
 c.save();c.beginPath();c.rect(X+30,Y+58,300,112);c.clip();const cx=X+180,cy=Y+214-(st.tray||0)*0;c.fillStyle='#07080a';c.fillRect(X+30,Y+58,300,112);if(m.disc.present){const an=st.spin;for(let i=0;i<40;i++){const a0=an+i*Math.PI/20;const h=(i*18+st.time*40)%360;c.fillStyle=`hsl(${h} 45% ${58+18*Math.sin(i*1.7)}%)`;c.beginPath();c.moveTo(cx,cy);c.arc(cx,cy,146,a0,a0+.17);c.fill();}c.fillStyle=st.disc==='NFL'?'#e8e4da':'#d9913c';c.beginPath();c.arc(cx,cy,56,0,7);c.fill();c.fillStyle='#0b0c0e';c.beginPath();c.arc(cx,cy,14,0,7);c.fill();c.save();c.translate(cx,cy);c.rotate(-.35+Math.sin(an)*.2);c.fillStyle='#241405';c.font='700 13px '+F;c.textAlign='center';c.fillText(st.disc||'',0,-36);c.fillText('LADO '+m.disc.side,0,-22);c.restore();}c.restore();
 c.fillStyle='#ff4a38';c.font='700 34px '+F;c.fillText(String(L.frame).padStart(5,'0'),X+350,Y+92);c.font='600 12px '+F;c.fillStyle='#98a0b4';c.fillText('CUADRO',X+350,Y+60);c.fillText('LADO',X+488,Y+60);c.fillStyle='#ff4a38';c.font='700 34px '+F;c.fillText(m.disc.present?m.disc.side:'-',X+494,Y+92);
 const md={play:'PLAY',still:'STILL',search:'SEARCH',park:'PARK'}[L.mode]||L.mode;['PLAY','STILL','SEARCH'].forEach((t,i)=>{const q=md===t;c.fillStyle=q?'#ffb13b':'#2a2d34';rr(c,X+350+i*72,Y+108,66,22,3);c.fill();c.fillStyle=q?'#1a1003':'#7f8696';c.font='600 12px '+F;c.textAlign='center';c.fillText(t,X+383+i*72,Y+123);});c.textAlign='left';c.fillStyle='#98a0b4';c.font='13px '+F;c.fillText('AUDIO  1/L '+(L.a1?'ON ':'off')+'  2/R '+(L.a2?'ON':'off'),X+350,Y+156);c.fillText('EST '+L.status.toString(16).toUpperCase().padStart(2,'0')+'h',X+350,Y+174);
 // digitos
 const X2=1306,Y2=712;for(let i=0;i<8;i++){digit(c,X2+22+i*34+(i>5?14:0)+(i>1?8:0)+(i>3?8:0),Y2+36,38,m.digits[i],'#ff3b28');digit(c,X2+22+i*34+(i>5?14:0)+(i>1?8:0)+(i>3?8:0),Y2+92,38,m.digits[8+i],'#ff3b28');}
 c.fillStyle='#98a0b4';c.font='13px '+F;const mode=m.mem[0xbe52];c.fillText('DEN1',X2+318,Y2+60);c.fillText('DEN2',X2+318,Y2+116);c.fillStyle='#e9eefc';c.font='13px '+D;c.fillText(mode===1?'CASA':mode===2?'ARCADE':'- - -',X2+392,Y2+62);c.fillStyle='#98a0b4';c.font='13px '+F;c.fillText('DIP '+m.dswA.toString(2).padStart(8,'0'),X2+392,Y2+92);c.fillText('CREDITO '+(m.mem[0xbe0d]||0).toString(16).padStart(2,'0'),X2+392,Y2+116);
 // z80
 const z=m.cpu,hx=(v,n)=>v.toString(16).toUpperCase().padStart(n,'0');c.font='600 17px '+F;c.fillStyle='#dfe6ff';c.fillText('PC '+hx(z.pc,4)+'  SP '+hx(z.sp,4),52,936);c.fillText('AF '+hx(z.af,4)+'  BC '+hx(z.bc,4),52,962);c.fillText('DE '+hx(z.de,4)+'  HL '+hx(z.hl,4),52,988);c.fillText('IX '+hx(z.ix,4)+'  IY '+hx(z.iy,4),52,1014);
 c.font='13px '+F;const w=z.pc<0x8000?'U33 BIOS RDI':z.pc<0xa000?'U34 SISTEMA':z.pc<0xc000?'RAM':'CARTUCHO';c.fillStyle='#59d7ff';c.fillText(w,52,1042);c.fillStyle='#98a0b4';let s='';for(let i=0;i<6;i++)s+=hx(m.mem[z.pc+i&0xffff],2)+' ';c.fillText(s,180,1042);
 [['IRQ',z.irq],['TIMER',!m.tint],['DATA',!m.dint],['A/R',!m.sreq],['VRU',m.vru.ready]].forEach((q,i)=>{c.fillStyle=q[1]?'#fff27a':'#2a2d34';rr(c,322,922+i*24,14,14,3);c.fill();c.fillStyle='#98a0b4';c.fillText(q[0],344,934+i*24);});
 // voz
 c.save();c.beginPath();c.rect(480,912,390,140);c.clip();c.strokeStyle='#ff9d3b';c.lineWidth=1.6;c.beginPath();const wv=st.wave;for(let i=0;i<380;i++){const v=wv?wv[(st.wi+Math.floor(i*wv.length/380))%wv.length]:0;const y=948-Math.max(-1,Math.min(1,v*1.6))*26;i?c.lineTo(484+i,y):c.moveTo(484+i,y);}c.stroke();
 c.font='600 18px '+F;let x=860;for(let i=st.phon.length-1;i>=0&&x>470;i--){const p=PH[st.phon[i]];const ww=c.measureText(p).width+12;x-=ww;c.fillStyle=i===st.phon.length-1?'#ffd9a8':'rgba(255,157,59,'+(.75-.05*(st.phon.length-i))+')';c.fillText(p,x,1002);}
 c.fillStyle='#e9eefc';c.font='14px '+F;const sy=(st.say||'').trim();c.fillText(sy.length>45?sy.slice(-45):sy,484,1036);c.restore();
 // vru
 for(let i=0;i<16;i++){const v=st.vband?st.vband[i]:0;const h=Math.max(2,v*92);c.fillStyle=v>.7?'#ff6ad5':'#a44fd0';c.fillRect(910+i*15,1016-h,10,h);}
 c.fillStyle='#98a0b4';c.font='13px '+F;c.fillText('MIC '+(m.vru.mic?'OK':'--'),1168,934);c.fillText(['APAGADO','GRABANDO','ESCUCHANDO','BORRADO'][m.vru.mode]||'',1168,958);c.fillText('HUELLAS '+(st.ntpl||0),1168,982);c.fillStyle='#ffb8ec';c.font='600 15px '+F;c.fillText(st.heard||'',910,1042);
 // historial
 c.save();c.beginPath();c.rect(1312,904,572,152);c.clip();c.font='14px '+F;const H=st.hist;for(let i=0;i<Math.min(7,H.length);i++){const e=H[H.length-1-i];c.globalAlpha=1-i*.12;c.fillStyle=e.c||'#c9d2ea';c.fillText(e.t,1322,1046-i*21);}c.restore();c.globalAlpha=1;
}
g.HBoard={draw,B,PH};})(window);
