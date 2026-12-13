"use client";

import { useEffect, useState, useCallback } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  MessageCircle,
  RefreshCw,
  Rocket,
  Save,
  Send,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type {
  AutomationProductItem,
  PreflightResult,
  ProductDeliveryMode,
  TargetMode,
} from "@/types/automation";
import { WorkflowDiagram } from "../workflow-diagram";

export interface StepReviewProps {
  name: string;
  triggerType: "ANY_COMMENT" | "KEYWORD";
  keywords: string[];
  publicReplyEnabled: boolean;
  publicReplyText: string;
  dmMessageText: string;
  dmLink?: string;
  productCount: number;
  followRequired: boolean;
  followSuccessText: string;
  cooldownMinutes: number;
  onChangeCooldownMinutes: (val: number) => void;
  dmMeFallbackEnabled: boolean;
  onChangeDmMeFallbackEnabled: (val: boolean) => void;
  dmMeFallbackKeyword: string;
  onChangeDmMeFallbackKeyword: (val: string) => void;
  faqAutoReplyEnabled?: boolean;
  onChangeFaqAutoReplyEnabled?: (val: boolean) => void;
  similarSuggestionsEnabled?: boolean;
  onChangeSimilarSuggestionsEnabled?: (val: boolean) => void;
  isEditMode: boolean;
  automationId?: string;
  instagramAccountId?: string;
  targetMode?: TargetMode;
  mediaId?: string | null;
  productDeliveryMode?: ProductDeliveryMode;
  products?: AutomationProductItem[];
  saving: boolean;
  onSaveDraft: () => void;
  onActivate: () => void;
}

