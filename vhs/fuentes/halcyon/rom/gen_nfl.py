from plays import parse
T='SHMBOREDQF';T='SHMB'+'O'+'R'+'E'+'D'+'Q'+'F'
P=parse();f=open('nflclips.inc','w')
f.write('BLOCKS: DW CL0,CL1,CL2,CL3\n')
AVG=dict(S=9,H=7,M=12,B=20,O=5,R=5,E=7,D=8,Q=1,F=0)
def grade(ty,r,y):
    if ty=='F': return 3 if r=='Y' else 0
    if r in'XLK' or y<=-3: return 0
    if r=='I' or y<=(2 if ty!='Q' else 0): return 1
    if r=='T': return 3 if y>9 else 2
    return 3 if y>AVG[ty]*1.35 else 2
R='GIXTLKYN'
from collections import Counter
c=Counter()
for b in range(4):
    side,team=b//2+1,b&1
    f.write(f'CL{b}:\n')
    for s,t,ty,r,y,a,e in P:
        if s!=side or t!=team: continue
        g=grade(ty,r,y);L=min(255,round((e-a)*2/8))
        c[(side,team,ty,g)]+=1
        f.write(f'        DW {a}\n        DB {L},{T.index(ty)|g<<4},{R.index(r)},{y&255}\n')
    f.write('        DW 0\n')
f.close()
w=[('1','YES'),('0','NO'),('W','SCREEN PASS'),('E','SHORT PASS'),('R','MEDIUM PASS'),('T','BOMB'),('Y','OPTION'),('U','MIDDLE RUN'),('I','END RUN'),('O','DRAW PLAY'),('6','QUARTERBACK SNEAK'),('5','FIELD GOAL'),('4','PUNT'),('X','CONTAIN'),('C','STACK'),('V','BLITZ'),('B','PREVENT'),('N','STANDARD'),('3','TIME OUT'),('7','CLOCK'),('8','SCORE'),('9','UPDATE')]
g=open('vocnfl.inc','w')
for i,(k,t) in enumerate(w): g.write(f'        DB {ord(k)}\n        DW {60040+i},VN{i}\n')
g.write('        DB 0\n')
for i,(k,t) in enumerate(w): g.write(f'VN{i}: DB "{t}.",0\n')
import json;json.dump(w,open('vocnfl.json','w'))
