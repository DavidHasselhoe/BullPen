'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/use-auth';
import { signOut } from '@/lib/auth/auth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { ProfileIcon } from '@/components/icons/profile';
import { SettingsIcon } from '@/components/icons/settings';
import { SignOutIcon } from '@/components/icons/sign-out';
import { SpinnerIcon } from '@/components/icons/spinner';
import { AdminIcon } from '@/components/icons/admin';
import { BillingIcon } from '@/components/icons/billing';
import { ProIcon } from '@/components/icons/pro';
import { BugIcon } from '@/components/icons/bug';
import { ReportIcon } from '@/components/icons/report';
import { InviteIcon } from '@/components/icons/invite';
import { HelpIcon } from '@/components/icons/help';
import { InviteDialog } from '@/components/navigation/InviteDialog';
import { ProfileModal } from '@/components/user/ProfileModal';
import { ProfileAvatar, getUserDisplayName, getUserInitials } from '@/components/user/ProfileAvatar';
import { ProBadge } from '@/components/billing/ProBadge';
import { ReportFeedbackDialog } from '@/components/feedback/ReportFeedbackDialog';
import { isAdmin, isPro, tierFromUser } from '@/lib/billing/tier';
import { startPortal } from '@/lib/billing/checkout';
import { PRICING } from '@/lib/billing/entitlements';
import { cn } from '@/lib/utils';

interface UserMenuProps {
  // The landing page locally overrides its own theme (see LandingClient), but
  // DropdownMenuContent portals to document.body, outside that scope, where
  // only <html>'s app-wide theme (ThemeProvider) applies — a mismatch either
  // direction: a signed-in 'light'-theme user on the landing's dark mode, or
  // any guest (<html> defaults dark) on the landing's now-default light mode.
  // Mutually exclusive; set by Nav.tsx only, based on the landing's own
  // current theme.
  forceDark?: boolean;
  forceLight?: boolean;
  // Controlled open state — lets Navigation.tsx close this menu when another
  // header dropdown (notifications, pinned tickers) opens. Uncontrolled when omitted.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function UserMenu({ forceDark = false, forceLight = false, open, onOpenChange }: UserMenuProps = {}) {
  const { t } = useTranslation('navigation');
  const router = useRouter();
  const { user, isLoading, isAuthenticated } = useAuth();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);

  // Settings > Privacy & security sends people here to edit who sees their profile.
  useEffect(() => {
    const open = () => setProfileOpen(true);
    window.addEventListener('profile:open', open);
    return () => window.removeEventListener('profile:open', open);
  }, []);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    const result = await signOut();
    if (result.success) {
      // AuthProvider's SIGNED_OUT listener already clears the query cache
      // and flips isAuthenticated, so a client-side transition is safe here
      // — no need for a full reload.
      router.push('/');
      return;
    }
    setIsSigningOut(false);
  };

  const handleManageSubscription = async () => {
    setPortalLoading(true);
    const result = await startPortal();
    // Comped/admin accounts have no Stripe customer — fall back to pricing.
    window.location.href = result.url || '/upgrade';
  };

  // Show Sign In/Sign Up when loading or logged out (optimistic: most visitors are logged out)
  if (isLoading || !isAuthenticated || !user) {
    return (
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push('/login')}
          className="transition-all hover:scale-105 hover:bg-accent/50"
        >
          {t('navSignIn')}
        </Button>
        <Button
          size="sm"
          onClick={() => router.push('/register')}
          className="transition-all hover:scale-105 active:scale-95"
        >
          {t('navSignUp')}
        </Button>
      </div>
    );
  }

  const displayName = getUserDisplayName(user);
  const tier = tierFromUser(user.account_tier, user.role, user.pro_bonus_until);
  const userIsAdmin = isAdmin(tier);
  const userIsPro = isPro(tier);

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="relative h-9 w-9 rounded-full p-0 focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={t('navAccountMenuAriaLabel')}
        >
          <ProfileAvatar
            avatarUrl={user.avatar_url}
            displayName={displayName}
            fallback={getUserInitials(user)}
            tier={user.account_tier ?? 1}
            size="md"
            showTooltip={false}
            showCrown={false}
            className="h-9 w-9"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className={cn('w-56', forceDark && 'dark', forceLight && 'landing-force-light')}
        align="end"
        forceMount
      >
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium leading-none">{displayName}</p>
              {userIsPro ? (
                <ProBadge />
              ) : (
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('navFreeBadge')}
                </span>
              )}
            </div>
            <p className="text-xs leading-none text-muted-foreground">
              {user.email}
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            setProfileOpen(true);
          }}
          className="cursor-pointer"
        >
          <ProfileIcon className="mr-2 h-4 w-4" />
          <span>{t('navProfile')}</span>
        </DropdownMenuItem>
        {/* Settings was reachable only through the unlabelled gear in the nav. */}
        <DropdownMenuItem
          onClick={() => window.dispatchEvent(new CustomEvent('settings:open', { detail: {} }))}
          className="cursor-pointer"
        >
          <SettingsIcon className="mr-2 h-4 w-4" />
          <span>{t('navSettings')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setInviteOpen(true)} className="cursor-pointer items-start">
          <InviteIcon className="mr-2 mt-0.5 h-4 w-4" />
          <span className="flex flex-col gap-0.5">
            <span>{t('navInviteFriends')}</span>
            <span className="text-xs text-muted-foreground">{t('navInviteFriendsSub')}</span>
          </span>
        </DropdownMenuItem>

        {userIsPro ? (
          <DropdownMenuItem
            onClick={handleManageSubscription}
            disabled={portalLoading}
            className="cursor-pointer"
          >
            {portalLoading ? (
              <SpinnerIcon className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <BillingIcon className="mr-2 h-4 w-4" />
            )}
            <span>{t('navManageSubscription')}</span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onClick={() => router.push('/upgrade')}
            className="cursor-pointer items-start"
          >
            <ProIcon className="mr-2 mt-0.5 h-4 w-4 text-primary" />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium text-primary">{t('navTryProFree', { days: PRICING.trialDays })}</span>
              <span className="text-xs text-muted-foreground">{t('navTryProFreeSub')}</span>
            </span>
          </DropdownMenuItem>
        )}

        {userIsAdmin && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[11px] uppercase tracking-widest text-muted-foreground font-semibold">
              {t('navAdminLabel')}
            </DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => router.push('/admin/costs')}
              className="cursor-pointer"
            >
              <AdminIcon className="mr-2 h-4 w-4" />
              <span>{t('navAiCosts')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => router.push('/admin/feedback')}
              className="cursor-pointer"
            >
              <ReportIcon className="mr-2 h-4 w-4" />
              <span>{t('navFeedbackLabel')}</span>
            </DropdownMenuItem>
          </>
        )}

        <DropdownMenuSeparator />
        {/* Was linked only from the landing footer, so signed-in people never found it. */}
        <DropdownMenuItem onClick={() => router.push('/help')} className="cursor-pointer">
          <HelpIcon className="mr-2 h-4 w-4" />
          <span>{t('navHelpCenter')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setFeedbackOpen(true)}
          className="cursor-pointer"
        >
          <BugIcon className="mr-2 h-4 w-4" />
          <span>{t('navReportBugOrIdea')}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleSignOut}
          disabled={isSigningOut}
          className="cursor-pointer"
        >
          {isSigningOut ? (
            <SpinnerIcon className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <SignOutIcon className="mr-2 h-4 w-4" />
          )}
          <span>{t('navSignOut')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
      <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} />
      <ReportFeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </DropdownMenu>
  );
}