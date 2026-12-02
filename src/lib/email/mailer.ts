import type { Locale } from '@/i18n';

export type EmailProvider = 'resend' | 'brevo' | 'none';

export interface EmailSendResult {
  sent: boolean;
  provider: EmailProvider;
  messageId?: string;
  error?: string;
}

interface RawEmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getAppBaseUrl(): string {
  const raw =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.URL ||
    'https://fermaone-app.netlify.app';
  return raw.replace(/\/+$/, '');
}

function parseFromHeader(fromHeader: string): { name: string; email: string } {
  const match = fromHeader.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) {
    return {
      name: match[1].replace(/^"|"$/g, '').trim() || 'FermaOne',
      email: match[2].trim(),
    };
  }
  return { name: 'FermaOne', email: fromHeader.trim() };
}

export function getConfiguredEmailProvider(): EmailProvider {
  if (process.env.RESEND_API_KEY?.trim()) return 'resend';
  if (process.env.BREVO_API_KEY?.trim()) return 'brevo';
  return 'none';
}

export async function sendTransactionalEmail(msg: RawEmailMessage): Promise<EmailSendResult> {
  const provider = getConfiguredEmailProvider();
  const from = process.env.EMAIL_FROM?.trim() || 'FermaOne <noreply@fermaone.com>';

  if (provider === 'none') {
    if (process.env.NODE_ENV !== 'test') {
      console.info(
        `[fermaone-email] No RESEND_API_KEY or BREVO_API_KEY configured — skipped email "${msg.subject}" to ${msg.to}`,
      );
    }
    return { sent: false, provider: 'none' };
  }

  try {
    if (provider === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const errBody = await res.text();
        console.error(`[fermaone-email] Resend HTTP ${res.status}: ${errBody.slice(0, 300)}`);
        return { sent: false, provider: 'resend', error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as { id?: string };
      return { sent: true, provider: 'resend', messageId: data.id };
    }

    // Brevo (Sendinblue) v3 Transactional Email API
    const sender = parseFromHeader(from);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY!.trim(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: msg.to }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const errBody = await res.text();
      console.error(`[fermaone-email] Brevo HTTP ${res.status}: ${errBody.slice(0, 300)}`);
      return { sent: false, provider: 'brevo', error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { messageId?: string };
    return { sent: true, provider: 'brevo', messageId: data.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[fermaone-email] Delivery error via ${provider}: ${message}`);
    return { sent: false, provider, error: message };
  }
}

function wrapEmailLayout(title: string, bodyHtml: string, footerNote: string): string {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:24px;background:#f4f7f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14231c;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d9e4dd;border-radius:16px;overflow:hidden;">
    <div style="background:#145338;padding:20px 24px;color:#ffffff;">
      <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">FermaOne</div>
      <div style="font-size:12px;opacity:0.85;margin-top:2px;">Pilotage d'élevage &amp; gestion de ferme</div>
    </div>
    <div style="padding:24px;line-height:1.55;font-size:14px;">
      ${bodyHtml}
    </div>
    <div style="padding:16px 24px;background:#f8faf9;border-top:1px solid #e6eee9;font-size:12px;color:#5a6e63;">
      ${escapeHtml(footerNote)}
    </div>
  </div>
</body>
</html>`;
}

export async function sendPasswordResetEmail(input: {
  to: string;
  fullName?: string | null;
  resetToken: string;
  locale?: Locale;
}): Promise<EmailSendResult> {
  const loc: Locale = input.locale === 'en' ? 'en' : 'fr';
  const resetUrl = `${getAppBaseUrl()}/forgot-password?token=${encodeURIComponent(input.resetToken)}`;
  const greetingName = input.fullName?.trim() || (loc === 'fr' ? 'Bonjour' : 'Hello');

  if (loc === 'en') {
    const subject = 'FermaOne — Reset your password';
    const html = wrapEmailLayout(
      subject,
      `<p style="margin:0 0 12px;">Hello ${escapeHtml(greetingName)},</p>
       <p style="margin:0 0 16px;">We received a request to reset your FermaOne password. Click the button below within the next <strong>60 minutes</strong> to choose a new password:</p>
       <p style="margin:20px 0;"><a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#145338;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Reset my password</a></p>
       <p style="margin:0 0 8px;font-size:12px;color:#5a6e63;">If the button does not work, copy this link:</p>
       <p style="margin:0;font-size:12px;word-break:break-all;color:#145338;">${escapeHtml(resetUrl)}</p>`,
      'If you did not request this reset, you can safely ignore this email.',
    );
    const text = `Hello ${greetingName},\n\nReset your FermaOne password (valid 60 minutes):\n${resetUrl}\n\nIf you did not request this, ignore this email.`;
    return sendTransactionalEmail({ to: input.to, subject, html, text });
  }

  const subject = 'FermaOne — Réinitialisation de votre mot de passe';
  const html = wrapEmailLayout(
    subject,
    `<p style="margin:0 0 12px;">Bonjour ${escapeHtml(greetingName)},</p>
     <p style="margin:0 0 16px;">Nous avons reçu une demande de réinitialisation de votre mot de passe FermaOne. Cliquez sur le bouton ci-dessous dans les <strong>60 prochaines minutes</strong> pour définir un nouveau mot de passe :</p>
     <p style="margin:20px 0;"><a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#145338;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Réinitialiser mon mot de passe</a></p>
     <p style="margin:0 0 8px;font-size:12px;color:#5a6e63;">Si le bouton ne fonctionne pas, copiez ce lien :</p>
     <p style="margin:0;font-size:12px;word-break:break-all;color:#145338;">${escapeHtml(resetUrl)}</p>`,
    "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail en toute sécurité.",
  );
  const text = `Bonjour ${greetingName},\n\nRéinitialisez votre mot de passe FermaOne (valable 60 minutes) :\n${resetUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`;
  return sendTransactionalEmail({ to: input.to, subject, html, text });
}

export async function sendTeamInvitationEmail(input: {
  to: string;
  fullName?: string | null;
  organizationName: string;
  inviterName: string;
  roleName: string;
  inviteToken: string;
  locale?: Locale;
}): Promise<EmailSendResult> {
  const loc: Locale = input.locale === 'en' ? 'en' : 'fr';
  const inviteUrl = `${getAppBaseUrl()}/invite/${encodeURIComponent(input.inviteToken)}`;
  const recipientName = input.fullName?.trim() || input.to;

  if (loc === 'en') {
    const subject = `FermaOne — You are invited to join ${input.organizationName}`;
    const html = wrapEmailLayout(
      subject,
      `<p style="margin:0 0 12px;">Hello ${escapeHtml(recipientName)},</p>
       <p style="margin:0 0 16px;"><strong>${escapeHtml(input.inviterName)}</strong> invited you to join <strong>${escapeHtml(input.organizationName)}</strong> on FermaOne as <strong>${escapeHtml(input.roleName)}</strong>.</p>
       <p style="margin:20px 0;"><a href="${escapeHtml(inviteUrl)}" style="display:inline-block;background:#145338;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Accept invitation</a></p>
       <p style="margin:0 0 8px;font-size:12px;color:#5a6e63;">This link expires in 72 hours. Direct link:</p>
       <p style="margin:0;font-size:12px;word-break:break-all;color:#145338;">${escapeHtml(inviteUrl)}</p>`,
      'Sent securely by FermaOne on behalf of your farm organization.',
    );
    const text = `Hello ${recipientName},\n\n${input.inviterName} invited you to join ${input.organizationName} on FermaOne as ${input.roleName}.\nAccept within 72 hours:\n${inviteUrl}`;
    return sendTransactionalEmail({ to: input.to, subject, html, text });
  }

  const subject = `FermaOne — Invitation à rejoindre ${input.organizationName}`;
  const html = wrapEmailLayout(
    subject,
    `<p style="margin:0 0 12px;">Bonjour ${escapeHtml(recipientName)},</p>
     <p style="margin:0 0 16px;"><strong>${escapeHtml(input.inviterName)}</strong> vous invite à rejoindre l'espace <strong>${escapeHtml(input.organizationName)}</strong> sur FermaOne avec le rôle <strong>${escapeHtml(input.roleName)}</strong>.</p>
     <p style="margin:20px 0;"><a href="${escapeHtml(inviteUrl)}" style="display:inline-block;background:#145338;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Accepter l'invitation</a></p>
     <p style="margin:0 0 8px;font-size:12px;color:#5a6e63;">Ce lien est valable 72 heures. Lien direct :</p>
     <p style="margin:0;font-size:12px;word-break:break-all;color:#145338;">${escapeHtml(inviteUrl)}</p>`,
    "Envoyé en toute sécurité par FermaOne au nom de votre exploitation.",
  );
  const text = `Bonjour ${recipientName},\n\n${input.inviterName} vous invite à rejoindre ${input.organizationName} sur FermaOne en tant que ${input.roleName}.\nAccepter sous 72 heures :\n${inviteUrl}`;
  return sendTransactionalEmail({ to: input.to, subject, html, text });
}
