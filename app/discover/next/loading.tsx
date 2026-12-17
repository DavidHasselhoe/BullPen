import { Skeleton } from '@/components/ui/skeleton';

/** While the server gathers the first screen: the opening's shape, so nothing jumps when it lands. */
export default function DiscoverNextLoading() {
  return (
    <div aria-hidden className="container mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-9 w-full rounded-lg sm:w-72" />
      </div>
      <div className="pb-7 pt-4 sm:pb-9 sm:pt-10">
        <Skeleton className="h-[52px] w-[min(100%,680px)] sm:h-[66px]" />
        <Skeleton className="mt-5 h-4 w-[min(100%,560px)]" />
        <Skeleton className="mt-2 h-4 w-[min(80%,420px)]" />
      </div>
      <Skeleton className="mb-8 h-16 w-[min(100%,620px)] sm:mb-10" />
      <div className="grid grid-cols-2 border-y border-border lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="hn-cell">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-3 h-7 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-12 h-[520px] rounded-[20px] sm:mt-16 sm:h-[480px]" />
    </div>
  );
}
