import numpy as np
BB=55368
A=[(1,8079),(16330,42545-BB),(28777,43484-BB),(44073,45094-BB)]
items=dict(E=25040,F=25230,K=25410,R=25590,O=25790,X=25990,U=26200,J=26340)
f=open('segtab.inc','w')
rows=[]
def rel(st,side,oa,ob): rows.append((st,side,oa&0xffff,ob&0xffff))
def ab(st,a,b): rows.append((st,0x80,a,b))
rows.append((0,0x80,8800,57080-BB))      # title for low/system frames
rel(373,1,8464,0)                         # (arcade prologue tail = same nightmare)
rows.append((600,0x80,8800,57080-BB))
rel(740,1,8079,0)
rel(16330,2,0,42545-BB);rel(28777,2,0,43484-BB);rel(44073,2,0,45094-BB)
# stills: arcade frame -> Halcyon frame side1 / side2
d=72917
order=[(48686,24480),(48696,24660),(48715,25050),(48720,25230),(48731,25410),(48739,25590),(48748,25790),(48759,25990),(48772,26220),(48781,26350),(48791,26540),(48797,26730),(48812,26920),(48822,27120),(48831,27320),(48838,27500),(48851,27670),(48859,27850)]
import sys
BO=[97440,97600,97960,98160,98330,98510,98690,98900,99100,99280,99450,99650,99850,100040,100240,100410,100590,100760]
for (l,a),b in zip(order,BO): ab(l-2,a,b-BB)
rk=[27944,27953,27963,27974,27984,27995,28004,28014,28024,28035,28044,28054,28064,28075,28085,28095,28104,28114]
rkb=[100862,100872,100883,100893,100903,100913,100922,100932,100943,100952,100963,100973,100982,100993,101003,101012,101022,101032]
for i,(a,b) in enumerate(zip(rk,rkb)): ab(48866+10*i-2,a,b-BB)
ab(49090,8800,57080-BB)      # press any key
ab(49150,28332,101250-BB)    # after the attract: coin card
ab(49190,28322,101240-BB)    # congratulations
ab(49250,8800,57080-BB)
rel(49361,1,7950-49361,0) # attract: flight over the five kingdoms -> title
rows.append((52000,0x80,8800,57080-BB))
rows.sort()
for r in rows: f.write(f'        DW {r[0]}\n        DB {r[1]}\n        DW {r[2]},{r[3]}\n')
f.close()
w=[(0x80,'ONE',1390),(0x81,'TWO',1424),(0x82,'THREE',1455),(0x83,'FOUR',1488),('1','YES',1520),('0','NO',1834),('2','ITEMS',1556),('3','DROP ITEM',1590),('4','GIVE SCORE',1624),('5','REPLAY',1660),('6','COMBINE ACTION',1694),('7','SAVE GAME',1728),('8','UPDATE',1766),('9','HINT',1799),
('W','AMULET',1869),('E','BLACK MACE',1902),('R','BLOOD SWORD',1943),('T','CHALICE',1980),('Y','COINS',2020),('U','COLD FIRE',2056),('I','CROWN',2093),('O','CRYSTAL',2128),('S','DAGGER',2166),('D','GREAT CIRCLET',2205),('F','HUNTING HORN',2242),('G','LONG BOW',2278),('H','MEDALLION',2313),('J','ONYX SEAL',2350),('K','ORB OF QUOID',2390),('Z','RELEASE',2430),('X','SCEPTER',2467),('C','SEEING',2503),('V','SHIELD',2544),('B','SILVER WHEAT',2586),('N','STAFF',2625),('M','UNDERSTANDING',2664)]
g=open('voctq.inc','w')
for i,(k,t,fr) in enumerate(w): g.write(f"        DB {k if isinstance(k,int) else ord(k)}\n        DW {fr},VT{i}\n")
g.write('        DB 0\n')
for i,(k,t,fr) in enumerate(w): g.write(f'VT{i}: DB "{t}.",0\n')
g.close()
pages=[40400,41000,42000,42800,43400,44100,44900,45600,46200,46700,47400,48050,48600,49000,49350,50100,50850,51500,52300,52850,53750,54620,55180]
open('pages.inc','w').write(''.join(f'        DW {p}\n' for p in pages)+'        DW 0\n')
