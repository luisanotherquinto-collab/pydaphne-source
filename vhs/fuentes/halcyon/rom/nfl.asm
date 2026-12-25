        DEVICE NOSLOT64K
        INCLUDE "halcyon.inc"
; NFL FOOTBALL - RAIDERS VS CHARGERS  (recreation for the HALCYON clone, native cartridge)
V       EQU 0BE80h
OFFT    EQU V+0         ; team with the ball 0 chargers 1 raiders
P1TEAM  EQU V+1
NPL     EQU V+2         ; players 1/2
SCORE   EQU V+3         ; 2 bytes
QTR     EQU V+5
CLK     EQU V+6         ; word, seconds left
DOWN    EQU V+8
TOGO    EQU V+9
YDL      EQU V+10        ; 1..99 from own goal
OCALL   EQU V+11        ; 0..10
DCALL   EQU V+12        ; 0..4
GRADE   EQU V+13
CNT     EQU V+14
PICK    EQU V+15
PTY     EQU V+16
PTR     EQU V+17        ; w
RSLT     EQU V+19
YDS     EQU V+20
TMO     EQU V+21        ; 2 bytes
LEFT    EQU V+23        ; yards to the goal
TRY     EQU V+24
LAST    EQU V+25        ; w last clip, avoid repeats
PREVL   EQU V+27        ; w
WAITN   EQU V+120       ; continue countdown
S_OFFC  EQU 60010
S_DEFC  EQU 60012
S_BALL  EQU 60014
S_TD    EQU 60016
S_FGY   EQU 60018
S_FGN   EQU 60019
S_QTR   EQU 60020
S_HALF  EQU 60024
S_FINAL EQU 60025
S_VS    EQU 60026
S_TEAM  EQU 60027
S_PUNT  EQU 60028
S_TURN  EQU 60030
S_FUM   EQU 60031
S_SAF   EQU 60032
S_TMO   EQU 60033

        ORG 0C000h
        DB "RDI2"
        JP START
        DW T_NAME
        DW 1060                 ; NFL FOOTBALL logo, side 1
        DW 49969                ; same logo, side 2
        DB "HC-02 NFL FOOTBALL RAIDERS VS CHARGERS - DISC RDI 1984 / CART RECREATION TELETRONICS",0
T_NAME: DB "N F L FOOTBALL?",0

START:  LD SP,0BFFFh
        XOR A
        LD (SCORE),A
        LD (SCORE+1),A
        LD (DOWN),A
        LD (TOGO),A
        LD (YDL),A
        LD (LAST),A
        LD (LAST+1),A
        LD A,1
        LD (QTR),A
        LD HL,300
        LD (CLK),HL
        LD A,3
        LD (TMO),A
        LD (TMO+1),A
        CALL LED
        LD A,1
        CALL A_SIDE
        LD DE,1260              ; animated field + "welcome to the thrills and excitement of NFL football"
        LD BC,1130
        CALL CLIP
        CALL COINUP
        LD DE,S_VS
        CALL A_SEEK
        LD HL,T_VS
        CALL A_SAY
        CALL A_YESNO
        LD A,1
        JR C,.p
        JR NZ,.p
        INC A
.p:     LD (NPL),A
        XOR A
        LD (P1TEAM),A
        LD A,(NPL)
        DEC A
        JR NZ,.vp
        LD DE,S_TEAM
        CALL A_SEEK
        LD HL,T_TEAM
        CALL A_SAY
        CALL A_YESNO
        LD A,0
        JR C,.q
        JR NZ,.q
        INC A
.q:     LD (P1TEAM),A
        LD HL,T_DOWN
        CALL A_SAY
.vp:    LD A,(MODE)
        CP 1
        JR NZ,.toss
        LD A,(VOICEON)
        OR A
        JR NZ,.toss
        LD DE,S_VOICE
        CALL A_SEEK
        LD HL,T_VP
        CALL A_SAY
        CALL A_YESNO
        JR C,.toss
        JR Z,.toss
        LD IX,VOCAB
        CALL A_TRAIN
