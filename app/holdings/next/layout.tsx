import { Newsreader } from 'next/font/google';
import './paper-night.css';

// Variable weight (400 and 500 are the ones used) plus the optical size axis,
// so large figures get Newsreader's finer display cut.
const newsreader = Newsreader({
  variable: '--font-newsreader',
  subsets: ['latin'],
  axes: ['opsz'],
});

/** Review route only: puts Paper and Night on the page. Drop `paper-grain` to lose the grain. */
export default function HoldingsNextLayout({ children }: { children: React.ReactNode }) {
  return <div className={`paper-night paper-grain ${newsreader.variable}`}>{children}</div>;
}
