"use client";

import React, { useEffect, useState } from "react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";
import { toast } from "sonner";
import {
  Copy,
  Download,
  Key,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  Webhook,
} from "lucide-react";

type TeamRoleType = "OWNER" | "ADMIN" | "HELPER" | "VIEWER";

interface TeamMemberItem {
  id: string;
  memberUserId: string;
  email: string;
  role: TeamRoleType;
  createdAt: string;
}

interface TeamInviteItem {
  id: string;
  email: string;
  role: TeamRoleType;
  status: string;
  expiresAt: string;
}

interface AuditLogItem {
  id: string;
  actorUserId: string;
  actorRole: TeamRoleType;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  createdAt: string;
}

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface OutboundWebhookItem {
  id: string;
  name: string;
  url: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
}

interface WebhookDeliveryItem {
  id: string;
  event: string;
  status: "PENDING" | "SUCCESS" | "FAILED";
  httpStatus: number | null;
  attempts: number;
  createdAt: string;
}

const API_SCOPES = [
  "read:analytics",
  "read:products",
  "read:commissions",
  "read:automations",
] as const;

const WEBHOOK_EVENTS = [
  "link.clicked",
  "automation.triggered",
  "commission.recorded",
  "link.broken",
  "product.out_of_stock",
] as const;

export function TeamRolesTab() {
  const [members, setMembers] = useState<TeamMemberItem[]>([]);
  const [invites, setInvites] = useState<TeamInviteItem[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"ADMIN" | "HELPER" | "VIEWER">("HELPER");
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const [acceptToken, setAcceptToken] = useState("");
  const [loading, setLoading] = useState(false);

  const reload = () => {
    apiRequest<{ members: TeamMemberItem[]; invites: TeamInviteItem[] }>("/team/members")
      .then((res) => {
        if (res.data) {
          setMembers(res.data.members);
          setInvites(res.data.invites);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ members: TeamMemberItem[]; invites: TeamInviteItem[] }>("/team/members")
      .then((res) => {
        if (!cancelled && res.data) {
          setMembers(res.data.members);
          setInvites(res.data.invites);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ inviteUrl: string }>("/team/invites", {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      if (res.data?.inviteUrl) {
        setLastInviteUrl(res.data.inviteUrl);
      }
      setInviteEmail("");
      toast.success("Team invite created");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to invite member");
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptToken.trim()) return;
    setLoading(true);
    try {
      await apiRequest("/team/invites/accept", {
        method: "POST",
        body: JSON.stringify({ token: acceptToken.trim() }),
      });
      setAcceptToken("");
      toast.success("Joined workspace! Use the topbar switcher to switch workspaces.");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to accept invite");
    } finally {
      setLoading(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: "ADMIN" | "HELPER" | "VIEWER") => {
    try {
      await apiRequest(`/team/members/${memberId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      toast.success("Role updated");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to update role");
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await apiRequest(`/team/members/${memberId}`, { method: "DELETE" });
      toast.success("Member removed");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to remove member");
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await apiRequest(`/team/invites/${inviteId}`, { method: "DELETE" });
      toast.success("Invite revoked");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to revoke invite");
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#E1306C]" />
            <CardTitle>Invite Team Member</CardTitle>
          </div>
          <CardDescription>
            Delegate automation setup to Helpers or Viewers without exposing affiliate links or API keys.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-6">
              <Input
                label="Member Email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="helper@example.com"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-xs font-medium text-zinc-700">Role</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as "ADMIN" | "HELPER" | "VIEWER")}
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900"
              >
                <option value="ADMIN">ADMIN</option>
                <option value="HELPER">HELPER</option>
                <option value="VIEWER">VIEWER</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" size="sm" isLoading={loading} className="w-full gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Send Invite
              </Button>
            </div>
          </form>

          {lastInviteUrl && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <span className="truncate font-mono">{lastInviteUrl}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(lastInviteUrl);
                  toast.success("Invite link copied");
                }}
                className="inline-flex items-center gap-1 font-semibold hover:underline shrink-0 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </button>
            </div>
          )}

          <div className="space-y-2 pt-2">
            <p className="text-xs font-semibold text-zinc-800">Active Members ({members.length})</p>
            {members.length === 0 ? (
              <p className="text-xs text-zinc-500">No team members added yet.</p>
            ) : (
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                {members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-zinc-900">{m.email}</p>
                      <p className="text-[11px] text-zinc-500">Joined {formatDateTime(m.createdAt)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={m.role}
                        onChange={(e) =>
                          void handleRoleChange(m.id, e.target.value as "ADMIN" | "HELPER" | "VIEWER")
                        }
                        className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="HELPER">HELPER</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(m.id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Remove member"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {invites.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold text-zinc-800">Pending Invites ({invites.length})</p>
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                {invites.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-zinc-900">{inv.email}</p>
                      <p className="text-[11px] text-zinc-500">
                        Role: {inv.role} · Expires {formatDateTime(inv.expiresAt)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRevokeInvite(inv.id)}
                    >
                      Revoke
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Accept Workspace Invite</CardTitle>
          <CardDescription>Paste an invite token you received from another workspace owner.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAcceptInvite} className="flex gap-2">
            <Input
              value={acceptToken}
              onChange={(e) => setAcceptToken(e.target.value)}
              placeholder="Paste invite token..."
              className="flex-1"
            />
            <Button type="submit" size="sm" isLoading={loading}>
              Accept Invite
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function AuditLogTab() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (actionFilter.trim()) params.set("action", actionFilter.trim());
    if (entityFilter.trim()) params.set("entityType", entityFilter.trim());

    apiRequest<{ items: AuditLogItem[] }>(`/audit-logs?${params.toString()}`)
      .then((res) => {
        if (!cancelled && res.data) {
          setLogs(res.data.items);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [actionFilter, entityFilter]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-600" />
            Immutable Workspace Audit Log
          </CardTitle>
          <CardDescription>
            Tracks who changed automations, affiliate links, team roles, and integrations.
          </CardDescription>
        </div>
        <a
          href="/api/proxy/audit-logs/export"
          download="replyza-audit-logs.csv"
          className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </a>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            placeholder="Filter by action (e.g. PRODUCT_LINK_SWAPPED)"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          />
          <Input
            placeholder="Filter by entity (e.g. Automation, AffiliateProduct)"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
          />
        </div>

        {logs.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">No audit events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 text-[11px] font-semibold text-zinc-600 border-b border-zinc-200">
                <tr>
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-zinc-50/70">
                    <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                        {log.actorRole}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-zinc-900">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-600">
                      {log.entityType}
                      {log.entityId ? ` (${log.entityId.slice(0, 8)}...)` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ApiWebhooksTab() {
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [keyName, setKeyName] = useState("");
  const [keyScopes, setKeyScopes] = useState<string[]>(["read:analytics", "read:products"]);
  const [newRawKey, setNewRawKey] = useState<string | null>(null);

  const [webhooks, setWebhooks] = useState<OutboundWebhookItem[]>([]);
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whEvents, setWhEvents] = useState<string[]>(["link.clicked", "commission.recorded"]);
  const [newWhSecret, setNewWhSecret] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryItem[]>([]);
  const [selectedWhId, setSelectedWhId] = useState<string | null>(null);

  const reload = () => {
    apiRequest<ApiKeyItem[]>("/integrations/api-keys")
      .then((res) => {
        if (res.data) setApiKeys(res.data);
      })
      .catch(() => {});
    apiRequest<OutboundWebhookItem[]>("/integrations/webhooks")
      .then((res) => {
        if (res.data) setWebhooks(res.data);
      })
      .catch(() => {});
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<ApiKeyItem[]>("/integrations/api-keys").catch(() => null),
      apiRequest<OutboundWebhookItem[]>("/integrations/webhooks").catch(() => null),
    ]).then(([kRes, wRes]) => {
      if (cancelled) return;
      if (kRes?.data) setApiKeys(kRes.data);
      if (wRes?.data) setWebhooks(wRes.data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim() || keyScopes.length === 0) return;
    try {
      const res = await apiRequest<{ rawKey: string }>("/integrations/api-keys", {
        method: "POST",
        body: JSON.stringify({ name: keyName.trim(), scopes: keyScopes }),
      });
      if (res.data?.rawKey) setNewRawKey(res.data.rawKey);
      setKeyName("");
      toast.success("API key created");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to create API key");
    }
  };

  const handleRevokeKey = async (id: string) => {
    try {
      await apiRequest(`/integrations/api-keys/${id}`, { method: "DELETE" });
      toast.success("API key revoked");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to revoke key");
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim() || whEvents.length === 0) return;
    try {
      const res = await apiRequest<{ signingSecret: string }>("/integrations/webhooks", {
        method: "POST",
        body: JSON.stringify({ name: whName.trim(), url: whUrl.trim(), events: whEvents }),
      });
      if (res.data?.signingSecret) setNewWhSecret(res.data.signingSecret);
      setWhName("");
      setWhUrl("");
      toast.success("Outbound webhook created");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to create webhook");
    }
  };

  const handleTestWebhook = async (id: string) => {
    try {
      await apiRequest(`/integrations/webhooks/${id}/test`, { method: "POST" });
      toast.success("Test event queued!");
      const res = await apiRequest<WebhookDeliveryItem[]>(`/integrations/webhooks/${id}/deliveries`);
      if (res.data) {
        setSelectedWhId(id);
        setDeliveries(res.data);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to queue test event");
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    try {
      await apiRequest(`/integrations/webhooks/${id}`, { method: "DELETE" });
      toast.success("Webhook deleted");
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to delete webhook");
    }
  };

  return (
    <div className="space-y-6">
      {/* API Keys */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Key className="h-4 w-4 text-[#E1306C]" />
            <CardTitle>External API Keys</CardTitle>
          </div>
          <CardDescription>
            Authenticate Google Sheets, BI tools, or scripts against <code>/api/v1/external/*</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleCreateKey} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="Key name (e.g. Google Sheets Sync)"
                className="flex-1"
              />
              <Button type="submit" size="sm">
                Create API Key
              </Button>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {API_SCOPES.map((s) => (
                <label key={s} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keyScopes.includes(s)}
                    onChange={(e) =>
                      setKeyScopes(
                        e.target.checked
                          ? [...keyScopes, s]
                          : keyScopes.filter((x) => x !== s)
                      )
                    }
                  />
                  <code>{s}</code>
                </label>
              ))}
            </div>
          </form>

          {newRawKey && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
              <p className="font-semibold">Copy your API key now (shown only once):</p>
              <div className="flex items-center justify-between gap-2 font-mono bg-white rounded border border-amber-200 px-2.5 py-1.5">
                <span className="truncate">{newRawKey}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(newRawKey);
                    toast.success("API key copied");
                  }}
                  className="font-sans font-semibold text-[#E1306C] shrink-0 cursor-pointer"
                >
                  Copy
                </button>
              </div>
            </div>
          )}

          {apiKeys.length > 0 && (
            <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
              {apiKeys.map((k) => (
                <div key={k.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                  <div>
                    <p className="font-semibold text-zinc-900">
                      {k.name}{" "}
                      <span className="font-mono text-[11px] text-zinc-500">({k.keyPrefix}...)</span>
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Scopes: {k.scopes.join(", ")} {k.revokedAt ? "· REVOKED" : ""}
                    </p>
                  </div>
                  {!k.revokedAt && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRevokeKey(k.id)}
                      className="text-red-600"
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Outbound Webhooks */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Webhook className="h-4 w-4 text-indigo-600" />
            <CardTitle>Outbound Webhooks (Zapier / Make / CRM)</CardTitle>
          </div>
          <CardDescription>
            Receive signed HMAC-SHA256 JSON events whenever links are clicked or commissions are recorded.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleCreateWebhook} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Input
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="Webhook Name (e.g. Make.com CRM)"
              />
              <Input
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://hook.make.com/..."
              />
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {WEBHOOK_EVENTS.map((ev) => (
                <label key={ev} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={whEvents.includes(ev)}
                    onChange={(e) =>
                      setWhEvents(
                        e.target.checked
                          ? [...whEvents, ev]
                          : whEvents.filter((x) => x !== ev)
                      )
                    }
                  />
                  <code>{ev}</code>
                </label>
              ))}
            </div>
            <Button type="submit" size="sm">
              Add Outbound Webhook
            </Button>
          </form>

          {newWhSecret && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <p className="font-semibold">Signing Secret (X-Replyza-Signature):</p>
              <p className="font-mono mt-1 break-all">{newWhSecret}</p>
            </div>
          )}

          {webhooks.length > 0 && (
            <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
              {webhooks.map((wh) => (
                <div key={wh.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900">{wh.name}</p>
                    <p className="font-mono text-[11px] text-zinc-500 truncate">{wh.url}</p>
                    <p className="text-[11px] text-zinc-500">Events: {wh.events.join(", ")}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleTestWebhook(wh.id)}
                      className="gap-1"
                    >
                      <Send className="h-3 w-3" />
                      Send Test Event
                    </Button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteWebhook(wh.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {selectedWhId && deliveries.length > 0 && (
            <div className="space-y-1.5 pt-2">
              <p className="text-xs font-semibold text-zinc-800">Recent Webhook Deliveries</p>
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 text-xs">
                {deliveries.slice(0, 5).map((d) => (
                  <div key={d.id} className="flex items-center justify-between p-2.5">
                    <span className="font-mono">{d.event}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        d.status === "SUCCESS"
                          ? "bg-emerald-50 text-emerald-700"
                          : d.status === "FAILED"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {d.status} {d.httpStatus ? `(${d.httpStatus})` : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
