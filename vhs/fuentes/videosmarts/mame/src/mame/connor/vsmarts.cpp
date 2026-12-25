// license:BSD-3-Clause
// copyright-holders:Luis
/***************************************************************************

    Connor Toy Corporation VideoSmarts (1986) / ComputerSmarts (1987)
    High-level emulation (HLE) of the VHS "code in the audio" interface.

    Neither machine has dumped firmware, so this driver does what the
    hardware does from the outside:

    - The VHS tape soundtrack is loaded as a cassette image (.wav/.flac,
      mono or stereo, 44.1 or 48 kHz).  It plays through the speaker so you
      hear the narration, exactly like the TV would.
    - Optionally the picture is loaded as an uncompressed/I420 AVI with the
      "vidfile" image (it starts at reset together with the audio).
    - Every millisecond the driver reads the tape audio, band-pass filters
      it at 8 kHz (data) and 700 Hz (pilot), and measures the length of each
      8 kHz burst.  Tone = 1, silence = 0.

    Audio code format (decoded from the tapes):

      Pilot 700 Hz continuous during the whole message (0.6 - 2.5 s).
      Data  8 kHz bursts, NRZ, every frame sent 4 times (strings once).

      VideoSmarts   unit 10.5 ms, 11-bit frame:
                    1 1 0 1  b0 /b0  b1 /b1  1 1 0      (Manchester, LSB first)
                    (the tutorial also has one 12-bit frame ending 1 0 0 1
                    instead of 1 1 0: treated as a demonstration, no answer)
                    answer = b1b0 : 0=A/1 1=B/2 2=C/3 3=D/4
                    after the code the tape leaves ~5 s of silence to answer.

      ComputerSmarts unit 8.13 ms, 18-bit frame:
                    1111 0 1 oooo dddddd p 1
                    oooo   opcode   1 = type key            (scored drill)
                                    3 = demo key / show
                                    4 = question, number key answer
                                    6 = question, letter key answer
                                    8 = ASCII string follows (header)
                    dddddd data     keys: 33..58 = A..Z, 59 SPACE, 60 ';',
                                    61 ',', 62 '.', 63 = control
                                    (op1+63 = LCD typing game,
                                     op3+63 = end of block / show score)
                                    strings: 49 show on LCD, 50 type word
                                    (scored), 51 fill-in word, 52 practice
                    p      even parity over oooo+dddddd
                    string chars: 1 + 8 bits ASCII (MSB first), each followed
                    by >= 7 idle units, terminated by 0x7F.

      op4/op6 answers use a different 6-bit code that is not fully solved;
      the six values seen on the introduction tape are tabled below.

    Built-in ComputerSmarts programs (SOLVESMART 1/2, TYPESMART, YOU TYPE,
    CALCULATE, NUMBERSMART 1/2, MUSIC) live in an undumped ROM; only TV SMART
    is emulated here.  The web emulator has reconstructions of all of them.

    Usage:
      ffmpeg -i tape.mp4 -vn -ac 1 -ar 44100 tape.wav
      ffmpeg -i tape.mp4 -an -vf scale=320:240,fps=30 -c:v rawvideo -pix_fmt yuv420p tape.avi
      mame vsmarts  -cass tape.wav [-vid tape.avi]
      mame compsmrt -cass tape.wav [-vid tape.avi]

***************************************************************************/

#include "emu.h"

#include "imagedev/avivideo.h"
#include "imagedev/cassette.h"
#include "sound/beep.h"

#include "screen.h"
#include "speaker.h"

#include "compsmrt.lh"
#include "vsmarts.lh"

#include <algorithm>
#include <cmath>
#include <map>
#include <regex>
#include <string>
#include <vector>


namespace {

#include "font5x7.ipp"

/***************************************************************************
    Tone decoder (same algorithm as the web emulator's AudioWorklet)
***************************************************************************/

class connor_tone_decoder
{
public:
	struct message
	{
		std::vector<std::pair<int, int>> runs; // ms offsets (start, end) of 8 kHz bursts
		double pilot = 0.0;                    // mean 700 Hz level / peak 8 kHz level
		int pilot_ms = 0;
		int len = 0;                           // ms of buffered audio
	};

	void reset(double fs)
	{
		m_fs = fs;
		m_bp8a.setup(8000.0, 6.0, fs); m_bp8b.setup(8000.0, 6.0, fs);
		m_bp7a.setup(700.0, 5.0, fs);  m_bp7b.setup(700.0, 5.0, fs);
		m_k8 = 1.0 - std::exp(-1.0 / (0.0008 * fs));
		m_k7 = 1.0 - std::exp(-1.0 / (0.006 * fs));
		m_e8 = m_e7 = 0.0;
		m_nf = 0.001;
		m_capturing = false;
		m_cool = 0;
		m_pre_idx = 0;
		std::fill(std::begin(m_pre8), std::end(m_pre8), 0.0f);
		std::fill(std::begin(m_pre7), std::end(m_pre7), 0.0f);
		m_buf8.clear(); m_buf7.clear();
	}

