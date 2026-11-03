import pytest

from wallet_services import settings

INIT_ENV = {
    "WALLET_INIT_HOST": "localhost",
    "WALLET_INIT_PORT": "5000",
    "WALLET_SUPERUSER_PASSWORD": "su-secret-value",
    "WALLET_OWNER_PASSWORD": "owner-secret-value",
    "WALLET_WRITER_PASSWORD": "writer-secret-value",
    "WALLET_READER_PASSWORD": "reader-secret-value",
}
SERVICE_ENV = {
    "WALLET_POOL_HOST": "localhost",
    "WALLET_POOL_PORT": "6432",
    "WALLET_WRITER_PASSWORD": "writer-secret-value",
}


def test_init_settings_read_from_env() -> None:
    loaded = settings.load_init_settings(INIT_ENV)
    assert loaded.host == "localhost"
    assert loaded.port == 5000
    assert loaded.passwords["wallet_writer"] == "writer-secret-value"
    assert set(loaded.passwords) == {"wallet_owner", "wallet_writer", "wallet_reader"}


@pytest.mark.parametrize("missing", sorted(INIT_ENV))
def test_init_settings_name_the_missing_variable(missing: str) -> None:
    env = {k: v for k, v in INIT_ENV.items() if k != missing}
    with pytest.raises(settings.SettingsError) as caught:
        settings.load_init_settings(env)
    assert missing in str(caught.value)
    assert not any(secret in str(caught.value) for secret in INIT_ENV.values() if "secret" in secret)


def test_empty_value_counts_as_missing() -> None:
    with pytest.raises(settings.SettingsError, match="WALLET_OWNER_PASSWORD"):
        settings.load_init_settings({**INIT_ENV, "WALLET_OWNER_PASSWORD": ""})


def test_bad_port_names_variable_not_value() -> None:
    with pytest.raises(settings.SettingsError) as caught:
        settings.load_init_settings({**INIT_ENV, "WALLET_INIT_PORT": "secret-ish-nonsense"})
    assert "WALLET_INIT_PORT" in str(caught.value)
    assert "secret-ish-nonsense" not in str(caught.value)


def test_service_settings_defaults() -> None:
    loaded = settings.load_service_settings(SERVICE_ENV)
    assert (loaded.pool_host, loaded.pool_port, loaded.port) == ("localhost", 6432, 8000)
    assert loaded.account_url is None


def test_service_settings_port_and_account_url() -> None:
    loaded = settings.load_service_settings({**SERVICE_ENV, "WALLET_PORT": "8002"}, need_account_url=False)
    assert loaded.port == 8002


def test_transaction_service_requires_account_url() -> None:
    with pytest.raises(settings.SettingsError, match="WALLET_ACCOUNT_URL"):
        settings.load_service_settings(SERVICE_ENV, need_account_url=True)
    loaded = settings.load_service_settings({**SERVICE_ENV, "WALLET_ACCOUNT_URL": "http://localhost:8001"}, need_account_url=True)
    assert loaded.account_url == "http://localhost:8001"


def test_repr_hides_passwords() -> None:
    assert "secret" not in repr(settings.load_init_settings(INIT_ENV))
    assert "secret" not in repr(settings.load_service_settings(SERVICE_ENV))
