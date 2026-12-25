// license:BSD-3-Clause
// copyright-holders:Luis
/***************************************************************************

    View-Master Ideal Group "Interactive Vision" (1988) — HLE

    Hardware (main board 106-271 rev 3.7):
      - Texas Instruments TMS9128NL VDP + 16 KB VRAM, genlocked over the VHS picture
      - AMD VMI8802 (mask-ROM microcontroller, probably 8051 family) — NOT DUMPED
      - Philips PCF0800P/018
      - VHS deck (the console reads the tape picture and audio)

    The console has no cartridge: the game logic travels inside the video.
    A white/black stripe at the right edge of every field carries a serial
    stream (1 bit per scanline, 8N1, LSB first, inverted; 20 bytes per field).
    Blocks are sent as a carousel with a countdown in the header:
        [blk<<4 | countdown] [id] [pages] [crc16 lo] [crc16 hi]
        pages of 238 bytes + CRC-16/MCRF4XX, then a short last page + CRC
        (a block made only of full pages has no last page: Muppet Madness)
    When the countdown copy 0 ends, the block runs. Blocks are bytecode for a
    stack machine interpreted by the console firmware.

    Because the firmware is not dumped, this driver is high-level:
      - a minimal "VCR" laserdisc_device plays the tape CHD linearly
        (chdman createld from a 29.97i capture, both fields kept)
      - every decoded field is scanned for the data stripe, exactly like the
        console's receiver, and blocks are assembled and CRC-checked
      - an HLE interpreter runs the bytecode (one main program, global handlers B5/B2,
        resources, tile blits, sprite objects) and writes the real TMS9128
        (VRAM layout: patterns 0000, sprite attributes 0A00, colours 0B00,
        names 0C00, sprite patterns 1000 — the last three are inferred)

    Known/unknown opcodes: see FORMATO_IV.md in the reverse-engineering kit.
    D4 (beep) and the size limits of the tile cost model are guessed; C6/C1 (timer), C7/C9 (copy / swap sprite objects),
    BA (blocked tile), BD (held key), D1 (cursor mask), D3 bit 5 (double-size sprites) and the tape cues that fire B2
    were checked against recordings of the real console (complete playthrough of Disney's Cartoon Arcade).

    TODO:
      - dump the VMI8802 and replace the HLE with the real CPU
      - optical audio track (variable-area, left stripe) as a second sound
        source; right now only the CHD audio is heard
      - instruction timing is an average (60 bytecodes per field, measured on real hardware,
        plus a cost per tile/pattern moved)

***************************************************************************/

#include "emu.h"

#include "machine/laserdsc.h"
#include "sound/beep.h"
#include "video/tms9928a.h"

#include "speaker.h"

#include <algorithm>
#include <cstdint>
#include <functional>
#include <map>
#include <vector>


//**************************************************************************
//  VCR: plays the tape CHD forward, one frame per frame, and hands every
//  decoded field to the console (the data stripe is read from the picture)
//**************************************************************************

class ivision_vcr_device : public laserdisc_device
{
public:
	ivision_vcr_device(const machine_config &mconfig, const char *tag, device_t *owner, uint32_t clock = 0);

	template <typename... T> void set_field_callback(T &&... args) { m_field_cb.set(std::forward<T>(args)...); }

	// the console picks which tape audio track is heard (bit 0 = A / left, bit 1 = B / right)
	void select_audio(int track) { m_track = track; if (m_started) set_audio_squelch(!(track & 1), !(track & 2)); }

protected:
	virtual void device_start() override ATTR_COLD;
	virtual void device_reset() override ATTR_COLD;

	virtual void player_vsync(const vbi_metadata &, int, const attotime &) override { }
	virtual int32_t player_update(const vbi_metadata &vbi, int fieldnum, const attotime &curtime) override;
	virtual void player_overlay(bitmap_yuy16 &bitmap) override;

private:
	device_delegate<void (bitmap_yuy16 &)> m_field_cb;
	bool m_started = false;
	int m_track = 1;
};

DECLARE_DEVICE_TYPE(IVISION_VCR, ivision_vcr_device)
DEFINE_DEVICE_TYPE(IVISION_VCR, ivision_vcr_device, "ivision_vcr", "Interactive Vision VHS deck (HLE)")

ivision_vcr_device::ivision_vcr_device(const machine_config &mconfig, const char *tag, device_t *owner, uint32_t clock)
	: laserdisc_device(mconfig, IVISION_VCR, tag, owner, clock)
	, m_field_cb(*this)
{
}

void ivision_vcr_device::device_start()
{
	laserdisc_device::device_start();
	m_field_cb.resolve();
	save_item(NAME(m_started));
	save_item(NAME(m_track));
}

void ivision_vcr_device::device_reset()
{
	laserdisc_device::device_reset();
	m_started = false;
}

int32_t ivision_vcr_device::player_update(const vbi_metadata &, int fieldnum, const attotime &)
{
	if (!m_started)
	{
		set_video_squelch(false);
		set_audio_squelch(!(m_track & 1), !(m_track & 2));
		m_started = true;
	}
	// skip the virtual lead-in quickly, then play one track per frame
	if (get_slider_position() < SLIDER_CHD)
		return 100;
	return (fieldnum == 1) ? 1 : 0;
}

void ivision_vcr_device::player_overlay(bitmap_yuy16 &bitmap)
{
	if (!m_field_cb.isnull())
		m_field_cb(bitmap);
}



namespace {

// ---- ivision_core begin (plain C++, no MAME dependencies: also built by the test harness) ----

//**************************************************************************
//  CONSOLE CORE: receiver (stripe -> bytes -> blocks) + HLE firmware
//**************************************************************************

class ivision_core
{
public:
	// hooks to the hardware
	std::function<void (uint16_t, uint8_t)> vram_hook;   // every VRAM write (write-through to the VDP)
	std::function<void (int, uint8_t)> reg_hook;          // VDP register writes
	std::function<uint32_t ()> random;
	std::function<void (int blk, int id, int len, uint64_t go)> block_hook;
	std::function<void (int track)> audio_hook;          // D0: which tape audio track is heard
	std::function<void (int n)> sound_hook;              // D4: console sound effect

	uint16_t input = 0;     // bit 0 up, 1 down, 2 left, 3 right, 4-8 buttons 1-5 (5 = red action button)
	int ops = 60;           // bytecode instructions per field (measured: ~3600/s)

	void reset();
	void set_audio(int track) { audio = track; if (audio_hook) audio_hook(track); }
	void field(const uint8_t *luma, int lines);   // one field: luma of the data stripe on every line

	struct block_t
	{
		uint8_t blk = 0, id = 0, pages = 0;
		std::vector<uint8_t> bytes;
		uint64_t go_field = 0;      // field where the countdown-0 copy ends: the block runs there
		bool started = false;
	};
	std::vector<block_t> blocks;
	std::vector<uint8_t> vram = std::vector<uint8_t>(0x4000, 0);
	int32_t v[256]{};
	uint8_t mode = 0;
	uint8_t audio = 1;      // 1 = track A, 2 = track B, 3 = both

private:
	struct collector_t
	{
		uint8_t a = 0, id = 0, npg = 0;
		uint64_t field = 0;
		std::vector<uint8_t> buf;   // bytes after the header, every field in its place
		unsigned fields = 1, idle = 0;
		uint32_t key() const { return (a >> 4) << 16 | id << 8 | npg; }
	};
	struct parts_t   // good pages of a block, collected from all its copies (a worn tape damages a different spot in each one)
	{
		std::vector<std::vector<uint8_t>> pages;
		std::vector<uint8_t> last;
		bool has_last = false;
		int cd = 16;
		uint64_t seen = 0;
	};
	struct task_t
	{
		int blk = 0;
		uint32_t pc = 0;
		std::vector<int32_t> st;
		bool halted = false, in_handler = false, is_b2 = false;
	};
	struct handler_t { int blk = -1; uint32_t pc = 0; };   // global handler slot (B5 = timer, B2 = tape cue)
	struct sprite_t { int32_t y = -999 * 8, x = -999 * 8, vy = 0, vx = 0; bool dirty = true; std::vector<uint8_t> cols; };
	struct layer_t { uint8_t c = 0, dy = 0, dx = 0; };   // one hardware sprite's worth of an object

	static constexpr int32_t BLOCK_PTR = 0x10000;
	static constexpr int32_t CAPTURE_PTR = 0x7f000000;
	static constexpr uint16_t PG = 0x0000, SA = 0x0a00, CT = 0x0b00, NT = 0x0c00, SG = 0x1000;