	// feed one millisecond worth of samples; returns true when a message is complete
	bool feed_ms(const s16 *samples, int count, message &out)
	{
		for (int i = 0; i < count; i++)
		{
			double const x = samples[i] / 32768.0;
			double const y8 = m_bp8b.run(m_bp8a.run(x));
			double const y7 = m_bp7b.run(m_bp7a.run(x));
			m_e8 += (std::fabs(y8) - m_e8) * m_k8;
			m_e7 += (std::fabs(y7) - m_e7) * m_k7;
		}
		return tick(out);
	}

private:
	struct biquad
	{
		double b0 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
		void setup(double f, double q, double fs)
		{
			double const w = 2.0 * 3.14159265358979323846 * f / fs, al = std::sin(w) / (2.0 * q), a0 = 1.0 + al;
			b0 = al / a0; b2 = -al / a0; a1 = -2.0 * std::cos(w) / a0; a2 = (1.0 - al) / a0;
			x1 = x2 = y1 = y2 = 0;
		}
		double run(double x)
		{
			double const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
			x2 = x1; x1 = x; y2 = y1; y1 = y;
			return y;
		}
	};

	bool tick(message &out)
	{
		float const e8 = float(m_e8), e7 = float(m_e7);
		if (!m_capturing)
		{
			m_nf += (e8 - m_nf) * (e8 < m_nf ? 0.05 : 0.0004);
			m_pre8[m_pre_idx] = e8; m_pre7[m_pre_idx] = e7; m_pre_idx = (m_pre_idx + 1) % PRE;
			if (m_cool > 0) { m_cool--; return false; }
			if (e8 > std::max(0.004, 10.0 * m_nf))
			{
				m_capturing = true;
				m_buf8.clear(); m_buf7.clear();
				for (int k = 0; k < PRE; k++)
				{
					m_buf8.push_back(m_pre8[(m_pre_idx + k) % PRE]);
					m_buf7.push_back(m_pre7[(m_pre_idx + k) % PRE]);
				}
				m_peak = e8;
				m_last_above = int(m_buf8.size());
			}
			return false;
		}

		m_buf8.push_back(e8); m_buf7.push_back(e7);
		if (e8 > m_peak) m_peak = e8;
		if (e8 > 0.25f * m_peak) m_last_above = int(m_buf8.size());
		if ((int(m_buf8.size()) - m_last_above > 220) || (m_buf8.size() > 4200))
			return finish(out);
		return false;
	}

	bool finish(message &out)
	{
		m_capturing = false;
		m_cool = 40;
		float m7 = 0;
		for (float v : m_buf7) m7 = std::max(m7, v);
		int s7 = -1, e7 = -1;
		for (int i = 0; i < int(m_buf7.size()); i++)
			if (m_buf7[i] > 0.35f * m7) { if (s7 < 0) s7 = i; e7 = i; }
		if (s7 < 0 || e7 - s7 < 250)
			return false;
		int const lo = std::max(0, s7 - 15), hi = std::min(int(m_buf8.size()), e7 + 15);
		float peak = 0;
		for (int i = lo; i < hi; i++) peak = std::max(peak, m_buf8[i]);
		if (peak <= 0)
			return false;
		out.runs.clear();
		bool on = false; int st = 0;
		for (int i = lo; i < hi; i++)
		{
			bool const v = m_buf8[i] > 0.4f * peak;
			if (v && !on) { on = true; st = i; }
			else if (!v && on) { on = false; if (i - st >= 2) out.runs.emplace_back(st, i); }
		}
		if (on) out.runs.emplace_back(st, hi);
		double p7 = 0; int n = 0;
		for (int i = s7; i <= e7; i++) { p7 += m_buf7[i]; n++; }
		out.pilot = n ? (p7 / n) / peak : 0.0;
		out.pilot_ms = e7 - s7;
		out.len = int(m_buf8.size());
		return out.runs.size() >= 4;
	}

