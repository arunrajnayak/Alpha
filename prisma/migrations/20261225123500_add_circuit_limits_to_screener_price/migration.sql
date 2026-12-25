-- AlterTable: Persist post-close daily circuit limits (effective for next trading session)
ALTER TABLE "ScreenerPrice" ADD COLUMN "upperCircuitLimit" REAL;
ALTER TABLE "ScreenerPrice" ADD COLUMN "lowerCircuitLimit" REAL;