	static uint16_t crc16(const uint8_t *d, size_t n);
	static std::vector<uint8_t> uart(const uint8_t *bits, int count);
	static bool sync(const uint8_t *bits, int &odd, int &num, int &at);
	void cue_field(int odd, int num);
	void assemble(const std::vector<uint8_t> &b);
	int collector_step(collector_t &c);
	void finish(collector_t &c, bool with_last);
	std::map<uint32_t, parts_t> m_parts;

	void start_block(int k);
	void frame();
	void slice();
	bool step(task_t &t);
	static uint32_t ilen(const std::vector<uint8_t> &p, uint32_t a);
	std::vector<uint8_t> data(int32_t x);
	static std::vector<uint8_t> rle(const std::vector<uint8_t> &d, size_t i, size_t want);
	void vram_w(uint16_t addr, uint8_t data);
	void reg_w(int r, uint8_t val) { if (reg_hook) reg_hook(r, val); }
	void load_image(const std::vector<uint8_t> &d);
	void blit(const std::vector<uint8_t> &d, int row, int col);
	int32_t capture(int h, int w, int row, int col);
	bool same_tiles(const std::vector<uint8_t> &a, const std::vector<uint8_t> &b);
	void define_object(const std::vector<uint8_t> &d, int slot);
	int swap_objects(int a, int b);
	int copy_object(int k, int o);
	void touch(int a, int n);
	std::vector<uint8_t> names(const std::vector<uint8_t> &d) const;
	void update_sat();
	static int32_t s16(int32_t x) { x &= 0xffff; return x >= 0x8000 ? x - 0x10000 : x; }

