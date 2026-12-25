import html
W,H=1680,1188
INK='#1c2340';RED='#a3122a';GRN='#0d6b3c';NET='#7a1f8a';PAP='#fbf8ee'
class S:
    def __init__(s,n,t):
        s.n,s.t=n,t;s.o=[]
        s.o.append(f'<rect width="{W}" height="{H}" fill="{PAP}"/><rect x="18" y="18" width="{W-36}" height="{H-36}" fill="none" stroke="{INK}" stroke-width="2"/>')
        for i in range(8): s.tx(18+(W-36)/8*(i+.5),32,str(i+1),11,'middle','#8a8fa5')
        for i in range(6): s.tx(26,18+(H-36)/6*(i+.5),'ABCDEF'[i],11,'middle','#8a8fa5')
        x,y=W-18-560,H-18-92
        s.o.append(f'<rect x="{x}" y="{y}" width="560" height="92" fill="{PAP}" stroke="{INK}" stroke-width="2"/><path d="M{x} {y+34}H{x+560}M{x+360} {y+34}V{y+92}M{x} {y+63}H{x+560}" stroke="{INK}" fill="none"/>')
        s.tx(x+12,y+23,'HALCYON CLON HAL-2',17,w=700);s.tx(x+548,y+23,'700-0017-00 CLON',13,'end')
        s.tx(x+12,y+54,t,14,w=700);s.tx(x+372,y+54,f'HOJA {n} DE 5',14);s.tx(x+12,y+82,'TELETRONICS / Luis Ricardo Cuevas Villaseñor',12);s.tx(x+372,y+82,'REV A   25-DIC-2026',12)
    def tx(s,x,y,t,z=12,a='start',c=INK,w=400,r=0):
        s.o.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{z}" text-anchor="{a}" fill="{c}" font-weight="{w}"'+(f' transform="rotate({r} {x:.1f} {y:.1f})"' if r else '')+f'>{html.escape(t)}</text>')
    def ln(s,*p,c=GRN,w=1.6):
        s.o.append('<path d="M'+'L'.join(f'{a:.1f} {b:.1f}' for a,b in zip(p[::2],p[1::2]))+f'" fill="none" stroke="{c}" stroke-width="{w}"/>')
    def dot(s,x,y): s.o.append(f'<circle cx="{x}" cy="{y}" r="3.4" fill="{GRN}"/>')
    def net(s,x,y,t,d): # d=-1 izq, 1 der
        w=len(t)*7.3+12
        if d>0: s.o.append(f'<path d="M{x} {y}l7 -8h{w}v16h-{w}z" fill="none" stroke="{NET}"/>');s.tx(x+12,y+4,t,12,c=NET)
        else: s.o.append(f'<path d="M{x} {y}l-7 -8h-{w}v16h{w}z" fill="none" stroke="{NET}"/>');s.tx(x-12,y+4,t,12,'end',c=NET)
    def gnd(s,x,y): s.ln(x,y,x,y+8);s.o.append(f'<path d="M{x-10} {y+8}h20M{x-6} {y+12}h12M{x-2} {y+16}h4" stroke="{GRN}" stroke-width="1.8"/>')
    def vcc(s,x,y,t='+5V'): s.ln(x,y,x,y-8);s.o.append(f'<path d="M{x-8} {y-8}h16" stroke="{GRN}" stroke-width="1.8"/>');s.tx(x,y-13,t,11,'middle',RED)
    def chip(s,x,y,w,ref,typ,L,R,p=20,note=None):
        n=max(len(L),len(R));h=n*p+14
        s.o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#fff" stroke="{RED}" stroke-width="2"/>')
        s.tx(x+w/2,y-20,ref,14,'middle',w=700);s.tx(x+w/2,y-6,typ,12,'middle')
        for side,pins in((-1,L),(1,R)):
            for i,q in enumerate(pins):
                if q is None: continue
                num,name,net=q;py=y+17+i*p;px=x if side<0 else x+w
                inv=name.startswith('/');nm=name[1:] if inv else name
                s.tx(px-side*6,py+4,nm,11,'start' if side<0 else 'end')
                if inv:
                    l=len(nm)*6.7;x0=px+6 if side<0 else px-6-l;s.o.append(f'<path d="M{x0} {py-7}h{l}" stroke="{INK}"/>')
                s.ln(px,py,px+side*30,py)
                if num: s.tx(px+side*15,py-3,str(num),9.5,'middle',RED)
                if net=='GND': s.gnd2(px+side*30,py,side)
                elif net in('+5V','+12V','-12V','+11V','VSB'): s.tx(px+side*34,py+4,net,11,'start' if side>0 else 'end',RED,700)
                elif net=='NC': s.o.append(f'<path d="M{px+side*30-4} {py-4}l8 8m0 -8l-8 8" stroke="{INK}"/>')
                elif net: s.net(px+side*30,py,net,side)
        if note: s.tx(x+w/2,y+h+15,note,11,'middle','#5a6078')
        return h
    def gnd2(s,x,y,d): s.o.append(f'<path d="M{x} {y-7}v14M{x+d*4} {y-4}v8M{x+d*8} {y-1.5}v3" stroke="{GRN}" stroke-width="1.8"/>')
    def r(s,x,y,t,v,ho=1):
        if ho: s.ln(x,y,x+10,y);s.o.append(f'<path d="M{x+10} {y}l3 -6l6 12l6 -12l6 12l6 -12l6 12l3 -6" fill="none" stroke="{RED}" stroke-width="1.6"/>');s.ln(x+46,y,x+56,y);s.tx(x+28,y-10,f'{t} {v}',11,'middle')
        else: s.ln(x,y,x,y+10);s.o.append(f'<path d="M{x} {y+10}l-6 3l12 6l-12 6l12 6l-12 6l12 6l-6 3" fill="none" stroke="{RED}" stroke-width="1.6"/>');s.ln(x,y+46,x,y+56);s.tx(x+11,y+26,t,11);s.tx(x+11,y+39,v,11)
    def c(s,x,y,t,v,ho=1):
        if ho: s.ln(x,y,x+12,y);s.o.append(f'<path d="M{x+12} {y-9}v18M{x+18} {y-9}v18" stroke="{RED}" stroke-width="2"/>');s.ln(x+18,y,x+30,y);s.tx(x+15,y+23,f'{t} {v}',11,'middle')
        else: s.ln(x,y,x,y+12);s.o.append(f'<path d="M{x-9} {y+12}h18M{x-9} {y+18}h18" stroke="{RED}" stroke-width="2"/>');s.ln(x,y+18,x,y+30);s.tx(x+13,y+14,t,11);s.tx(x+13,y+27,v,11)
    def op(s,x,y,ref): s.o.append(f'<path d="M{x} {y-26}v52l48 -26z" fill="#fff" stroke="{RED}" stroke-width="2"/>');s.tx(x+7,y-8,'-',15);s.tx(x+6,y+18,'+',14);s.tx(x+24,y-30,ref,12,'middle',w=700)
    def box(s,x,y,w,h,t,sub='',f='#fff',z=15):
        s.o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="{f}" stroke="{INK}" stroke-width="2"/>');ls=sub.split('\n') if sub else []
        s.tx(x+w/2,y+h/2+5-len(ls)*8,t,z,'middle',w=700)
        for i,l in enumerate(ls): s.tx(x+w/2,y+h/2+23-len(ls)*8+i*16,l,12,'middle','#4a5170')
    def save(s):
        open(f'hoja{s.n}.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="\'IBM Plex Mono\',\'DejaVu Sans Mono\',Consolas,monospace">'+''.join(s.o)+'</svg>')
