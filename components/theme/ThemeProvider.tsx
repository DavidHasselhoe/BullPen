'use client';

import { useEffect } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { isDarkTheme } from './theme-choice';

/**
 * ThemeProvider
 * Applies the theme ('dark' or 'light') to the HTML element.
 *
 * Light unless the account saved dark (isDarkTheme): guests and new accounts
 * arrive from the light landing page, and a jump to a black app read as a
 * different product. The root layout server-renders the same rule from the
 * signed-in profile, so neither side flashes the other theme before this runs.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();

  useEffect(() => {
    // Until auth resolves, keep what the server rendered.
    if (isLoading) return;
    const root = document.documentElement;
    const dark = isDarkTheme(user?.settings);
    if (root.classList.contains('dark') === dark) return;
    const apply = () => { root.classList.toggle('dark', dark); };
    // Paper and Night cross-fade the page as one picture (DESIGN.md §6, The Theme Fade).
    if (root.classList.contains('look-next') && document.startViewTransition
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply);
    else apply();
  }, [user, isLoading]);

  return <>{children}</>;
}
