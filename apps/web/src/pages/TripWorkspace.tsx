import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  MapPin,
  Users,
  Wallet,
  Sparkles,
  Map,
  FileText,
  Download,
  Share2,
  History,
  Trash2,
  Copy,
  CloudSun,
  Printer,
} from "lucide-react";
import { Button, Modal, EmptyState, Skeleton } from "@tripai/ui";
import {
  destinations,
  type Trip,
  type Version,
  type GenerationJob,
} from "@tripai/shared";
import { api, post, patch, download, supabase } from "../lib/api";
import { errorToast, useConfig } from "../lib/hooks";
import { toast } from "sonner";
const ItineraryEditor = lazy(() => import("../components/ItineraryEditor"));
const BudgetPanel = lazy(() =>
  import("../components/TripPanels").then((m) => ({ default: m.BudgetPanel })),
);
const AssistantPanel = lazy(() =>
  import("../components/TripPanels").then((m) => ({
    default: m.AssistantPanel,
  })),
);
const CollaborationPanel = lazy(() =>
  import("../components/TripPanels").then((m) => ({
    default: m.CollaborationPanel,
  })),
);
const DocumentsPanel = lazy(() =>
  import("../components/TripPanels").then((m) => ({
    default: m.DocumentsPanel,
  })),
);
const DetailsPanel = lazy(() =>
  import("../components/TripPanels").then((m) => ({ default: m.DetailsPanel })),
);
export default function TripWorkspace() {
  const { id } = useParams(),
    client = useQueryClient(),
    navigate = useNavigate(),
    { data: config } = useConfig();
  const [tab, setTab] = useState("itinerary"),
    [share, setShare] = useState(false),
    [shareUrl, setShareUrl] = useState(""),
    [history, setHistory] = useState(false),
    [exportOpen, setExportOpen] = useState(false),
    [deleting, setDeleting] = useState(false),
    [deleteBusy, setDeleteBusy] = useState(false),
    [job, setJob] = useState<GenerationJob | null>(null);
  const query = useQuery({
    queryKey: ["trip", id],
    queryFn: () => api<Trip>(`/trips/${id}`),
  });
  const versions = useQuery({
    queryKey: ["versions", id],
    queryFn: () => api<Version[]>(`/trips/${id}/versions`),
    enabled: history,
  });
  useEffect(() => {
    if (!supabase || config?.demo || !id) return;
    const channel = supabase
      .channel(`updates:${id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "trips",
          filter: `id=eq.${id}`,
        },
        () => void client.invalidateQueries({ queryKey: ["trip", id] }),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "expenses",
          filter: `trip_id=eq.${id}`,
        },
        () => void client.invalidateQueries({ queryKey: ["expenses", id] }),
      )
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [id, client, config?.demo]);
  useEffect(() => {
    if (!job || !["running", "queued"].includes(job.status)) return;
    const timer = setInterval(
      () =>
        void api<GenerationJob>(`/jobs/${job.id}`)
          .then((state) => {
            setJob(state);
            if (state.status === "completed")
              void client.invalidateQueries({ queryKey: ["trip", id] });
            if (state.status === "failed") toast.error(state.error);
          })
          .catch(errorToast),
      800,
    );
    return () => clearInterval(timer);
  }, [job, client, id]);
  if (query.isPending)
    return (
      <div className="stack">
        <Skeleton className="h-32" />
        <Skeleton className="h-80" />
      </div>
    );
  if (query.isError)
    return (
      <EmptyState
        icon={<Map size={36} />}
        title="This journey isn’t available"
        action={
          <Button asChild>
            <Link to="/app/trips">Back to your trips</Link>
          </Button>
        }
      >
        {query.error.message}
      </EmptyState>
    );
  const trip = query.data;
  const destination = destinations.find(
    (d) =>
      trip.plan.destinations.includes(d.id) ||
      trip.plan.destinations.includes(d.name),
  );
  const tabs = [
    { id: "itinerary", label: "Itinerary", icon: Map },
    { id: "budget", label: "Budget", icon: Wallet },
    { id: "assistant", label: "AI companion", icon: Sparkles },
    { id: "people", label: "Together", icon: Users },
    { id: "documents", label: "Documents", icon: FileText },
    { id: "details", label: "Travel details", icon: CloudSun },
  ];
  return (
    <>
      <div className="trip-heading">
        <Link to="/app/trips" className="text-link text-xs mb-3">
          All your journeys
        </Link>
        <div className="trip-heading-top">
          <div>
            <span className={`status-badge status-${trip.status}`}>
              {trip.status}
            </span>
            <h1>{trip.title}</h1>
            <div className="trip-heading-meta">
              <span>
                <MapPin size={14} />
                {trip.plan.destinations.join(" · ")}
              </span>
              <span>
                <CalendarDays size={14} />
                {trip.plan.startDate} — {trip.plan.endDate}
              </span>
              <span>
                <Users size={14} />
                {trip.plan.travellers} travellers
              </span>
            </div>
          </div>
          <div className="inline-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setHistory(true)}
              disabled={!trip.itinerary}
            >
              <History size={15} />
              History
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExportOpen(true)}
              disabled={!trip.itinerary}
            >
              <Download size={15} />
              Export
            </Button>
            <Button
              size="sm"
              onClick={() => setShare(true)}
              disabled={!trip.itinerary || trip.role !== "owner"}
            >
              <Share2 size={15} />
              Share
            </Button>
          </div>
        </div>
      </div>
      <div className="trip-cover">
        <img src={destination?.image || destinations[0].image} alt="" />
        <div>
          <strong>
            {destination?.tagline || "A little wonder, every day."}
          </strong>
          <p>YOUR JOURNEY, AT YOUR PACE.</p>
        </div>
      </div>
      {trip.itinerary ? (
        <>
          <nav className="workspace-tabs" aria-label="Trip sections">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={tab === id ? "active" : ""}
                onClick={() => setTab(id)}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </nav>
          <Suspense fallback={<Skeleton className="h-80" />}>
            {tab === "itinerary" && (
              <ItineraryEditor key={trip.id} trip={trip} />
            )}{" "}
            {tab === "budget" && <BudgetPanel trip={trip} />}{" "}
            {tab === "assistant" && <AssistantPanel trip={trip} />}{" "}
            {tab === "people" && <CollaborationPanel trip={trip} />}{" "}
            {tab === "documents" && <DocumentsPanel trip={trip} />}{" "}
            {tab === "details" && <DetailsPanel trip={trip} />}
          </Suspense>
        </>
      ) : (
        <EmptyState
          icon={<Sparkles size={38} />}
          title="Your journey is still taking shape"
          action={
            <div className="inline-actions">
              <Button asChild variant="secondary">
                <Link to={`/plan?draft=${trip.id}`}>Continue planning</Link>
              </Button>
              <Button
                disabled={!!job && ["running", "queued"].includes(job.status)}
                onClick={() =>
                  void post<GenerationJob>(
                    `/trips/${trip.id}/generate`,
                    {},
                    { "Idempotency-Key": crypto.randomUUID() },
                  )
                    .then(setJob)
                    .catch(errorToast)
                }
              >
                <Sparkles size={16} />
                {job && ["running", "queued"].includes(job.status)
                  ? `${job.stage} · ${job.progress}%`
                  : "Generate itinerary"}
              </Button>
            </div>
          }
        >
          Your preferences are saved. Fine-tune the details or create your
          day-by-day plan.
        </EmptyState>
      )}
      <div
        className="flex justify-between flex-wrap gap-4 mt-10 pt-5 border-t"
        style={{ borderColor: "var(--border)" }}
      >
        <label className="field flex-row items-center gap-3">
          Trip status
          <select
            style={{
              width: 145,
              minHeight: 36,
              padding: 8,
              fontSize: ".76rem",
            }}
            disabled={trip.role === "viewer"}
            value={trip.status}
            onChange={(e) =>
              void patch<Trip>(`/trips/${trip.id}`, {
                revision: trip.revision,
                status: e.target.value,
              })
                .then((t) => {
                  client.setQueryData(["trip", id], t);
                  void client.invalidateQueries({ queryKey: ["trips"] });
                  toast.success("Trip status updated.");
                })
                .catch(errorToast)
            }
          >
            {["draft", "planned", "active", "completed"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {trip.role === "owner" && (
          <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
            <Trash2 size={14} />
            Delete trip
          </Button>
        )}
      </div>
      <Modal
        open={share}
        onOpenChange={setShare}
        title="A little inspiration to share"
        description="Anyone with this optional public link can view the itinerary for 7 days. Private notes, documents, expenses and personal preferences stay private."
      >
        <div className="stack">
          {shareUrl && <div className="form-note break-all">{shareUrl}</div>}
          <Button
            onClick={async () => {
              try {
                const result = await post<{ url: string }>(
                  `/trips/${trip.id}/share`,
                );
                setShareUrl(result.url);
              } catch (error) {
                errorToast(error);
              }
            }}
          >
            <Share2 size={16} />
            Create a public itinerary link
          </Button>
          {shareUrl && (
            <Button
              variant="secondary"
              onClick={() =>
                void navigator.clipboard
                  .writeText(shareUrl)
                  .then(() => toast.success("Share link copied."))
                  .catch(errorToast)
              }
            >
              <Copy size={16} />
              Copy link
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() =>
              void api(`/trips/${trip.id}/share`, { method: "DELETE" })
                .then(() => {
                  setShareUrl("");
                  toast.success("All public links for this trip are revoked.");
                })
                .catch(errorToast)
            }
          >
            Revoke all public links for this trip
          </Button>
          <p className="fine-print">
            For private editing invitations, use the Together tab.
          </p>
        </div>
      </Modal>
      <Modal
        open={history}
        onOpenChange={setHistory}
        title="Every version of your journey"
        description="Restore a previous itinerary as a new revision. Current saved versions remain in the history."
      >
        {versions.isPending ? (
          <Skeleton className="h-40" />
        ) : versions.data?.length ? (
          versions.data.map((v) => (
            <div className="version-row" key={v.id}>
              <div>
                <strong>Version {v.revision}</strong>
                <small>{new Date(v.createdAt).toLocaleString()}</small>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={trip.role === "viewer"}
                onClick={() =>
                  void patch<Trip>(`/trips/${trip.id}`, {
                    revision: trip.revision,
                    itinerary: v.itinerary,
                  })
                    .then((t) => {
                      client.setQueryData(["trip", id], t);
                      void client.invalidateQueries({
                        queryKey: ["versions", id],
                      });
                      setHistory(false);
                      toast.success(
                        "Earlier itinerary restored as a new version.",
                      );
                    })
                    .catch(errorToast)
                }
              >
                Restore
              </Button>
            </div>
          ))
        ) : (
          <p className="muted">
            Your saved itinerary versions will appear here.
          </p>
        )}
      </Modal>
      <Modal
        open={exportOpen}
        onOpenChange={setExportOpen}
        title="Take your plans with you"
        description="Exports contain itinerary details. Store downloaded files carefully."
      >
        <div className="stack">
          {[
            ["pdf", "Download itinerary PDF"],
            ["ics", "Add activities to your calendar"],
            ["csv", "Download expense CSV"],
            ["expenses.pdf", "Download expense report PDF"],
          ].map(([format, label]) => (
            <Button
              variant="secondary"
              key={format}
              onClick={() =>
                void download(
                  `/trips/${trip.id}/export/${format}`,
                  `tripai-${trip.id}.${format}`,
                ).catch(errorToast)
              }
            >
              <Download size={16} />
              {label}
            </Button>
          ))}
          <Button
            variant="ghost"
            onClick={() => {
              setExportOpen(false);
              setTimeout(() => window.print(), 100);
            }}
          >
            <Printer size={16} />
            Print current view
          </Button>
          <p className="fine-print">
            Calendar times use destination timezones when the location matches
            the curated catalogue; otherwise they use floating local time.
          </p>
        </div>
      </Modal>
      <Modal
        open={deleting}
        onOpenChange={setDeleting}
        title="Let this journey go?"
        description="This deletes the trip, its documents, expenses, comments and version history. This action cannot be undone."
      >
        <div className="inline-actions justify-end">
          <Button variant="secondary" onClick={() => setDeleting(false)}>
            Keep my trip
          </Button>
          <Button
            variant="destructive"
            disabled={deleteBusy}
            onClick={async () => {
              setDeleteBusy(true);
              try {
                await api(`/trips/${trip.id}`, { method: "DELETE" });
                await client.invalidateQueries({ queryKey: ["trips"] });
                navigate("/app/trips");
                toast.success("Trip deleted.");
              } catch (error) {
                errorToast(error);
              } finally {
                setDeleteBusy(false);
              }
            }}
          >
            {deleteBusy ? "Deleting…" : "Delete this trip"}
          </Button>
        </div>
      </Modal>
    </>
  );
}