	static constexpr int PRE = 40;
	double m_fs = 44100.0;
	biquad m_bp8a, m_bp8b, m_bp7a, m_bp7b;
	double m_k8 = 0, m_k7 = 0, m_e8 = 0, m_e7 = 0, m_nf = 0.001;
	bool m_capturing = false;
	int m_cool = 0, m_pre_idx = 0, m_last_above = 0;
	float m_peak = 0;
	float m_pre8[PRE], m_pre7[PRE];
	std::vector<float> m_buf8, m_buf7;
};


/***************************************************************************
    Bit parsing
***************************************************************************/

struct connor_code
{
	enum class sys_t { NONE, VS, CS } sys = sys_t::NONE;
	enum class kind_t { KEY, STR } kind = kind_t::KEY;
	int answer = -1;         // VS: 0..3
	int op = -1, data = -1;  // CS key frame
	bool parity_ok = false;
	int mode = -1;           // CS string header data
	std::string text;        // CS string
	std::string key;         // expected key ("A".."Z", "SPACE", "3"...)
	int votes = 0;
	bool demo = false;       // VS tutorial frame (tail 1001 instead of 110)
};

static constexpr double UNIT_VS = 10.5;
static constexpr double UNIT_CS = 8.13;

static double unit_fit(const std::vector<std::pair<int, int>> &runs, double u)
{
	if (runs.empty()) return 0.0;
	int good = 0;
	for (auto const &r : runs)
	{
		double const q = (r.second - r.first) / u;
		double const n = std::round(q);
		if (n >= 1.0 && std::fabs(q - n) < 0.35 + 0.04 * n) good++; // long bursts drift a little
	}
	return double(good) / double(runs.size());
}

static std::string runs_to_bits(const std::vector<std::pair<int, int>> &runs, double u)
{
	std::string s;
	int prev = -1;
	for (auto const &r : runs)
	{
		if (prev >= 0) s.append(std::max(1, int(std::lround((r.first - prev) / u))), '0');
		s.append(std::max(1, int(std::lround((r.second - r.first) / u))), '1');
		prev = r.second;
	}
	return s;
}

static std::string six_name(int d)
{
	if (d >= 33 && d <= 58) return std::string(1, char('A' + d - 33));
	switch (d)
	{
	case 59: return "SPACE";
	case 60: return ";";
	case 61: return ",";
	case 62: return ".";
	default: return "";
	}
}

static bool parse_vs(const std::string &s, connor_code &c)
{
	int cnt[4] = { 0, 0, 0, 0 };
	int demo = 0, frames = 0;
	size_t i = 0;
	for (;;)
	{
		size_t const j = s.find("1101", i);
		if (j == std::string::npos || j + 8 > s.size()) break;
		std::string const p = s.substr(j + 4, 4);
		if (p[0] != p[1] && p[2] != p[3])
		{
			int const v = ((p.substr(0, 2) == "10") ? 1 : 0) | (((p.substr(2, 2) == "10") ? 1 : 0) << 1);
			cnt[v]++;
			frames++;
			if (s.compare(j + 8, 4, "1001") == 0) demo++;   // tutorial demonstration frame
			i = j + 11;
		}
		else
			i = j + 1;
	}
	int const best = int(std::max_element(cnt, cnt + 4) - cnt);
	if (!cnt[best]) return false;
	c.sys = connor_code::sys_t::VS;
	c.answer = best;
	c.votes = cnt[best];
	c.demo = demo * 2 > frames;
	return true;
}

static bool parse_cs(std::string s, connor_code &c)
{
	static const std::regex sync("1{3,5}01");
	std::smatch m;
	if (!std::regex_search(s, m, sync)) return false;
	long j = long(m.position(0) + m.length(0)) - 6;
	if (j < -3) return false;
	if (j < 0) { s = std::string(size_t(-j), '1') + s; j = 0; }

	auto frame = [&s] (long k) {
		std::string f = s.substr(size_t(k) + 4, 14) + std::string(18, '0');
		return "1111" + f.substr(0, 14);
	};
	auto bits = [] (const std::string &f, int a, int b) { return int(std::stoul(f.substr(a, b - a), nullptr, 2)); };

	std::string fr = frame(j);
	int op = bits(fr, 6, 10);
	c.sys = connor_code::sys_t::CS;
	if (op == 8)
	{
		c.kind = connor_code::kind_t::STR;
		c.mode = bits(fr, 10, 16);
		size_t i = size_t(j) + 18;
		bool term = false;
		while (i < s.size())
		{
			if (s[i] == '1')
			{
				std::string ch = s.substr(i, 9) + "000000000";
				int const v = bits(ch, 1, 9);
				i += 9;
				if (v == 0x7f) { term = true; break; }
				c.text.push_back(char(v));
			}
			else
				i++;
		}
		c.votes = (term && !c.text.empty()) ? 2 : 0;
		return true;
	}

	std::map<std::string, int> cnt;
	auto it = std::sregex_iterator(s.begin() + j, s.end(), sync);
	long last = -100;
	for (; it != std::sregex_iterator(); ++it)
	{
		long k = long((*it).position(0) + (*it).length(0)) - 6 + j;
		if (k < 0) k = 0;
		if (k < last + 18) continue;
		cnt[frame(k)]++;
		last = k;
	}
	if (cnt.empty()) cnt[fr] = 1;
	auto best = std::max_element(cnt.begin(), cnt.end(), [] (auto const &a, auto const &b) { return a.second < b.second; });
	fr = best->first;
	c.votes = best->second;
	c.kind = connor_code::kind_t::KEY;
	c.op = bits(fr, 6, 10);
	c.data = bits(fr, 10, 16);
	int const ones = int(std::count(fr.begin() + 6, fr.begin() + 16, '1'));
	c.parity_ok = ((ones + (fr[16] - '0')) & 1) == 0;
	if (c.op == 1 || c.op == 3)
		c.key = (c.data == 63) ? "" : six_name(c.data);
	else if (c.op == 6)
	{
		// observed on the introduction tape (encoding not fully solved)
		static const std::map<int, const char *> op6 = { { 32, "T" }, { 4, "O" }, { 8, "P" }, { 59, "B" }, { 51, "C" } };
		auto f = op6.find(c.data);
		c.key = (f != op6.end()) ? f->second : "";
	}
	else if (c.op == 4)
		c.key = (c.data == 54) ? "3" : "";
	return true;
}

static bool decode_message(const connor_tone_decoder::message &m, connor_code &c)
{
	if (m.pilot < 0.2 || m.pilot > 4.0) return false;
	bool const cs_first = unit_fit(m.runs, UNIT_CS) >= unit_fit(m.runs, UNIT_VS);
	for (int pass = 0; pass < 2; pass++)
	{
		bool const cs = (pass == 0) ? cs_first : !cs_first;
		c = connor_code();
		std::string const b = runs_to_bits(m.runs, cs ? UNIT_CS : UNIT_VS);
		if (cs ? parse_cs(b, c) : parse_vs(b, c))
		{
			if (c.votes < 2) return false;
			if (unit_fit(m.runs, cs ? UNIT_CS : UNIT_VS) < 0.85) return false;
			if (c.sys == connor_code::sys_t::CS && c.kind == connor_code::kind_t::KEY && !c.parity_ok) return false;
			return true;
		}
	}
	return false;
}


/***************************************************************************
    Common state
***************************************************************************/

class connor_state : public driver_device
{
public:
	connor_state(const machine_config &mconfig, device_type type, const char *tag) :
		driver_device(mconfig, type, tag),
		m_cass(*this, "cassette"),
		m_vid(*this, "vidfile"),
		m_screen(*this, "screen"),
		m_beep(*this, "beeper"),
		m_config(*this, "CONFIG"),
		m_led_ok(*this, "led_ok"),
		m_led_bad(*this, "led_bad")
	{ }

protected:
	virtual void machine_start() override ATTR_COLD;
	virtual void machine_reset() override ATTR_COLD;

