/**
 * The story-sized pictures of /2026: the companies one, and the one about the
 * person. Drawn by Satori, so colors are resolved values and text is English.
 */
import { getLogoManifest, logoUrlFromManifest } from '@/lib/logos/logo-manifest';
import { withLogoVersion } from '@/lib/logos/logo-version';
import { downloadAndValidateLogo } from '@/lib/logos/resolve-logo';
import en from '@/lib/i18n/locales/en/year.json';
import { CHATS_SINCE, obsession, personType, pictureFact, VISITS_SINCE, type PersonFacts, type Pictured, type YearType } from '@/lib/year/year-person';
import { YEAR_BASE, type MyYear, type YearCompany, type YearStory } from '@/lib/year/year-story';

export const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export const signed = (pct: number) => `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`;

/** Inlined, so one logo that will not load costs a letter and not the picture. Satori draws only these two formats. */
export async function loadLogos(companies: { ticker: string }[]): Promise<Map<string, string>> {
  const manifest = await getLogoManifest().catch(() => null);
  const out = new Map<string, string>();
  if (!manifest) return out;
  await Promise.all(companies.map(async ({ ticker }) => {
    const url = logoUrlFromManifest(manifest, ticker);
    const logo = url && (await downloadAndValidateLogo(withLogoVersion(url)));
    if (logo && /^image\/(png|jpeg)$/.test(logo.mimeType)) out.set(ticker, `data:${logo.mimeType};base64,${logo.buffer.toString('base64')}`);
  }));
  return out;
}

const logo = (logos: Map<string, string>, c: { ticker: string; name: string }, size: number) => logos.has(c.ticker)
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- drawn by Satori, not a browser
  ? <img src={logos.get(c.ticker)} width={size} height={size} style={{ borderRadius: size }} />
  : <div style={{ display: 'flex', width: size, height: size, borderRadius: size, alignItems: 'center', justifyContent: 'center', backgroundColor: '#262626', color: '#fafafa', fontWeight: 700, fontSize: size * 0.42 }}>{c.name.charAt(0)}</div>;

/** The story-sized picture: the best one on its slide's color, the others under it. */
export function Tall({ story, logos, of }: { story: YearStory & { end: string }; logos: Map<string, string>; of: number }) {
  const [top, ...rest] = story.companies;
  const partial = of > story.companies.length;
  return (
    // 200px above and below stays clear of the story app's own buttons. emerald-400 / red-400, as on the slides.
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '200px 80px', backgroundColor: top.pct >= 0 ? '#00d492' : '#ff6467', color: '#0a0a0a', fontFamily: 'Geist' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, letterSpacing: -2 }}>2026 in stocks</div>
        {/* The worst ones are the ones left out: say so. */}
        {partial && <div style={{ display: 'flex', fontSize: 40 }}>{`Top ${story.companies.length} of ${of}`}</div>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        {logo(logos, top, partial ? 190 : 260)}
        {rest.length > 0 && <div style={{ display: 'flex', marginTop: 44, fontSize: 46 }}>{top.pct >= 0 ? 'The best year' : 'Fell the least'}</div>}
        <div style={{ display: 'block', lineClamp: 2, textAlign: 'center', maxWidth: 920, marginTop: rest.length > 0 ? 6 : 44, fontSize: top.name.length > 18 ? 68 : 84, lineHeight: 1.1, fontWeight: 700, letterSpacing: -3 }}>{top.name}</div>
        <div style={{ display: 'flex', fontSize: 210, fontWeight: 700, letterSpacing: -10, lineHeight: 1.1 }}>{signed(top.pct)}</div>
      </div>
      {rest.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', gap: 28, padding: '44px 48px', borderRadius: 48, backgroundColor: '#070b09', color: '#fafafa' }}>
          {rest.map((c) => (
            <div key={c.ticker} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
                {logo(logos, c, 84)}
                <div style={{ display: 'block', lineClamp: 2, maxWidth: 480, fontSize: c.name.length > 18 ? 36 : 44, lineHeight: 1.1 }}>{c.name}</div>
              </div>
              <div style={{ display: 'flex', fontWeight: 700, fontSize: 48, color: c.pct >= 0 ? '#34d399' : '#f87171' }}>{signed(c.pct)}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, fontSize: 32 }}>
        <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}>bullpeninvest.com/2026</div>
        <div style={{ display: 'flex' }}>{`Price change, ${day(YEAR_BASE)} to ${day(story.end)}`}</div>
      </div>
    </div>
  );
}

const TYPES: Record<YearType, string> = { checker: 'The Checker', asker: 'The Asker', learner: 'The Learner', explorer: 'The Explorer', collector: 'The Collector', owner: 'The Owner', scout: 'The Scout' };

