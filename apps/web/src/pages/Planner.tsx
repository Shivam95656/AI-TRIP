import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  MapPin,
  CalendarDays,
  Wallet,
  Heart,
  Check,
  Save,
  LoaderCircle,
  X,
  Compass,
} from "lucide-react";
import { Button, EmptyState, Skeleton } from "@tripai/ui";
import {
  currencies,
  currencyDigits,
  formatMoney,
  destinations,
  type TripPlan,
  type Trip,
  type GenerationJob,
} from "@tripai/shared";
import { planSchema } from "@tripai/validation";
import { api, post, patch } from "../lib/api";
import { errorToast, useConfig, useMe } from "../lib/hooks";
import { toast } from "sonner";
const allInterests = [
  "Nature",
  "Culture",
  "Food",
  "Adventure",
  "Beaches",
  "Architecture",
  "Wellness",
  "Shopping",
  "Photography",
  "Relaxation",
];
const steps = [
  {
    title: "The big picture",
    caption: "Where your story begins",
    icon: MapPin,
  },
  { title: "Your travel style", caption: "Make it feel like you", icon: Heart },
  {
    title: "A few little details",
    caption: "The things that matter",
    icon: Wallet,
  },
  {
    title: "Ready to wander",
    caption: "Your journey at a glance",
    icon: Sparkles,
  },
];
const after = (n: number) =>
  new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
