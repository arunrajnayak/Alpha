-- Add metadata columns to SectorMapping for Upstox migration
-- Additive columns only (safe for Turso and older backups)
ALTER TABLE "SectorMapping" ADD COLUMN "rawSector" TEXT;
ALTER TABLE "SectorMapping" ADD COLUMN "isin" TEXT;
ALTER TABLE "SectorMapping" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'upstox';

CREATE INDEX IF NOT EXISTS "SectorMapping_source_idx" ON "SectorMapping"("source");
