-- CreateEnum
CREATE TYPE "SocialPlatform" AS ENUM ('INSTAGRAM', 'FACEBOOK');

-- CreateTable facebook_pages
CREATE TABLE "facebook_pages" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "pageId" TEXT NOT NULL,
    "pageName" TEXT NOT NULL,
    "pictureUrl" TEXT,
    "encryptedPageAccessToken" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3),
    "webhookSubscribed" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "facebook_pages_pkey" PRIMARY KEY ("id")
);

-- AlterTable automations
ALTER TABLE "automations"
ALTER COLUMN "instagramAccountId" DROP NOT NULL,
ADD COLUMN "platform" "SocialPlatform" NOT NULL DEFAULT 'INSTAGRAM',
ADD COLUMN "facebookPageId" UUID,
ADD COLUMN "facebookMediaType" TEXT;

-- AlterTable webhook_events
ALTER TABLE "webhook_events"
ALTER COLUMN "instagramAccountId" DROP NOT NULL,
ADD COLUMN "platform" "SocialPlatform" NOT NULL DEFAULT 'INSTAGRAM',
ADD COLUMN "facebookPageId" UUID;

-- AlterTable automation_executions
ALTER TABLE "automation_executions"
ADD COLUMN "platform" "SocialPlatform" NOT NULL DEFAULT 'INSTAGRAM',
ADD COLUMN "facebookPageId" UUID;

-- AlterTable flagged_comments
ALTER TABLE "flagged_comments"
ALTER COLUMN "instagramAccountId" DROP NOT NULL,
ADD COLUMN "platform" "SocialPlatform" NOT NULL DEFAULT 'INSTAGRAM',
ADD COLUMN "facebookPageId" UUID;

-- AlterTable faq_handoffs
ALTER TABLE "faq_handoffs"
ALTER COLUMN "instagramAccountId" DROP NOT NULL,
ADD COLUMN "platform" "SocialPlatform" NOT NULL DEFAULT 'INSTAGRAM',
ADD COLUMN "facebookPageId" UUID;

-- AlterTable product_watch_subscriptions
ALTER TABLE "product_watch_subscriptions"
ALTER COLUMN "instagramAccountId" DROP NOT NULL,
ADD COLUMN "platform" "SocialPlatform" NOT NULL DEFAULT 'INSTAGRAM',
ADD COLUMN "facebookPageId" UUID;

-- AlterTable messaging_webhook_events
ALTER TABLE "messaging_webhook_events"
ALTER COLUMN "instagramAccountId" DROP NOT NULL,
ADD COLUMN "platform" "SocialPlatform" NOT NULL DEFAULT 'INSTAGRAM',
ADD COLUMN "facebookPageId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "facebook_pages_userId_pageId_key" ON "facebook_pages"("userId", "pageId");
CREATE INDEX "facebook_pages_pageId_idx" ON "facebook_pages"("pageId");
CREATE INDEX "facebook_pages_userId_isActive_idx" ON "facebook_pages"("userId", "isActive");

CREATE INDEX "automations_facebookPageId_mediaId_idx" ON "automations"("facebookPageId", "mediaId");
CREATE INDEX "automations_facebookPageId_status_idx" ON "automations"("facebookPageId", "status");

CREATE UNIQUE INDEX "webhook_events_facebookPageId_commentId_key" ON "webhook_events"("facebookPageId", "commentId");
CREATE UNIQUE INDEX "flagged_comments_facebookPageId_commentId_key" ON "flagged_comments"("facebookPageId", "commentId");
CREATE UNIQUE INDEX "messaging_webhook_events_facebookPageId_providerEventId_key" ON "messaging_webhook_events"("facebookPageId", "providerEventId");

-- AddForeignKey
ALTER TABLE "facebook_pages" ADD CONSTRAINT "facebook_pages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automations" ADD CONSTRAINT "automations_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "facebook_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "facebook_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "facebook_pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "flagged_comments" ADD CONSTRAINT "flagged_comments_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "facebook_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "faq_handoffs" ADD CONSTRAINT "faq_handoffs_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "facebook_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_watch_subscriptions" ADD CONSTRAINT "product_watch_subscriptions_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "facebook_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "messaging_webhook_events" ADD CONSTRAINT "messaging_webhook_events_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "facebook_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
