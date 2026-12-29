---
name: BullPen
description: A confident, jargon-free trading desk for beginner-to-intermediate investors
colors:
  # Paper (light) and Night (dark). Until the switch they live in
  # app/globals.css under html.look-next (see section 8); then they become
  # :root and .dark.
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
    # Titles and big figures: Newsreader in Paper, Geist in Night.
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

> **Paper and Night is the design for every page.** It is being rolled out behind `/next` (section 8): production still shows the old white and black values until every page is done. Build new UI with the tokens (`bg-card`, `text-muted-foreground`, `text-gain-text`...) and it is right in both.

## 1. Overview

**Creative North Star: "The Confident Ledger"**

BullPen is a calm, warm instrument that lets one pair of colors carry all the meaning. Light is **Paper**: a warm ivory page, a slightly lighter card and green-black ink, like a well-printed ledger. Dark is **Night**: a deep blue-black with soft white ink. Both are quiet on purpose. Against that field, Signal Emerald means "up" and Signal Red means "down", everywhere a number can move. Nothing competes with them. Everything else (buttons, cards, inputs, nav) is built to disappear so those two read instantly.

My Holdings (`app/holdings/next`, `components/holdings-next/`) is the reference page: a page opens with one plain sentence that says what matters today, then one lead visual, then the details. Every other page is remade in the same family.

This system explicitly rejects Bloomberg-terminal density: dense, cryptic, jargon-heavy screens that assume professional training. Depth of data is fine; visual noise is not. Every surface favors a small number of clearly hierarchized things over showing everything at once, and every component is built to feel precise and responsive rather than soft, bouncy, or decorative.

**Key Characteristics:**
- One signal pair (emerald up, red down), spent on direction, not spread across the UI
- Light by default (Paper), dark one Settings toggle away (Night)
- A display face for titles and big figures (Newsreader in Paper, Geist in Night), set on whole titles only, never one accent word
- Geist Sans for the interface; tabular figures wherever a number appears
- Flat surfaces at rest; depth is earned through interaction, not painted on by default

## 2. Colors

The neutrals do the structural work; color is spent only where it means something: gains, losses, and the landing page's brand moment.

### Primary
- **Signal Emerald and Signal Red.** Each comes in two steps per theme, because one value can't be both a readable text color and a strong mark on ivory:
  - **Text** (`--gain-text`, `--loss-text`; Tailwind `text-gain-text`, `text-loss-text`): any gain or loss in words or numbers. 4.5:1 and up on the page, a card and a chip.
  - **Mark** (`--gain`, `--loss`): lines, bars, dots and fills. 3:1 and up. Never small text in Paper.
- **Landing accent** (`--brand`, `oklch(0.765 0.177 163)` on the dark landing): the landing page's glow and CTA. `components/landing/landing-styles.css` maps its `--accent-*` names to the app's `--brand` tokens in `app/globals.css`, so marketing and product cannot drift apart. The same signal, not a second color.

### Secondary
- **Info** (`--info`) and **Neutral/Warn** (`--neutral`, text `--neutral-text`): status pills and calm states such as "Delayed". In Paper `--info` and `--neutral` are dot colors, too light for small text. Never a CTA color.

### Neutral
- **Ink** (`--foreground`): primary text and the default button fill.
- **Body** (`--body`): secondary text that is still meant to be read (sentences under a headline, card text).
- **Muted** (`--muted-foreground`): labels, captions, timestamps. 4.9:1 and up on every Paper surface.
- **Background** (`--background`): the page. Light unless the account saved dark in Settings (`isDarkTheme` in `components/theme/theme-choice.ts`, used by `app/layout.tsx`, `ThemeProvider` and onboarding).
- **Surface** (`--card`, `--popover`): cards, popovers and menus, one step off the page. Opaque in both themes.
- **Chip and segment** (`--muted`, `--secondary`, `--segment-on`): chips, toggles and the selected half of a segmented switch.
- **Border** (`--border`, `--border-subtle`): the quietest possible separator. In Night, borders and chips are white at low alpha.

