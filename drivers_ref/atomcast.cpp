// license:BSD-3-Clause
// copyright-holders:Luis (fan reconstruction)
/***************************************************************************

    Atomic Castle (Laser Games / Stern, 1984) - FAN RECONSTRUCTION DEMO

    Driver de referencia para la placa "AC-1" reconstruida.  El juego real
    nunca se volco: esta romset es un placeholder jugable escrito desde cero
    (codigo 8088 + graficos originales) para correr sobre el laserdisc fanmade.

    Hardware segun las entrevistas (Bill Zettler, parte 2):
      - Mainboard con Intel 8088 (diseno de Ken Kryda), programado directo,
        SIN sistema operativo
      - UN solo reproductor de laserdisc (se penso en dos, quedo uno)
      - Las esferas estan grabadas en el disco; el overlay generado por
        computadora las tapa cuando se les acierta, hasta que salen de pantalla
      - Vidas = 5 puntas de una estrella
      - "AtomiCalc" al final de cada nivel, "Insert Coin of the Realm"
      - Efectos de sonido disenados con herramientas de PC

    Lo que NO dicen las entrevistas y aqui se supone (marcado como supuesto):
      - Reproductor Pioneer LD-V1000 por interfaz paralela de 8 bits
      - Overlay de tiles 32x32 (8x8, 4bpp) + 16 sprites 16x16 con zoom x2
      - Decodificador del codigo VBI (lineas 17/18) a numero de cuadro binario
      - AY-3-8910 a 1.789772 MHz para los efectos
      - CPU a 4.772727 MHz (14.31818 MHz / 3), IRQ de VBLANK con vector 20h

    Mapa de memoria (20 bits)
      00000-01FFF  RAM de trabajo 8K (IVT en 00080h)
      20000-203FF  tilemap del overlay (codigo de tile)
      20400-2043F  RAM de sprites: Y, X, codigo, atributo (b7 activo, b6 x2, b1 flipY, b0 flipX)
      F8000-FFFFF  programa 32K (4 x 2764), reset en FFFF0h

    Puertos E/S
      00 R  IN0  (activo bajo) b0 arriba b1 abajo b2 izq b3 der b4 disparo b5 start b6 moneda b7 servicio
      01 R  DSW1
      02 R  SYS  b0 VBLANK, b1 cuadro VBI valido (LD listo)
      10 R  estado LD-V1000      10 W  comando LD-V1000
      12 R  cuadro bajo (latch)  13 R  cuadro alto
      20 W  AY direccion         21 W  AY dato
      30 W  control: b0 overlay, b1 banco de paleta, b2 contador de monedas, b3 video LD
      31 W  acuse de IRQ         3F W  watchdog

    Estado: NO COMPILADO contra un arbol de MAME (referencia).  El emulador
    HTML de prueba implementa exactamente este mismo mapa.

***************************************************************************/

#include "emu.h"

#include "cpu/i86/i86.h"
#include "machine/ldv1000.h"
#include "machine/watchdog.h"
#include "sound/ay8910.h"

#include "emupal.h"
#include "screen.h"
#include "speaker.h"
#include "tilemap.h"


namespace {

class atomcast_state : public driver_device
{
public:
	atomcast_state(const machine_config &mconfig, device_type type, const char *tag) :
		driver_device(mconfig, type, tag),
		m_maincpu(*this, "maincpu"),
		m_laserdisc(*this, "laserdisc"),
		m_screen(*this, "screen"),
		m_gfxdecode(*this, "gfxdecode"),
		m_palette(*this, "palette"),
		m_videoram(*this, "videoram"),
		m_spriteram(*this, "spriteram")
	{ }

	void atomcast(machine_config &config) ATTR_COLD;

protected:
	virtual void machine_start() override ATTR_COLD;
	virtual void machine_reset() override ATTR_COLD;
	virtual void video_start() override ATTR_COLD;

private:
	required_device<i8088_cpu_device> m_maincpu;
	required_device<pioneer_ldv1000_device> m_laserdisc;
	required_device<screen_device> m_screen;
	required_device<gfxdecode_device> m_gfxdecode;
	required_device<palette_device> m_palette;
	required_shared_ptr<uint8_t> m_videoram;
	required_shared_ptr<uint8_t> m_spriteram;

	tilemap_t *m_tilemap = nullptr;
	uint8_t m_ctrl = 0;
	uint16_t m_frame_latch = 0;

	void main_map(address_map &map) ATTR_COLD;
	void io_map(address_map &map) ATTR_COLD;

