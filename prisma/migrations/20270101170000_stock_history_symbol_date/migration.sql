-- Cover latest-date and bounded history lookups. The leading column also
-- supports symbol-only filters previously served by StockHistory_symbol_idx.
CREATE INDEX IF NOT EXISTS "StockHistory_symbol_date_idx" ON "StockHistory"("symbol", "date");
DROP INDEX IF EXISTS "StockHistory_symbol_idx";
