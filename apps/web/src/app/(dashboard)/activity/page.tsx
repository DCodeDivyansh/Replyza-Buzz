"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type {
  ExecutionListResponse,
  ExecutionRecord,
  FaqHandoffRecord,
  FlaggedCommentRecord,
  ActionStatusType,
  ExecutionStatusType,
} from "@/types/automation";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorAlert } from "@/components/feedback/error-alert";
import { Spinner } from "@/components/ui/spinner";
import { formatDateTime } from "@/lib/utils";
import {
  Activity,
  RefreshCw,
  MessageSquare,
  Send,
  UserCheck,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  Clock,
  XCircle,
} from "lucide-react";

function getExecutionBadge(status: ExecutionStatusType) {
  switch (status) {
    case "COMPLETED":
      return {
        label: "Completed",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: <CheckCircle2 className="h-3 w-3" />,
      };
    case "PROCESSING":
      return {
        label: "Processing",
        className: "bg-indigo-50 text-indigo-700 border-indigo-200",
        icon: <Clock className="h-3 w-3" />,
      };
    case "RETRY_PENDING":
      return {
        label: "Retry pending",
        className: "bg-amber-50 text-amber-700 border-amber-200",
        icon: <RefreshCw className="h-3 w-3" />,
      };
    case "PARTIAL":
      return {
        label: "Partial / Uncertain",
        className: "bg-amber-50 text-amber-800 border-amber-200",
        icon: <AlertTriangle className="h-3 w-3" />,
      };
    case "FAILED":
      return {
        label: "Failed",
        className: "bg-red-50 text-red-700 border-red-200",
        icon: <XCircle className="h-3 w-3" />,
      };
    case "CANCELLED":
      return {
        label: "Cancelled",
        className: "bg-zinc-100 text-zinc-600 border-zinc-200",
        icon: <XCircle className="h-3 w-3" />,
      };
    default:
      return {
        label: "Queued",
        className: "bg-zinc-100 text-zinc-700 border-zinc-200",
        icon: <Clock className="h-3 w-3" />,
      };
  }
}