	void palette_init(palette_device &palette) const ATTR_COLD;
	TILE_GET_INFO_MEMBER(get_tile_info);
	uint32_t screen_update(screen_device &screen, bitmap_ind16 &bitmap, const rectangle &cliprect);
	INTERRUPT_GEN_MEMBER(vblank_irq);
	IRQ_CALLBACK_MEMBER(irq_ack);

	void videoram_w(offs_t offset, uint8_t data);
	uint8_t sys_r();
	uint8_t ld_status_r();
	void ld_data_w(uint8_t data);
	uint8_t frame_lo_r();
	uint8_t frame_hi_r();
	void ctrl_w(uint8_t data);
	void irq_ack_w(uint8_t data);
};


/*************************************
 *  Video
 *************************************/

void atomcast_state::palette_init(palette_device &palette) const
{
	const uint8_t *color_prom = memregion("proms")->base();

	for (int i = 0; i < 32; i++)
	{
		const uint8_t d = color_prom[i];
		const int r = pal3bit(d >> 5);
		const int g = pal3bit(d >> 2);
		const int b = pal2bit(d >> 0);
		// el pen 0 de cada banco deja ver el video del laserdisc
		palette.set_pen_color(i, rgb_t((i & 15) ? 0xff : 0x00, r, g, b));
	}
}

TILE_GET_INFO_MEMBER(atomcast_state::get_tile_info)
{
	tileinfo.set(0, m_videoram[tile_index], 0, 0);
}

void atomcast_state::video_start()
{
	m_tilemap = &machine().tilemap().create(*m_gfxdecode, tilemap_get_info_delegate(*this, FUNC(atomcast_state::get_tile_info)), TILEMAP_SCAN_ROWS, 8, 8, 32, 32);
	m_tilemap->set_transparent_pen(0);
}

void atomcast_state::videoram_w(offs_t offset, uint8_t data)
{
	m_videoram[offset] = data;
	m_tilemap->mark_tile_dirty(offset);
}

uint32_t atomcast_state::screen_update(screen_device &screen, bitmap_ind16 &bitmap, const rectangle &cliprect)
{
	bitmap.fill(0, cliprect);
	if (!BIT(m_ctrl, 0))
		return 0;

	const int bank = BIT(m_ctrl, 1);
	m_tilemap->set_palette_offset(bank * 16);
	m_tilemap->draw(screen, bitmap, cliprect, 0, 0);

	// sprite 0 (la mira) queda arriba de todo
	for (int n = 15; n >= 0; n--)
	{
		const uint8_t *s = &m_spriteram[n * 4];
		const uint8_t attr = s[3];
		if (!BIT(attr, 7))
			continue;
		const int scale = BIT(attr, 6) ? 0x20000 : 0x10000;
		m_gfxdecode->gfx(1)->zoom_transpen(bitmap, cliprect, s[2] & 0x3f, bank,
				BIT(attr, 0), BIT(attr, 1), s[1], s[0], scale, scale, 0);
	}
	return 0;
}


/*************************************
 *  E/S
 *************************************/

uint8_t atomcast_state::sys_r()
{
	uint8_t data = 0xfc;
	if (m_screen->vblank())
		data |= 0x01;
	// cuadro VBI valido = el reproductor no esta buscando (imagen no silenciada)
	if (m_laserdisc->get_field_code(LASERDISC_CODE_LINE1718, true) != 0)
		data |= 0x02;
	return data;
}

uint8_t atomcast_state::ld_status_r()
{
	return m_laserdisc->status_r();
}

void atomcast_state::ld_data_w(uint8_t data)
{
	m_laserdisc->data_w(data);
}

uint8_t atomcast_state::frame_lo_r()
{
	// codigo Philips 0xF8xxxx con el cuadro en BCD -> binario (decodificador de la placa)
	const uint32_t code = m_laserdisc->get_field_code(LASERDISC_CODE_LINE1718, false);
	if ((code & 0xf00000) == 0xf00000)
	{
		uint32_t frame = 0;
		for (int shift = 16; shift >= 0; shift -= 4)
			frame = frame * 10 + ((code >> shift) & 0x0f);
		m_frame_latch = frame & 0xffff;
	}
	return m_frame_latch & 0xff;
}

uint8_t atomcast_state::frame_hi_r()
{
	return m_frame_latch >> 8;
}

void atomcast_state::ctrl_w(uint8_t data)
{
	machine().bookkeeping().coin_counter_w(0, BIT(data, 2));
	m_laserdisc->video_enable(BIT(data, 3));
	m_laserdisc->overlay_enable(BIT(data, 0));
	m_ctrl = data;
}

INTERRUPT_GEN_MEMBER(atomcast_state::vblank_irq)
{
	device.execute().set_input_line(0, ASSERT_LINE);
}

IRQ_CALLBACK_MEMBER(atomcast_state::irq_ack)
{
	return 0x20;    // vector fijo puesto en el bus por la placa
}

void atomcast_state::irq_ack_w(uint8_t data)
{
	m_maincpu->set_input_line(0, CLEAR_LINE);
}


/*************************************
 *  Mapas
 *************************************/

void atomcast_state::main_map(address_map &map)
{
	map(0x00000, 0x01fff).ram();
	map(0x20000, 0x203ff).ram().w(FUNC(atomcast_state::videoram_w)).share(m_videoram);
	map(0x20400, 0x2043f).ram().share(m_spriteram);
	map(0x20440, 0x207ff).ram();
	map(0xf8000, 0xfffff).rom().region("maincpu", 0);
}

void atomcast_state::io_map(address_map &map)
{
	map.global_mask(0xff);
	map(0x00, 0x00).portr("IN0");
	map(0x01, 0x01).portr("DSW1");
	map(0x02, 0x02).r(FUNC(atomcast_state::sys_r));
	map(0x10, 0x10).rw(FUNC(atomcast_state::ld_status_r), FUNC(atomcast_state::ld_data_w));
	map(0x12, 0x12).r(FUNC(atomcast_state::frame_lo_r));
	map(0x13, 0x13).r(FUNC(atomcast_state::frame_hi_r));
	map(0x20, 0x21).w("ay", FUNC(ay8910_device::address_data_w));
	map(0x30, 0x30).w(FUNC(atomcast_state::ctrl_w));
	map(0x31, 0x31).w(FUNC(atomcast_state::irq_ack_w));
	map(0x3f, 0x3f).w("watchdog", FUNC(watchdog_timer_device::reset_w));
}


/*************************************
 *  Entradas
 *************************************/

static INPUT_PORTS_START( atomcast )
	PORT_START("IN0")
	PORT_BIT( 0x01, IP_ACTIVE_LOW, IPT_JOYSTICK_UP )
	PORT_BIT( 0x02, IP_ACTIVE_LOW, IPT_JOYSTICK_DOWN )
	PORT_BIT( 0x04, IP_ACTIVE_LOW, IPT_JOYSTICK_LEFT )
	PORT_BIT( 0x08, IP_ACTIVE_LOW, IPT_JOYSTICK_RIGHT )
	PORT_BIT( 0x10, IP_ACTIVE_LOW, IPT_BUTTON1 )
	PORT_BIT( 0x20, IP_ACTIVE_LOW, IPT_START1 )
	PORT_BIT( 0x40, IP_ACTIVE_LOW, IPT_COIN1 )
	PORT_SERVICE( 0x80, IP_ACTIVE_LOW )