	void connor_common(machine_config &config);

	TIMER_CALLBACK_MEMBER(tick);
	TIMER_CALLBACK_MEMBER(sfx_step);
	TIMER_CALLBACK_MEMBER(lamps_off);

	virtual void on_code(const connor_code &c) = 0;
	virtual void on_timeout() = 0;
	virtual void poll_inputs() = 0;

	void play_sfx(int which);
	void flash(bool ok);
	void draw_text(bitmap_rgb32 &bitmap, int x, int y, std::string_view text, rgb_t fg, int scale);
	void draw_video(bitmap_rgb32 &bitmap, const rectangle &area);
	bool show_answers() { return BIT(m_config->read(), 0); }

	enum { SFX_OK = 0, SFX_BAD, SFX_TIMEOUT, SFX_CODE, SFX_KEY };

	required_device<cassette_image_device> m_cass;
	required_device<avivideo_image_device> m_vid;
	required_device<screen_device> m_screen;
	required_device<beep_device> m_beep;
	required_ioport m_config;
	output_finder<> m_led_ok;
	output_finder<> m_led_bad;

	connor_tone_decoder m_dec;
	emu_timer *m_tick_timer = nullptr;
	emu_timer *m_sfx_timer = nullptr;
	emu_timer *m_lamp_timer = nullptr;
	double m_last_pos = 0.0;
	std::vector<s16> m_samp;

	// pending question
	bool m_pending = false;
	attotime m_deadline;
	int m_score = 0, m_ok = 0, m_bad = 0, m_late = 0;
	std::string m_status;

	const std::pair<int, int> *m_sfx_seq = nullptr;
	int m_sfx_pos = 0;
};

void connor_state::machine_start()
{
	m_tick_timer = timer_alloc(FUNC(connor_state::tick), this);
	m_sfx_timer = timer_alloc(FUNC(connor_state::sfx_step), this);
	m_lamp_timer = timer_alloc(FUNC(connor_state::lamps_off), this);
	m_samp.resize(64);

	save_item(NAME(m_score));
	save_item(NAME(m_ok));
	save_item(NAME(m_bad));
	save_item(NAME(m_late));
	save_item(NAME(m_pending));
	save_item(NAME(m_deadline));
}

void connor_state::machine_reset()
{
	m_dec.reset(44100.0);
	m_last_pos = m_cass->get_position();
	m_tick_timer->adjust(attotime::from_msec(1), 0, attotime::from_msec(1));
	m_pending = false;
	m_status = "PLAY THE TAPE";
}

TIMER_CALLBACK_MEMBER(connor_state::tick)
{
	poll_inputs();

	if (m_pending && machine().time() > m_deadline)
	{
		m_pending = false;
		m_late++;
		play_sfx(SFX_TIMEOUT);
		on_timeout();
	}

	// read the last millisecond of tape audio (resampled to 44.1 kHz by the cassette core)
	double const pos = m_cass->get_position();
	if (!m_cass->exists() || !m_cass->is_playing() || pos <= m_last_pos || pos - m_last_pos > 0.5)
	{
		m_last_pos = pos;
		return;
	}
	int const count = std::clamp(int(std::lround((pos - m_last_pos) * 44100.0)), 1, 64);
	(void)m_cass->get_image()->get_samples(0, m_last_pos, 1.0 / 44100.0, count, 2, &m_samp[0], cassette_image::WAVEFORM_16BIT);
	m_last_pos = pos;

	connor_tone_decoder::message msg;
	if (m_dec.feed_ms(&m_samp[0], count, msg))
	{
		connor_code c;
		if (decode_message(msg, c))
		{
			if (m_pending) { m_pending = false; m_late++; }
			play_sfx(SFX_CODE);
			on_code(c);
		}
	}
}

// --- tiny sound effects on the beeper ---
static const std::pair<int, int> s_sfx_ok[]      = { { 523, 80 }, { 659, 80 }, { 784, 80 }, { 1047, 120 }, { 0, 0 } };
static const std::pair<int, int> s_sfx_bad[]     = { { 196, 180 }, { 147, 280 }, { 0, 0 } };
static const std::pair<int, int> s_sfx_timeout[] = { { 880, 120 }, { 660, 120 }, { 440, 160 }, { 0, 0 } };
static const std::pair<int, int> s_sfx_code[]    = { { 2400, 30 }, { 0, 0 } };
static const std::pair<int, int> s_sfx_key[]     = { { 1800, 20 }, { 0, 0 } };

void connor_state::play_sfx(int which)
{
	static const std::pair<int, int> *const table[] = { s_sfx_ok, s_sfx_bad, s_sfx_timeout, s_sfx_code, s_sfx_key };
	m_sfx_seq = table[which];
	m_sfx_pos = 0;
	sfx_step(0);
}

TIMER_CALLBACK_MEMBER(connor_state::sfx_step)
{
	if (!m_sfx_seq || !m_sfx_seq[m_sfx_pos].first)
	{
		m_beep->set_state(0);
		m_sfx_seq = nullptr;
		return;
	}
	m_beep->set_clock(m_sfx_seq[m_sfx_pos].first);
	m_beep->set_state(1);
	m_sfx_timer->adjust(attotime::from_msec(m_sfx_seq[m_sfx_pos].second));
	m_sfx_pos++;
}

void connor_state::flash(bool ok)
{
	(ok ? m_led_ok : m_led_bad) = 1;
	m_lamp_timer->adjust(attotime::from_msec(1600));
}

TIMER_CALLBACK_MEMBER(connor_state::lamps_off)
{
	m_led_ok = 0;
	m_led_bad = 0;
}

void connor_state::draw_text(bitmap_rgb32 &bitmap, int x, int y, std::string_view text, rgb_t fg, int scale)
{
	for (char ch : text)
	{
		int c = (unsigned char)ch;
		if (c >= 'a' && c <= 'z') c -= 32;
		if (c < 0x20 || c > 0x5f) c = '?';
		for (int row = 0; row < 7; row++)
			for (int col = 0; col < 5; col++)
				if (BIT(s_font5x7[c - 0x20][row], 4 - col))
					for (int dy = 0; dy < scale; dy++)
						for (int dx = 0; dx < scale; dx++)
						{
							int const px = x + col * scale + dx, py = y + row * scale + dy;
							if (bitmap.cliprect().contains(px, py))
								bitmap.pix(py, px) = fg;
						}
		x += 6 * scale;
	}
}

void connor_state::draw_video(bitmap_rgb32 &bitmap, const rectangle &area)
{
	bitmap.fill(rgb_t(0, 0, 0), area);
	if (!m_vid->exists())
	{
		draw_text(bitmap, area.left() + 16, area.top() + area.height() / 2 - 10, "NO VIDEO FILE", rgb_t(90, 90, 120), 2);
		draw_text(bitmap, area.left() + 16, area.top() + area.height() / 2 + 10, "AUDIO: -CASS TAPE.WAV", rgb_t(90, 90, 120), 1);
		return;
	}
	bitmap_argb32 &frame = m_vid->get_frame();
	if (!frame.valid() || !frame.width() || !frame.height())
		return;
	for (int y = area.top(); y <= area.bottom(); y++)
	{
		int const sy = (y - area.top()) * frame.height() / area.height();
		for (int x = area.left(); x <= area.right(); x++)
		{
			int const sx = (x - area.left()) * frame.width() / area.width();
			bitmap.pix(y, x) = frame.pix(sy, sx) & 0x00ffffff;
		}
	}
}

void connor_state::connor_common(machine_config &config)
{
	SCREEN(config, m_screen);
	m_screen->set_refresh_hz(30);
	m_screen->set_vblank_time(ATTOSECONDS_IN_USEC(0));

	CASSETTE(config, m_cass);
	m_cass->set_default_state(CASSETTE_PLAY | CASSETTE_MOTOR_ENABLED | CASSETTE_SPEAKER_ENABLED);
	m_cass->add_route(ALL_OUTPUTS, "mono", 0.8);

	IMAGE_AVIVIDEO(config, m_vid);

	SPEAKER(config, "mono").front_center();
	BEEP(config, m_beep, 1000).add_route(ALL_OUTPUTS, "mono", 0.25);
}


/***************************************************************************
    VideoSmarts
***************************************************************************/

class vsmarts_state : public connor_state
{
public:
	vsmarts_state(const machine_config &mconfig, device_type type, const char *tag) :
		connor_state(mconfig, type, tag),
		m_buttons(*this, "BUTTONS"),
		m_hint(*this, "hint%u", 0U),
		m_power(*this, "power")
	{ }