### Named Rules
**The One Signal Rule.** Emerald and red are reserved for financial direction (gain/loss), the landing brand accent, and primary AI-generation buttons (see §5 Buttons, "AI action buttons"). Money a company has confirmed it will pay you counts as financial direction: an announced dividend reads `+$4.90` in emerald, while an estimate stays neutral. They never appear as decoration, illustration fill, or a general UI state color beyond those earned exceptions.

**The Never-Color-Alone Rule.** Gains and losses are never conveyed by color alone. Direction is always reinforced with ▲/▼, a sign (+/−), or a label, since red-green colorblindness is common among traders. This is a stated PRODUCT.md accessibility requirement.

**The Text-Or-Mark Rule.** Pick the token by what it draws: `-text` for words and figures, the plain token for strokes and fills. A hardcoded `text-emerald-400` or `bg-zinc-900` is a bug under Paper and Night: it skips the theme.

**The Pale Tint Rule.** A box can be filled with direction (Today's map, a heatmap cell) only as a pale mix into the card color, 36% at most, mixed in oklab, and always with ▲/▼ and the figure inside it.

## 3. Typography

**Display face:** `--font-display`. Newsreader (upright, weight 500, optical size) in Paper; Geist in Night. Page titles inside content, section and card titles, Bull's notes and big figures (the numbers line, a stat's value).
**Headline:** the one big sentence that opens a page ("You're up ▲ 1.12% today.") is Geist, 40px on phones and up to 66px, as the Holdings board draws it.
**Body:** Geist Sans.
**Numbers:** tabular, lining figures everywhere. Geist Mono in rows, tables and tickers; the display face (with `font-variant-numeric: tabular-nums lining-nums`) for big figures.

**Character:** a printed ledger with a modern interface. The serif gives the big moments warmth; Geist keeps every control, label and row precise.

### Hierarchy
- **Headline** (Geist 500, `clamp(40px, 5.4vw, 66px)`, line-height 1.02, tracking -0.03em, Night 600 and -0.04em): one per page at most. `text-wrap: balance`.
- **Display figure** (display face, 21px phone / 28px desktop): the numbers under a headline.
- **Title** (display face 500, ~1.125rem to 1.25rem): card titles, section headers.
- **Body** (Geist 400, 0.875rem, line-height 1.55): descriptions, paragraph copy. Caps at ~65-75ch in prose.
- **Label** (Geist 500, 0.75rem): form labels, stat labels, badges. Uppercase with wide tracking for status pills only, never as a default section eyebrow.

### The marketing ramp

The sizes above are the **product** register: dense screens where 14px body and an 18px title are correct, because the reader is scanning a table, not being addressed. The **marketing** surfaces (the landing page, `/get-started`, the changelog and the other logged-out pages, all scoped under `.bullpen-landing-root`) run one step larger throughout:

- **Feature title** (700, 26px, tracking -0.025em): the headline on a feature row.
- **Section subhead** (700, 22px): sub-section headings inside a marketing section.
- **Lead** (400, 19px): a sentence introducing a section, sitting under a heading.
- **Marketing body** (400, 15px, line-height 1.6): paragraph copy on a marketing surface.
- **Marketing UI** (500, 16px): touch targets on marketing surfaces, such as mobile menu rows and list links.
- **Marketing display** (700, 28px): the largest non-hero heading.

**The Two-Registers Rule.** A marketing size never appears in product UI and a product size never appears in marketing copy. Mixing them inside one screen is what makes a page feel assembled from two different products.

### Named Rules
**The Whole-Title Rule (replaces the No Serif Accent Rule).** The display face sets whole titles and whole figures, upright. No headline, on any surface, switches one word to a serif, an italic, or the accent color for emphasis. BullPen used an Instrument Serif italic accent word until November 2026 and removed it because readers take it as the mark of a generated page. A whole title in Newsreader is a typeface choice; one word in it is a trick. The only Instrument Serif left is the TTF baked into generated social images.

**The Tabular Numerals Rule.** Any rendered price, percentage, delta, or financial statistic uses tabular figures. Proportional numerals in a price are a bug, not a style choice.

