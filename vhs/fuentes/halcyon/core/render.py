import asyncio,sys,base64,subprocess,numpy as np,cv2,json,time
from playwright.async_api import async_playwright
cart,T,out=sys.argv[1],float(sys.argv[2]),sys.argv[3]
R='/home/claude/w/';b=lambda p:base64.b64encode(open(R+p,'rb').read()).decode()
roms=dict(bios=b('rom/hal_u33.bin'),sys=b('rom/hal_u34.bin'),cop=b('roms/tq_cop.bin'),sc=b('roms/sc01.bin'),cart=b('rom/hal_%s.bin'%cart))
src={'thayer':('tq_link.mp4',[0,55368]),'nfl':('nfl_link.mp4',[0,55291])}[cart]
import re
html=open(R+'out/halcyon_emulador.html').read();css=''.join(re.findall(r'@font-face\{.*?\}',html))
js=''.join('\n;\n'+open(R+f).read().replace('/*VOCNFL*/[]',open(R+'rom/vocnfl.json').read()) for f in('core/z80.js','core/cop421.js','core/tqmachine.js','core/votrax.js','web/stills.js','web/vru.js','web/board.js','core/demo.js'))
page='<!DOCTYPE html><meta charset="utf-8"><style>'+css+'</style><canvas id=c width=1920 height=1080></canvas><span style="font-family:Michroma">a</span><span style="font-family:IBM Plex Mono;font-weight:600">a</span><span style="font-family:IBM Plex Mono">a</span><span style="font-family:IBM Plex Sans Condensed;font-weight:700;font-style:italic">a</span><script>'+js+'''
const D=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));const RO=__R__,CART="__C__";
const m=new HMachine({bios:D(RO.bios),sys:D(RO.sys),cart:D(RO.cart),cop:D(RO.cop)}),V=new Votrax(D(RO.sc));const cv=document.getElementById('c'),cx=cv.getContext('2d',{willReadFrequently:false});const sc=document.createElement('canvas');sc.width=640;sc.height=480;const sx=sc.getContext('2d');
const st={on:true,hist:[],phon:[],say:'',wave:new Float32Array(760),wi:0,pcs:{rom:0,sys:0,cart:0},cart:CART==='nfl'?'NFL FOOTBALL':"THAYER'S QUEST",disc:CART==='nfl'?'NFL':'THAYER',time:0,spin:0,heard:'',vband:new Float32Array(16),ntpl:0,hole:true};
const log=(t,c)=>{st.hist.push({t:(st.time.toFixed(1)+'s').padStart(7)+'  '+t,c});if(st.hist.length>40)st.hist.shift();};
let still=0,flip=0,cyc=0,smp=0,last=-9,up=0,uk=null,pk=0;const pcm=[];
m.ld.log=(c,n)=>log('LD  '+c+' '+n,c==='SEARCH'?'#ff8078':'#c9d2ea');m.ld.onmode=()=>{};const os=m.ld.command.bind(m.ld);
m.onphon=(p,d)=>{V.set(Votrax.MAP[p],d);if(p){st.phon.push(p);if(st.phon.length>24)st.phon.shift();last=st.time;}};
m.onspeech=()=>{const n=m.mem[0xa6d3];let s='';for(let i=0;i<=n;i++){const c=m.mem[0xa500+i];if(c>=32&&c<127)s+=String.fromCharCode(c);}raw=s;s=s.replace(/[\\/()#$%*]/g,'').replace(/\\s+/g,' ').trim();if(s&&s!==st.say){st.say=s;log('VOZ '+s.slice(0,52),'#ff9d3b');}};let raw='';
m.ontray=()=>{log('BANDEJA ABIERTA','#ffb13b');flip=110;};
const demo=CART==='nfl'?(()=>{const Q=[[/WANT TO PLAY N/,'1',90],[/SELECT 1, FOR/,'1',130],[/HOME PLAY/,'F3',560],[/AGAINST ME/,'1',60],[/BE THE CHARG/,'1',60],[/VOICE PRINT/,'0',60],[/OFFENSIVE/,'R',70],[/OFFENSIVE/,'I',70],[/OFFENSIVE/,'T',70],[/OFFENSIVE/,'W',70],[/OFFENSIVE/,'E',70],[/OFFENSIVE/,'I',70],[/OFFENSIVE/,'R',70]];let i=0,w=0,ls='';return(s)=>{if(i>=Q.length)return null;if(!Q[i][0].test(s)||(m.ld.mode!=='still'&&i!==2)){w=0;return null;}if(++w>=Q[i][2]){w=0;const k=Q[i][1];i++;return k;}return null;};})():makeDemo(m);
function step(){const target=(st.fn=(st.fn||0)+1)*4e6/29.97;for(const k in m.act)m.act[k]=0;let ro=0,sy=0,ca=0,fl=0;
 while(cyc<target){m.run(100);cyc+=100;const p=m.cpu.pc;p<0x8000?ro++:p<0xa000?sy++:p>=0xc000?ca++:0;let v=0;if(st.time-last<.35||V.va||V.fa)v=V.sample();pcm.push(Math.max(-32767,Math.min(32767,v*26000)));if(!(++smp&15)){st.wave[st.wi]=v;st.wi=(st.wi+1)%760;}
  if(smp%667===0){st.time=smp/40000;if(up&&--up===0)m.keys[uk]=0;const q=demo(raw||st.say,0);if(q){uk=q;m.keys[q]=1;up=12;log('TECLA '+({F1:'△1',F2:'○2',F3:'□3 / ENTER',F4:'⬠4'}[q]||q),'#e6ff3a');}
   if(CART!=='nfl'&&!pk&&st.time>89&&m.mem[0xbc81]===0xb&&m.ld.mode==='play'){pk=1;m.mem[0xbc81]=0x18;m.mem[0xbe03]|=1;log('SALTO DE PRUEBA A ILLES (LADO 2)','#9dff3c');}}}
 st.time=smp/40000;const t=(ro+sy+ca)||1;st.pcs={rom:ro/t,sys:sy/t,cart:Math.min(1,ca/t*3+(CART!=='nfl'?ro/t*.12:0))};
 if(flip){flip--;if(flip===60){m.disc.present=0;log('DISCO AFUERA','#ffb13b');}if(flip===0){m.disc.side^=3;m.disc.present=1;log('DISCO ADENTRO, LADO '+m.disc.side,'#ffb13b');}}
 if(m.disc.present)st.spin+=.3;const f=m.ld.frame,isS=f>=60000;if(isS){if(still!==f){HStill(sx,f);still=f;}st.video=sc;}else{st.video=null;still=0;}
 HBoard.draw(cx,m,st);return [cv.toDataURL('image/jpeg',.9),m.ld.mode,isS?-1:f,m.disc.present?m.disc.side:0,m.ld.a1,m.ld.a2];}
function audio(a,b){const s=Int16Array.from(pcm.slice(a,b));let o='';const u=new Uint8Array(s.buffer);for(let i=0;i<u.length;i+=8192)o+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(o);}
</script>'''.replace('__R__',json.dumps(roms)).replace('__C__',cart)
open(f'/tmp/r_{cart}.html','w').write(page)
async def main():
    N=int(T*29.97);st=[];cap=cv2.VideoCapture(R+src[0]);pos=-1;cur=None;mode_prev=''
    ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','1920x1080','-r','29.97','-i','-','-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p',f'/tmp/{out}_v.mp4'],stdin=subprocess.PIPE)
    async with async_playwright() as p:
        br=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);pg=await br.new_page(viewport=dict(width=1920,height=1080));pg.on('pageerror',lambda e:print('PE',e))
        await pg.goto(f'file:///tmp/r_{cart}.html');await pg.evaluate('document.fonts.ready');t0=time.time()
        for i in range(N):
            u,md,f,sd,a1,a2=await pg.evaluate('step()')
            im=cv2.imdecode(np.frombuffer(base64.b64decode(u[23:]),np.uint8),1)
            if f>=0 and sd:
                g=src[1][sd-1]+f
                if g!=pos and not(md=='search'):
                    if pos<0 or g<pos or g-pos>40: cap.set(cv2.CAP_PROP_POS_FRAMES,g);ok,x=cap.read();pos=g
                    else:
                        while pos<g: ok,x=cap.read();pos+=1
                    if ok: cur=cv2.resize(x,(544,412),interpolation=cv2.INTER_LINEAR)
                if cur is not None: im[50:462,1326:1870]=cur
            elif f>=0: im[50:462,1326:1870]=(28,10,6)
            st.append((md,src[1][sd-1]+f if f>=0 and sd else -1,a1,a2));ff.stdin.write(im.tobytes())
            if i%600==0: print(cart,i,N,round(time.time()-t0),flush=True)
            if i in(200,int(N*.35),int(N*.8)): cv2.imwrite(R+f'sheets/r_{cart}_{i}.jpg',im)
        n=await pg.evaluate('pcm.length');v=b''.join([base64.b64decode(await pg.evaluate(f'audio({a},{min(n,a+400000)})')) for a in range(0,n,400000)]);await br.close()
    ff.stdin.close();ff.wait()
    v=np.frombuffer(v,np.int16).astype(np.float32)/32768;SR=44100;L=int(N/29.97*SR)
    v=np.interp(np.arange(L)/SR,np.arange(len(v))/40000,v).astype(np.float32)
    raw=subprocess.run(['ffmpeg','-v','error','-i',R+src[0],'-vn','-ar',str(SR),'-ac','2','-f','f32le','-'],stdout=subprocess.PIPE).stdout;a=np.frombuffer(raw,np.float32).reshape(-1,2)
    mix=np.stack([v,v],1)*.85;i=0;fps=29.97
    while i<N:
        if st[i][0]!='play' or st[i][1]<0: i+=1;continue
        j=i
        while j+1<N and st[j+1][0]=='play' and 0<=st[j+1][1]-st[j][1]<=2: j+=1
        s=int(i/fps*SR);n=int((j-i+1)/fps*SR);q=int(st[i][1]/fps*SR);n=min(n,L-s,len(a)-q);seg=a[q:q+n].copy()*(.55 if cart=='thayer' else .95);k=min(400,n//2);w=np.linspace(0,1,k,dtype=np.float32)[:,None];seg[:k]*=w;seg[n-k:]*=w[::-1]
        mix[s:s+n]+=seg;i=j+1
    mix=np.tanh(mix*1.05);(mix*32000).astype(np.int16).tofile(f'/tmp/{out}.pcm')
    subprocess.check_call(['ffmpeg','-v','error','-y','-i',f'/tmp/{out}_v.mp4','-f','s16le','-ar',str(SR),'-ac','2','-i',f'/tmp/{out}.pcm','-c:v','copy','-c:a','aac','-b:a','160k','-shortest',f'/tmp/{out}.mp4']);print('LISTO',out,flush=True)
asyncio.run(main())
