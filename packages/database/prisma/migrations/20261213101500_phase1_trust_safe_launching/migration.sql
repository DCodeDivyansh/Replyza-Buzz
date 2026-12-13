-- CreateEnum
CREATE TYPE "BindingStatus" AS ENUM ('PENDING', 'BOUND', 'FAILED');

-- CreateEnum
CREATE TYPE "LinkStatus" AS ENUM ('HEALTHY', 'BROKEN', 'DIRECT_NO_COMMISSION', 'UNCHECKED');

-- CreateEnum
CREATE TYPE "AffiliateNetwork" AS ENUM ('EARNKARO', 'MEESHO', 'CUELINKS', 'OTHER', 'NONE');

-- CreateEnum
CREATE TYPE "OwnerAlertType" AS ENUM ('BINDING_FAILED', 'LINK_BROKEN');

-- AlterTable
ALTER TABLE "automations"
ADD COLUMN "boundMediaId" TEXT,
ADD COLUMN "boundMediaUrl" TEXT,
ADD COLUMN "boundThumbnailUrl" TEXT,
ADD COLUMN "boundAt" TIMESTAMP(3),
ADD COLUMN "bindingStatus" "BindingStatus",
ADD COLUMN "bindingError" TEXT;

-- AlterTable
ALTER TABLE "affiliate_products"
ADD COLUMN "linkStatus" "LinkStatus" NOT NULL DEFAULT 'UNCHECKED',
ADD COLUMN "isAffiliateLink" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "affiliateNetwork" "AffiliateNetwork" NOT NULL DEFAULT 'NONE',
ADD COLUMN "lastCheckedAt" TIMESTAMP(3),
ADD COLUMN "lastCheckError" TEXT;

-- CreateTable
CREATE TABLE "owner_alerts" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "automationId" UUID,
    "type" "OwnerAlertType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "affiliate_products_userId_linkStatus_idx" ON "affiliate_products"("userId", "linkStatus");

-- CreateIndex
CREATE INDEX "owner_alerts_userId_isRead_createdAt_idx" ON "owner_alerts"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "owner_alerts_automationId_idx" ON "owner_alerts"("automationId");

-- AddForeignKey
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_alerts" ADD CONSTRAINT "owner_alerts_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