D=lambda nums,o='D':[(n,f'{o}{i}',f'{o}{i}') for i,n in enumerate(nums)]
# ---------------------------------------------------------------- hoja 1
s=S(1,'DIAGRAMA DE BLOQUES Y MAPA')
B=[(90,110,210,110,'U32 Z80A','4 MHz, IM1','#eaf0ff'),(400,80,200,80,'U33 27256','BIOS RDI 32K\n0000-7FFF','#fff6d8'),(400,180,200,80,'U34 2764','SISTEMA 8K\n8000-9FFF','#fff6d8'),(400,280,200,80,'U35 6264','NVRAM 8K\nA000-BFFF','#e6f6ea'),(400,380,200,80,'J2 CARTUCHO','27128 16K\nC000-FFFF','#ffe9e2'),
 (720,80,220,90,'U30 COP421L','teclado, reloj 60 Hz\nnombre en NVRAM','#eaf0ff'),(1060,80,220,90,'J5 TECLADO','40 teclas, 10x4\nserie KBCLK/KBDATA','#fff'),
 (720,210,220,90,'U2 SSI-263AP','fonemas, 64 x 4 dur.\nalterna: SC-01','#ffe9d2'),(1060,210,220,90,'U3/U4 MEZCLA','voz + audio del LD\nLM324 / LM386','#fff'),(1390,210,200,90,'SALIDA','L/R a la tele\ny bocina','#fff'),
 (720,340,220,100,'U20 MC6803','plantillas + DTW\nU40 EPROM, U41/42 RAM','#f6e4f7'),(1060,340,220,100,'U1 ASA-16','16 filtros\n200-6400 Hz','#f6e4f7'),(1390,340,200,100,'J4 DIADEMA','micrófono','#fff'),
 (720,480,220,100,'U25/U26 LD I/O','latch F4h, estado F0h\nSTATUS / COMMAND STB','#e2f3f8'),(1060,480,220,100,'REPRODUCTOR LD','CAV, dos lados\nLD-V1000 / LD-700','#fff'),(1390,480,200,100,'TELE','el video NO pasa\npor la consola','#fff'),
 (720,610,220,80,'DEN1/DEN2','16 dígitos LED\nmodo arcade','#fff'),(90,480,210,110,'FUENTE','+5 +12 -12\nenciende con +11V del LD','#fff')]
