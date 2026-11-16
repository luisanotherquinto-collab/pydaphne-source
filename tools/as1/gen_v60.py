import re
h=open('v60.h').read()
priv=h[h.index('private:')+len('private:'):h.index('\n};',h.index('private:'))]
priv=priv.replace('devcb_read8 m_irq_cycle;','').replace('address_space_config m_program_config;','').replace('address_space_config m_io_config;','')
priv=priv.replace('address_space *m_program;','Space *m_program;').replace('address_space *m_io;','IoSpace *m_io;')
priv=re.sub(r'memory_access<[^>]*>::cache m_cache(16|32);','',priv)
hdr=r'''#pragma once
#include <cstdint>
#include <cstring>
#include <cmath>
#include <functional>
#include <cassert>
typedef uint8_t u8; typedef uint16_t u16; typedef uint32_t u32; typedef uint64_t u64;
typedef int8_t s8; typedef int16_t s16; typedef int32_t s32; typedef int64_t s64;
typedef uint32_t offs_t;
#define ATTR_COLD
#define CLEAR_LINE 0
#define ASSERT_LINE 1
#define HOLD_LINE 2
#define INPUT_LINE_NMI 32
#define BIT(x,n) (((x)>>(n))&1)
#define IMP(n) __attribute__((import_module("env"), import_name(#n)))
extern "C" {
  IMP(js_r8) u8 js_r8(u32 a); IMP(js_r16) u16 js_r16(u32 a); IMP(js_r32) u32 js_r32(u32 a);
  IMP(js_w8) void js_w8(u32 a, u32 v); IMP(js_w16) void js_w16(u32 a, u32 v); IMP(js_w32) void js_w32(u32 a, u32 v);
  IMP(js_io_r) u32 js_io_r(u32 a, u32 size); IMP(js_io_w) void js_io_w(u32 a, u32 v, u32 size);
  IMP(js_irq_vector) int js_irq_vector(); IMP(js_fatal) void js_fatal(u32 pc, u32 op);
}
static inline s64 mul_32x32(s32 a, s32 b) { return (s64)a * (s64)b; }
static inline u64 mulu_32x32(u32 a, u32 b) { return (u64)a * (u64)b; }
static inline s32 div_64x32_rem(s64 a, s32 b, s32 &rem) { s64 q = a / b; rem = (s32)(a % b); return (s32)q; }
static inline u32 divu_64x32_rem(u64 a, u32 b, u32 &rem) { u64 q = a / b; rem = (u32)(a % b); return (u32)q; }
static inline u32 swapendian_int32(u32 v) { return (v >> 24) | ((v >> 8) & 0xff00) | ((v << 8) & 0xff0000) | (v << 24); }
template <int N, typename T, typename... U> static inline T bitswap(T val, U... b) { int bits[] = { int(b)... }; T r = 0; for (int i = 0; i < N; i++) r |= T((val >> bits[i]) & 1) << (N - 1 - i); return r; }
static inline u32 f2u(float f) { u32 u; memcpy(&u, &f, 4); return u; }
static inline float u2f(u32 u) { float f; memcpy(&f, &u, 4); return f; }
struct Space {
  u8 read_byte(offs_t a) { return js_r8(a); }
  u16 read_word_unaligned(offs_t a) { return (a & 1) ? (js_r8(a) | (js_r8(a + 1) << 8)) : js_r16(a); }
  u32 read_dword_unaligned(offs_t a) { return (a & 3) ? (read_word_unaligned(a) | ((u32)read_word_unaligned(a + 2) << 16)) : js_r32(a); }
  u32 read_dword(offs_t a) { return read_dword_unaligned(a); }
  u64 read_qword_unaligned(offs_t a) { return (u64)read_dword_unaligned(a) | ((u64)read_dword_unaligned(a + 4) << 32); }
  void write_byte(offs_t a, u8 v) { js_w8(a, v); }
  void write_word_unaligned(offs_t a, u16 v) { if (a & 1) { js_w8(a, v & 0xff); js_w8(a + 1, v >> 8); } else js_w16(a, v); }
  void write_dword_unaligned(offs_t a, u32 v) { if (a & 3) { write_word_unaligned(a, v & 0xffff); write_word_unaligned(a + 2, v >> 16); } else js_w32(a, v); }
  void write_qword_unaligned(offs_t a, u64 v) { write_dword_unaligned(a, (u32)v); write_dword_unaligned(a + 4, (u32)(v >> 32)); }
};
struct IoSpace {
  u8 read_byte(offs_t a) { return js_io_r(a, 1); }
  u16 read_word_unaligned(offs_t a) { return js_io_r(a, 2); }
  u32 read_dword_unaligned(offs_t a) { return js_io_r(a, 4); }
  void write_byte(offs_t a, u8 v) { js_io_w(a, v, 1); }
  void write_word_unaligned(offs_t a, u16 v) { js_io_w(a, v, 2); }
  void write_dword_unaligned(offs_t a, u32 v) { js_io_w(a, v, 4); }
};
#define logerror(...) do {} while (0)
#define osd_printf_debug(...) do {} while (0)
#define fatalerror(...) js_fatal(PC, 0)
#define debugger_instruction_hook(pc) do {} while (0)
#define standard_irq_callback(l, pc) do {} while (0)
class v60_device {
public:
  void init(u32 start_pc);
  void reset();
  int run(int cycles);
  void set_input(int line, int state);
  u32 reg(int i) { return m_reg[i]; }
  u32 pc() { return m_reg[32]; }
  void stall();
''' + priv + '\n};\n'
open('v60s.h','w').write(hdr)
c=open('v60.cpp').read()
c=re.sub(r'#include "emu.h"\s*\n#include "v60.h"\s*\n(#include "v60d.h"\s*\n)?\s*(#include "corefloat.h"\s*\n)?','#include "v60s.h"\n',c)
c=re.sub(r'DEFINE_DEVICE_TYPE\([^\n]*\n','',c)
def cut(t,a,b):
    i=t.find(a)
    if i<0: return t
    return t[:i]+t[t.find(b,i):]