.toss:  LD DE,1840              ; referee + captains, San Diego wins the toss
        LD BC,775
        CALL CLIP
        XOR A
        CALL KICKTO

; ================================================================ main loop
MAIN:   CALL LED
        LD HL,(CLK)
        LD A,H
        OR L
        JR NZ,.pl
        CALL ENDQ
.pl:    LD HL,KEYFLAG
        RES 0,(HL)
        CALL SITU
        CALL GETOFF
        CALL GETDEF
        CALL A_SBIN
        LD A,(OCALL)
        LD HL,ONAMES
        CALL NTH
        CALL A_SBST
        LD A,(OCALL)
        CP 9
        JR NC,.sp
        LD HL,T_VERSUS
        CALL A_SBST
        LD A,(DCALL)
        LD HL,DNAMES
        CALL NTH
        CALL A_SBST
.sp:    CALL A_SBGO
        LD A,(OCALL)
        CP 10
        JP Z,PUNT
        CALL RESOLVE
        CALL SHOW
        JP APPLY

; ---------------------------------------------------------------- situation speech
SITU:   CALL A_SBIN
        LD A,(DOWN)
        DEC A
        LD HL,DWN
        CALL NTH
        CALL A_SBST
        LD A,(YDL)
        LD B,A
        LD A,100
        SUB B
        LD B,A
        LD A,(TOGO)
        CP B
        JR C,.n
        LD HL,T_GOAL
        CALL A_SBST
        JR .y
.n:     CALL A_SBNUM
.y:     LD HL,T_ON
        CALL A_SBST
        LD A,(YDL)
        CP 50
        JR Z,.mid
        LD B,A
        LD A,(OFFT)
        JR C,.own
        XOR 1
.own:   PUSH BC
        LD HL,TEAMS
        CALL NTH
        CALL A_SBST
        POP BC
        LD A,B
        CP 50
        JR C,.o2
        LD A,100
        SUB B
.o2:    CALL A_SBNUM
        JR .e
.mid:   LD A,50
        CALL A_SBNUM
.e:     LD HL,T_YARD
        CALL A_SBST
        JP A_SBGO
NTH:    OR A                    ; HL = list of asciiz, A = index
        RET Z
        LD B,A
.k:     LD A,(HL)
        INC HL
        OR A
        JR NZ,.k
        DJNZ .k
        RET
; Z = team A is played by the computer
ISCPU:  LD B,A
        LD A,(NPL)
        CP 2
        JR Z,.h
        LD A,(P1TEAM)
        CP B
        JR Z,.h
        XOR A
        RET
.h:     OR 1
        RET

; ---------------------------------------------------------------- offensive call
GETOFF: LD A,(OFFT)
        CALL ISCPU
        JP Z,CPUOFF
        LD A,(OFFT)
        LD E,A
        LD D,0
        LD HL,S_OFFC
        ADD HL,DE
        EX DE,HL
        CALL A_SEEK
        CALL A_SBIN
        LD A,(OFFT)
        LD HL,TEAMS
        CALL NTH
        CALL A_SBST
        LD HL,T_SELO
        CALL A_SBST
        CALL A_SBGO
        LD A,2
        LD (TRY),A
.k:     LD DE,1500
        CALL A_KEYN
        JR C,.to
        LD HL,OKEYS
        LD BC,11
        CPIR
        JR NZ,.sp
        LD A,10
        SUB C
        LD (OCALL),A
        CP 9
        RET NZ
        LD A,(YDL)               ; field goal only from the 45 or closer
        CP 55
        RET NC
        LD HL,T_FAR
        CALL A_SAY
        JR .k
.sp:    CALL INFO
        JR GETOFF
.to:    LD HL,T_PSEL
        CALL A_SAY
        LD HL,TRY
        DEC (HL)
        JR NZ,.k
        JP CPUOFF
INFO:   CP '8'
        JP NZ,INFOA