	uint64_t m_field = 0;
	std::vector<collector_t> m_col;
	std::map<int32_t, int32_t> m_res;
	std::map<int32_t, std::vector<uint8_t>> m_cap;
	int32_t m_capn = 0;
	std::vector<task_t> m_tasks;      // the main program (one at a time)
	handler_t m_h5, m_h2;             // global handlers: declaring one replaces it, an empty body switches it off
	sprite_t m_spr[32];
	layer_t m_lay[64];                // colour and offset of every pattern slot
	int m_cnt[64]{};                  // layers of the object loaded at each slot
	uint32_t m_fc = 0;
	bool m_joyon = false;
	int32_t m_joyspd = 16;
	int m_joyspr = 0;                 // D1: sprite moved by the controller (mode >> 4)
	bool m_joytrk = false;            // D1 mode bit 2: only along the invisible path
	uint16_t m_joypr = 0x0808;        // D1: probe point, low byte x, high byte y
	void joy_move(sprite_t &c, int jx, int jy);
	std::vector<uint8_t> m_mask;      // D1: 96 bytes, one bit per tile the cursor may enter
	int32_t m_bump = 0xffff;          // BA: tile that stopped the cursor, or -1
	int32_t m_tmr = -1, m_tmr_rate = 2, m_tmr_cnt = 0;   // C6/C1 countdown timer (30 Hz / period); -1 = never set
	double m_bud = 0;                 // instruction budget of this field
	task_t m_ah;                      // handler being run (one processor: it may last several fields)
	bool m_ah_on = false, m_r5 = false, m_r2 = false;
	bool m_arm = false;               // D0 arms B2 for the next tape cue
	int m_cue = 0, m_cue_last = 0, m_cue_cand = 0, m_cue_n = 0, m_cue_f[2]{};
	uint16_t m_prev_buttons = 0;
	uint8_t m_key = 0, m_held = 0;      // button codes 49..53 ('1'..'5'): pending press, and button still down
	int m_held_t = 0;
	bool m_coll = false;                // sprite coincidence seen since the last C2
	bool collide() const;
};


// ---- receiver ----

uint16_t ivision_core::crc16(const uint8_t *d, size_t n)
{
	uint16_t c = 0xffff;
	for (size_t i = 0; i < n; i++)
	{
		c ^= d[i];
		for (int k = 0; k < 8; k++)
			c = (c & 1) ? (c >> 1) ^ 0x8408 : (c >> 1);
	}
	return c;
}

// Every field starts with an 8N1 sync byte made of a nibble and its complement: 87 96 A5 B4 on even fields, 78 69 5A 4B on
// odd ones. One bit of the nibble is the field parity, the other two carry a number from 0 to 3 (tape cues).
bool ivision_core::sync(const uint8_t *bits, int &odd, int &num, int &at)
{
	int found = 0;
	for (int q = 0; q < 8; q++)
	{
		int const h = 8 | (q & 3), b = (q < 4) ? (h << 4 | (~h & 15)) : ((~h & 15) << 4 | h);
		for (int s = (q < 4) ? 1 : 0; s <= ((q < 4) ? 2 : 1); s++)
		{
			bool ok = (s < 1 || bits[s]) && bits[s + 9] && !bits[s + 10];
			for (int k = 0; k < 8 && ok; k++) ok = bits[s + 1 + k] == !((b >> k) & 1);
			if (ok) { odd = q >> 2; num = q & 3; at = s; found++; }
		}
	}
	return found == 1;
}

// 8N1, LSB first, inverted, one bit per line, 20 bytes at most, right after the sync byte;
// without a sync, tries every start line and keeps the longest chain
std::vector<uint8_t> ivision_core::uart(const uint8_t *bits, int count)
{
	int odd, num, at;
	if (sync(bits, odd, num, at))
	{
		std::vector<uint8_t> o;
		for (int i = at + 11; i + 10 <= count && bits[i] == 1 && bits[i + 9] == 0 && o.size() < 20; i += 10)
		{
			uint8_t val = 0;
			for (int k = 0; k < 8; k++) val |= bits[i + 1 + k] << k;
			o.push_back(val ^ 0xff);
		}
		return o;
	}
	std::vector<uint8_t> best;
	int bs = -1;
	for (int s = 0; s < 24; s++)
	{
		std::vector<uint8_t> o;
		int i = s;
		while (i + 10 <= count && bits[i] == 1 && bits[i + 9] == 0)
		{
			uint8_t val = 0;
			for (int k = 0; k < 8; k++)
				val |= bits[i + 1 + k] << k;
			o.push_back(val ^ 0xff);
			i += 10;
		}
		// tie: prefer the normal data start (lines 10-13) unless the earlier chain begins with a sync byte; on some tapes
		// the sync pattern of lines 0-10 also decodes as a valid byte and fooled short fields (Muppet Madness)
		bool const pref = s >= 10 && s <= 13, bpref = bs >= 10 && bs <= 13;
		bool const sync = bs >= 0 && bs <= 3 && !best.empty() && (best[0] == 0x3c || best[0] == 0x5a);
		if (o.size() > best.size() || (!o.empty() && o.size() == best.size() && pref && !bpref && !sync)) { best = std::move(o); bs = s; }
	}
	// field 1 starts with a sync byte: 3C, or 5A (Sesame Street sends part of its blocks with 5A)
	if (!best.empty() && (best[0] == 0x3c || best[0] == 0x5a) && bs <= 3)
		best.erase(best.begin());
	if (best.size() > 20) best.resize(20);
	return best;
}

// build the block from the collected pages, plus the short last page if there is one
void ivision_core::finish(collector_t &c, bool with_last)
{
	parts_t &pt = m_parts[c.key()];
	block_t nb;
	nb.blk = c.a >> 4; nb.id = c.id; nb.pages = c.npg;
	for (auto &pg : pt.pages) nb.bytes.insert(nb.bytes.end(), pg.begin(), pg.end());
	if (with_last) nb.bytes.insert(nb.bytes.end(), pt.last.begin(), pt.last.end());
	uint32_t const per = (5 + c.npg * 240 + (with_last ? pt.last.size() + 2 : 0) + 19) / 20;
	nb.go_field = c.field + uint64_t((c.a & 15) + 1) * per;
	for (auto &o : blocks)   // another copy of a block we already have
		if (o.blk == nb.blk && o.id == nb.id && o.bytes == nb.bytes && (o.go_field > nb.go_field ? o.go_field - nb.go_field : nb.go_field - o.go_field) < 180)
			return;
	if (block_hook) block_hook(nb.blk, nb.id, int(nb.bytes.size()), nb.go_field);
	blocks.push_back(std::move(nb));
}

int ivision_core::collector_step(collector_t &c)
{
	parts_t &pt = m_parts[c.key()];
	pt.pages.resize(c.npg);
	pt.seen = m_field;
	auto const &b = c.buf;
	size_t const o = c.npg * 240;
	bool all = true;
	for (int p = 0; p < c.npg; p++)
	{
		if (pt.pages[p].empty() && b.size() >= size_t(p + 1) * 240 && crc16(&b[p * 240], 238) == (b[p * 240 + 238] | (b[p * 240 + 239] << 8)))
			pt.pages[p].assign(b.begin() + p * 240, b.begin() + p * 240 + 238);
		all = all && !pt.pages[p].empty();
	}
	for (size_t l = 0; l <= 237 && !pt.has_last && o + l + 2 <= b.size(); l++)
		if (crc16(b.data() + o, l) == (b[o + l] | (b[o + l + 1] << 8)))
		{
			pt.last.assign(b.begin() + o, b.begin() + o + l);
			pt.has_last = true;
		}
	if (all && pt.has_last) { finish(c, true); return 1; }
	return (b.size() > o + 260) ? -1 : 0;
}

void ivision_core::assemble(const std::vector<uint8_t> &b)
{
	std::vector<collector_t> keep;
	bool const hdr = b.size() >= 5 && crc16(b.data(), 3) == (b[3] | (b[4] << 8));
	for (auto it = m_parts.begin(); it != m_parts.end(); )   // block numbers repeat: forget old pages
		if (it->second.seen + 600 < m_field) it = m_parts.erase(it); else ++it;
	for (auto &c : m_col)
	{
		// a copy made only of full pages ends right after its last page: the next header closes it (Muppet Madness)
		if (hdr && c.npg && c.buf.size() == size_t(c.npg) * 240)
		{
			auto const &pg = m_parts[c.key()].pages;
			if (std::none_of(pg.begin(), pg.end(), [] (auto const &x) { return x.empty(); })) { finish(c, false); continue; }
		}
		// a header with a good CRC can also be data of another block, so the copy goes on; a damaged field keeps its length
		size_t const start = 15 + 20 * (c.fields++ - 1);
		if (start <= size_t(c.npg) * 240) c.buf.resize(start, 0);
		if (!b.empty()) { c.buf.insert(c.buf.end(), b.begin(), b.end()); c.idle = 0; }
		else if (++c.idle > 400) continue;
		if (collector_step(c) == 0) keep.push_back(std::move(c));
	}
	if (hdr)
	{
		collector_t c;
		c.a = b[0]; c.id = b[1]; c.npg = b[2]; c.field = m_field;
		c.buf.assign(b.begin() + 5, b.end());
		parts_t &pt = m_parts[c.key()];
		if ((c.a & 15) >= pt.cd) pt = parts_t();   // the countdown went up again: a new block with the same numbers
		pt.cd = c.a & 15;
		if (collector_step(c) == 0) keep.push_back(std::move(c));
	}
	m_col = std::move(keep);
}

void ivision_core::field(const uint8_t *luma, int lines)
{
	m_field++;
	uint8_t bits[262];
	int const n = std::min(lines, 240);
	for (int y = 0; y < n; y++)
		bits[y] = luma[y] > 110 ? 1 : 0;
	assemble(uart(bits, n));
	int odd, num, at;
	if (sync(bits, odd, num, at)) cue_field(odd, num);

	for (int k = 0; k < int(blocks.size()); k++)
		if (!blocks[k].started && blocks[k].go_field <= m_field)
		{
			blocks[k].started = true;
			start_block(k);
		}
	frame();
}


// numbers of the last even and odd fields; a change counts once it has been seen on three fields
void ivision_core::cue_field(int odd, int num)
{
	m_cue_f[odd] = num;
	int const q = m_cue_f[0] | (m_cue_f[1] << 2);
	if (q == m_cue) { m_cue_cand = q; m_cue_n = 0; return; }
	if (q != m_cue_cand) { m_cue_cand = q; m_cue_n = 1; }
	else m_cue_n++;
	if (m_cue_n >= 3) { m_cue = q; m_cue_n = 0; }
}


// ---- HLE firmware ----

void ivision_core::vram_w(uint16_t addr, uint8_t val)
{
	addr &= 0x3fff;
	vram[addr] = val;
	if (vram_hook) vram_hook(addr, val);
}

std::vector<uint8_t> ivision_core::rle(const std::vector<uint8_t> &d, size_t i, size_t want)
{
	std::vector<uint8_t> out;
	while (i < d.size() && out.size() < want)
	{
		uint8_t const c = d[i];
		if (c & 0x80)
		{
			if (i + 1 >= d.size()) break;
			out.insert(out.end(), (c & 0x7f) + 3, d[i + 1]);
			i += 2;
		}
		else
		{
			for (int k = 0; k <= c && i + 1 + k < d.size(); k++) out.push_back(d[i + 1 + k]);
			i += c + 2;
		}
	}
	out.resize(want, 0);
	return out;
}

std::vector<uint8_t> ivision_core::data(int32_t x)
{
	auto cap = m_cap.find(x);
	if (cap != m_cap.end()) return cap->second;
	if (x >= BLOCK_PTR && x < CAPTURE_PTR)
	{
		int const k = (x - BLOCK_PTR) / 0x10000;
		uint32_t const a = (x - BLOCK_PTR) % 0x10000;
		if (k < int(blocks.size()) && a >= 2 && a <= blocks[k].bytes.size())
		{
			auto const &p = blocks[k].bytes;
			uint32_t const n = p[a - 2] | (p[a - 1] << 8);
			return std::vector<uint8_t>(p.begin() + a, p.begin() + std::min<size_t>(p.size(), a + n));
		}
		return {};
	}
	auto r = m_res.find(x);
	if (r != m_res.end() && r->second != x) return data(r->second);
	return {};
}

uint32_t ivision_core::ilen(const std::vector<uint8_t> &p, uint32_t a)
{
	uint8_t const c = p[a];
	auto at = [&p] (uint32_t i) -> uint32_t { return i < p.size() ? p[i] : 0; };
	if (c == 0x8b) return 3 + (at(a + 1) | (at(a + 2) << 8));
	if (c == 0xac) return 2 + 4 * (at(a + 1) + 1);
	if (c < 0x80) return 1;
	if (c == 0x80) return 3;
	if (c == 0x84 || c == 0x86 || c == 0x8a || c == 0x88) return 2;
	if (c >= 0xa2 && c <= 0xab) return (c & 1) ? 2 : 3;
	if (c == 0xad || c == 0xae || c == 0xb2 || c == 0xb4 || c == 0xb5) return 3;   // AD/AE: 2 bytes; B2/B4/B5: 16-bit body length
	return 1;
}

// CD: [first tile][count-1] + one colour byte per 8-tile group the image touches
// + RLE patterns of exactly count*8 bytes
void ivision_core::load_image(const std::vector<uint8_t> &d)
{
	if (d.size() < 3) return;
	int const first = d[0], cnt = d[1] + 1, nc = ((first + cnt - 1) >> 3) - (first >> 3) + 1;   // one colour byte per 8-tile group touched
	for (int j = 0; j < nc && size_t(2 + j) < d.size(); j++)
		vram_w(CT + (((first >> 3) + j) & 31), d[2 + j]);
	auto const o = rle(d, 2 + nc, cnt * 8);
	for (int t = 0; t < cnt; t++)
		for (int r = 0; r < 8; r++)
			vram_w(PG + ((first + t) & 255) * 8 + r, o[t * 8 + r]);
}

// CF: [flag|col][row][w][h] + tile names (RLE if flag 0x80)
void ivision_core::blit(const std::vector<uint8_t> &d, int row, int col)
{
	if (d.size() < 4) return;
	int const c0 = (d[0] & 0x7f) + col, r0 = d[1] + row, w = d[2], h = d[3];
	std::vector<uint8_t> nm = (d[0] & 0x80) ? rle(d, 4, w * h) : std::vector<uint8_t>(d.begin() + 4, d.begin() + std::min<size_t>(d.size(), 4 + w * h));
	nm.resize(w * h, 0);
	for (int y = 0; y < h; y++)
		for (int x = 0; x < w; x++)
			if (r0 + y >= 0 && r0 + y < 24 && c0 + x >= 0 && c0 + x < 32)
				vram_w(NT + (r0 + y) * 32 + c0 + x, nm[y * w + x]);
}

bool ivision_core::same_tiles(const std::vector<uint8_t> &a, const std::vector<uint8_t> &b)
{
	if (a.size() < 4 || b.size() < 4 || a[2] != b[2] || a[3] != b[3]) return false;
	size_t const n = a[2] * a[3];
	auto names = [n] (const std::vector<uint8_t> &d) { return (d[0] & 0x80) ? rle(d, 4, n) : std::vector<uint8_t>(d.begin() + 4, d.begin() + std::min(d.size(), 4 + n)); };
	auto na = names(a), nb = names(b);
	na.resize(n, 0); nb.resize(n, 0);
	return na == nb;
}

// C3: copy a rectangle of the name table into a new CF block (used by the final score)
int32_t ivision_core::capture(int h, int w, int row, int col)
{
	std::vector<uint8_t> a{ 0, 0, uint8_t(w), uint8_t(h) };
	for (int y = 0; y < h; y++)
		for (int x = 0; x < w; x++)
			a.push_back((row + y >= 0 && row + y < 24 && col + x >= 0 && col + x < 32) ? vram[NT + (row + y) * 32 + col + x] : 0);
	int32_t const hd = CAPTURE_PTR + (m_capn++ & 0xffff);
	m_cap[hd] = std::move(a);
	return hd;
}

// names of a tile block, unpacked
std::vector<uint8_t> ivision_core::names(const std::vector<uint8_t> &d) const
{
	if (d.size() < 4) return {};
	size_t const n = d[2] * d[3];
	std::vector<uint8_t> nm = (d[0] & 0x80) ? rle(d, 4, n) : std::vector<uint8_t>(d.begin() + 4, d.begin() + std::min(d.size(), 4 + n));
	nm.resize(n, 0);
	return nm;
}

// the attributes of every sprite that uses pattern slots a..a+n-1 must be written again
void ivision_core::touch(int a, int n)
{
	for (int k = 0; k < 32; k++)
		if (k < a + n && k + m_cnt[k] > a) m_spr[k].dirty = true;
}

// CB: sprite object [size|n][n colours][n (y,x)] + RLE patterns -> pattern slots slot..slot+n-1
// bit 7 set: 16x16 layers (32 bytes each); clear: 8x8 layers (8 bytes, top-left quadrant of the 16x16 pattern). n is 5 bits.
void ivision_core::define_object(const std::vector<uint8_t> &d, int slot)
{
	int const n = d[0] & 0x1f, sz = (d[0] & 0x80) ? 32 : 8;
	if (d.size() < size_t(1 + 3 * n)) return;
	auto const pat = rle(d, 1 + 3 * n, sz * n);
	slot &= 63;
	for (int l = 0; l < n; l++)
	{
		int const h = (slot + l) & 63;
		m_lay[h] = layer_t{ d[1 + l], d[1 + n + 2 * l], d[2 + n + 2 * l] };
		for (int i = 0; i < 32; i++) vram_w(SG + h * 32 + i, sz == 32 ? pat[l * 32 + i] : (i < 8 ? pat[l * 8 + i] : 0));
	}
	m_cnt[slot] = n;
	if (slot < 32) m_spr[slot].cols.clear();
	touch(slot, n);
}

// C9(a, b): exchange the layers of object a with the ones that start at b (patterns, colours, offsets). Doing it twice undoes it:
// Disney closes and opens the hands with (8,0) and (0,8), and animates the ghost with (10,4) on every tick
int ivision_core::swap_objects(int a, int b)
{
	a &= 63; b &= 63;
	int const n = m_cnt[a] ? m_cnt[a] : m_cnt[b] ? m_cnt[b] : 1;
	if (a == b) return n;
	for (int l = 0; l < n; l++)
	{
		int const p = (a + l) & 63, q = (b + l) & 63;
		for (int i = 0; i < 32; i++)
		{
			uint8_t const x = vram[SG + p * 32 + i], y = vram[SG + q * 32 + i];
			vram_w(SG + p * 32 + i, y); vram_w(SG + q * 32 + i, x);
		}
		std::swap(m_lay[p], m_lay[q]);
	}
	if (m_cnt[a] && !m_cnt[b])
	{
		bool inside = false;
		for (int k = 0; k < b; k++) inside = inside || m_cnt[k] > b - k;
		if (!inside) m_cnt[b] = n;
	}
	touch(a, n); touch(b, n);
	return n;
}

// C7(k, o): copy object o to slot k (Muppet's seven bugs start as copies and then change one by one)
int ivision_core::copy_object(int k, int o)
{
	k &= 63; o &= 63;
	int const n = m_cnt[o] ? m_cnt[o] : 1;
	if (k != o)
		for (int l = 0; l < n; l++)
		{
			int const p = (o + l) & 63, q = (k + l) & 63;
			for (int i = 0; i < 32; i++) vram_w(SG + q * 32 + i, vram[SG + p * 32 + i]);
			m_lay[q] = m_lay[p];
		}
	m_cnt[k] = n;
	if (k < 32) m_spr[k].cols.clear();
	touch(k, n);
	return n;
}

// logical sprite n showing a k-layer object uses hardware sprites n..n+k-1; mode bit 5 doubles sizes and offsets
void ivision_core::update_sat()
{
	bool used[32]{};
	int const mg = (mode & 0x20) ? 2 : 1;
	for (int n = 0; n < 32; n++)
	{
		sprite_t &p = m_spr[n];
		if (!m_cnt[n] || p.y < -900 * 8) continue;
		int const X = p.x >> 3, Y = p.y >> 3;
		for (int l = 0; l < m_cnt[n] && n + l < 32; l++)
		{
			int const hw = n + l;
			if (used[hw]) continue;
			used[hw] = true;
			layer_t const &o = m_lay[hw];
			uint16_t const a = SA + hw * 4;
			int x = X + o.dx * mg, y = Y + o.dy * mg - 1, ec = 0;
			if (x < 0) { x += 32; ec = 0x80; }
			if (x < 0 || x > 255 || y < -16 * mg || y > 191) { if (vram[a] != 0xc0) vram_w(a, 0xc0); continue; }
			y &= 0xff;
			if (y == 0xd0) y = 0xd1;
			uint8_t const col = p.dirty ? (p.cols.empty() ? o.c : (l < int(p.cols.size()) ? p.cols[l] : p.cols[0])) : vram[a + 3];
			vram_w(a, y); vram_w(a + 1, x); vram_w(a + 2, hw * 4); vram_w(a + 3, (col & 15) | ec);
		}
		p.dirty = false;
	}
	for (int h = 0; h < 32; h++)
		if (!used[h] && vram[SA + h * 4] != 0xc0) vram_w(SA + h * 4, 0xc0);
	if (!(mode & 1) && vram[SA] != 0xd0) vram_w(SA, 0xd0);   // sprites off: end-of-table marker in entry 0
}

void ivision_core::start_block(int k)
{
	auto const &b = blocks[k].bytes;
	auto at = [&b] (size_t i) -> uint8_t { return i < b.size() ? b[i] : 0; };
	// a new program (AE/AD header, or the usual empty-handler start B2 01 00 AF): switch off the handlers, hide the sprites
	if (at(0) == 0xae || at(0) == 0xad || (at(0) == 0xb2 && at(1) == 1 && at(2) == 0 && at(3) == 0xaf))
	{
		m_h5 = m_h2 = handler_t();
		for (auto &s : m_spr) s = sprite_t();
		m_joyon = false; m_joyspr = 0; m_joytrk = false; m_mask.clear(); m_bump = 0xffff;
		m_ah_on = m_r5 = m_r2 = false; m_tmr = -1; m_tmr_rate = 2; m_tmr_cnt = 0;
	}
	// every block replaces the main program; the global handlers stay (Muppet's egg counter keeps running)
	m_tasks.clear();
	task_t t;
	t.blk = k;
	m_tasks.push_back(std::move(t));
}

bool ivision_core::step(task_t &t)
{
	m_bud--;
	auto const &p = blocks[t.blk].bytes;
	if (t.pc >= p.size()) { t.halted = true; return true; }
	uint32_t const a = t.pc;
	uint8_t const c = p[a];
	auto &st = t.st;
	auto pop = [&st] () -> int32_t { if (st.empty()) return 0; int32_t const x = st.back(); st.pop_back(); return x; };
	auto at = [&p] (uint32_t i) -> uint32_t { return i < p.size() ? p[i] : 0; };

	if (c == 0x8b)
	{
		uint32_t const ln = at(a + 1) | (at(a + 2) << 8);
		st.push_back(BLOCK_PTR + t.blk * 0x10000 + a + 3);
		t.pc = a + 3 + ln;
		return false;
	}
	uint32_t const n = ilen(p, a);
	uint32_t nx = a + n;

	if (c < 0x80) st.push_back(c);
	else switch (c)
	{
	case 0x80: st.push_back(at(a + 1) | (at(a + 2) << 8)); break;
	case 0x82: { int32_t const x = pop(); st.push_back(x); st.push_back(x); break; }
	case 0x84: st.push_back(v[at(a + 1)] & 0xffff); break;
	case 0x86: v[at(a + 1)] = s16(pop()); break;
	case 0x8a: { int32_t const x = pop(); auto const r = (x < BLOCK_PTR) ? m_res.find(x) : m_res.end(); m_res[at(a + 1)] = (r != m_res.end()) ? r->second : x; break; }   // keeps the block, not its name: two resources can be exchanged
	case 0x88: st.push_back(at(a + 1)); break;
	case 0x91: st.push_back((-pop()) & 0xffff); break;
	case 0x8f: st.push_back(~pop() & 0xffff); break;   // bitwise complement (Muppet clears bits with x AND NOT m)
	case 0x8d: case 0x8e: case 0x90: case 0x92: case 0x93: case 0x94: case 0x95: case 0x96: case 0x97:
	case 0x98: case 0x99: case 0x9a: case 0x9b:
	{
		int32_t const b = pop(), x = pop(), X = x & 0xffff, B = b & 0xffff;
		int32_t r = 0;
		switch (c)
		{
		case 0x8d: r = X & B; break;                // bitwise (Mickey: y*4 & -32, pad & 9)
		case 0x8e: r = X | B; break;
		case 0x90: r = (x + b) & 0xffff; break;
		case 0x92: r = (x - b) & 0xffff; break;
		case 0x93: r = (x * b) & 0xffff; break;
		case 0x94: r = B ? X / B : 0; break;
		case 0x95: r = B ? X % B : 0; break;
		// true is -1 (programs compare flags with -1); 98 is <= and 99 is <, so that hit boxes come out symmetrical
		case 0x96: r = (X == B) ? 0xffff : 0; break;
		case 0x97: r = (X != B) ? 0xffff : 0; break;
		case 0x98: r = (s16(x) <= s16(b)) ? 0xffff : 0; break;
		case 0x99: r = (s16(x) < s16(b)) ? 0xffff : 0; break;
		case 0x9a: r = (s16(x) >= s16(b)) ? 0xffff : 0; break;
		default:   r = (s16(x) > s16(b)) ? 0xffff : 0; break;
		}
		st.push_back(r);
		break;
	}
	case 0x9c:   // are two tile blocks the same? (sliding puzzle)
	{
		int32_t const b = pop(), x = pop();
		st.push_back(same_tiles(data(x), data(b)) ? 0xffff : 0);
		break;
	}
	case 0x9d: pop(); pop(); st.push_back(0); break;
	case 0xa2: case 0xa3: case 0xa4: case 0xa5: case 0xa6: case 0xa7: case 0xa8: case 0xa9: case 0xaa: case 0xab:
	{
		int32_t const r = (c & 1) ? int32_t(int8_t(at(a + 1))) : int32_t(int16_t(at(a + 1) | (at(a + 2) << 8)));
		uint32_t const tg = a + n + r;
		if (c <= 0xa3) nx = tg;
		else if (c <= 0xa5) { if (!pop()) nx = tg; }
		else if (c <= 0xa7) { if (pop()) nx = tg; }
		else
		{
			int32_t const b = pop(), x = pop();
			if ((c <= 0xa9) == ((x & 0xffff) == (b & 0xffff))) nx = tg;
		}
		break;
	}
	case 0xac:
	{
		int32_t const x = pop() & 0xffff;
		for (uint32_t k = 0; k <= at(a + 1); k++)
		{
			uint32_t const e = a + 2 + 4 * k;
			if (int32_t(at(e) | (at(e + 1) << 8)) == x)
				nx = e + 4 + int16_t(at(e + 2) | (at(e + 3) << 8));
		}
		break;
	}
	case 0xb2: case 0xb4: case 0xb5:
	{
		// declare a handler [len16][body ending in AF]: B5 on every timer period, B2 on the tape cues,
		// B4 exit/cleanup handler (not run here); the body is skipped now
		uint32_t const len = at(a + 1) | (at(a + 2) << 8);
		if (c == 0xb5) m_h5 = handler_t{ t.blk, a + 3 };
		else if (c == 0xb2) m_h2 = handler_t{ t.blk, a + 3 };
		nx = a + 3 + len;
		break;
	}
	case 0xad: case 0xae: break;   // header, two inline bytes (meaning unknown)
	case 0xaf:
		// end of a handler (for this tick), or end of the main program (the global handlers keep running)
		if (t.in_handler) return true;
		t.halted = true;
		break;
	case 0xb7:
	{
		int32_t const lo = s16(pop()), hi = s16(pop());
		int32_t const a0 = std::min(lo, hi), a1 = std::max(lo, hi);
		uint32_t const rv = random ? random() : 0;
		st.push_back((a0 + int32_t(rv % uint32_t(a1 - a0 + 1))) & 0xffff);
		break;
	}
	case 0xcd: { auto const d = data(pop()); load_image(d); if (d.size() > 1) m_bud -= (d[1] + 1) * 2.4; break; }
	case 0xcf: { int32_t const col = s16(pop()), row = s16(pop()), x = pop(); auto const d = data(x); blit(d, row, col); if (d.size() > 3) m_bud -= d[2] * d[3] * .6; break; }
	case 0xc3: { int32_t const col = s16(pop()), row = s16(pop()), w = s16(pop()), h = s16(pop()); st.push_back(capture(h, w, row, col)); m_bud -= h * w * .6; break; }
	case 0xcb: { int32_t const idx = s16(pop()); auto d = data(pop()); if (!d.empty() && (d[0] & 0x1f)) { define_object(d, idx); m_bud -= (d[0] & 0x1f) * ((d[0] & 0x80) ? 9 : 3); } break; }
	case 0xd2: { int32_t const k = s16(pop()) & 31, x = s16(pop()), y = s16(pop()); m_spr[k].y = y * 8; m_spr[k].x = x * 8; m_bud -= 8; break; }
	case 0xca:
	{
		int32_t const k = s16(pop()), vx = s16(pop()), vy = s16(pop());
		m_spr[k & 31].vy = vy; m_spr[k & 31].vx = vx;
		m_bud -= 6;
		break;
	}
	case 0xc9: { int32_t const b = s16(pop()), a0 = s16(pop()); m_bud -= swap_objects(a0, b) * 4; break; }
	// a sprite that was never placed reads as x 0, y 192 (Space Quest drops the next asteroid once the last one is past y -16)
	case 0xbf: { auto const &p = m_spr[pop() & 31]; st.push_back((p.y < -900 * 8 ? 0 : p.x >> 3) & 0xffff); break; }
	case 0xc0: { auto const &p = m_spr[pop() & 31]; st.push_back((p.y < -900 * 8 ? 192 : p.y >> 3) & 0xffff); break; }
	// BB: 8 = up, 1 = down, 4 = left, 2 = right (Disney adds to x on 2; Sesame and Muppet subtract from y on 8)
	case 0xbb: st.push_back(((input & 0x01) ? 8 : 0) | ((input & 0x02) ? 1 : 0) | ((input & 0x04) ? 4 : 0) | ((input & 0x08) ? 2 : 0)); break;
	case 0xbc: st.push_back(m_key); m_key = 0; break;       // pending button code (consumed)
	case 0xbd: st.push_back(m_held); break;                 // button still down (0 once released)
	case 0xb9:                                              // B9(block, row, col): tile name stored in a CF block
	{
		int32_t const col = s16(pop()), row = s16(pop());
		auto const d = data(pop());
		auto const nm = names(d);                       // it may be packed: maze walls, puzzle zones
		size_t const i = (row >= 0 && col >= 0 && d.size() >= 4) ? row * d[2] + col : nm.size();
		st.push_back(i < nm.size() ? nm[i] : 0);
		break;
	}
	case 0xc8: v[0x6a] = v[0x6b] = v[0x6c] = v[0x6d] = 0; m_key = 0; break;   // clear the latched buttons
	case 0xc7: { int32_t const o = s16(pop()), k = s16(pop()); m_bud -= copy_object(k, o) * 3; break; }
	case 0xd4: { int32_t const n = pop(); if (sound_hook) sound_hook(n); break; }   // sound effect (exact sound unknown)
	case 0xc1: st.push_back(m_tmr < 0 ? 0 : m_tmr & 0x7fff); break;                                   // read the countdown timer
	case 0xba: st.push_back(m_bump & 0xffff); m_bump = 0xffff; break;                 // tile that stopped the cursor (name-table offset), or -1
	case 0xbe: st.push_back(audio); break;                 // BE: audio track in use (Muppet redraws button 1's choice when it is 2)
	case 0xb8:                                              // B8(block, value): index of value among the block's names, or -1
	{
		int32_t const val = pop() & 0xffff;
		auto const d = data(pop());
		int32_t r = 0xffff;
		auto const nm = names(d);
		for (size_t i = 0; i < nm.size(); i++) if (nm[i] == val) { r = int32_t(i); break; }
		st.push_back(r);
		break;
	}
	case 0xc2: st.push_back(0x80 | (m_coll ? 0x20 : 0)); m_coll = false; break;   // C2: VDP status, bit 5 = sprite coincidence (cleared on read)
	case 0xcc:                                                                         // CC(colours, n): recolour sprite n
	{
		int32_t const k = s16(pop()) & 31;
		auto const d = data(pop());
		if (d.size() > 1)
		{
			m_spr[k].cols.assign(d.begin() + 1, d.begin() + std::min<size_t>(d.size(), 1 + (d[0] & 15)));
			m_spr[k].dirty = true;
		}
		break;
	}
	case 0xce:                                                                         // CE: colour table only
	{
		auto const d = data(pop());
		if (d.size() > 2)
		{
			int const f = d[0], n = d[1] + 1, g0 = f >> 3, g1 = (f + n - 1) >> 3;
			for (int g = g0; g <= g1 && size_t(2 + g - g0) < d.size(); g++)
				vram_w(CT + (g & 31), d[2 + g - g0]);
		}
		break;
	}
	case 0xc4: st.push_back(vram[pop() & 0x3fff]); break;
	case 0xc5: { int32_t const ad = pop(), val = pop(); vram_w(ad, val); break; }
	case 0x81: st.push_back(0); break;
	// D1(mask, probe, speed, mode): the mask has one bit per tile (32 x 24) and the cursor only enters tiles set to 1; nil keeps
	// the current one. mode = sprite << 4 | bit 0 controller moves it | bit 2 only along the path of transparent ink
	case 0xd1:
	{
		int32_t const f = pop(), spd = pop(), pr = pop(), mk = pop();
		m_joyon = f & 1; m_joyspr = (f >> 4) & 15; m_joytrk = (f & 4) != 0; m_joypr = pr & 0xffff;
		if (spd) m_joyspd = spd;
		if (mk) { auto d = data(mk); if (d.size() >= 96) { d.resize(96); m_mask = std::move(d); } }
		else if ((pr & 0xffff) == 0x7f80) m_mask.clear();
		break;
	}
	case 0xd3:   // video mode: 0 (or 20) = only the tape picture; any other value shows the tiles; bit 0 = sprites, bit 5 = double size
		mode = pop();
		if (!(mode & 1))   // turning the sprites off hides them all
			for (auto &sp : m_spr) { sp.x = sp.y = -999 * 8; sp.vx = sp.vy = 0; }
		reg_w(1, (mode & 0x20) ? 0xe3 : 0xe2);
		reg_w(2, (mode & 0xdf) ? NT / 0x400 : 0x0f);   // mode 0 = tape video only: empty name table (3C00)... (any other mode shows the
		reg_w(3, (mode & 0xdf) ? CT / 0x40 : 0xff);    // ...tiles: Muppet's modes 1 and 3 show them on real hardware) and transparent colours
		break;
	case 0xc6: { int32_t const r = pop(), val = pop(); m_tmr = val & 0x7fff; m_tmr_rate = std::max(1, r); m_tmr_cnt = 0; break; }   // C6(value, period): every period/30 s the counter goes down and B5 runs; at 0 the clock stops
	case 0xd0:   // tape audio track: 1 = A, 2 = B, 3 = both (Sesame Street branches its answers this way)
	{
		uint8_t const tr = pop() & 3;
		m_arm = true;   // and B2 will run on the next tape cue
		if (tr != audio) { audio = tr; if (audio_hook) audio_hook(tr); }
		break;
	}
	default: break;
	}
	t.pc = nx;
	if (t.pc >= p.size()) t.halted = true;
	return false;
}

// One field of work of the 8051. There is a single processor: the handler that started ends before anything else (it may last
// several fields), then the pending ones (B2 of the cue, B5 of the timer), and the main program gets the rest.
void ivision_core::slice()
{
	auto begin = [this] (handler_t const &h, bool b2) { if (h.blk < 0) return; m_ah = task_t(); m_ah.blk = h.blk; m_ah.pc = h.pc; m_ah.in_handler = true; m_ah.is_b2 = b2; m_ah_on = true; };
	m_bud = std::min(m_bud, 0.0) + ops;
	for (int g = 0; m_bud > 0 && g < 20000; g++)
	{
		if (!m_ah_on)
		{
			if (m_r2) { m_r2 = false; begin(m_h2, true); }
			else if (m_r5) { m_r5 = false; begin(m_h5, false); }
		}
		if (m_ah_on) { if (step(m_ah) || m_ah.halted) m_ah_on = false; continue; }
		if (m_tasks.empty() || m_tasks[0].halted) { if (m_r2 || m_r5) continue; break; }
		step(m_tasks[0]);
	}
}

void ivision_core::frame()
{
	// button presses become key events ('1'..'5')
	uint16_t const buttons = (input >> 4) & 0x1f, pressed = buttons & ~m_prev_buttons;
	m_prev_buttons = buttons;
	for (int b = 0; b < 5; b++)
		if ((pressed >> b) & 1)
		{
			m_key = m_held = 49 + b; m_held_t = 6;
			if (b < 4) v[0x6a + b] = 1;   // buttons 1-4 are also latched in v6A-v6D (Sesame Street reads them)
		}
	if (m_held_t > 0) m_held_t--;
	if (m_held && !m_held_t && !((buttons >> (m_held - 49)) & 1)) m_held = 0;

	// Tape cues. With number 0 on both fields there are none, and B2 runs on the next field once D0 armed it (so it becomes
	// periodic when it ends with another D0). Otherwise it waits for a change to a different pair: the exact moment of a line,
	// a question or a step of the game. Equal numbers (3/3, 1/1, 2/2) are the rest between cues.
	if (m_arm && (m_cue == 0 || (m_cue != m_cue_last && (m_cue & 3) != (m_cue >> 2)))) { m_arm = false; if (m_h2.blk >= 0) m_r2 = true; }
	m_cue_last = m_cue;

	if ((++m_fc & 1) == 0)   // the timer counts at 30 Hz / period
	{
		if (m_tmr < 0) { if (++m_tmr_cnt >= 2) { m_tmr_cnt = 0; if (m_h5.blk >= 0 && !m_ah_on) m_r5 = true; } }
		else if (m_tmr > 0 && ++m_tmr_cnt >= m_tmr_rate) { m_tmr_cnt = 0; m_tmr--; if (m_h5.blk >= 0 && (!m_ah_on || m_ah.is_b2)) m_r5 = true; }
	}
	slice();

	// the firmware moves the sprite chosen by D1 with the controller (only while it is on screen)
	if (m_joyon && m_spr[m_joyspr].y > -900 * 8)
		joy_move(m_spr[m_joyspr], ((input & 0x08) ? 1 : 0) - ((input & 0x04) ? 1 : 0), ((input & 0x02) ? 1 : 0) - ((input & 0x01) ? 1 : 0));
	// velocities: coordinates are bytes, so going up past y -32 comes back from below and x wraps;
	// going down stops at y 191, off screen (Sesame waits for spry == 191, Space Quest drops the asteroid there)
	for (int i = 0; i < 32; i++)
	{
		auto &p = m_spr[i];
		if ((m_joyon && i == m_joyspr) || (!p.vx && !p.vy)) continue;
		p.x += p.vx; p.y += p.vy;
		if (p.vy > 0 && p.y >= 191 * 8 && p.y < 224 * 8) { p.y = 191 * 8; p.vy = 0; }
		if (p.y < -32 * 8) p.y += 256 * 8;
		if (p.vx) p.x = ((p.x % 2048) + 2048) % 2048;
	}
	update_sat();
	if (collide()) m_coll = true;
}

// D1 mode bit 2: the probe point may only stand on a lit pixel of transparent ink, the invisible path the script draws
// (Space Quest: tiles 10-17 down the maze and across the junctions; Animal's eggs: tile 21 fills the frame)
void ivision_core::joy_move(sprite_t &c, int jx, int jy)
{
	if (!jx && !jy) return;
	int const px = m_joypr & 0xff, py = m_joypr >> 8;
	if (!m_joytrk && m_mask.size() == 96)
	{
		auto tile = [px, py] (int X, int Y) { int const x = (X >> 3) + px, y = (Y >> 3) + py; return (x < 0 || x > 255 || y < 0 || y > 191) ? -1 : (y >> 3) * 32 + (x >> 3); };
		auto on = [this] (int t) { return t >= 0 && ((m_mask[t >> 3] >> (7 - (t & 7))) & 1); };
		bool const out = !on(tile(c.x, c.y));   // placed outside the mask by the program: let it come back
		auto go = [&] (int X, int Y)
		{
			X = std::clamp(X, -px * 8, (255 - px) * 8); Y = std::clamp(Y, -py * 8, (191 - py) * 8);
			int const t = tile(X, Y);
			if (on(t) || out) { c.x = X; c.y = Y; }
			else if (t >= 0) m_bump = t;
		};
		if (jx) go(c.x + jx * m_joyspd, c.y);
		if (jy) go(c.x, c.y + jy * m_joyspd);
		return;
	}
	if (!m_joytrk)
	{
		c.x = std::clamp(c.x + jx * m_joyspd, 0, 240 * 8);
		c.y = std::clamp(c.y + jy * m_joyspd, 0, 176 * 8);
		return;
	}
	auto ok = [&] (int X, int Y) -> bool
	{
		int const x = (X >> 3) + px, y = (Y >> 3) + py;
		if (x < 0 || x > 255 || y < 0 || y > 191) return false;
		uint8_t const t = vram[NT + (y >> 3) * 32 + (x >> 3)];
		return !(vram[CT + (t >> 3)] >> 4) && ((vram[PG + t * 8 + (y & 7)] >> (7 - (x & 7))) & 1);
	};
	// remember the tile that stopped it (touching a string slows the microphone down in the note game); if the path changed under
	// the sprite it may only go back towards a path that is close
	bool const out = !ok(c.x, c.y);
	auto near = [&] (int dx, int dy) { for (int k = 1; k <= 16; k++) if (ok(c.x + dx * k * 8, c.y + dy * k * 8)) return true; return false; };
	auto hit = [&] (int X, int Y) { int const x = (X >> 3) + px, y = (Y >> 3) + py; if (x >= 0 && x < 256 && y >= 0 && y < 192) m_bump = (y >> 3) * 32 + (x >> 3); };
	if (jy) { int32_t const ny = std::clamp(c.y + jy * m_joyspd, -16 * 8, 191 * 8); if (ok(c.x, ny) || (out && near(0, jy))) c.y = ny; else hit(c.x, ny); }
	if (jx) { int32_t const nx = std::clamp(c.x + jx * m_joyspd, 0, 255 * 8); if (ok(nx, c.y) || (out && near(jx, 0))) c.x = nx; else hit(nx, c.y); }
}

// TMS9918 coincidence: two visible hardware sprites share a pattern pixel (colour does not matter)
bool ivision_core::collide() const
{
	struct hs { int x, y; uint16_t rows[16]; };
	std::vector<hs> l;
	for (int h = 0; h < 32; h++)
	{
		uint16_t const a = SA + h * 4;
		int y = vram[a];
		if (y == 0xd0) break;
		if (y == 0xc0) continue;
		y = (y + 1) & 0xff;
		if (y >= 192 && y < 240) continue;
		if (y >= 240) y -= 256;
		int x = vram[a + 1];
		if (vram[a + 3] & 0x80) x -= 32;
		hs e{ x, y, {} };
		uint16_t const pb = SG + (vram[a + 2] & 0xfc) * 8;
		for (int r = 0; r < 16; r++) e.rows[r] = (vram[pb + r] << 8) | vram[pb + 16 + r];
		l.push_back(e);
	}
	int const mg = (mode & 0x20) ? 1 : 0;   // double-size sprites are compared at half scale
	if (mg) for (auto &e : l) { e.x >>= 1; e.y >>= 1; }
	for (size_t i = 0; i < l.size(); i++)
		for (size_t j = i + 1; j < l.size(); j++)
		{
			int const dx = l[j].x - l[i].x, dy = l[j].y - l[i].y;
			if (dx <= -16 || dx >= 16 || dy <= -16 || dy >= 16) continue;
			for (int r = std::max(0, dy); r < std::min(16, 16 + dy); r++)
			{
				int const ya = (l[i].y + r) << mg;
				if (ya < 0 || ya >= 192) continue;
				uint32_t const a = l[i].rows[r], b = l[j].rows[r - dy];
				if (((dx >= 0) ? (a & (b >> dx)) : (a & (b << -dx))) & 0xffff) return true;
			}
		}
	return false;
}

void ivision_core::reset()
{
	m_field = 0; m_col.clear(); m_parts.clear(); blocks.clear();
	std::fill(std::begin(v), std::end(v), 0);
	m_res.clear(); m_cap.clear(); m_capn = 0; m_tasks.clear(); m_h5 = m_h2 = handler_t();
	for (auto &s : m_spr) s = sprite_t();
	std::fill(std::begin(m_lay), std::end(m_lay), layer_t()); std::fill(std::begin(m_cnt), std::end(m_cnt), 0);
	m_fc = 0; mode = 0; m_joyon = false; m_joyspd = 16; m_joyspr = 0; m_joytrk = false; m_joypr = 0x0808; m_mask.clear(); m_bump = 0xffff;
	m_tmr = -1; m_tmr_rate = 2; m_tmr_cnt = 0; m_coll = false; m_bud = 0; m_ah_on = m_r5 = m_r2 = m_arm = false;
	m_cue = m_cue_last = m_cue_cand = m_cue_n = m_cue_f[0] = m_cue_f[1] = 0;
	m_prev_buttons = 0; m_key = m_held = 0; m_held_t = 0; audio = 1;
	std::fill(vram.begin(), vram.end(), 0);

	// Graphics I, 16x16 sprites; tiles and sprites hidden until a block selects a mode (D3)
	reg_w(0, 0x00);
	reg_w(1, 0xe2);
	reg_w(2, 0x0f);
	reg_w(3, 0xff);
	reg_w(4, PG / 0x800);
	reg_w(5, SA / 0x80);
	reg_w(6, SG / 0x800);
	reg_w(7, 0x00);
	for (int h = 0; h < 32; h++) vram_w(SA + h * 4, 0xc0);
}

// ---- ivision_core end ----


//**************************************************************************
//  DRIVER
//**************************************************************************

class ivision_state : public driver_device
{
public:
	ivision_state(const machine_config &mconfig, device_type type, const char *tag)
		: driver_device(mconfig, type, tag)
		, m_vcr(*this, "laserdisc")
		, m_vdp(*this, "tms9128")
		, m_beep(*this, "beep")
		, m_in(*this, "IN%u", 0U)
		, m_cfg(*this, "CFG")
	{ }

