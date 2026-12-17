---
name: BullPen
description: A confident, jargon-free trading desk for beginner-to-intermediate investors
colors:
  paper-bg: "oklch(0.972 0.01 85)"
  paper-surface: "oklch(0.99 0.006 85)"
  paper-chip: "oklch(0.945 0.014 85)"
  paper-border: "oklch(0.89 0.014 85)"
  paper-ink: "oklch(0.21 0.025 160)"
  paper-body: "oklch(0.38 0.02 150)"
  paper-muted: "oklch(0.5 0.015 130)"
  paper-gain-text: "oklch(0.45 0.1 158)"
  paper-gain: "oklch(0.56 0.12 158)"
  paper-loss-text: "oklch(0.52 0.18 30)"
  paper-loss: "oklch(0.6 0.18 30)"
  night-bg: "oklch(0.165 0.012 265)"
  night-surface: "oklch(0.205 0.014 265)"
  night-chip: "oklch(1 0 0 / 0.06)"
  night-border: "oklch(1 0 0 / 0.11)"
  night-ink: "oklch(0.97 0.003 265)"
  night-body: "oklch(0.82 0.008 265)"
  night-muted: "oklch(0.69 0.012 265)"
  night-gain-text: "oklch(0.82 0.15 163)"
  night-gain: "oklch(0.77 0.17 163)"
  night-loss-text: "oklch(0.74 0.17 22)"
  night-loss: "oklch(0.7 0.19 22)"
  landing-accent: "oklch(0.765 0.177 163)"
  landing-accent-ink: "oklch(0.18 0.04 163)"
typography:
  display:
    fontFamily: "var(--font-display)"
    fontWeight: 500
  headline:
    fontFamily: "var(--font-geist-sans), -apple-system, sans-serif"
    fontSize: "clamp(40px, 5.4vw, 66px)"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "-0.03em"
  body:
    fontFamily: "var(--font-geist-sans), -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "var(--font-geist-sans), -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
  numeric:
    fontFamily: "var(--font-geist-mono), ui-monospace, monospace"
    fontFeature: "tnum"
  scale:
    title: "1.125rem"
    marketing-body: "15px"
    marketing-ui: "16px"
    marketing-lead: "19px"
    marketing-subhead: "22px"
    marketing-title: "26px"
    marketing-display: "28px"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  card: "18px"
  stage: "20px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.landing-accent}"
    textColor: "{colors.landing-accent-ink}"
    rounded: "{rounded.pill}"
    padding: "12px 20px"
  button-default:
    backgroundColor: "{colors.paper-ink}"
    textColor: "{colors.paper-bg}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.card}"
    padding: "24px"
---

# Design System: BullPen

<!-- impeccable:design-map -->
Name: BullPen
Colors: primary: paper-gain-text oklch(0.45 0.1 158); neutral: paper-bg oklch(0.972 0.01 85); primary: paper-gain oklch(0.56 0.12 158); primary: paper-loss-text oklch(0.52 0.18 30) (+20 more in the sidecar)
Fonts: var(--font-display) (display); var(--font-geist-sans) (headline, body, label); var(--font-geist-mono) (numeric)
Spacing: xs 8px, sm 12px, md 16px, lg 24px, xl 32px
Radius: sm 6px, md 8px, lg 10px, xl 14px, card 18px, stage 20px, pill 999px
North Star: "The Confident Ledger"
Rules:
- The One Signal Rule. Emerald and red are reserved for financial direction (gain/loss), the landing brand accent, and primary AI-generation buttons (see §5 Buttons, "AI action buttons").
- The Never-Color-Alone Rule. Gains and losses are never conveyed by color alone.
- The Text-Or-Mark Rule. Pick the token by what it draws: `-text` for words and figures, the plain token for strokes and fills.
- (+9 more)
Elevation:
- Segment thumb: 0 1px 2px oklch(0 0 0 / 0.08), 0 4px 12px -4px oklch(0 0 0 / 0.12)
- AI action glow: .animate-ai-glow
- (+3 more)
Don't:
- Don't build Bloomberg-terminal density: dense, cryptic, jargon-heavy screens that assume professional training.
- Don't hardcode palette colors (`zinc-*`, `gray-*`, `white`, `black`, `emerald-*`, `red-*`) in a component.
- Don't render several paragraphs of always-visible explanatory text as a grid of static cards.
- Don't use `border-left`/`border-right` colored stripes as a card or list-item accent.
- Don't apply `background-clip: text` gradient text for emphasis.
- Don't introduce a third "meaningful" UI color beyond the signal pair.
- Don't set one headline word in a serif, an italic, or the accent color for emphasis, on any surface.
- Don't paint a visible shadow on a surface at rest outside the exceptions in §4.
- Don't let the landing hero's `clamp(48px, 8vw, 104px)` display size grow further.
Map: app/holdings/next
Map: components/holdings-next/
Map: components/landing/landing-styles.css
Map: app/globals.css
Map: components/theme/theme-choice.ts
Map: app/layout.tsx
Map: components/get-started/StepShell.tsx
Map: components/company/StockMark.tsx
Full: .impeccable/design-full.md (read a section when you need its detail)
