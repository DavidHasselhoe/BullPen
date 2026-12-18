/**
 * The crypto, currency and commodity page in Paper and Night. Served at
 * /asset/[slug] in the /next preview (middleware.ts); the old page stays at
 * ../page.tsx until the switch.
 */
import AssetPageNext from './AssetPageNext';

export default function AssetNextPage() {
  return <AssetPageNext />;
}
