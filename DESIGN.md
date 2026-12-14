---
name: BullPen
description: A confident, jargon-free trading desk for beginner-to-intermediate investors
colors:
  signal-emerald: "oklch(0.765 0.177 163)"
  signal-red: "oklch(0.704 0.191 22)"
  landing-accent: "oklch(0.72 0.17 152)"
  landing-accent-ink: "oklch(0.18 0.04 152)"
  info: "oklch(0.75 0.15 250)"
  warn: "oklch(0.78 0.13 80)"
  bg-dark: "oklch(0.145 0.008 162)"
  surface-dark: "oklch(0.205 0.007 162)"
  surface-2-dark: "oklch(0.269 0.006 162)"
  border-dark: "oklch(1 0 0 / 10%)"
  ink-dark: "oklch(0.985 0 0)"
  muted-dark: "oklch(0.708 0 0)"
  bg-light: "oklch(1 0 0)"
  surface-light: "oklch(0.97 0 0)"
  border-light: "oklch(0.922 0 0)"
  ink-light: "oklch(0.145 0 0)"
  muted-light: "oklch(0.556 0 0)"
typography:
  display:
    fontFamily: "var(--font-geist-sans), -apple-system, sans-serif"
    fontSize: "clamp(3rem, 8vw, 6.5rem)"
    fontWeight: 700
    lineHeight: 0.98
    letterSpacing: "-0.04em"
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
  2xl: "18px"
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
    backgroundColor: "{colors.ink-dark}"
    textColor: "{colors.bg-dark}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.xl}"
    padding: "24px"
---

# Design System: BullPen

## 1. Overview

**Creative North Star: "The Confident Ledger"**

BullPen is a calm, neutral instrument that lets one color carry all the meaning. The base system — background, surface, border, text — is a disciplined grayscale ramp, light by default with dark one Settings toggle away, with almost no hue of its own (the faint 162° green tint in the dark neutrals is a whisper, not a statement). Against that quiet field, Signal Emerald does double duty: it's the brand's only real accent color on the landing page, and it's the literal "your position is up" signal everywhere a number can move. Nothing competes with it. Signal Red is its mirror for the down case. Everything else — buttons, cards, inputs, nav — is built to disappear so those two colors read instantly.

This system explicitly rejects Bloomberg-terminal density: dense, cryptic, jargon-heavy screens that assume professional training. Depth of data is fine; visual noise is not. Every surface favors a small number of clearly hierarchized things over showing everything at once, and every component is built to feel precise and responsive rather than soft, bouncy, or decorative.

**Key Characteristics:**
- One brand color (Signal Emerald), spent deliberately, not spread across the UI
- Light-by-default (dark in Settings), disciplined grayscale neutrals; the dark ramp carries a near-imperceptible green undertone
- Geist Sans carries structure everywhere, headlines included; no headline word is ever switched to an italic serif accent (The No Serif Accent Rule)
- Tabular, monospaced numerals wherever a price, percentage, or financial figure appears
- Flat surfaces at rest; depth is earned through interaction, not painted on by default

## 2. Colors

The palette is almost entirely achromatic — a grayscale ramp doing the structural work — with color spent only where it's meaningful: gains, losses, and the landing page's brand moment.

