import subprocess,re
subprocess.check_call(['python3','gen_tq.py'])
subprocess.check_call(['../tools/sj/sjasmplus','--nologo','--lst=u34.lst','--sym=u34.sym','u34.asm'],stderr=subprocess.DEVNULL)
sym=dict(re.findall(r'^([\w.]+): EQU 0x([0-9A-F]+)',open('u34.sym').read(),re.M))
st2=int(sym['STATE2'],16)
b=bytearray(open('../roms/tq_u33.bin','rb').read())
def P(a,*v): b[a:a+len(v)]=bytes(v)
P(0x129,0xC3,0,0x80);P(0x2C2,0xC3,6,0x80);P(0x1D9C,3,0x80)
open('hal_u33.bin','wb').write(b)
for src,dst in(('../roms/tq_u1.bin','hal_thayer.bin'),('../roms/thayersa/tq_u1.bin','hal_thayera.bin')):
    c=bytearray(b'\xff'*0x4000);c[:0x2000]=open(src,'rb').read()
    assert c[0x41]|c[0x42]<<8==0xe4b, hex(c[0x41]|c[0x42]<<8)
    c[0x41]=st2&255;c[0x42]=st2>>8
    c[0x17:0x19]=(1700).to_bytes(2,'little')
    c[0x1000:0x1010]=c[0x1010:0x1020]
    s=sum(b)&0xffff;c[6]=s&255;c[7]=s>>8
    t=b'HALCYON CLONE CARTRIDGE HC-01 THAYERS QUEST (TWO SIDED DISC)';c[0x2000:0x2000+len(t)]=t
    open(dst,'wb').write(c)
print('state2',hex(st2))
