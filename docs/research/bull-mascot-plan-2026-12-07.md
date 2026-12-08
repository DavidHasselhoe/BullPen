# Bull mascot: inventory, discrepancies and plan (2026-12-07)

Comparison board (private artifact): https://claude.ai/artifact/Hju4K1ruVZEAzdhxMAMrWi
One-pose test brief: `docs/research/bull-mascot-test-brief-2026-12-07.md`, page for artists (private until David shares it): https://claude.ai/artifact/2jTaos76beRxhqrEQrMJmR

Status: discussion only. No mascot asset was redrawn, generated or replaced.

**Decision 2026-12-07 (David): direction B.** Keep the friendly cartoon bull. It exists on purpose: BullPen is for beginners, and the mascot is the one place the product is allowed to be warm rather than professional. The plan below now means: one artist redraws the cartoon as a single consistent, owned character (the 13 current poses are the brief's reference), then animation later. To make the nav logo and the mascot read as one family without losing the cartoon, the brief can borrow small things from the logo: the horn shape and the grey highlight. Worth one line in DESIGN.md so a later critique doesn't flag the mascot against PRODUCT.md's "closer to fintech than a friendly consumer toy".

## Summary

- BullPen has **two different bull characters**: the logo (solid silhouette, no face, grey highlight, tapered cuts) and the mascot (outlined cartoon with glasses). Nothing visual ties them together, and the new icon set (style A) is built on the logo, not the mascot.
- The mascot itself is **13 raster poses in two sets** that were drawn separately: an "Ask Bull" set (4, framed in a circle, heavier line) and an empty-state set (9, free-standing, thin line). Three poses exist twice (wave, thinking, magnifier).
- **The side panel eyes:** `bull-ai-wave.png` was replaced on 2026-09-02 (commit `372570cb`, "wasn't legible against dark backgrounds"). The new drawing has hollow ring pupils, a bigger muzzle and lines about twice as heavy. Every other pose has solid dot pupils. That file is what the Bull side panel shows when a chat is empty, and also the sign-in gate, AI terms gate and /upgrade.
- The full illustration is used as an **icon at 16 to 28px** in five places, where it is unreadable.
- There is **no vector source and no animation**. Masters are 500px PNGs.
- Recommendation: fix the side panel today with one line, then a **hybrid** path: Claude Design explores the direction, an illustrator draws one owned master sheet plus 12 states (about $1,500 to $4,000), and Rive animation of four states follows with the iOS launch (about $2,500 to $6,000).
- **Decision needed:** should the new Bull be the logo bull come to life, or today's friendly cartoon cleaned up?

## 1. Inventory

All mascot art lives in `public/illustrations/` as a 500x500 transparent PNG master (black line art) plus a 288x288 WebP that the app actually loads. The logo and app icons live in `public/`.

### Logo and app icons (the silhouette bull)

| File | Size | Where |
|---|---|---|
| `BullPenLogo.png` / `BullPenLogo-dark.png` | 452x452 PNG, black / pale | Nav bar (`Navigation.tsx`, 26px), landing (`landing/Atoms.tsx`), AI paywall (`AiPaywallContent.tsx`), Instagram slides (`lib/instagram/render/slides.tsx`) |
| `icon-light.png` / `icon-dark.png` | 180x180 | Favicons by colour scheme, JSON-LD logo (`app/layout.tsx`, `app/picks/[date]/page.tsx`) |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | opaque #f8f8f8 ground | PWA manifest (`app/manifest.ts`), push notification icon (`public/sw.js`) |
| `apple-touch-icon.png` | 180x180 opaque | iOS home screen |
| `badge-72.png` | 72x72 white silhouette | Android push badge |

### Ask Bull set (`components/ai/BullAiIcon.tsx`, framed in a circle)

| Pose | Where (render size) |
|---|---|
| `bull-ai-wave` | Bull side panel empty chat (`BullpenChat.tsx:725`, 120px; also inside `ChartAIPanel`), `AuthGate` (112px), `AiTermsGate` (96px), `/upgrade` (56px), holdings empty-state button and screener "Describe" button (22px) |
| `bull-ai-think` | Chat "thinking" status line (`BullpenChat.tsx:900`, 28px), landing demo (28px) |
| `bull-ai-glass` | Floating Ask Bull pill (`AIPanelToggle.tsx`, 92px, 40px on phones), landing Benefits (80px) |
| `bull-ai-idle` | Command palette (16px), chart toolbar (18px), `/tools/ai-chat` header (24px), `/upgrade` (36px) |

### Empty-state set (`components/ui/EmptyState.tsx` `POSE_SRC`, free-standing)

| Pose | Where |
|---|---|
| `bull-shrug` (default) | Empty watchlist (`app/watchlist/page.tsx`), heatmap empty, filtered notifications |
| `bull-search` | Screener "no matches" |
| `bull-thinking` | Deep Dive and portfolio risk empty states, `ProcessingScreen` while working (Compare, Deep Dive, CSV import, risk, Portfolio Builder) |
| `bull-celebrate` | `ProcessingScreen` complete, `LessonComplete`, Academy home, `UpgradeSuccessModal` |
| `bull-error` | 404, invalid stock/ETF/asset, Market Mood error |
| `bull-locked` | `ProGate`, `AiPaywallDialog` |
| `bull-sleeping` | No notifications, AI paywall when the Pro cap is reached |
| `bull-alert` | Price alerts empty state, Instagram earnings list slide |
| `bull-welcome` | Academy home |

### Not using the mascot

Emails (no images), the root OG image (`app/opengraph-image.tsx`, text only), onboarding (`components/get-started/*`), the per-message chat avatar. `content/founders-note.ts` has an empty image slot waiting for "the bull mascot". No Lottie, Rive, video or SVG mascot files exist.

## 2. Discrepancies

Measured on the 500px masters (median horizontal stroke run, alpha > 50%).

| # | Severity | Discrepancy | Where |
|---|---|---|---|
| 1 | High | **Side panel eyes.** `bull-ai-wave` (redrawn 2026-09-02) has hollow ring pupils; the other 12 poses have solid dot pupils. The pre-September file had dot pupils and matched. | Bull side panel, AuthGate, AiTermsGate, /upgrade |
| 2 | High | **Three line weights.** Empty-state set 2 to 3px, Ask Bull set 3 to 4px, redrawn wave 5px. Ink coverage 3 to 5% vs 6 to 9%. | All poses |
| 3 | High | **Logo and mascot are different characters.** Logo: filled silhouette, no face, no glasses, thick tapered horns, one grey highlight. Mascot: outline cartoon, glasses, thin crescent horns, no grey. | Nav logo vs every illustration |
| 4 | Medium | **Framed vs free-standing.** Ask Bull poses sit in a drawn circle that crops the arm and body; empty-state poses have no frame. | `bull-ai-*` |
| 5 | Medium | **Hair tuft comes and goes.** Tuft in the Ask Bull set, alert and celebrate; dashed brow instead in the other seven. | 10 poses |
| 6 | Medium | **Head size and crop vary.** Figure height 356px (shrug) to 445px (locked) in the same canvas. | Empty states in a row |
| 7 | High | **Full illustration used as an icon** at 16, 18, 22, 24 and 28px. A 3px line at 500px becomes about 0.1px at 16px. | Command palette, chart toolbar, screener/holdings buttons, AI chat header, chat thinking line |
| 8 | Medium | **Raster only.** 288px WebP drawn at 176px in `EmptyState` needs 352px on retina, so it is slightly upscaled. No vector master to edit or rig. | `public/illustrations` |
| 9 | Low | **Three dark-mode treatments.** `dark:invert` at 80% opacity (EmptyState, paywalls), 95% (Academy), 100% (BullAiIcon). The logo uses a separate dark file. | EmptyState, Academy, BullAiIcon |
| 10 | Medium | **Missing states.** No "answering" pose while Bull streams, no AI error pose, no head-only avatar, nothing in onboarding, no animation (David's Notion note asks for line-art idle loops). | Chat, onboarding |
| 11 | Medium | **Three poses drawn twice:** ai-wave / welcome, ai-think / thinking, ai-glass / search. Each pair differs in frame, weight and face. | 6 files |

Origin of the art is not recorded in the repo. The style and the September redraw (eyes changed while "fixing dark mode") look like image-model output; David knows. It matters for ownership (section 4a).

## 3. What it should become

### Inputs

- **PRODUCT.md:** "closer to a well-designed fintech product than a friendly consumer toy", "not corporate-safe or gamified", explain-don't-report, design for return visits.
- **DESIGN.md:** grayscale system, one signal colour (emerald/red) reserved for gain/loss, landing accent and AI-generation buttons; never as illustration fill. Respect reduced motion.
- **Icon redesign (memory, 2026-12-07):** style A approved for the full set: drawn from the logo, tapered cuts, one grey highlight on the edge. 25 of 26 icons done, including an approved **Ask Bull** icon.
- **Notion General Ideas (unchecked):** "Our app feels plain... we already have a bull mascot... I would like subtle animations, simple and idle animations that represent states of the page, certain action performed by the user or shown in results of an action... line-art idle animations." And: "Hire/commission a designer/animator to make simple drawing and animations for different states, actions etc."
- **ROADMAP.md:** designer/animator hire, suggested to bundle with mobile launch prep (App Store screenshots, onboarding polish).

### Character direction

Two honest directions. David chose **B** on 2026-12-07.

- **A. The logo bull come to life (not chosen).** Keep the logo's silhouette: thick tapered horns, the suit and tie shapes, the one grey highlight. Draw him as line art with a face for the states. Glasses are optional (they carry "studious", but the logo has none). This matches the icon set, reads as fintech rather than children's book, and makes the nav logo, the Ask Bull icon and the mascot one family.
- **B. Today's cartoon, cleaned up (chosen).** Keep the friendly glasses-and-big-muzzle bull, fix weights and details, add a grey highlight. Cheaper to brief (the 13 poses are the reference), warmer, but stays visually apart from the logo and closer to "friendly consumer toy".

Either way: line art in ink (inverting cleanly in dark mode), the grey highlight as the only accent, no emerald or red in the mascot (One Signal Rule), one stroke weight per render size.

### The 12 states

| State | Replaces | Where | Animated |
|---|---|---|---|
| Hello (wave) | ai-wave, welcome | Chat welcome, sign-in and AI terms gates, Academy home, first onboarding step | Wave loop |
| Idle | ai-idle | Chat header, AI chat page, /upgrade Bull card | Blink and breathe |
| Thinking | ai-think, thinking | Chat thinking line, ProcessingScreen, Deep Dive and risk empty states | Yes |
| Answering (new) | none | While Bull streams a reply, Why Today panel | Yes |
| Searching | ai-glass, search | Screener no matches, Ask Bull pill | Optional |
| Shrug | shrug | Empty watchlist, holdings, heatmap, notifications | No |
| Oops | error | 404, invalid symbol, failed load, AI error (new use) | No |
| Celebrate | celebrate | Lesson complete, upgrade success, first holding added (new) | Once, then rest |
| Locked | locked | Pro gate, AI paywall | No |
| Sleeping | sleeping | Markets closed, no notifications, AI quota reached | Optional |
| Alert | alert | Price alerts, push opt-in (new), Instagram | No |
| Head avatar (new) | none | 16 to 32px spots, chat message avatar. Or the icon set's Ask Bull icon | No |

Deliberately excluded: happy/sad reactions to the user's gains and losses. A bull cheering a stock move nudges trading and reads as gamified, which PRODUCT.md rules out.

## 4. Options

### (a) AI generation only

- **Tools good at one character across poses:** Google's Nano Banana Pro (multi-image reference, strong at editing a character), Recraft (style sets plus SVG output, which matters for line art), Midjourney (character/omni reference; consistent in a session but known for "cousin" faces across a turnaround), ChatGPT images (easy revisions in chat, drifts over a long thread). Sources: [Recraft comparison](https://www.recraft.ai/blog/best-ai-character-generators-2026) (vendor, ranks itself first), [Dreamina guide](https://dreamina.capcut.com/ai-image/ai-image-tools-character-consistency) (vendor too). No neutral benchmark exists; the honest test is to run the same pose list through two tools from one approved reference.
- **Keeping it on-model:** one approved reference sheet attached to every prompt, a fixed written spec (horns, eyes, glasses, tie, stroke), generate one pose at a time, reject drift, then trace or vectorize. The side panel eyes are exactly what happens without this.
- **Ownership:** the US Copyright Office's Part 2 report (Jan 2025) says output from prompts alone, even detailed iterative prompts, is not copyrightable; human-authored changes and arrangement can be ([USCO](https://www.copyright.gov/newsnet/2025/1060.html)). EU and Norwegian law also require a human author's own intellectual creation. Practical effect: a competitor could copy a purely AI-made mascot. The logo can still be protected as a trademark. Not legal advice. Tool terms: Midjourney gives paid users ownership but requires Pro or Mega for companies over $1M revenue ([Midjourney ToS](https://docs.midjourney.com/docs/terms-of-service)); Recraft paid plans grant commercial rights, free-tier images are public and Recraft's ([Recraft pricing](https://recraft.ai/pricing)).
- **Cost:** roughly $10 to $60 a month per tool. Any image tool in this environment costs credits, so nothing is generated without David's OK.
- **Limits:** raster output; still needs a redraw for clean vectors; AI cannot deliver a rigged Rive or Lottie file with states. AI video is not a lightweight interactive loop.

### (b) Commission an illustrator / animator

- **Where:** Dribbble (services and hiring, strong mascot portfolios), Contra (commission-free for the freelancer, many Rive/Lottie specialists), Behance (portfolio search, contact directly), Fiverr Pro (vetted tier, fixed packages), Upwork (wide range, more screening work).
- **Prices (ranges from listings and guides, not quotes):**
  - 2D mascot design: about $500 to $1,500 ([Pixune](https://pixune.com/blog/how-much-does-a-character-design-cost/)); full 2D character sheet with poses and expressions $1,000 to $5,000 ([RocketBrush](https://rocketbrush.com/blog/character-concept-art-cost-a-full-guide)); Dribbble listings start at $200 to $440 before poses ([Dribbble](https://dribbble.com/services/23856-Character-Mascot-Design)).
  - Hourly: Upwork's general illustrator figure is $15 to $30/h ([Upwork](https://upwork.com/hire/illustrators/cost/)); experienced character designers $60 to $150/h ([Twine](https://www.twine.net/blog/illustrator-hourly-rates-how-much-do-professional-illustrators-charge), [goLance](https://golance.com/hiring/best-freelance-illustrators-hourly-rate)).
  - Animation: Lottie micro-animations $50 to $200 each on Fiverr, $120 to $400 on Dribbble ([Dribbble Lottie](https://dribbble.com/services/242419-Custom-Lottie-Animations-UI-Motion)); interactive Rive mascot with a state machine $2,500 to $6,000+ ([DEV](https://dev.to/uianimation/how-much-does-custom-mascot-animation-cost-4c64)); one Contra listing: $4,000+, 10 states, 3 to 4 weeks ([Contra](https://contra.com/s/UPrAm6lm-animated-mascot)). Integration into the app is often quoted separately.
- **Rive vs Lottie:** Rive fits "states" best (one file, a state machine switches idle, thinking, celebrate; small runtime). Lottie is cheaper per clip but each state is a separate file with no interaction. For BullPen: Rive for the 3 to 4 animated states, static SVG for the rest.
- **Brief must include:** the logo files, the approved icon boards, PRODUCT.md personality and anti-references, this board (what to fix), the 12 states with where they appear and real render sizes (16 to 176px), the line-art and dark-mode inversion constraint, grey highlight as the only accent, the deliverables (turnaround, expression sheet, construction notes, layered SVG/AI sources, Rive file with named states and inputs), two revision rounds per stage.
- **Rights:** a written assignment of all copyright in the character and deliverables to BullPen (not just a licence), source files included, right to modify and to make new poses with others, portfolio use allowed. Norwegian moral rights (attribution, integrity) cannot be fully waived, so agree credit terms. Not legal advice; a short template contract is worth a lawyer's hour.
- **Cons:** cost, a week or two to find the right person, a weak brief burns revisions.

### (c) Hybrid (recommended)

1. Claude Design explores direction A vs B (we already have the style A boards and the logo); David picks. Costs nothing new.
2. Illustrator draws the owned master: turnaround, expressions, construction rules, 12 states as layered vectors. About $1,500 to $4,000, 3 to 5 weeks.
3. Later, with the iOS launch: Rive animation of idle, thinking, answering, celebrate from the same vectors. About $2,500 to $6,000, 3 to 4 weeks.
4. New one-off poses later: the same artist (cheap once the sheet exists), or Claude Design / AI with the vector master as a hard reference, then a human cleanup pass.

AI exploration images are reference only and never ship.

### (d) Fix the current set ourselves

Hours, $0. Fixes the side panel and the icon-size misuse. Does not fix the two-character split, adds no animation, stays raster.

## 5. Plan

### Quick fixes (can happen now, no new art)

1. **Side panel eyes (done 2026-12-07, uncommitted; checked in light and dark mode on /tools/ai-chat; `bull-ai-wave.*` is now unused):** in `components/ai/BullAiIcon.tsx` point `wave` at `/illustrations/bull-welcome.webp`. Same waving pose, already drawn in the main style with dot pupils. Fixes the side panel, `ChartAIPanel`, `AuthGate`, `AiTermsGate` and `/upgrade` at once. Check dark mode afterwards (the reason for the September redraw).
2. **Icon sizes:** when the icon migration lands, replace `BullAiIcon` at 16 to 28px (CommandPalette, ChartToolbar, ScreenerFilters, HoldingsTable, AIChatClientPage, the chat thinking line) with the approved Ask Bull icon.
3. **Optional:** export the WebPs at 384px so 176px empty states are sharp on retina (about +10 KB each); pick one dark-mode opacity.

### Then

| Step | Owner | Cost | Time |
|---|---|---|---|
| Pick direction A or B | David | 0 | 1 day |
| Claude Design exploration boards of the chosen direction (3 to 4 poses) | Claude + David | 0 | 2 to 3 days |
| Write the brief, shortlist 3 artists (Dribbble/Contra), paid test of one pose | Claude drafts, David sends | ~$100 to $300 test | 1 to 2 weeks |
| Master sheet + 12 static states, vector, rights assigned | Illustrator | $1,500 to $4,000 | 3 to 5 weeks |
| Swap the set into `EmptyState` / `BullAiIcon` (one pose map, drop duplicates) | Claude | 0 | 1 day |
| Rive: idle, thinking, answering, celebrate; reduced-motion falls back to the static SVG | Animator | $2,500 to $6,000 | 3 to 4 weeks, with iOS launch |

Honest timing note: with few active users and no paying users yet (activation notes, Oct to Nov), stage 2 animation is worth holding until the iOS launch or until retention numbers move, as ROADMAP.md suggests. Stage 1 fixes something users see today and gives the icon set a matching character.

### Decisions for David

1. ~~**Direction:** logo bull come to life (A), or today's cartoon cleaned up (B)?~~ Decided 2026-12-07: **B**, keep the cartoon.
2. Budget for stage 1 now and stage 2 with iOS, or AI-only.
3. Whether the current art came from an image model (affects what can be reused in the brief).
4. ~~Go-ahead for quick fix 1~~ Approved and done 2026-12-07.

## 6. Artist shortlist (researched 2026-12-07)

Found by web search and checked by looking at each portfolio in a browser, except where marked. Nobody has been contacted. Prices are the public "from" prices on each listing, not quotes.

Honest caveat: no portfolio showed exactly our combination (black line-art, friendly cartoon animal, mascot sheet). Line-art illustrators mostly draw people and objects; mascot designers mostly work in colour. A paid one-pose test (draw the bull waving, from the 13 current poses) is the way to choose.

### Design the character (stage 1)

| Who | Where | From | Why they fit | Watch out |
|---|---|---|---|---|
| Olena Kagor ("Roosh") | [Dribbble](https://dribbble.com/Roosh), [Notion-style service](https://dribbble.com/Roosh/services) | price on request | Confident black line art in the Notion style, the closest line quality to Bull; has done line animation for Rive; marked available. 8+ years. | Draws people, not mascots. Test pose needed. |
| Syed Azhaan Shah | [Dribbble service](https://dribbble.com/services/238459-Brand-Mascot-Character-Design-System) | $1,500, 2 weeks | Sells exactly the deliverable we need: turnaround, posed set, expression sheet, 2 concepts, 6 revisions. 5.0 on 16 projects. Karachi. | Portfolio is coloured game/anime style; line art unproven. |
| Mascot (studio) | [mascot.berlin](https://mascot.berlin/) | not published (studio rates) | Berlin studio that only does mascots: concept, illustration, Rive/Lottie animation and app design. Friendly cartoon characters for apps. EU contract. | Colour style; likely the most expensive. |

### Design and animate in one hand (stage 1 + 2)

| Who | Where | From | Why they fit | Watch out |
|---|---|---|---|---|
| Alan O | [Contra service](https://contra.com/s/YvUEsmgk-interactive-rive-characters-and-mascots) | $1,200, 1 week | Designs, rigs and animates cartoon characters in Rive with state machines and developer handoff. 4.98 rating, Rive expert badge. Kyrgyzstan. Best value found. | Only 8 paid projects on Contra; colour style. |
| Katy Sander | [Contra](https://contra.com/katysanderitsme/work), [service](https://contra.com/s/2QXrvEmo-interactive-mascot-design-and-rive-animation) | $3,500, 3 weeks | Rive Ambassador, 5.0, 24 hires. Idle loop, reactions and a state machine that responds to input. Milan (EU). | Bold colour blob style; better as the stage 2 animator than as Bull's designer. |

### Animate the finished art (stage 2)

| Who | Where | From | Why they fit | Watch out |
|---|---|---|---|---|
| Praneeth Kawya Thathsara | [riveanimator.com](https://riveanimator.com/portfolio/), [Mascot Engine](https://mascotengine.com/) | $250 for 2 states | Specialises in turning existing PNG/vector characters into Rive mascots with idle, thinking, speaking, success, error states; web and React Native handoff. Sri Lanka. | The same person runs several near-identical sites; judge the live .riv demos, not the marketing. |

### Unverified leads (Fiverr blocks automated browsing; look yourself)

- Alex Gallego, Fiverr Pro: "warm, gentle and welcoming" business cartoon mascots ([gig](https://fiverr.com/alex_gallego/create-your-business-cartoon-mascot)).
- Dawid Szymczyk ("daivatt"), Fiverr Pro, Poland: "professional and fun brand mascot" ([gig](https://www.fiverr.com/daivatt/design-a-professional-and-fun-character)).
- Kat Semýnina ("katkatart"), Fiverr Pro: package with 10 poses, expression sheet and turnaround; basic tier €908. The gig was on hold on 2026-12-07 ([gig](https://www.fiverr.com/katkatart/design-a-brand-mascot)).

### Looked at, not a fit

Angga Motion (3D, game style), Anastasiia AsiOsi (colourful packaging), Petar Shalamanov (single-line logo marks).

### Added 2026-12-08: Manu (Manuel Corsi), David's find

David's Notion note: "very fun and simple mascot design and has also worked with Yazio... price doesn't seem too bad". Checked in a browser on 2026-12-08; nobody contacted.

**Who:** Italian freelance illustrator (Tuscany, CET, same working hours as Norway), freelance since 2010. [Dribbble](https://dribbble.com/manuel-corsi-manu) Pro, 53k followers, 4.9 on 30 reviews, about 960 shots, nearly all mascots. [Fiverr](https://www.fiverr.com/manucorsi) Vetted Pro and Top Rated, 5.0 on 133 reviews, average response 2 hours, €83/hour. Clients he names: HugoSave (banking), Tiny Saints, EUSPA / European Commission, GAIN, LawLingual, Divly.

**Evidence for:**
- Mascot design is his whole business, and he ships **sets**, not single drawings. [Fox app mascot](https://dribbble.com/shots/27495282-Fox-App-Mascot-and-Logo-Design): one character in happy, sad, cheering and magnifier poses plus app icon, all clearly the same fox. [Unglue app mascot](https://dribbble.com/shots/27166880-Unglue-app-mascot-design): about ten expressions including sleeping, writing, crying, waving. [Floaty](https://dribbble.com/shots/18532661-Floaty-mascot-new-Poses): a mascot for a trading-assistant app, six poses. Staying on model is exactly what the current Bull fails at.
- Closest subject match of anyone on the list: [Business Cat](https://dribbble.com/shots/16822804-Business-Cat-Mascot), a cartoon animal in a suit and tie.
- His line is one uniform, heavy stroke with simple shapes. That is what reads at 120px and at a 32px head crop, which our thin 2 to 3px lines don't.
- Reviews keep saying fast and quick with revisions; delivery times on Fiverr are 5 to 11 days.
- Long hand-made vector history back to 2011; nothing suggests AI generation (still ask, as the brief does).

**Evidence against:**
- **Style.** Everything is flat colour, chunky kawaii proportions (big head, stub limbs, dot eyes). No black line-art-only character anywhere in his portfolio; the [outline icon set for count.co](https://dribbble.com/shots/15184650-Cartoon-Outline-Icons-Set-Design) is the nearest, and it is coloured. Our Bull would likely come back rounder, simpler and more toy-like, which pulls against PRODUCT.md ("closer to a well-designed fintech product than a friendly consumer toy"). Brief him explicitly to keep Bull's proportions, glasses and suit detail.
- **"Worked with Yazio" is overstated.** His [Yazio shot](https://dribbble.com/shots/26193178-Yazio-Mascot) says "unused mascot for Yazio App". Yazio's 2026 rebrand and its yeti mascot are credited to the studio Koto. Fine as a pitch, not a client reference.
- **He doesn't animate himself.** Every animation in his portfolio (Unglue, Genie Monkey, LawLingual, HugoSave) is credited to a partner, "Berg". So stage 2 (Rive) means Manu plus Berg, or a separate animator (Praneeth or Katy Sander). No Rive work seen; his animations look like video/GIF.
- **The $150 test is below his floor.** His listed minimum is $550 on Dribbble and €663 on Fiverr for one character. He may decline a $150 test or quote his minimum.

**Price fit:** good. His own Fiverr portfolio prices the Unglue app mascot (Dribbble shows its expression set and an animation by his partner; unclear whether the animation is inside the price) at **$2,500 to $5,000, 7 to 30 days**. Character sheet + 12 static poses should land inside the plan's $1,500 to $4,000. Not a quote.

**Copyright:** not stated on Dribbble. Through Fiverr, the platform terms give the buyer the IP in delivered work on payment unless the gig says otherwise; the gig page itself was blocked by Fiverr's bot check, so check its "commercial use" and "source file" lines by hand. Either way, use the written assignment from section 4b.

**Scores (1 to 5, same criteria as the shortlist; the others' scores are read off the evidence above, not re-checked today):**

| | Style match (black line-art friendly bull) | Pose range / on-model sets | Animation | Price vs budget | Copyright clarity | Risk (low = 5) |
|---|---|---|---|---|---|---|
| Olena Kagor | 4 (closest line quality) | 2 (people, not mascots) | 3 (line animation for Rive) | ? (on request) | 3 (Dribbble, contract needed) | 3 |
| Alan O | 2 (colour) | 3 | 5 (Rive state machines himself) | 5 ($1,200) | 3 | 3 (8 projects) |
| Syed Azhaan Shah | 2 (coloured game/anime) | 4 (sells turnaround + sheet) | 1 | 5 ($1,500) | 3 | 3 (16 projects) |
| **Manu** | 3 (colour, but bold monoline suits small sizes; suit-and-tie animal exists) | **5** (dozens of app mascot sets) | 2 (via partner, no Rive seen) | 4 ($2.5k to $5k comparable) | 4 (Fiverr IP default) | **5** (12+ years, 160+ reviews, EU, fast) |

**Verdict: send Manu the paid test, in place of Syed Azhaan Shah.** Syed and Manu fill the same slot (colour mascot designer who sells a full pose set), and Manu is stronger on every count that matters for that slot: far more proof of keeping one character consistent across poses, a suit-wearing animal already in the book, a much longer track record, same timezone. Olena stays (best pure line quality) and Alan O stays (the only one who can also do Rive himself). If Manu declines $150, paying his ~€663 minimum for the waving pose is still reasonable, since that drawing becomes pose 1 of the real job if he wins; ask David first.

### Suggested next step

Paid one-pose test (about $100 to $300 each) with Olena Kagor, Alan O and Manu (replaced Syed Azhaan Shah on 2026-12-08, see above), all from the same short brief and the current `bull-welcome.png` as reference. For Manu, add one line to the brief: keep Bull's current proportions, glasses and suit detail; black line art only, no colour version needed. Pick on line quality and how well the bull stays the same bull. Keep Katy Sander or Praneeth for stage 2 if the winner doesn't animate (with Manu, ask about his animation partner Berg and whether Berg works in Rive).
