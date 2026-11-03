import base64

import pytest

from wallet_services.dbinit import scram

RFC_7677_SALT = base64.b64decode("W22ZaJ0SNY7soEsUEjb6gQ==")
RFC_7677_VERIFIER = (
    "SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$"
    "WG5d8oPm3OtcPnkdi4Uo7BkeZkBFzpcXkuLmtbsT4qY=:wfPLwcE6nTWhTAmQ7tl2KeoiWGPlZqQxSrmfPwDl2dU="
)


def test_rfc_7677_example() -> None:
    assert scram.scram_verifier("pencil", RFC_7677_SALT, 4096) == RFC_7677_VERIFIER


def test_parse_round_trip() -> None:
    parsed = scram.parse_verifier(RFC_7677_VERIFIER)
    assert parsed is not None
    assert parsed.iterations == 4096
    assert parsed.salt == RFC_7677_SALT


@pytest.mark.parametrize(
    "stored",
    [None, "", "md5abcdef0123456789abcdef0123456789", "SCRAM-SHA-256$x:abc$def:ghi", "SCRAM-SHA-256$4096:@@$a:b"],
)
def test_parse_rejects_non_scram(stored: str | None) -> None:
    assert scram.parse_verifier(stored) is None


def test_matches_with_stored_salt_and_iterations() -> None:
    assert scram.verifier_matches(RFC_7677_VERIFIER, "pencil") is True
    assert scram.verifier_matches(RFC_7677_VERIFIER, "pencil2") is False


def test_matches_false_for_non_scram_stored_value() -> None:
    assert scram.verifier_matches(None, "pencil") is False
    assert scram.verifier_matches("md5abc", "pencil") is False


def test_new_verifier_uses_fresh_16_byte_salt_and_4096_iterations() -> None:
    first = scram.new_verifier("secret-pass")
    second = scram.new_verifier("secret-pass")
    assert first != second  # fresh salt each time
    parsed = scram.parse_verifier(first)
    assert parsed is not None
    assert parsed.iterations == 4096
    assert len(parsed.salt) == 16
    assert scram.verifier_matches(first, "secret-pass")


def test_verifier_pattern_accepts_generated_and_rfc_values() -> None:
    assert scram.is_valid_verifier(RFC_7677_VERIFIER)
    assert scram.is_valid_verifier(scram.new_verifier("x"))
    assert not scram.is_valid_verifier("SCRAM-SHA-256$4096:abc$def:ghi'; DROP ROLE x; --")


@pytest.mark.parametrize("password", ["", "café", "tab\there"])
def test_rejects_empty_or_non_printable_ascii_passwords(password: str) -> None:
    # PostgreSQL applies SASLprep, which only equals the identity for printable ASCII.
    with pytest.raises(ValueError):
        scram.scram_verifier(password, RFC_7677_SALT, 4096)


def test_error_never_contains_the_password() -> None:
    with pytest.raises(ValueError) as caught:
        scram.scram_verifier("café", RFC_7677_SALT, 4096)
    assert "caf" not in str(caught.value)