	PORT_START("DSW1")
	PORT_DIPNAME( 0x03, 0x03, DEF_STR( Lives ) )        PORT_DIPLOCATION("SW1:1,2")
	PORT_DIPSETTING(    0x02, "3" )
	PORT_DIPSETTING(    0x01, "4" )
	PORT_DIPSETTING(    0x03, "5 (star points)" )
	PORT_DIPSETTING(    0x00, "6" )
	PORT_DIPNAME( 0x0c, 0x0c, DEF_STR( Coinage ) )      PORT_DIPLOCATION("SW1:3,4")
	PORT_DIPSETTING(    0x04, DEF_STR( 2C_1C ) )
	PORT_DIPSETTING(    0x0c, DEF_STR( 1C_1C ) )
	PORT_DIPSETTING(    0x08, DEF_STR( 1C_2C ) )
	PORT_DIPSETTING(    0x00, DEF_STR( Free_Play ) )
	PORT_DIPNAME( 0x10, 0x10, DEF_STR( Difficulty ) )   PORT_DIPLOCATION("SW1:5")
	PORT_DIPSETTING(    0x10, DEF_STR( Normal ) )
	PORT_DIPSETTING(    0x00, DEF_STR( Hard ) )
	PORT_DIPNAME( 0x20, 0x20, DEF_STR( Demo_Sounds ) )  PORT_DIPLOCATION("SW1:6")
	PORT_DIPSETTING(    0x00, DEF_STR( Off ) )
	PORT_DIPSETTING(    0x20, DEF_STR( On ) )
	PORT_DIPNAME( 0x40, 0x40, "Surprise Reapers" )      PORT_DIPLOCATION("SW1:7")
	PORT_DIPSETTING(    0x00, DEF_STR( Off ) )
	PORT_DIPSETTING(    0x40, DEF_STR( On ) )
	PORT_DIPUNUSED_DIPLOC( 0x80, 0x80, "SW1:8" )
INPUT_PORTS_END


/*************************************
 *  Graficos
 *************************************/

static GFXDECODE_START( gfx_atomcast )
	GFXDECODE_ENTRY( "tiles",   0, gfx_8x8x4_packed_msb,   0, 2 )
	GFXDECODE_ENTRY( "sprites", 0, gfx_16x16x4_packed_msb, 0, 2 )
GFXDECODE_END


/*************************************
 *  Maquina
 *************************************/

void atomcast_state::machine_start()
{
	save_item(NAME(m_ctrl));
	save_item(NAME(m_frame_latch));
}

void atomcast_state::machine_reset()
{
	m_ctrl = 0;
	m_frame_latch = 0;
}

void atomcast_state::atomcast(machine_config &config)
{
	I8088(config, m_maincpu, 14.318181_MHz_XTAL / 3);
	m_maincpu->set_addrmap(AS_PROGRAM, &atomcast_state::main_map);
	m_maincpu->set_addrmap(AS_IO, &atomcast_state::io_map);
	m_maincpu->set_vblank_int("screen", FUNC(atomcast_state::vblank_irq));
	m_maincpu->set_irq_acknowledge_callback(FUNC(atomcast_state::irq_ack));

	WATCHDOG_TIMER(config, "watchdog").set_vblank_count("screen", 16);

	PIONEER_LDV1000(config, m_laserdisc, 0);
	m_laserdisc->set_overlay(256, 256, FUNC(atomcast_state::screen_update));
	m_laserdisc->set_overlay_palette(m_palette);
	m_laserdisc->add_route(0, "speaker", 1.0, 0);
	m_laserdisc->add_route(1, "speaker", 1.0, 1);
	m_laserdisc->add_ntsc_screen(config, "screen");

	GFXDECODE(config, m_gfxdecode, m_palette, gfx_atomcast);
	PALETTE(config, m_palette, FUNC(atomcast_state::palette_init), 32);

	SPEAKER(config, "speaker", 2).front();
	ay8910_device &ay(AY8910(config, "ay", 14.318181_MHz_XTAL / 8));
	ay.add_route(ALL_OUTPUTS, "speaker", 0.33, 0);
	ay.add_route(ALL_OUTPUTS, "speaker", 0.33, 1);
}


/*************************************
 *  ROMs
 *************************************/

ROM_START( atomcast )
	ROM_REGION( 0x8000, "maincpu", 0 )     // 8088: F8000-FFFFF
	ROM_LOAD( "ac-0.1a", 0x0000, 0x2000, CRC(e9763a0f) SHA1(94e39844eca3ef6b2959127089a3c04ba4686cf7) )
	ROM_LOAD( "ac-1.1b", 0x2000, 0x2000, CRC(4e20b41d) SHA1(e62bcabd7958165c8d029957da3fde18237a78b6) )
	ROM_LOAD( "ac-2.1c", 0x4000, 0x2000, CRC(2ca4f3f7) SHA1(1846fac38912c72e0f0e7cd4bd82d023be320820) )
	ROM_LOAD( "ac-3.1d", 0x6000, 0x2000, CRC(3055c129) SHA1(9dfc9fd1142b863688c454873bf61078ef18084d) )