for b in B:s.box(*b[:4],b[4],b[5],b[6])
s.ln(300,165,350,165,w=5);s.ln(350,120,350,650,w=5)
for y in(120,220,320,420):s.ln(350,y,400,y,w=5)
s.ln(600,120,660,120,c='none');s.ln(350,650,660,650,w=5);s.ln(660,125,660,650,w=5)
for y in(125,255,390,530,650):s.ln(660,y,720,y,w=5)
s.tx(362,640,'BUS D0-D7 / A0-A15 / CONTROL',12,c=GRN,w=700)
for y in(125,255,390,530):s.ln(940,y,1060,y,w=3)
for y in(255,390,530):s.ln(1280,y,1390,y,w=3)
s.ln(1170,480,1170,460,1030,460,1030,275,1060,275,w=2);s.tx(1036,455,'AUDIO L/R DEL DISCO',11,c=GRN)
s.ln(300,535,330,535,330,720,1170,720,1170,580,w=2);s.tx(560,714,'+11V, EXT ACK (J3 patas 2 y 4)',11,c=GRN)
s.tx(90,780,'MAPA DE PUERTOS',15,w=700)
P=[('00-04 W','SSI-263: duración/fonema, inflexión, velocidad, control/amplitud, filtro'),('20 W','comando al COP G0-G2 (b5-b7)'),('40 R','fuentes de IRQ: b2 A/R, b4 TIMER, b5 DATA RDY, b6 CART'),('80 R/W','dato COP (U17)'),('A0 / C0 W','reconocer TIMER / DATA RDY'),('F0 R / F4 W','estado y comando del LD'),('F1 R','DIP B, monedas, STATUS (b6), COMMAND (b7)'),('F2 R','DIP A (latch suave)'),('F3 W','dispara monoestable 8.25 ms'),('F5 W','control LD'),('F6 / F7 W','tablero LED DEN1 / DEN2')]
Q=[('61 R','b0 disco puesto, b1 lado 1/2, b2 +11V, b3 cartucho'),('62 W','VRU: 0 apaga, 1 graba, 2 escucha, 3 borra'),('62 R','b7 palabra lista, b0 ocupado, b1 huella OK, b2 mic'),('63 R','código de tecla de la palabra reconocida'),('64 R','confianza 0-99'),('65 W','tecla que se va a grabar'),('66 W','abrir bandeja / voltear disco'),('67 W','latch de DIP A: CASA E8h, ARCADE FFh')]
for i,(a,b) in enumerate(P):s.tx(90,806+i*22,a,12.5,c=RED,w=700);s.tx(200,806+i*22,b,12.5)
s.tx(900,780,'PUERTOS PROPIOS DEL CLON',15,w=700)
for i,(a,b) in enumerate(Q):s.tx(900,806+i*22,a,12.5,c=RED,w=700);s.tx(980,806+i*22,b,12.5)
s.save()
# ---------------------------------------------------------------- hoja 2
s=S(2,'CPU, MEMORIA Y DECODIFICACIÓN')
s.chip(250,90,150,'U32','Z80A',[(6,'CLK','PHI4M'),(26,'/RESET','/RESET'),(16,'/INT','/INT'),(17,'/NMI','/NMI'),(24,'/WAIT','+5V'),(25,'/BUSRQ','+5V'),None]+D([14,15,12,8,7,9,10,13])+[None,(27,'/M1','/M1'),(19,'/MREQ','/MREQ'),(20,'/IORQ','/IORQ'),(21,'/RD','/RD'),(22,'/WR','/WR'),(28,'/RFSH','/RFSH'),(11,'VCC','+5V'),(29,'GND','GND')],
 [(30+i,f'A{i}',f'A{i}') for i in range(11)]+[(1,'A11','A11'),(2,'A12','A12'),(3,'A13','A13'),(4,'A14','A14'),(5,'A15','A15'),None,(23,'/BUSAK','NC'),(18,'/HALT','NC')])
