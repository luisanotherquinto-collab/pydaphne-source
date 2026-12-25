// Banco de stills agregados (cuadros 60001+): lo unico nuevo en los discos
(function(g){'use strict';
const W=640,H=480,F='"IBM Plex Sans Condensed","Arial Narrow",sans-serif';
const VN=/*VOCNFL*/[];
function bg(c,col){c.fillStyle=col;c.fillRect(0,0,W,H);c.globalAlpha=.05;c.fillStyle='#fff';for(let y=0;y<H;y+=3)c.fillRect(0,y,W,1);c.globalAlpha=1;}
function txt(c,s,x,y,sz,al,plain){c.font='italic 700 '+sz+'px '+F;c.textAlign=al||'center';c.textBaseline='middle';c.lineJoin='round';if(!plain){c.fillStyle='#0a3a12';c.fillText(s,x+sz*.07,y+sz*.07);c.strokeStyle='#1c7a28';c.lineWidth=sz*.13;c.strokeText(s,x,y);}c.fillStyle='#e2e034';c.fillText(s,x,y);}
function helmet(c,x,y,s,col){c.save();c.translate(x,y);c.scale(s,s);c.lineJoin='round';c.strokeStyle='#1c7a28';c.lineWidth=5;c.fillStyle=col||'#e2e034';c.beginPath();c.moveTo(-24,14);c.bezierCurveTo(-34,-22,-8,-34,8,-30);c.bezierCurveTo(28,-26,30,-6,26,2);c.lineTo(8,4);c.lineTo(4,18);c.bezierCurveTo(-4,24,-18,22,-24,14);c.closePath();c.stroke();c.fill();c.strokeStyle='#e2e034';c.lineWidth=3;c.beginPath();c.moveTo(8,8);c.lineTo(32,10);c.lineTo(28,22);c.lineTo(6,18);c.moveTo(20,9);c.lineTo(18,20);c.stroke();c.fillStyle='#1c7a28';c.beginPath();c.arc(-4,4,4,0,7);c.fill();c.restore();}
function ball(c,x,y,s){c.save();c.translate(x,y);c.scale(s,s);c.fillStyle='#e2e034';c.strokeStyle='#1c7a28';c.lineWidth=4;c.beginPath();c.ellipse(0,0,24,14,0,0,7);c.stroke();c.fill();c.lineWidth=2.4;c.beginPath();c.moveTo(-10,0);c.lineTo(10,0);for(let i=-8;i<=8;i+=4){c.moveTo(i,-4);c.lineTo(i,4);}c.stroke();c.restore();}
const SH={1:'t',2:'c',3:'s',4:'p'};
function shape(c,n,x,y,r){c.strokeStyle='#f4f4f0';c.lineWidth=2.6;c.beginPath();if(n===1){c.moveTo(x,y-r*1.15);c.lineTo(x+r*1.1,y+r*.8);c.lineTo(x-r*1.1,y+r*.8);c.closePath();}else if(n===2)c.arc(x,y,r,0,7);else if(n===3)c.rect(x-r*.9,y-r*.9,r*1.8,r*1.8);else for(let i=0;i<5;i++){const a=-Math.PI/2+i*Math.PI*.4;c[i?'lineTo':'moveTo'](x+Math.cos(a)*r*1.1,y+Math.sin(a)*r*1.1);}if(n===4)c.closePath();c.stroke();c.fillStyle='#f4f4f0';c.font='700 '+Math.round(r*1.15)+'px Georgia,serif';c.textAlign='center';c.textBaseline='middle';c.fillText(n,x,y+(n===1?r*.15:0)+1);}
function menu(c,title,its){bg(c,'#0b0d0c');c.fillStyle='#4b5be8';c.font='34px Michroma,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(title,W/2,96);c.fillStyle='#f4f4f0';its.forEach((s,i)=>{const y=212+i*92;shape(c,i+1,150,y,26);c.fillStyle='#f4f4f0';c.font='700 34px Georgia,"Times New Roman",serif';c.textAlign='left';c.textBaseline='middle';c.fillText(s[0],206,y-(s[1]?8:0));if(s[1]){c.font='italic 18px Georgia,serif';c.fillStyle='#a7adc4';c.fillText(s[1],208,y+22);}});}
const BL='#2a62de';
function lines(c,a,sz){bg(c,BL);const n=a.length,l=sz*1.55;a.forEach((s,i)=>txt(c,s,W/2,H/2+(i-(n-1)/2)*l,sz));}
const OFF=[['W','SCREEN'],['E','SHORT PASS'],['R','MEDIUM PASS'],['T','BOMB'],['Y','OPTION'],['U','MIDDLE RUN'],['I','END RUN'],['O','DRAW'],['6','QB SNEAK'],['5','FIELD GOAL'],['4','PUNT']];
const DEF=[['X','CONTAIN'],['C','STACK'],['V','BLITZ'],['B','PREVENT'],['N','STANDARD']];
function key(c,k,x,y){c.fillStyle='#0a3a12';c.beginPath();c.roundRect(x-17,y-17,36,36,6);c.fill();c.fillStyle='#e2e034';c.beginPath();c.roundRect(x-19,y-19,36,36,6);c.fill();c.fillStyle='#123c9c';c.font='700 24px '+F;c.textAlign='center';c.textBaseline='middle';c.fillText(k,x-1,y);}
function still(c,n){c.save();c.setTransform(c.canvas.width/W,0,0,c.canvas.height/H,0,0);const T=['CHARGERS','RAIDERS'];
 if(n===60001)menu(c,'HALCYON',[['HOME PLAY','juego libre, voz, historia y trailers'],['ARCADE PLAY','con monedas y tiempo limitado']]);
 else if(n===60002||n===60003){lines(c,['PLEASE TURN','VIDEODISC','TO SIDE '+(n-60001)],56);}
 else if(n===60004)lines(c,['INSERT','CARTRIDGE'],64);
 else if(n===60005){bg(c,BL);ball(c,W/2,110,1.8);txt(c,'INSERT COIN',W/2,230,72);txt(c,'ONE COIN = ONE QUARTER',W/2,330,34);}
 else if(n===60006){lines(c,['DO YOU WANT','TO MAKE A','VOICE PRINT?'],56);}
 else if(n===60010||n===60011){bg(c,BL);txt(c,T[n-60010]+' OFFENSE',W/2,70,42);OFF.forEach((o,i)=>{const col=i<6?0:1,y=134+(i%6)*53;key(c,o[0],col?356:56,y);txt(c,o[1],(col?356:56)+34,y+1,31,'left');});}
 else if(n===60012||n===60013){bg(c,BL);txt(c,T[n-60012]+' DEFENSE',W/2,78,44);DEF.forEach((o,i)=>{const y=156+i*58;key(c,o[0],190,y);txt(c,o[1],232,y+1,40,'left');});}
 else if(n===60014||n===60015){bg(c,BL);helmet(c,W/2,84,1.25,n===60014?'#f4f4f4':'#aeb4bc');txt(c,'THE '+T[n-60014],W/2,206,64);txt(c,'HAVE THE BALL',W/2,300,64);ball(c,W/2,398,1.1);}
 else if(n===60016||n===60017){bg(c,'#0f7a34');txt(c,'TOUCHDOWN',W/2,180,96);txt(c,T[n-60016],W/2,300,66);ball(c,W/2,400,1.4);}
 else if(n===60018)lines(c,['THE KICK','IS GOOD!'],76);else if(n===60019)lines(c,['THE KICK','IS NO GOOD'],70);
 else if(n>=60020&&n<=60023)lines(c,[['FIRST','SECOND','THIRD','FOURTH'][n-60020],'QUARTER'],84);
 else if(n===60024)lines(c,['HALFTIME'],96);else if(n===60025)lines(c,['END OF','THE GAME'],78);
 else if(n===60026){lines(c,['DO YOU WANT','TO PLAY','AGAINST ME?'],58);}
 else if(n===60027){lines(c,['DO YOU WANT','TO BE THE','CHARGERS?'],60);}
 else if(n===60028)lines(c,['PUNT'],110);else if(n===60030)lines(c,['INTERCEPTION!'],74);else if(n===60031)lines(c,['FUMBLE!'],104);else if(n===60032)lines(c,['SAFETY'],104);else if(n===60033)lines(c,['TIME OUT'],96);
 else if(n>=60040&&n<60040+VN.length){const w=VN[n-60040][1].split(' ');bg(c,BL);txt(c,'PLEASE REPEAT',W/2,90,40);txt(c,'THE WORD'+(w.length>1?'S':''),W/2,144,40);const ls=w.length>2?[w[0],w.slice(1).join(' ')]:w;ls.forEach((s,i)=>txt(c,s,W/2,280+(i-(ls.length-1)/2)*84,s.length>10?62:76));}
 else lines(c,['STILL '+n],50);
 c.restore();}
g.HStill=still;g.HVN=VN;})(window);