SAYSC:  CALL A_SBIN
        LD HL,T_CH
        CALL A_SBST
        LD A,(SCORE)
        CALL A_SBNUM
        LD HL,T_RA
        CALL A_SBST
        LD A,(SCORE+1)
        CALL A_SBNUM
        LD HL,T_DOT
        CALL A_SBST
        JP A_SBGO
INFOA:  CP '7'
        JP NZ,INFOB
SAYCL:  CALL A_SBIN
        LD HL,(CLK)
        LD DE,60
        LD B,0
.m:     OR A
        SBC HL,DE
        JR C,.s
        INC B
        JR .m
.s:     ADD HL,DE
        PUSH HL
        LD A,B
        CALL A_SBNUM
        LD HL,T_MIN
        CALL A_SBST
        POP HL
        LD A,L
        CALL A_SBNUM
        LD HL,T_SEC
        CALL A_SBST
        JP A_SBGO
INFOB:  CP '9'
        JP Z,SITU
        CP '3'
        JR NZ,.c
        LD A,(P1TEAM)
        LD E,A
        LD D,0
        LD HL,TMO
        ADD HL,DE
        LD A,(HL)
        OR A
        LD DE,T_NOTMO
        JR Z,.t
        DEC (HL)
        LD DE,S_TMO
        CALL A_SEEK
        LD DE,T_TMO
.t:     EX DE,HL
        CALL A_SAY
        LD DE,200
        JP B_WAIT
.c:     LD HL,T_BAD
        JP A_SAY
CPUOFF: LD A,(DOWN)
        CP 4
        JR NZ,.n4
        LD A,(YDL)
        CP 62
        LD A,9
        JR NC,.set
        LD A,(TOGO)
        CP 2
        JR NC,.punt
        LD A,(YDL)
        CP 50
        LD A,8
        JR NC,.set
.punt:  LD A,10
        JR .set
.n4:    CP 3
        JR NZ,.any
        LD A,(TOGO)
        CP 3
        JR C,.sh
        CP 8
        JR C,.any
        CALL A_RND
        AND 3
        LD HL,LONGS
        JR .tb
.sh:    CALL A_RND
        AND 3
        LD HL,SHORTS
        JR .tb
.any:   CALL A_RND
        AND 15
        LD HL,ANYS
.tb:    LD E,A
        LD D,0
        ADD HL,DE
        LD A,(HL)
.set:   LD (OCALL),A
        RET
LONGS:  DB 0,2,2,3
SHORTS: DB 5,6,8,1
ANYS:   DB 0,1,1,2,2,2,3,4,5,5,5,6,6,6,7,7

; ---------------------------------------------------------------- defensive call
GETDEF: LD A,(OCALL)
        CP 9
        RET NC
        LD A,(OFFT)
        XOR 1
        CALL ISCPU
        JR Z,CPUDEF
        LD A,(OFFT)
        XOR 1
        LD E,A
        LD D,0
        LD HL,S_DEFC
        ADD HL,DE
        EX DE,HL
        CALL A_SEEK
        CALL A_SBIN
        LD A,(OFFT)
        XOR 1
        LD HL,TEAMS
        CALL NTH
        CALL A_SBST
        LD HL,T_SELD
        CALL A_SBST
        CALL A_SBGO
        LD A,2
        LD (TRY),A
.k:     LD DE,1500
        CALL A_KEYN
        JR C,.to
        LD HL,DKEYS
        LD BC,5
        CPIR
        JR NZ,.sp
        LD A,4
        SUB C
        LD (DCALL),A
        RET
.sp:    CALL INFO
        JR .k
.to:    LD HL,T_PSEL
        CALL A_SAY
        LD HL,TRY
        DEC (HL)
        JR NZ,.k
CPUDEF: LD A,(TOGO)
        CP 8
        LD HL,DLONG
        JR NC,.l
        LD HL,DSHRT
.l:     CALL A_RND
        AND 7
        LD E,A
        LD D,0
        ADD HL,DE
        LD A,(HL)
        LD (DCALL),A
        RET
DLONG:  DB 3,3,2,2,4,4,0,3
DSHRT:  DB 0,0,1,1,2,4,4,0

