        DEVICE NOSLOT64K
        INCLUDE "halcyon.inc"
        ORG 8000h
        JP BOOT
        JP XLATE
        JP IRQH
        JP SAY
        JP SEEKRAW
        JP GETKEY
        JP B_BUFINI
        JP SBSTR
        JP SBNUM
        JP B_SPEAK
        JP NEEDSIDE
        JP RND
        JP TRAIN
        JP YESNO
        JP LISTEN
        JP GETKEYN
        DB "HAL-2 SYSTEM ROM V1.0  CLONE BY TELETRONICS / BASED ON RDI OS 1984",0

; ---------------------------------------------------------------- boot
BOOT:   LD A,0F8h
        OUT (P_DIP),A
        LD (DIPCOPY),A
        XOR A
        OUT (P_VCMD),A
        LD (RAWF),A
        LD (MODE),A
        LD (VOICEON),A
        LD (CREDLO),A
        LD (CREDLO+1),A
        LD HL,T_WELC
        CALL SAY
WCART:  IN A,(P_DISC)
        BIT 3,A
        JR NZ,HAVEC
        LD HL,T_NOCART
        CALL SAY
        LD DE,360
        CALL B_WAIT
        JR WCART
HAVEC:  LD B,1                  ; which kind of cartridge
        LD HL,0C000h
        LD A,(HL)
        CP 'R'
        JR NZ,.t
        INC HL
        LD A,(HL)
        CP 'D'
        JR NZ,.t
        LD B,2
.t:     LD A,B
        LD (CTYPE),A
WDISC:  IN A,(P_DISC)
        BIT 0,A
        JR NZ,HAVED
        LD A,1
        OUT (P_TRAY),A
        LD HL,T_NODISC
        CALL SAY
        LD DE,360
        CALL B_WAIT
        JR WDISC
HAVED:  CALL B_LDTYPE           ; player interface type
        CALL B_PLAY
        LD HL,T_INIT
        CALL SAY
        LD DE,150
        CALL B_WAIT
        LD A,1
        CALL NEEDSIDE           ; every title starts on side 1
        ; "do you want to play ..."
.ask:   LD DE,1200              ; thayer title card
        LD A,(CTYPE)
        CP 1
        JR Z,.a1
        LD HL,(0C009h)          ; native cart title still
        EX DE,HL
.a1:    CALL SEEKRAW
        CALL B_BUFINI
        LD HL,T_WANT
        CALL SBSTR
        LD HL,T_TQ
        LD A,(CTYPE)
        CP 1
        JR Z,.a2
        LD HL,(0C007h)
.a2:    CALL SBSTR
        CALL B_SPEAK
        CALL YESNO
        JR NC,.a3
        JR .ask
.a3:    JR NZ,MENU
        LD A,1
        OUT (P_TRAY),A
        LD HL,T_CHANGE
        CALL SAY
        LD DE,600
        CALL B_WAIT
        JP WCART
; ---------------------------------------------------------------- home / arcade
MENU:   LD DE,S_MODE
        CALL SEEKRAW
        LD HL,T_MODE
        CALL SAY
        LD DE,900
        CALL GETKEY
        JR C,MENU
        CP '1'
        JR Z,HOME
        CP '2'
        JR NZ,MENU
        LD A,2
        LD (MODE),A
        LD A,0FFh               ; 110 s per coin, 3 lives, demo sounds
        JR SETM
HOME:   LD A,1
        LD (MODE),A
        LD A,0E8h               ; free play, 5 lives
SETM:   OUT (P_DIP),A
        LD (DIPCOPY),A
        LD A,(MODE)
        LD HL,T_HOME
        DEC A
        JR Z,.s
        LD HL,T_ARC
.s:     CALL SAY
        LD A,(CTYPE)
        CP 2
        JP Z,0C004h             ; native cartridge takes over
        LD A,(0C000h)
        JP 012Ch                ; back into the RDI OS, service switch test and main loop

; ---------------------------------------------------------------- OS state 2 wrapper (cart table C041h -> here)
STATE2: LD A,(MODE)
        CP 1
        JP NZ,0E4Bh
        LD A,1
        CALL NEEDSIDE
        LD DE,1240
        CALL SEEKRAW
        LD HL,T_VOICE
        CALL SAY
        CALL YESNO
        JR C,.m
        JR Z,.m
        LD IX,VOCTQ
        CALL TRAIN