const count = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** Why they are that type, without "you": it is read by the friends they send it to. */
function reason(p: PersonFacts): string {
  const { type, n, name } = personType(p);
  switch (type) {
    case 'checker': return `Opened ${name} on ${count(n)} days`;
    case 'asker': return `Asked Bull ${count(n)} questions`;
    case 'learner': return `Finished ${count(n)} lessons`;
    case 'explorer': return `Looked at ${count(n)} different stocks`;
    case 'collector': return `Follows ${count(n)} stocks`;
    case 'owner': return `Owns ${plural(n, 'stock', 'different stocks')}`;
    case 'scout': return `Follows ${plural(n, 'stock', 'stocks')}`;
  }
}

/** The stock on the person's picture: the one they kept opening, or else their best. */
export function pictureStock(p: PersonFacts, story: YearStory, moves: Map<string, number>): YearCompany | { ticker: string; name: string; pct: number } {
  const top = obsession(p);
  return top ? { ticker: top.ticker, name: top.name, pct: moves.get(top.ticker)! } : story.companies[0];
}

/** The picture about the person: their type, one stock and one more number. Never money, a missed stock or a name. */
export function PersonTall({ person, stock, end, logos }: { person: PersonFacts; stock: { ticker: string; name: string; pct: number }; end: string; logos: Map<string, string> }) {
  const fact = pictureFact(person);
  const up = stock.pct >= 0;
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } as const;
  return (
    // A fall is not this picture's news, so it goes black instead of red.
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '200px 80px', backgroundColor: up ? '#00d492' : '#070b09', color: up ? '#0a0a0a' : '#fafafa', fontFamily: 'Geist' }}>
      <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, letterSpacing: -2 }}>My 2026 in stocks</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        {logo(logos, stock, 260)}
        <div style={{ display: 'flex', marginTop: 56, fontSize: 150, fontWeight: 700, letterSpacing: -7, lineHeight: 1.1 }}>{TYPES[personType(person).type]}</div>
        <div style={{ display: 'block', lineClamp: 2, textAlign: 'center', maxWidth: 920, marginTop: 16, fontSize: 46, lineHeight: 1.25 }}>{reason(person)}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', width: '100%', gap: 36, padding: '48px 52px', borderRadius: 48, backgroundColor: up ? '#070b09' : '#1c211f', color: '#fafafa' }}>
        <div style={row}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', fontSize: 34, color: '#a1a1a1' }}>{obsession(person) ? 'Most opened' : 'Best year'}</div>
            <div style={{ display: 'block', lineClamp: 2, maxWidth: 520, fontSize: stock.name.length > 18 ? 40 : 50, lineHeight: 1.15 }}>{stock.name}</div>
          </div>
          <div style={{ display: 'flex', fontWeight: 700, fontSize: 60, color: up ? '#34d399' : '#f87171' }}>{signed(stock.pct)}</div>
        </div>
        {fact && (
          <div style={row}>
            <div style={{ display: 'flex', fontSize: 50 }}>{{ bull: 'Questions to Bull', days: 'Days I opened it', lessons: 'Lessons finished' }[fact.kind]}</div>
            <div style={{ display: 'flex', fontWeight: 700, fontSize: 60 }}>{count(fact.n)}</div>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, fontSize: 32 }}>
        <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}>bullpeninvest.com/2026</div>
        <div style={{ display: 'flex' }}>{`Price change, ${day(YEAR_BASE)} to ${day(end)}`}</div>
      </div>
    </div>
  );
}

type Stock = { ticker: string; name: string };
export interface SlidePicture { label: string; stock?: Stock; logos?: Stock[]; big: string; line?: string; foot?: string; tone: 'up' | 'down' | 'black' | 'white' }