	void vsmarts(machine_config &config) ATTR_COLD;

protected:
	virtual void machine_start() override ATTR_COLD;

private:
	virtual void on_code(const connor_code &c) override;
	virtual void on_timeout() override;
	virtual void poll_inputs() override;
	u32 screen_update(screen_device &screen, bitmap_rgb32 &bitmap, const rectangle &cliprect);

	required_ioport m_buttons;
	output_finder<4> m_hint;
	output_finder<> m_power;
	int m_answer = -1;
	u8 m_prev_buttons = 0;
};

void vsmarts_state::machine_start()
{
	connor_state::machine_start();
	m_power = 1;
	save_item(NAME(m_answer));
	save_item(NAME(m_prev_buttons));
}

void vsmarts_state::on_code(const connor_code &c)
{
	if (c.sys != connor_code::sys_t::VS)
		return;
	if (c.demo)
	{
		m_status = "TUTORIAL DEMO";
		return;
	}
	m_answer = c.answer;
	m_pending = true;
	m_deadline = machine().time() + attotime::from_msec(5400);
	m_status = util::string_format("ANSWER NOW%s", show_answers() ? util::string_format("  (%c/%d)", "ABCD"[m_answer], m_answer + 1) : std::string());
	for (int i = 0; i < 4; i++)
		m_hint[i] = (show_answers() && i == m_answer) ? 1 : 0;
}

void vsmarts_state::on_timeout()
{
	m_status = util::string_format("TIME UP - ANSWER %c", "ABCD"[m_answer & 3]);
	for (auto &h : m_hint) h = 0;
}

void vsmarts_state::poll_inputs()
{
	u8 const b = m_buttons->read() & 0x0f;
	u8 const pressed = b & ~m_prev_buttons;
	m_prev_buttons = b;
	if (!pressed)
		return;
	int const btn = (pressed & 1) ? 0 : (pressed & 2) ? 1 : (pressed & 4) ? 2 : 3;
	play_sfx(SFX_KEY);
	if (!m_pending)
		return;
	m_pending = false;
	for (auto &h : m_hint) h = 0;
	if (btn == m_answer)
	{
		m_score += 10; m_ok++;
		m_status = "RIGHT!";
		play_sfx(SFX_OK);
		flash(true);
	}
	else
	{
		m_bad++;
		m_status = util::string_format("WRONG - ANSWER %c", "ABCD"[m_answer & 3]);
		play_sfx(SFX_BAD);
		flash(false);
	}
}

u32 vsmarts_state::screen_update(screen_device &screen, bitmap_rgb32 &bitmap, const rectangle &cliprect)
{
	draw_video(bitmap, rectangle(0, 319, 0, 239));
	bitmap.fill(rgb_t(16, 14, 22), rectangle(0, 319, 240, 255));
	draw_text(bitmap, 4, 244, m_status, rgb_t(255, 207, 63), 1);
	draw_text(bitmap, 220, 244, util::string_format("SCORE %4d", m_score), rgb_t(200, 255, 200), 1);
	return 0;
}

static INPUT_PORTS_START( vsmarts )
	PORT_START("BUTTONS")
	PORT_BIT( 0x01, IP_ACTIVE_HIGH, IPT_BUTTON1 ) PORT_NAME("1 / A / True")  PORT_CODE(KEYCODE_1) PORT_CODE(KEYCODE_A)
	PORT_BIT( 0x02, IP_ACTIVE_HIGH, IPT_BUTTON2 ) PORT_NAME("2 / B / False") PORT_CODE(KEYCODE_2) PORT_CODE(KEYCODE_B)
	PORT_BIT( 0x04, IP_ACTIVE_HIGH, IPT_BUTTON3 ) PORT_NAME("3 / C / Yes")   PORT_CODE(KEYCODE_3) PORT_CODE(KEYCODE_C)
	PORT_BIT( 0x08, IP_ACTIVE_HIGH, IPT_BUTTON4 ) PORT_NAME("4 / D / No")    PORT_CODE(KEYCODE_4) PORT_CODE(KEYCODE_D)
	PORT_BIT( 0xf0, IP_ACTIVE_HIGH, IPT_UNUSED )