**The Name-First Rule.** Where a beginner picks or meets a stock for the first time (onboarding, search results, pickers, empty-state suggestions), the company name leads in Geist Sans and the ticker follows small, dim and in mono. Drop the ticker line when it only repeats the name. Dense tables, the watchlist, holdings and charts keep the ticker first, because there the reader is scanning symbols they already know. The setup flow's `StockLabel` (`components/get-started/StepShell.tsx`) is the reference.

## 4. Elevation

Flat by default. Cards sit on the surface color with a quiet border and no shadow at rest. On hover, a card's border sharpens toward the muted ink, a soft shadow appears (`0 10px 30px -18px oklch(0 0 0 / 0.3)`) and it lifts 1px. In Night, a large stage (the lead chart's panel) may carry a faint top highlight (`inset 0 1px 0 oklch(1 0 0 / 0.08)`) and a near-invisible white gradient; that is the surface, not a shadow.

### Shadow Vocabulary
- **Resting card:** border only.
- **Hover card:** the soft shadow above, border sharpened, `translateY(-1px)`, 200ms.
- **Segment thumb:** `0 1px 2px oklch(0 0 0 / 0.08), 0 4px 12px -4px oklch(0 0 0 / 0.12)`: the selected half of a switch is a small raised object.
- **CTA glow:** the landing page's single primary CTA.
- **AI action glow** (`.animate-ai-glow`, or `.hn-ai` on Holdings): primary "start generation" AI buttons only.

### Named Rules
**The Earned-Depth Rule.** Shadows exist to answer "what happens when I touch this," not to decorate a surface at rest. The exceptions are the landing CTA, a primary AI-action button and a segment thumb.

## 5. Components

### Buttons
Three button languages by register, and the split is intentional.
- **Product buttons** (`rounded-md`, 8px; toolbar toggles and chips `rounded-full`): compact, `h-9` default height, `active:scale-[0.97]` press feedback, 150-200ms transitions. Variants: `default` (solid ink fill), `outline`, `secondary`, `ghost`, `link`, `destructive`. On touch screens a control is 44px high, or grows its tap area without changing how it looks (`.hn-hit`).
- **Landing CTA buttons** (`rounded-full`): `translateY(-1px)` lift on hover, `translateY(1px) scale(0.99)` on press, a subtle shimmer on the primary variant, a glow shadow. A single, rare, top-of-funnel moment.
- **AI action buttons** (`.animate-ai-sweep` + `.animate-ai-glow`): the second earned exception to the One Signal Rule, on primary "start generation" buttons only (Risk Analysis, Deep Dive, Portfolio Builder, Compare's "Explain Differences"). Retry and regenerate buttons get the sweep alone.

### Segmented switch
Two or three options in a `--secondary` pill with a sliding `--segment-on` thumb (`.hn-thumb`, 0.45s). The views it switches cross-fade (opacity 0.35s). Save the choice to the account when it is a view preference.

### Cards / Containers
- **Corner Style:** 18px for cards, 20px for the lead stage, `rounded-md` (8px) for inputs and buttons, `rounded-full` for pills.
- **Background:** `--card`, one step off the page.
- **Border:** `--border` at rest, sharpened on hover.
- **Internal Padding:** 20-24px.
- **Opening:** a card starts with one plain sentence that comes from the reader's data; details open on click.

### Inputs / Fields
- **Style:** `rounded-md`, `border-input`, `bg-background`, 150ms transitions.
- **Focus:** a solid 2px ring in `--ring` with 2px offset on keyboard focus. The half see-through 1px ring falls under 3:1 on ivory.
- **Error / Disabled:** `aria-invalid` drives a destructive-colored border + ring; disabled drops to 50% opacity with `cursor-not-allowed`.

### Navigation
Nav uses the same surface tokens as cards, with active/hover states from `accent`/`accent-foreground`, never the signal colors.

### Owned and Watched Marks
- One sign everywhere a stock is the reader's: the pill from `components/company/StockMark.tsx`, a check for "You own it", a bookmark for "Watching". Use `StockRelationTag` in rows and `StockMark` where only the icon fits. Never a logo ring or a one-off badge.

### Page Width
Three widths, chosen by what the page is, so the header does not jump as people move around the app. Every in-app page wrapper uses the same side padding, `px-4 sm:px-6 lg:px-8`.
- **Standard, `max-w-6xl` (1152px):** card grids and mixed pages: Dashboard, Discover, Watchlist, Members, Tools, Market Calendar, Compare, Picks.
- **Wide, `max-w-7xl` (1280px):** data-dense pages with big tables or a chart beside side panels: Holdings, stock/ETF/asset pages, Heatmap. A loading skeleton uses the same width as the page it stands in for.
- **Reading, `max-w-3xl` (768px):** single-column lists and prose: Feed, Notifications, Price Alerts, Market Mood, profiles, AI chat, Deep Dive.
Form-first tools (Dividend calculator, Buy Here, Portfolio Builder at `max-w-4xl`) and Academy lessons (`max-w-2xl`) are deliberate exceptions. So is the Screener: it starts at Wide and grows only as far as the columns a person has turned on need (`ToolPage maxWidth`).

### Numbers, Stat Cards and Charts
Adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0), reworded for BullPen.