.m:     LD DE,8820              ; BEGIN GAME / INTRODUCTION / WRITTEN HISTORY
        CALL SEEKRAW
        LD HL,T_SEL
        CALL SAY
        LD DE,1200
        CALL GETKEY
        JR C,.m
        CP '1'
        JR Z,.go
        CP '2'
        JR Z,INTRO
        CP '3'
        JP Z,HIST
        CP '4'
        JR Z,TRAIL
        LD HL,T_BAD
        CALL SAY
        JR .m
.go:    LD HL,T_LUCK
        CALL SAY
        JP 0E4Bh
INTRO:  LD DE,3404
        CALL SEEKRAW
        CALL B_PLAY
        LD DE,9000              ; (7905-3404)*2 ticks
        CALL GETKEY
        CALL B_STILL
        JP STATE2.m
TRAIL:  LD DE,28352             ; COMING ATTRACTIONS
        CALL SEEKRAW
        CALL B_PLAY
        LD DE,23900
        CALL GETKEY
        CALL B_STILL
        JP STATE2.m
HIST:   LD HL,PAGES
.p:     LD E,(HL)
        INC HL
        LD D,(HL)
        INC HL
        LD A,D
        OR E
        JP Z,STATE2.m
        PUSH HL
        CALL SEEKRAW
        CALL B_PLAY             ; narration runs under the page
        LD DE,1430
        CALL GETKEY
        PUSH AF
        CALL B_STILL
        POP AF
        POP HL
        JR C,.p
        CP '0'                  ; NO = leave the book
        JP Z,STATE2.m
        CP 80h
        JP Z,STATE2.m
        JR .p
PAGES:  INCLUDE "pages.inc"

; ---------------------------------------------------------------- frame translation, called from OS 1D9Bh
XLATE:  LD A,(RAWF)
        OR A
        JP NZ,B_BIN2D
        LD A,(CTYPE)
        CP 1
        JP NZ,B_BIN2D
        PUSH IX
        PUSH IY
        PUSH BC
        PUSH DE
        PUSH HL
        LD DE,(LDFRAME)
        LD IX,SEGTAB
.n:     LD L,(IX+7)             ; start of next segment
        LD H,(IX+8)
        LD A,H
        OR L
        JR Z,.hit
        EX DE,HL
        OR A
        SBC HL,DE               ; frame - next
        ADD HL,DE
        EX DE,HL
        JR C,.hit
        LD BC,7
        ADD IX,BC
        JR .n
.hit:   LD A,(IX+2)
        AND 3
        JR Z,.any
        PUSH IX
        PUSH DE
        CALL NEEDSIDE
        POP DE
        POP IX
.any:   LD L,(IX+3)             ; side 1 value
        LD H,(IX+4)
        IN A,(P_DISC)
        BIT 1,A
        JR Z,.s1
        LD L,(IX+5)
        LD H,(IX+6)
.s1:    BIT 7,(IX+2)            ; absolute still ?
        JR NZ,.abs
        ADD HL,DE
.abs:   LD (LDFRAME),HL
        XOR A
        LD (LDFRAME+2),A
        LD (0A787h),A
        POP HL
        POP DE
        POP BC
        POP IY
        POP IX
        JP B_BIN2D
SEGTAB: INCLUDE "segtab.inc"
        DW 0

; ---------------------------------------------------------------- disc side control: A = 1 / 2
NEEDSIDE:
        LD B,A
        CALL CHKSIDE
        RET Z
        PUSH BC
        LD A,(CTYPE)
        CP 1
        JR NZ,.nat
        LD DE,28134             ; "PLEASE TURN VIDEODISC TO SIDE 2" on side 1
        LD A,B
        CP 2
        JR Z,.go
        LD DE,45673             ; "... SIDE 1" on side 2
        JR .go
.nat:   LD DE,S_FLIP1
        LD A,B
        CP 1
        JR Z,.go
        INC DE
.go:    CALL SEEKRAW
        POP BC
.say:   PUSH BC
        CALL B_BUFINI
        LD HL,T_TURN
        CALL SBSTR
        POP BC
        PUSH BC
        LD A,B
        CALL SBNUM
        CALL B_SPEAK
        LD A,1
        OUT (P_TRAY),A
        LD DE,900
        CALL B_TMSET
.w:     POP BC
        PUSH BC
        CALL CHKSIDE
        JR Z,.ok
        CALL B_TMTST
        JR Z,.w
        POP BC
        JR .say
