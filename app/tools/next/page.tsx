import { HubNext } from '@/components/tools-next/HubNext';
import { getHubAnswers } from '@/lib/tools/hub-answers';

/** The answers change with the day, so never a copy from build time. */
export const dynamic = 'force-dynamic';

export default async function ToolsNextPage() {
  return <HubNext answers={await getHubAnswers()} />;
}
