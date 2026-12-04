import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAliceProjectUrl,
  buildProjectMemberAddedEmail,
  createResendEmailTransport,
  createResendProjectMemberEmailSender,
} from '../../src/routes/api/projects/project-member-email';

const notificationEventId = '11111111-1111-4111-8111-111111111111';
type FetchInput = string | URL | Request;

function buildMessage() {
  return buildProjectMemberAddedEmail({
    recipientEmail: 'member@example.com',
    recipientName: 'Taylor',
    projectKey: 'APOLLO',
    projectName: 'Apollo',
    frontendUrl: 'https://alice.example',
    notificationEventId,
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('project member email template', () => {
  it('builds a professional message with a KEY-based project URL', () => {
    const message = buildProjectMemberAddedEmail({
      recipientEmail: 'member@example.com',
      recipientName: 'Taylor',
      projectKey: 'apollo',
      projectName: 'Apollo',
      frontendUrl:
        'https://alice.example/configured/path?token=secret#fragment',
      notificationEventId,
    });

    expect(message).toEqual(
      expect.objectContaining({
        kind: 'html',
        to: 'member@example.com',
        subject: 'Added to Apollo on Alice',
      })
    );
    expect(message.text).toContain('https://alice.example/projects/APOLLO');
    expect(message.html).toContain('https://alice.example/projects/APOLLO');
    expect(message.html).toContain('https://alice.example/icon');
    expect(message.html).toContain('Open project');
    expect(message.html).toContain('>A</div>'); // project initial fallback
    expect(message.text).not.toContain('token=secret');
    expect(message.text).not.toMatch(/\/projects\/[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it('includes a sanitized project logo when provided', () => {
    const message = buildProjectMemberAddedEmail({
      recipientEmail: 'member@example.com',
      recipientName: 'Taylor',
      projectKey: 'APOLLO',
      projectName: 'Apollo',
      projectLogoUrl: 'https://cdn.example/logos/apollo.png',
      frontendUrl: 'https://alice.example',
      notificationEventId,
    });

    expect(message.html).toContain(
      'src="https://cdn.example/logos/apollo.png"'
    );
    expect(message.html).not.toContain('>A</div>');
  });

  it('ignores unsafe project logo URLs', () => {
    const message = buildProjectMemberAddedEmail({
      recipientEmail: 'member@example.com',
      recipientName: 'Taylor',
      projectKey: 'APOLLO',
      projectName: 'Apollo',
      projectLogoUrl: 'javascript:alert(1)',
      frontendUrl: 'https://alice.example',
      notificationEventId,
    });

    expect(message.html).not.toContain('javascript:');
    expect(message.html).toContain('>A</div>');
  });

  it('escapes untrusted display values and strips header newlines', () => {
    const message = buildProjectMemberAddedEmail({
      recipientEmail: 'member@example.com',
      recipientName: '<Taylor>',
      projectKey: 'APOLLO',
      projectName: 'Apollo\r\nBcc: attacker@example.com <script>',
      frontendUrl: 'https://alice.example',
      notificationEventId,
    });

    expect(message.subject).toBe(
      'Added to Apollo Bcc: attacker@example.com <script> on Alice'
    );
    expect(message.subject).not.toMatch(/[\r\n]/);
    expect(message.html).toContain('&lt;Taylor&gt;');
    expect(message.html).toContain('&lt;script&gt;');
    expect(message.html).not.toContain('<script>');
  });

  it('rejects unsafe frontend URLs and recipient header injection', () => {
    expect(() => buildAliceProjectUrl('javascript:alert(1)', 'APOLLO')).toThrow(
      'Alice frontend URL must use HTTP or HTTPS.'
    );
    expect(() =>
      buildAliceProjectUrl('https://user:password@alice.example', 'APOLLO')
    ).toThrow('Alice frontend URL must not contain credentials.');
    expect(() =>
      buildAliceProjectUrl('http://alice.example', 'APOLLO')
    ).toThrow('Alice frontend URL must use HTTPS outside local development.');
    expect(() => buildAliceProjectUrl('https://alice.example', '  ')).toThrow(
      'Project key is required.'
    );
    expect(() =>
      buildProjectMemberAddedEmail({
        recipientEmail: 'member@example.com\r\nBcc: attacker@example.com',
        recipientName: 'Taylor',
        projectKey: 'APOLLO',
        projectName: 'Apollo',
        frontendUrl: 'https://alice.example',
        notificationEventId,
      })
    ).toThrow('Recipient email is invalid.');
  });
});

describe('Resend project member email sender', () => {
  it('posts the existing template with authorization and event idempotency', async () => {
    const fetchMock = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(null, { status: 202 })
    );
    const sender = createResendProjectMemberEmailSender({
      apiKey: 'test-resend-api-key',
      from: 'Alice <notifications@example.com>',
      fetchImplementation: fetchMock as typeof fetch,
    });

    await sender.send(buildMessage());

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init).toEqual(
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-resend-api-key',
          'Content-Type': 'application/json',
          'Idempotency-Key': `project-member-added:${notificationEventId}`,
        }),
        signal: expect.any(AbortSignal),
      })
    );
    expect(JSON.parse(String(init?.body))).toEqual(
      expect.objectContaining({
        from: 'Alice <notifications@example.com>',
        to: ['member@example.com'],
        subject: 'Added to Apollo on Alice',
      })
    );
  });

  it('reuses the same idempotency key when the same event is retried', async () => {
    const fetchMock = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(null, { status: 202 })
    );
    const sender = createResendProjectMemberEmailSender({
      apiKey: 'test-resend-api-key',
      from: 'notifications@example.com',
      fetchImplementation: fetchMock as typeof fetch,
    });
    const message = buildMessage();

    await sender.send(message);
    await sender.send(message);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstHeaders = fetchMock.mock.calls[0]?.[1]?.headers;
    const secondHeaders = fetchMock.mock.calls[1]?.[1]?.headers;
    expect(firstHeaders).toMatchObject({
      'Idempotency-Key': `project-member-added:${notificationEventId}`,
    });
    expect(secondHeaders).toEqual(firstHeaders);
  });

  it('fails safely on provider errors without reading provider response data', async () => {
    const text = vi.fn(async () => 'recipient member@example.com rejected');
    const fetchMock = vi.fn(async () => ({ ok: false, status: 429, text }));
    const sender = createResendProjectMemberEmailSender({
      apiKey: 'test-resend-api-key',
      from: 'notifications@example.com',
      fetchImplementation: fetchMock as unknown as typeof fetch,
    });

    await expect(sender.send(buildMessage())).rejects.toThrow(
      'Resend email request failed with status 429.'
    );
    expect(text).not.toHaveBeenCalled();
  });

  it('aborts a request at the configured timeout', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      async (_url: FetchInput, init?: RequestInit) =>
        await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        })
    );
    const sender = createResendProjectMemberEmailSender({
      apiKey: 'test-resend-api-key',
      from: 'notifications@example.com',
      timeoutMs: 50,
      fetchImplementation: fetchMock as typeof fetch,
    });

    const rejection = expect(sender.send(buildMessage())).rejects.toThrow(
      'Resend email request timed out.'
    );
    await vi.advanceTimersByTimeAsync(50);
    await rejection;
  });

  it('skips delivery safely when either required setting is missing', async () => {
    const fetchMock = vi.fn();
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const missingApiKey = createResendProjectMemberEmailSender({
      from: 'notifications@example.com',
      fetchImplementation: fetchMock as typeof fetch,
    });
    const missingFrom = createResendProjectMemberEmailSender({
      apiKey: 'test-resend-api-key',
      fetchImplementation: fetchMock as typeof fetch,
    });
    const blankSettings = createResendProjectMemberEmailSender({
      apiKey: '   ',
      from: '',
      fetchImplementation: fetchMock as typeof fetch,
    });

    await missingApiKey.send(buildMessage());
    await missingFrom.send(buildMessage());
    await blankSettings.send(buildMessage());

    expect(fetchMock).not.toHaveBeenCalled();
    expect(consoleWarn).toHaveBeenCalledTimes(3);
    expect(consoleWarn).toHaveBeenCalledWith(
      'warn. project member email delivery skipped; Resend is not configured'
    );
  });

  it('reports missing credentials to durable-delivery callers', async () => {
    const transport = createResendEmailTransport({
      missingConfiguration: 'throw',
    });

    await expect(transport.send(buildMessage())).rejects.toMatchObject({
      message: 'Resend email delivery is not configured.',
      details: { kind: 'configuration' },
    });
  });
});
