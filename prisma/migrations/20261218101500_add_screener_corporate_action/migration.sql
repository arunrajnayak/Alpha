-- CreateTable
CREATE TABLE IF NOT EXISTS "ScreenerCorporateAction" (
    "id"        INTEGER  NOT NULL PRIMARY KEY AUTOINCREMENT,
    "symbol"    TEXT     NOT NULL,
    "isin"      TEXT,
    "exDate"    TEXT     NOT NULL,
    "type"      TEXT     NOT NULL,
    "ratio"     REAL     NOT NULL,
    "source"    TEXT     NOT NULL DEFAULT 'upstox',
    "appliedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex (dedup key)
CREATE UNIQUE INDEX IF NOT EXISTS "ScreenerCorporateAction_symbol_exDate_type_key"
    ON "ScreenerCorporateAction"("symbol", "exDate", "type");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ScreenerCorporateAction_exDate_appliedAt_idx"
    ON "ScreenerCorporateAction"("exDate", "appliedAt");