/** One slide as a picture, worded for a friend who has not seen the rest. Null when the person has no such slide. */
export function slidePicture(kind: Pictured, { story, mine }: { story: YearStory & { end: string }; mine: MyYear }): SlidePicture | null {
  const { person, own, favorite } = mine;
  const { companies, comeback } = story;
  const tone = (pct: number) => (pct >= 0 ? 'up' : 'down');
  const year = `Price change, ${day(YEAR_BASE)} to ${day(story.end)}`;
  const since = (d: string) => `Counted since ${day(d)}`;
  switch (kind) {
    case 'opened': {
      const top = obsession(person);
      return top && { label: 'The stock I kept coming back to', stock: top, big: count(top.visits), line: `Times I opened it, on ${count(top.days)} different days`, foot: since(VISITS_SINCE), tone: 'black' };
    }
    case 'best': {
      const top = companies[0];
      const label = top.pct < 0 ? 'Fell the least of the stocks I' : 'Best year of the stocks I';
      return { label: `${label} ${own ? 'own' : 'follow'}`, stock: top, big: signed(top.pct), foot: year, tone: tone(top.pct) };
    }
    case 'comeback':
      return comeback && { label: `Biggest comeback of the stocks I ${own ? 'own' : 'follow'}`, stock: comeback, big: signed(comeback.rise), line: 'Up from its lowest price of the year', foot: `Price change, ${day(comeback.lowDate)} to ${day(story.end)}`, tone: tone(comeback.rise) };
    case 'hardest': {
      const last = companies[companies.length - 1];
      return companies.length > 1 && last.pct < 0 ? { label: `Hardest year of the stocks I ${own ? 'own' : 'follow'}`, stock: last, big: signed(last.pct), foot: year, tone: 'down' } : null;
    }
    case 'favorite': {
      if (!favorite) return null;
      const name = (en.sectors as Record<string, string>)[favorite.sector] ?? favorite.sector;
      return { label: 'My favorite kind of company', logos: companies.filter((c) => favorite.tickers.includes(c.ticker)).slice(0, 5), big: name.charAt(0).toUpperCase() + name.slice(1), line: `${favorite.tickers.length} of the ${companies.length} stocks I ${own ? 'own' : 'follow'}`, tone: 'black' };
    }
    case 'missed': {
      const m = person.missed;
      return m && { label: 'The one that got away', stock: m, big: signed(m.pct), line: m.visits >= 3 ? `I looked at it ${count(m.visits)} times and never bought it` : 'I followed it and never bought it', foot: `Price change since I found it, up to ${day(story.end)}`, tone: tone(m.pct) };
    }
    case 'find': {
      const f = person.find;
      return f && { label: 'My best find', stock: f, big: signed(f.pct), foot: `Price change since I followed it, up to ${day(story.end)}`, tone: tone(f.pct) };
    }
    case 'bull':
      return { label: 'Me and Bull, the AI in BullPen', big: count(person.bull), line: 'Questions I asked this year', foot: since(CHATS_SINCE), tone: 'white' };
    case 'type': {
      const { type } = personType(person);
      return { label: 'My type this year', big: TYPES[type], line: reason(person), foot: type === 'asker' ? since(CHATS_SINCE) : type === 'checker' || type === 'explorer' ? since(VISITS_SINCE) : undefined, tone: 'black' };
    }
  }
}

const TONES = { up: ['#00d492', '#0a0a0a'], down: ['#ff6467', '#0a0a0a'], black: ['#070b09', '#fafafa'], white: ['#ffffff', '#0a0a0a'] };

export function SlideTall({ picture: p, logos }: { picture: SlidePicture; logos: Map<string, string> }) {
  const [backgroundColor, color] = TONES[p.tone];
  const words = /[a-z]/.test(p.big);
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '200px 80px', backgroundColor, color, fontFamily: 'Geist' }}>
      <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, letterSpacing: -2 }}>My 2026 in stocks</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        {p.stock && logo(logos, p.stock, 300)}
        {p.logos && <div style={{ display: 'flex', gap: 24 }}>{p.logos.map((c) => <div key={c.ticker} style={{ display: 'flex' }}>{logo(logos, c, 150)}</div>)}</div>}
        <div style={{ display: 'block', textAlign: 'center', maxWidth: 920, marginTop: 56, fontSize: 50, lineHeight: 1.25 }}>{p.label}</div>
        {p.stock && <div style={{ display: 'block', lineClamp: 2, textAlign: 'center', maxWidth: 920, marginTop: 8, fontSize: p.stock.name.length > 18 ? 72 : 92, lineHeight: 1.1, fontWeight: 700, letterSpacing: -3 }}>{p.stock.name}</div>}
        <div style={{ display: 'block', textAlign: 'center', maxWidth: 920, marginTop: 20, fontSize: words ? 150 : p.big.length > 7 ? 180 : 240, fontWeight: 700, letterSpacing: words ? -7 : -10, lineHeight: 1.1 }}>{p.big}</div>
        {p.line && <div style={{ display: 'block', textAlign: 'center', maxWidth: 920, textWrap: 'balance', marginTop: 24, fontSize: 50, lineHeight: 1.3 }}>{p.line}</div>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, fontSize: 32 }}>
        <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}>bullpeninvest.com/2026</div>
        {p.foot && <div style={{ display: 'flex' }}>{p.foot}</div>}
      </div>
    </div>
  );
}