.ok:    LD DE,100               ; blue lead-in while the player settles
        LD A,(CTYPE)
        CP 1
        JR Z,.st
        LD DE,(0C009h)          ; native cart: title frame of this side
        POP BC
        PUSH BC
        LD A,B
        CP 1
        JR Z,.st
        LD DE,(0C00Bh)
.st:    CALL SEEKRAW
        LD DE,60
        CALL B_WAIT
        LD HL,T_THX
        CALL SAY
        POP BC
        LD A,B
        RET
CHKSIDE:IN A,(P_DISC)           ; Z = disc present with side B up
        BIT 0,A
        JR Z,.no
        RRCA
        AND 1
        INC A
        CP B
        RET
.no:    OR 1
        RET

; ---------------------------------------------------------------- video helpers
SEEKRAW:PUSH IX
        PUSH IY
        PUSH BC
        PUSH HL
        LD HL,KEYFLAG
        RES 0,(HL)
        LD A,1
        LD (RAWF),A
        CALL B_SEEK
        XOR A
        LD (RAWF),A
        POP HL
        POP BC
        POP IY
        POP IX
        RET

; ---------------------------------------------------------------- speech helpers (RDI text to speech in U33)
SAY:    PUSH HL
        CALL B_BUFINI
        POP HL
        CALL SBSTR
        JP B_SPEAK
SBSTR:  LD DE,(BUFPTR)          ; BUFLEN = index of the last char, BUFPTR = next free
.l:     LD A,(HL)
        OR A
        JR Z,.e
        LD (DE),A
        INC HL
        INC E
        LD A,E
        CP 0E0h
        JR C,.l
.e:     LD (BUFPTR),DE
        LD A,E
        DEC A
        LD (BUFLEN),A
        RET
SBNUM:  CP 20                   ; 0-99
        JR NC,.t
        LD HL,NUMS
.f:     OR A
        JR Z,SBSTR
        LD B,A
.k:     LD A,(HL)
        INC HL
        OR A
        JR NZ,.k
        DJNZ .k
        JR SBSTR
.t:     LD C,0
.d:     CP 10
        JR C,.o
        SUB 10
        INC C
        JR .d
.o:     PUSH AF
        LD A,C
        SUB 2
        LD HL,TENS
        CALL .f
        POP AF
        OR A
        RET Z
        LD HL,NUMS
        JR .f

; ---------------------------------------------------------------- keys (keyboard or voice, both post KEYCODE)
GETKEY:                         ; a key typed while HALCYON talks is kept (SEEKRAW clears it)
GETKEYN:CALL B_TMSET
.w:     LD HL,(SEED)
        INC HL
        LD (SEED),HL
        LD HL,KEYFLAG
        BIT 0,(HL)
        JR NZ,.k
        CALL B_TMTST
        JR Z,.w
        SCF
        RET
.k:     RES 0,(HL)
        LD HL,0BE07h            ; stop timer
        LD (HL),0
        LD A,(KEYCODE)
        CP 80h                  ; blue keys 1-4 count as digits here
        JR C,.x
        CP 84h
        JR NC,.x
        SUB 80h-'1'
.x:     OR A
        RET
YESNO:  LD DE,900
        CALL GETKEY
        RET C
        CP '1'
        JR Z,.y
        CP 'Y'
        JR Z,.y
        CP '0'
        JR Z,.n
        CP 'N'
        JR Z,.n
        LD HL,T_YN
        CALL SAY
        JR YESNO
.y:     LD HL,T_YES
        CALL SAY
        OR 1
        RET
.n:     LD HL,T_NO
        CALL SAY
        XOR A
        RET
RND:    PUSH HL
        LD HL,(SEED)
        LD A,R
        ADD A,L
        LD L,A
        LD A,H
        RLCA
        XOR L
        LD H,A
        ADD A,5Bh
        LD L,A
        LD A,R
        XOR H
        LD (SEED),HL
        POP HL
        RET

; ---------------------------------------------------------------- IRQ tail (OS 02C2h): voice unit posts keys
IRQH:   IN A,(P_VCMD)
        BIT 7,A
        JR Z,.n
        IN A,(P_VWORD)
        OR A
        JR Z,.n
        LD (KEYCODE),A
        LD HL,KEYFLAG
        LD A,(HL)
        OR 3
        LD (HL),A
.n:     IN A,(0F1h)
        LD C,A
        JP 02C5h

; ---------------------------------------------------------------- voice print
LISTEN: LD A,2
        OUT (P_VCMD),A
        LD A,1
        LD (VOICEON),A
        RET
