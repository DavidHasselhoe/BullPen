'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SavedDivePreview } from '@/app/api/ai/deep-dive/route';

/** The reader's saved deep dives, and deleting one. Shared by the old list and the new one. */
export function useSavedDives({ enabled = true }: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery<{ dives?: SavedDivePreview[]; error?: string }>({
    queryKey: ['deep-dive-list'],
    queryFn: () => fetch('/api/ai/deep-dive').then((r) => r.json()),
    staleTime: 30_000,
    enabled,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch('/api/ai/deep-dive', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error(String(res.status));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['deep-dive-list'] }),
  });
  return {
    dives: data?.dives ?? [],
    isLoading,
    // The route answers a failure as { error }, which must not read as "no deep dives yet".
    failed: isError || !!data?.error,
    refetch,
    remove: remove.mutate,
    /** The dive whose delete just failed, so its row can say so. */
    removeFailedId: remove.isError ? remove.variables : undefined,
    removing: remove.isPending,
  };
}
