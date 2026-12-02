import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getConfiguredEmailProvider,
  sendPasswordResetEmail,
  sendTeamInvitationEmail,
} from '@/lib/email/mailer';

describe('Transactional email adapter', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.APP_URL;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('gracefully returns provider=none when no API key is configured', async () => {
    expect(getConfiguredEmailProvider()).toBe('none');
    const res = await sendPasswordResetEmail({
      to: 'owner@soleildor.demo',
      fullName: 'Kouadio',
      resetToken: 'tok_12345',
      locale: 'fr',
    });
    expect(res.sent).toBe(false);
    expect(res.provider).toBe('none');
  });

  it('dispatches formatted reset email via Resend when RESEND_API_KEY is configured', async () => {
    process.env.RESEND_API_KEY = 're_test_key_123';
    process.env.APP_URL = 'https://fermaone-app.netlify.app';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'msg_resend_1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(getConfiguredEmailProvider()).toBe('resend');
    const res = await sendPasswordResetEmail({
      to: 'owner@soleildor.demo',
      fullName: 'Kouadio <Admin>',
      resetToken: 'abc+123',
      locale: 'fr',
    });

    expect(res.sent).toBe(true);
    expect(res.provider).toBe('resend');
    expect(res.messageId).toBe('msg_resend_1');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.to).toEqual(['owner@soleildor.demo']);
    expect(parsedBody.html).toContain('https://fermaone-app.netlify.app/forgot-password?token=abc%2B123');
    expect(parsedBody.html).toContain('Kouadio &lt;Admin&gt;');
  });

  it('dispatches formatted team invitation email via Brevo when BREVO_API_KEY is configured', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-test-brevo';
    process.env.EMAIL_FROM = 'FermaOne Support <hello@fermaone.com>';
    process.env.APP_URL = 'https://fermaone-app.netlify.app';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messageId: '<brevo-1@fermaone.com>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(getConfiguredEmailProvider()).toBe('brevo');
    const res = await sendTeamInvitationEmail({
      to: 'vet@ferme.example',
      fullName: 'Dr Awa',
      organizationName: 'Soleil d’Or',
      inviterName: 'Kouadio',
      roleName: 'Veterinarian',
      inviteToken: 'inv_xyz',
      locale: 'en',
    });

    expect(res.sent).toBe(true);
    expect(res.provider).toBe('brevo');
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.sender).toEqual({ name: 'FermaOne Support', email: 'hello@fermaone.com' });
    expect(parsedBody.htmlContent).toContain('https://fermaone-app.netlify.app/invite/inv_xyz');
  });
});