### Primary
- **Signal Emerald** (`oklch(0.765 0.177 163)` in product surfaces / `oklch(0.72 0.17 152)` as the landing page's tuned variant): the one color allowed to mean "good." Used for positive price/portfolio movement (`text-emerald-400` on stock and holdings surfaces), the landing hero's accent word, the primary CTA fill, live-price pulse indicators, and the AI-action glow/shimmer described below. The two OKLCH values are intentionally close, not identical — the landing page's is hand-tuned for its glow/gradient treatment; product surfaces use Tailwind's stock `emerald-400`. Treat them as the same signal, not two colors.

### Secondary
- **Info Blue** (`oklch(0.75 0.15 250)`): status pills and neutral informational callouts (e.g. changelog "improved" tags). Used sparingly, never as a CTA color.
- **Warn Amber** (`oklch(0.78 0.13 80)`): status pills for caution/attention states, same restrained usage as Info Blue.

### Neutral
- **Ink** (`oklch(0.985 0 0)` dark / `oklch(0.145 0 0)` light): primary text.
- **Muted Ink** (`oklch(0.708 0 0)` dark / `oklch(0.556 0 0)` light): secondary text, captions, descriptions.
- **Background** (`oklch(0.145 0.008 162)` dark / `oklch(1 0 0)` light): page canvas. Light unless the account saved dark in Settings (`isDarkTheme` in `components/theme/theme-choice.ts`, used by `app/layout.tsx`, `ThemeProvider` and onboarding), so landing, onboarding and the app read as one product. Accounts from before 2026-11-16 were backfilled to an explicit dark.
- **Surface** (`oklch(0.205 0.007 162)` dark / `oklch(0.97 0 0)` light): cards, popovers, dropdowns — one step off the page background.
- **Border** (`oklch(1 0 0 / 10%)` dark / `oklch(0.922 0 0)` light): the quietest possible separator; borders should almost disappear at rest and only sharpen slightly on hover.

### Named Rules
**The One Signal Rule.** Emerald and red are reserved exclusively for financial direction (gain/loss), the landing brand accent, and primary AI-generation buttons (see §5 Buttons — "AI action buttons"). Money a company has confirmed it will pay you counts as financial direction: an announced dividend reads `+$4.90` in emerald, while an estimate stays neutral, so on the Dividends card the color means "confirmed." They never appear as decoration, illustration fill, or a general UI state color beyond those earned exceptions — if something needs a new color for its own sake, it's a sign the design is reaching for effect instead of clarity.

**The Never-Color-Alone Rule.** Gains and losses are never conveyed by color alone. Direction is always reinforced with an icon, sign (+/−), or label, since red-green colorblindness is common among traders — this is a stated PRODUCT.md accessibility requirement, not a nice-to-have.

## 3. Typography

**Display Font:** Geist Sans (bold, tight tracking) for structural headlines. There is no accent face.
**Body Font:** Geist Sans
**Label/Mono Font:** Geist Mono, used specifically for numerals (`font-feature-settings: "tnum"`) — prices, percentages, tickers, and anywhere a column of numbers needs to align.

**Character:** A single confident sans (Geist) carries almost the entire interface — it reads modern and engineered, not decorative. Headlines are one typeface, one weight and one color: no word inside them is switched to a serif, italic or the accent color for emphasis.

### Hierarchy
- **Display** (700, `clamp(3rem, 8vw, 6.5rem)`, line-height 0.98, tracking -0.04em): landing hero headlines only. `text-wrap: balance` keeps line breaks even.
- **Title** (600, ~1.125rem, tight leading): card titles, section headers, modal headers.
- **Body** (400, 0.875rem, line-height 1.55): descriptions, paragraph copy. Caps at ~65-75ch measure in prose contexts.
- **Label** (500, 0.75rem): form labels, stat labels, badges — occasionally uppercase with wide tracking for status pills only, never as a default section eyebrow.

### The marketing ramp

The sizes above are the **product** register: dense screens where 14px body and a 18px title are correct, because the reader is scanning a table, not being addressed. The **marketing** surfaces (the landing page, `/get-started`, the changelog and the other logged-out pages, all scoped under `.bullpen-landing-root`) run one step larger throughout, because there the reader is being spoken to and the line lengths are much shorter:

- **Feature title** (700, 26px, tracking -0.025em): the headline on a feature row.
- **Section subhead** (700, 22px): sub-section headings inside a marketing section.
- **Lead** (400, 19px): a sentence introducing a section, sitting under a heading.
- **Marketing body** (400, 15px, line-height 1.6): paragraph copy on a marketing surface. This is the single most-used size on the landing page and the direct counterpart of the product register's 14px Body.
- **Marketing UI** (500, 16px): touch targets on marketing surfaces — mobile menu rows, list links.
- **Marketing display** (700, 28px): the largest non-hero heading.

This ramp existed in the code long before it was written down here, which meant every one of its sizes read as drift against a hierarchy that only ever described the product register. It is one system with two registers, not a violation of one.

**The Two-Registers Rule.** A marketing size never appears in product UI and a product size never appears in marketing copy. If a screen needs 15px body it is a marketing surface; if it needs 14px it is a product surface. Mixing them inside one screen is what makes a page feel assembled from two different products.
- **Numeric** (Geist Mono, tabular figures): every price, percentage, and financial statistic. This is a hard rule, not a style preference — misaligned numeral widths undermine the "confident ledger" feel immediately.

### Named Rules
**The No Serif Accent Rule.** No headline, on any surface, switches one word to an italic serif (or the accent color) for emphasis. BullPen used Instrument Serif italic this way until November 2026, then removed it from the landing page and afterwards from the app (onboarding, trial, invite, /upgrade, the About signature), because readers who know the trend take the italic-serif accent word as the mark of a generated page. The web font is no longer loaded. The only Instrument Serif left is the TTF baked into generated social images (OG cards, Instagram slides).

**The Tabular Numerals Rule.** Any rendered price, percentage, delta, or financial statistic uses Geist Mono with tabular figures. Proportional numerals in a price are a bug, not a style choice.

**The Name-First Rule.** Where a beginner picks or meets a stock for the first time (onboarding, search results, pickers, empty-state suggestions), the company name leads in Geist Sans and the ticker follows small, dim and in mono. People know "Apple", not "AAPL", and seeing the two together is how they learn the ticker the rest of the app uses. Drop the ticker line when it only repeats the name. Dense tables, the watchlist, holdings and charts keep the ticker first, because there the reader is scanning symbols they already know. The setup flow's `StockLabel` (`components/get-started/StepShell.tsx`) is the reference.

## 4. Elevation

Flat by default. Cards sit on a one-step-lighter surface with a barely-visible border (`border-border/60`, ~10% white in dark mode) and a near-invisible `shadow-sm` — depth is not painted on at rest. On hover, cards respond: the border sharpens slightly, the shadow deepens to `shadow-md`, and (where used) the card lifts `-2px`. The landing page's primary CTA is the one deliberate exception — it carries a genuine glow shadow at rest, because a single glowing CTA earns its emphasis precisely because nothing else on the page glows.

### Shadow Vocabulary
- **Resting card** (`shadow-sm`, border `oklch(1 0 0 / 10%)`): the default state for every card/container. Reads as barely-there.
- **Hover card** (`shadow-md` + `shadow-black/20`, border sharpened to full opacity, `translateY(-2px)`, 200ms ease): the interactive response, not the default.
- **CTA glow** (`0 12px 32px -10px var(--accent-glow), inset 0 1px 0 oklch(1 0 0 / 0.3)`): the landing page's single primary CTA button.
- **AI action glow** (`.animate-ai-glow` in `globals.css`: `0 8px 24px -8px var(--brand-glow), 0 0 0 1px var(--brand-soft)`): the product-register counterpart, toned down (no inset highlight) and using the same `--brand`/`--brand-glow`/`--brand-soft` tokens as the landing CTA. Reserved for primary "start generation" AI buttons (Risk Analysis, Deep Dive, Portfolio Builder, Compare's "Explain Differences") — not secondary retry/regenerate actions, which keep the shimmer alone.

### Named Rules
**The Earned-Depth Rule.** Shadows exist to answer "what happens when I touch this," not to decorate a surface at rest. If a shadow is visible before any interaction and it isn't the landing CTA or a primary AI-action button, it's wrong.

## 5. Components

### Buttons
Three button languages by register, and the split is intentional, not an inconsistency.
- **Product buttons** (`rounded-md`, 8px): compact, `h-9` default height, tight `active:scale-[0.97]` press feedback, 150-200ms transitions. Variants: `default` (solid ink-colored fill), `outline`, `secondary`, `ghost`, `link`, `destructive`. Feel: precise and responsive — fast, engineered feedback with no bounce.
- **Landing CTA buttons** (`rounded-full`, pill, 999px): looser and more physical — `translateY(-1px)` lift on hover, `translateY(1px) scale(0.99)` on press, a continuous subtle shimmer sweep on the primary variant, genuine glow shadow. This is the first place BullPen allows itself to feel a little showy, because it's a single, rare, top-of-funnel moment.
- **AI action buttons** (`.animate-ai-sweep` + `.animate-ai-glow` in `globals.css`, applied on top of a normal `rounded-md` product button — shape doesn't change, only color/glow do): the second earned exception to the One Signal Rule. A green→white→white→green diagonal shimmer (2.8s, plain alpha-composited gradient, not a blend mode — blend modes read as invisible on both near-black and near-white `default`-variant fills, which was a real bug in the first version) plus a static `--brand-glow` ring, both sourced from the same canonical `--brand`/`--brand-glow`/`--brand-soft` tokens the landing CTA uses. Reserved for primary "start generation" buttons only (Risk Analysis, Deep Dive, Portfolio Builder, Compare's "Explain Differences") — secondary retry/regenerate buttons get `.animate-ai-sweep` alone (visible shimmer, no glow), so emerald doesn't spread past the moments that earn it. Rationale: Bull/AI generation is as central to this product as the landing page's top-of-funnel moment, so it earns the same decorative language on the specific buttons that trigger it.

### Cards / Containers
- **Corner Style:** `rounded-xl` (14px) for cards; `rounded-md` (8px) for inputs and buttons; `rounded-full` reserved for pills and the landing CTA.
- **Background:** Surface neutral, one step off page background.
- **Shadow Strategy:** see Elevation — flat at rest, `shadow-md` + lift on hover.
- **Border:** `border-border/60` at rest, full `border-border` on hover.
- **Internal Padding:** 24px (`py-6`, `px-6` on header/content/footer).

### Inputs / Fields
- **Style:** `rounded-md`, `border-input`, `bg-background`, `shadow-sm`, 150ms transitions.
- **Focus:** border shifts to `ring` color, 2px focus ring at 30% opacity, background tints to `muted/20` — a soft, unmistakable focus state without a harsh outline.
- **Error / Disabled:** `aria-invalid` drives a destructive-colored border + ring; disabled drops to 50% opacity with `cursor-not-allowed`.

### Navigation
Sidebar/top nav uses the same neutral surface tokens as cards (`--sidebar`, one step off background), with active/hover states driven by the same `accent`/`accent-foreground` pair used for interactive product chrome — never the emerald signal color, which stays reserved for financial meaning.

### Owned and Watched Marks
- One sign everywhere a stock is the reader's: the white pill from `components/company/StockMark.tsx`, a check for "You own it", a bookmark for "Watching". Use `StockRelationTag` in rows and `StockMark` where only the icon fits. Never a logo ring or a one-off badge: a ring in the text or border color disappears on a light page.

### Page Width
Three widths, chosen by what the page is, so the header does not jump as people move around the app. Every in-app page wrapper uses the same side padding, `px-4 sm:px-6 lg:px-8`, so pages of one width start their content at exactly the same x.
- **Standard, `max-w-6xl` (1152px):** the default for card grids and mixed pages: Dashboard, Discover, Watchlist, Members, Tools, Market Calendar, Compare, Picks. Wide enough for four watchlist cards or seven calendar columns without truncating, narrow enough that a card row does not drift apart on a large monitor.
- **Wide, `max-w-7xl` (1280px):** data-dense pages with big tables or a chart beside side panels: Holdings, stock/ETF/asset pages, Heatmap. A loading skeleton uses the same width as the page it stands in for.
- **Reading, `max-w-3xl` (768px):** single-column lists and prose: Feed, Notifications, Price Alerts, Market Mood, profiles, AI chat, Deep Dive.
Form-first tools (Dividend calculator, Buy Here, Portfolio Builder at `max-w-4xl`) and Academy lessons (`max-w-2xl`, a lesson's reading measure) are deliberate exceptions. So is the Screener: it starts at Wide and grows past it only as far as the columns a person has turned on need (`ToolPage maxWidth`), so 30 columns on a 1920px monitor are not squeezed into 964px behind a scrollbar while 7 columns never stretch across the screen. A new page picks one of the three unless it is one of those.

### Numbers, Stat Cards and Charts
Adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0), reworded for BullPen.

**The Compared-To Rule.** A change always says what it is measured against: `+12% vs last month`, `+4.1% since you bought`, `-0.8% today`. A bare `+12%` makes a beginner guess the period. The label can live next to the number or in what frames it (a column header like `1D`, a card title like "Today"), but somewhere on the screen the reader can see the period without asking.

**The Plain Stat Rule.** A stat card is a label, one figure, and its change with what it compares to. No sparkline, mini bar, tally or decorative icon added to fill the card: they read as decoration and compete with the number. When a trend matters, it gets a real chart of its own.

**The Lead Chart Rule.** A screen has one main chart, and it is clearly the biggest data visual on it. Anything else that shows data is smaller and different in kind (a ranked list with thin bars, a short table), never a second chart of the same size beside it. Inside a chart, the series the reader came for carries the color (Signal Emerald or Red by direction, per the One Signal Rule), and comparison series such as a benchmark or last period sit in neutral steps of the gray ramp, so one line leads and the rest are context.

### Signature Component: The Topic Chip Headline
The landing hero (`components/landing/Hero.tsx`): "Finally understand" in bold Geist Sans, then one chip on its own line holding what BullPen explains ("the market", "your stocks", "earnings day"...). The chip is a soft emerald pill with an emerald dot, the word in ink Geist Sans at a lighter weight, notion.com's shape in the brand's one accent. It rotates once and rests on the first word, and nothing else on the line moves.

It replaced the serif accent headline in November 2026: a 2026-11-02 critique found the italic-serif word in a tinted pill was the page's strongest generated-landing tell, worse as the moving part of a rotation. The serif accent was later removed from every other page too (The No Serif Accent Rule).

## 6. Motion

One entrance animation, applied once, at page level. `<PageTransition>` (`components/ui/PageTransition.tsx`) wraps every route in the root layout and replays `.page-enter` (`globals.css`) on each client-side navigation: opacity 0 → 1 with 8px of upward travel over 240ms on `cubic-bezier(0.16, 1, 0.3, 1)`. Sections, cards and widgets below it get no entrance animation of their own — the page arrives as one object.

Everything else that moves is a response to something the user did (hover lift, press scale, accordion expand, a results panel replacing a loading screen) or a live state change (streaming text, a price tick). 150-300ms, transform and opacity only, ease-out on enter.

### Named Rules
**The landing demo exception (decided 2026-11-24).** The landing bento's live demos (`components/landing/Demos.tsx`) play once when each card first scrolls half into view: numbers count up and parts rise in. A critique flagged this against the rule below; David kept it on purpose. It is limited to those demo cards on the marketing page, it plays once, the server HTML and reduced motion show the final state, and it never rewinds a card already on screen. It is not a licence for section reveals anywhere else.

**The One-Entrance Rule.** A page animates in once, as a whole. If two animations are running on first paint — a container fading while its children slide in behind it — that is one too many, and it reads as slow no matter how each one is tuned individually. Staggered section reveals are the specific thing this rule exists to prevent: on data pages the content arrives asynchronously anyway, so a stagger animates skeletons, not information.

## 7. Do's and Don'ts

### Do:
- **Do** spend Signal Emerald / Signal Red only on financial direction (gains/losses), the landing brand moment, and primary AI-action buttons (see §5 Buttons) — everything else stays neutral.
- **Do** pair every gain/loss color with an icon, sign, or label — never color alone (PRODUCT.md accessibility requirement).
- **Do** render every price, percentage, and financial statistic in Geist Mono with tabular figures.
- **Do** keep cards and containers flat at rest; let `shadow-md` + hover lift be the only depth cue.
- **Do** use `rounded-full` pills only for the landing CTA and status pills — `rounded-md`/`rounded-xl` everywhere else.
- **Do** put explanatory/methodology copy (how a number is calculated, disclaimers, "how this works") behind an `Accordion` (`components/ui/accordion.tsx`), collapsed by default. A reader who wants the detail opens the row that answers their actual question; everyone else sees one line, not a paragraph.

- **Do** run the template check before calling a screen done: swap "BullPen" for another app's name in your head. If the screen would still fit that app, the copy and the moment that carries the color are not specific enough yet, so push them toward what only BullPen shows (your stocks, the plain-English explanation, the number that moved). From [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, CC BY 4.0.

### Don't:
- **Don't** build Bloomberg-terminal density — dense, cryptic, jargon-heavy screens that assume professional training. This is BullPen's named anti-reference from PRODUCT.md; every screen should favor a small number of clearly hierarchized things over showing everything at once.
- **Don't** render several paragraphs of always-visible explanatory text as a grid of static cards — it reads as clutter no matter how cleanly each card is styled. If it takes more than 2-3 sentences to explain, it belongs in a collapsed accordion (see the Do above), not a wall of always-on prose.
- **Don't** use `border-left`/`border-right` colored stripes as a card or list-item accent.
- **Don't** apply `background-clip: text` gradient text for emphasis — use Signal Emerald or weight/size instead.
- **Don't** introduce a third "meaningful" UI color beyond Signal Emerald/Red — Info Blue and Warn Amber are for status pills only, not general accents.
- **Don't** set a headline word in an italic serif or the accent color for emphasis, on any surface.
- **Don't** paint a visible shadow on a surface at rest outside the landing CTA — depth is earned on hover, not decorative.
- **Don't** let the landing hero's `clamp(48px, 8vw, 104px)` display size grow further — it already sits above the general 6rem/96px display ceiling; treat that as the outer bound, not a floor to build on.

## 8. In review: Paper and Night (`/holdings/next` only)

A new look for My Holdings, being built in phases on the review route. The source is `docs/design/holdings-redesign/`. **Sections 1 to 7 still govern every other screen, the live `/holdings` included.** When David approves it, these rules move into the sections above and the tokens move into `app/globals.css`. Until then, don't copy them to another page.

**Tokens.** `app/holdings/next/paper-night.css` is the only place they live. It re-values the existing shadcn tokens while `.paper-night` is on the page, so shared components and portaled menus follow without edits. Paper is a warm ivory page with a slightly lighter card and green-black ink. Night is a deep blue-black. Both are opaque at the page and card level; chips and dividers in Night are white at low alpha.

**What it changes:**
- **Display face.** Section and card titles, Bull's note and the large figures use `--font-display`: Newsreader, upright, weight 500, in Paper, and Geist in Night. The one big headline sentence stays in Geist in both, as the board draws it. The display face sets whole titles and whole figures. The No Serif Accent Rule still holds: never one word, never italic. Tables, prices in rows, labels and controls stay in Geist and Geist Mono.
- **Pale tints on the map.** Today's map fills a holding's box with gain or loss mixed into the card color, 36% at most, always with ▲/▼ and the percentage in the box. This is financial direction, so the One Signal Rule still holds.
- **A first-visit sequence.** The One-Entrance Rule gets one exception: on the first visit of the day the headline counts, the light comes up, the line draws and Bull's note resolves, once. Every later visit renders settled. Reduced motion always renders settled.

**Text and mark are different steps.** `--gain` and `--loss` are for lines, bars and dots (3:1 and up). Text uses `--gain-text` and `--loss-text` (4.5:1 and up on the page, the card and a chip). `--neutral` and `--info` are dot colors in Paper and are too light for small text there.

**A theme switch fades.** The whole page cross-fades over 600ms as one picture, with the browser's own view transition. Never animate the color tokens themselves: controls with their own color transition fall behind, and their text disappears against the background for a moment. With reduced motion it switches at once.
