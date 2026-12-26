import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import {
  GripVertical,
  Pencil,
  Trash2,
  Plus,
  Clock,
  MapPin,
  Undo2,
  Redo2,
  Check,
  LoaderCircle,
  Route,
  AlertTriangle,
  LockKeyhole,
  ExternalLink,
  Search,
  Leaf,
  ThumbsUp,
} from "lucide-react";
import { Button, Modal, Skeleton } from "@tripai/ui";
import {
  categories,
  destinations,
  formatMoney,
  currencyDigits,
  type Trip,
  type Activity,
  type Itinerary,
  type Coordinates,
} from "@tripai/shared";
import { activitySchema } from "@tripai/validation";
import { api, patch, post } from "../lib/api";
import { errorToast } from "../lib/hooks";
import { toast } from "sonner";
const TripMap = lazy(() => import("./TripMap"));
function warnings(itinerary: Itinerary, budget: number) {
  const result: string[] = [];
  let total = 0;
  for (const day of itinerary.days) {
    const items = [...day.activities].sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );
    for (let i = 0; i < items.length; i++) {
      const a = items[i],
        end =
          Number(a.startTime.slice(0, 2)) * 60 +
          Number(a.startTime.slice(3)) +
          a.durationMinutes;
      total += a.estimatedCostMinor;
      if (end > 1440) result.push(`${a.title} runs past midnight.`);
      if (
        items[i + 1] &&
        end >
          Number(items[i + 1].startTime.slice(0, 2)) * 60 +
            Number(items[i + 1].startTime.slice(3))
      )
        result.push(`${day.date}: ${a.title} overlaps the next activity.`);
    }
  }
  if (total > budget)
    result.push("Estimated activity costs exceed the planned trip budget.");
  return result;
}
function SortableActivity({
  activity,
  currency,
  onEdit,
  onDelete,
  onVote,
  readonly,
}: {
  activity: Activity;
  currency: Trip["plan"]["currency"];
  onEdit: () => void;
  onDelete: () => void;
  onVote: () => void;
  readonly: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: activity.id, disabled: readonly || activity.fixed });
  return (
    <article
      id={`activity-${activity.id}`}
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`activity-card ${isDragging ? "dragging" : ""}`}
    >
      <button
        className="drag-handle"
        {...attributes}
        {...listeners}
        aria-label={`Move ${activity.title}`}
        disabled={readonly || activity.fixed}
      >
        <GripVertical size={16} />
      </button>
      <div className="activity-body">
        <div className="activity-time">
          {activity.startTime} <span>·</span>
          {activity.startTime < "12:00"
            ? "MORNING"
            : activity.startTime < "17:00"
              ? "AFTERNOON"
              : "EVENING"}
          {activity.fixed && <LockKeyhole size={12} />}
        </div>
        <h3>{activity.title}</h3>
        <p>{activity.description}</p>
        <div className="activity-bottom">
          <span>
            <Clock size={12} />
            {activity.durationMinutes} min
          </span>
          <span>
            <MapPin size={12} />
            {activity.location}
          </span>
          <strong>
            {formatMoney(activity.estimatedCostMinor, currency)} est.
          </strong>
        </div>
        {!!activity.alternatives.length && (
          <details className="activity-note">
            <summary>Alternative ideas</summary>
            <ul>
              {activity.alternatives.map((alternative, index) => (
                <li key={index}>{alternative}</li>
              ))}
            </ul>
            <span className="fine-print">
              Suggestions; verify current conditions before changing your plan.
            </span>
          </details>
        )}
        {activity.notes && (
          <div className="activity-note">{activity.notes}</div>
        )}
      </div>
      <div className="activity-actions">
        <button
          className="icon-button"
          aria-label={`Edit ${activity.title}`}
          onClick={onEdit}
          disabled={readonly}
        >
          <Pencil size={15} />
        </button>
        <button
          className="icon-button"
          aria-label={`Delete ${activity.title}`}
          onClick={onDelete}
          disabled={readonly}
        >
          <Trash2 size={15} />
        </button>
        <button
          className="icon-button"
          aria-label={`Vote for ${activity.title}`}
          onClick={onVote}
        >
          <ThumbsUp size={14} />
        </button>
      </div>
    </article>
  );
}
type EditState = { activity: Activity; dayId: string; isNew: boolean };
export default function ItineraryEditor({ trip }: { trip: Trip }) {
  const client = useQueryClient(),
    [itinerary, setItinerary] = useState<Itinerary>(trip.itinerary!),
    [dayIndex, setDayIndex] = useState(0),
    [edit, setEdit] = useState<EditState | null>(null),
    [undo, setUndo] = useState<Itinerary[]>([]),
    [redo, setRedo] = useState<Itinerary[]>([]),
    [saveState, setSaveState] = useState("All changes saved"),
    [conflict, setConflict] = useState(false),
    [activeId, setActiveId] = useState<string>(),
    [optimized, setOptimized] = useState<{
      activities: Activity[];
      roadComparison?: {
        originalKm: number;
        optimizedKm: number;
        savedMinutes: number;
        source: string;
      };
      originalKm: number;
      optimizedKm: number;
      savedKm: number;
      basis: string;
      baseRevision: number;
    } | null>(null),
    [optimizing, setOptimizing] = useState(false);
  const current = useRef(itinerary),
    revision = useRef(trip.revision),
    saved = useRef(JSON.stringify(itinerary)),
    saving = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    failed = useRef(false);
  const readonly = trip.role === "viewer";
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  useEffect(() => {
    if (
      trip.revision > revision.current &&
      saved.current === JSON.stringify(current.current)
    ) {
      setItinerary(trip.itinerary!);
      current.current = trip.itinerary!;
      saved.current = JSON.stringify(trip.itinerary);
      revision.current = trip.revision;
      setUndo([]);
      setRedo([]);
    } else if (trip.revision > revision.current && !saving.current) {
      setConflict(true);
      failed.current = true;
      setSaveState("Changes arrived from another editor");
    }
  }, [trip.revision, trip.itinerary]);
  const flush = useCallback(async () => {
    if (saving.current || failed.current || readonly) return;
    const snapshot = structuredClone(current.current);
    if (JSON.stringify(snapshot) === saved.current) {
      setSaveState("All changes saved");
      return;
    }
    saving.current = true;
    setSaveState("Saving…");
    try {
      const result = await patch<Trip>(`/trips/${trip.id}`, {
        revision: revision.current,
        itinerary: snapshot,
      });
      revision.current = result.revision;
      saved.current = JSON.stringify(snapshot);
      client.setQueryData(["trip", trip.id], result);
      void client.invalidateQueries({ queryKey: ["trips"] });
      setSaveState("All changes saved");
    } catch (error) {
      failed.current = true;
      setSaveState("Not saved — review and retry");
      if ((error as { status?: number }).status === 409) setConflict(true);
      errorToast(error);
    } finally {
      saving.current = false;
      if (!failed.current && JSON.stringify(current.current) !== saved.current)
        timer.current = setTimeout(() => void flush(), 200);
    }
  }, [client, trip.id, readonly]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(current.current) !== saved.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => {
      window.removeEventListener("beforeunload", handler);
      if (timer.current) clearTimeout(timer.current);
      void flush();
    };
  }, [flush]);
  function commit(next: Itinerary, history = true) {
    if (readonly) return;
    if (history) {
      setUndo((u) => [...u.slice(-29), structuredClone(current.current)]);
      setRedo([]);
    }
    current.current = next;
    setItinerary(next);
    setSaveState("Unsaved changes");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 750);
  }
  function undoAction() {
    if (!undo.length) return;
    const previous = undo[undo.length - 1];
    setRedo((r) => [...r, structuredClone(current.current)]);
    setUndo((u) => u.slice(0, -1));
    commit(previous, false);
  }
  function redoAction() {
    if (!redo.length) return;
    const next = redo[redo.length - 1];
    setUndo((u) => [...u, structuredClone(current.current)]);
    setRedo((r) => r.slice(0, -1));
    commit(next, false);
  }
  const day = itinerary.days[dayIndex] || itinerary.days[0],
    destination = destinations.find(
      (d) =>
        trip.plan.destinations.includes(d.name) ||
        trip.plan.destinations.includes(d.id),
    ),
    center = destination?.coordinates || { lat: 20.5937, lng: 78.9629 };
  const alerts = warnings(itinerary, trip.plan.budgetMinor);
  function drag(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    const from = day.activities.findIndex((a) => a.id === event.active.id),
      to = day.activities.findIndex((a) => a.id === event.over!.id);
    if (from < 0 || to < 0) return;
    if (
      day.activities
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .some((a) => a.fixed)
    ) {
      toast.error("A fixed activity cannot change time slots.");
      return;
    }
    const times = day.activities.map((a) => a.startTime);
    const next = structuredClone(itinerary);
    next.days[dayIndex].activities = arrayMove(day.activities, from, to).map(
      (a, i) => ({ ...a, startTime: times[i] }),
    );
    commit(next);
  }
  function add() {
    setEdit({
      isNew: true,
      dayId: day.id,
      activity: {
        id: crypto.randomUUID(),
        title: "",
        description: "",
        startTime: "10:00",
        durationMinutes: 60,
        category: "activities",
        estimatedCostMinor: 0,
        location: trip.plan.destinations[0],
        fixed: false,
        notes: "",
        alternatives: [],
      },
    });
  }
  function saveEdit(activity: Activity, targetDayId: string) {
    if (!edit) return;
    const next = structuredClone(itinerary);
    for (const d of next.days)
      d.activities = d.activities.filter((a) => a.id !== activity.id);
    const target = next.days.find((d) => d.id === targetDayId)!;
    target.activities.push(activity);
    target.activities.sort((a, b) => a.startTime.localeCompare(b.startTime));
    commit(next);
    setEdit(null);
  }
  async function optimize() {
    setOptimizing(true);
    try {
      await flush();
      if (failed.current)
        throw new Error("Save or reload your current changes first.");
      setOptimized(await post(`/trips/${trip.id}/optimize`, { dayId: day.id }));
    } catch (error) {
      errorToast(error);
    } finally {
      setOptimizing(false);
    }
  }
  return (
    <>
      <p className="overview-text">{itinerary.overview}</p>
      {itinerary.notices.length > 0 && (
        <div className="form-note mb-5">{itinerary.notices[0]}</div>
      )}
      {alerts.length > 0 && (
        <div className="warning-list">
          {alerts.map((warning, i) => (
            <p key={i}>
              <AlertTriangle size={14} />
              {warning}
            </p>
          ))}
        </div>
      )}
      {conflict && (
        <div className="warning-list">
          <p>
            <AlertTriangle size={16} />
            This trip changed elsewhere. Your local edits have not overwritten
            it. Reload to use the latest saved version.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const latest = await api<Trip>(`/trips/${trip.id}`);
              revision.current = latest.revision;
              current.current = latest.itinerary!;
              saved.current = JSON.stringify(latest.itinerary);
              setItinerary(latest.itinerary!);
              setUndo([]);
              setRedo([]);
              setConflict(false);
              failed.current = false;
              setSaveState("All changes saved");
              client.setQueryData(["trip", trip.id], latest);
            }}
          >
            Discard local edits & reload
          </Button>
        </div>
      )}
      <div className="itinerary-toolbar">
        <div className="day-tabs" aria-label="Itinerary days">
          {itinerary.days.map((d, i) => (
            <button
              key={d.id}
              className={dayIndex === i ? "active" : ""}
              onClick={() => setDayIndex(i)}
            >
              Day {i + 1}
            </button>
          ))}
        </div>
        <div className="inline-actions">
          <span className="save-state">
            {saveState === "Saving…" ? (
              <LoaderCircle size={12} className="spin" />
            ) : (
              <Check size={12} />
            )}{" "}
            {saveState}
          </span>
          {failed.current && !conflict && (
            <button
              className="text-link"
              onClick={() => {
                failed.current = false;
                void flush();
              }}
            >
              Retry
            </button>
          )}
          <button
            className="icon-button"
            onClick={undoAction}
            disabled={!undo.length || readonly}
            aria-label="Undo edit"
          >
            <Undo2 size={16} />
          </button>
          <button
            className="icon-button"
            onClick={redoAction}
            disabled={!redo.length || readonly}
            aria-label="Redo edit"
          >
            <Redo2 size={16} />
          </button>
        </div>
      </div>
      <div className="itinerary-layout">
        <div>
          <div className="day-title">
            <div>
              <h2>{day.title}</h2>
              <p>
                {new Date(`${day.date}T12:00:00`).toLocaleDateString("en", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}{" "}
                · {day.activities.length} moments to make your own
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void optimize()}
              disabled={readonly || optimizing}
            >
              <Route size={14} />
              {optimizing ? "Working…" : "Optimize"}
            </Button>
          </div>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={drag}
          >
            <SortableContext
              items={day.activities.map((a) => a.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="activity-list">
                {day.activities.map((a) => (
                  <SortableActivity
                    activity={a}
                    currency={trip.plan.currency}
                    key={a.id}
                    readonly={readonly}
                    onEdit={() =>
                      setEdit({
                        activity: structuredClone(a),
                        dayId: day.id,
                        isNew: false,
                      })
                    }
                    onDelete={() => {
                      const next = structuredClone(itinerary);
                      next.days[dayIndex].activities = next.days[
                        dayIndex
                      ].activities.filter((x) => x.id !== a.id);
                      commit(next);
                      toast("Activity removed", {
                        action: {
                          label: "Undo",
                          onClick: () => commit(itinerary),
                        },
                      });
                    }}
                    onVote={() =>
                      void post(`/trips/${trip.id}/votes`, {
                        activityId: a.id,
                        value: 1,
                      })
                        .then(() => toast.success("Your vote is saved."))
                        .catch(errorToast)
                    }
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          {!readonly && (
            <button className="add-activity" onClick={add}>
              <Plus size={17} />
              Add a little discovery
            </button>
          )}
          <div className="panel mt-6">
            <div className="panel-heading">
              <h3>A few thoughtful tips</h3>
              <Leaf size={18} />
            </div>
            <ul className="tip-list">
              {itinerary.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <div className="source-links">
              {itinerary.sources.map((s) => (
                <a href={s.url} target="_blank" rel="noreferrer" key={s.url}>
                  {s.title}
                  <ExternalLink size={11} />
                </a>
              ))}
            </div>
          </div>
        </div>
        <aside className="trip-side">
          <Suspense fallback={<Skeleton className="h-80" />}>
            <TripMap
              activities={day.activities}
              center={center}
              activeId={activeId}
              onSelect={(id) => {
                setActiveId(id);
                document
                  .getElementById(`activity-${id}`)
                  ?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            />
          </Suspense>
          <section className="panel">
            <div className="panel-heading">
              <h3>A little packing list</h3>
              <Check size={18} />
            </div>
            <div className="packing-list">
              {itinerary.packing.map((item) => (
                <label key={item}>
                  <input type="checkbox" />
                  {item}
                </label>
              ))}
            </div>
            <p className="fine-print mt-4">
              Checkmarks are a session checklist; use the PDF to take it with
              you.
            </p>
          </section>
        </aside>
      </div>
      <ActivityModal
        edit={edit}
        onClose={() => setEdit(null)}
        onSave={saveEdit}
        days={itinerary.days.map((d) => ({ id: d.id, date: d.date }))}
        currency={trip.plan.currency}
      />
      <Modal
        open={!!optimized}
        onOpenChange={(open) => !open && setOptimized(null)}
        title="A little less backtracking"
        description="This optimization uses nearest-neighbour and 2-opt with fixed activity time slots."
      >
        {optimized && (
          <div className="stack">
            <div className="review-grid">
              <div>
                <Route />
                <span>Original distance</span>
                <strong>{optimized.originalKm.toFixed(2)} km</strong>
              </div>
              <div>
                <Route />
                <span>Suggested distance</span>
                <strong>{optimized.optimizedKm.toFixed(2)} km</strong>
              </div>
            </div>
            <p className="form-note">
              {optimized.basis} Saved distance: {optimized.savedKm.toFixed(2)}{" "}
              km.{" "}
              {optimized.roadComparison
                ? `Driving route: ${optimized.roadComparison.originalKm.toFixed(1)} → ${optimized.roadComparison.optimizedKm.toFixed(1)} km; ${optimized.roadComparison.savedMinutes.toFixed(0)} minutes saved (negative means slower). Source: OpenRouteService; traffic is not included.`
                : "Road travel-time estimates are unavailable."}
            </p>
            <ol className="tip-list">
              {optimized.activities.map((a) => (
                <li key={a.id}>
                  {a.startTime} · {a.title}
                </li>
              ))}
            </ol>
            <Button
              onClick={() => {
                if (optimized.baseRevision !== revision.current) {
                  toast.error("The trip changed. Optimize again.");
                  setOptimized(null);
                  return;
                }
                const next = structuredClone(itinerary);
                next.days[dayIndex].activities = optimized.activities;
                commit(next);
                setOptimized(null);
              }}
            >
              Apply this order
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}
function ActivityModal({
  edit,
  onClose,
  onSave,
  days,
  currency,
}: {
  edit: EditState | null;
  onClose: () => void;
  onSave: (a: Activity, dayId: string) => void;
  days: { id: string; date: string }[];
  currency: Trip["plan"]["currency"];
}) {
  const [activity, setActivity] = useState<Activity | null>(null),
    [dayId, setDayId] = useState(""),
    [cost, setCost] = useState("0"),
    [query, setQuery] = useState(""),
    [results, setResults] = useState<
      { name: string; coordinates: Coordinates; source: string }[]
    >([]),
    [searching, setSearching] = useState(false);
  useEffect(() => {
    setActivity(edit?.activity || null);
    setDayId(edit?.dayId || "");
    setCost(
      String(
        (edit?.activity.estimatedCostMinor || 0) /
          10 ** currencyDigits(currency),
      ),
    );
    setResults([]);
    setQuery("");
  }, [edit, currency]);
  if (!activity) return null;
  function update<K extends keyof Activity>(key: K, value: Activity[K]) {
    setActivity((a) => (a ? { ...a, [key]: value } : a));
  }
  return (
    <Modal
      open={!!edit}
      onOpenChange={(open) => !open && onClose()}
      title={edit?.isNew ? "Add a little discovery" : "Make this moment yours"}
      description="Update the details, choose a day and add a sourced map location."
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const digits = currencyDigits(currency);
            if (
              !new RegExp(`^\\d+(?:\\.\\d{1,${digits || 1}})?$`).test(cost) ||
              (digits === 0 && cost.includes("."))
            )
              throw new Error("Enter a valid estimated cost.");
            const [w, f = ""] = cost.split(".");
            const minor = Number(
              BigInt(w) * 10n ** BigInt(digits) +
                BigInt(f.padEnd(digits, "0") || "0"),
            );
            onSave(
              activitySchema.parse({ ...activity, estimatedCostMinor: minor }),
              dayId,
            );
          } catch (error) {
            errorToast(error);
          }
        }}
      >
        <label className="field">
          Activity title
          <input
            required
            maxLength={180}
            value={activity.title}
            onChange={(e) => update("title", e.target.value)}
          />
        </label>
        <div className="form-grid">
          <label className="field">
            Day
            <select value={dayId} onChange={(e) => setDayId(e.target.value)}>
              {days.map((d, i) => (
                <option value={d.id} key={d.id}>
                  Day {i + 1} · {d.date}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Category
            <select
              value={activity.category}
              onChange={(e) =>
                update("category", e.target.value as Activity["category"])
              }
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Start time
            <input
              type="time"
              required
              value={activity.startTime}
              onChange={(e) => update("startTime", e.target.value)}
            />
          </label>
          <label className="field">
            Duration (minutes)
            <input
              type="number"
              min={5}
              max={1440}
              required
              value={activity.durationMinutes}
              onChange={(e) =>
                update("durationMinutes", Number(e.target.value))
              }
            />
          </label>
          <label className="field">
            Estimated cost ({currency})
            <input
              inputMode="decimal"
              required
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </label>
          <label className="field">
            Location
            <input
              maxLength={300}
              value={activity.location}
              onChange={(e) => update("location", e.target.value)}
            />
          </label>
        </div>
        <label className="field">
          Description
          <textarea
            value={activity.description}
            onChange={(e) => update("description", e.target.value)}
            maxLength={2000}
            rows={2}
          />
        </label>
        <label className="field">
          Private trip notes
          <textarea
            value={activity.notes}
            onChange={(e) => update("notes", e.target.value)}
            maxLength={3000}
            rows={2}
          />
          <small>Visible to collaborators; excluded from public shares.</small>
        </label>
        <label className="compare-label">
          <input
            type="checkbox"
            checked={activity.fixed}
            onChange={(e) => update("fixed", e.target.checked)}
          />
          Keep this activity at a fixed time
        </label>
        <div>
          <label className="field">
            Find a map location
            <div className="inline-actions">
              <input
                placeholder="Search a place or address"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ flex: 1 }}
              />
              <Button
                type="button"
                size="icon"
                variant="secondary"
                aria-label="Search location"
                disabled={searching || query.length < 2}
                onClick={async () => {
                  setSearching(true);
                  try {
                    const data = await api<{
                      available: boolean;
                      reason?: string;
                      results: typeof results;
                    }>(`/places?q=${encodeURIComponent(query)}`);
                    if (!data.available) throw new Error(data.reason);
                    setResults(data.results);
                  } catch (error) {
                    errorToast(error);
                  } finally {
                    setSearching(false);
                  }
                }}
              >
                <Search size={17} />
              </Button>
            </div>
          </label>
          {results.map((result) => (
            <button
              type="button"
              className="result-option"
              key={result.name}
              onClick={() => {
                setActivity({
                  ...activity,
                  coordinates: result.coordinates,
                  coordinateSource: result.source,
                  location: result.name,
                });
                setResults([]);
                toast.success("Sourced map location added.");
              }}
            >
              <MapPin size={16} />
              {result.name}
            </button>
          ))}
          {activity.coordinates && (
            <p className="fine-print mt-2">
              Map location: {activity.coordinates.lat.toFixed(5)},{" "}
              {activity.coordinates.lng.toFixed(5)} ·{" "}
              {activity.coordinateSource}
            </p>
          )}
        </div>
        <div className="inline-actions justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save activity</Button>
        </div>
      </form>
    </Modal>
  );
}
