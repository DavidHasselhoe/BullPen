'use client';

import { GraduationCap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AuthGate } from '@/components/ui/AuthGate';

/** The Academy's sign-in wall: gated routes in app/academy/layout.tsx, and the Pro courses a signed-out visitor opens. */
export function AcademySignInGate() {
  const { t } = useTranslation('academy');
  return (
    <AuthGate
      source="academy"
      icon={<GraduationCap className="h-7 w-7" />}
      title={t('academyLayoutSignInTitle')}
      description={t('academyLayoutSignInDescription')}
    />
  );
}
