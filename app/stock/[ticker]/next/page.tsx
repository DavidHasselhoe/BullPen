import StockPage from '../page';

/** The stock page in Paper and Night (direction A from the stock board, 2026-12-16): the same server render, the new client. */
export default function StockNextPage({ params }: { params: Promise<{ ticker: string }> }) {
  return <StockPage params={params} next />;
}
