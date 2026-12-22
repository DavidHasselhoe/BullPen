import { NextRequest, NextResponse } from 'next/server';
import { getShareById } from '@/lib/shares/get-share';
import { renderShareCard } from '@/lib/render/share-card';

export const runtime = 'nodejs';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await context.params;
  const share = await getShareById(id);
  if (!share) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return renderShareCard(share);
}