A=lambda hi:[(10,'A0','A0'),(9,'A1','A1'),(8,'A2','A2'),(7,'A3','A3'),(6,'A4','A4'),(5,'A5','A5'),(4,'A6','A6'),(3,'A7','A7'),(25,'A8','A8'),(24,'A9','A9'),(21,'A10','A10'),(23,'A11','A11'),(2,'A12','A12')]+hi
DR=D([11,12,13,15,16,17,18,19])
s.chip(620,90,120,'U33','27256 BIOS',A([(26,'A13','A13'),(27,'A14','A14')]),DR+[None,(20,'/CE','/ROMCS'),(22,'/OE','/RD'),(1,'VPP','+5V'),(28,'VCC','+5V'),(14,'GND','GND')],p=19)
s.chip(960,90,120,'U34','2764 SISTEMA',A([(27,'/PGM','+5V')]),DR+[None,(20,'/CE','/SYSCS'),(22,'/OE','/RD'),(1,'VPP','+5V'),(28,'VCC','+5V'),(14,'GND','GND')],p=19)
s.chip(1300,90,120,'U35','6264 NVRAM',A([(26,'CE2','PWROK')]),DR+[None,(20,'/CE1','/RAMCS'),(22,'/OE','/RD'),(27,'/WE','/WR'),(28,'VCC','VSB'),(14,'GND','GND')],p=19,note='VSB: +5V de espera, conserva partidas y huellas')
s.chip(250,640,110,'U24','74LS138 MEM',[(1,'A','A13'),(2,'B','A14'),(3,'C','A15'),(6,'G1','/RFSH'),(4,'/G2A','/MREQ'),(5,'/G2B','GND')],[(15,'/Y0','/M0'),(14,'/Y1','/M1K'),(13,'/Y2','/M2'),(12,'/Y3','/M3'),(11,'/Y4','/SYSCS'),(10,'/Y5','/RAMCS'),(9,'/Y6','/M6'),(7,'/Y7','/M7')])
s.chip(250,880,110,'U21','74LS138 E/S',[(1,'A','A5'),(2,'B','A6'),(3,'C','A7'),(6,'G1','/M1'),(4,'/G2A','/IORQ'),(5,'/G2B','GND')],[(15,'/Y0','/SSI'),(14,'/Y1','/CTRL'),(13,'/Y2','/IRQST'),(12,'/Y3','/HAL'),(11,'/Y4','/COP'),(10,'/Y5','/TMACK'),(9,'/Y6','/DRACK'),(7,'/Y7','/LDIO')])
s.chip(660,880,110,'U19','74LS138 60-67h',[(1,'A','A0'),(2,'B','A1'),(3,'C','A2'),(6,'G1','+5V'),(4,'/G2A','/HAL'),(5,'/G2B','GND')],[(15,'/Y0','NC'),(14,'/Y1','/P61'),(13,'/Y2','/P62'),(12,'/Y3','/P63'),(11,'/Y4','/P64'),(10,'/Y5','/P65'),(9,'/Y6','/P66'),(7,'/Y7','/P67')])
s.chip(660,640,110,'U7','74LS138 F0-F7h',[(1,'A','A0'),(2,'B','A1'),(3,'C','A2'),(6,'G1','A4'),(4,'/G2A','/LDIO'),(5,'/G2B','GND')],[(15,'/Y0','/PF0'),(14,'/Y1','/PF1'),(13,'/Y2','/PF2'),(12,'/Y3','/PF3'),(11,'/Y4','/PF4'),(10,'/Y5','/PF5'),(9,'/Y6','/PF6'),(7,'/Y7','/PF7')])
x,y=1060,600
def gate(x,y,ref,typ,a,b,o):
    s.o.append(f'<path d="M{x} {y-18}h24a18 18 0 0 1 0 36h-24z" fill="#fff" stroke="{RED}" stroke-width="2"/>' if typ=='AND' else f'<path d="M{x-4} {y-18}h18q24 2 34 18q-10 16 -34 18h-18q10 -18 0 -36z" fill="#fff" stroke="{RED}" stroke-width="2"/>')
    s.ln(x-34,y-9,x,y-9);s.ln(x-34,y+9,x,y+9);s.net(x-34,y-9,a,-1);s.net(x-34,y+9,b,-1);s.ln(x+44,y,x+58,y);s.net(x+58,y,o,1);s.tx(x+18,y-24,ref,11,'middle',w=700)
