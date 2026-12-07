import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EmailService } from '../src/services/emailService.js';
import { config } from '../src/config/env.js';
import { logger } from '../src/utils/logger.js';
import { ConfigurationError } from '../src/utils/errors.js';

interface MutableEmailConfig {
  brevoApiKey: string;
  brevoSenderEmail: string;
  brevoSenderName: string;
  env: string;
}

describe('EmailService (Brevo Transactional Email)', () => {
  const mutableConfig = config as unknown as MutableEmailConfig;
  const originalConfig: MutableEmailConfig = {
    brevoApiKey: mutableConfig.brevoApiKey,
    brevoSenderEmail: mutableConfig.brevoSenderEmail,
    brevoSenderName: mutableConfig.brevoSenderName,
    env: mutableConfig.env,
  };

  beforeEach(() => {
    mutableConfig.brevoApiKey = 'xkeysib-test-secret-api-key';
    mutableConfig.brevoSenderEmail = 'sender@tacticallens.test';
    mutableConfig.brevoSenderName = 'TacticalLens';
    mutableConfig.env = 'test';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mutableConfig.brevoApiKey = originalConfig.brevoApiKey;
    mutableConfig.brevoSenderEmail = originalConfig.brevoSenderEmail;
    mutableConfig.brevoSenderName = originalConfig.brevoSenderName;
    mutableConfig.env = originalConfig.env;
  });

  it('dispatches HTML & plain-text email via Brevo POST /v3/smtp/email with api-key header', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<brevo-msg-123@smtp-relay.mailin.fr>' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const resetUrl = 'http://localhost:5173/reset-password?token=abcdef1234567890abcdef1234567890';
    const result = await EmailService.sendPasswordResetEmail({
      to: 'coach@club.test',
      recipientName: 'Pep <Coach>',
      resetUrl,
    });

    expect(result).toEqual({ messageId: '<brevo-msg-123@smtp-relay.mailin.fr>' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': 'xkeysib-test-secret-api-key',
    });

    const parsedBody = JSON.parse(String(init?.body)) as {
      sender: { name: string; email: string };
      to: Array<{ email: string; name: string }>;
      subject: string;
      htmlContent: string;
      textContent: string;
    };

    expect(parsedBody.sender).toEqual({
      name: 'TacticalLens',
      email: 'sender@tacticallens.test',
    });
    expect(parsedBody.to).toEqual([{ email: 'coach@club.test', name: 'Pep <Coach>' }]);
    expect(parsedBody.subject).toBe('Reset your TacticalLens password');
    expect(parsedBody.htmlContent).toContain('Pep &lt;Coach&gt;');
    expect(parsedBody.htmlContent).toContain(resetUrl);
    expect(parsedBody.textContent).toContain(resetUrl);
  });

  it('logs sanitized diagnostics and throws AppError(502) when Brevo returns non-2xx', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ code: 'unauthorized', message: 'Key not found' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const errorLogSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});

    const resetUrl = 'http://localhost:5173/reset-password?token=secret-raw-token-value';
    await expect(
      EmailService.sendPasswordResetEmail({
        to: 'coach@club.test',
        recipientName: 'Coach',
        resetUrl,
      })
    ).rejects.toMatchObject({
      statusCode: 502,
      code: 'EMAIL_DELIVERY_ERROR',
    });

    expect(errorLogSpy).toHaveBeenCalledTimes(1);
    const loggedMeta = JSON.stringify(errorLogSpy.mock.calls[0][1]);
    expect(loggedMeta).toContain('401');
    expect(loggedMeta).not.toContain('xkeysib-test-secret-api-key');
    expect(loggedMeta).not.toContain('secret-raw-token-value');
  });

  it('falls back to server console warning when BREVO_API_KEY is unset in non-production', async () => {
    mutableConfig.brevoApiKey = '';
    mutableConfig.env = 'development';
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const result = await EmailService.sendPasswordResetEmail({
      to: 'dev@club.test',
      recipientName: 'Analyst',
      resetUrl: 'http://localhost:5173/reset-password?token=devtoken1234567890',
    });

    expect(result).toEqual({ messageId: 'dev-console-fallback' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('throws ConfigurationError in production when BREVO_API_KEY or BREVO_SENDER_EMAIL is missing', async () => {
    mutableConfig.brevoApiKey = '';
    mutableConfig.env = 'production';

    await expect(
      EmailService.sendPasswordResetEmail({
        to: 'prod@club.test',
        recipientName: 'Analyst',
        resetUrl: 'https://tacticallens.app/reset-password?token=prodtoken1234567890',
      })
    ).rejects.toBeInstanceOf(ConfigurationError);

    mutableConfig.brevoApiKey = 'xkeysib-prod-key';
    mutableConfig.brevoSenderEmail = '';

    await expect(
      EmailService.sendPasswordResetEmail({
        to: 'prod@club.test',
        recipientName: 'Analyst',
        resetUrl: 'https://tacticallens.app/reset-password?token=prodtoken1234567890',
      })
    ).rejects.toBeInstanceOf(ConfigurationError);
  });
});
