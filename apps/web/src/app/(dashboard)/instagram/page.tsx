"use client";

import React, { useState, useEffect } from "react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { InstagramAccountInfo, FacebookPageInfo } from "@/types/automation";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ErrorAlert } from "@/components/feedback/error-alert";
import {
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  Info,
} from "lucide-react";
import { InstagramIcon } from "@/components/ui/icons";

interface OAuthStartResponse {
  authUrl?: string;
  testPageUrl: string;
}

export default function InstagramPage() {
  const [knownAccounts, setKnownAccounts] = useState<InstagramAccountInfo[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [facebookPages, setFacebookPages] = useState<FacebookPageInfo[]>([]);
  const [isLoadingPages, setIsLoadingPages] = useState(true);
  const [isStartingFbOAuth, setIsStartingFbOAuth] = useState(false);
  const [disconnectingPageId, setDisconnectingPageId] = useState<string | null>(null);
  const [isStartingOAuth, setIsStartingOAuth] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("instagram") === "error") {
        return params.get("message") || "Instagram connection failed.";
      }
    }
    return null;
  });
  const [oauthSessionUrl, setOauthSessionUrl] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    async function fetchAccounts() {
      try {
        const res = await apiRequest<InstagramAccountInfo[]>("/instagram/accounts");
        if (!ignore && res.data) {
          setKnownAccounts(res.data);
        }
      } catch (err) {
        console.warn("Could not retrieve connected Instagram accounts:", err);
      } finally {
        if (!ignore) {
          setIsLoadingAccounts(false);
        }
      }
    }

    fetchAccounts();
    apiRequest<FacebookPageInfo[]>("/facebook/pages")
      .then((res) => {
        if (!ignore && res.data) {
          setFacebookPages(res.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setIsLoadingPages(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  const handleStartFacebookOAuth = async () => {
    setIsStartingFbOAuth(true);
    setOauthError(null);
    try {
      const res = await apiRequest<{ authUrl?: string; url?: string }>("/facebook/oauth/start");
      const targetUrl = res.data?.authUrl || res.data?.url;
      if (targetUrl) {
        window.location.href = targetUrl;
      } else {
        setOauthError("Facebook OAuth URL is not configured.");
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setOauthError(err.message);
      } else {
        setOauthError("Failed to start Facebook OAuth flow.");
      }
    } finally {
      setIsStartingFbOAuth(false);
    }
  };

  const handleDisconnectPage = async (pageId: string) => {
    setDisconnectingPageId(pageId);
    try {
      await apiRequest(`/facebook/pages/${pageId}`, { method: "DELETE" });
      setFacebookPages((prev) => prev.filter((p) => p.id !== pageId));
    } catch (err) {
      if (err instanceof ApiClientError) {
        setOauthError(err.message);
      } else {
        setOauthError("Failed to disconnect Facebook Page.");
      }
    } finally {
      setDisconnectingPageId(null);
    }
  };

  const handleResubscribe = async (accountId: string) => {
    setSubscribingId(accountId);
    setOauthError(null);
    try {
      const res = await apiRequest<InstagramAccountInfo>(
        `/instagram/accounts/${accountId}/subscribe`,
        { method: "POST" }
      );
      if (res.data) {
        setKnownAccounts((prev) =>
          prev.map((a) => (a.id === accountId ? { ...a, ...res.data } : a))
        );
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setOauthError(err.message);
      } else {
        setOauthError("Failed to verify webhook subscription.");
      }
    } finally {
      setSubscribingId(null);
    }
  };

  const handleDisconnect = async (accountId: string) => {
    setDisconnectingId(accountId);
    try {
      await apiRequest(`/instagram/accounts/${accountId}`, { method: "DELETE" });
      setKnownAccounts((prev) => prev.filter((a) => a.id !== accountId));
    } catch (err) {
      if (err instanceof ApiClientError) {
        setOauthError(err.message);
      } else {
        setOauthError("Failed to disconnect account.");
      }
    } finally {
      setDisconnectingId(null);
    }
  };

  const handleStartOAuth = async () => {
    setIsStartingOAuth(true);
    setOauthError(null);
    setOauthSessionUrl(null);

    try {
      // Backend OAuth initiation endpoint
      const res = await apiRequest<OAuthStartResponse>("/instagram/oauth/start");

      if (res.data?.authUrl) {
        // Full-page redirect to Meta; Meta returns to the API callback,
        // which sends the browser back to /instagram.
        window.location.href = res.data.authUrl;
        return;
      }

      if (res.data?.testPageUrl) {
        setOauthSessionUrl(res.data.testPageUrl);
        // Open the Meta OAuth page in a new window/tab
        window.open(res.data.testPageUrl, "_blank", "noopener,noreferrer");
      } else {
        throw new Error("Backend did not return an OAuth test URL");
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setOauthError(err.message);
      } else {
        setOauthError("Failed to initiate Instagram OAuth session.");
      }
    } finally {
      setIsStartingOAuth(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-zinc-900">
          Instagram Account Connection
        </h2>
        <p className="text-xs text-zinc-500 mt-1">
          Connect your Instagram Professional or Creator account to enable comment triggers and automated direct messaging.
        </p>
      </div>

      <ErrorAlert
        message={oauthError || ""}
        onDismiss={() => setOauthError(null)}
      />

      {/* Connection Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center text-white shadow-xs">
              <InstagramIcon className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Meta Instagram OAuth</CardTitle>
              <CardDescription>
                Uses official Meta Graph API v27.0 with encrypted token storage.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Status block */}
          <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-700">
                Connection Status
              </span>
              {isLoadingAccounts ? (
                <div className="h-4 w-24 bg-zinc-200 rounded animate-pulse" />
              ) : knownAccounts.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Connected ({knownAccounts.length} account{knownAccounts.length > 1 ? "s" : ""})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 bg-zinc-100 px-2.5 py-1 rounded-full border border-zinc-200">
                  <AlertCircle className="h-3.5 w-3.5 text-zinc-400" />
                  No accounts linked to automations
                </span>
              )}
            </div>

            {knownAccounts.length > 0 && (
              <div className="mt-3 pt-3 border-t border-zinc-200/80 space-y-2">
                <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                  Connected Instagram Accounts
                </p>
                {knownAccounts.map((account) => (
                  <div
                    key={account.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-white rounded-lg border border-zinc-200 text-xs gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <InstagramIcon className="h-4 w-4 text-pink-600 shrink-0" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-zinc-800">
                            {account.username ? `@${account.username}` : "Instagram Account"}
                          </span>
                          {account.status === "NEEDS_RECONNECT" ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded-full">
                              Needs Reconnect
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                              Active
                            </span>
                          )}
                          {account.webhookSubscribed ? (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-full">
                              Webhooks Subscribed
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 rounded-full">
                              Webhook Subscription Missing
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 text-[11px] text-zinc-400 mt-0.5">
                          <span className="font-mono">ID: {account.instagramUserId}</span>
                          {account.tokenExpiresAt && (
                            <span>
                              Token valid until: {new Date(account.tokenExpiresAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        {account.webhookSubscriptionError && !account.webhookSubscribed && (
                          <p className="text-[11px] text-red-600 mt-1">
                            Subscription error: {account.webhookSubscriptionError}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      {!account.webhookSubscribed && account.status !== "NEEDS_RECONNECT" && (
                        <Button
                          variant="outline"
                          size="sm"
                          isLoading={subscribingId === account.id}
                          onClick={() => handleResubscribe(account.id)}
                          className="text-indigo-700 hover:bg-indigo-50 border-indigo-200 h-7 text-xs"
                        >
                          Retry Subscription
                        </Button>
                      )}
                      {account.status === "NEEDS_RECONNECT" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleStartOAuth}
                          className="text-amber-700 hover:bg-amber-50 border-amber-200 h-7 text-xs"
                        >
                          Reconnect
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        isLoading={disconnectingId === account.id}
                        onClick={() => handleDisconnect(account.id)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700 h-7 text-xs"
                      >
                        Disconnect
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* OAuth Session Action */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-zinc-800">
              Initiate Meta Authorization
            </h4>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Clicking below contacts the backend to generate a secure HMAC-signed OAuth session and opens Meta&apos;s authorization flow. Once authorized, Meta assigns permissions to Replyza to detect comments and send direct messages.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                onClick={handleStartOAuth}
                isLoading={isStartingOAuth}
                className="gap-2 shadow-xs"
              >
                <InstagramIcon className="h-4 w-4" />
                <span>Connect Instagram with Meta</span>
              </Button>

              {oauthSessionUrl && (
                <a
                  href={oauthSessionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 underline underline-offset-2"
                >
                  <span>Re-open Authorization Window</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Requirements & Guidelines */}
          <div className="border-t border-zinc-100 pt-5 space-y-3">
            <h4 className="text-xs font-semibold text-zinc-800 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              Meta Prerequisites for Automation
            </h4>
            <ul className="space-y-2 text-xs text-zinc-600">
              <li className="flex items-start gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 mt-1.5 shrink-0" />
                <span>
                  <strong>Professional Account:</strong> Your Instagram account must be set to <em>Creator</em> or <em>Business</em> (personal accounts do not support API automation).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 mt-1.5 shrink-0" />
                <span>
                  <strong>Connected Facebook Page:</strong> The Instagram account must be linked to a Facebook Page where you have admin permissions.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 mt-1.5 shrink-0" />
                <span>
                  <strong>Connected Tools Permission:</strong> In Instagram App settings, allow &quot;Access to Messages&quot; under <em>Settings &gt; Messages and story replies &gt; Message controls</em>.
                </span>
              </li>
            </ul>
          </div>
        </CardContent>

        <CardFooter className="text-xs text-zinc-400 flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>
            Replyza encrypts all Meta access tokens with AES-256-GCM before database storage.
          </span>
        </CardFooter>
      </Card>

      {/* Facebook Pages Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <CardTitle className="text-base">Facebook Pages (Posts &amp; Reels)</CardTitle>
              <CardDescription>
                Connect your Facebook Pages to run comment-to-Messenger automations on Page Posts and Facebook Reels.
              </CardDescription>
            </div>
            <Button
              size="sm"
              isLoading={isStartingFbOAuth}
              onClick={handleStartFacebookOAuth}
              className="gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Connect Facebook Page
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoadingPages ? (
            <div className="h-12 bg-zinc-100 rounded-lg animate-pulse" />
          ) : facebookPages.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No Facebook Pages connected yet. Click &quot;Connect Facebook Page&quot; to link a Page you manage.
            </p>
          ) : (
            <div className="space-y-2">
              {facebookPages.map((page) => (
                <div
                  key={page.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-white rounded-lg border border-zinc-200 text-xs gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded">
                        FB
                      </span>
                      <span className="font-semibold text-zinc-800">{page.pageName}</span>
                      {page.webhookSubscribed ? (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                          Webhooks Active
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded-full">
                          Webhook Pending
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
                      Page ID: {page.pageId}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={disconnectingPageId === page.id}
                    onClick={() => handleDisconnectPage(page.id)}
                    className="text-red-600 hover:bg-red-50 border-red-200 h-7 text-xs self-end sm:self-auto"
                  >
                    Disconnect
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}