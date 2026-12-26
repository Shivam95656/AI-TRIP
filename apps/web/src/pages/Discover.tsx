import { useCatalog } from "../lib/hooks";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  SlidersHorizontal,
  MapPin,
  Sparkles,
  Heart,
  CalendarDays,
  Wallet,
  ExternalLink,
  Check,
  X,
  Compass,
} from "lucide-react";
import { Button, Modal, Skeleton, EmptyState } from "@tripai/ui";
import { type Destination } from "@tripai/shared";
import { DestinationCard } from "../components/DestinationCard";
import { useUI } from "../lib/store";
import { useSaved, useMe } from "../lib/hooks";
import { api } from "../lib/api";
type Recommended = Destination & { reasons: string[] };
export default function Discover() {
  const { data: destinations = [] } = useCatalog();
  const [params, setParams] = useSearchParams(),
    [search, setSearch] = useState(params.get("q") || ""),
    [region, setRegion] = useState("All"),
    [interest, setInterest] = useState(params.get("interest") || ""),
    [budget, setBudget] = useState(15000),
    [compare, setCompare] = useState<string[]>([]),
    [showCompare, setShowCompare] = useState(false),
    [filters, setFilters] = useState(false);
  const me = useMe();
  const interests = useUI((s) => s.interests),
    recent = useUI((s) => s.recent);
  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useQuery({
    queryKey: [
      "destinations",
      debounced,
      region,
      interest,
      budget,
      interests,
      !!me.data,
    ],
    queryFn: () =>
      api<Recommended[]>(
        `/${me.data ? "recommendations" : "destinations"}?${new URLSearchParams({ query: debounced, region, interests: interest || interests.join(","), dailyBudgetInr: String(budget) })}`,
      ),
  });
  return (
    <div className="container discovery-page">
      <div className="discovery-heading">
        <span className="eyebrow">THE WORLD, A LITTLE CLOSER</span>
        <h1>
          Follow your <em>curiosity.</em>
        </h1>
        <p>Find a place that speaks to you. We’ll help with the rest.</p>
      </div>
      <div className="discovery-search">
        <Search size={22} />
        <input
          aria-label="Search destinations"
          placeholder="Try a place, a country, a feeling…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setParams(e.target.value ? { q: e.target.value } : {}, {
              replace: true,
            });
          }}
        />
        <Button variant="secondary" onClick={() => setFilters(!filters)}>
          <SlidersHorizontal size={17} />
          Filters
        </Button>
      </div>
      {filters && (
        <div className="filter-panel">
          <label>
            Indicative daily budget (INR)
            <input
              type="range"
              min="2000"
              max="25000"
              step="1000"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            />
            <span>
              ₹{budget.toLocaleString()} per person · editorial estimate
            </span>
          </label>
          <label>
            Travel interest
            <select
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
            >
              <option value="">All interests</option>
              {[
                "Nature",
                "Culture",
                "Beaches",
                "Food",
                "Adventure",
                "Wellness",
                "Architecture",
                "Relaxation",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="discovery-filter-row">
        <div className="pill-tabs">
          {["All", "India", "Asia", "Europe"].map((r) => (
            <button
              onClick={() => setRegion(r)}
              className={r === region ? "active" : ""}
              key={r}
            >
              {r === "All" ? "Everywhere" : r}
            </button>
          ))}
        </div>
        <span className="muted">
          {query.data?.length || 0} places to spark an idea
        </span>
      </div>
      {query.isPending ? (
        <div className="destination-grid">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton className="h-80" key={i} />
          ))}
        </div>
      ) : query.isError ? (
        <EmptyState
          title="We couldn’t find your inspiration"
          action={
            <Button onClick={() => void query.refetch()}>Try again</Button>
          }
        >
          {query.error.message}
        </EmptyState>
      ) : query.data?.length ? (
        <div className="destination-grid discovery-cards">
          {query.data.map((d) => (
            <div key={d.id}>
              <DestinationCard destination={d} />
              <div className="recommendation">
                <Sparkles size={13} />
                <span>{d.reasons[0]}</span>
              </div>
              <label className="compare-label">
                <input
                  type="checkbox"
                  checked={compare.includes(d.id)}
                  disabled={compare.length >= 3 && !compare.includes(d.id)}
                  onChange={(e) =>
                    setCompare(
                      e.target.checked
                        ? [...compare, d.id]
                        : compare.filter((x) => x !== d.id),
                    )
                  }
                />
                Compare destination
              </label>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Compass size={40} />}
          title="A little beyond our current collection"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearch("");
                setRegion("All");
              }}
            >
              See all destinations
            </Button>
          }
        >
          Try another search. You can still plan a trip to any destination.
        </EmptyState>
      )}
      {recent.length > 0 && !search && (
        <section className="section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">STILL ON YOUR MIND?</span>
              <h2>A second look.</h2>
            </div>
          </div>
          <div className="recent-places">
            {recent
              .map((id) => destinations.find((d) => d.id === id))
              .filter((d) => !!d)
              .map((d) => (
                <Link to={`/discover/${d.id}`} key={d.id}>
                  <img src={d.image} alt="" />
                  <div>
                    <strong>{d.name}</strong>
                    <span>{d.country}</span>
                  </div>
                </Link>
              ))}
          </div>
        </section>
      )}
      {compare.length > 0 && (
        <div className="compare-dock">
          <span>
            {compare.length} destination{compare.length > 1 ? "s" : ""} selected
          </span>
          <Button
            size="sm"
            disabled={compare.length < 2}
            onClick={() => setShowCompare(true)}
          >
            Compare side by side
          </Button>
          <button
            className="icon-button"
            aria-label="Clear comparisons"
            onClick={() => setCompare([])}
          >
            <X size={18} />
          </button>
        </div>
      )}
      <Modal
        open={showCompare}
        onOpenChange={setShowCompare}
        title="A world of possibilities"
        description="Compare editorial guidance. Budgets are illustrative, per person and per day."
      >
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Destination</th>
                {compare.map((id) => (
                  <th key={id}>
                    {destinations.find((d) => d.id === id)?.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                "Country",
                "Best for",
                "Daily planning budget",
                "Suggested months",
              ].map((label, i) => (
                <tr key={label}>
                  <th>{label}</th>
                  {compare.map((id) => {
                    const d = destinations.find((d) => d.id === id)!;
                    return (
                      <td key={id}>
                        {
                          [
                            d.country,
                            d.tags.join(", "),
                            `₹${d.dailyBudgetInr.toLocaleString()}`,
                            d.bestMonths
                              .map((m) =>
                                new Date(2026, m - 1, 1).toLocaleString("en", {
                                  month: "short",
                                }),
                              )
                              .join(", "),
                          ][i]
                        }
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}
export function DestinationDetail() {
  const { data: destinations = [], isPending } = useCatalog();
  const { id } = useParams(),
    destination = destinations.find((d) => d.id === id),
    view = useUI((s) => s.viewDestination),
    { saved, toggle } = useSaved();
  useEffect(() => {
    if (id) view(id);
  }, [id, view]);
  if (isPending)
    return (
      <div className="container page">
        <Skeleton className="h-64" />
      </div>
    );
  if (!destination)
    return (
      <div className="container page">
        <EmptyState
          title="A place still to be discovered"
          action={
            <Button asChild>
              <Link to="/discover">Explore our collection</Link>
            </Button>
          }
        >
          This destination is not in the curated collection yet.
        </EmptyState>
      </div>
    );
  return (
    <div className="container destination-detail">
      <Link to="/discover" className="text-link mb-6 inline-flex">
        All destinations
      </Link>
      <div className="detail-hero">
        <img
          src={destination.image}
          alt={`${destination.name}, ${destination.country}`}
        />
        <div>
          <span>
            <MapPin size={16} />
            {destination.country}
          </span>
          <h1>{destination.name}</h1>
          <p>{destination.tagline}</p>
        </div>
        <button
          className="save-button"
          aria-label={`Save ${destination.name}`}
          onClick={() => toggle(destination.id)}
        >
          <Heart
            size={21}
            fill={saved.includes(destination.id) ? "currentColor" : "none"}
          />
        </button>
      </div>
      <div className="detail-grid">
        <article>
          <span className="eyebrow">GET TO KNOW THE PLACE</span>
          <h2>A different kind of everyday.</h2>
          <p className="lead">{destination.description}</p>
          <div className="destination-tags my-6">
            {destination.tags.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <h3>A few things to make time for</h3>
          <div className="highlight-list">
            {destination.highlights.map((h) => (
              <div key={h}>
                <Check size={17} />
                <span>{h}</span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${h} ${destination.name}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Look up ${h}`}
                >
                  <ExternalLink size={16} />
                </a>
              </div>
            ))}
          </div>
          <p className="fine-print">
            Highlights are suggestions, not confirmed availability. Check
            accessibility, entry rules and opening times directly.
          </p>
          <a
            href={destination.source}
            target="_blank"
            rel="noreferrer"
            className="text-link"
          >
            Explore the official tourism guide <ExternalLink size={15} />
          </a>
        </article>
        <aside className="detail-planning-card">
          <h3>Make it your next chapter.</h3>
          <div>
            <CalendarDays size={20} />
            <span>
              <strong>Suggested travel months</strong>
              {destination.bestMonths
                .map((m) =>
                  new Date(2026, m - 1, 1).toLocaleDateString("en", {
                    month: "short",
                  }),
                )
                .join(" · ")}
            </span>
          </div>
          <div>
            <Wallet size={20} />
            <span>
              <strong>Indicative daily budget</strong>From ₹
              {destination.dailyBudgetInr.toLocaleString()} per person
            </span>
          </div>
          <p className="fine-print">
            Editorial estimate for inspiration. Your costs depend on dates,
            style and current provider prices.
          </p>
          <Button asChild>
            <Link
              to={`/plan?destination=${encodeURIComponent(destination.name)}`}
            >
              <Sparkles size={17} />
              Plan a trip to {destination.name}
            </Link>
          </Button>
        </aside>
      </div>
    </div>
  );
}
