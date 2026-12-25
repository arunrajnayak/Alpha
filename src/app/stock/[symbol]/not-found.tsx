import NextLink from 'next/link';

export default function StockNotFound() {
  return (
    <div className="page-frame py-12">
      <div className="glass-card panel-body max-w-lg mx-auto text-center space-y-4">
        <div className="text-4xl font-black text-muted-foreground">404</div>
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-foreground">Stock Not Found</h1>
          <p className="text-sm text-muted-foreground">
            We couldn&apos;t find this symbol in the Upstox instrument master or your Alpha database.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-2">
          <NextLink
            href="/screener"
            className="btn-gradient px-4 py-2 rounded-xl text-xs font-semibold"
          >
            Browse Screener
          </NextLink>
          <NextLink
            href="/portfolio"
            className="px-4 py-2 rounded-xl bg-glass-fill hover:bg-glass-hover border border-border text-xs font-semibold text-foreground transition-colors"
          >
            Go to Portfolio
          </NextLink>
        </div>
      </div>
    </div>
  );
}
