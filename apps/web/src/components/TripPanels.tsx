import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import {
  Plus,
  Wallet,
  Receipt,
  Download,
  Pencil,
  Trash2,
  Sparkles,
  Send,
  FileText,
  Upload,
  ShieldCheck,
  Users,
  Copy,
  MessageCircle,
  CloudSun,
  ExternalLink,
  LoaderCircle,
  Check,
  X,
} from "lucide-react";
import { Button, Modal, EmptyState, Skeleton } from "@tripai/ui";
import {
  currencies,
  categories,
  currencyDigits,
  formatMoney,
  type Trip,
  type Expense,
  type AssistantResult,
  type DocumentRecord,
  type TripComment,
  type Itinerary,
} from "@tripai/shared";
import { api, post, patch, request, download, supabase } from "../lib/api";
import { errorToast, useMe, useConfig } from "../lib/hooks";
import { toast } from "sonner";
interface BudgetData {
  expenses: Expense[];
  summary: {
    budgetMinor: number;
    actualMinor: number;
    remainingMinor: number;
    dailyLimitMinor: number;
    overBudget: boolean;
    byCategory: { category: string; amountMinor: number }[];
    excludedCurrencies: string[];
    settlements: {
      transfers: {
        from: string;
        to: string;
        amountMinor: number;
        currency: Expense["currency"];
      }[];
    };
  };
}
const chartColors = [
  "#34785d",
  "#90af86",
  "#e2be7f",
  "#a9b9cc",
  "#bc95a5",
  "#a8c9bf",
];
export function BudgetPanel({ trip }: { trip: Trip }) {
  const client = useQueryClient(),
    [edit, setEdit] = useState<Expense | null>(null),
    [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ["expenses", trip.id],
    queryFn: () => api<BudgetData>(`/trips/${trip.id}/expenses`),
  });
  const readonly = trip.role === "viewer";
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`/trips/${trip.id}/expenses/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["expenses", trip.id] });
      toast.success("Expense removed.");
    },
    onError: errorToast,
  });
  if (query.isPending) return <Skeleton className="h-80" />;
  if (query.isError)
    return (
      <EmptyState
        title="Your budget needs a moment"
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
      >
        {query.error.message}
      </EmptyState>
    );
  const { expenses, summary } = query.data;
  const chartData = summary.byCategory.map((c) => ({
    ...c,
    name: c.category,
    value: c.amountMinor,
  }));
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>A little clarity for your budget.</h2>
          <p>Less mental maths. More enjoying the moment.</p>
        </div>
        <div className="inline-actions">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void download(
                `/trips/${trip.id}/export/csv`,
                "tripai-expenses.csv",
              ).catch(errorToast)
            }
          >
            <Download size={15} />
            CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void download(
                `/trips/${trip.id}/export/expenses.pdf`,
                "tripai-expenses.pdf",
              ).catch(errorToast)
            }
          >
            <Download size={15} />
            PDF
          </Button>
          <Button
            size="sm"
            disabled={readonly}
            onClick={() => {
              setEdit(null);
              setOpen(true);
            }}
          >
            <Plus size={16} />
            Add expense
          </Button>
        </div>
      </div>
      <div className="budget-layout">
        <div>
          <section className="panel">
            <div className="panel-heading">
              <h3>Your trip budget</h3>
              <Wallet size={20} />
            </div>
            <span className="budget-label">
              ACTUAL SPENDING · {trip.plan.currency}
            </span>
            <div className="budget-total">
              {formatMoney(summary.actualMinor, trip.plan.currency)}
            </div>
            <p className="budget-label">
              of {formatMoney(summary.budgetMinor, trip.plan.currency)} planned
            </p>
            <div className={`budget-bar ${summary.overBudget ? "over" : ""}`}>
              <span
                style={{
                  width: `${Math.min(100, (summary.actualMinor / summary.budgetMinor) * 100)}%`,
                }}
              />
            </div>
            <div className="budget-remaining">
              <span>
                {summary.overBudget ? "Over budget" : "Still to enjoy"}{" "}
                <strong>
                  {formatMoney(
                    Math.abs(summary.remainingMinor),
                    trip.plan.currency,
                  )}
                </strong>
              </span>
              <span>
                {formatMoney(summary.dailyLimitMinor, trip.plan.currency)} / day
                planned
              </span>
            </div>
            {summary.excludedCurrencies.length > 0 && (
              <p className="warning-list mt-4">
                {summary.excludedCurrencies.join(", ")} expenses are kept
                separate. No exchange rate has been assumed.
              </p>
            )}
          </section>
          <section className="panel expense-list">
            <div className="panel-heading">
              <h3>The little things add up</h3>
              <Receipt size={18} />
            </div>
            {expenses.length ? (
              expenses.map((e) => (
                <div className="expense-row" key={e.id}>
                  <span className="expense-category">
                    <Receipt size={17} />
                  </span>
                  <div>
                    <strong>{e.title}</strong>
                    <small>
                      {e.date} · {e.category} · Paid by {e.paidBy}
                    </small>
                  </div>
                  <span>{formatMoney(e.amountMinor, e.currency)}</span>
                  <div className="inline-actions" style={{ flex: "none" }}>
                    <button
                      className="icon-button"
                      disabled={readonly}
                      aria-label={`Edit expense ${e.title}`}
                      onClick={() => {
                        setEdit(e);
                        setOpen(true);
                      }}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="icon-button"
                      disabled={readonly || remove.isPending}
                      aria-label={`Delete expense ${e.title}`}
                      onClick={() => remove.mutate(e.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                icon={<Receipt size={32} />}
                title="Start with your first expense"
              >
                A train ticket, a good coffee, a place to stay. Keep the details
                here.
              </EmptyState>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="panel">
            <div className="panel-heading">
              <h3>Where the moments went</h3>
            </div>
            {chartData.length ? (
              <>
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={63}
                        outerRadius={92}
                        paddingAngle={4}
                        stroke="none"
                      >
                        {chartData.map((d, i) => (
                          <Cell
                            key={d.name}
                            fill={chartColors[i % chartColors.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) =>
                          formatMoney(Number(value), trip.plan.currency)
                        }
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="chart-legend">
                  {chartData.map((d, i) => (
                    <span key={d.name}>
                      <i
                        style={{
                          background: chartColors[i % chartColors.length],
                        }}
                      />
                      {d.name}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="muted text-sm py-12 text-center">
                Your spending picture will appear after you add an expense.
              </p>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h3>Keep it fair, keep it simple</h3>
              <Users size={18} />
            </div>
            {summary.settlements.transfers.length ? (
              summary.settlements.transfers.map((s, i) => (
                <div className="settlement" key={i}>
                  <span>
                    {s.from} pays {s.to}
                  </span>
                  <strong>{formatMoney(s.amountMinor, s.currency)}</strong>
                </div>
              ))
            ) : (
              <p className="muted text-sm">
                No settlements needed in {trip.plan.currency}.
              </p>
            )}
            <p className="fine-print mt-4">
              Splits use exact minor units. Any remainder is assigned by
              participant name, in a consistent order. These are suggested
              settlements; no money is transferred.
            </p>
          </section>
          {trip.itinerary && (
            <section className="panel">
              <h3>Original planning allowances</h3>
              {trip.itinerary.budget.map((b) => (
                <div className="settlement" key={b.category}>
                  <span className="capitalize">{b.category}</span>
                  <strong>
                    {formatMoney(b.amountMinor, trip.plan.currency)}
                  </strong>
                </div>
              ))}
              <p className="fine-print mt-4">
                Estimates from the itinerary, separate from actual expenses.
              </p>
            </section>
          )}
        </div>
      </div>
      <ExpenseModal
        trip={trip}
        open={open}
        expense={edit}
        onClose={() => setOpen(false)}
        onSaved={() => {
          setOpen(false);
          void client.invalidateQueries({ queryKey: ["expenses", trip.id] });
        }}
      />
    </>
  );
}
function ExpenseModal({
  trip,
  open,
  expense,
  onClose,
  onSaved,
}: {
  trip: Trip;
  open: boolean;
  expense: Expense | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(""),
    [amount, setAmount] = useState(""),
    [currency, setCurrency] = useState(trip.plan.currency),
    [category, setCategory] = useState<Expense["category"]>("food"),
    [date, setDate] = useState(trip.plan.startDate),
    [paidBy, setPaidBy] = useState("Me"),
    [participants, setParticipants] = useState("Me"),
    [receiptId, setReceiptId] = useState(""),
    [saving, setSaving] = useState(false);
  const docs = useQuery({
    queryKey: ["documents", trip.id],
    queryFn: () => api<DocumentRecord[]>(`/trips/${trip.id}/documents`),
    enabled: open,
  });
  useEffect(() => {
    if (!open) return;
    setTitle(expense?.title || "");
    setAmount(
      expense
        ? String(expense.amountMinor / 10 ** currencyDigits(expense.currency))
        : "",
    );
    setCurrency(expense?.currency || trip.plan.currency);
    setCategory(expense?.category || "food");
    setDate(expense?.date || trip.plan.startDate);
    setPaidBy(expense?.paidBy || "Me");
    setParticipants(expense?.participants.join(", ") || "Me");
    setReceiptId(expense?.receiptId || "");
  }, [open, expense, trip.plan.currency, trip.plan.startDate]);
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={expense ? "Edit this expense" : "Keep track of a little moment"}
      description="Enter what was actually spent. Different currencies are tracked separately."
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            const digits = currencyDigits(currency);
            if (
              !new RegExp(`^\\d+(?:\\.\\d{1,${digits || 1}})?$`).test(amount) ||
              (digits === 0 && amount.includes("."))
            )
              throw new Error("Enter a valid amount for the chosen currency.");
            const [whole, fraction = ""] = amount.split(".");
            const amountMinor = Number(
              BigInt(whole) * 10n ** BigInt(digits) +
                BigInt(fraction.padEnd(digits, "0") || "0"),
            );
            const body = {
              title,
              amountMinor,
              currency,
              category,
              date,
              paidBy,
              participants: participants
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              ...(receiptId ? { receiptId } : {}),
            };
            if (expense)
              await patch(`/trips/${trip.id}/expenses/${expense.id}`, body);
            else await post(`/trips/${trip.id}/expenses`, body);
            toast.success("Expense saved.");
            onSaved();
          } catch (error) {
            errorToast(error);
          } finally {
            setSaving(false);
          }
        }}
      >
        <label className="field">
          What was it for?
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Lunch by the lake"
            maxLength={180}
          />
        </label>
        <div className="form-grid">
          <label className="field">
            Amount
            <input
              required
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </label>
          <label className="field">
            Currency
            <select
              value={currency}
              onChange={(e) =>
                setCurrency(e.target.value as Expense["currency"])
              }
            >
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Category
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as Expense["category"])
              }
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Date
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="field">
            Who paid?
            <input
              required
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
              maxLength={80}
            />
          </label>
          <label className="field">
            Split equally between
            <input
              required
              value={participants}
              onChange={(e) => setParticipants(e.target.value)}
              placeholder="Me, Alex, Sam"
            />
            <small>Names separated by commas; use consistent names.</small>
          </label>
        </div>
        <label className="field">
          Receipt (optional)
          <select
            value={receiptId}
            onChange={(e) => setReceiptId(e.target.value)}
          >
            <option value="">No receipt</option>
            {docs.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <small>Upload a receipt in Documents first to attach it.</small>
        </label>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save expense"}
        </Button>
      </form>
    </Modal>
  );
}
interface ChatMessage {
  id: string;
  role: string;
  content: string;
}
export function AssistantPanel({ trip }: { trip: Trip }) {
  const client = useQueryClient(),
    [message, setMessage] = useState(""),
    [messages, setMessages] = useState<ChatMessage[]>([]),
    [busy, setBusy] = useState(false),
    [proposal, setProposal] = useState<AssistantResult["proposal"]>(),
    [status, setStatus] = useState(""),
    [applying, setApplying] = useState(false);
  const history = useQuery({
      queryKey: ["chat", trip.id],
      queryFn: () => api<ChatMessage[]>(`/trips/${trip.id}/chat`),
    }),
    controller = useRef<AbortController | null>(null),
    bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (history.data) setMessages(history.data);
  }, [history.data]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages, status]);
  async function send(input: string) {
    if (!input.trim() || busy) return;
    setMessage("");
    setBusy(true);
    setStatus("Thinking about your trip…");
    const id = crypto.randomUUID();
    setMessages((m) => [
      ...m,
      { id: crypto.randomUUID(), role: "user", content: input },
      { id, role: "assistant", content: "" },
    ]);
    controller.current = new AbortController();
    try {
      const response = await request(`/trips/${trip.id}/chat`, {
        method: "POST",
        body: JSON.stringify({ message: input }),
        signal: controller.current.signal,
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error?.message || "The assistant is unavailable.");
      }
      const reader = response.body?.getReader();
      if (!reader)
        throw new Error("Streaming is not supported in this browser.");
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const event = block
            .split("\n")
            .find((s) => s.startsWith("event: "))
            ?.slice(7);
          const raw = block
            .split("\n")
            .find((s) => s.startsWith("data: "))
            ?.slice(6);
          if (!raw) continue;
          const data = JSON.parse(raw);
          if (event === "status") setStatus(data.stage);
          if (event === "token") {
            setStatus("");
            setMessages((m) =>
              m.map((x) =>
                x.id === id ? { ...x, content: x.content + data.text } : x,
              ),
            );
          }
          if (event === "result") {
            setMessages((m) =>
              m.map((x) => (x.id === id ? { ...x, content: data.text } : x)),
            );
            setProposal(data.proposal);
          }
          if (event === "error") throw new Error(data.message);
        }
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") errorToast(error);
      setMessages((m) =>
        m.map((x) =>
          x.id === id && !x.content
            ? {
                ...x,
                content:
                  "This response did not finish. Your saved itinerary has not changed.",
              }
            : x,
        ),
      );
    } finally {
      setBusy(false);
      setStatus("");
      controller.current = null;
    }
  }
  return (
    <section className="panel assistant-panel">
      <div className="assistant-intro">
        <div className="feature-icon">
          <Sparkles />
        </div>
        <div>
          <h3>Your thoughtful travel companion.</h3>
          <p>
            Ask a question, explore an alternative or rethink a day. Changes
            always need your confirmation.
          </p>
        </div>
      </div>
      <div className="chat-history">
        {messages.length ? (
          messages.map((m) => (
            <div className={`chat-message ${m.role}`} key={m.id}>
              <small>{m.role === "user" ? "You" : "TripAI"}</small>
              {m.content || status || "Preparing your response…"}
            </div>
          ))
        ) : (
          <>
            <p className="muted text-sm">
              A great trip is a conversation. What’s on your mind?
            </p>
            <div className="chat-suggestions">
              {[
                "Suggest a cheaper first activity",
                "How can I make this trip more relaxed?",
                "What should I pack?",
              ].map((s) => (
                <button key={s} onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </>
        )}
        {status && messages.length > 0 && (
          <span className="save-state">
            <LoaderCircle size={13} className="spin" />
            {status}
          </span>
        )}
        <div ref={bottom} />
      </div>
      {proposal && (
        <div className="proposal-card">
          <h4>
            <Sparkles size={18} />A suggestion, ready for your review
          </h4>
          <p>{proposal.summary}</p>
          {proposal.plan && (
            <details open>
              <summary>Review updated trip preferences</summary>
              <dl className="stack">
                <div>
                  <dt>Route and dates</dt>
                  <dd>
                    {proposal.plan.origin} →{" "}
                    {proposal.plan.destinations.join(" → ")} ·{" "}
                    {proposal.plan.startDate} – {proposal.plan.endDate}
                  </dd>
                </div>
                <div>
                  <dt>Group and budget</dt>
                  <dd>
                    {proposal.plan.travellers} travellers ·{" "}
                    {formatMoney(
                      proposal.plan.budgetMinor,
                      proposal.plan.currency,
                    )}{" "}
                    · {proposal.plan.travelType}
                  </dd>
                </div>
                <div>
                  <dt>Stay, transport and food</dt>
                  <dd>
                    {[
                      proposal.plan.accommodation,
                      ...proposal.plan.transport,
                      ...proposal.plan.food,
                    ].join(" · ")}
                  </dd>
                </div>
                <div>
                  <dt>Interests and requirements</dt>
                  <dd>
                    {[
                      ...proposal.plan.interests,
                      proposal.plan.accessibility,
                      proposal.plan.instructions,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
              </dl>
            </details>
          )}
          <details>
            <summary>Review the proposed itinerary</summary>
            <ul>
              {proposal.itinerary.days.map((d) => (
                <li key={d.id}>
                  <strong>{d.date}</strong>
                  {d.activities.map((a) => (
                    <div key={a.id}>
                      {a.startTime} · {a.title} ·{" "}
                      {formatMoney(
                        a.estimatedCostMinor,
                        proposal.plan?.currency || trip.plan.currency,
                      )}{" "}
                      est.
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </details>
          <div className="inline-actions">
            <Button
              disabled={applying || trip.role === "viewer"}
              size="sm"
              onClick={async () => {
                setApplying(true);
                try {
                  const updated = await patch<Trip>(`/trips/${trip.id}`, {
                    revision: proposal.baseRevision,
                    itinerary: proposal.itinerary,
                    ...(proposal.plan ? { plan: proposal.plan } : {}),
                  });
                  client.setQueryData(["trip", trip.id], updated);
                  void client.invalidateQueries({
                    queryKey: ["versions", trip.id],
                  });
                  setProposal(undefined);
                  toast.success("Your approved changes are saved.");
                } catch (error) {
                  errorToast(error);
                } finally {
                  setApplying(false);
                }
              }}
            >
              <Check size={15} />
              Confirm changes
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setProposal(undefined)}
            >
              Keep my current plan
            </Button>
          </div>
        </div>
      )}
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(message);
        }}
      >
        <input
          aria-label="Message your travel assistant"
          placeholder="A question, an idea, a little change…"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={3000}
          disabled={busy}
        />
        {busy ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => controller.current?.abort()}
            aria-label="Stop response"
          >
            <X size={17} />
          </Button>
        ) : (
          <Button
            type="submit"
            disabled={!message.trim()}
            aria-label="Send message"
          >
            <Send size={18} />
          </Button>
        )}
      </form>
      <p className="fine-print mt-3">
        AI answers may be inaccurate. Confirm travel requirements and
        availability with official providers.
      </p>
    </section>
  );
}
export function DocumentsPanel({ trip }: { trip: Trip }) {
  const client = useQueryClient(),
    [uploading, setUploading] = useState(false);
  const query = useQuery({
    queryKey: ["documents", trip.id],
    queryFn: () => api<DocumentRecord[]>(`/trips/${trip.id}/documents`),
  });
  return (
    <div className="panel">
      <div className="panel-heading">
        <div>
          <h3>The important things, together.</h3>
          <p className="muted text-sm mt-2">
            Tickets, confirmations and receipts — only for your travel group.
          </p>
        </div>
        <ShieldCheck size={24} />
      </div>
      {trip.role !== "viewer" && (
        <label className="upload-zone">
          <Upload size={27} />
          <strong>
            {uploading ? "Keeping your file safe…" : "Add a travel document"}
          </strong>
          <p>
            PDF, PNG or JPEG · up to 10 MB. Files stay private and are never
            cached offline.
          </p>
          <input
            type="file"
            aria-label="Upload travel document"
            accept="application/pdf,image/png,image/jpeg"
            disabled={uploading}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const input = e.target;
              setUploading(true);
              try {
                if (file.size > 10 * 1024 * 1024)
                  throw new Error("Choose a file smaller than 10 MB.");
                const form = new FormData();
                form.append("file", file);
                await api(`/trips/${trip.id}/documents`, {
                  method: "POST",
                  body: form,
                });
                await client.invalidateQueries({
                  queryKey: ["documents", trip.id],
                });
                toast.success("Document added to your private trip space.");
              } catch (error) {
                errorToast(error);
              } finally {
                setUploading(false);
                input.value = "";
              }
            }}
          />
        </label>
      )}
      {query.isPending ? (
        <Skeleton className="h-32" />
      ) : query.isError ? (
        <p className="error-text">{query.error.message}</p>
      ) : query.data?.length ? (
        query.data.map((d) => (
          <div className="document-row" key={d.id}>
            <FileText size={22} />
            <div>
              <strong>{d.name}</strong>
              <small>
                {(d.size / 1024).toFixed(0)} KB ·{" "}
                {new Date(d.createdAt).toLocaleDateString()}
              </small>
            </div>
            <button
              className="icon-button"
              aria-label={`Download ${d.name}`}
              onClick={() =>
                void download(
                  `/trips/${trip.id}/documents/${d.id}`,
                  d.name,
                ).catch(errorToast)
              }
            >
              <Download size={17} />
            </button>
            <button
              className="icon-button"
              disabled={trip.role === "viewer"}
              aria-label={`Delete ${d.name}`}
              onClick={() =>
                void api(`/trips/${trip.id}/documents/${d.id}`, {
                  method: "DELETE",
                })
                  .then(() => {
                    void client.invalidateQueries({
                      queryKey: ["documents", trip.id],
                    });
                    toast.success("Document deleted.");
                  })
                  .catch(errorToast)
              }
            >
              <Trash2 size={17} />
            </button>
          </div>
        ))
      ) : (
        <EmptyState
          icon={<FileText size={31} />}
          title="A place for the practical things"
        >
          Keep the essentials close, so you can focus on the journey.
        </EmptyState>
      )}
    </div>
  );
}
export function CollaborationPanel({ trip }: { trip: Trip }) {
  const client = useQueryClient(),
    me = useMe(),
    { data: config } = useConfig(),
    [email, setEmail] = useState(""),
    [role, setRole] = useState("editor"),
    [invite, setInvite] = useState(""),
    [comment, setComment] = useState(""),
    [inviting, setInviting] = useState(false),
    [presence, setPresence] = useState(0);
  const comments = useQuery({
    queryKey: ["comments", trip.id],
    queryFn: () => api<TripComment[]>(`/trips/${trip.id}/comments`),
    refetchInterval: config?.demo ? false : 15000,
  });
  const members = useQuery({
    queryKey: ["collaborators", trip.id],
    queryFn: () =>
      api<{
        members: { id: string; user_id: string; role: string }[];
        demo: boolean;
      }>(`/trips/${trip.id}/collaborators`),
  });
  useEffect(() => {
    if (!supabase || config?.demo || !me.data) return;
    const channel = supabase.channel(`trip:${trip.id}`, {
      config: { private: true, presence: { key: me.data.user.id } },
    });
    channel
      .on("presence", { event: "sync" }, () =>
        setPresence(Object.keys(channel.presenceState()).length),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "trip_comments",
          filter: `trip_id=eq.${trip.id}`,
        },
        () =>
          void client.invalidateQueries({ queryKey: ["comments", trip.id] }),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED")
          void channel.track({ user: me.data!.user.id });
      });
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [trip.id, config?.demo, me.data, client]);
  return (
    <div className="collaboration-grid">
      <section className="panel">
        <div className="panel-heading">
          <h3>Better with your people.</h3>
          <Users size={21} />
        </div>
        {config?.demo ? (
          <p className="form-note mb-5">
            Demo sessions stay private. Secure invitations and live presence
            become available with Supabase accounts.
          </p>
        ) : (
          <p className="presence mb-5">
            <i />
            {presence} currently here
          </p>
        )}
        {members.data?.members.map((m) => (
          <div className="document-row" key={m.id}>
            <div className="avatar avatar-small">
              {m.user_id === me.data?.user.id ? "Y" : "T"}
            </div>
            <div>
              <strong>
                {m.user_id === me.data?.user.id
                  ? "You"
                  : `Traveller ${m.user_id.slice(0, 8)}`}
              </strong>
              <small className="capitalize">{m.role}</small>
            </div>
            {trip.role === "owner" && m.role !== "owner" && (
              <button
                className="icon-button"
                aria-label="Remove collaborator"
                onClick={() =>
                  void api(`/trips/${trip.id}/collaborators/${m.id}`, {
                    method: "DELETE",
                  })
                    .then(() =>
                      client.invalidateQueries({
                        queryKey: ["collaborators", trip.id],
                      }),
                    )
                    .catch(errorToast)
                }
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
        {trip.role === "owner" && (
          <form
            className="stack mt-6"
            onSubmit={async (e) => {
              e.preventDefault();
              setInviting(true);
              try {
                const data = await post<{ url: string }>(
                  `/trips/${trip.id}/invitations`,
                  { email, role },
                );
                setInvite(data.url);
                toast.success(
                  "Private invitation created. Share it with your traveller.",
                );
              } catch (error) {
                errorToast(error);
              } finally {
                setInviting(false);
              }
            }}
          >
            <label className="field">
              Invite a travel companion
              <input
                type="email"
                required
                placeholder="Their email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={config?.demo}
              />
            </label>
            <label className="field">
              Their role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                disabled={config?.demo}
              >
                <option value="editor">Editor — can help plan</option>
                <option value="viewer">Viewer — can read and comment</option>
              </select>
            </label>
            <Button type="submit" disabled={inviting || config?.demo}>
              <Users size={16} />
              {inviting ? "Creating invitation…" : "Create private invitation"}
            </Button>
            {invite && (
              <div className="form-note">
                <p className="break-all">{invite}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(invite)
                      .then(() => toast.success("Invitation copied."))
                      .catch(errorToast)
                  }
                >
                  <Copy size={14} />
                  Copy invitation
                </Button>
              </div>
            )}
          </form>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h3>Ideas around the table</h3>
          <MessageCircle size={20} />
        </div>
        {comments.data?.length ? (
          comments.data.map((c) => (
            <div className="comment-row" key={c.id}>
              <div className="avatar avatar-small">{c.author[0]}</div>
              <div>
                <strong>{c.author}</strong>
                <p>{c.body}</p>
                <small>{new Date(c.createdAt).toLocaleString()}</small>
              </div>
            </div>
          ))
        ) : (
          <p className="muted text-sm py-5">
            A restaurant tip, a little request, a shared note. Start the
            conversation.
          </p>
        )}
        <form
          className="comment-form"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await post(`/trips/${trip.id}/comments`, { body: comment });
              setComment("");
              await client.invalidateQueries({
                queryKey: ["comments", trip.id],
              });
            } catch (error) {
              errorToast(error);
            }
          }}
        >
          <label className="field">
            Share an idea
            <textarea
              required
              maxLength={3000}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="I found a lovely little place…"
            />
          </label>
          <Button type="submit" disabled={!comment.trim()}>
            <Send size={16} />
            Add to the conversation
          </Button>
        </form>
      </section>
    </div>
  );
}
interface TripContext {
  weather: {
    available: boolean;
    reason?: string;
    days?: {
      date: string;
      high: number;
      low: number;
      rainProbability: number | null;
    }[];
    source?: string;
    fetchedAt?: string;
    outsideForecastWindow?: boolean;
    alternatives?: string[];
  };
  booking: {
    hotels: string;
    flights: string;
    restaurants: string;
    notice: string;
  };
}
export function DetailsPanel({ trip }: { trip: Trip }) {
  const context = useQuery({
    queryKey: ["context", trip.id],
    queryFn: () => api<TripContext>(`/trips/${trip.id}/context`),
  });
  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-heading">
          <h3>A little look at the sky</h3>
          <CloudSun size={22} />
        </div>
        {context.isPending ? (
          <Skeleton className="h-32" />
        ) : context.data?.weather.available ? (
          <>
            <p className="muted text-sm">
              {context.data.weather.outsideForecastWindow
                ? "Your trip is outside the supported forecast window. These are current available forecast dates."
                : "Available forecasts for your destination. Conditions may change."}
            </p>
            <div className="weather-grid">
              {context.data.weather.days?.map((d) => (
                <div className="weather-day" key={d.date}>
                  <strong>{d.date}</strong>
                  <CloudSun className="mx-auto my-3" size={23} />
                  <span>
                    {d.high}° / {d.low}°C
                  </span>
                  <small>{d.rainProbability ?? "—"}% rain</small>
                </div>
              ))}
            </div>
            <p className="fine-print mt-4">
              Source:{" "}
              <a
                href={context.data.weather.source}
                target="_blank"
                rel="noreferrer"
                className="text-link"
              >
                Open-Meteo
              </a>{" "}
              · Retrieved{" "}
              {new Date(context.data.weather.fetchedAt!).toLocaleString()}
            </p>
            {context.data.weather.alternatives?.map((a) => (
              <p className="form-note mt-3" key={a}>
                {a}
              </p>
            ))}
          </>
        ) : (
          <p className="muted text-sm">
            {context.data?.weather.reason ||
              context.error?.message ||
              "Weather is not available. No forecast has been invented."}
          </p>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h3>Turn plans into bookings.</h3>
          <ExternalLink size={20} />
        </div>
        <p className="muted text-sm mb-5">
          Search with external providers. These are discovery links, with no
          claim of verified prices or live availability.
        </p>
        <div className="inline-actions">
          {context.data?.booking &&
            [
              ["Find a place to stay", context.data.booking.hotels],
              ["Explore flights", context.data.booking.flights],
              ["Discover local food", context.data.booking.restaurants],
            ].map(([label, url]) => (
              <Button asChild variant="secondary" key={label}>
                <a href={url} target="_blank" rel="noreferrer">
                  {label}
                  <ExternalLink size={15} />
                </a>
              </Button>
            ))}
        </div>
      </section>
      <section className="panel">
        <h3>The little details you shared</h3>
        <div className="review-grid mt-6">
          {[
            ["Getting around", trip.plan.transport.join(", ")],
            ["A place to stay", trip.plan.accommodation],
            ["At the table", trip.plan.food.join(", ")],
            [
              "Accessibility",
              trip.plan.accessibility || "No requirements provided",
            ],
            [
              "Special instructions",
              trip.plan.instructions || "Room for the unexpected",
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <Check size={16} />
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
export function PublicItinerary({
  itinerary,
  currency,
}: {
  itinerary: Itinerary;
  currency: Trip["plan"]["currency"];
}) {
  return (
    <div className="stack">
      <p className="lead">{itinerary.overview}</p>
      {itinerary.days.map((day, i) => (
        <section className="panel" key={day.id}>
          <div className="panel-heading">
            <div>
              <span className="eyebrow">
                DAY {i + 1} · {day.date}
              </span>
              <h3>{day.title}</h3>
            </div>
          </div>
          {day.activities.map((a) => (
            <div className="expense-row" key={a.id}>
              <span className="activity-time">{a.startTime}</span>
              <div>
                <strong>{a.title}</strong>
                <p className="muted text-sm mt-2">{a.description}</p>
                <small>
                  {a.location} · {a.durationMinutes} min
                </small>
              </div>
              <span>{formatMoney(a.estimatedCostMinor, currency)} est.</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
