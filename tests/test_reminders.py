"""Reminder rules that need no database (backend/app/reminders.py, D15)."""
import pytest

from app.reminders import MAX_UNANSWERED, MESSAGES, allowed_endpoint, public_key


@pytest.mark.parametrize("url", [
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-db5p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/abc",
])
def test_browser_push_services_are_allowed(url):
    assert allowed_endpoint(url)


@pytest.mark.parametrize("url", [
    "http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/x", "https://evil.example/x",
    "https://fcm.googleapis.com.evil.example/x", "https://evilfcm.googleapis.com/x",
    "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", None, 5,
])
def test_other_addresses_are_refused(url):
    assert not allowed_endpoint(url)


def test_every_language_has_a_message_for_every_reminder():
    assert set(MESSAGES) == {"he", "ar", "en"}
    assert all(len(messages) == MAX_UNANSWERED for messages in MESSAGES.values())


def test_no_key_means_reminders_are_off(monkeypatch):
    monkeypatch.delenv("VAPID_PRIVATE_KEY", raising=False)
    assert public_key() is None