gate(1120,560,'U11A LS32','OR','A15','/MREQ','/ROMCS');gate(1120,630,'U12A LS08','AND','/M6','/M7','/CARTCS')
s.chip(1300,560,150,'Y1 / U10','OSC 8 MHz + LS74',[(None,'XTAL','')],[(None,'CLK/2','PHI4M'),(None,'CLK/4','PHI2M')]);
s.r(1180,740,'R1','10K',0);s.vcc(1180,740);s.ln(1180,796,1240,796);s.c(1180,796,'C1','10uF',0);s.gnd(1180,826);s.dot(1180,796);s.o.append(f'<path d="M1240 780v32l28 -16z" fill="#fff" stroke="{RED}" stroke-width="2"/><circle cx="1272" cy="796" r="4" fill="#fff" stroke="{RED}"/>');s.ln(1276,796,1310,796);s.net(1310,796,'/RESET',1);s.tx(1254,772,'U10B LS14',11,'middle')
gate(1520,690,'U11B LS32','OR','/COP','/WR','COPWR');gate(1520,750,'U11C LS32','OR','/COP','/RD','/COPRD');gate(1520,810,'U11D LS32','OR','/IRQST','/RD','/IRQRD');gate(1520,870,'U12B LS32','OR','/CTRL','/WR','CTRLWR')
s.tx(1000,924,'U7 y U19: las lecturas se habilitan con /RD y las',12);s.tx(1000,941,'escrituras con /WR en su propio 74LS244 / 374.',12)
s.tx(1000,970,'U33 cambia 3 saltos del BIOS original:',13,w=700)
for i,t in enumerate(['0129h  JP 8000h     arranque a U34','02C2h  JP 8006h     cola de IRQ, lee el VRU','1D9Bh  CALL 8003h   cuadro arcade a lado + cuadro']):s.tx(1000,992+i*20,t,12.5)
s.save()
# ---------------------------------------------------------------- hoja 3
s=S(3,'COP421, TECLADO, INTERRUPCIONES Y DIP')
s.chip(330,100,140,'U30','COP421L',[(3,'CKI','PHI2M'),(4,'/RESET','/RESET'),(2,'CKO','NC'),None]+[(n,f'L{i}',f'CL{i}') for i,n in zip(range(8),(13,12,11,10,8,7,6,5))]+[None,(9,'VCC','+5V'),(1,'GND','GND')],[(17,'G0','CG0'),(18,'G1','CG1'),(19,'G2','CG2'),(20,'G3','/U17EN'),None,(24,'D0','/TIMER'),(23,'D1','/DATARDY'),(22,'D2','NC'),(21,'D3','NC'),None,(15,'SO','KBCLK'),(14,'SI','KBDATA'),(16,'SK','NC')],note='máscara TQ-COP, 1K')
Lq=[(3,'D0','D0'),(4,'D1','D1'),(7,'D2','D2'),(8,'D3','D3'),(13,'D4','D4'),(14,'D5','D5'),(17,'D6','D6'),(18,'D7','D7'),None,(11,'CLK','')]
Rq=lambda p:[(n,f'Q{i}',f'{p}{i}') for i,n in enumerate((2,5,6,9,12,15,16,19))]
def l374(x,y,ref,t,clk,oe,p,note=None):
    L=[*Lq[:9],(11,'CLK',clk),(1,'/OE',oe)];s.chip(x,y,110,ref,t,L,Rq(p),note=note)
l374(800,100,'U17','74LS374 Z80>COP','COPWR','/U17EN','CL')
s.chip(1230,100,120,'U18','74LS244 COP>Z80',[(n,f'A{i}',f'CL{i}') for i,n in enumerate((2,4,6,8,11,13,15,17))]+[None,(1,'/1G','/COPRD'),(19,'/2G','/COPRD')],[(n,f'Y{i}',f'D{i}') for i,n in enumerate((18,16,14,12,9,7,5,3))])
s.chip(330,480,130,'U16','74LS174 COMANDO',[(3,'D1','D5'),(4,'D2','D6'),(6,'D3','D7'),(11,'D4','D2'),(9,'CLK','CTRLWR'),(1,'/CLR','/RESET')],[(2,'Q1','CG0'),(5,'Q2','CG1'),(7,'Q3','CG2'),(10,'Q4','BANKSEL')],note='OUT 20h')
s.chip(800,480,120,'U29A','74LS74 TIMER',[(4,'/PR','/TMACK'),(2,'D','GND'),(3,'CLK','/TIMER'),(1,'/CLR','+5V')],[(5,'Q','/TMINT'),(6,'/Q','NC')])
s.chip(1230,480,120,'U29B','74LS74 DATA RDY',[(10,'/PR','/DRACK'),(12,'D','GND'),(11,'CLK','/DATARDY'),(13,'/CLR','+5V')],[(9,'Q','/DRINT'),(8,'/Q','NC')])
s.chip(330,720,120,'U31','NE555 8.25 ms',[(2,'/TRIG','/PF3'),(4,'/RST','+5V'),(6,'THR','T1'),(7,'DIS','T1'),(5,'CV','C5V')],[(3,'OUT','TICKQ'),(8,'VCC','+5V'),(1,'GND','GND')],note='R30 750K, C53 0.01uF: T = 1.1 R C')
s.r(560,690,'R30','750K',0);s.vcc(560,690);s.c(560,746,'C53','0.01uF',0);s.gnd(560,776);s.dot(560,746);s.ln(560,746,610,746);s.net(610,746,'T1',1)
s.chip(800,660,120,'U28','74LS244 IRQ (40h)',[(2,'A0','/VRURDY'),(4,'A1','GND'),(6,'A2','/SSIAR'),(8,'A3','+5V'),(11,'A4','/TMINT'),(13,'A5','/DRINT'),(15,'A6','/CARTPR'),(17,'A7','+5V'),(1,'/1G','/IRQRD'),(19,'/2G','/IRQRD')],[(n,f'Y{i}',f'D{i}') for i,n in enumerate((18,16,14,12,9,7,5,3))])
l374(1230,660,'U27','74LS374 DIP SUAVE','/P67','/PF2','D',note='OUT 67h escribe, IN F2h lee')
s.tx(330,900,'/INT = /TMINT · /DRINT · /SSIAR · /VRURDY · TICKQ   (colector abierto, U12 + R4 4.7K)',13,w=700)
s.tx(90,945,'J5 TECLADO  (10 filas x 4 columnas, el codificador del teclado manda la fila en serie)',13,w=700)
rows=[['1','Q','△1','○2'],['2','W','A','Z'],['3','E','S','X'],['4','R','D','C'],['5','T','F','V'],['6','Y','G','B'],['7','U','H','N'],['8','I','J','M'],['9','O','K','⬠4'],['0','P','L','□3']]
for i,r in enumerate(rows):
    s.tx(130+i*88,970,f'Q{i}',11,'middle',RED)
    for j,k in enumerate(r):
        s.o.append(f'<rect x="{100+i*88}" y="{978+j*30}" width="60" height="25" rx="4" fill="#fff" stroke="{INK}"/>');s.tx(130+i*88,995+j*30,k,13,'middle',w=700)