	void ivision(machine_config &config) ATTR_COLD;

protected:
	virtual void machine_start() override ATTR_COLD;
	virtual void machine_reset() override ATTR_COLD;

private:
	void field_w(bitmap_yuy16 &bitmap);

	required_device<ivision_vcr_device> m_vcr;
	required_device<tms9128_device> m_vdp;
	required_device<beep_device> m_beep;
	emu_timer *m_beep_timer = nullptr;
	TIMER_CALLBACK_MEMBER(beep_off) { m_beep->set_state(0); }
	required_ioport_array<2> m_in;
	required_ioport m_cfg;

	ivision_core m_core;
};

void ivision_state::machine_start()
{
	m_core.vram_hook = [this] (uint16_t addr, uint8_t val)
	{
		m_vdp->register_write(addr & 0xff);
		m_vdp->register_write(0x40 | (addr >> 8));
		m_vdp->vram_write(val);
	};
	m_core.reg_hook = [this] (int r, uint8_t val)
	{
		m_vdp->register_write(val);
		m_vdp->register_write(0x80 | r);
	};
	m_core.random = [this] () { return machine().rand(); };
	// the tape has two audio programs (left = A, right = B in the CHD made by ivchd.py); D0 picks one
	m_core.audio_hook = [this] (int track) { m_vcr->select_audio(track); };
	// D4: the real sound is unknown; a short tone stands in for it
	m_beep_timer = timer_alloc(FUNC(ivision_state::beep_off), this);
	m_core.sound_hook = [this] (int n) { m_beep->set_clock(330 + 110 * (n & 15)); m_beep->set_state(1); m_beep_timer->adjust(attotime::from_msec(120)); };
	m_core.block_hook = [this] (int blk, int id, int len, uint64_t go)
	{
		logerror("block %X id %02X, %d bytes, runs at field %u\n", blk, id, len, unsigned(go));
	};
	// HLE state lives in std containers: no save states yet
}

void ivision_state::machine_reset()
{
	m_core.reset();
	m_core.set_audio(1);
}

// one decoded field of the tape: sample the data stripe like the console's receiver
void ivision_state::field_w(bitmap_yuy16 &bitmap)
{
	int const w = bitmap.width();
	int const h = std::min<int>(bitmap.height(), 262);
	int const x0 = w * m_cfg->read() / 1000;
	int const sw = std::max(4, w * 22 / 760);
	uint8_t luma[262];
	for (int y = 0; y < h; y++)
	{
		uint16_t const *const row = &bitmap.pix(y, 0);
		int sum = 0, n = 0;
		for (int x = x0; x < std::min(w, x0 + sw); x++, n++)
			sum += row[x] >> 8;
		luma[y] = n ? sum / n : 0;
	}
	m_core.input = m_in[0]->read() | (m_in[1]->read() << 8);
	m_core.field(luma, h);
}

static INPUT_PORTS_START( ivision )
	PORT_START("IN0")
	PORT_BIT( 0x01, IP_ACTIVE_HIGH, IPT_JOYSTICK_UP )    PORT_4WAY
	PORT_BIT( 0x02, IP_ACTIVE_HIGH, IPT_JOYSTICK_DOWN )  PORT_4WAY
	PORT_BIT( 0x04, IP_ACTIVE_HIGH, IPT_JOYSTICK_LEFT )  PORT_4WAY
	PORT_BIT( 0x08, IP_ACTIVE_HIGH, IPT_JOYSTICK_RIGHT ) PORT_4WAY
	PORT_BIT( 0x10, IP_ACTIVE_HIGH, IPT_BUTTON2 ) PORT_NAME("Button 1")
	PORT_BIT( 0x20, IP_ACTIVE_HIGH, IPT_BUTTON3 ) PORT_NAME("Button 2")
	PORT_BIT( 0x40, IP_ACTIVE_HIGH, IPT_BUTTON4 ) PORT_NAME("Button 3")
	PORT_BIT( 0x80, IP_ACTIVE_HIGH, IPT_BUTTON5 ) PORT_NAME("Button 4")