	ROM_REGION( 0x2000, "tiles", 0 )
	ROM_LOAD( "ac-t.4h", 0x0000, 0x2000, CRC(c967672a) SHA1(031fa1d0c21fc041bffac84496ce512f8acaa23a) )

	ROM_REGION( 0x2000, "sprites", 0 )
	ROM_LOAD( "ac-s.4k", 0x0000, 0x2000, CRC(c128c3f1) SHA1(f00572e4fa9e261797f2755f10b87eabc7a606cd) )

	ROM_REGION( 0x20, "proms", 0 )
	ROM_LOAD( "ac-p.6f", 0x0000, 0x0020, CRC(477133a0) SHA1(89d36fa207812d51f5d20749ad9f7c55c490554c) )

	DISK_REGION( "laserdisc" )
	DISK_IMAGE_READONLY( "atomcast", 0, NO_DUMP )   // CHD del laserdisc fanmade (chdman createld)
ROM_END

} // anonymous namespace


GAME( 2026, atomcast, 0, atomcast, atomcast, atomcast_state, empty_init, ROT0, "Laser Games (fan reconstruction)", "Atomic Castle (fan reconstruction demo)", MACHINE_UNOFFICIAL | MACHINE_NOT_WORKING | MACHINE_IMPERFECT_SOUND )