s.save()
# ---------------------------------------------------------------- hoja 4
s=S(4,'VOZ: SÍNTESIS, MEZCLA Y RECONOCIMIENTO')
s.chip(280,100,140,'U2','SSI-263AP',[(None,f'D{i}',f'D{i}') for i in range(8)]+[(None,'RS0','A0'),(None,'RS1','A1'),(None,'RS2','A2'),(None,'/CS0','/SSI'),(None,'R/W','/WR'),(None,'XCLK','PHI2M')],[(None,'AO','VOZ'),(None,'A/R','/SSIAR'),None,(None,'/PD/RST','/RESET'),(None,'VDD','+5V'),(None,'AGND','GND'),(None,'DGND','GND')],note='patas por función, numerar con la hoja de datos')
s.chip(280,480,140,'U2B','VOTRAX SC-01 (alterna)',[(None,f'P{i}',f'D{i}') for i in range(6)]+[(None,'I1','D6'),(None,'I2','D7'),(None,'STB','/SSI')],[(None,'AF','VOZ'),(None,'A/R','/SSIAR'),None,(None,'MCRC','RC720K'),(None,'VP','+12V'),(None,'VG','GND')],note='ROM interna sc01.bin (votrsc01)')
s.net(600,150,'VOZ',-1);s.c(600,150,'C10','1uF');s.r(630,150,'R10','10K');s.dot(686,150);s.ln(686,150,720,150,720,142,740,142);s.op(740,150,'U3A LM324');s.ln(740,158,726,158,726,176);s.gnd(726,176);s.ln(686,150,686,96);s.r(700,96,'VR1','50K');s.ln(686,96,700,96);s.ln(756,96,800,96,800,150,788,150);s.dot(800,150);s.ln(800,150,830,150);s.net(830,150,'VOZA',1)
for k,(yy,ch) in enumerate(((290,'L'),(420,'R'))):
    s.net(620,yy-14,f'LD-{ch}',-1);s.r(620,yy-14,f'R{20+k*3}','10K');s.net(620,yy+30,'VOZA',-1);s.r(620,yy+30,f'R{21+k*3}','10K');s.ln(676,yy-14,700,yy-14,700,yy+30,676,yy+30);s.dot(700,yy-8);s.ln(700,yy-8,740,yy-8);s.op(740,yy,f'U3{"BC"[k]} LM324');s.ln(740,yy+8,726,yy+8,726,yy+26);s.gnd(726,yy+26);s.ln(720,yy-8,720,yy-52,734,yy-52);s.dot(720,yy-8);s.r(734,yy-52,f'R{22+k*3}','10K');s.ln(790,yy-52,806,yy-52,806,yy,788,yy);s.dot(806,yy);s.c(806,yy,f'C{12+k}','10uF');s.net(836,yy,f'OUT-{ch}',1)