; ---------------------------------------------------------------- outcome: 16 sided roll + match-up -> grade 0..3
RESOLVE:LD A,100
        LD HL,YDL
        SUB (HL)
        LD (LEFT),A
        LD A,(OCALL)
        LD (PTY),A
        CP 9
        JR Z,FGOAL
        LD E,A                  ; matrix[o*5+d]
        ADD A,A
        ADD A,A
        ADD A,E
        LD HL,DCALL
        ADD A,(HL)
        LD E,A
        LD D,0
        LD HL,MATRIX
        ADD HL,DE
        CALL A_RND
        AND 15
        ADD A,(HL)              ; matrix is biased 0..6 (3 = neutral)
        LD B,0
        CP 5
        JR C,.g
        INC B
        CP 9
        JR C,.g
        INC B
        CP 16
        JR C,.g
        INC B
.g:     LD A,B
        LD (GRADE),A
        JR PICKPL
FGOAL:  CALL A_RND
        LD C,A
        LD A,(LEFT)
        ADD A,17
        LD B,245
        CP 30
        JR C,.p
        LD B,205
        CP 40
        JR C,.p
        LD B,140
        CP 50
        JR C,.p
        LD B,70
.p:     LD A,C
        CP B
        LD A,3
        JR C,.s
        XOR A
.s:     LD (GRADE),A
; choose a clip: same side, team, type, grade; widen the search when nothing legal is left
PICKPL: LD A,0
        LD (TRY),A
.again: LD A,0
        LD (CNT),A
        LD A,255
        LD (PICK),A
        CALL SCAN
        LD A,(CNT)
        OR A
        JR NZ,.got
        LD HL,TRY               ; try 1: grade-1, 2: grade+1 ... then the related play type
        INC (HL)
        LD A,(HL)
        CP 5
        JR C,.gr
        LD (HL),0
        LD A,(PTY)
        LD E,A
        LD D,0
        LD HL,ALT
        ADD HL,DE
        LD A,(HL)
        LD (PTY),A
        JR .again
.gr:    LD HL,GRADE
        INC (HL)
        LD A,(HL)
        CP 4
        JR C,.again
        LD (HL),0
        JR .again
.got:   LD B,A
        CALL A_RND
.md:    CP B
        JR C,.ok
        SUB B
        JR .md
.ok:    LD (PICK),A
        LD A,0
        LD (CNT),A
        CALL SCAN
        RET
; walk the clip table; counts legal clips, stops at number PICK (PTR,RSLT,YDS)
SCAN:   IN A,(P_DISC)
        AND 2                   ; 0 / 2
        LD HL,OFFT
        ADD A,(HL)
        ADD A,A
        LD E,A
        LD D,0
        LD HL,BLOCKS
        ADD HL,DE
        LD A,(HL)
        INC HL
        LD H,(HL)
        LD L,A
        PUSH HL
        POP IX
.n:     LD A,(IX+0)
        OR (IX+1)
        RET Z
        LD A,(IX+3)             ; b0-3 type b4-6 grade.. see gen_nfl.py
        AND 15
        LD HL,PTY
        CP (HL)
        JR NZ,.x
        LD A,(IX+3)
        RLCA
        RLCA
        RLCA
        RLCA
        AND 3
        LD HL,GRADE
        CP (HL)
        JR NZ,.x
        LD A,(IX+4)
        AND 7
        CP 3                    ; touchdown clip: legal only inside its distance
        LD A,(IX+5)
        LD HL,LEFT
        JR NZ,.nt
        CP (HL)
        JR C,.x                 ; yards < left
        JR .lg
.nt:    BIT 7,A
        JR NZ,.lg
        CP (HL)
        JR NC,.x                ; would reach the end zone
.lg:    LD HL,(LAST)            ; not the clip just shown
        LD A,(IX+0)
        CP L
        JR NZ,.l2
        LD A,(IX+1)
        CP H
        JR Z,.x
