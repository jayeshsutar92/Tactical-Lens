import { config } from '../config/env.js';
import { AppError, ConfigurationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export interface SendPasswordResetEmailInput {
  to: string;
  recipientName: string;
  resetUrl: string;
}

const BREVO_SMTP_EMAIL_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const BREVO_REQUEST_TIMEOUT_MS = 10_000;

interface BrevoErrorPayload {
  code?: unknown;
  message?: unknown;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildResetEmailHtml(recipientName: string, resetUrl: string): string {
  const safeName = escapeHtml(recipientName.trim() || 'Coach');
  const safeUrl = escapeHtml(resetUrl);

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Reset your TacticalLens password</title>
  </head>
  <body style="margin:0;padding:0;background-color:#0b1116;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e6edf3;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b1116;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#121a21;border:1px solid #24323f;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px;border-bottom:1px solid #1e2a35;background-color:#0f171e;">
                <span style="display:inline-block;font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#f0f6fc;">
                  Tactical<span style="color:#10b981;">Lens</span>
                </span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;font-weight:700;color:#f0f6fc;">
                  Reset your password
                </h1>
                <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#b1bac4;">
                  Hi ${safeName},
                </p>
                <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#b1bac4;">
                  We received a request to reset the password for your TacticalLens account. Click the button below to choose a new password. This link expires in <strong style="color:#f0f6fc;">20 minutes</strong> and can only be used once.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;">
                  <tr>
                    <td align="center" style="border-radius:8px;background-color:#10b981;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#06130e;text-decoration:none;">
                        Reset Password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px 0;font-size:12px;line-height:1.5;color:#8b949e;">
                  Or copy and paste this URL into your browser:
                </p>
                <p style="margin:0 0 22px 0;font-size:12px;line-height:1.5;word-break:break-all;color:#34d399;">
                  <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#34d399;text-decoration:underline;">${safeUrl}</a>
                </p>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#8b949e;border-top:1px solid #1e2a35;padding-top:16px;">
                  If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function buildResetEmailText(recipientName: string, resetUrl: string): string {
  const safeName = recipientName.trim() || 'Coach';
  return [
    `Hi ${safeName},`,
    '',
    'We received a request to reset the password for your TacticalLens account.',
    'Open the link below to set a new password (expires in 20 minutes, single use only):',
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');
}

function extractBrevoErrorDetails(rawBody: string): { brevoCode?: string; brevoMessage?: string } {
  if (!rawBody) return {};
  try {
    const parsed = JSON.parse(rawBody) as BrevoErrorPayload;
    return {
      brevoCode: typeof parsed.code === 'string' ? parsed.code : undefined,
      brevoMessage: typeof parsed.message === 'string' ? parsed.message : undefined,
    };
  } catch {
    return { brevoMessage: rawBody.slice(0, 200) };
  }
}

export class EmailService {
  /**
   * Dispatches a password reset link via Brevo's transactional email API.
   * Falls back to a server-side console warning in non-production environments only when BREVO_API_KEY is unset.
   */
  public static async sendPasswordResetEmail(
    input: SendPasswordResetEmailInput
  ): Promise<{ messageId: string }> {
    const apiKey = config.brevoApiKey.trim();
    const senderEmail = config.brevoSenderEmail.trim();
    const senderName = config.brevoSenderName.trim() || 'TacticalLens';

    if (!apiKey) {
      if (config.env === 'production') {
        throw new ConfigurationError('BREVO_API_KEY is not configured for password reset delivery.');
      }

      logger.warn(
        '[EmailService] BREVO_API_KEY is not set; printing password reset link to server console (development fallback only).',
        { to: input.to, resetUrl: input.resetUrl }
      );
      return { messageId: 'dev-console-fallback' };
    }

    if (!senderEmail) {
      throw new ConfigurationError('BREVO_SENDER_EMAIL is not configured for password reset delivery.');
    }

    const recipientLabel = input.recipientName.trim() || 'Coach';
    const payload = {
      sender: {
        name: senderName,
        email: senderEmail,
      },
      to: [
        {
          email: input.to,
          name: recipientLabel,
        },
      ],
      subject: 'Reset your TacticalLens password',
      htmlContent: buildResetEmailHtml(input.recipientName, input.resetUrl),
      textContent: buildResetEmailText(input.recipientName, input.resetUrl),
    };

    let response: Response;
    try {
      response = await fetch(BREVO_SMTP_EMAIL_ENDPOINT, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(BREVO_REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      logger.error('[EmailService] Network or timeout failure while calling Brevo SMTP API.', {
        to: input.to,
        errorName: err instanceof Error ? err.name : 'UnknownError',
        errorMessage: err instanceof Error ? err.message : 'Request failed',
      });
      throw new AppError(
        'Failed to deliver password reset email. Please try again later.',
        502,
        'EMAIL_DELIVERY_ERROR'
      );
    }

    if (!response.ok) {
      const rawErrorBody = await response.text().catch(() => '');
      const { brevoCode, brevoMessage } = extractBrevoErrorDetails(rawErrorBody);
      logger.error('[EmailService] Brevo returned a non-2xx response for password reset email.', {
        to: input.to,
        status: response.status,
        brevoCode,
        brevoMessage,
      });
      throw new AppError(
        'Failed to deliver password reset email. Please try again later.',
        502,
        'EMAIL_DELIVERY_ERROR'
      );
    }

    const data = (await response.json().catch(() => ({}))) as { messageId?: string };
    return { messageId: typeof data.messageId === 'string' && data.messageId ? data.messageId : 'sent' };
  }
}