s.chip(620,560,110,'U4','LM386 BOCINA',[(3,'+IN','VOZA'),(2,'-IN','GND'),(4,'GND','GND')],[(5,'OUT','SPK'),(6,'VS','+12V'),(7,'BYP','C15')],note='J6 bocina 8 ohm')
s.net(1010,120,'MIC',-1);s.c(1010,120,'C20','0.1uF');s.r(1040,120,'R40','2.2K');s.ln(1096,120,1120,120,1120,112,1140,112);s.op(1140,120,'U3D LM324');s.ln(1140,128,1126,128,1126,146);s.gnd(1126,146);s.ln(1188,120,1220,120);s.net(1220,120,'MICA',1);s.ln(1120,112,1120,70,1130,70);s.r(1130,70,'R41','220K');s.ln(1186,70,1200,70,1200,120);s.dot(1200,120)
s.chip(1060,220,140,'U1','ASA-16',[(None,'AIN','MICA'),(None,'CLK','VE'),(None,'MUX0','VP10'),(None,'MUX1','VP11'),(None,'MUX2','VP12'),(None,'MUX3','VP13'),(None,'/CONV','VP14')],[(None,'SER','VP20'),(None,'EOC','VP21'),None,(None,'VDD','+5V'),(None,'VSS','-12V'),(None,'GND','GND')],note='16 filtros pasabanda, patas por función')
s.chip(1060,480,150,'U20','MC6803P',[(2,'XTAL','4.9 MHz'),(3,'EXTAL',''),(6,'/RESET','/RESET'),(4,'/NMI','+5V'),(5,'/IRQ1','/P62W')]+[(13+i,f'P1{i}',f'VP1{i}') for i in range(8)]+[(8,'P20','VP20'),(9,'P21','VP21'),(10,'P22','/VRURDY'),(11,'P23','VBUSY'),(12,'P24','VOK')],[(37-i,f'AD{i}',f'VD{i}') for i in range(8)]+[(29-i,f'A{8+i}',f'VA{8+i}') for i in range(8)]+[(39,'AS','VAS'),(38,'R/W','VRW'),(40,'E','VE')],p=19)
s.box(1430,110,190,60,'U13','LS373 latch VA0-VA7',z=14);s.box(1430,190,190,60,'U40 2764','programa VRU-2',z=14);s.box(1430,270,190,60,'U41 6264','plantillas 0-17',z=14);s.box(1430,350,190,60,'U42 6264','plantillas 18-35',z=14)
s.ln(1525,170,1525,190,w=4);s.ln(1525,250,1525,270,w=4);s.ln(1525,330,1525,350,w=4)
s.chip(300,820,110,'U14','74LS374 63h/64h',[(3+0,'D0-D7','VD0-7'),(11,'CLK','VWCLK'),(1,'/OE','/P63')],[(None,'Q0-Q7','D0-7')]);s.chip(620,820,110,'U15','74LS374 62h/65h',[(None,'D0-D7','D0-7'),(11,'CLK','/P65'),(1,'/OE','VRDSEL')],[(None,'Q0-Q7','VD0-7')])
s.tx(90,960,'Entrenamiento: el Z80 escribe la tecla en 65h, manda 1 a 62h y espera b0. El MC6803 guarda 16 bandas cada 16 ms.',13);s.tx(90,982,'Escucha: compara con DTW y deja en 63h la tecla de la palabra; la rutina IRQ de U34 la entrega al juego como tecla.',13)
s.save()
# ---------------------------------------------------------------- hoja 5
s=S(5,'LASERDISC, CARTUCHO, LED Y FUENTE')
l374(260,100,'U25','74LS374 CMD LD (F4h)','/PF4','/LDOE','LD')
s.chip(640,100,120,'U26','74LS244 EST LD (F0h)',[(n,f'A{i}',f'LS{i}') for i,n in enumerate((2,4,6,8,11,13,15,17))]+[(1,'/1G','/PF0'),(19,'/2G','/PF0')],[(n,f'Y{i}',f'D{i}') for i,n in enumerate((18,16,14,12,9,7,5,3))])
s.chip(1010,100,130,'U23','74LS174 CTRL (F5h)',[(3,'D1','D4'),(4,'D2','D5'),(6,'D3','D6'),(11,'D4','D7'),(9,'CLK','/PF5'),(1,'/CLR','/RESET')],[(2,'Q1','COINCTR'),(5,'Q2','LDOEN'),(7,'Q3','LDENTER'),(10,'Q4','INT/EXT')])
s.chip(1370,100,130,'P1','IDC-26 LD-V1000',[(None,'D0-D7','LD0-7'),(None,'S0-S7','LS0-7'),(None,'/STATUS','/STSTB'),(None,'/CMD','/CMSTB'),(None,'GND','GND')],[])
s.chip(1010,300,130,'U22','74LS244 F1h',[(2,'A0','DIPB1'),(4,'A1','DIPB2'),(6,'A2','DIPB3'),(8,'A3','LDSEL'),(11,'A4','/COIN1'),(13,'A5','/COIN2'),(15,'A6','/STSTB'),(17,'A7','/CMSTB'),(1,'/G','/PF1')],[(n,f'Y{i}',f'D{i}') for i,n in enumerate((18,16,14,12,9,7,5,3))])
# DIN8
cx,cy=1490,420;s.o.append(f'<circle cx="{cx}" cy="{cy}" r="62" fill="#fff" stroke="{RED}" stroke-width="2"/>')
import math
for i,n in enumerate(['EXT CTRL','EXT ACK','INT/EXT','+11V','RF','VIDEO','NC','GND']):
    a=math.pi*(.15+i*.243);px,py=cx+math.cos(a)*42,cy-math.sin(a)*42
    s.o.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="5" fill="{INK}"/>');s.tx(px,py-9,str(i+1),9.5,'middle',RED)
