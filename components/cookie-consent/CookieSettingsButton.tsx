'use client';

import type { ComponentProps } from 'react';
import { openCookieSettings } from '@/lib/cookie-consent/storage';

/** For the English-only marketing and legal pages; Settings has its own translated button. */
export function CookieSettingsButton(props: Omit<ComponentProps<'button'>, 'type' | 'onClick' | 'children'>) {
  return (
    <button type="button" {...props} onClick={openCookieSettings}>
      Cookie settings
    </button>
  );
}