	PORT_START("CONFIG")
	PORT_CONFNAME( 0x01, 0x00, "Show correct answer" )
	PORT_CONFSETTING(    0x00, DEF_STR( No ) )
	PORT_CONFSETTING(    0x01, DEF_STR( Yes ) )
INPUT_PORTS_END

void vsmarts_state::vsmarts(machine_config &config)
{
	connor_common(config);
	m_screen->set_size(320, 256);
	m_screen->set_visarea_full();
	m_screen->set_screen_update(FUNC(vsmarts_state::screen_update));
	config.set_default_layout(layout_vsmarts);
}


/***************************************************************************
    ComputerSmarts
***************************************************************************/

class compsmrt_state : public connor_state
{
public:
	compsmrt_state(const machine_config &mconfig, device_type type, const char *tag) :
		connor_state(mconfig, type, tag),
		m_keys(*this, "KEY%u", 0U)
	{ }

	void compsmrt(machine_config &config) ATTR_COLD;

protected:
	virtual void machine_start() override ATTR_COLD;
	virtual void machine_reset() override ATTR_COLD;

private:
	enum class mode_t { IDLE, KEY, KEY_ENTER, WORD, LCDGAME };

	virtual void on_code(const connor_code &c) override;
	virtual void on_timeout() override;
	virtual void poll_inputs() override;
	void key_pressed(const std::string &k);
	void lcd(std::string_view s) { m_lcd = std::string(s); }
	u32 screen_update(screen_device &screen, bitmap_rgb32 &bitmap, const rectangle &cliprect);

