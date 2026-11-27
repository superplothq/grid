'use client';

import { type ComponentProps, type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';

const variantClassName = {
  primary: 'button button-primary',
  outline: 'button',
};

function subscribe() {
  return () => {};
}

export function CopyButton({
  text,
  label = 'Copy prompt',
  copiedLabel = 'copied ✓',
  variant,
  oneLine = false,
  resetAfterMs = 2600,
  className,
  onClick,
  ...props
}: Omit<ComponentProps<'button'>, 'children'> & {
  text: string;
  label?: ReactNode;
  copiedLabel?: ReactNode;
  variant?: keyof typeof variantClassName;
  oneLine?: boolean;
  resetAfterMs?: number;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => 'clipboard' in navigator,
    () => false,
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timeout = window.setTimeout(() => setCopied(false), resetAfterMs);
    return () => window.clearTimeout(timeout);
  }, [copied, resetAfterMs]);

  return (
    <button
      type="button"
      {...props}
      className={[variant && variantClassName[variant], className].filter(Boolean).join(' ')}
      data-copy-button=""
      data-copy-ready={ready || undefined}
      data-copied={copied || undefined}
      onClick={(event) => {
        onClick?.(event);
        navigator.clipboard
          .writeText(oneLine ? text.replace(/\s+/g, ' ').trim() : text)
          .then(() => setCopied(true));
      }}
    >
      {copied ? copiedLabel : label}
    </button>
  );
}
