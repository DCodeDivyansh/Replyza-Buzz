export type SocialPlatform = "INSTAGRAM" | "FACEBOOK";
export type FacebookMediaType = "POST" | "REEL";
export type AutomationTrigger = "ANY_COMMENT" | "KEYWORD";
export type AutomationStatus = "DRAFT" | "SCHEDULED" | "ACTIVE" | "PAUSED" | "EXPIRED";
export type TargetMode = "SPECIFIC_POST" | "ALL_POSTS" | "NEXT_POST" | "SCHEDULED_TIME";
export type MediaTypeFilter = "ANY" | "REELS" | "FEED";
export type MediaType = "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM" | "REELS";

export interface InstagramAccountInfo {
  id: string;
  username: string | null;
  instagramUserId: string;
  status?: "ACTIVE" | "NEEDS_RECONNECT";
  webhookSubscribed?: boolean;
  webhookSubscribedAt?: string | null;
  webhookSubscriptionError?: string | null;
  tokenExpiresAt?: string | null;
}

export interface FacebookPageInfo {
  id: string;
  pageId: string;
  pageName: string;
  pictureUrl?: string | null;
  webhookSubscribed?: boolean;
  isActive?: boolean;
  tokenExpiresAt?: string | null;
  createdAt?: string;
}

export interface FacebookMediaItem {
  id: string;
  mediaType: FacebookMediaType;
  caption: string | null;
  permalinkUrl: string | null;
  thumbnailUrl: string | null;
  createdTime: string;
}

export type KeywordMatchMode = "CONTAINS" | "EXACT" | "ANY";
export type KeywordMatchLogic = "ANY_KEYWORD" | "ALL_KEYWORDS";
export type DeliveryMode = "DIRECT" | "BUTTON";
export type ProductDeliveryMode =
  | "SINGLE_MESSAGE"
  | "SEPARATE_MESSAGES"
  | "GENERIC_CARDS"
  | "SELECTION_PROMPT";
export type ProductStatus = "ACTIVE" | "ARCHIVED";
export type BindingStatus = "PENDING" | "BOUND" | "FAILED";
export type LinkStatus = "HEALTHY" | "BROKEN" | "DIRECT_NO_COMMISSION" | "UNCHECKED";
export type AffiliateNetwork = "EARNKARO" | "MEESHO" | "CUELINKS" | "OTHER" | "NONE";
export type StockStatus = "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
export type OutOfStockBehavior = "PAUSE" | "SHOW_UNAVAILABLE" | "SWAP_ALTERNATIVE";
export type CarouselChoiceMode = "SEND_ALL" | "ASK_IN_DM" | "COMMENT_NUMBER_OR_ASK";
export type TriggerSurface =
  | "POST_REEL_COMMENT"
  | "STORY_REPLY"
  | "LIVE_COMMENT"
  | "AD_COMMENT"
  | "DIRECT_DM";
export type AbVariant = "A" | "B";

export interface AbResultsResponse {
  automationId: string;
  abTestEnabled: boolean;
  abWinner: AbVariant | null;
  variants: {
    A: { dmsSent: number; clicks: number; ctrPct: number };
    B: { dmsSent: number; clicks: number; ctrPct: number };
  };
}

export interface OwnerAlert {
  id: string;
  userId: string;
  automationId: string | null;
  type: "BINDING_FAILED" | "LINK_BROKEN" | "PRICE_CHANGED" | "OUT_OF_STOCK";
  title: string;
  message: string;
  isRead: boolean;
  resolvedAt: string | null;
  createdAt: string;
}

export interface FlaggedCommentRecord {
  id: string;
  automationId: string;
  instagramAccountId: string;
  commentId: string;
  commenterInstagramId: string;
  commenterHandle: string | null;
  commentText: string;
  reason: string;
  status: "PENDING" | "APPROVED_AND_SENT" | "DISMISSED";
  createdAt: string;
  automation?: { id: string; name: string; mediaId: string | null };
  instagramAccount?: { id: string; username: string | null };
}