.l2:    LD HL,CNT
        LD A,(PICK)
        CP (HL)
        JR NZ,.c
        LD (PTR),IX
        LD A,(IX+4)
        AND 7
        LD (RSLT),A
        LD A,(IX+5)
        LD (YDS),A
        RET
.c:     INC (HL)
.x:     LD DE,6
        ADD IX,DE
        JR .n
SHOW:   LD IX,(PTR)
        LD E,(IX+0)
        LD D,(IX+1)
        LD (LAST),DE
        LD L,(IX+2)             ; length in units of 8 ticks
        LD H,0
        ADD HL,HL
        ADD HL,HL
        ADD HL,HL
        LD B,H
        LD C,L
; DE frame, BC ticks: play a clip, ENTER skips
CLIP:   PUSH BC
        CALL A_SEEK
        CALL B_PLAY
        POP DE
        CALL A_KEY
        JP B_STILL

; ---------------------------------------------------------------- apply result
APPLY:  LD A,(RSLT)              ; 0 G 1 I 2 X 3 T 4 L 5 K 6 Y 7 N
        ADD A,A
        LD E,A
        LD D,0
        LD HL,RTAB
        ADD HL,DE
        LD A,(HL)
        INC HL
        LD H,(HL)
        LD L,A
        JP (HL)
RTAB:   DW RGAIN,RINC,RINT,RTD,RFUM,RSACK,RFGY,RFGN
RGAIN:  LD BC,34
        CALL TICK
        LD A,(YDS)
        OR A
        LD HL,T_NOG
        JR Z,.z
        CALL SAYYD
        JR MOVE
.z:     CALL A_SAY
        JR MOVE
RSACK:  LD BC,30
        CALL TICK
        LD HL,T_SACK
        CALL A_SAY
        LD A,(YDS)
        CALL SAYYD
MOVE:   LD A,(YDS)
        LD HL,YDL
        ADD A,(HL)
        BIT 7,A
        JP NZ,SAFETY
        OR A
        JP Z,SAFETY
        LD (HL),A
        LD A,(YDS)
        LD B,A
        LD A,(TOGO)
        SUB B
        JR Z,.fd
        BIT 7,A
        JR NZ,.fd
        LD (TOGO),A
        JR NEXTD
.fd:    LD HL,T_FD
        CALL A_SAY
        CALL NEWDWN
        JP MAIN
RINC:   LD BC,10
        CALL TICK
        LD HL,T_INC
        CALL A_SAY
NEXTD:  LD HL,DOWN
        INC (HL)
        LD A,(HL)
        CP 5
        JP C,MAIN
        LD HL,T_OVER
        CALL A_SAY
        LD C,0
        JR TURNOV
RINT:   LD BC,20
        CALL TICK
        LD DE,S_TURN
        CALL A_SEEK
        LD HL,T_INT
        CALL A_SAY
        LD C,14
        JR TURNOV
RFUM:   LD BC,20
        CALL TICK
        LD DE,S_FUM
        CALL A_SEEK
        LD HL,T_FUM
        CALL A_SAY
        LD C,2
TURNOV: LD A,(YDL)               ; C yards down field, ball changes hands
        ADD A,C
        LD B,A
        LD A,100
        SUB B
        JR C,.tb
        CP 6
        JR NC,.s
.tb:    LD A,20
.s:     LD (YDL),A
        LD A,(OFFT)
        XOR 1
        LD (OFFT),A
        CALL NEWDWN
        CALL HAVE
        JP MAIN
HAVE:   LD A,(OFFT)             ; THE RAIDERS HAVE THE BALL
        LD E,A
        LD D,0
        LD HL,S_BALL
        ADD HL,DE
        EX DE,HL
        CALL A_SEEK
        CALL A_SBIN
        LD HL,T_THE
        CALL A_SBST
        LD A,(OFFT)
        LD HL,TEAMS
        CALL NTH
        CALL A_SBST
        LD HL,T_HAVE
        CALL A_SBST
        CALL A_SBGO
        LD DE,60
        JP B_WAIT
NEWDWN: LD A,1
        LD (DOWN),A
        LD A,10
        LD (TOGO),A
        RET