**The Compared-To Rule.** A change always says what it is measured against: `+12% vs last month`, `+4.1% since you bought`, `-0.8% today`. The label can live next to the number or in what frames it, but somewhere on the screen the reader can see the period without asking.

**The Numbers Line.** Key figures sit in one row under the headline, display face, thin rules between them, no boxes (Holdings' `Ledger`). Two by two on phones. Each label has a `TermTooltip`.

**The Plain Stat Rule.** A stat is a label, one figure, and its change with what it compares to. No sparkline, mini bar or decorative icon added to fill it.

**The Lead Chart Rule.** A screen has one main chart, clearly the biggest data visual on it. Anything else is smaller and different in kind. Inside a chart, the series the reader came for carries the color, and comparison series (a benchmark, last period) are dashed or neutral on the same y-scale.

### Signature Component: the Opening Sentence
A page opens with a sentence about the reader's own situation, not a page title: "You're up ▲ 1.12% today." on Holdings, with one line under it saying what it is compared with and how fresh the prices are. A soft light in the signal color sits behind the figure, sized by how big the move is (`.hn-light`). Then Bull's note: what Bull noticed, in the display face, with "Ask a follow-up". Not every page has a figure to lead with; those open with the plainest true sentence about what the page shows.

The landing hero keeps its own signature, the Topic Chip Headline (`components/landing/Hero.tsx`): "Finally understand" then one rotating chip ("the market", "your stocks"...).

## 6. Motion

One entrance animation, applied once, at page level. `<PageTransition>` (`components/ui/PageTransition.tsx`) replays `.page-enter` (`globals.css`) on each client-side navigation: opacity 0 → 1 with 8px of upward travel over 240ms on `cubic-bezier(0.16, 1, 0.3, 1)`. Sections and cards below it get no entrance animation of their own.

Everything else that moves is a response to something the user did (hover lift, press scale, accordion expand, a results panel replacing a loading screen) or a live state change (streaming text, a price tick). 150-300ms, transform and opacity only, ease-out on enter.

### Named Rules
**The First-Visit Sequence.** The One-Entrance Rule's main exception. On the first visit of the day to a page with an opening sentence, the figure rolls to its value (1.1s), the light comes up behind it, the lead chart's line draws (1.1s), and Bull's note resolves word by word. Once. Later visits that day render settled (`components/holdings-next/first-visit.ts`), but what the reader sets off still moves (another range, the map switch). Reduced motion always renders settled.

**The landing demo exception (decided 2026-11-24).** The landing bento's live demos (`components/landing/Demos.tsx`) play once when each card first scrolls half into view. Limited to those cards; the server HTML and reduced motion show the final state.

**The Theme Fade.** Switching light and dark cross-fades the whole page over 600ms as one picture, with the browser's view transition. Never animate the color tokens themselves: controls with their own color transition fall behind and their text disappears for a moment. Reduced motion switches at once.

**The One-Entrance Rule.** Apart from the two exceptions above, a page animates in once, as a whole. Staggered section reveals are what this rule exists to prevent: on data pages the content arrives asynchronously anyway, so a stagger animates skeletons, not information.

## 7. Do's and Don'ts

### Do:
- **Do** spend Signal Emerald / Signal Red only on financial direction, the landing brand moment, and primary AI-action buttons.
- **Do** use the `-text` step for gain and loss words and figures, the plain step for marks.
- **Do** pair every gain/loss color with ▲/▼, a sign, or a label.
- **Do** use tabular figures for every price, percentage, and financial statistic.
- **Do** open a page with what matters to this reader today, then one lead visual, then details.
- **Do** keep cards flat at rest; let the hover shadow and 1px lift be the only depth cue.
- **Do** put explanatory/methodology copy behind an `Accordion` (`components/ui/accordion.tsx`), collapsed by default.
- **Do** run the template check before calling a screen done: swap "BullPen" for another app's name in your head. If the screen would still fit that app, push it toward what only BullPen shows (your stocks, the plain-English explanation, the number that moved). From [unslop](https://github.com/heydamir/unslop), CC BY 4.0.

### Don't:
- **Don't** build Bloomberg-terminal density: dense, cryptic, jargon-heavy screens that assume professional training. BullPen's named anti-reference from PRODUCT.md.
- **Don't** hardcode palette colors (`zinc-*`, `gray-*`, `white`, `black`, `emerald-*`, `red-*`) in a component. Use the tokens, so Paper and Night both work.
- **Don't** render several paragraphs of always-visible explanatory text as a grid of static cards.
- **Don't** use `border-left`/`border-right` colored stripes as a card or list-item accent.
- **Don't** apply `background-clip: text` gradient text for emphasis.
- **Don't** introduce a third "meaningful" UI color beyond the signal pair. Info and Neutral are for status only.
- **Don't** set one headline word in a serif, an italic, or the accent color for emphasis, on any surface.
- **Don't** paint a visible shadow on a surface at rest outside the exceptions in §4.
- **Don't** let the landing hero's `clamp(48px, 8vw, 104px)` display size grow further.

## 8. Rollout: the `/next` preview

Every page has been remade in Paper and Night. Which look a request gets is one rule in `lib/look.ts`. `NEW_LOOK_DEFAULT` is true on the preview deployment and locally, false in production, so merging `preview` to `main` switches nobody. Until the switch, production keeps the old white (`:root`) and black (`.dark`) values:

- **Turning it on and off.** Opening `/next` or `/next/<any path>` sets the `bp_look=next` cookie and lands on that page. `/holdings/next` does the same and lands on `/holdings`. `/next/off` goes back to the old look. In production before the switch, every page shows a small "New look preview" pill with a way out. `middleware.ts` handles all three.
- **What changes in preview.** `app/layout.tsx` puts `look-next` on `<html>`; `app/globals.css` re-values the shadcn tokens under `html.look-next` (and on `/holdings/next`'s own `.paper-night` wrapper), loads Newsreader as `--font-display`, adds the paper grain and the solid focus ring. In preview, `/holdings` serves the new Holdings page. Signed-out stock and content pages skip the CDN copy so they can render in the new look.
- **The switch, step 1.** Set `NEW_LOOK_DEFAULT` to `true`. Everyone gets the new look, the CDN copies (`app/cached-stock`, `app/cached-page`) render in it, the pill stops showing, and `/next/off` still gives the old look (cookie `bp_look=old`). Undo by putting the line back. Check with `npx tsx scripts/test-look.ts`.
- **The switch, step 2, after 1-2 quiet weeks.** The `html.look-next` values become `:root` and `.dark`; `lib/look.ts`, the cookie, the pill and the `/next` routes go; each `<page>/next` replaces its old page; and this section is deleted. Per page: `docs/design/holdings-redesign/HANDOFF.md`.
- **Hardcoded colors.** In preview, `app/globals.css` points Tailwind's `emerald`, `green`, `red` and `amber` 400-700 and `white` at Paper's tokens (light only: Night's gain and loss already equal emerald-400 and red-400), so old components follow without an edit and production keeps its colors. It can't tell text from fill, so it uses the text step for both, and a hover from 500 to 600 no longer changes. Hex colors in chart code are not reached. Moving each component to real tokens is part of its page's remake.
- **Remaking a page.** The new version must not reach production either. Build it beside the old one (at `<page>/next`, as Holdings did in `app/holdings/next`) and let `middleware.ts` serve it at the real address while the cookie is on.