c=cut(c,'// Set m_PIR (Processor ID)','std::unique_ptr<util::disasm_interface>')
c=cut(c,'std::unique_ptr<util::disasm_interface>','// memory accessors')
i=c.index('void v60_device::device_start()'); j=c.index('void v60_device::device_reset()')
c=c[:i]+'''void v60_device::init(u32 start_pc)
{
	m_stall_io = 0; m_irq_line = CLEAR_LINE; m_nmi_line = CLEAR_LINE; m_start_pc = start_pc;
	for (int i = 0; i < 68; i++) m_reg[i] = 0;
	m_flags.CY = m_flags.OV = m_flags.S = m_flags.Z = 0;
	static Space sp; static IoSpace io; m_program = &sp; m_io = &io;
	m_pr8 = [this](offs_t a) -> u8 { return m_program->read_byte(a); };
	m_pr16 = [this](offs_t a) -> u16 { return m_program->read_word_unaligned(a); };
	m_pr32 = [this](offs_t a) -> u32 { return m_program->read_dword_unaligned(a); };
	m_reg[45] = 0x00007000;
}

'''+c[j:]
c=c.replace('void v60_device::device_reset()','void v60_device::reset()')
c=c.replace('void v60_device::execute_set_input(int irqline, int state)','void v60_device::set_input(int irqline, int state)')
c=c.replace('\t\tvector = m_irq_cycle();','\t\tvector = js_irq_vector();')
c=c.replace('void v60_device::execute_run()\n{','int v60_device::run(int cycles)\n{\n\tm_icount = cycles;')
c=re.sub(r'(\t\tif \(m_irq_line != CLEAR_LINE\)\n\t\t\tv60_try_irq\(\);\n\t\}\n)\}', r'\1\treturn cycles - m_icount;\n}', c)
for name in ['device_memory_interface::space_config_vector v60_device::memory_space_config','void v60_device::state_import','void v60_device::state_export','void v60_device::state_string_export']:
    k=c.find(name)
    if k>=0:
        e=c.find('\n}\n',k); c=c[:k]+c[e+3:]
open('v60s.cpp','w').write(c)
open('glue.cpp','w').write('''#include "v60s.h"
static v60_device cpu;
extern "C" {
__attribute__((export_name("v_init"))) void v_init(u32 pc) { cpu.init(pc); cpu.reset(); }
__attribute__((export_name("v_reset"))) void v_reset() { cpu.reset(); }
__attribute__((export_name("v_run"))) int v_run(int c) { return cpu.run(c); }
__attribute__((export_name("v_irq"))) void v_irq(int line, int state) { cpu.set_input(line, state); }
__attribute__((export_name("v_pc"))) u32 v_pc() { return cpu.pc(); }
__attribute__((export_name("v_reg"))) u32 v_reg(int i) { return cpu.reg(i); }
}
''')
print('gen ok')