RTD:    LD BC,20
        CALL TICK
        LD A,7
        CALL ADDSC
        LD A,(OFFT)
        LD E,A
        LD D,0
        LD HL,S_TD
        ADD HL,DE
        EX DE,HL
        CALL A_SEEK
        CALL A_SBIN
        LD HL,T_TD
        CALL A_SBST
        LD A,(OFFT)
        LD HL,TEAMS
        CALL NTH
        CALL A_SBST
        LD HL,T_XP
        CALL A_SBST
        CALL A_SBGO
        JR AFTSC
RFGY:   LD BC,10
        CALL TICK
        LD A,3
        CALL ADDSC
        LD DE,S_FGY
        CALL A_SEEK
        LD HL,T_FGY
        CALL A_SAY
AFTSC:  CALL LED
        CALL SAYSC
        LD A,(OFFT)
        XOR 1
        CALL KICKTO
        JP MAIN
RFGN:   LD BC,10
        CALL TICK
        LD DE,S_FGN
        CALL A_SEEK
        LD HL,T_FGN
        CALL A_SAY
        LD C,0
        JP TURNOV
SAFETY: LD DE,S_SAF
        CALL A_SEEK
        LD HL,T_SAF
        CALL A_SAY
        LD A,(OFFT)
        XOR 1
        LD (OFFT),A
        LD A,2
        CALL ADDSC
        LD A,(OFFT)
        XOR 1
        LD (OFFT),A
        JR AFTSC
PUNT:   LD BC,20
        CALL TICK
        LD DE,S_PUNT
        CALL A_SEEK
        CALL A_RND
        AND 15
        ADD A,32
        LD C,A
        PUSH BC
        CALL A_SBIN
        LD HL,T_PUNT
        CALL A_SBST
        POP BC
        PUSH BC
        LD A,C
        CALL A_SBNUM
        LD HL,T_YDS
        CALL A_SBST
        CALL A_SBGO
        POP BC
        JP TURNOV
KICKTO: LD (OFFT),A             ; kick off, A = receiving team
        LD HL,T_KICK
        CALL A_SAY
        CALL A_RND
        AND 15
        ADD A,18
        LD (YDL),A
        LD BC,8
        CALL TICK
        CALL NEWDWN
        CALL LED
        JP HAVE
ADDSC:  LD B,A
        LD A,(OFFT)
        LD E,A
        LD D,0
        LD HL,SCORE
        ADD HL,DE
        LD A,(HL)
        ADD A,B
        LD (HL),A
        RET
; clock runs BC seconds
TICK:   LD HL,(CLK)
        OR A
        SBC HL,BC
        JR NC,.s
        LD HL,0
.s:     LD (CLK),HL
        RET
SAYYD:  BIT 7,A
        LD HL,T_GAIN
        JR Z,.p
        NEG
        LD HL,T_LOSS
.p:     PUSH AF
        PUSH HL
        CALL A_SBIN
        POP HL
        CALL A_SBST
        POP AF
        PUSH AF
        CALL A_SBNUM
        POP AF
        LD HL,T_YDS
        DEC A
        JR NZ,.y
        LD HL,T_YD1
.y:     CALL A_SBST
        JP A_SBGO

; ---------------------------------------------------------------- quarters, half time = turn the disc
ENDQ:   LD HL,QTR
        LD A,(HL)
        CP 4
        JP Z,FINAL
        INC (HL)
        LD HL,300
        LD (CLK),HL
        CP 2
        JR Z,.half
        CALL .card
        JP LED
.card:  CALL COINUP
        LD A,(QTR)
        DEC A
        LD E,A
        LD D,0
        LD HL,S_QTR
        ADD HL,DE
        EX DE,HL
        CALL A_SEEK
        LD A,(QTR)
        DEC A
        LD HL,QTRS
        CALL NTH
        JP A_SAY
.half:  LD DE,S_HALF
        CALL A_SEEK
        LD HL,T_HALF
        CALL A_SAY
        CALL SAYSC
        LD A,3
        LD (TMO),A
        LD (TMO+1),A
        LD A,2
        CALL A_SIDE
        CALL .card
        CALL LED
        LD A,1                  ; raiders receive the second half
        JP KICKTO
