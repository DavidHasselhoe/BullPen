import { SITE_URL } from '@/lib/site';

/**
 * A schema.org JSON-LD block. `<` is escaped because values come from the
 * database (companies, members of Congress, funds, AI-written headlines), and
 * a `</script>` inside one would end the tag early.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c') }} />;
}

/**
 * schema.org BreadcrumbList: Google shows the trail ("BullPen > Stocks >
 * NVIDIA") in place of the raw URL in results. The last item is the page
 * itself. Names are English: crawlers get the English render, and the script
 * is invisible to readers.
 */
export function BreadcrumbJsonLd({ items }: { items: Array<{ name: string; path: string }> }) {
  return (
    <JsonLd
      data={{
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: item.name,
          item: `${SITE_URL}${item.path}`,
        })),
      }}
    />
  );
}
