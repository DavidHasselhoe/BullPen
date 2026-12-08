/**
 * Who sees what of "Today on your stocks". One place, imported by both
 * /api/holdings/insight and useHoldingInsight, so the button and the server
 * can't disagree (CLAUDE.md, "Mutations never fail silently").
 *
 * Pro: a new fact every day, and "Another one" up to PRO_DAILY_INSIGHTS.
 * Free: one full fact a week, spent on the first visit whose best fact is of a
 * high-surprise type (or late in the week, so a week never passes with none).
 * Other days show which kind of fact is waiting. Loosen it here if upgrades
 * from the gate stay at zero (the plan's "one number" to turn).
 *
 * Pure; the redemption itself is recorded like lib/billing/free-peek.ts.
 */

export const PRO_DAILY_INSIGHTS = 3;
export const FREE_INSIGHTS_PER_WEEK = 1;
/**
 * A fact of a type this surprising is worth the free week's look: in facts.ts
 * TYPE_WEIGHT that is a red day, the day's move explained, a Congress trade or a
 * twin bet (the plan's "high-surprise fact").
 */
export const FREE_HIGH_SURPRISE_TYPE_WEIGHT = 7;
/** From Friday (ET) an unspent free look opens on any fact. */
const FREE_FALLBACK_WEEKDAY = 5;

/** Pro may ask for another fact today. Shared by the POST route and the card's button. */
export function canSeeAnother(pro: boolean, shownToday: number): boolean {
  return pro && shownToday < PRO_DAILY_INSIGHTS;
}

/** A free account sees today's fact in full: its weekly look is unspent and today is worth it. */
export function freeOpensToday(usedThisWeek: number, typeWeight: number, weekdayET: number): boolean {
  if (usedThisWeek >= FREE_INSIGHTS_PER_WEEK) return false;
  return typeWeight >= FREE_HIGH_SURPRISE_TYPE_WEIGHT || weekdayET >= FREE_FALLBACK_WEEKDAY || weekdayET === 0;
}
