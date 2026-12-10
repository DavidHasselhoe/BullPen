'use client';

import type { IconComponent } from '@/components/icons/create-icon';
import { AcademyIcon } from '@/components/icons/academy';
import { AllocationIcon } from '@/components/icons/allocation';
import { AskBullIcon } from '@/components/icons/ask-bull';
import { ChartCandlesIcon } from '@/components/icons/chart-candles';
import { ChartLineIcon } from '@/components/icons/chart-line';
import { CourseBondsIcon } from '@/components/icons/course-bonds';
import { CourseFeesIcon } from '@/components/icons/course-fees';
import { CourseMindIcon } from '@/components/icons/course-mind';
import { CourseOptionsIcon } from '@/components/icons/course-options';
import { CourseRoutineIcon } from '@/components/icons/course-routine';
import { CourseSavingsIcon } from '@/components/icons/course-savings';
import { CourseTaxesIcon } from '@/components/icons/course-taxes';
import { DividendsIcon } from '@/components/icons/dividends';
import { EconomyIcon } from '@/components/icons/economy';
import { FedIcon } from '@/components/icons/fed';
import { FinancialsIcon } from '@/components/icons/financials';
import { FundsIcon } from '@/components/icons/funds';
import { GlobeIcon } from '@/components/icons/globe';
import { WhyTodayIcon } from '@/components/icons/why-today';
import { PriceDownIcon } from '@/components/icons/price-down';
import { PriceUpIcon } from '@/components/icons/price-up';
import { ReportIcon } from '@/components/icons/report';
import { RiskCheckIcon } from '@/components/icons/risk-check';
import { ValuationIcon } from '@/components/icons/valuation';

/** The `academy_courses.icon` column still holds the old lucide names; this maps each one to its BullPen drawing. */
const BY_NAME: Record<string, IconComponent> = {
  Activity: WhyTodayIcon,
  BarChart3: FinancialsIcon,
  Brain: CourseMindIcon,
  CandlestickChart: ChartCandlesIcon,
  FileText: ReportIcon,
  GitBranch: CourseOptionsIcon,
  Globe: GlobeIcon,
  Landmark: CourseBondsIcon,
  Layers: FundsIcon,
  LineChart: ChartLineIcon,
  ListChecks: CourseRoutineIcon,
  Percent: CourseFeesIcon,
  PieChart: AllocationIcon,
  PiggyBank: CourseSavingsIcon,
  Radar: EconomyIcon,
  Receipt: CourseTaxesIcon,
  Scale: ValuationIcon,
  ShieldAlert: RiskCheckIcon,
  Sparkles: AskBullIcon,
  TrendingDown: PriceDownIcon,
  TrendingUp: PriceUpIcon,
  Wallet: DividendsIcon,
};

/** Two courses share a lucide name but not a subject. */
const BY_SLUG: Record<string, IconComponent> = {
  'macro-basics': FedIcon,
};

export function CourseIcon({ name, slug, className }: { name: string; slug?: string; className?: string }) {
  const Cmp = (slug && BY_SLUG[slug]) || BY_NAME[name] || AcademyIcon;
  return <Cmp className={className} aria-hidden />;
}
