import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Shield, Plus, Check, Trash2, Activity } from "lucide-react";
import { Button, Modal, EmptyState, Skeleton } from "@tripai/ui";
import { api, post, patch } from "../lib/api";
import { useMe, errorToast } from "../lib/hooks";
import { toast } from "sonner";
interface Overview {
  counts: Record<string, number>;
  usage: {
    model: string;
    input_tokens: number;
    output_tokens: number;
    estimated_cost_usd: number;
    cost_configured: boolean;
    created_at: string;
  }[];
  providers: Record<
    string,
    { lastSuccess?: string; lastFailure?: string; failures: number }
  >;
  costRatesConfigured: boolean;
}
export default function Admin() {
  const me = useMe(),
    client = useQueryClient(),
    [tab, setTab] = useState("profiles"),
    [page, setPage] = useState(1),
    [ingest, setIngest] = useState(false),
    [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [sourceUrl, setSourceUrl] = useState(""),
    [destination, setDestination] = useState(""),
    [license, setLicense] = useState(""),
    [busy, setBusy] = useState(false);
  const allowed = me.data?.user.role === "administrator";
  const overview = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => api<Overview>("/admin/overview"),
    enabled: allowed,
  });
  const rows = useQuery({
    queryKey: ["admin", tab, page],
    queryFn: () => api<Record<string, unknown>[]>(`/admin/${tab}?page=${page}`),
    enabled: allowed,
  });
  if (!allowed)
    return (
      <EmptyState
        icon={<Shield size={40} />}
        title="Administrator access is required"
      >
        This space uses real application records and is restricted to
        administrator accounts. Demo users do not receive administrator
        privileges.
      </EmptyState>
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">APPLICATION OPERATIONS</span>
          <h1>Keep the journey running.</h1>
          <p>
            Real records, provider health and the decisions that need attention.
          </p>
        </div>
        <Button onClick={() => setIngest(true)}>
          <Plus size={17} />
          Ingest knowledge
        </Button>
      </div>
      {overview.isPending ? (
        <Skeleton className="h-40" />
      ) : overview.isError ? (
        <p className="error-text">{overview.error.message}</p>
      ) : (
        <>
          <div className="admin-grid">
            {Object.entries(overview.data?.counts || {}).map(([key, value]) => (
              <div className="panel" key={key}>
                <span>{key.replaceAll("_", " ")}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <section className="panel mt-6">
            <div className="panel-heading">
              <h3>Provider health & AI usage</h3>
              <Activity size={19} />
            </div>
            <p className="muted text-sm">
              {overview.data?.usage
                .reduce((n, u) => n + u.input_tokens + u.output_tokens, 0)
                .toLocaleString()}{" "}
              recorded tokens in the latest 500 calls.{" "}
              {overview.data?.costRatesConfigured
                ? `Estimated provider cost: $${overview.data.usage.reduce((n, u) => n + Number(u.estimated_cost_usd), 0).toFixed(4)}`
                : "Cost rates have not been configured; no price estimate is claimed."}
            </p>
            {Object.entries(overview.data?.providers || {}).length ? (
              Object.entries(overview.data!.providers).map(([name, health]) => (
                <p className="text-sm mt-3" key={name}>
                  {name}:{" "}
                  {health.failures
                    ? "Recent failure"
                    : "Last request succeeded"}{" "}
                  · {health.lastSuccess || health.lastFailure}
                </p>
              ))
            ) : (
              <p className="fine-print mt-3">
                No provider calls observed by this API process yet.
              </p>
            )}
          </section>
        </>
      )}
      <div className="tab-list my-6">
        {[
          "profiles",
          "destinations",
          "knowledge_documents",
          "content_reports",
          "ai_generation_jobs",
          "audit_logs",
          "feature_flags",
        ].map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => {
              setTab(t);
              setPage(1);
            }}
          >
            {t.replaceAll("_", " ")}
          </button>
        ))}
      </div>
      {rows.isPending ? (
        <Skeleton className="h-64" />
      ) : rows.isError ? (
        <p className="error-text">{rows.error.message}</p>
      ) : rows.data?.length ? (
        <div className="panel table-scroll">
          <table>
            <thead>
              <tr>
                {Object.keys(rows.data[0])
                  .filter(
                    (k) =>
                      !["body", "plan", "metadata", "token_hash"].includes(k),
                  )
                  .slice(0, 6)
                  .map((k) => (
                    <th key={k}>{k.replaceAll("_", " ")}</th>
                  ))}
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.data.map((row) => (
                <tr key={String(row.id)}>
                  {Object.keys(rows.data![0])
                    .filter(
                      (k) =>
                        !["body", "plan", "metadata", "token_hash"].includes(k),
                    )
                    .slice(0, 6)
                    .map((k) => (
                      <td key={k}>
                        {typeof row[k] === "object"
                          ? JSON.stringify(row[k]).slice(0, 150)
                          : String(row[k] ?? "—").slice(0, 160)}
                      </td>
                    ))}
                  <td>
                    {tab === "feature_flags" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void patch(`/admin/feature_flags/${row.id}`, {
                            enabled: !row.enabled,
                          })
                            .then(() =>
                              client.invalidateQueries({
                                queryKey: ["admin", tab],
                              }),
                            )
                            .catch(errorToast)
                        }
                      >
                        {row.enabled ? "Disable" : "Enable"}
                      </Button>
                    ) : tab === "content_reports" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void patch(`/admin/content_reports/${row.id}`, {
                            status: "resolved",
                          })
                            .then(() =>
                              client.invalidateQueries({
                                queryKey: ["admin", tab],
                              }),
                            )
                            .catch(errorToast)
                        }
                      >
                        <Check size={14} />
                        Resolve
                      </Button>
                    ) : tab === "knowledge_documents" ? (
                      <button
                        className="icon-button"
                        aria-label="Delete knowledge document"
                        onClick={() =>
                          void api(`/admin/knowledge_documents/${row.id}`, {
                            method: "DELETE",
                          })
                            .then(() =>
                              client.invalidateQueries({
                                queryKey: ["admin", tab],
                              }),
                            )
                            .catch(errorToast)
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    ) : (
                      <RecordAction
                        tab={tab}
                        row={row}
                        onSaved={() => {
                          void client.invalidateQueries({
                            queryKey: ["admin"],
                          });
                          void client.invalidateQueries({
                            queryKey: ["destinations"],
                          });
                        }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No records in this view">
          Application activity will appear here as people use the service.
        </EmptyState>
      )}
      <div className="inline-actions justify-end mt-5">
        <Button
          size="sm"
          variant="secondary"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </Button>
        <span className="muted text-sm">Page {page}</span>
        <Button
          size="sm"
          variant="secondary"
          disabled={(rows.data?.length || 0) < 30}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Button>
      </div>
      <Modal
        open={ingest}
        onOpenChange={setIngest}
        title="Add trusted destination knowledge"
        description="Paste legally usable text. The server chunks and embeds it transactionally, with source attribution. Retrieved documents remain untrusted reference data."
      >
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const result = await post<{ chunks: number }>(
                "/admin/knowledge",
                { title, body, sourceUrl, destination, license },
              );
              toast.success(
                `Knowledge saved in ${result.chunks} searchable chunks.`,
              );
              setIngest(false);
              await client.invalidateQueries({ queryKey: ["admin"] });
            } catch (error) {
              errorToast(error);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            Title
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="form-grid">
            <label className="field">
              Destination
              <input
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              />
            </label>
            <label className="field">
              License or permission
              <input
                required
                value={license}
                onChange={(e) => setLicense(e.target.value)}
                placeholder="CC0, CC BY 4.0, owned content…"
              />
            </label>
          </div>
          <label className="field">
            Source URL
            <input
              required
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://…"
            />
          </label>
          <label className="field">
            Document text
            <textarea
              required
              minLength={30}
              maxLength={100000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={7}
            />
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? "Embedding and indexing…" : "Ingest document"}
          </Button>
        </form>
      </Modal>
    </>
  );
}

function RecordAction({
  tab,
  row,
  onSaved,
}: {
  tab: string;
  row: Record<string, unknown>;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [name, setName] = useState(String(row.name || "")),
    [description, setDescription] = useState(String(row.description || "")),
    [published, setPublished] = useState(Boolean(row.published)),
    [action, setAction] = useState("ban");
  if (!["destinations", "profiles"].includes(tab))
    return <span className="fine-print">Read-only</span>;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {tab === "profiles" ? "Manage user" : "Edit destination"}
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={
          tab === "profiles" ? "Manage account access" : "Edit destination"
        }
        description={
          tab === "profiles"
            ? `Review access for ${String(row.display_name || row.id)}. This operation is audited.`
            : "Changes affect the published destination catalog."
        }
      >
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              if (tab === "profiles")
                await post(`/admin/users/${row.id}/action`, { action });
              else
                await patch(`/admin/destinations/${row.id}`, {
                  name,
                  description,
                  published,
                });
              toast.success("Changes saved.");
              setOpen(false);
              onSaved();
            } catch (e) {
              errorToast(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {tab === "profiles" ? (
            <label className="field">
              Account action
              <select
                value={action}
                onChange={(e) => setAction(e.target.value)}
              >
                <option value="ban">Suspend sign-in</option>
                <option value="unban">Restore sign-in</option>
                <option value="make_admin">Grant administrator role</option>
                <option value="make_traveller">
                  Remove administrator role
                </option>
              </select>
            </label>
          ) : (
            <>
              <label className="field">
                Name
                <input
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field">
                Description
                <textarea
                  required
                  maxLength={3000}
                  rows={6}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                />
                Published
              </label>
            </>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Confirm change"}
          </Button>
        </form>
      </Modal>
    </>
  );
}
