'use client';

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { FollowIcon } from '@/components/icons/follow';
import { FollowOnIcon } from '@/components/icons/follow-on';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';

interface FollowStats {
  followers: number;
  following: number;
  isFollowing: boolean;
}

interface FollowButtonProps {
  /** URL segment from `/users/[username]`: actual username or user UUID (for users without a username). */
  profileSlug: string;
  targetUserId: string;
  /** Just the button, no follower counts beside it (member cards show their own). */
  compact?: boolean;
  className?: string;
}

export function FollowButton({ profileSlug, targetUserId, compact = false, className }: FollowButtonProps) {
  const { t } = useTranslation('user');
  const { user, isAuthenticated } = useAuth();
  const [stats, setStats] = useState<FollowStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const isOwnProfile = user?.id === targetUserId;

  useEffect(() => {
    if (!isAuthenticated || isOwnProfile || !profileSlug) {
      setLoading(false);
      return;
    }
    fetch(`/api/social/follow/${encodeURIComponent(profileSlug)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setStats({ followers: d.followers, following: d.following, isFollowing: d.isFollowing });
      })
      .finally(() => setLoading(false));
  }, [profileSlug, isAuthenticated, isOwnProfile]);

  // Optimistic: the button shows the new state at once, and goes back with a
  // message if the server refuses. fetch() doesn't throw on a 4xx or 5xx, so
  // before this a refused follow looked like it had worked.
  const handleToggle = async () => {
    if (!stats || pending) return;
    setPending(true);
    setFailed(false);
    const optimistic = { ...stats, isFollowing: !stats.isFollowing, followers: stats.isFollowing ? stats.followers - 1 : stats.followers + 1 };
    setStats(optimistic);
    try {
      const method = stats.isFollowing ? 'DELETE' : 'POST';
      const res = await fetch(`/api/social/follow/${encodeURIComponent(profileSlug)}`, { method });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setStats(stats);
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  if (!isAuthenticated || isOwnProfile || loading || !profileSlug) return null;

  return (
    <div className={cn('flex items-center gap-3', className)}>
      {/* Follower counts */}
      {stats && !compact && (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>
            <strong className="text-foreground">{stats.followers}</strong> {t('followButtonFollowersCount', { count: stats.followers })}
          </span>
          <span>
            <strong className="text-foreground">{stats.following}</strong> {t('followButtonFollowingCount')}
          </span>
        </div>
      )}

      <Button
        size="sm"
        variant={stats?.isFollowing ? 'outline' : 'default'}
        onClick={handleToggle}
        aria-busy={pending}
        className={cn('gap-1.5', compact ? 'h-8 px-2.5' : 'min-w-[100px]')}
      >
        {stats?.isFollowing ? (
          <><FollowOnIcon className="h-3.5 w-3.5" />{t('followButtonFollowingState')}</>
        ) : (
          <><FollowIcon className="h-3.5 w-3.5" />{t('followButtonFollowState')}</>
        )}
      </Button>
      {failed && <p role="alert" className="text-xs text-red-500 dark:text-red-400">{t('followButtonFailed')}</p>}
    </div>
  );
}
