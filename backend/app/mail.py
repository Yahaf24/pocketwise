"""Sending an email through an HTTPS email service (D27). Off until the team approves a service and sets:

  MAIL_PROVIDER  brevo or resend
  MAIL_API_KEY   secret, only in the host's settings, never in git
  MAIL_FROM      the sender address the service has verified
  PUBLIC_URL     the site's own address, e.g. https://example.up.railway.app

HTTPS and not SMTP, because hosts such as Railway block SMTP on their cheaper plans.
"""
import json
import os
import urllib.request


def _brevo(sender: str, to: str, subject: str, text: str):
    return ("https://api.brevo.com/v3/smtp/email", "api-key", "{key}",
            {"sender": {"name": "PocketWise", "email": sender}, "to": [{"email": to}], "subject": subject, "textContent": text})


def _resend(sender: str, to: str, subject: str, text: str):
    return ("https://api.resend.com/emails", "Authorization", "Bearer {key}",
            {"from": f"PocketWise <{sender}>", "to": [to], "subject": subject, "text": text})


PROVIDERS = {"brevo": _brevo, "resend": _resend}


def settings_from_env(env=os.environ) -> tuple:
    """(send, public_url), or (None, None) when anything is missing."""
    build = PROVIDERS.get(env.get("MAIL_PROVIDER", ""))
    key, sender = env.get("MAIL_API_KEY", ""), env.get("MAIL_FROM", "")
    url = env.get("PUBLIC_URL", "").rstrip("/")
    if not (build and key and sender and url.startswith("https://")):
        return None, None

    def send(to: str, subject: str, text: str) -> None:
        address, header, value, body = build(sender, to, subject, text)
        request = urllib.request.Request(address, data=json.dumps(body).encode(), method="POST", headers={
            header: value.format(key=key), "Content-Type": "application/json", "User-Agent": "PocketWise"})
        with urllib.request.urlopen(request, timeout=15):
            pass

    return send, url
