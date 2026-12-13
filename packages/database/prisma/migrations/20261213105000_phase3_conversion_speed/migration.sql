-- CreateEnum
CREATE TYPE "PendingFollowUnlockStatus" AS ENUM ('PENDING', 'UNLOCKED', 'EXPIRED');
CREATE TYPE "FaqChannel" AS ENUM ('COMMENT', 'DM');
CREATE TYPE "FaqHandoffStatus" AS ENUM ('OPEN', 'RESOLVED');
CREATE TYPE "CommissionStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');

-- AlterTable automations
ALTER TABLE "automations"
ADD COLUMN "faqAutoReplyEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "faqHoldingReply" TEXT NOT NULL DEFAULT 'Thanks for asking! Checking this for you and will reply shortly.',
ADD COLUMN "similarSuggestionsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "unclickedFollowupDelayMinutes" INTEGER NOT NULL DEFAULT 120;

-- AlterTable automation_executions
ALTER TABLE "automation_executions"
ADD COLUMN "unclickedFollowupSentAt" TIMESTAMP(3);

-- AlterTable automation_templates
ALTER TABLE "automation_templates"
ADD COLUMN "blueprint" JSONB;

-- AlterTable affiliate_products
ALTER TABLE "affiliate_products"
ADD COLUMN "faqData" JSONB,
ADD COLUMN "styleTags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "alternativeProductIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateTable pending_follow_unlocks
CREATE TABLE "pending_follow_unlocks" (
    "id" UUID NOT NULL,
    "automationId" UUID NOT NULL,
    "executionId" UUID NOT NULL,
    "instagramAccountId" UUID NOT NULL,
    "recipientIgId" TEXT NOT NULL,
    "requestedProductIndex" INTEGER,
    "status" "PendingFollowUnlockStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextCheckAt" TIMESTAMP(3) NOT NULL,
    "unlockedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pending_follow_unlocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable faq_handoffs
CREATE TABLE "faq_handoffs" (
    "id" UUID NOT NULL,
    "automationId" UUID NOT NULL,
    "productId" UUID,
    "instagramAccountId" UUID NOT NULL,
    "senderIgId" TEXT NOT NULL,
    "senderHandle" TEXT,
    "channel" "FaqChannel" NOT NULL,
    "questionText" TEXT NOT NULL,
    "status" "FaqHandoffStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faq_handoffs_pkey" PRIMARY KEY ("id")
);

-- CreateTable commission_entries
CREATE TABLE "commission_entries" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "affiliateNetwork" "AffiliateNetwork" NOT NULL,
    "productId" UUID,
    "automationId" UUID,
    "externalOrderId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "CommissionStatus" NOT NULL DEFAULT 'PENDING',
    "earnedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pending_follow_unlocks_executionId_key" ON "pending_follow_unlocks"("executionId");
CREATE INDEX "pending_follow_unlocks_status_nextCheckAt_idx" ON "pending_follow_unlocks"("status", "nextCheckAt");
CREATE INDEX "pending_follow_unlocks_instagramAccountId_status_idx" ON "pending_follow_unlocks"("instagramAccountId", "status");

CREATE INDEX "faq_handoffs_instagramAccountId_status_createdAt_idx" ON "faq_handoffs"("instagramAccountId", "status", "createdAt");
CREATE INDEX "faq_handoffs_automationId_status_idx" ON "faq_handoffs"("automationId", "status");

CREATE UNIQUE INDEX "commission_entries_userId_affiliateNetwork_externalOrderId_key" ON "commission_entries"("userId", "affiliateNetwork", "externalOrderId");
CREATE INDEX "commission_entries_userId_earnedAt_idx" ON "commission_entries"("userId", "earnedAt");
CREATE INDEX "commission_entries_productId_idx" ON "commission_entries"("productId");
CREATE INDEX "commission_entries_automationId_idx" ON "commission_entries"("automationId");

-- AddForeignKey
ALTER TABLE "pending_follow_unlocks" ADD CONSTRAINT "pending_follow_unlocks_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pending_follow_unlocks" ADD CONSTRAINT "pending_follow_unlocks_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "automation_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pending_follow_unlocks" ADD CONSTRAINT "pending_follow_unlocks_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "instagram_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "faq_handoffs" ADD CONSTRAINT "faq_handoffs_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "faq_handoffs" ADD CONSTRAINT "faq_handoffs_productId_fkey" FOREIGN KEY ("productId") REFERENCES "affiliate_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "faq_handoffs" ADD CONSTRAINT "faq_handoffs_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "instagram_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_productId_fkey" FOREIGN KEY ("productId") REFERENCES "affiliate_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