export function StepReview({
  name,
  triggerType,
  keywords,
  publicReplyEnabled,
  publicReplyText,
  dmMessageText,
  dmLink,
  productCount,
  followRequired,
  followSuccessText,
  cooldownMinutes,
  onChangeCooldownMinutes,
  dmMeFallbackEnabled,
  onChangeDmMeFallbackEnabled,
  dmMeFallbackKeyword,
  onChangeDmMeFallbackKeyword,
  faqAutoReplyEnabled = false,
  onChangeFaqAutoReplyEnabled,
  similarSuggestionsEnabled = false,
  onChangeSimilarSuggestionsEnabled,
  isEditMode,
  automationId,
  instagramAccountId,
  targetMode,
  mediaId,
  productDeliveryMode,
  products = [],
  saving,
  onSaveDraft,
  onActivate,
}: StepReviewProps) {
  const [preflight, setPreflight] = useState<PreflightResult | null>(null);
  const [preflightLoading, setPreflightLoading] = useState(true);
  const [overrideErrors, setOverrideErrors] = useState(false);

  const [recipientIgId, setRecipientIgId] = useState("");
  const [testDmLoading, setTestDmLoading] = useState(false);
  const [testDmResult, setTestDmResult] = useState<{
    mode: "live" | "simulated";
    previewText: string;
    note?: string;
  } | null>(null);
  const [testDmError, setTestDmError] = useState<string | null>(null);

  const buildPreflightBody = useCallback(
    () =>
      JSON.stringify({
        automationId,
        instagramAccountId: instagramAccountId || undefined,
        targetMode,
        mediaId,
        triggerType,
        cooldownSeconds: Math.max(0, cooldownMinutes) * 60,
        dmLink: dmLink ?? null,
        productDeliveryMode,
        products: products.map((p) => ({
          affiliateProductId: p.affiliateProductId ?? null,
          name: p.name,
          imageUrl: p.imageUrl ?? null,
          affiliateUrl: p.affiliateUrl,
        })),
      }),
    [
      automationId,
      instagramAccountId,
      targetMode,
      mediaId,
      triggerType,
      cooldownMinutes,
      dmLink,
      productDeliveryMode,
      products,
    ]
  );

  const runPreflight = useCallback(async () => {
    setPreflightLoading(true);
    try {
      const res = await apiRequest<PreflightResult>("/automations/preflight", {
        method: "POST",
        body: buildPreflightBody(),
      });
      if (res.data) {
        setPreflight(res.data);
      }
    } catch {
      // Non-blocking if preflight endpoint is temporarily unreachable
    } finally {
      setPreflightLoading(false);
    }
  }, [buildPreflightBody]);

  useEffect(() => {
    let cancelled = false;
    apiRequest<PreflightResult>("/automations/preflight", {
      method: "POST",
      body: buildPreflightBody(),
    })
      .then((res) => {
        if (!cancelled && res.data) {
          setPreflight(res.data);
        }
      })
      .catch(() => {
        // Non-blocking
      })
      .finally(() => {
        if (!cancelled) {
          setPreflightLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [buildPreflightBody]);

  const handleSendTestDm = async () => {
    if (!automationId) {
      setTestDmError("Save Draft first to send a Test DM for this automation.");
      return;
    }
    setTestDmLoading(true);
    setTestDmError(null);
    setTestDmResult(null);
    try {
      const res = await apiRequest<{
        mode: "live" | "simulated";
        previewText: string;
        note?: string;
      }>(`/automations/${automationId}/test-dm`, {
        method: "POST",
        body: JSON.stringify({
          recipientIgId: recipientIgId.trim() || undefined,
        }),
      });
      if (res.data) {
        setTestDmResult(res.data);
      }
    } catch (err) {
      setTestDmError(
        err instanceof ApiClientError ? err.message : "Failed to send test DM."
      );
    } finally {
      setTestDmLoading(false);
    }
  };

  const hasCriticalErrors = Boolean(preflight && preflight.errors.length > 0);
  const activateBlocked = hasCriticalErrors && !overrideErrors;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#E6DFD8] bg-white p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E655F]">
              Flow Blueprint
            </p>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-[#161413]">
              {name.trim() || "Untitled Automation"}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DFD8] bg-[#F7F1EC] px-3 py-1 font-mono text-[11px] font-semibold text-[#161413]">
            {productCount} {productCount === 1 ? "Product" : "Products"}
          </span>
        </div>

        <WorkflowDiagram
          triggerType={triggerType}
          keywords={keywords}
          publicReplyEnabled={publicReplyEnabled}
          publicReplyText={publicReplyText}
          dmMessageText={dmMessageText}
          dmLink={dmLink}
          productCount={productCount}
          followRequired={followRequired}
          followSuccessText={followSuccessText}
        />
      </div>

      <div className="rounded-2xl border border-[#E6DFD8] bg-white p-5 sm:p-6 space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E655F]">
            Delivery Guardrails
          </p>
          <h3 className="mt-0.5 text-base font-bold tracking-tight text-[#161413]">
            Rate-Limit &amp; Fallback Safety
          </h3>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[#E6DFD8] bg-[#F7F1EC]/50 p-4 space-y-2">
            <label
              htmlFor="builder-cooldown"
              className="flex items-center gap-2 text-xs font-semibold text-[#161413]"
            >
              <Clock className="h-3.5 w-3.5 text-[#E1306C]" />
              Per-User Cooldown (minutes)
            </label>
            <input
              id="builder-cooldown"
              type="number"
              min={0}
              max={10080}
              value={cooldownMinutes}
              onChange={(e) =>
                onChangeCooldownMinutes(Math.max(0, Number(e.target.value) || 0))
              }
              className="w-full rounded-xl border border-[#E6DFD8] bg-white px-3 py-2 font-mono text-sm text-[#161413] focus:border-[#161413] focus:outline-none"
            />
            <p className="text-[11px] text-[#6E655F]">
              Prevents duplicate DMs if the same follower comments multiple times.
            </p>
          </div>

          <div className="rounded-xl border border-[#E6DFD8] bg-[#F7F1EC]/50 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-xs font-semibold text-[#161413]">
                  <MessageCircle className="h-3.5 w-3.5 text-[#F77737]" />
                  DM-Me Fallback
                </p>
                <p className="mt-0.5 text-[11px] text-[#6E655F]">
                  Trigger DM if user messages keyword directly.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={dmMeFallbackEnabled}
                onClick={() => onChangeDmMeFallbackEnabled(!dmMeFallbackEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  dmMeFallbackEnabled ? "bg-[#E1306C]" : "bg-[#E6DFD8]"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                    dmMeFallbackEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {dmMeFallbackEnabled && (
              <div>
                <input
                  type="text"
                  value={dmMeFallbackKeyword}
                  onChange={(e) => onChangeDmMeFallbackKeyword(e.target.value)}
                  placeholder="Fallback keyword (e.g. LINK)"
                  className="w-full rounded-xl border border-[#E6DFD8] bg-white px-3 py-2 text-xs font-medium text-[#161413] placeholder:text-[#6E655F]/60 focus:border-[#161413] focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>

        {(onChangeFaqAutoReplyEnabled || onChangeSimilarSuggestionsEnabled) && (
          <div className="grid gap-4 sm:grid-cols-2">
            {onChangeFaqAutoReplyEnabled && (
              <label className="flex items-start justify-between gap-3 rounded-xl border border-[#E6DFD8] bg-[#F7F1EC]/50 p-4 cursor-pointer">
                <div>
                  <p className="text-xs font-semibold text-[#161413]">
                    FAQ Auto-Replies
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6E655F]">
                    Answer COD, delivery, and sizing questions from product facts; hand off unknowns to Activity.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={faqAutoReplyEnabled}
                  onChange={(e) => onChangeFaqAutoReplyEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#E6DFD8] text-[#E1306C] mt-0.5"
                />
              </label>
            )}

            {onChangeSimilarSuggestionsEnabled && (
              <label className="flex items-start justify-between gap-3 rounded-xl border border-[#E6DFD8] bg-[#F7F1EC]/50 p-4 cursor-pointer">
                <div>
                  <p className="text-xs font-semibold text-[#161413]">
                    Similar Product Follow-ups
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6E655F]">
                    Send 2–3 similar alternatives if a follower hasn&apos;t clicked after 2 hours.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={similarSuggestionsEnabled}
                  onChange={(e) => onChangeSimilarSuggestionsEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#E6DFD8] text-[#E1306C] mt-0.5"
                />
              </label>
            )}
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl border border-[#E6DFD8] bg-[#FCE8EC]/40 px-3.5 py-2.5 text-xs text-[#6E655F]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#E1306C]" />
          <span>
            Replies are dispatched sequentially via official Meta Graph API webhooks with built-in anti-spam pacing.
          </span>
        </div>
      </div>

      {/* Preflight Safety Checks & Test DM */}
      <div className="rounded-2xl border border-[#E6DFD8] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E655F]">
              Preflight Safety Checks
            </p>
            <h3 className="mt-0.5 text-sm font-bold text-[#161413]">
              Launch Readiness Verification
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void runPreflight()}
            disabled={preflightLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DFD8] px-3 py-1.5 text-[11px] font-semibold text-[#161413] hover:bg-[#FAF8F5] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${preflightLoading ? "animate-spin" : ""}`} />
            Re-run Checks
          </button>
        </div>

        {preflight ? (
          <div className="space-y-2">
            {preflight.checks.map((check) => (
              <div
                key={check.key}
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                  check.status === "fail"
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : check.status === "warn"
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                {check.status === "fail" ? (
                  <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                ) : check.status === "warn" ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-semibold">{check.label}</p>
                  <p className="text-[11px] opacity-90">{check.message}</p>
                </div>
              </div>
            ))}

            {hasCriticalErrors && (
              <label className="flex items-center gap-2 pt-1 text-xs font-medium text-rose-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideErrors}
                  onChange={(e) => setOverrideErrors(e.target.checked)}
                  className="h-4 w-4 rounded border-rose-300 text-rose-600"
                />
                Override critical errors and activate anyway
              </label>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#6E655F]">
            {preflightLoading ? "Running preflight checks..." : "Preflight checks ready."}
          </p>
        )}

        <div className="pt-3 border-t border-[#E6DFD8] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#161413]">Send Test DM</p>
              <p className="text-[11px] text-[#6E655F]">
                Preview or dispatch the exact DM payload before activating publicly.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={recipientIgId}
                onChange={(e) => setRecipientIgId(e.target.value)}
                placeholder="Optional IG-scoped recipient ID"
                className="rounded-xl border border-[#E6DFD8] px-3 py-1.5 text-xs text-[#161413] placeholder:text-[#9A918A] focus:border-[#E1306C] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSendTestDm}
                disabled={testDmLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#161413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E1306C] disabled:opacity-50 transition-colors"
              >
                <Send className="h-3 w-3" />
                {testDmLoading ? "Sending..." : "Send Test DM"}
              </button>
            </div>
          </div>

          {testDmError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {testDmError}
            </p>
          )}
          {testDmResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1.5">
              <p className="font-semibold">
                Test DM {testDmResult.mode === "live" ? "Delivered" : "Preview Rendered"}
              </p>
              {testDmResult.note && (
                <p className="text-[11px] text-emerald-800">{testDmResult.note}</p>
              )}
              <pre className="whitespace-pre-wrap rounded-lg bg-white/80 border border-emerald-200 p-2 text-[11px] text-[#161413] font-sans">
                {testDmResult.previewText}
              </pre>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[#E6DFD8] bg-white p-4 sm:p-5">
        <button
          type="button"
          disabled={saving}
          onClick={onSaveDraft}
          className="inline-flex items-center justify-center gap-2 rounded-full border border-[#E6DFD8] bg-[#F7F1EC] px-5 py-2.5 text-xs font-semibold text-[#161413] transition-colors hover:bg-[#EDE4DD] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {isEditMode ? "Save Changes" : "Save Draft"}
        </button>

        <button
          type="button"
          disabled={saving || activateBlocked}
          onClick={onActivate}
          className="group inline-flex items-center justify-center gap-3 rounded-full bg-[#161413] pl-5 pr-2 py-2 text-xs font-semibold text-white transition-all hover:bg-[#2A2624] disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-2">
            <Rocket className="h-3.5 w-3.5 text-[#F77737]" />
            {saving
              ? "Saving..."
              : isEditMode
                ? "Update & Activate"
                : "Activate Automation"}
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E1306C] text-white transition-transform duration-300 group-hover:rotate-45">
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </div>
    </div>
  );
}
