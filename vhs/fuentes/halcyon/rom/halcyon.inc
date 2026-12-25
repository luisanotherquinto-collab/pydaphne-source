; ---------------------------------------------------------------
; HALCYON CLONE "HAL-2"  -  memory map / ports / BIOS entry points
; ---------------------------------------------------------------
; 0000-7FFF U33 27256  BIOS  (RDI OS, base Thayer's Quest, 3 patches)
; 8000-9FFF U34 2764   SYSTEM ROM (menu home/arcade, disc sides, voice)
; A000-BFFF U35 6264   NVRAM (standby power, game + voice print index)
; C000-FFFF J2  27128  CARTRIDGE 16K
P_SSI   EQU 00h     ; SSI-263AP regs 0-4
P_CTRL  EQU 20h
P_IRQ   EQU 40h
P_COP   EQU 80h
P_VCMD  EQU 62h     ; W: 0 off,1 train,2 listen,3 erase  R: b7 word ready b0 busy b1 last train ok b2 mic present
P_VWORD EQU 63h     ; R: key code of recognised word (acks)
P_VCONF EQU 64h     ; R: confidence 0-99
P_VSEL  EQU 65h     ; W: key code to train
P_DISC  EQU 61h     ; R: b0 disc present  b1 side(0=1,1=2)  b2 +11V player on  b3 cartridge present
P_TRAY  EQU 66h     ; W: 1 = open tray / ask to turn the disc
P_DIP   EQU 67h     ; W: soft DIP latch, read back at F2h
P_LDP   EQU 0F0h
P_LED1  EQU 0F6h
P_LED2  EQU 0F7h
; BIOS (U33)
B_SAYPH EQU 1363h   ; DE=phrase number
B_BUFINI EQU 136Ch
B_SPEAK EQU 21C1h
B_WAIT  EQU 2163h   ; DE ticks 1/60 s
B_TMSET EQU 21A7h   ; start timer DE ticks
B_TMTST EQU 21B3h   ; NZ = expired
B_SEEK  EQU 1C57h   ; DE frame, leaves player in still
B_STILL EQU 1F15h
B_PLAY  EQU 1F1Eh
B_BIN2D EQU 1D71h
B_LDTYPE EQU 1CA3h
BUFPTR  EQU 0A641h
BUFLEN  EQU 0A614h
LDFRAME EQU 0A794h
KEYCODE EQU 0BE0Ah
KEYFLAG EQU 0BE0Bh
DIPCOPY EQU 0BE0Fh
CREDLO  EQU 0BE0Dh
; system rom vars (free NVRAM area)
RAWF    EQU 0BE50h
CTYPE   EQU 0BE51h  ; 1 = BIOS style cart (Thayer)  2 = native HAL-2 cart
MODE    EQU 0BE52h  ; 1 = home 2 = arcade
XSAVE   EQU 0BE53h  ; w
VOICEON EQU 0BE55h
SEED    EQU 0BE56h  ; w
; still bank: frames 60001.. on both sides
S_MODE  EQU 60001
S_FLIP1 EQU 60002
S_FLIP2 EQU 60003
S_NOCART EQU 60004
S_COIN  EQU 60005
S_VOICE EQU 60006
; system rom API
        STRUCT API_DUMMY
        ENDS
A_BOOT  EQU 8000h
A_XLATE EQU 8003h
A_IRQ   EQU 8006h
A_SAY   EQU 8009h   ; HL -> asciiz
A_SEEK  EQU 800Ch   ; DE raw frame (still)
A_KEY   EQU 800Fh   ; DE ticks -> A key, CF=timeout
A_SBIN  EQU 8012h   ; speech buffer: init
A_SBST  EQU 8015h   ; append asciiz HL
A_SBNUM EQU 8018h   ; append number A 0-99 as words
A_SBGO  EQU 801Bh   ; speak buffer
A_SIDE  EQU 801Eh   ; A=1/2 make sure that side is up
A_RND   EQU 8021h   ; A = random
A_TRAIN EQU 8024h   ; IX -> table: key,stillLo,stillHi,strLo,strHi ... 0
A_YESNO EQU 8027h   ; Z = no / NZ = yes  CF timeout
A_LISTEN EQU 802Ah
A_KEYN  EQU 802Dh   ; like A_KEY, keeps type-ahead