	PORT_START("IN1")
	PORT_BIT( 0x01, IP_ACTIVE_HIGH, IPT_BUTTON1 ) PORT_NAME("Red Action Button")
	PORT_BIT( 0xfe, IP_ACTIVE_HIGH, IPT_UNUSED )

	PORT_START("CFG")   // where the data stripe sits in the captured picture (1/1000 of the width)
	PORT_CONFNAME( 0x3ff, 949, "Data stripe X" )
	PORT_CONFSETTING( 930, "93.0%" )
	PORT_CONFSETTING( 940, "94.0%" )
	PORT_CONFSETTING( 949, "94.9% (default)" )
	PORT_CONFSETTING( 958, "95.8%" )
INPUT_PORTS_END

void ivision_state::ivision(machine_config &config)
{
	IVISION_VCR(config, m_vcr, 0);
	m_vcr->set_field_callback(FUNC(ivision_state::field_w));
	m_vcr->set_overlay(tms9928a_device::TOTAL_HORZ, tms9928a_device::TOTAL_VERT_NTSC, "tms9128", FUNC(tms9928a_device::screen_update));
	// active 256x192 area only; position measured against real hardware captures (Muppet Madness):
	// 256 pixels cover 89.55% of the tape picture width, 192 lines cover 80% of its height starting 11.67% down
	m_vcr->set_overlay_clip(tms9928a_device::HORZ_DISPLAY_START, tms9928a_device::HORZ_DISPLAY_START + 32 * 8 - 1,
			tms9928a_device::VERT_DISPLAY_START_NTSC, tms9928a_device::VERT_DISPLAY_START_NTSC + 24 * 8 - 1);
	m_vcr->set_overlay_scale(0.8955f, 0.80f);
	m_vcr->set_overlay_position(-0.001f, 0.0167f);
	// track A and track B both go to both speakers; D0 squelches the one not selected
	m_vcr->add_route(0, "speaker", 1.0, 0);
	m_vcr->add_route(0, "speaker", 1.0, 1);
	m_vcr->add_route(1, "speaker", 1.0, 0);
	m_vcr->add_route(1, "speaker", 1.0, 1);

	TMS9128(config, m_vdp, XTAL(10'738'635));
	m_vdp->set_vram_size(0x4000);

	m_vcr->add_ntsc_screen(config, "screen");

	SPEAKER(config, "speaker", 2).front();
	BEEP(config, m_beep, 440).add_route(ALL_OUTPUTS, "speaker", 0.15, 0).add_route(ALL_OUTPUTS, "speaker", 0.15, 1);
}


ROM_START( ivdisney )
	// the VMI8802 internal mask ROM (firmware) is not dumped: its bytecode interpreter is HLE
	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "disney_cartoon_arcade", 0, NO_DUMP )
