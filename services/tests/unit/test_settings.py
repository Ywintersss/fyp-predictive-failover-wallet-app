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
    assert (loaded.account_url, loaded.notification_url, loaded.reader_password) == (None, None, None)
    assert loaded.writer_password == "writer-secret-value"


def test_service_settings_port() -> None:
    assert settings.load_service_settings({**SERVICE_ENV, "WALLET_PORT": "8002"}).port == 8002


def test_service_passwords_and_urls_are_optional_until_required() -> None:
    # Least privilege: each command requires only what it uses (CC-106, item 1).
    loaded = settings.load_service_settings({"WALLET_POOL_HOST": "localhost", "WALLET_POOL_PORT": "6432"})
    assert (loaded.writer_password, loaded.reader_password, loaded.account_url, loaded.notification_url) == (None,) * 4


@pytest.mark.parametrize(
    "variable", ["WALLET_ACCOUNT_URL", "WALLET_NOTIFICATION_URL", "WALLET_WRITER_PASSWORD", "WALLET_READER_PASSWORD"]
)
def test_a_required_variable_is_named_when_missing(variable: str) -> None:
    env = {k: v for k, v in SERVICE_ENV.items() if k != variable}
    with pytest.raises(settings.SettingsError, match=variable):
        settings.load_service_settings(env, require={variable})


def test_required_values_are_read() -> None:
    env = {**SERVICE_ENV, "WALLET_ACCOUNT_URL": "http://a.test", "WALLET_NOTIFICATION_URL": "http://n.test",
           "WALLET_READER_PASSWORD": "reader-secret-value"}
    loaded = settings.load_service_settings(env, require=set(env) - {"WALLET_POOL_HOST", "WALLET_POOL_PORT"})
    assert (loaded.account_url, loaded.notification_url) == ("http://a.test", "http://n.test")
    assert loaded.reader_password == "reader-secret-value"


def test_requiring_an_unknown_variable_is_a_programming_error() -> None:
    with pytest.raises(ValueError, match="WALLET_NOPE"):
        settings.load_service_settings(SERVICE_ENV, require={"WALLET_NOPE"})


def test_need_returns_the_value_or_names_the_variable() -> None:
    assert settings.need("x", "WALLET_WRITER_PASSWORD") == "x"
    with pytest.raises(settings.SettingsError, match="WALLET_WRITER_PASSWORD"):
        settings.need(None, "WALLET_WRITER_PASSWORD")


def test_repr_hides_passwords() -> None:
    assert "secret" not in repr(settings.load_init_settings(INIT_ENV))
    assert "secret" not in repr(settings.load_service_settings({**SERVICE_ENV, "WALLET_READER_PASSWORD": "reader-secret"}))


RESET_ENV = {
    "WALLET_INIT_HOST": "localhost",
    "WALLET_INIT_PORT": "5000",
    "WALLET_SUPERUSER_PASSWORD": "su-secret-value",
    "WALLET_OWNER_PASSWORD": "owner-secret-value",
    "WALLET_RESET_REPLICAS": "2",
}


def test_reset_settings_read_from_env_with_default_timeout() -> None:
    loaded = settings.load_reset_settings(RESET_ENV)
    assert (loaded.host, loaded.port, loaded.replicas, loaded.timeout_s) == ("localhost", 5000, 2, 60)
    assert loaded.owner_password == "owner-secret-value"
    assert "secret" not in repr(loaded)


def test_reset_settings_never_need_writer_or_reader_passwords() -> None:
    # Least privilege: the reset reads only the superuser and owner passwords (brief 4.2, item 2).
    assert not {"WALLET_WRITER_PASSWORD", "WALLET_READER_PASSWORD"} & set(RESET_ENV)
    settings.load_reset_settings(RESET_ENV)


@pytest.mark.parametrize("missing", sorted(RESET_ENV))
def test_reset_settings_name_the_missing_variable(missing: str) -> None:
    env = {k: v for k, v in RESET_ENV.items() if k != missing}
    with pytest.raises(settings.SettingsError, match=missing):
        settings.load_reset_settings(env)


@pytest.mark.parametrize("value", ["-1", "two", "1.5", " 2", "２"])
def test_reset_replicas_must_be_a_non_negative_integer(value: str) -> None:
    with pytest.raises(settings.SettingsError) as caught:
        settings.load_reset_settings({**RESET_ENV, "WALLET_RESET_REPLICAS": value})
    assert "WALLET_RESET_REPLICAS" in str(caught.value) and value not in str(caught.value)


def test_reset_replicas_may_be_zero_and_timeout_may_be_set() -> None:
    loaded = settings.load_reset_settings({**RESET_ENV, "WALLET_RESET_REPLICAS": "0", "WALLET_RESET_TIMEOUT_S": "5"})
    assert (loaded.replicas, loaded.timeout_s) == (0, 5)


@pytest.mark.parametrize("value", ["0", "-5", "soon"])
def test_reset_timeout_must_be_a_positive_integer(value: str) -> None:
    with pytest.raises(settings.SettingsError, match="WALLET_RESET_TIMEOUT_S"):
        settings.load_reset_settings({**RESET_ENV, "WALLET_RESET_TIMEOUT_S": value})