export interface ProductFaqData {
  codAvailable?: boolean | null;
  deliveryDays?: string | null;
  returnPolicy?: string | null;
  sizesAvailable?: string | null;
  customFaqs?: Array<{ question: string; answer: string }>;
}

export interface FaqHandoffRecord {
  id: string;
  automationId: string;
  productId: string | null;
  instagramAccountId: string;
  senderIgId: string;
  senderHandle: string | null;
  channel: "COMMENT" | "DM";
  questionText: string;
  status: "OPEN" | "RESOLVED";
  createdAt: string;
  automation?: { id: string; name: string };
  product?: { id: string; name: string } | null;
}

export interface CommissionAnalytics {
  range: "7d" | "30d" | "90d";
  confirmedEarnings: number;
  pendingEarnings: number;
  totalClicks: number;
  avgEpc: number;
  topEarningPosts: Array<{
    automationId: string;
    name: string;
    earnings: number;
    clicks: number;
    epc: number;
  }>;
  topEarningProducts: Array<{
    productId: string;
    name: string;
    affiliateNetwork: AffiliateNetwork;
    earnings: number;
    clicks: number;
    epc: number;
  }>;
  highClickZeroCommissionProducts: Array<{
    productId: string;
    name: string;
    clicks: number;
  }>;
}

export interface AnalyticsOverview {
  range: "7d" | "30d" | "90d";
  commentsReceived: number;
  dmsSent: number;
  dmsDelivered: number;
  dmsRead: number;
  linkClicks: number;
  ctrPct: number;
  pendingFollowUnlocks?: number;
  autoUnlockedFollows?: number;
  surfaceBreakdown?: Array<{ surface: TriggerSurface; count: number }>;
  platformBreakdown?: Array<{ platform: SocialPlatform; count: number }>;
}

export interface AnalyticsRankings {
  range: "7d" | "30d" | "90d";
  topPosts: Array<{
    automationId: string;
    name: string;
    mediaId: string | null;
    mediaPermalink: string | null;
    comments: number;
    dmsSent: number;
    clicks: number;
    ctrPct: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    price: string | null;
    affiliateNetwork: AffiliateNetwork;
    clicks: number;
  }>;
  bestHours: Array<{ hourUtc: number; count: number }>;
  bestDays: Array<{ day: string; count: number }>;
}

export interface PreflightCheckItem {
  key: string;
  label: string;
  status: "pass" | "warn" | "fail";
  message: string;
}

export interface PreflightResult {
  ok: boolean;
  errors: PreflightCheckItem[];
  warnings: PreflightCheckItem[];
  checks: PreflightCheckItem[];
}

