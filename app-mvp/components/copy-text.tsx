'use client';

import { useState } from 'react';
import { Check, Copy } from '@/lib/icons';

/**
 * A value with a Copy button beside it. An account number typed from one app
 * into a banking app is where transfers go wrong, so it is one tap instead.
 */
export function CopyText({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (an old browser, or not allowed): the value is still on
      // screen to select by hand, so say nothing.
    }
  }

  return (
    <span className="copy-text">
      <span>{value}</span>
      <button type="button" onClick={copy} aria-label={copied ? `${label} copied` : `Copy ${label}`}>
        {copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
      </button>
    </span>
  );
}