	required_ioport_array<5> m_keys;
	u32 m_prev[5] = { 0, 0, 0, 0, 0 };
	mode_t m_mode = mode_t::IDLE;
	std::string m_expect, m_typed, m_lcd, m_got;
	int m_op = 0;
};

// key names per port bit (KEY0..KEY4, bits 0..n)
static const char *const s_keynames[5][13] =
{
	{ "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "BACK", nullptr, nullptr },
	{ "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "ENTER", nullptr, nullptr },
	{ "Z", "X", "C", "V", "B", "N", "M", ",", ".", "SPACE", "SELECT", "REPEAT", nullptr },
	{ "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", nullptr, nullptr, nullptr },
	{ "+", "-", "*", "/", "MUSIC", "PAUSE", nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr },
};

void compsmrt_state::machine_start()
{
	connor_state::machine_start();
	save_item(NAME(m_prev));
	save_item(NAME(m_op));
}

void compsmrt_state::machine_reset()
{
	connor_state::machine_reset();
	m_mode = mode_t::IDLE;
	lcd("TV SMART");
}

void compsmrt_state::on_code(const connor_code &c)
{
	if (c.sys != connor_code::sys_t::CS)
		return;
	m_typed.clear();
	m_got.clear();
	m_op = c.op;
	if (c.kind == connor_code::kind_t::STR)
	{
		if (c.mode == 49) { lcd(c.text); m_mode = mode_t::IDLE; return; }
		m_expect = c.text;
		m_mode = mode_t::WORD;
		m_pending = true;
		m_deadline = machine().time() + attotime::from_seconds(40);
		lcd(show_answers() ? ">" + m_expect : "");
		m_status = "TYPE THE WORD + ENTER";
		return;
	}
	if ((c.op == 1 || c.op == 3) && c.data == 63)
	{
		if (c.op == 3) { lcd(util::string_format("SCORE %d", m_score)); m_mode = mode_t::IDLE; }
		else { lcd("LOOK AT THE LCD"); m_mode = mode_t::LCDGAME; m_pending = true; m_deadline = machine().time() + attotime::from_seconds(17); }
		return;
	}
	m_expect = c.key;
	m_mode = (c.op == 4 || c.op == 6) ? mode_t::KEY_ENTER : mode_t::KEY;
	m_pending = true;
	m_deadline = machine().time() + attotime::from_msec((c.op == 4 || c.op == 6) ? 9000 : 2900);
	if (c.op == 3) lcd("PRESS " + m_expect);
	else lcd(show_answers() && !m_expect.empty() ? ">" + m_expect : "");
	m_status = m_expect.empty() ? util::string_format("OP %d DATA %d", c.op, c.data) : "PRESS THE KEY";
}

void compsmrt_state::on_timeout()
{
	lcd("TIME UP " + m_expect);
	m_mode = mode_t::IDLE;
}

void compsmrt_state::key_pressed(const std::string &k)
{
	play_sfx(SFX_KEY);
	if (k == "SELECT" || k == "MUSIC") return;
	if (k == "PAUSE") { m_cass->change_state(m_cass->is_playing() ? CASSETTE_STOPPED : CASSETTE_PLAY, CASSETTE_MASK_UISTATE); return; }
	if (!m_pending) { lcd(k); return; }

	auto result = [this] (bool ok, int points) {
		m_pending = false;
		m_mode = mode_t::IDLE;
		if (ok) { m_score += points; m_ok++; lcd("RIGHT!"); play_sfx(SFX_OK); flash(true); }
		else { m_bad++; lcd("TRY AGAIN " + m_expect); play_sfx(SFX_BAD); flash(false); }
	};

	switch (m_mode)
	{
	case mode_t::WORD:
		if (k == "ENTER") { result(m_typed == m_expect, 10); return; }
		if (k == "BACK") { if (!m_typed.empty()) m_typed.pop_back(); }
		else if (k == "SPACE") m_typed += ' ';
		else if (k.size() == 1) m_typed += k;
		lcd(m_typed);
		break;
	case mode_t::KEY_ENTER:
		if (k == "ENTER" && !m_got.empty()) { result(m_expect.empty() || m_got == m_expect, 10); return; }
		if (k != "ENTER" && k != "BACK") { m_got = k; lcd(k); }
		break;
	case mode_t::KEY:
		result(m_expect.empty() || k == m_expect, m_op == 3 ? 1 : 2);
		break;
	case mode_t::LCDGAME:
		if (k == "ENTER") { m_score += 2; lcd("NEXT WORD"); }
		break;
	default:
		break;
	}
}

void compsmrt_state::poll_inputs()
{
	for (int r = 0; r < 5; r++)
	{
		u32 const v = m_keys[r]->read();
		u32 const p = v & ~m_prev[r];
		m_prev[r] = v;
		for (int b = 0; b < 13 && p; b++)
			if (BIT(p, b) && s_keynames[r][b])
				key_pressed(s_keynames[r][b]);
	}
}

u32 compsmrt_state::screen_update(screen_device &screen, bitmap_rgb32 &bitmap, const rectangle &cliprect)
{
	draw_video(bitmap, rectangle(0, 319, 0, 239));
	// LCD panel
	bitmap.fill(rgb_t(226, 219, 204), rectangle(0, 319, 240, 287));
	bitmap.fill(rgb_t(42, 42, 42), rectangle(26, 293, 245, 272));
	bitmap.fill(rgb_t(170, 182, 156), rectangle(30, 289, 248, 269));
	std::string s = m_lcd;
	if (s.size() > 16) s = s.substr(s.size() - 16);
	for (int i = 0; i < 16; i++)
		bitmap.fill(rgb_t(160, 172, 146), rectangle(33 + i * 16, 33 + i * 16 + 13, 251, 266));
	for (size_t i = 0; i < s.size(); i++)
		draw_text(bitmap, 34 + int(i) * 16, 252, std::string(1, s[i]), rgb_t(29, 35, 24), 2);
	draw_text(bitmap, 4, 277, m_status, rgb_t(90, 70, 40), 1);
	draw_text(bitmap, 232, 277, util::string_format("SCORE %4d", m_score), rgb_t(150, 30, 30), 1);
	return 0;
}

static INPUT_PORTS_START( compsmrt )
	PORT_START("KEY0")
	PORT_BIT( 0x0001, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_Q) PORT_CHAR('Q')
	PORT_BIT( 0x0002, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_W) PORT_CHAR('W')
	PORT_BIT( 0x0004, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_E) PORT_CHAR('E')
	PORT_BIT( 0x0008, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_R) PORT_CHAR('R')
	PORT_BIT( 0x0010, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_T) PORT_CHAR('T')
	PORT_BIT( 0x0020, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_Y) PORT_CHAR('Y')
	PORT_BIT( 0x0040, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_U) PORT_CHAR('U')
	PORT_BIT( 0x0080, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_I) PORT_CHAR('I')
	PORT_BIT( 0x0100, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_O) PORT_CHAR('O')
	PORT_BIT( 0x0200, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_P) PORT_CHAR('P')
	PORT_BIT( 0x0400, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_BACKSPACE) PORT_CHAR(8) PORT_NAME("Back Space")
	PORT_BIT( 0xf800, IP_ACTIVE_HIGH, IPT_UNUSED )

	PORT_START("KEY1")
	PORT_BIT( 0x0001, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_A) PORT_CHAR('A')
	PORT_BIT( 0x0002, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_S) PORT_CHAR('S')
	PORT_BIT( 0x0004, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_D) PORT_CHAR('D')
	PORT_BIT( 0x0008, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_F) PORT_CHAR('F')
	PORT_BIT( 0x0010, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_G) PORT_CHAR('G')
	PORT_BIT( 0x0020, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_H) PORT_CHAR('H')
	PORT_BIT( 0x0040, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_J) PORT_CHAR('J')
	PORT_BIT( 0x0080, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_K) PORT_CHAR('K')
	PORT_BIT( 0x0100, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_L) PORT_CHAR('L')
	PORT_BIT( 0x0200, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_COLON) PORT_CHAR(';')
	PORT_BIT( 0x0400, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_ENTER) PORT_CHAR(13) PORT_NAME("Enter / =")
	PORT_BIT( 0xf800, IP_ACTIVE_HIGH, IPT_UNUSED )

	PORT_START("KEY2")
	PORT_BIT( 0x0001, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_Z) PORT_CHAR('Z')
	PORT_BIT( 0x0002, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_X) PORT_CHAR('X')
	PORT_BIT( 0x0004, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_C) PORT_CHAR('C')
	PORT_BIT( 0x0008, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_V) PORT_CHAR('V')
	PORT_BIT( 0x0010, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_B) PORT_CHAR('B')
	PORT_BIT( 0x0020, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_N) PORT_CHAR('N')
	PORT_BIT( 0x0040, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_M) PORT_CHAR('M')
	PORT_BIT( 0x0080, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_COMMA) PORT_CHAR(',')
	PORT_BIT( 0x0100, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_STOP) PORT_CHAR('.')
	PORT_BIT( 0x0200, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_SPACE) PORT_CHAR(' ')
	PORT_BIT( 0x0400, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_F2) PORT_NAME("Play Select")
	PORT_BIT( 0x0800, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_F3) PORT_NAME("Repeat")
	PORT_BIT( 0xf000, IP_ACTIVE_HIGH, IPT_UNUSED )

	PORT_START("KEY3")
	PORT_BIT( 0x0001, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_0) PORT_CODE(KEYCODE_0_PAD) PORT_CHAR('0')
	PORT_BIT( 0x0002, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_1) PORT_CODE(KEYCODE_1_PAD) PORT_CHAR('1')
	PORT_BIT( 0x0004, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_2) PORT_CODE(KEYCODE_2_PAD) PORT_CHAR('2')
	PORT_BIT( 0x0008, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_3) PORT_CODE(KEYCODE_3_PAD) PORT_CHAR('3')
	PORT_BIT( 0x0010, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_4) PORT_CODE(KEYCODE_4_PAD) PORT_CHAR('4')
	PORT_BIT( 0x0020, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_5) PORT_CODE(KEYCODE_5_PAD) PORT_CHAR('5')
	PORT_BIT( 0x0040, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_6) PORT_CODE(KEYCODE_6_PAD) PORT_CHAR('6')
	PORT_BIT( 0x0080, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_7) PORT_CODE(KEYCODE_7_PAD) PORT_CHAR('7')
	PORT_BIT( 0x0100, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_8) PORT_CODE(KEYCODE_8_PAD) PORT_CHAR('8')
	PORT_BIT( 0x0200, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_9) PORT_CODE(KEYCODE_9_PAD) PORT_CHAR('9')
	PORT_BIT( 0xfc00, IP_ACTIVE_HIGH, IPT_UNUSED )

	PORT_START("KEY4")
	PORT_BIT( 0x0001, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_PLUS_PAD) PORT_CHAR('+')
	PORT_BIT( 0x0002, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_MINUS_PAD) PORT_CODE(KEYCODE_MINUS) PORT_CHAR('-')
	PORT_BIT( 0x0004, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_ASTERISK) PORT_NAME("x")
	PORT_BIT( 0x0008, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_SLASH_PAD) PORT_CODE(KEYCODE_SLASH) PORT_NAME("/ (divide)")
	PORT_BIT( 0x0010, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_F5) PORT_NAME("Music")
	PORT_BIT( 0x0020, IP_ACTIVE_HIGH, IPT_KEYBOARD ) PORT_CODE(KEYCODE_F4) PORT_NAME("Pause tape")
	PORT_BIT( 0xffc0, IP_ACTIVE_HIGH, IPT_UNUSED )

	PORT_START("CONFIG")
	PORT_CONFNAME( 0x01, 0x00, "Show correct answer" )
	PORT_CONFSETTING(    0x00, DEF_STR( No ) )
	PORT_CONFSETTING(    0x01, DEF_STR( Yes ) )
INPUT_PORTS_END

void compsmrt_state::compsmrt(machine_config &config)
{
	connor_common(config);
	m_screen->set_size(320, 288);
	m_screen->set_visarea_full();
	m_screen->set_screen_update(FUNC(compsmrt_state::screen_update));
	config.set_default_layout(layout_compsmrt);
}


/***************************************************************************
    ROM definitions (no firmware dumped - HLE)
***************************************************************************/

ROM_START( vsmarts )
ROM_END

ROM_START( compsmrt )
ROM_END

} // anonymous namespace


//    YEAR  NAME      PARENT  COMPAT  MACHINE   INPUT     CLASS           INIT        COMPANY                    FULLNAME                         FLAGS
CONS( 1986, vsmarts,  0,      0,      vsmarts,  vsmarts,  vsmarts_state,  empty_init, "Connor Toy Corporation", "VideoSmarts (HLE)",             MACHINE_IMPERFECT_SOUND | MACHINE_SUPPORTS_SAVE )
CONS( 1987, compsmrt, 0,      0,      compsmrt, compsmrt, compsmrt_state, empty_init, "Connor Toy Corporation", "ComputerSmarts (HLE, TV SMART)", MACHINE_IMPERFECT_SOUND | MACHINE_SUPPORTS_SAVE )
