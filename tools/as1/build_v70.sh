#!/bin/sh
# Rebuilds v70.wasm (MAME V60/V70 core, standalone) + fetches System 32 sources
set -e
pip install ziglang --break-system-packages -q
W=/home/claude/v60; mkdir -p $W /home/claude/s32
cd $W
for f in v60.cpp v60.h am.hxx am1.hxx am2.hxx am3.hxx op12.hxx op2.hxx op3.hxx op4.hxx op5.hxx op6.hxx op7a.hxx optable.hxx; do
  [ -f $f ] || curl -sfL -o $f https://raw.githubusercontent.com/mamedev/mame/master/src/devices/cpu/v60/$f; done
cd /home/claude/s32
for f in segas32.cpp segas32.h segas32_v.cpp; do [ -f $f ] || curl -sfL -o $f https://raw.githubusercontent.com/mamedev/mame/master/src/mame/sega/$f; done
cd $W && python3 /mnt/user-data/outputs/as1_work/gen_v60.py
python3 -m ziglang c++ -target wasm32-wasi -Os -fno-exceptions -fno-rtti -mexec-model=reactor -Wno-return-type -o v70.wasm glue.cpp v60s.cpp 2>&1 | grep error || true
ls -la v70.wasm