ROM_END

ROM_START( ivschool )
	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "sesame_lets_play_school", 0, NO_DUMP )
ROM_END

ROM_START( ivmagic )
	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "magic_on_sesame_street", 0, NO_DUMP )
ROM_END

ROM_START( ivoscar )
	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "oscars_letter_party", 0, NO_DUMP )
ROM_END

ROM_START( ivdirect )
	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "muppet_studios_youre_the_director", 0, NO_DUMP )
ROM_END

ROM_START( ivsesame )
	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "sesame_lets_learn_to_play_together", 0, NO_DUMP )
ROM_END

ROM_START( ivmuppet )
	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "muppet_madness", 0, NO_DUMP )
ROM_END

} // anonymous namespace


//    YEAR  NAME      PARENT  COMPAT  MACHINE  INPUT    CLASS          INIT        COMPANY                     FULLNAME                                     FLAGS
CONS( 1988, ivdisney, 0,        0,      ivision, ivision, ivision_state, empty_init, "View-Master Ideal Group",  "Interactive Vision: Disney Cartoon Arcade", MACHINE_NOT_WORKING | MACHINE_IMPERFECT_GRAPHICS | MACHINE_IMPERFECT_SOUND )
CONS( 1988, ivsesame, ivdisney, 0,      ivision, ivision, ivision_state, empty_init, "View-Master Ideal Group",  "Interactive Vision: Sesame Street - Let's Learn to Play Together", MACHINE_NOT_WORKING | MACHINE_IMPERFECT_GRAPHICS | MACHINE_IMPERFECT_SOUND )
CONS( 1988, ivmuppet, ivdisney, 0,      ivision, ivision, ivision_state, empty_init, "View-Master Ideal Group",  "Interactive Vision: Muppet Madness", MACHINE_NOT_WORKING | MACHINE_IMPERFECT_GRAPHICS | MACHINE_IMPERFECT_SOUND )
CONS( 1988, ivdirect, ivdisney, 0,      ivision, ivision, ivision_state, empty_init, "View-Master Ideal Group",  "Interactive Vision: Muppet Studios Presents - You're the Director", MACHINE_NOT_WORKING | MACHINE_IMPERFECT_GRAPHICS | MACHINE_IMPERFECT_SOUND )
CONS( 1988, ivschool, ivdisney, 0,      ivision, ivision, ivision_state, empty_init, "View-Master Ideal Group",  "Interactive Vision: Sesame Street - Let's Play School", MACHINE_NOT_WORKING | MACHINE_IMPERFECT_GRAPHICS | MACHINE_IMPERFECT_SOUND )
CONS( 1988, ivmagic, ivdisney, 0,      ivision, ivision, ivision_state, empty_init, "View-Master Ideal Group",  "Interactive Vision: Magic on Sesame Street", MACHINE_NOT_WORKING | MACHINE_IMPERFECT_GRAPHICS | MACHINE_IMPERFECT_SOUND )
CONS( 1988, ivoscar, ivdisney, 0,      ivision, ivision, ivision_state, empty_init, "View-Master Ideal Group",  "Interactive Vision: Sesame Street - Oscar's Letter Party", MACHINE_NOT_WORKING | MACHINE_IMPERFECT_GRAPHICS | MACHINE_IMPERFECT_SOUND )
