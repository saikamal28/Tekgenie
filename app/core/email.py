from email.message import EmailMessage
import smtplib
import ssl

from app.core.config import settings


def send_email(
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    """
    Send an email using the selected delivery mode.

    console: local development; prints the message and activation URL
             in the backend terminal. No email is delivered.
    gmail:   sends a real email through Gmail SMTP.
    """
    mode = settings.EMAIL_MODE.strip().lower()

    if mode == "console":
        print("\\n" + "=" * 68)
        print("TEKGENIE PROCTOR - DEVELOPMENT EMAIL (NOT ACTUALLY SENT)")
        print("=" * 68)
        print(f"To: {to_email}")
        print(f"Subject: {subject}")
        print("-" * 68)
        print(text_body)
        print("=" * 68 + "\\n")
        return

    if mode != "gmail":
        raise RuntimeError("EMAIL_MODE must be either 'console' or 'gmail'.")

    if not settings.SMTP_HOST:
        raise RuntimeError("SMTP_HOST is not configured.")
    if not settings.SMTP_USERNAME or not settings.SMTP_PASSWORD:
        raise RuntimeError("Gmail SMTP username/password are not configured.")

    from_email = settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{settings.SMTP_FROM_NAME} <{from_email}>"
    message["To"] = to_email
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")

    security = (settings.SMTP_SECURITY or "starttls").strip().lower()
    context = ssl.create_default_context()

    if security == "ssl":
        with smtplib.SMTP_SSL(
            settings.SMTP_HOST,
            settings.SMTP_PORT,
            context=context,
            timeout=20,
        ) as server:
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(message)
        return

    if security not in {"starttls", "none"}:
        raise RuntimeError("SMTP_SECURITY must be starttls, ssl, or none.")

    with smtplib.SMTP(
        settings.SMTP_HOST,
        settings.SMTP_PORT,
        timeout=20,
    ) as server:
        server.ehlo()
        if security == "starttls":
            server.starttls(context=context)
            server.ehlo()
        server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
        server.send_message(message)
