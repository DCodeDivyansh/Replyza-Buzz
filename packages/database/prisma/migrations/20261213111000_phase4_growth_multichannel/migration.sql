-- CreateEnum
CREATE TYPE "WatchType" AS ENUM ('RESTOCK', 'PRICE_DROP', 'BOTH');
CREATE TYPE "WatchSubscriptionStatus" AS ENUM ('ACTIVE', 'NOTIFIED', 'CANCELLED');
CREATE TYPE "TriggerSurface" AS ENUM ('POST_REEL_COMMENT', 'STORY_REPLY', 'LIVE_COMMENT', 'AD_COMMENT', 'DIRECT_DM');
CREATE TYPE "AbVariant" AS ENUM ('A', 'B');

-- AlterTable users
ALTER TABLE "users"
ADD COLUMN "shopSlug" TEXT,
ADD COLUMN "shopTitle" TEXT,
ADD COLUMN "shopBio" TEXT,
ADD COLUMN "shopEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "shopHideOutOfStock" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable automations
ALTER TABLE "automations"
ADD COLUMN "triggerSurfaces" "TriggerSurface"[] NOT NULL DEFAULT ARRAY['POST_REEL_COMMENT']::"TriggerSurface"[],
ADD COLUMN "lastPublicReplyIndex" INTEGER NOT NULL DEFAULT -1,
ADD COLUMN "spamFilterEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "hideSpamComments" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "abTestEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "variantBConfig" JSONB,
ADD COLUMN "abWinner" "AbVariant",
ADD COLUMN "multilingualEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "localizedTemplates" JSONB;

-- AlterTable automation_executions
ALTER TABLE "automation_executions"
ADD COLUMN "triggerSurface" "TriggerSurface" NOT NULL DEFAULT 'POST_REEL_COMMENT',
ADD COLUMN "abVariant" "AbVariant",
ADD COLUMN "detectedLanguage" TEXT;

-- AlterTable affiliate_products
ALTER TABLE "affiliate_products"
ADD COLUMN "notifyMeEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable tracked_links & link_clicks
ALTER TABLE "tracked_links" ADD COLUMN "abVariant" "AbVariant";
ALTER TABLE "link_clicks" ADD COLUMN "abVariant" "AbVariant";

-- CreateTable product_watch_subscriptions
CREATE TABLE "product_watch_subscriptions" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "automationId" UUID,
    "instagramAccountId" UUID NOT NULL,
    "recipientIgId" TEXT NOT NULL,
    "watchType" "WatchType" NOT NULL,
    "subscribedPrice" DOUBLE PRECISION,
    "status" "WatchSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_watch_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_shopSlug_key" ON "users"("shopSlug");
CREATE UNIQUE INDEX "product_watch_subscriptions_productId_recipientIgId_watchType_key" ON "product_watch_subscriptions"("productId", "recipientIgId", "watchType");
CREATE INDEX "product_watch_subscriptions_productId_status_idx" ON "product_watch_subscriptions"("productId", "status");
CREATE INDEX "product_watch_subscriptions_instagramAccountId_status_idx" ON "product_watch_subscriptions"("instagramAccountId", "status");

-- AddForeignKey
ALTER TABLE "product_watch_subscriptions" ADD CONSTRAINT "product_watch_subscriptions_productId_fkey" FOREIGN KEY ("productId") REFERENCES "affiliate_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_watch_subscriptions" ADD CONSTRAINT "product_watch_subscriptions_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "product_watch_subscriptions" ADD CONSTRAINT "product_watch_subscriptions_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "instagram_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