TRAIN:  IN A,(P_VCMD)
        BIT 2,A
        JR NZ,.mic
        LD HL,T_NOMIC
        JP SAY
.mic:   LD A,3
        OUT (P_VCMD),A          ; erase
        LD HL,T_REP
        CALL SAY
        LD C,0
.w:     LD A,(IX+0)
        OR A
        JR Z,.end
        LD E,(IX+1)
        LD D,(IX+2)
        PUSH BC
        CALL SEEKRAW
        LD B,3                  ; tries
.t:     PUSH BC
        CALL B_BUFINI
        LD HL,T_SAYW
        CALL SBSTR
        LD L,(IX+3)
        LD H,(IX+4)
        CALL SBSTR
        CALL B_SPEAK
        LD A,(IX+0)
        OUT (P_VSEL),A
        LD A,1
        OUT (P_VCMD),A
.b:     IN A,(P_VCMD)
        BIT 0,A
        JR NZ,.b
        POP BC
        BIT 1,A
        JR NZ,.ok
        DJNZ .t
.ok:    POP BC
        LD DE,5
        ADD IX,DE
        INC C
        LD A,C
        CP 6                    ; after the six basic words ask for more
        JR NZ,.w
        LD A,(IX+0)
        OR A
        JR Z,.end
        PUSH BC
        LD HL,T_MORE
        CALL SAY
        CALL YESNO
        POP BC
        JR C,.end
        JR NZ,.w
.end:   CALL LISTEN
        LD HL,T_DONE
        JP SAY

; ---------------------------------------------------------------- texts (spelled for the RDI speech rules)
T_WELC: DB " WELCOME TO HALCYON.",0
T_NOCART DB " PLEASE REFER TO THE INSTRUCTION MANUAL, AND INSERT A CARTRIDGE.",0
T_NODISC DB " PLEASE INSERT THE VIDEO DISC.",0
T_INIT: DB " INITIALIZING SYSTEM. DISC SPINNING UP, PLEASE WAIT.",0
T_WANT: DB " DO YOU WANT TO PLAY ",0
T_TQ:   DB "THAYERS QUEST?",0
T_CHANGE DB " PLEASE CHANGE THE CARTRIDGE AND THE DISC.",0
T_MODE: DB " SELECT 1, FOR HOME PLAY. OR 2, FOR ARCADE PLAY.",0
T_HOME: DB " HOME PLAY.",0
T_ARC:  DB " ARCADE PLAY. PLEASE INSERT COIN.",0
T_VOICE DB " DO YOU WANT TO MAKE A VOICE PRINT?",0
T_SEL:  DB " SELECT 1, 2, OR 3. OR 4, FOR COMING ATTRACTIONS.",0
T_BAD:  DB " THAT WILL NOT WORK HERE.",0
T_LUCK: DB " GOOD LUCK.",0
T_TURN: DB " PLEASE TURN THE DISC TO SIDE ",0
T_THX:  DB " THANK YOU.",0
T_YN:   DB " PLEASE ANSWER YES, OR NO.",0
T_YES:  DB " YES.",0
T_NO:   DB " NO.",0
T_NOMIC DB " PLEASE PLUG IN THE MICROPHONE.",0
T_REP:  DB " PLEASE REPEAT THE WORDS AFTER ME.",0
T_SAYW: DB " SAY, ",0
T_MORE: DB " DO YOU WANT TO CONTINUE?",0
T_DONE: DB " THANK YOU. I WILL REMEMBER YOUR VOICE.",0
NUMS:   DB " 0 ",0," 1 ",0," 2 ",0," 3 ",0," 4 ",0," 5 ",0," 6 ",0," 7 ",0," 8 ",0," 9 ",0
        DB " TEN ",0," ELEVEN ",0," TWELVE ",0," THIRTEEN ",0," FOURTEEN ",0," FIFTEEN ",0," SIXTEEN ",0," SEVENTEEN ",0," EIGHTEEN ",0," NINETEEN ",0
TENS:   DB " TWENTY ",0," THIRTY ",0," FORTY ",0," FIFTY ",0," SIXTY ",0," SEVENTY ",0," EIGHTY ",0," NINETY ",0
VOCTQ:  INCLUDE "voctq.inc"
        DB 0
END34:
        DISPLAY "U34 used ",/D,END34-8000h
        ASSERT END34<=0A000h
        SAVEBIN "hal_u34.bin",8000h,2000h
