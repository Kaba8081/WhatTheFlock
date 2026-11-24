from sheep_protocol import TICK_HZ

from sheep_server import settings


def test_config_loaded():
    assert settings.MAX_TICKS == settings.ROUND_S * TICK_HZ
    assert 2 <= settings.N_SHEEP <= 1024
    assert settings.WATCHDOG_S > 0