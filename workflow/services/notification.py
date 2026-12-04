"""
Notification Service
Sends email and/or Slack messages at each workflow event.
Ported from workflow_engine with Vendors_Workflow model names.
"""
import hmac
import hashlib
import json
import logging
from typing import Optional

# pyrefly: ignore [missing-import]
import httpx
# pyrefly: ignore [missing-import]
import aiosmtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication

import os
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
SMTP_FROM_NAME = os.getenv("SMTP_FROM_NAME", "Workflow Engine")
SLACK_BOT_TOKEN = os.getenv("SLACK_BOT_TOKEN")
SLACK_SIGNING_SECRET = os.getenv("SLACK_SIGNING_SECRET")
WEBHOOK_SECRET = os.getenv("WEBHOOK_SECRET")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")


class NotificationService:

    # -------------------------------------------------------------------------
    # Email
    # -------------------------------------------------------------------------
    async def send_email(
        self,
        to: list[str],
        subject: str,
        html_body: str,
        text_body: str = "",
        attachments: Optional[list[tuple[str, bytes, str]]] = None,
        from_name: Optional[str] = None,
    ) -> bool:
        """attachments: list of (filename, content_bytes, mime_subtype) e.g.
        ("report.pdf", pdf_bytes, "pdf"). When present, the message becomes
        multipart/mixed with the text/html alternative nested inside — the
        alternative-only shape below is unchanged for every existing caller
        that doesn't pass attachments."""
        if not SMTP_USER or not SMTP_PASSWORD:
            logger.warning("SMTP not configured — skipping email")
            self._log_send(to, subject, False, "SMTP not configured")
            return False
        try:
            alt = MIMEMultipart("alternative")
            if text_body:
                alt.attach(MIMEText(text_body, "plain"))
            alt.attach(MIMEText(html_body, "html"))

            if attachments:
                msg = MIMEMultipart("mixed")
                msg.attach(alt)
                for filename, content, subtype in attachments:
                    part = MIMEApplication(content, _subtype=subtype)
                    part.add_header("Content-Disposition", "attachment", filename=filename)
                    msg.attach(part)
            else:
                msg = alt

            sender_display = from_name or SMTP_FROM_NAME or "Ankit Aerospace Private Limited"
            msg["Subject"] = subject
            msg["From"] = f"{sender_display} <{SMTP_USER}>"
            msg["To"] = ", ".join(to)

            await aiosmtplib.send(
                msg,
                hostname=SMTP_HOST,
                port=SMTP_PORT,
                username=SMTP_USER,
                password=SMTP_PASSWORD,
                start_tls=True,
            )
            logger.info("Email sent to %s: %s", to, subject)
            self._log_send(to, subject, True, None)
            return True
        except Exception as exc:
            logger.error("Email send failed: %s", exc)
            self._log_send(to, subject, False, str(exc))
            return False

    @staticmethod
    def _log_send(to: list[str], subject: str, success: bool, error: Optional[str]) -> None:
        """Writes to email_send_log -- see models.EmailSendLog's own doc. A short-lived session
        of its own, same pattern notify_approvers already uses for the PR email helper — never
        lets logging the attempt be the reason the actual send fails or the caller sees an error
        it didn't cause."""
        try:
            from database import SessionLocal
            from models import EmailSendLog
            db = SessionLocal()
            try:
                db.add(EmailSendLog(
                    recipient=", ".join(to)[:500],
                    subject=(subject or "")[:500],
                    success=success,
                    error=error,
                ))
                db.commit()
            finally:
                db.close()
        except Exception:
            logger.exception("Could not write to email_send_log (non-fatal)")

    # Maps stage type → (positive button label, negative button label, subject verb)
    STAGE_TYPE_LABELS = {
        "approval":        ("✓ Approve",        "✗ Reject",          "Approval"),
        "review":          ("✓ Mark Reviewed",  "✗ Request Changes", "Review"),
        "acknowledgement": ("✓ Acknowledge",    "✗ Decline",         "Acknowledgement"),
        "signature":       ("✓ Sign",           "✗ Refuse",          "Signature"),
    }

    async def notify_approvers(
        self,
        approver_emails: list[str],
        request,  # models.WorkflowRequest
        stage_name: str,
        workflow_name: str,
        approve_token: str,
        reject_token: str,
        stage_type: str = "approval",
        approve_label: str = None,
        reject_label: str = None,
        note: str = None,
        instructions: str = None,
        requires_portal_action: bool = False,
    ) -> None:
        approve_url = f"{FRONTEND_URL}/action/{approve_token}"
        reject_url = f"{FRONTEND_URL}/action/{reject_token}"

        positive_label, negative_label, subject_verb = self.STAGE_TYPE_LABELS.get(
            stage_type, self.STAGE_TYPE_LABELS["approval"]
        )
        # Per-stage free-text overrides win over the type preset.
        positive_label = approve_label or positive_label
        negative_label = reject_label or negative_label

        instructions_section = ""
        if instructions:
            instructions_section = f"""
            <div style="margin:16px 0;padding:12px;background:#f9f9f9;border-left:4px solid #4F7DFF">
              <p style="margin:0;font-weight:bold;font-size:13px">Instructions:</p>
              <p style="margin:4px 0 0;font-size:14px;color:#444">{instructions}</p>
            </div>
            """

        for email in approver_emails:
            # Isolate each recipient — a failure for one must never abort the rest
            try:
                from .email_builder import build_email_html
                
                html = None
                subject = None
                text_body = None
                
                frontend_request_url = f"{FRONTEND_URL}/requests/{request.id}"
                
                # Use custom PR approval layout if applicable
                pr_id = None
                if request.request_metadata and "prId" in request.request_metadata:
                    pr_id = request.request_metadata["prId"]
                    
                if pr_id:
                    from database import SessionLocal
                    from .pr_email_helper import generate_pr_approval_email
                    db = SessionLocal()
                    try:
                        subject, html, text_body = generate_pr_approval_email(db, pr_id, approve_url, reject_url, frontend_request_url)
                    finally:
                        db.close()
                            
                if not html and workflow_name == "Tax Invoice Verification for ASN":
                    from database import SessionLocal
                    from .email_templates import render_email_template
                    import models
                    db = SessionLocal()
                    try:
                        template = db.query(models.EmailTemplate).filter(models.EmailTemplate.mail_key == "ASN_MAP.1").first()
                        if template and template.enabled:
                            vars_dict = {
                                "approve_url": approve_url,
                                "reject_url": reject_url,
                                "frontend_request_url": frontend_request_url,
                            }
                            subject, html, text_body = render_email_template(template, vars_dict)
                    finally:
                        db.close()

                # Fallback to generic template if not PR or PR fetch failed
                if not html:
                    details = [
                        ["Document", request.document_name or request.title],
                        ["Stage", stage_name],
                        ["Type", stage_type.capitalize()]
                    ]
                    if request.amount:
                        details.append(["Amount", f"₹{request.amount:,.2f}"])
                    
                    intro = f"A document is awaiting your {stage_name.lower()}."
                    if note:
                        intro += f"\n\nNote: {note}"
                    if instructions:
                        intro += f"\n\nInstructions: {instructions}"
                    
                    # requires_portal_action: this stage's approval only means something
                    # alongside a UI-only action the portal's review screen performs first (see
                    # WorkflowStage.requires_portal_action) -- so the one-click *approve* link is
                    # left out here entirely; only the portal review link (the cta above, and
                    # reject, which needs no such side effect) are offered.
                    if requires_portal_action:
                        outro_text = (
                            "This step needs a decision made in the portal, not just a plain "
                            "approve — please use the link above to open the request there.\n\n"
                            f"If you need to reject instead, you can do that directly: {reject_url}"
                        )
                        text_body = f"Review in portal: {frontend_request_url}\n{negative_label}: {reject_url}"
                    else:
                        outro_text = (
                            "You can review and action this request by clicking the link above.\n\n"
                            "If you prefer to action it directly without logging in, use the links below:\n"
                            f"Approve: {approve_url}\n"
                            f"Reject: {reject_url}"
                        )
                        text_body = f"{positive_label}: {approve_url}\n{negative_label}: {reject_url}"

                    subject = f"[{subject_verb} Required] {request.document_name or request.title} — {stage_name}"

                    html = build_email_html(
                        subject=subject,
                        preheader=f"{subject_verb} required for {request.document_name or request.title}.",
                        heading=f"{subject_verb} required: {workflow_name}",
                        intro=intro,
                        outro=outro_text,
                        status="Awaiting action",
                        tone="info",
                        details=details,
                        cta=f"{positive_label} Request",
                        cta_url=frontend_request_url
                    )
                
                await self.send_email(
                    to=[email],
                    subject=subject,
                    html_body=html,
                    text_body=text_body,
                )
            except Exception as exc:
                logger.error("notify_approvers: failed for %s — %s", email, exc)

    async def notify_submitter_completed(
        self,
        submitter_email: str,
        request,
        workflow_name: str,
        comments: list = None,
        db=None,
    ) -> None:
        from models import RequestStatus
        status_word = "approved" if request.status in (
            RequestStatus.approved,
        ) else "rejected"

        # Try sending template-driven email (PR.3 for PR approval)
        if status_word == "approved":
            pr_id = None
            if request.request_metadata and isinstance(request.request_metadata, dict):
                pr_id = request.request_metadata.get("prId")
            
            doc_name = request.document_name or request.title or ""
            if pr_id or "PR-" in doc_name or "PR Approval" in (workflow_name or ""):
                try:
                    from database import SessionLocal
                    from services.email_templates import send_triggered_email
                    sess = db or SessionLocal()
                    try:
                        pr_num = doc_name if "PR-" in doc_name else f"PR-{request.id}"
                        email_vars = {
                            "pr_number": pr_num,
                            "requested_by": submitter_email,
                            "approved_by": "HOD Approver",
                            "approval_date": str(request.updated_at.date() if request.updated_at else ""),
                            "currency": "INR",
                            "total_amount": f"{request.amount:,.2f}" if request.amount else "0.00",
                        }
                        sent = await send_triggered_email(sess, "PR.3", submitter_email, email_vars)
                        if sent:
                            logger.info("Sent PR.3 approved template email to %s", submitter_email)
                            return
                    finally:
                        if not db:
                            sess.close()
                except Exception as exc:
                    logger.error("Failed to send PR.3 template email: %s", exc)

        colour = "#1D9E75" if status_word == "approved" else "#E24B4A"

        from .email_builder import build_email_html
        
        comments_text = ""
        if comments:
            comments_text = "Decision Trail & Comments:\n"
            for c in comments:
                comments_text += f"- {c['stage']} ({c['actor']}): {c['comment']}\n"

        html = build_email_html(
            subject=f"[{status_word.upper()}] {request.document_name or request.title}",
            preheader=f"Your document has been {status_word}.",
            heading=f"Document {status_word.title()}",
            intro=f"Your document {request.document_name or request.title} has been {status_word} in the {workflow_name} workflow.",
            outro=comments_text,
            status=status_word.title(),
            tone="ok" if status_word == "approved" else "bad",
            cta="View Request",
            cta_url=f"{FRONTEND_URL}/requests?request={request.id}",
        )

        await self.send_email(
            to=[submitter_email],
            subject=f"[{status_word.upper()}] {request.document_name or request.title}",
            html_body=html,
        )

    # -------------------------------------------------------------------------
    # Standalone Messages (Messaging #4)
    # -------------------------------------------------------------------------
    async def send_standalone_message(
        self,
        to: list,
        subject: str,
        message: str,
        sender_name: str,
    ) -> bool:
        """Send a standalone email notification with no workflow-request context."""
        from .email_builder import build_email_html
        html = build_email_html(
            subject=subject,
            preheader=f"Message from {sender_name}",
            heading=subject,
            intro=message,
            outro=f"From {sender_name}",
            tone="info",
        )
        return await self.send_email(
            to=to,
            subject=subject,
            html_body=html,
            text_body=message,
        )

    # -------------------------------------------------------------------------
    # Ad-hoc messages (no stage / no SLA attached)
    # -------------------------------------------------------------------------
    async def notify_custom_message(
        self,
        to: list[str],
        request,  # models.WorkflowRequest
        message: str,
        sender_name: str,
        subject: Optional[str] = None,
    ) -> bool:
        from .email_builder import build_email_html
        
        email_subj = subject or f"[Message] {request.document_name or request.title}"
        
        html = build_email_html(
            subject=email_subj,
            preheader=f"Message about: {request.document_name or request.title}",
            heading=f"Message about: {request.document_name or request.title}",
            intro=message,
            outro=f"From {sender_name} · Request #{request.id}",
            tone="info",
            cta="View Request",
            cta_url=f"{FRONTEND_URL}/requests/{request.id}",
        )
        
        return await self.send_email(
            to=to,
            subject=email_subj,
            html_body=html,
            text_body=message,
        )

    # -------------------------------------------------------------------------
    # Slack
    # -------------------------------------------------------------------------
    async def send_slack(self, channel: str, text: str, blocks: list = None) -> bool:
        if not SLACK_BOT_TOKEN:
            logger.warning("Slack not configured — skipping")
            return False
        payload = {"channel": channel, "text": text}
        if blocks:
            payload["blocks"] = blocks

        async with httpx.AsyncClient() as client:
            try:
                resp = await client.post(
                    "https://slack.com/api/chat.postMessage",
                    json=payload,
                    headers={"Authorization": f"Bearer {SLACK_BOT_TOKEN}"},
                    timeout=10,
                )
                data = resp.json()
                if not data.get("ok"):
                    logger.error("Slack error: %s", data.get("error"))
                    return False
                return True
            except Exception as exc:
                logger.error("Slack send failed: %s", exc)
                return False

    async def notify_slack_approver(
        self,
        slack_user_id: str,
        request,
        stage_name: str,
        workflow_name: str,
    ) -> None:
        blocks = [
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": (
                        f":page_facing_up: *Action Required: {workflow_name}*\n"
                        f"Document: *{request.document_name or request.title}*\n"
                        f"Stage: {stage_name}"
                        + (f"\nAmount: \u20b9{request.amount:,.2f}" if request.amount else "")
                    ),
                },
            },
            {
                "type": "actions",
                "elements": [
                    {
                        "type": "button",
                        "text": {"type": "plain_text", "text": "Approve"},
                        "style": "primary",
                        "value": f"approve:{request.id}:{request.current_stage}",
                        "action_id": "wf_approve",
                    },
                    {
                        "type": "button",
                        "text": {"type": "plain_text", "text": "Reject"},
                        "style": "danger",
                        "value": f"reject:{request.id}:{request.current_stage}",
                        "action_id": "wf_reject",
                    },
                ],
            },
        ]
        await self.send_slack(
            channel=slack_user_id,
            text=f"Action required on {request.document_name or request.title}",
            blocks=blocks,
        )

    # -------------------------------------------------------------------------
    # Outgoing Webhooks
    # -------------------------------------------------------------------------
    async def fire_outgoing_webhook(self, url: str, payload: dict, secret: Optional[str] = None) -> bool:
        body = json.dumps(payload).encode()
        sig = ""
        effective_secret = secret or WEBHOOK_SECRET
        if effective_secret:
            sig = "sha256=" + hmac.new(
                effective_secret.encode(), body, hashlib.sha256
            ).hexdigest()

        async with httpx.AsyncClient() as client:
            try:
                resp = await client.post(
                    url,
                    content=body,
                    headers={
                        "Content-Type": "application/json",
                        "X-Workflow-Signature": sig,
                        "X-Workflow-Event": payload.get("event", ""),
                    },
                    timeout=15,
                )
                resp.raise_for_status()
                return True
            except Exception as exc:
                logger.error("Webhook to %s failed: %s", url, exc)
                return False


notification_service = NotificationService()