export interface AffiliateProduct {
  id: string;
  userId: string;
  name: string;
  brand: string | null;
  description: string | null;
  imageUrl: string | null;
  affiliateUrl: string;
  originalUrl: string | null;
  price: string | null;
  discountPrice: string | null;
  discountInfo: string | null;
  couponCode: string | null;
  affiliatePartner: string | null;
  category: string | null;
  ctaLabel: string;
  notes: string | null;
  status: ProductStatus;
  linkStatus?: LinkStatus;
  isAffiliateLink?: boolean;
  affiliateNetwork?: AffiliateNetwork;
  lastCheckedAt?: string | null;
  lastCheckError?: string | null;
  stockStatus?: StockStatus;
  previousPrice?: string | null;
  lastSyncedAt?: string | null;
  outOfStockBehavior?: OutOfStockBehavior;
  priceChangeThresholdPct?: number;
  faqData?: ProductFaqData | null;
  styleTags?: string[];
  alternativeProductIds?: string[];
  notifyMeEnabled?: boolean;
  watcherCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationProductItem {
  id?: string;
  affiliateProductId?: string | null;
  name: string;
  imageUrl?: string | null;
  description?: string | null;
  productUrl?: string | null;
  affiliateUrl: string;
  originalUrl?: string | null;
  price?: string | null;
  discountPrice?: string | null;
  category?: string | null;
  ctaLabel?: string;
  customMessage?: string | null;
  couponCode?: string | null;
  brand?: string | null;
  sortOrder?: number;
}

export interface Automation {
  id: string;
  platform?: SocialPlatform;
  instagramAccountId: string | null;
  facebookPageId?: string | null;
  facebookMediaType?: FacebookMediaType | null;
  name: string;
  targetMode?: TargetMode;
  mediaId: string | null;
  mediaPermalink: string | null;
  mediaType: MediaType | null;
  scheduledActivateAt?: string | null;
  bindingWindowEndAt?: string | null;
  mediaTypeFilter?: MediaTypeFilter;
  captionKeywordFilter?: string | null;
  boundMediaId?: string | null;
  boundMediaUrl?: string | null;
  boundThumbnailUrl?: string | null;
  boundAt?: string | null;
  bindingStatus?: BindingStatus | null;
  bindingError?: string | null;
  alerts?: OwnerAlert[];
  triggerType: AutomationTrigger;
  triggerSurfaces?: TriggerSurface[];
  keywordMatchMode?: KeywordMatchMode;
  keywordMatchLogic?: KeywordMatchLogic;
  keywords: string[];
  intentDetectionEnabled?: boolean;
  customIntentPhrases?: string[];
  excludedPhrases?: string[];
  publicReplyEnabled?: boolean;
  publicReplyText: string;
  publicReplyVariations?: string[];
  dmMessageText: string;
  dmLink: string | null;
  productDeliveryMode?: ProductDeliveryMode;
  carouselChoiceMode?: CarouselChoiceMode;
  productIntroText?: string | null;
  productClosingText?: string | null;
  products?: AutomationProductItem[];
  deliveryMode?: DeliveryMode;
  buttonLabel?: string | null;
  cooldownSeconds?: number;
  dmMeFallbackEnabled?: boolean;
  followRequired: boolean;
  followInstructionText: string | null;
  followSuccessText: string | null;
  followFallbackText: string | null;
  followUpEnabled?: boolean;
  followUpText?: string | null;
  faqAutoReplyEnabled?: boolean;
  faqHoldingReply?: string;
  similarSuggestionsEnabled?: boolean;
  unclickedFollowupDelayMinutes?: number;
  spamFilterEnabled?: boolean;
  hideSpamComments?: boolean;
  abTestEnabled?: boolean;
  variantBConfig?: { dmMessage?: string; ctaLabel?: string; followGateMessage?: string } | null;
  abWinner?: AbVariant | null;
  multilingualEnabled?: boolean;
  localizedTemplates?: { en?: string; hi?: string; hinglish?: string } | null;
  templateId: string | null;
  status: AutomationStatus;
  createdAt: string;
  updatedAt: string;
  instagramAccount?: InstagramAccountInfo | null;
  facebookPage?: {
    id: string;
    pageId: string;
    pageName: string;
  } | null;
}

export interface CreateAutomationPayload {
  platform?: SocialPlatform;
  instagramAccountId?: string | null;
  facebookPageId?: string | null;
  facebookMediaType?: FacebookMediaType | null;
  name: string;
  targetMode?: TargetMode;
  mediaId?: string | null;
  mediaPermalink?: string | null;
  mediaType?: MediaType | null;
  scheduledActivateAt?: string | null;
  bindingWindowEndAt?: string | null;
  bindingWindowMinutes?: number;
  mediaTypeFilter?: MediaTypeFilter;
  captionKeywordFilter?: string | null;
  boundMediaId?: string | null;
  boundMediaUrl?: string | null;
  boundThumbnailUrl?: string | null;
  boundAt?: string | null;
  bindingStatus?: BindingStatus | null;
  bindingError?: string | null;
  alerts?: OwnerAlert[];
  triggerType: AutomationTrigger;
  triggerSurfaces?: TriggerSurface[];
  keywordMatchMode?: KeywordMatchMode;
  keywordMatchLogic?: KeywordMatchLogic;
  keywords: string[];
  intentDetectionEnabled?: boolean;
  customIntentPhrases?: string[];
  excludedPhrases?: string[];
  publicReplyEnabled?: boolean;
  publicReplyText: string;
  publicReplyVariations?: string[];
  dmMessageText: string;
  dmLink?: string | null;
  productDeliveryMode?: ProductDeliveryMode;
  carouselChoiceMode?: CarouselChoiceMode;
  productIntroText?: string | null;
  productClosingText?: string | null;
  products?: AutomationProductItem[];
  deliveryMode?: DeliveryMode;
  buttonLabel?: string | null;
  cooldownSeconds?: number;
  dmMeFallbackEnabled?: boolean;
  followRequired?: boolean;
  followInstructionText?: string | null;
  followSuccessText?: string | null;
  followFallbackText?: string | null;
  followUpEnabled?: boolean;
  followUpText?: string | null;
  faqAutoReplyEnabled?: boolean;
  faqHoldingReply?: string;
  similarSuggestionsEnabled?: boolean;
  unclickedFollowupDelayMinutes?: number;
  spamFilterEnabled?: boolean;
  hideSpamComments?: boolean;
  abTestEnabled?: boolean;
  variantBConfig?: { dmMessage?: string; ctaLabel?: string; followGateMessage?: string } | null;
  multilingualEnabled?: boolean;
  localizedTemplates?: { en?: string; hi?: string; hinglish?: string } | null;
  templateId?: string | null;
}

export interface UpdateAutomationPayload {
  name?: string;
  targetMode?: TargetMode;
  mediaId?: string | null;
  scheduledActivateAt?: string | null;
  bindingWindowEndAt?: string | null;
  bindingWindowMinutes?: number;
  mediaTypeFilter?: MediaTypeFilter;
  captionKeywordFilter?: string | null;
  boundMediaId?: string | null;
  boundMediaUrl?: string | null;
  boundThumbnailUrl?: string | null;
  boundAt?: string | null;
  bindingStatus?: BindingStatus | null;
  bindingError?: string | null;
  alerts?: OwnerAlert[];
  triggerType?: AutomationTrigger;
  triggerSurfaces?: TriggerSurface[];
  keywordMatchMode?: KeywordMatchMode;
  keywordMatchLogic?: KeywordMatchLogic;
  keywords?: string[];
  intentDetectionEnabled?: boolean;
  customIntentPhrases?: string[];
  excludedPhrases?: string[];
  publicReplyEnabled?: boolean;
  publicReplyText?: string;
  publicReplyVariations?: string[];
  dmMessageText?: string;
  dmLink?: string | null;
  productDeliveryMode?: ProductDeliveryMode;
  carouselChoiceMode?: CarouselChoiceMode;
  productIntroText?: string | null;
  productClosingText?: string | null;
  products?: AutomationProductItem[];
  deliveryMode?: DeliveryMode;
  buttonLabel?: string | null;
  cooldownSeconds?: number;
  dmMeFallbackEnabled?: boolean;
  followRequired?: boolean;
  followInstructionText?: string | null;
  followSuccessText?: string | null;
  followFallbackText?: string | null;
  followUpEnabled?: boolean;
  followUpText?: string | null;
  faqAutoReplyEnabled?: boolean;
  faqHoldingReply?: string;
  similarSuggestionsEnabled?: boolean;
  unclickedFollowupDelayMinutes?: number;
  spamFilterEnabled?: boolean;
  hideSpamComments?: boolean;
  abTestEnabled?: boolean;
  variantBConfig?: { dmMessage?: string; ctaLabel?: string; followGateMessage?: string } | null;
  multilingualEnabled?: boolean;
  localizedTemplates?: { en?: string; hi?: string; hinglish?: string } | null;
  templateId?: string | null;
}

export interface Template {
  id: string;
  name: string;
  category: string;
  description?: string | null;
  triggerType: AutomationTrigger;
  keywords: string[];
  publicReplyText: string;
  dmMessageText: string;
  dmLink?: string | null;
  followRequired: boolean;
  followInstructionText?: string | null;
  followSuccessText?: string | null;
  followFallbackText?: string | null;
  isSystem: boolean;
}

export interface InstagramMedia {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_product_type?: "FEED" | "REELS" | "STORY" | "AD";
  thumbnail_url?: string;
  media_url?: string;
  permalink?: string;
  timestamp: string;
}

export type ExecutionStatusType =
  | "PENDING"
  | "PROCESSING"
  | "RETRY_PENDING"
  | "COMPLETED"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

export type ActionStatusType =
  | "PENDING"
  | "PROCESSING"
  | "RETRY_PENDING"
  | "SUCCESS"
  | "FAILED"
  | "UNKNOWN"
  | "SKIPPED"
  | "CANCELLED";

export type ConversationStateType =
  | "HOOK_SENT"
  | "AWAITING_TAP"
  | "TAPPED"
  | "FOLLOW_CHECKING"
  | "AWAITING_FOLLOW"
  | "COMPLETED"
  | "EXPIRED_WINDOW"
  | "FAILED"
  | "NEEDS_RECONNECT";

export type DeliveryActionType =
  | "PUBLIC_REPLY"
  | "HOOK_DM"
  | "REWARD_DM"
  | "FOLLOW_PROMPT"
  | "FOLLOW_SUCCESS_DM"
  | "FOLLOW_RETRY_DM"
  | "FOLLOW_FALLBACK_DM";

export type DeliveryActionStatusType =
  | "PENDING"
  | "SENDING"
  | "SENT"
  | "FAILED"
  | "RETRY_SCHEDULED"
  | "NEEDS_REVIEW"
  | "SKIPPED"
  | "CANCELLED";

export interface DeliveryActionRecord {
  id: string;
  actionType: DeliveryActionType;
  status: DeliveryActionStatusType;
  attempts: number;
  metaId: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  sentAt: string | null;
}

export interface ExecutionRecord {
  id: string;
  automationId: string;
  commenterIgsid?: string | null;
  status: ExecutionStatusType;
  conversationState?: ConversationStateType;
  publicReplyStatus: ActionStatusType;
  privateReplyStatus: ActionStatusType;
  metaReplyId: string | null;
  metaPrivateReplyId: string | null;
  errorMessage: string | null;
  retryCount: number;
  lastAttemptAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  followCheckStatus: ActionStatusType | null;
  followCheckSentAt: string | null;
  followCheckVerifiedAt: string | null;
  followCheckRetryCount: number;
  metaFollowCheckReplyId: string | null;
  followVerificationOutcome: string | null;
  followCheckError: string | null;
  deliveryActions?: DeliveryActionRecord[];
  automation: {
    id: string;
    name: string;
    platform?: SocialPlatform;
    mediaId: string | null;
    triggerType: AutomationTrigger;
    followRequired: boolean;
    instagramAccount: {
      id: string;
      username: string | null;
      instagramUserId: string;
    } | null;
    facebookPage?: {
      id: string;
      pageId: string;
      pageName: string;
    } | null;
  };
  webhookEvent: {
    id: string;
    commentId: string;
    mediaId: string;
    commenterUsername: string | null;
    commentText: string;
    status: string;
    receivedAt: string;
    processedAt: string | null;
  };
  messagingEvents?: Array<{
    id: string;
    providerEventId: string;
    status: string;
    receivedAt: string;
    processedAt: string | null;
  }>;
}

export interface ExecutionListResponse {
  items: ExecutionRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
