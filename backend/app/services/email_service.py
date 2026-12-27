import logging
from email.message import EmailMessage

import aiosmtplib

from app.core.config import get_settings

log = logging.getLogger(__name__)


async def send_email(to_addresses: list[str], subject: str, body: str) -> bool:
    """Send an email asynchronously when SMTP_ENABLED=true.

    Intended to run inside FastAPI BackgroundTasks so HTTP responses return
    immediately without waiting for SMTP I/O. Never logs passwords or secrets.
    """
    recipients = sorted({addr.strip().lower() for addr in to_addresses if addr and addr.strip()})
    if not recipients:
        return False

    settings = get_settings()
    if not settings.smtp_enabled:
        log.info("SMTP disabled; skipped email subject=%r recipients=%s", subject, recipients)
        return False

    if not settings.smtp_host:
        log.warning("SMTP_ENABLED=true but SMTP_HOST is empty; skipping email subject=%r", subject)
        return False

    message = EmailMessage()
    message["From"] = settings.smtp_from_email
    message["To"] = ", ".join(recipients)
    message["Subject"] = subject
    message.set_content(body)

    try:
        await aiosmtplib.send(
            message,
            hostname=settings.smtp_host,
            port=settings.smtp_port,
            username=settings.smtp_username or None,
            password=settings.smtp_password or None,
            start_tls=settings.smtp_use_tls,
            timeout=10,
        )
        log.info("Email sent subject=%r recipient_count=%d", subject, len(recipients))
        return True
    except Exception:
        log.warning("Failed to send email subject=%r recipient_count=%d", subject, len(recipients), exc_info=True)
        return False


async def send_welcome_email(
    recipient_email: str,
    recipient_name: str,
    temporary_password: str,
) -> bool:
    subject = "Welcome to Project Management Workspace"
    body = (
        f"Hello {recipient_name},\n\n"
        "Your account has been created in the Project Management Workspace.\n\n"
        f"Email: {recipient_email}\n"
        f"Temporary Password: {temporary_password}\n\n"
        "Please sign in and change your password right away.\n"
    )
    return await send_email([recipient_email], subject, body)


async def send_task_assigned_email(
    recipient_email: str,
    recipient_name: str,
    project_name: str,
    task_title: str,
    priority: str,
    status: str,
    actor_name: str,
) -> bool:
    subject = f"Task assigned: {task_title}"
    body = (
        f"Hello {recipient_name},\n\n"
        f"{actor_name} assigned you a task in project '{project_name}'.\n\n"
        f"Task: {task_title}\n"
        f"Status: {status}\n"
        f"Priority: {priority}\n"
    )
    return await send_email([recipient_email], subject, body)


async def send_task_updated_email(
    recipients: list[str],
    project_name: str,
    task_title: str,
    actor_name: str,
    changes: dict[str, object],
) -> bool:
    if not recipients:
        return False
    lines = [f"- {field}: {detail}" for field, detail in changes.items()]
    summary = "\n".join(lines) if lines else "- Task details updated"
    subject = f"Task updated: {task_title}"
    body = (
        f"Hello,\n\n"
        f"{actor_name} updated task '{task_title}' in project '{project_name}'.\n\n"
        f"Changes:\n{summary}\n"
    )
    return await send_email(recipients, subject, body)
