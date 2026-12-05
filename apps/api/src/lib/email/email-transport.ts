type BaseEmailMessage = {
  readonly to: string;
  readonly idempotencyKey: string;
  /** Persisted sender override for retry-stable outbox requests. */
  readonly from?: string | null;
};

export type HtmlEmailMessage = BaseEmailMessage & {
  readonly kind: 'html';
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  readonly templateAlias?: never;
  readonly templateVariables?: never;
};

export type ResendTemplateVariable = string | number;

export type ResendHostedTemplateMessage = BaseEmailMessage & {
  readonly kind: 'resend-template';
  readonly templateAlias: string;
  readonly templateVariables: Readonly<Record<string, ResendTemplateVariable>>;
  readonly subject?: never;
  readonly text?: never;
  readonly html?: never;
  readonly react?: never;
};

export type EmailMessage = HtmlEmailMessage | ResendHostedTemplateMessage;

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

export class EmailTransportError extends Error {
  constructor(
    message: string,
    readonly details: {
      readonly kind: 'http' | 'timeout' | 'network' | 'configuration';
      readonly status?: number;
    }
  ) {
    super(message);
    this.name = 'EmailTransportError';
  }
}
