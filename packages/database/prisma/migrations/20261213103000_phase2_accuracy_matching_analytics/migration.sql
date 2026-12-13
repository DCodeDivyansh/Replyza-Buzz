-- AlterEnum
ALTER TYPE "OwnerAlertType" ADD VALUE IF NOT EXISTS 'PRICE_CHANGED';
ALTER TYPE "OwnerAlertType" ADD VALUE IF NOT EXISTS 'OUT_OF_STOCK';

-- CreateEnum
CREATE TYPE "StockStatus" AS ENUM ('IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN');
CREATE TYPE "OutOfStockBehavior" AS ENUM ('PAUSE', 'SHOW_UNAVAILABLE', 'SWAP_ALTERNATIVE');
CREATE TYPE "CarouselChoiceMode" AS ENUM ('SEND_ALL', 'ASK_IN_DM', 'COMMENT_NUMBER_OR_ASK');
CREATE TYPE "FlaggedCommentStatus" AS ENUM ('PENDING', 'APPROVED_AND_SENT', 'DISMISSED');

-- AlterTable automations
ALTER TABLE "automations"
ADD COLUMN "intentDetectionEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "customIntentPhrases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "excludedPhrases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "carouselChoiceMode" "CarouselChoiceMode" NOT NULL DEFAULT 'SEND_ALL';

-- AlterTable automation_executions
ALTER TABLE "automation_executions"
ADD COLUMN "requestedProductIndex" INTEGER,
ADD COLUMN "commentReceivedAt" TIMESTAMP(3),
ADD COLUMN "dmSentAt" TIMESTAMP(3),
ADD COLUMN "dmDeliveredAt" TIMESTAMP(3),
ADD COLUMN "dmReadAt" TIMESTAMP(3);

-- AlterTable affiliate_products
ALTER TABLE "affiliate_products"
ADD COLUMN "stockStatus" "StockStatus" NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN "previousPrice" TEXT,
ADD COLUMN "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN "outOfStockBehavior" "OutOfStockBehavior" NOT NULL DEFAULT 'SHOW_UNAVAILABLE',
ADD COLUMN "priceChangeThresholdPct" INTEGER NOT NULL DEFAULT 10;

-- CreateTable flagged_comments
CREATE TABLE "flagged_comments" (
    "id" UUID NOT NULL,
    "automationId" UUID NOT NULL,
    "instagramAccountId" UUID NOT NULL,
    "commentId" TEXT NOT NULL,
    "commenterInstagramId" TEXT NOT NULL,
    "commenterHandle" TEXT,
    "commentText" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "FlaggedCommentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "flagged_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable tracked_links
CREATE TABLE "tracked_links" (
    "id" UUID NOT NULL,
    "shortCode" TEXT NOT NULL,
    "productId" UUID,
    "automationId" UUID NOT NULL,
    "destinationUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracked_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable link_clicks
CREATE TABLE "link_clicks" (
    "id" UUID NOT NULL,
    "trackedLinkId" UUID NOT NULL,
    "productId" UUID,
    "automationId" UUID NOT NULL,
    "clickedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,
    "referer" TEXT,

    CONSTRAINT "link_clicks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "flagged_comments_instagramAccountId_commentId_key" ON "flagged_comments"("instagramAccountId", "commentId");
CREATE INDEX "flagged_comments_automationId_status_createdAt_idx" ON "flagged_comments"("automationId", "status", "createdAt");
CREATE INDEX "flagged_comments_status_createdAt_idx" ON "flagged_comments"("status", "createdAt");

CREATE UNIQUE INDEX "tracked_links_shortCode_key" ON "tracked_links"("shortCode");
CREATE INDEX "tracked_links_automationId_idx" ON "tracked_links"("automationId");
CREATE INDEX "tracked_links_productId_idx" ON "tracked_links"("productId");

CREATE INDEX "link_clicks_automationId_clickedAt_idx" ON "link_clicks"("automationId", "clickedAt");
CREATE INDEX "link_clicks_productId_clickedAt_idx" ON "link_clicks"("productId", "clickedAt");
CREATE INDEX "link_clicks_trackedLinkId_clickedAt_idx" ON "link_clicks"("trackedLinkId", "clickedAt");

-- AddForeignKey
ALTER TABLE "flagged_comments" ADD CONSTRAINT "flagged_comments_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "flagged_comments" ADD CONSTRAINT "flagged_comments_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "instagram_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tracked_links" ADD CONSTRAINT "tracked_links_productId_fkey" FOREIGN KEY ("productId") REFERENCES "affiliate_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tracked_links" ADD CONSTRAINT "tracked_links_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "link_clicks" ADD CONSTRAINT "link_clicks_trackedLinkId_fkey" FOREIGN KEY ("trackedLinkId") REFERENCES "tracked_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