s.tx(cx,cy-74,'J3 DIN-8 LD-700',13,'middle',w=700)
for i,t in enumerate(['1 EXT CONTROL (serie)','2 EXT ACK','3 INT/EXT','4 +11V, enciende la consola','5 RF    6 VIDEO  (sin uso)','7 NC    8 GND']):s.tx(1380,510+i*18,t,12)
s.chip(260,440,130,'U8','74LS244 61h',[(2,'A0','DISCIN'),(4,'A1','SIDE2'),(6,'A2','PWR11'),(8,'A3','CARTIN'),(1,'/1G','/P61')],[(18,'Y0','D0'),(16,'Y1','D1'),(14,'Y2','D2'),(12,'Y3','D3')],note='DISCIN y SIDE2: sensor óptico en la bandeja (clon)')
s.chip(640,400,120,'J2','CARTUCHO 27128',[(None,'A0-A13','A0-13'),(20,'/CE','/CARTCS'),(22,'/OE','/RD'),(27,'/PGM','+5V'),(14,'GND','GND')],[(None,'D0-D7','D0-7'),(28,'VCC','+5V'),(None,'/PRES','/CARTPR')],note='HC-01 Thayer / HC-02 NFL')
s.box(600,580,215,56,'DEN1  F6h','LS138 + 8x LS47, 8 dígitos',z=14);s.box(830,580,215,56,'DEN2  F7h','LS138 + 8x LS47, 8 dígitos',z=14)
# fuente
s.tx(90,700,'FUENTE',15,w=700);s.net(170,760,'18VAC-A',-1);s.net(170,840,'18VAC-B',-1);s.ln(170,760,220,760);s.ln(170,840,220,840);s.box(220,740,90,120,'BR1','4x\n1N5402',z=14)
s.ln(310,760,440,760);s.c(360,760,'C30','2200uF',0);s.gnd(360,790);s.dot(360,760);s.chip(470,744,100,'U50','7812',[(1,'IN',None)],[(3,'OUT','+12V')]);s.chip(780,744,100,'U51','7805 (con disipador)',[(1,'IN',None)],[(3,'OUT','+5V')]);s.ln(440,760,440,696,740,696,740,761,750,761);s.dot(440,760)
s.ln(310,840,440,840);s.c(360,840,'C31','2200uF',0);s.gnd(360,870);s.dot(360,840);s.chip(470,824,100,'U52','7912',[(2,'IN',None)],[(3,'OUT','-12V')])
s.chip(780,850,100,'U53','78L05 ESPERA',[(1,'IN',None)],[(3,'OUT','VSB')],note='siempre alimentada: guarda la NVRAM');s.ln(740,761,740,867,750,867);s.dot(740,761)
s.net(1090,770,'+11V LD',-1);s.r(1090,770,'R60','10K');s.ln(1146,770,1176,770);s.o.append(f'<circle cx="1190" cy="770" r="20" fill="#fff" stroke="{RED}" stroke-width="2"/><path d="M1182 756v28M1182 766l16 -12M1182 774l16 12" stroke="{RED}" stroke-width="2" fill="none"/>');s.tx(1216,774,'Q1 2N3904',11);s.ln(1198,786,1198,800);s.gnd(1198,800);s.ln(1198,754,1198,716);s.r(1198,660,'R61','4.7K',0);s.vcc(1198,660,'VSB');s.dot(1198,730);s.ln(1198,730,1250,730);s.net(1250,730,'/PWRON',1);s.tx(1090,850,'La consola no tiene interruptor: despierta cuando el',12.5);s.tx(1090,870,'reproductor entrega +11V por J3, como la original.',12.5)
s.tx(90,960,'El BIOS habla el protocolo paralelo LD-V1000 (P1). J3 deja lista la línea serie del LD-700, que falta programar.',13)
s.save()