function getActionLabel(
  kind: "public" | "private",
  status: ActionStatusType
): { label: string; className: string } {
  const successLabel = kind === "public" ? "Comment replied" : "DM sent";
  switch (status) {
    case "SUCCESS":
      return {
        label: successLabel,
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "UNKNOWN":
      return {
        label: "Delivery unknown",
        className: "bg-orange-50 text-orange-800 border-orange-200",
      };
    case "RETRY_PENDING":
      return {
        label: "Retry pending",
        className: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "FAILED":
      return {
        label: "Failed",
        className: "bg-red-50 text-red-700 border-red-200",
      };
    case "PROCESSING":
      return {
        label: "Processing",
        className: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    case "SKIPPED":
    case "CANCELLED":
      return {
        label: "Skipped",
        className: "bg-zinc-100 text-zinc-600 border-zinc-200",
      };
    default:
      return {
        label: "Pending",
        className: "bg-zinc-100 text-zinc-700 border-zinc-200",
      };
  }
}

function getFollowBadge(exec: ExecutionRecord): { label: string; className: string } | null {
  if (!exec.automation.followRequired) return null;
  if (exec.conversationState === "EXPIRED_WINDOW") {
    return {
      label: "Window expired (24h)",
      className: "bg-zinc-100 text-zinc-700 border-zinc-200",
    };
  }
  if (exec.conversationState === "NEEDS_RECONNECT") {
    return {
      label: "Reconnect Instagram",
      className: "bg-red-50 text-red-700 border-red-200",
    };
  }
  if (exec.followCheckStatus === "SUCCESS" && exec.followVerificationOutcome === "VERIFIED") {
    return {
      label: "Verified · Link sent",
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (exec.followCheckStatus === "UNKNOWN") {
    return {
      label: "Couldn't verify",
      className: "bg-orange-50 text-orange-800 border-orange-200",
    };
  }
  if (exec.followCheckStatus === "RETRY_PENDING") {
    return {
      label: "Follow retry pending",
      className: "bg-amber-50 text-amber-700 border-amber-200",
    };
  }
  if (exec.followCheckStatus === "FAILED") {
    if (exec.followVerificationOutcome === "UNSUPPORTED") {
      return {
        label: "Couldn't verify (unsupported)",
        className: "bg-red-50 text-red-700 border-red-200",
      };
    }
    if (exec.followVerificationOutcome === "PERMISSION_DENIED") {
      return {
        label: "Couldn't verify (permission denied)",
        className: "bg-red-50 text-red-700 border-red-200",
      };
    }
    if (exec.followVerificationOutcome === "NOT_FOLLOWING") {
      return {
        label: "Not following",
        className: "bg-amber-50 text-amber-700 border-amber-200",
      };
    }
    return {
      label: "Follow verification failed",
      className: "bg-red-50 text-red-700 border-red-200",
    };
  }
  return {
    label: "Awaiting follow",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  };
}

export default function ActivityPage() {
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedExec, setSelectedExec] = useState<ExecutionRecord | null>(null);
  const [activeTab, setActiveTab] = useState<"executions" | "needs_review" | "faq_handoffs">("executions");
  const [flaggedComments, setFlaggedComments] = useState<FlaggedCommentRecord[]>([]);
  const [actingFlaggedId, setActingFlaggedId] = useState<string | null>(null);
  const [faqHandoffs, setFaqHandoffs] = useState<FaqHandoffRecord[]>([]);
  const [resolvingHandoffId, setResolvingHandoffId] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ExecutionRecord | null>(null);
  const [replyMessage, setReplyMessage] = useState("");
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const handleOpenReplyDm = (exec: ExecutionRecord) => {
    setReplyTarget(exec);
    setReplyMessage("");
    setReplyError(null);
  };

  const handleSendDirectReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget?.commenterIgsid || !replyTarget.automation.instagramAccount?.id) {
      return;
    }
    const trimmed = replyMessage.trim();
    if (!trimmed) {
      setReplyError("Please enter a message to send.");
      return;
    }

    setIsSendingReply(true);
    setReplyError(null);
    try {
      await apiRequest(
        `/instagram/accounts/${replyTarget.automation.instagramAccount.id}/send-dm`,
        {
          method: "POST",
          body: JSON.stringify({
            recipientIgsid: replyTarget.commenterIgsid,
            message: trimmed,
          }),
        }
      );
      const handle = replyTarget.webhookEvent.commenterUsername
        ? `@${replyTarget.webhookEvent.commenterUsername}`
        : "Instagram User";
      toast.success(`DM sent to ${handle}`);
      setReplyTarget(null);
      setReplyMessage("");
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Failed to send direct message via Meta Graph API.";
      setReplyError(msg);
      toast.error(msg);
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleApproveFlagged = async (id: string) => {
    setActingFlaggedId(id);
    try {
      await apiRequest(`/automations/flagged-comments/${id}/approve`, {
        method: "POST",
      });
      setFlaggedComments((prev) => prev.filter((f) => f.id !== id));
      toast.success("Comment approved and DM queued");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to approve comment");
    } finally {
      setActingFlaggedId(null);
    }
  };

  const handleResolveHandoff = async (id: string) => {
    setResolvingHandoffId(id);
    try {
      await apiRequest(`/automations/faq-handoffs/${id}/resolve`, {
        method: "PATCH",
      });
      setFaqHandoffs((prev) => prev.filter((h) => h.id !== id));
      toast.success("FAQ handoff marked resolved");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to resolve handoff");
    } finally {
      setResolvingHandoffId(null);
    }
  };

  const handleDismissFlagged = async (id: string) => {
    setActingFlaggedId(id);
    try {
      await apiRequest(`/automations/flagged-comments/${id}/dismiss`, {
        method: "POST",
      });
      setFlaggedComments((prev) => prev.filter((f) => f.id !== id));
      toast.success("Flagged comment dismissed");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to dismiss comment");
    } finally {
      setActingFlaggedId(null);
    }
  };

  const fetchExecutionsData = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      limit: "20",
    });
    if (statusFilter) {
      params.set("status", statusFilter);
    }

    const res = await apiRequest<ExecutionListResponse>(
      `/automations/executions?${params.toString()}`
    );
    return res.data;
  }, [page, statusFilter]);

  const handleRefresh = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchExecutionsData();
      if (data) {
        setExecutions(data.items);
        setTotalPages(data.pagination.totalPages);
        setTotal(data.pagination.total);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Failed to load execution history.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchExecutionsData()
      .then((data) => {
        if (!cancelled && data) {
          setExecutions(data.items);
          setTotalPages(data.pagination.totalPages);
          setTotal(data.pagination.total);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : "Failed to load execution history."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchExecutionsData]);

  useEffect(() => {
    let cancelled = false;
    apiRequest<FlaggedCommentRecord[]>("/automations/flagged-comments?status=PENDING")
      .then((res) => {
        if (!cancelled && res.data) {
          setFlaggedComments(res.data);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    apiRequest<FaqHandoffRecord[]>("/automations/faq-handoffs?status=OPEN")
      .then((res) => {
        if (!cancelled && res.data) {
          setFaqHandoffs(res.data);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-zinc-900">
            Activity & Execution History
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Real-time database-backed status for comment replies, DMs, and follow checks ({total} total)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by execution status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="PROCESSING">Processing</option>
            <option value="RETRY_PENDING">Retry Pending</option>
            <option value="PARTIAL">Partial / Unknown</option>
            <option value="FAILED">Failed</option>
            <option value="PENDING">Queued</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={isLoading}
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      <div className="flex items-center gap-2 border-b border-zinc-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("executions")}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "executions"
              ? "bg-zinc-900 text-white"
              : "text-zinc-600 hover:bg-zinc-100"
          }`}
        >
          Executions ({total})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("needs_review")}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "needs_review"
              ? "bg-zinc-900 text-white"
              : "text-zinc-600 hover:bg-zinc-100"
          }`}
        >
          Needs Review
          {flaggedComments.length > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {flaggedComments.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("faq_handoffs")}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "faq_handoffs"
              ? "bg-zinc-900 text-white"
              : "text-zinc-600 hover:bg-zinc-100"
          }`}
        >
          FAQ Handoffs
          {faqHandoffs.length > 0 && (
            <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {faqHandoffs.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === "faq_handoffs" ? (
        <div className="space-y-3">
          {faqHandoffs.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No open FAQ handoffs"
              description="Unanswered customer questions will appear here when FAQ Auto-Reply hands them off."
            />
          ) : (
            faqHandoffs.map((h) => (
              <Card key={h.id}>
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-zinc-900">
                        @{h.senderHandle || h.senderIgId}
                      </span>
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                        {h.channel}
                      </span>
                      {h.automation && (
                        <span className="text-[11px] text-zinc-500">
                          {h.automation.name}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-800 bg-zinc-50 rounded-lg border border-zinc-200 px-3 py-2">
                      &ldquo;{h.questionText}&rdquo;
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      Asked {formatDateTime(h.createdAt)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    isLoading={resolvingHandoffId === h.id}
                    onClick={() => void handleResolveHandoff(h.id)}
                  >
                    Mark Resolved
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : activeTab === "needs_review" ? (
        <div className="space-y-3">
          {flaggedComments.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No comments awaiting review"
              description="Ambiguous or excluded comments caught by Smart Intent Detection will appear here for one-click approval."
            />
          ) : (
            flaggedComments.map((fc) => (
              <Card key={fc.id}>
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-zinc-900">
                        @{fc.commenterHandle || fc.commenterInstagramId}
                      </span>
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        {fc.reason}
                      </span>
                      {fc.automation && (
                        <span className="text-[11px] text-zinc-500">
                          on {fc.automation.name}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-800 bg-zinc-50 rounded-lg border border-zinc-200 px-3 py-2">
                      &ldquo;{fc.commentText}&rdquo;
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      Flagged {formatDateTime(fc.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={actingFlaggedId === fc.id}
                      onClick={() => void handleDismissFlagged(fc.id)}
                    >
                      Dismiss
                    </Button>
                    <Button
                      size="sm"
                      isLoading={actingFlaggedId === fc.id}
                      onClick={() => void handleApproveFlagged(fc.id)}
                    >
                      Approve &amp; Send DM
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : (
        <>

      <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950 flex items-start gap-2.5">
        <HelpCircle className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-semibold">Instagram Platform Rules (Meta API)</p>
          <p className="text-indigo-900/85">
            Meta allows <strong>1 Private Reply DM per comment</strong> within <strong>7 days</strong>. Once a user taps your quick-reply button or sends a DM, a <strong>24-hour messaging window</strong> opens for follow verification and link delivery.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : executions.length === 0 ? (
        <Card>
          <CardContent className="p-8">
            <EmptyState
              icon={<Activity className="h-6 w-6 text-indigo-600" />}
              title="No Executions Found"
              description={
                statusFilter
                  ? "No automation executions match the selected status filter."
                  : "When users comment on your automated Instagram posts, real-time execution statuses and delivery logs will appear here."
              }
              className="border-0 bg-transparent p-0"
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {executions.map((exec) => {
            const execBadge = getExecutionBadge(exec.status);
            const publicBadge = getActionLabel("public", exec.publicReplyStatus);
            const privateBadge = getActionLabel("private", exec.privateReplyStatus);
            const followBadge = getFollowBadge(exec);
            const hasUnknown =
              exec.publicReplyStatus === "UNKNOWN" ||
              exec.privateReplyStatus === "UNKNOWN" ||
              exec.followCheckStatus === "UNKNOWN";

            return (
              <Card key={exec.id} className="overflow-hidden">
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 text-[9px] font-bold rounded ${
                            exec.automation.platform === "FACEBOOK"
                              ? "bg-blue-50 text-blue-700 border border-blue-200"
                              : "bg-pink-50 text-pink-700 border border-pink-200"
                          }`}
                        >
                          {exec.automation.platform === "FACEBOOK" ? "FB" : "IG"}
                        </span>
                        <Link
                          href={`/automations/${exec.automation.id}`}
                          className="text-sm font-semibold text-zinc-900 hover:text-indigo-600"
                        >
                          {exec.automation.name}
                        </Link>
                        <span className="text-xs text-zinc-400">
                          {exec.automation.platform === "FACEBOOK"
                            ? exec.automation.facebookPage?.pageName || "Facebook Page"
                            : exec.automation.instagramAccount?.username
                              ? `@${exec.automation.instagramAccount.username}`
                              : exec.automation.instagramAccount?.instagramUserId || "Instagram"}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">
                        Comment by{" "}
                        <span className="font-medium text-zinc-700">
                          {exec.webhookEvent.commenterUsername
                            ? `@${exec.webhookEvent.commenterUsername}`
                            : "Instagram User"}
                        </span>
                        : &ldquo;{exec.webhookEvent.commentText}&rdquo;
                      </p>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-full border ${execBadge.className}`}
                      >
                        {execBadge.icon}
                        {execBadge.label}
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {formatDateTime(exec.createdAt)}
                      </span>
                    </div>
                  </div>

                  {/* Per-action confirmed statuses */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium rounded-md border ${publicBadge.className}`}
                    >
                      <MessageSquare className="h-3 w-3" />
                      Public: {publicBadge.label}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium rounded-md border ${privateBadge.className}`}
                    >
                      <Send className="h-3 w-3" />
                      DM: {privateBadge.label}
                    </span>

                    {followBadge && (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium rounded-md border ${followBadge.className}`}
                      >
                        <UserCheck className="h-3 w-3" />
                        Follow: {followBadge.label}
                      </span>
                    )}

                    {exec.retryCount > 0 && (
                      <span className="text-[11px] text-zinc-500">
                        Retries: {exec.retryCount}
                      </span>
                    )}

                    <div className="ml-auto flex items-center gap-3">
                      {exec.automation.platform !== "FACEBOOK" &&
                        exec.commenterIgsid &&
                        exec.automation.instagramAccount?.id && (
                          <button
                            type="button"
                            onClick={() => handleOpenReplyDm(exec)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#E6DFD8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#161413] hover:border-[#E1306C] hover:text-[#E1306C] transition-colors cursor-pointer"
                          >
                            <Send className="h-3 w-3" />
                            Reply in DM
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setSelectedExec(exec)}
                        className="text-[11px] font-semibold text-[#E1306C] hover:underline cursor-pointer"
                      >
                        Inspect Timeline →
                      </button>
                    </div>
                  </div>

                  {/* Explicit failure or unknown delivery notice */}
                  {hasUnknown && (
                    <div className="flex items-start gap-2 p-2.5 rounded-lg bg-orange-50 border border-orange-200 text-xs text-orange-900">
                      <HelpCircle className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Delivery outcome uncertain:</span>{" "}
                        {exec.errorMessage ||
                          exec.followCheckError ||
                          "Meta did not return a definitive response. Automatic resend is blocked to prevent duplicate messages."}
                      </div>
                    </div>
                  )}

                  {!hasUnknown && (exec.errorMessage || exec.followCheckError) && (
                    <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                      <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Detail:</span>{" "}
                        {exec.followCheckError || exec.errorMessage}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-zinc-500">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Execution Timeline Modal */}
      <Modal
        isOpen={Boolean(selectedExec)}
        onClose={() => setSelectedExec(null)}
        title={selectedExec ? `Execution Timeline — ${selectedExec.automation.name}` : "Execution Timeline"}
        description={selectedExec ? `Execution ID: ${selectedExec.id}` : undefined}
      >
        {selectedExec && (
          <div className="space-y-4 pt-2 text-xs">
            <div className="p-3.5 rounded-xl bg-[#F8F5F8] space-y-1">
              <p className="font-semibold text-[#17131D]">
                1. Webhook Event Received ({formatDateTime(selectedExec.webhookEvent.receivedAt)})
              </p>
              <p className="text-[#827D87]">
                Comment ID: <span className="font-mono break-all">{selectedExec.webhookEvent.commentId}</span>
              </p>
              <p className="text-[#17131D]">
                “{selectedExec.webhookEvent.commentText}”
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8F5F8] space-y-1">
              <p className="font-semibold text-[#17131D]">
                2. Public Comment Reply — {selectedExec.publicReplyStatus}
              </p>
              <p className="text-[#827D87] font-mono break-all">
                Meta Reply ID: {selectedExec.metaReplyId || "Not confirmed"}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8F5F8] space-y-1">
              <p className="font-semibold text-[#17131D]">
                3. Private DM — {selectedExec.privateReplyStatus}
              </p>
              <p className="text-[#827D87] font-mono break-all">
                Meta DM ID: {selectedExec.metaPrivateReplyId || "Not confirmed"}
              </p>
            </div>

            {selectedExec.automation.followRequired && (
              <div className="p-3.5 rounded-xl bg-[#F8F5F8] space-y-1">
                <p className="font-semibold text-[#17131D]">
                  4. Follow Verification — {selectedExec.followCheckStatus || "PENDING"}
                </p>
                <p className="text-[#827D87]">
                  Outcome: {selectedExec.followVerificationOutcome || "Awaiting button tap"}
                </p>
                {selectedExec.metaFollowCheckReplyId && (
                  <p className="text-[#827D87] font-mono break-all">
                    Success DM ID: {selectedExec.metaFollowCheckReplyId}
                  </p>
                )}
              </div>
            )}

            {(selectedExec.errorMessage || selectedExec.followCheckError) && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800">
                <p className="font-semibold">Recorded Diagnostic</p>
                <p className="mt-0.5">{selectedExec.followCheckError || selectedExec.errorMessage}</p>
              </div>
            )}

            {selectedExec.deliveryActions && selectedExec.deliveryActions.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#F8F5F8] space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-[#17131D]">Delivery Actions</p>
                  {selectedExec.conversationState && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white border border-zinc-200 text-zinc-700">
                      State: {selectedExec.conversationState}
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {selectedExec.deliveryActions.map((da) => (
                    <div
                      key={da.id}
                      className="flex items-center justify-between gap-2 text-[11px] bg-white rounded-lg px-2.5 py-1.5 border border-zinc-200/70"
                    >
                      <span className="font-mono font-medium text-zinc-800">{da.actionType}</span>
                      <span className="text-zinc-600">
                        {da.status} ({da.attempts} {da.attempts === 1 ? "attempt" : "attempts"})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Live Reply in DM Modal */}
      <Modal
        isOpen={Boolean(replyTarget)}
        onClose={() => {
          if (!isSendingReply) {
            setReplyTarget(null);
            setReplyError(null);
          }
        }}
        title={
          replyTarget?.webhookEvent.commenterUsername
            ? `Reply in DM to @${replyTarget.webhookEvent.commenterUsername}`
            : "Reply in DM"
        }
        description={
          replyTarget?.automation.instagramAccount?.username
            ? `Sending from @${replyTarget.automation.instagramAccount.username} via Meta Instagram Graph API`
            : "Sending via Meta Instagram Graph API"
        }
      >
        {replyTarget && (
          <form onSubmit={handleSendDirectReply} className="space-y-4 pt-2">
            {replyError && (
              <ErrorAlert
                message={replyError}
                onDismiss={() => setReplyError(null)}
              />
            )}

            <div className="rounded-xl bg-[#F8F5F8] p-3 text-xs space-y-1">
              <p className="font-semibold text-[#17131D]">
                Recipient:{" "}
                {replyTarget.webhookEvent.commenterUsername
                  ? `@${replyTarget.webhookEvent.commenterUsername}`
                  : "Instagram User"}
              </p>
              <p className="text-[11px] font-mono text-[#827D87] break-all">
                IGSID: {replyTarget.commenterIgsid}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reply-dm-message"
                className="block text-xs font-semibold text-[#17131D]"
              >
                Message
              </label>
              <textarea
                id="reply-dm-message"
                rows={4}
                maxLength={1000}
                value={replyMessage}
                onChange={(e) => setReplyMessage(e.target.value)}
                placeholder="Type your direct message..."
                className="w-full rounded-xl border border-[#E6DFD8] bg-white px-3 py-2 text-xs text-[#161413] placeholder:text-[#9A918A] focus:border-[#E1306C] focus:outline-none"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSendingReply}
                onClick={() => {
                  setReplyTarget(null);
                  setReplyError(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                isLoading={isSendingReply}
                className="gap-1.5"
              >
                <Send className="h-3.5 w-3.5" />
                Send DM
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
