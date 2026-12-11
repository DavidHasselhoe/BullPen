import type { IconComponent } from '@/components/icons/create-icon';
import type { TFunction } from 'i18next';
import { HomeIcon } from '@/components/icons/home';
import { DiscoverIcon } from '@/components/icons/discover';
import { AcademyIcon } from '@/components/icons/academy';
import { HoldingsIcon } from '@/components/icons/holdings';
import { WatchlistOnIcon } from '@/components/icons/watchlist-on';

/**
 * Single source of truth for the primary destinations, shared by the desktop
 * header nav ([Navigation.tsx]) and the mobile bottom tab bar ([MobileTabBar.tsx]).
 */
export interface NavItem {
  name: string;
  href: string;
  icon: IconComponent;
}

/** The app's primary top-level navigation, translated like any other UI copy. */
export function getNavItems(t: TFunction): NavItem[] {
  return [
    { name: t('navHome'), href: '/dashboard', icon: HomeIcon },
    { name: t('navDiscover'), href: '/discover', icon: DiscoverIcon },
    { name: t('navAcademy'), href: '/academy', icon: AcademyIcon },
    { name: t('navMyHoldings'), href: '/holdings', icon: HoldingsIcon },
    { name: t('navWatchlist'), href: '/watchlist', icon: WatchlistOnIcon },
  ];
}
