'use client';

import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@repo/ui/lib/utils';

type IssueMarkdownProps = {
  readonly content: string;
  readonly className?: string;
};

const components: Components = {
  a({ href, children, ...props }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary font-medium break-all hover:underline"
        {...props}
      >
        {children}
      </a>
    );
  },
  p({ children, ...props }) {
    return (
      <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...props}>
        {children}
      </p>
    );
  },
  ul({ children, ...props }) {
    return (
      <ul className="my-2 ml-4 list-disc space-y-1" {...props}>
        {children}
      </ul>
    );
  },
  ol({ children, ...props }) {
    return (
      <ol className="my-2 ml-4 list-decimal space-y-1" {...props}>
        {children}
      </ol>
    );
  },
  pre({ children, ...props }) {
    return (
      <pre
        className="bg-muted/60 border-border/50 my-3 overflow-x-auto rounded-lg border p-3 font-mono text-xs"
        {...props}
      >
        {children}
      </pre>
    );
  },
  code({ className, children, ...props }) {
    const isBlock = Boolean(className);
    if (isBlock) {
      return (
        <code className={cn(className, 'font-mono text-xs')} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="bg-muted border-border/50 rounded border px-1 py-0.5 font-mono text-[0.85em]"
        {...props}
      >
        {children}
      </code>
    );
  },
};

export function IssueMarkdown({
  content,
  className,
}: Readonly<IssueMarkdownProps>) {
  return (
    <div className={cn('text-foreground text-sm leading-relaxed', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