FINAL:  LD DE,S_FINAL
        CALL A_SEEK
        LD HL,T_FINAL
        CALL A_SAY
        CALL SAYSC
        LD HL,SCORE
        LD A,(HL)
        INC HL
        CP (HL)
        LD HL,T_TIE
        JR Z,.w
        LD HL,T_WCH
        JR NC,.w
        LD HL,T_WRA
.w:     CALL A_SAY
        LD DE,240
        CALL B_WAIT
        LD HL,T_AGAIN
        CALL A_SAY
        CALL A_YESNO
        JP C,8000h
        JP Z,8000h
        JP START

; ---------------------------------------------------------------- arcade mode: one coin = one quarter
COINUP: LD A,(MODE)
        CP 2
        RET NZ
        LD A,8                  ; about 70 s to continue, then back to the attract
        LD (WAITN),A
.w:     LD A,(CREDLO)
        OR A
        JR NZ,.ok
        LD DE,S_COIN
        CALL A_SEEK
        LD HL,T_COIN
        CALL A_SAY
        LD DE,480
        CALL B_TMSET
.t:     LD A,(CREDLO)
        OR A
        JR NZ,.ok
        CALL B_TMTST
        JR Z,.t
        LD A,(QTR)              ; attract while nobody pays
        DEC A
        JR Z,.att
        LD HL,WAITN
        DEC (HL)
        JR NZ,.w
        JP START
.att:
        LD DE,115
        LD BC,1800
        CALL CLIP
        JR .w
.ok:    SUB 3                   ; the OS adds 3 units per coin (BCD)
        DAA
        JR NC,.s
        XOR A
.s:     LD (CREDLO),A
        CALL 0287h              ; refresh credit digits
        LD HL,T_THX
        JP A_SAY

; ---------------------------------------------------------------- LED score panel
LED:    LD A,(SCORE)
        LD D,00h
        LD C,P_LED1
        CALL TWO
        LD A,(SCORE+1)
        LD D,20h
        CALL TWO
        LD A,(QTR)
        OR 40h
        OUT (P_LED1),A
        LD A,(DOWN)
        OR 50h
        OUT (P_LED1),A
        LD A,(YDL)
        CP 51
        JR C,.y
        LD B,A
        LD A,100
        SUB B
.y:     LD D,60h
        CALL TWO
        LD HL,(CLK)
        LD DE,60
        LD B,0
.m:     OR A
        SBC HL,DE
        JR C,.s
        INC B
        JR .m
.s:     ADD HL,DE
        LD A,B
        LD C,P_LED2
        OUT (C),A
        LD A,L
        LD D,10h
        CALL TWO
        LD A,(TOGO)
        LD D,30h
        CALL TWO
        LD A,(OFFT)
        OR 50h
        OUT (P_LED2),A
        RET
TWO:    LD B,0                  ; A -> two digits at address D, port C
.t:     CP 10
        JR C,.o
        SUB 10
        INC B
        JR .t
.o:     LD E,A
        LD A,B
        OR D
        OUT (C),A
        LD A,D
        ADD A,10h
        OR E
        OUT (C),A
        RET

