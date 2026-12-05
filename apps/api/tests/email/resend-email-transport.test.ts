import { describe, expect, it, vi } from 'vitest';
import type {
  HtmlEmailMessage,
  ResendHostedTemplateMessage,
} from '../../src/lib/email/email-transport';
import { createResendEmailTransport } from '../../src/routes/api/projects/project-member-email';

type FetchInput = string | URL | Request;

function createTransport(fetchImplementation: typeof fetch) {
  return createResendEmailTransport({
    apiKey: 'test-resend-api-key',
    from: 'Alice <notifications@example.com>',
    fetchImplementation,
  });
}

describe('Resend email transport serialization', () => {
  it('preserves the existing HTML request body', async () => {
    const fetchMock = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(JSON.stringify({ id: 'email-1' }), { status: 202 })
    );
    const message: HtmlEmailMessage = {
      kind: 'html',
      to: 'member@example.com',
      subject: 'Project access added',
      text: 'You now have access.',
      html: '<p>You now have access.</p>',
      idempotencyKey: 'project-member-added:notification-1',
    };

    await createTransport(fetchMock as typeof fetch).send(message);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer test-resend-api-key',
      'Content-Type': 'application/json',
      'Idempotency-Key': message.idempotencyKey,
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      from: 'Alice <notifications@example.com>',
      to: ['member@example.com'],
      subject: 'Project access added',
      text: 'You now have access.',
      html: '<p>You now have access.</p>',
    });
  });

  it('serializes a hosted template alias with string and number variables', async () => {
    const fetchMock = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(JSON.stringify({ id: 'email-2' }), { status: 202 })
    );
    const message: ResendHostedTemplateMessage = {
      kind: 'resend-template',
      to: 'member@example.com',
      templateAlias: 'weekly-project-report',
      templateVariables: {
        RECIPIENT_NAME: 'Taylor',
        PROJECT_NAME: 'Apollo',
        COMPLETED_COUNT: 12,
        PROGRESS_PERCENT: 75,
      },
      idempotencyKey: 'weekly-project-report:notification-2',
    };

    await createTransport(fetchMock as typeof fetch).send(message);

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      from: 'Alice <notifications@example.com>',
      to: ['member@example.com'],
      template: {
        id: 'weekly-project-report',
        variables: {
          RECIPIENT_NAME: 'Taylor',
          PROJECT_NAME: 'Apollo',
          COMPLETED_COUNT: 12,
          PROGRESS_PERCENT: 75,
        },
      },
    });
  });

  it('excludes HTML fields from hosted-template requests', async () => {
    const fetchMock = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(null, { status: 202 })
    );
    const message = {
      kind: 'resend-template',
      to: 'member@example.com',
      templateAlias: 'work-item-assignment',
      templateVariables: { RECIPIENT_NAME: 'Taylor' },
      idempotencyKey: 'work-item-assignment:notification-3',
      subject: 'Must not be sent',
      text: 'Must not be sent',
      html: '<p>Must not be sent</p>',
      react: 'Must not be sent',
    } as unknown as ResendHostedTemplateMessage;

    await createTransport(fetchMock as typeof fetch).send(message);

    const [, init] = fetchMock.mock.calls[0]!;
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toHaveProperty('template');
    expect(body).not.toHaveProperty('subject');
    expect(body).not.toHaveProperty('text');
    expect(body).not.toHaveProperty('html');
    expect(body).not.toHaveProperty('react');
  });

  it('serializes special template values without client-side escaping', async () => {
    const fetchMock = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(null, { status: 202 })
    );
    const templateVariables = {
      LESS_THAN_TITLE: 'Latency p95 < 200ms',
      GREATER_THAN_TITLE: 'Node 20 > Node 18',
      GENERIC_TITLE: 'Use List<T>',
      PUNCTUATION: `R&D says "ship" & 'verify'`,
      UNICODE: 'René — 東京',
      HTML_LIKE: '<strong>not pre-escaped</strong>',
      ACTION_URL: 'https://alice.example/work-items/1?a=1&b=2',
      PROGRESS_PERCENT: 75,
    } as const;

    await createTransport(fetchMock as typeof fetch).send({
      kind: 'resend-template',
      to: 'member@example.com',
      templateAlias: 'controlled-escaping-validation',
      templateVariables,
      idempotencyKey: 'controlled-escaping-validation:notification-1',
    });

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      template: { variables: templateVariables },
    });
  });

  it('keeps hosted request bodies and idempotency headers stable on retry', async () => {
    const fetchMock = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(null, { status: 202 })
    );
    const message: ResendHostedTemplateMessage = {
      kind: 'resend-template',
      to: 'member@example.com',
      templateAlias: 'work-item-status-change',
      templateVariables: {
        RECIPIENT_NAME: 'Taylor',
        PREVIOUS_STATUS: 'To Do',
        NEXT_STATUS: 'In Progress',
      },
      idempotencyKey: 'work-item-status-change:notification-4',
    };
    const transport = createTransport(fetchMock as typeof fetch);

    await transport.send(message);
    await transport.send(message);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = fetchMock.mock.calls[0]![1]!;
    const second = fetchMock.mock.calls[1]![1]!;
    expect(second.body).toBe(first.body);
    expect(second.headers).toEqual(first.headers);
    expect(second.headers).toMatchObject({
      'Idempotency-Key': message.idempotencyKey,
    });
  });

  it('uses a persisted sender override instead of mutable transport configuration', async () => {
    const firstFetch = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(null, { status: 202 })
    );
    const secondFetch = vi.fn(
      async (_input: FetchInput, _init?: RequestInit) =>
        new Response(null, { status: 202 })
    );
    const message: ResendHostedTemplateMessage = {
      kind: 'resend-template',
      to: 'member@example.com',
      from: 'Persisted <notifications@example.com>',
      templateAlias: 'work-item-assignment',
      templateVariables: { RECIPIENT_NAME: 'Taylor' },
      idempotencyKey: 'work-item-assignment:notification-5',
    };

    await createResendEmailTransport({
      apiKey: 'first-key',
      from: 'Changed One <changed-one@example.com>',
      fetchImplementation: firstFetch as typeof fetch,
    }).send(message);
    await createResendEmailTransport({
      apiKey: 'second-key',
      from: 'Changed Two <changed-two@example.com>',
      fetchImplementation: secondFetch as typeof fetch,
    }).send(message);

    expect(firstFetch.mock.calls[0]![1]!.body).toBe(
      secondFetch.mock.calls[0]![1]!.body
    );
    expect(
      JSON.parse(String(firstFetch.mock.calls[0]![1]!.body))
    ).toMatchObject({ from: 'Persisted <notifications@example.com>' });
  });

  it('fails safely when a persisted sender is unavailable', async () => {
    const fetchMock = vi.fn();
    const transport = createResendEmailTransport({
      apiKey: 'test-resend-api-key',
      from: 'Changed <changed@example.com>',
      fetchImplementation: fetchMock as typeof fetch,
    });

    await expect(
      transport.send({
        kind: 'resend-template',
        to: 'member@example.com',
        from: null,
        templateAlias: 'work-item-assignment',
        templateVariables: { RECIPIENT_NAME: 'Taylor' },
        idempotencyKey: 'work-item-assignment:notification-6',
      })
    ).rejects.toThrow('Resend email delivery is not configured.');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