export default function Planner() {
  const me = useMe();
  const [params] = useSearchParams(),
    navigate = useNavigate(),
    client = useQueryClient(),
    { data: config } = useConfig();
  const [step, setStep] = useState(0),
    [saving, setSaving] = useState(false),
    [draft, setDraft] = useState<Trip | null>(null),
    [job, setJob] = useState<GenerationJob | null>(null),
    [budget, setBudget] = useState("50000"),
    [destinationInput, setDestinationInput] = useState(
      params.get("destination") || "",
    ),
    [plan, setPlan] = useState<TripPlan>({
      origin: "",
      destinations: [],
      startDate: after(30),
      endDate: after(34),
      travellers: 2,
      budgetMinor: 5000000,
      currency: "INR",
      transport: ["Public transport"],
      accommodation: "Boutique hotel",
      food: ["Local cuisine"],
      interests: ["Culture", "Nature"],
      travelType: "couple",
      accessibility: "",
      instructions: "",
    });
  useEffect(() => {
    const id = params.get("draft");
    if (id)
      void api<Trip>(`/trips/${id}`)
        .then((t) => {
          setDraft(t);
          setPlan(t.plan);
          setDestinationInput(t.plan.destinations.join(", "));
          setBudget(
            String(t.plan.budgetMinor / 10 ** currencyDigits(t.plan.currency)),
          );
        })
        .catch(errorToast);
  }, [params]);
  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.status)) return;
    const timer = setInterval(() => {
      void api<GenerationJob>(`/jobs/${job.id}`)
        .then(async (state) => {
          setJob(state);
          if (state.status === "completed") {
            await client.invalidateQueries({ queryKey: ["trips"] });
            navigate(`/app/trips/${state.tripId}`);
          }
          if (state.status === "failed")
            toast.error(
              state.error || "Generation failed. Your draft is safe.",
            );
        })
        .catch(errorToast);
    }, 700);
    return () => clearInterval(timer);
  }, [job, client, navigate]);
  function update<K extends keyof TripPlan>(key: K, value: TripPlan[K]) {
    setPlan((p) => ({ ...p, [key]: value }));
  }
  function toggle(key: "interests" | "food" | "transport", value: string) {
    update(
      key,
      plan[key].includes(value)
        ? plan[key].filter((s) => s !== value)
        : [...plan[key], value],
    );
  }
  function completePlan() {
    const digits = currencyDigits(plan.currency);
    if (
      !new RegExp(`^\\d+(?:\\.\\d{1,${digits || 1}})?$`).test(budget) ||
      (digits === 0 && budget.includes("."))
    )
      throw new Error("Enter a valid budget for your currency.");
    const [whole, fraction = ""] = budget.split(".");
    const amount = Number(
      BigInt(whole) * 10n ** BigInt(digits) +
        BigInt(fraction.padEnd(digits, "0") || "0"),
    );
    return planSchema.parse({
      ...plan,
      budgetMinor: amount,
      destinations: destinationInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    });
  }
  async function save(generate = false) {
    setSaving(true);
    try {
      const input = completePlan();
      const title = `${input.destinations.join(" & ")} · ${input.travelType === "solo" ? "My" : "Our"} little escape`;
      const trip = draft
        ? await patch<Trip>(`/trips/${draft.id}`, {
            revision: draft.revision,
            plan: input,
            title,
          })
        : await post<Trip>("/trips", { title, plan: input });
      setDraft(trip);
      await client.invalidateQueries({ queryKey: ["trips"] });
      if (generate) {
        const generation = await post<GenerationJob>(
          `/trips/${trip.id}/generate`,
          {},
          { "Idempotency-Key": crypto.randomUUID() },
        );
        setJob(generation);
      } else {
        toast.success("Your draft is saved. Pick it up whenever you’re ready.");
        navigate("/app/trips");
      }
    } catch (error) {
      errorToast(error);
    } finally {
      setSaving(false);
    }
  }
  const busy = saving || (!!job && ["queued", "running"].includes(job.status));
  if (config && !config.demo && me.isPending)
    return (
      <div className="container page">
        <Skeleton className="h-64" />
      </div>
    );
  if (config && !config.demo && !me.data)
    return (
      <div className="container page">
        <EmptyState
          title="Sign in to plan your next chapter"
          action={
            <Button asChild>
              <Link
                to={`/auth/login?next=${encodeURIComponent("/plan?" + params.toString())}`}
              >
                Sign in to plan
              </Link>
            </Button>
          }
        >
          Your itinerary and documents belong in your private account.
        </EmptyState>
      </div>
    );
  return (
    <div className="planner-page">
      <div className="container planner-container">
        <div className="planner-intro">
          <span className="eyebrow">A TRIP AS INDIVIDUAL AS YOU</span>
          <h1>
            A little dreaming.
            <br />
            <em>A beautiful plan.</em>
          </h1>
          <p>Tell us what your kind of adventure looks like.</p>
        </div>
        <div className="planner-layout">
          <aside className="planner-steps">
            {steps.map(({ title, caption, icon: Icon }, i) => (
              <button
                key={title}
                disabled={i > step || busy}
                onClick={() => setStep(i)}
                className={`planner-step ${step === i ? "active" : ""} ${i < step ? "done" : ""}`}
              >
                <span>
                  {i < step ? <Check size={20} /> : <Icon size={20} />}
                </span>
                <div>
                  <strong>{title}</strong>
                  <small>{caption}</small>
                </div>
              </button>
            ))}
            <div className="planner-reassurance">
              <LeafIcon />
              <p>
                Plans can change.
                <br />
                The best ones leave room for it.
              </p>
            </div>
          </aside>
          <form
            className="planner-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (step < 3) {
                try {
                  if (step === 0) completePlan();
                  setStep(step + 1);
                } catch (error) {
                  errorToast(error);
                }
              } else void save(true);
            }}
          >
            <div className="planner-card-heading">
              <span className="eyebrow">STEP {step + 1} OF 4</span>
              <h2>{steps[step].title}</h2>
              <p>
                {
                  [
                    "A few essentials to point us in the right direction.",
                    "The little preferences that make a trip yours.",
                    "A comfortable budget and anything we should keep in mind.",
                    "Everything looks good? Let’s bring your journey to life.",
                  ][step]
                }
              </p>
            </div>
            {step === 0 && (
              <div className="form-grid">
                <label className="field">
                  Starting from
                  <input
                    required
                    placeholder="e.g. Mumbai, India"
                    value={plan.origin}
                    maxLength={120}
                    onChange={(e) => update("origin", e.target.value)}
                  />
                </label>
                <label className="field">
                  Where would you like to go?
                  <input
                    required
                    list="destinations"
                    placeholder="e.g. Bali, Singapore"
                    value={destinationInput}
                    onChange={(e) => setDestinationInput(e.target.value)}
                    maxLength={720}
                  />
                  <small>Separate multiple destinations with commas.</small>
                  <datalist id="destinations">
                    {destinations.map((d) => (
                      <option key={d.id} value={d.name} />
                    ))}
                  </datalist>
                </label>
                <label className="field">
                  Departure date
                  <input
                    type="date"
                    required
                    value={plan.startDate}
                    onChange={(e) => update("startDate", e.target.value)}
                  />
                </label>
                <label className="field">
                  Return date
                  <input
                    type="date"
                    required
                    min={plan.startDate}
                    value={plan.endDate}
                    onChange={(e) => update("endDate", e.target.value)}
                  />
                </label>
                <label className="field">
                  Travellers
                  <input
                    type="number"
                    required
                    min={1}
                    max={30}
                    value={plan.travellers}
                    onChange={(e) =>
                      update("travellers", Number(e.target.value))
                    }
                  />
                </label>
                <label className="field">
                  What kind of trip?
                  <select
                    value={plan.travelType}
                    onChange={(e) => update("travelType", e.target.value)}
                  >
                    {[
                      "solo",
                      "couple",
                      "family",
                      "group",
                      "business",
                      "international",
                      "multi-city",
                    ].map((t) => (
                      <option value={t} key={t}>
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {step === 1 && (
              <div className="stack">
                <fieldset>
                  <legend>What draws you to a place?</legend>
                  <div className="choice-chips">
                    {allInterests.map((s) => (
                      <button
                        type="button"
                        className={plan.interests.includes(s) ? "selected" : ""}
                        aria-pressed={plan.interests.includes(s)}
                        onClick={() => toggle("interests", s)}
                        key={s}
                      >
                        {plan.interests.includes(s) && <Check size={14} />} {s}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Getting around</legend>
                  <div className="choice-chips">
                    {[
                      "Walking",
                      "Public transport",
                      "Rental car",
                      "Taxi",
                      "Cycling",
                      "Train",
                      "Flights",
                    ].map((s) => (
                      <button
                        type="button"
                        className={plan.transport.includes(s) ? "selected" : ""}
                        aria-pressed={plan.transport.includes(s)}
                        onClick={() => toggle("transport", s)}
                        key={s}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="field">
                  A place to rest
                  <select
                    value={plan.accommodation}
                    onChange={(e) => update("accommodation", e.target.value)}
                  >
                    {[
                      "Boutique hotel",
                      "Budget hotel",
                      "Hostel",
                      "Luxury hotel",
                      "Apartment",
                      "Homestay",
                      "Flexible",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <fieldset>
                  <legend>At the table</legend>
                  <div className="choice-chips">
                    {[
                      "Local cuisine",
                      "Vegetarian",
                      "Vegan",
                      "Halal",
                      "Gluten-free",
                      "Family-friendly",
                      "No preference",
                    ].map((s) => (
                      <button
                        type="button"
                        className={plan.food.includes(s) ? "selected" : ""}
                        aria-pressed={plan.food.includes(s)}
                        onClick={() => toggle("food", s)}
                        key={s}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            )}
            {step === 2 && (
              <div className="stack">
                <div className="form-grid">
                  <label className="field">
                    Total trip budget
                    <input
                      required
                      inputMode="decimal"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="50000"
                    />
                    <small>For everyone, across the whole trip.</small>
                  </label>
                  <label className="field">
                    Currency
                    <select
                      value={plan.currency}
                      onChange={(e) =>
                        update(
                          "currency",
                          e.target.value as TripPlan["currency"],
                        )
                      }
                    >
                      {currencies.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="field">
                  Accessibility & comfort
                  <textarea
                    placeholder="Mobility needs, step-free access, rest breaks…"
                    value={plan.accessibility}
                    onChange={(e) => update("accessibility", e.target.value)}
                    maxLength={1000}
                    rows={3}
                  />
                </label>
                <label className="field">
                  Anything else on your mind?
                  <textarea
                    placeholder="A birthday dinner, a place you can’t miss, a slower pace…"
                    value={plan.instructions}
                    onChange={(e) => update("instructions", e.target.value)}
                    maxLength={2000}
                    rows={4}
                  />
                </label>
                <p className="form-note">
                  AI suggestions are planning guidance. Confirm venue
                  accessibility and dietary requirements directly.
                </p>
              </div>
            )}
            {step === 3 && (
              <div className="stack">
                <div className="review-destination">
                  <MapPin size={23} />
                  <div>
                    <span>FROM {plan.origin.toUpperCase()}</span>
                    <h3>{destinationInput}</h3>
                  </div>
                </div>
                <div className="review-grid">
                  <div>
                    <CalendarDays />
                    <span>Your dates</span>
                    <strong>
                      {plan.startDate} — {plan.endDate}
                    </strong>
                  </div>
                  <div>
                    <Wallet />
                    <span>Your budget</span>
                    <strong>
                      {(() => {
                        try {
                          return formatMoney(
                            completePlan().budgetMinor,
                            plan.currency,
                          );
                        } catch {
                          return "Check your budget";
                        }
                      })()}
                    </strong>
                  </div>
                  <div>
                    <Heart />
                    <span>Your travel style</span>
                    <strong>
                      {plan.travelType} · {plan.travellers} travellers
                    </strong>
                  </div>
                  <div>
                    <Compass />
                    <span>Your interests</span>
                    <strong>
                      {plan.interests.join(", ") || "Open to discovery"}
                    </strong>
                  </div>
                </div>
                <div className="generation-note">
                  <Sparkles size={22} />
                  <p>
                    {config?.demo
                      ? "Demo mode will create a clearly labelled sample itinerary. No live AI or booking information is used."
                      : "We’ll retrieve destination knowledge, check available context and create a validated itinerary. Costs are estimates, not booking quotes."}
                  </p>
                </div>
              </div>
            )}
            {job && (
              <div
                className="generation-progress"
                role="status"
                aria-live="polite"
              >
                <div>
                  <LoaderCircle
                    className={job.status === "running" ? "spin" : ""}
                    size={18}
                  />
                  <strong>{job.stage}</strong>
                  <span>{job.progress}%</span>
                </div>
                <progress value={job.progress} max={100} />
                {job.error && <p className="error-text">{job.error}</p>}
                {["running", "queued"].includes(job.status) && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={async () =>
                      setJob(
                        await api<GenerationJob>(`/jobs/${job.id}`, {
                          method: "DELETE",
                        }),
                      )
                    }
                  >
                    <X size={14} />
                    Cancel generation
                  </button>
                )}
              </div>
            )}
            <div className="planner-actions">
              <Button
                type="button"
                variant="ghost"
                onClick={() =>
                  step ? setStep(step - 1) : navigate("/discover")
                }
                disabled={busy}
              >
                {step ? "Back" : "Explore first"}
              </Button>
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void save()}
                >
                  <Save size={16} />
                  Save draft
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : step === 3 ? (
                    <Sparkles size={16} />
                  ) : null}
                  {step === 3 ? "Create my itinerary" : "Continue"}
                </Button>
              </div>
            </div>
          </form>
        </div>
        <div className="planner-bottom">
          <Check size={15} /> Yours to change, every step of the way.{" "}
          <Link to="/privacy">Your privacy matters</Link>
        </div>
      </div>
    </div>
  );
}
function LeafIcon() {
  return <span className="planner-leaf">✳</span>;
}