; ================================================================ data
OKEYS:  DB "WERTYUIO654"        ; keyboard overlay of the original NFL cartridge
DKEYS:  DB "XCVBN"
ONAMES: DB " SCREEN PASS ",0," SHORT PASS ",0," MEDIUM PASS ",0," BOMB ",0," OPTION ",0," MIDDLE RUN ",0," END RUN ",0," DRAW PLAY ",0," QUARTERBACK SNEAK ",0," FIELD GOAL.",0," PUNT.",0
DNAMES: DB " CONTAIN.",0," STACK.",0," BLITZ.",0," PREVENT.",0," STANDARD.",0
T_VERSUS DB " VERSUS ",0
TEAMS:  DB " CHARGERS ",0," RAIDERS ",0
DWN:    DB " FIRST AND ",0," SECOND AND ",0," THIRD AND ",0," FOURTH AND ",0
QTRS:   DB " FIRST QUARTER.",0," SECOND QUARTER.",0," THIRD QUARTER.",0," FOURTH QUARTER.",0
ALT:    DB 1,2,1,2,6,6,5,5,5,9  ; related play type
;        CON STA BLI PRE STD
MATRIX: DB 1,4,6,5,3            ; screen
        DB 3,5,4,5,3            ; short
        DB 4,5,1,1,3            ; medium
        DB 4,5,2,0,3            ; bomb
        DB 1,4,4,5,3            ; option
        DB 5,0,3,6,3            ; middle run
        DB 0,3,4,6,3            ; end run
        DB 4,1,6,5,3            ; draw
        DB 5,1,3,6,3            ; sneak
T_VS:   DB " DO YOU WANT TO PLAY AGAINST ME?",0
T_TEAM: DB " DO YOU WANT TO BE THE CHARGERS?",0
T_DOWN: DB " YOU ARE GOING DOWN.",0
T_VP:   DB " DO YOU WANT TO MAKE A VOICE PRINT?",0
T_GOAL: DB " GOAL ",0
T_ON:   DB ", BALL IS ON THE ",0
T_YARD: DB " YARD LINE.",0
T_SELO: DB ", SELECT OFFENSIVE PLAY.",0
T_SELD: DB ", SELECT DEFENSIVE PLAY.",0
T_PSEL: DB " PLEASE SELECT A PLAY.",0
T_FAR:  DB " THAT IS TOO FAR FOR A FIELD GOAL.",0
T_CH:   DB " SCORE IS, CHARGERS ",0
T_RA:   DB ", RAIDERS ",0
T_DOT:  DB ".",0
T_MIN:  DB " MINUTES, ",0
T_SEC:  DB " SECONDS TO GO.",0
T_NOTMO DB " YOU HAVE NO TIME OUTS LEFT.",0
T_TMO:  DB " TIME OUT.",0
T_BAD:  DB " THAT WILL NOT WORK HERE.",0
T_NOG:  DB " NO GAIN.",0
T_GAIN: DB " GAIN OF ",0
T_LOSS: DB " LOSS OF ",0
T_YDS:  DB " YARDS.",0
T_YD1:  DB " YARD.",0
T_FD:   DB " FIRST DOWN.",0
T_SACK: DB " SACK.",0
T_INC:  DB " INCOMPLETE.",0
T_OVER: DB " YOU RAN OUT OF DOWNS.",0
T_INT:  DB " INTERCEPTION.",0
T_FUM:  DB " FUMBLE. THE BALL IS LOOSE.",0
T_THE:  DB " THE ",0
T_HAVE: DB " HAVE THE BALL.",0
T_TD:   DB " TOUCHDOWN ",0
T_XP:   DB ". THE EXTRA POINT IS GOOD.",0
T_FGY:  DB " THE FIELD GOAL IS GOOD.",0
T_FGN:  DB " THE KICK IS NO GOOD.",0
T_SAF:  DB " SAFETY. 2 POINTS.",0
T_PUNT: DB " PUNT OF ",0
T_KICK: DB " KICK OFF.",0
T_HALF: DB " HALF TIME.",0
T_FINAL DB " THAT IS THE END OF THE GAME.",0
T_TIE:  DB " IT IS A TIE GAME.",0
T_WCH:  DB " SAN DIEGO WINS THE GAME.",0
T_WRA:  DB " THE RAIDERS WIN THE GAME.",0
T_AGAIN DB " DO YOU WANT TO PLAY AGAIN?",0
T_COIN: DB " PLEASE INSERT COIN.",0
T_THX:  DB " THANK YOU.",0
VOCAB:  INCLUDE "vocnfl.inc"
        INCLUDE "nflclips.inc"
ENDC:   DISPLAY "NFL cart used ",/D,ENDC-0C000h
        SAVEBIN "hal_nfl.bin",0C000h,4000h
