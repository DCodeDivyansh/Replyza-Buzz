"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  AbResultsResponse,
  Automation,
  ExecutionListResponse,
  ExecutionRecord,
  FacebookPageInfo,
} from "@/types/automation";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/spinner";
import { ErrorAlert } from "@/components/feedback/error-alert";
import { formatDate, formatDateTime } from "@/lib/utils";
import {
  ArrowLeft,
  Edit2,
  Trash2,
  Play,
  Pause,
  ExternalLink,
  MessageSquare,
  Send,
  Link as LinkIcon,
  Clock,
  UserCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  BookmarkPlus,
} from "lucide-react";
import { InstagramIcon } from "@/components/ui/icons";
import { WorkflowDiagram } from "@/components/automations/workflow-diagram";

export default function AutomationDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [automation, setAutomation] = useState<Automation | null>(null);
  const [recentExecutions, setRecentExecutions] = useState<ExecutionRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [showCloneFbModal, setShowCloneFbModal] = useState(false);
  const [fbPages, setFbPages] = useState<FacebookPageInfo[]>([]);
  const [selectedFbPageId, setSelectedFbPageId] = useState("");
  const [isCloningFb, setIsCloningFb] = useState(false);
  const [abResults, setAbResults] = useState<AbResultsResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest<AbResultsResponse>(`/automations/${id}/ab-results`)
      .then((res) => {
        if (!cancelled && res.data) {
          setAbResults(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  useEffect(() => {
    async function loadAutomation() {
      try {
        const [autoRes, execRes] = await Promise.all([
          apiRequest<Automation>(`/automations/${id}`),
          apiRequest<ExecutionListResponse>(`/automations/${id}/executions?limit=5`).catch(() => null),
        ]);
        setAutomation(autoRes.data || null);
        if (execRes?.data?.items) {
          setRecentExecutions(execRes.data.items);
        }
      } catch (err) {
        if (err instanceof ApiClientError) {
          setError(err.message);
        } else {
          setError("Failed to load automation details.");
        }
      } finally {
        setIsLoading(false);
      }
    }

    loadAutomation();
  }, [id]);

  const handleToggleStatus = async () => {
    if (!automation) return;
    const nextStatus = automation.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    setIsUpdatingStatus(true);

    try {
      const res = await apiRequest<Automation>(`/automations/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });

      if (res.data) {
        setAutomation(res.data);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        alert(err.message);
      } else {
        alert("Failed to update status.");
      }
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await apiRequest(`/automations/${id}`, {
        method: "DELETE",
      });
      router.push("/automations");
    } catch (err) {
      if (err instanceof ApiClientError) {
        alert(err.message);
      } else {
        alert("Failed to delete automation.");
      }
      setIsDeleting(false);
      setShowDeleteModal(false);
    }
  };

  const handleRebind = async () => {
    setIsUpdatingStatus(true);
    try {
      const res = await apiRequest<Automation>(`/automations/${id}/rebind`, {
        method: "POST",
        body: JSON.stringify({ bindingWindowMinutes: 30 }),
      });
      if (res.data) {
        setAutomation(res.data);
      }
    } catch (err) {
      alert(err instanceof ApiClientError ? err.message : "Failed to retry binding.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleApplyWinner = async (winner: "A" | "B") => {
    setIsUpdatingStatus(true);
    try {
      await apiRequest(`/automations/${id}/ab-winner`, {
        method: "POST",
        body: JSON.stringify({ winner }),
      });
      setAbResults((prev) => (prev ? { ...prev, abWinner: winner, abTestEnabled: false } : prev));
      alert(`Applied Variant ${winner} as the winning DM!`);
    } catch (err) {
      alert(err instanceof ApiClientError ? err.message : "Failed to apply winner.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleOpenCloneFb = async () => {
    setShowCloneFbModal(true);
    try {
      const res = await apiRequest<FacebookPageInfo[]>("/facebook/pages");
      if (res.data) {
        setFbPages(res.data);
        setSelectedFbPageId((prev) => prev || res.data?.[0]?.id || "");
      }
    } catch {
      setFbPages([]);
    }
  };

  const handleCloneToFacebook = async () => {
    if (!selectedFbPageId) return;
    setIsCloningFb(true);
    try {
      const res = await apiRequest<Automation>(
        `/automations/${id}/duplicate-to-facebook`,
        {
          method: "POST",
          body: JSON.stringify({ facebookPageId: selectedFbPageId }),
        }
      );
      setShowCloneFbModal(false);
      if (res.data?.id) {
        router.push(`/automations/${res.data.id}`);
      }
    } catch (err) {
      alert(err instanceof ApiClientError ? err.message : "Failed to clone to Facebook.");
    } finally {
      setIsCloningFb(false);
    }
  };

  const handleSaveAsTemplate = async () => {
    setIsUpdatingStatus(true);
    try {
      await apiRequest(`/automations/${id}/save-as-template`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      alert("Saved as a reusable template in Templates!");
    } catch (err) {
      alert(err instanceof ApiClientError ? err.message : "Failed to save template.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-20 flex justify-center">
        <Spinner size="md" label="Loading automation details..." />
      </div>
    );
  }

  if (error || !automation) {
    return (
      <div className="max-w-2xl mx-auto py-12 space-y-4">
        <ErrorAlert message={error || "Automation not found"} />
        <Link href="/automations">
          <Button variant="secondary" size="sm" className="gap-1.5">
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Automations</span>
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Top action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/automations">
            <Button variant="ghost" size="sm" className="p-2 text-zinc-500">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold tracking-tight text-zinc-900">
                {automation.name}
              </h2>
              <Badge status={automation.status} />
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Created on {formatDate(automation.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {automation.status === "ACTIVE" ? (
            <Button
              variant="secondary"
              size="sm"
              isLoading={isUpdatingStatus}
              onClick={handleToggleStatus}
              className="gap-1.5 text-amber-700 hover:bg-amber-50"
            >
              <Pause className="h-3.5 w-3.5" />
              <span>Pause</span>
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              isLoading={isUpdatingStatus}
              onClick={handleToggleStatus}
              className="gap-1.5 text-emerald-700 hover:bg-emerald-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Activate</span>
            </Button>
          )}

          <Link href={`/automations/${id}/edit`}>
            <Button variant="secondary" size="sm" className="gap-1.5">
              <Edit2 className="h-3.5 w-3.5" />
              <span>Edit</span>
            </Button>
          </Link>

          <Button
            variant="secondary"
            size="sm"
            isLoading={isUpdatingStatus}
            onClick={() => void handleSaveAsTemplate()}
            className="gap-1.5"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>Save as Template</span>
          </Button>

          {automation.platform !== "FACEBOOK" && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleOpenCloneFb()}
              className="gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Clone to Facebook</span>
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDeleteModal(true)}
            className="text-zinc-400 hover:text-red-600 hover:bg-red-50 p-2"
            title="Delete"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Grid of details */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left 2 cols: Main details */}
        <div className="md:col-span-2 space-y-6">
          {/* Scheduled Auto-Binding Proof Card */}
          {(automation.targetMode === "SCHEDULED_TIME" ||
            automation.targetMode === "NEXT_POST" ||
            automation.bindingStatus) && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle>Scheduled Binding Proof</CardTitle>
                {automation.bindingStatus === "BOUND" ||
                ((automation.boundMediaId || automation.mediaId) &&
                  automation.status === "ACTIVE") ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Active &amp; Bound
                  </span>
                ) : automation.bindingStatus === "FAILED" || automation.status === "EXPIRED" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Binding Failed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-700">
                    <Clock className="h-3.5 w-3.5" />
                    Waiting for Post
                  </span>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {automation.bindingStatus === "FAILED" || automation.status === "EXPIRED" ? (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-rose-800">
                      <p className="font-semibold">Auto-binding did not match a live post</p>
                      <p className="mt-0.5 text-rose-700">
                        {automation.bindingError ||
                          "No matching post was detected before the binding window ended."}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      isLoading={isUpdatingStatus}
                      onClick={handleRebind}
                      className="gap-1.5 shrink-0 border-rose-300 text-rose-800 hover:bg-rose-100"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Retry / Rebind</span>
                    </Button>
                  </div>
                ) : automation.boundMediaId || automation.mediaId ? (
                  <div className="flex items-center gap-3.5 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                    {automation.boundThumbnailUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={automation.boundThumbnailUrl}
                        alt="Bound Instagram post"
                        className="h-14 w-14 rounded-lg object-cover border border-emerald-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-zinc-900">
                        Bound Media ID: <span className="font-mono">{automation.boundMediaId || automation.mediaId}</span>
                      </p>
                      {automation.boundAt && (
                        <p className="text-[11px] text-zinc-600">
                          Bound at {formatDateTime(automation.boundAt)}
                        </p>
                      )}
                      {(automation.boundMediaUrl || automation.mediaPermalink) && (
                        <a
                          href={automation.boundMediaUrl || automation.mediaPermalink || "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#E1306C] hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>View Live Post on Instagram</span>
                        </a>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-600">
                    Monitoring @{automation.instagramAccount?.username || "instagram"} for your next matching post
                    {automation.scheduledActivateAt
                      ? ` starting ${formatDateTime(automation.scheduledActivateAt)}`
                      : ""}
                    .
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {/* A/B Test Results Card */}
          {(automation.abTestEnabled || automation.abWinner || abResults?.abTestEnabled || abResults?.abWinner) && abResults && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle>A/B Test DM Performance</CardTitle>
                {abResults.abWinner && (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    Winner: Variant {abResults.abWinner}
                  </span>
                )}
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(["A", "B"] as const).map((variantKey) => {
                  const stats = abResults.variants[variantKey];
                  const isWinner = abResults.abWinner === variantKey;
                  return (
                    <div
                      key={variantKey}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        isWinner
                          ? "border-emerald-300 bg-emerald-50/40"
                          : "border-zinc-200 bg-zinc-50"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-zinc-900">
                          Variant {variantKey}
                        </span>
                        <span className="text-xs font-mono font-bold text-[#E1306C]">
                          {stats.ctrPct}% CTR
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-600">
                        {stats.dmsSent} DMs sent · {stats.clicks} link clicks
                      </p>
                      {!abResults.abWinner && (
                        <Button
                          size="sm"
                          variant="secondary"
                          isLoading={isUpdatingStatus}
                          onClick={() => void handleApplyWinner(variantKey)}
                          className="w-full text-xs"
                        >
                          Apply Variant {variantKey} as Winner
                        </Button>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Triggers & Keywords */}
          <Card>
            <CardHeader>
              <CardTitle>Trigger Condition</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between text-xs pb-3 border-b border-zinc-100">
                <span className="text-zinc-500 font-medium">Trigger Mode</span>
                <span className="font-semibold text-zinc-800">
                  {automation.triggerType === "KEYWORD"
                    ? "Specific Keywords"
                    : "Any Comment"}
                </span>
              </div>

              {automation.triggerType === "KEYWORD" && (
                <div>
                  <p className="text-xs text-zinc-500 mb-2">
                    Matching Keywords ({automation.keywords.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {automation.keywords.map((kw, idx) => (
                      <span
                        key={idx}
                        className="text-xs bg-indigo-50 text-indigo-700 font-medium px-2.5 py-1 rounded-md border border-indigo-100"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Automated Responses */}
          <Card>
            <CardHeader>
              <CardTitle>Automated Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Public reply */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                  <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Public Comment Reply</span>
                </div>
                <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 leading-relaxed">
                  {automation.publicReplyText}
                </div>
              </div>

              {/* Private DM */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                  <Send className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Private Direct Message</span>
                </div>
                <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                  {automation.dmMessageText}
                </div>
              </div>

              {/* DM Link */}
              {automation.dmLink && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                    <LinkIcon className="h-3.5 w-3.5 text-indigo-600" />
                    <span>Attached Call-to-Action Link</span>
                  </div>
                  <a
                    href={automation.dmLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                  >
                    <span>{automation.dmLink}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {/* Follow-to-Get-Link Status */}
              {automation.followRequired && (
                <div className="space-y-2 pt-3 border-t border-zinc-150">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-700">
                    <UserCheck className="h-3.5 w-3.5 text-purple-600" />
                    <span>Follow-to-Get-Link (Gate Active)</span>
                  </div>
                  <div className="p-3 rounded-lg bg-purple-50/50 border border-purple-100 text-xs text-purple-900 space-y-1.5">
                    <p>
                      <strong>Instruction:</strong> {automation.followInstructionText || "Follow to get link"}
                    </p>
                    {automation.followSuccessText && (
                      <p>
                        <strong>Success Delivery:</strong> {automation.followSuccessText}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right 1 col: Post & Account Info */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Instagram Post</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5 text-xs">
              <div>
                <p className="text-zinc-400 font-medium">Connected Account</p>
                <div className="flex items-center gap-1.5 font-semibold text-zinc-800 mt-0.5">
                  <InstagramIcon className="h-3.5 w-3.5 text-pink-600" />
                  <span>
                    {automation.instagramAccount?.username
                      ? `@${automation.instagramAccount.username}`
                      : "Instagram"}
                  </span>
                </div>
              </div>

              <div>
                <p className="text-zinc-400 font-medium">Media ID</p>
                <p className="font-mono text-zinc-700 break-all mt-0.5">
                  {automation.mediaId}
                </p>
              </div>

              {automation.mediaType && (
                <div>
                  <p className="text-zinc-400 font-medium">Media Type</p>
                  <p className="font-medium text-zinc-700 mt-0.5">
                    {automation.mediaType}
                  </p>
                </div>
              )}

              {automation.mediaPermalink && (
                <div className="pt-2">
                  <a
                    href={automation.mediaPermalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    <span>View Post on Instagram</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </CardContent>

            <CardFooter className="text-[11px] text-zinc-400 flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <span>Last updated: {formatDateTime(automation.updatedAt)}</span>
            </CardFooter>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Workflow Pipeline</CardTitle>
            </CardHeader>
            <CardContent>
              <WorkflowDiagram
                triggerType={automation.triggerType}
                keywords={automation.keywords}
                publicReplyText={automation.publicReplyText}
                dmMessageText={automation.dmMessageText}
                dmLink={automation.dmLink}
                followRequired={automation.followRequired}
                followSuccessText={automation.followSuccessText}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm">Recent Executions</CardTitle>
              <Link href="/activity" className="text-xs font-medium text-indigo-600 hover:underline">
                View All
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {recentExecutions.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No comment executions recorded yet for this automation.
                </p>
              ) : (
                recentExecutions.map((exec) => (
                  <div
                    key={exec.id}
                    className="p-2.5 rounded-lg border border-zinc-200/80 bg-zinc-50/60 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-zinc-800 truncate">
                        {exec.webhookEvent.commenterUsername
                          ? `@${exec.webhookEvent.commenterUsername}`
                          : "Instagram User"}
                      </span>
                      <Badge
                        variant={
                          exec.status === "COMPLETED"
                            ? "green"
                            : exec.status === "FAILED"
                              ? "danger"
                              : "paused"
                        }
                      >
                        {exec.status}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-zinc-500 truncate">
                      &ldquo;{exec.webhookEvent.commentText}&rdquo;
                    </p>
                    {(exec.errorMessage || exec.followCheckError) && (
                      <p className="text-[11px] text-red-600">
                        {exec.followCheckError || exec.errorMessage}
                      </p>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete Automation"
        description="Are you sure you want to permanently delete this automation?"
      >
        <div className="space-y-4 pt-2">
          <p className="text-xs text-zinc-600">
            This will permanently remove <strong>{automation.name}</strong>.
          </p>
          <div className="flex items-center justify-end gap-3 pt-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowDeleteModal(false)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              isLoading={isDeleting}
              onClick={handleDelete}
            >
              Confirm Delete
            </Button>
          </div>
        </div>
      </Modal>

      {/* Clone to Facebook Modal */}
      <Modal
        isOpen={showCloneFbModal}
        onClose={() => setShowCloneFbModal(false)}
        title="Clone Automation to Facebook"
      >
        <div className="space-y-4">
          <p className="text-xs text-zinc-600">
            Select a connected Facebook Page to create a draft Facebook automation with the same triggers, products, and DM copy.
          </p>
          {fbPages.length === 0 ? (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
              No Facebook Pages connected yet. Connect a Page under Channels first.
            </p>
          ) : (
            <select
              value={selectedFbPageId}
              onChange={(e) => setSelectedFbPageId(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-900"
            >
              {fbPages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.pageName}
                </option>
              ))}
            </select>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowCloneFbModal(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              isLoading={isCloningFb}
              disabled={!selectedFbPageId}
              onClick={() => void handleCloneToFacebook()}
            >
              Clone Draft
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
