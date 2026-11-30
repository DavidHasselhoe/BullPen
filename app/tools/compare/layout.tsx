import type { Metadata } from 'next';
import { getToolMetadata } from '@/lib/tools/tools-config';

const tool = getToolMetadata('compare');

// Template restated: a plain string title here stopped "%s | BullPen" for the
// pair pages under it (app/tools/compare/[pair]), as in app/tools/layout.tsx.
export const metadata: Metadata = tool ? { ...tool, title: { default: tool.title, template: '%s | BullPen' } } : {};

export default function CompareLayout({ children }: { children: React.ReactNode }) {
  return children;
}
