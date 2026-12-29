"""The email settings (D27): off unless everything is set. Nothing is really sent."""
from app import mail

FULL = {"MAIL_PROVIDER": "brevo", "MAIL_API_KEY": "test-key", "MAIL_FROM": "a@example.com", "PUBLIC_URL": "https://site.test/"}


def test_off_when_anything_is_missing():
    assert mail.settings_from_env({}) == (None, None)
    for name in FULL:
        assert mail.settings_from_env({**FULL, name: ""}) == (None, None)
    assert mail.settings_from_env({**FULL, "PUBLIC_URL": "http://site.test"}) == (None, None)


def test_each_provider_gets_its_own_request(monkeypatch):
    seen = []

    class Reply:
        def __enter__(self):
            return self

        def __exit__(self, *error):
            return False

    monkeypatch.setattr(mail.urllib.request, "urlopen", lambda request, timeout: seen.append(request) or Reply())
    for provider in ("brevo", "resend"):
        send, url = mail.settings_from_env({**FULL, "MAIL_PROVIDER": provider})
        send("b@example.com", "subject", "text")
    assert url == "https://site.test"
    assert seen[0].get_header("Api-key") == "test-key"
    assert seen[1].get_header("Authorization") == "Bearer test-key"
