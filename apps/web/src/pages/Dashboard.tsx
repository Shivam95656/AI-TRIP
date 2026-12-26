import { useCatalog } from "../lib/hooks";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  MapPin,
  Plus,
  Sparkles,
  Compass,
  Heart,
  Wallet,
  Map,
  Clock,
  Search,
} from "lucide-react";
import { Button, EmptyState, Skeleton } from "@tripai/ui";
import {
  destinations,
  formatMoney,
  type Destination,
  type Trip,
  type GenerationJob,
} from "@tripai/shared";
import { useMe, useTrips, useSaved, useConfig, errorToast } from "../lib/hooks";
import { post, api } from "../lib/api";
import { DestinationCard } from "../components/DestinationCard";
export function TripCard({ trip }: { trip: Trip }) {
  const destination = destinations.find(
    (d) =>
      trip.plan.destinations.includes(d.id) ||
      trip.plan.destinations.includes(d.name),
  );
  return (
    <Link to={`/app/trips/${trip.id}`} className="trip-card">
      <div className="trip-card-image">
        <img
          src={destination?.image || destinations[0].image}
          alt=""
          loading="lazy"
        />
        <span className={`status-badge status-${trip.status}`}>
          {trip.status === "draft" ? "Draft" : trip.status}
        </span>
      </div>
      <div className="trip-card-body">
        <h3>{trip.title}</h3>
        <p>
          <MapPin size={14} />
          {trip.plan.destinations.join(" · ")}
        </p>
        <div className="trip-card-meta">
          <span>
            <CalendarDays size={14} />
            {new Date(`${trip.plan.startDate}T12:00:00`).toLocaleDateString(
              "en",
              { day: "numeric", month: "short" },
            )}{" "}
            –{" "}
            {new Date(`${trip.plan.endDate}T12:00:00`).toLocaleDateString(
              "en",
              { day: "numeric", month: "short" },
            )}
          </span>
          <span>{formatMoney(trip.plan.budgetMinor, trip.plan.currency)}</span>
        </div>
      </div>
    </Link>
  );
}
export default function Dashboard() {
  const me = useMe(),
    trips = useTrips(),
    { saved } = useSaved(),
    { data: config } = useConfig(),
    navigate = useNavigate(),
    client = useQueryClient();
  const [loading, setLoading] = useState(false);
  const picks = useQuery({
    queryKey: ["recommendations", "dashboard"],
    queryFn: () => api<Destination[]>("/recommendations"),
  });
  const upcoming = (trips.data || []).filter(
    (t) =>
      t.plan.endDate >= new Date().toISOString().slice(0, 10) &&
      t.status !== "completed",
  );
  const next = [...upcoming].sort((a, b) =>
    a.plan.startDate.localeCompare(b.plan.startDate),
  )[0];
  const countdown = next
    ? Math.max(
        0,
        Math.ceil((Date.parse(next.plan.startDate) - Date.now()) / 86400000),
      )
    : null;
  async function sample() {
    setLoading(true);
    try {
      const start = new Date(Date.now() + 30 * 86400000)
          .toISOString()
          .slice(0, 10),
        end = new Date(Date.now() + 33 * 86400000).toISOString().slice(0, 10);
      const trip = await post<Trip>("/trips", {
        title: "A little escape to Bali",
        plan: {
          origin: "Mumbai",
          destinations: ["Bali"],
          startDate: start,
          endDate: end,
          travellers: 2,
          budgetMinor: 6000000,
          currency: "INR",
          transport: ["Public transport"],
          accommodation: "Boutique hotel",
          food: ["Local cuisine"],
          interests: ["Nature", "Culture"],
          travelType: "couple",
          accessibility: "",
          instructions: "A relaxed pace with plenty of time outdoors.",
        },
      });
      const job = await post<GenerationJob>(
        `/trips/${trip.id}/generate`,
        {},
        { "Idempotency-Key": crypto.randomUUID() },
      );
      for (let i = 0; i < 30; i++) {
        const state = await api<GenerationJob>(`/jobs/${job.id}`);
        if (state.status === "completed" || state.status === "failed") break;
        await new Promise((r) => setTimeout(r, 200));
      }
      await client.invalidateQueries({ queryKey: ["trips"] });
      navigate(`/app/trips/${trip.id}`);
    } catch (e) {
      errorToast(e);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">A WORLD OF POSSIBILITIES</span>
          <h1>
            Hello, {me.data?.user.name.split(" ")[0] || "Explorer"}{" "}
            <span className="greeting-sun">☀</span>
          </h1>
          <p>Let’s make a little room for your next adventure.</p>
        </div>
        <Button asChild>
          <Link to="/plan">
            <Plus size={18} />
            Plan a new trip
          </Link>
        </Button>
      </div>
      <div className="dashboard-hero">
        <div>
          <span className="light-eyebrow">
            <Sparkles size={14} /> A LITTLE INSPIRATION, JUST FOR YOU
          </span>
          <h2>
            Your next chapter
            <br />
            starts <em>somewhere new.</em>
          </h2>
          <p>
            Find a place that feels like a possibility.
            <br />
            We’ll help you turn it into a plan.
          </p>
          <Button asChild variant="secondary">
            <Link to="/discover">
              Find my next escape <Compass size={17} />
            </Link>
          </Button>
        </div>
        <span className="dashboard-hero-caption">
          <MapPin size={13} />
          The Swiss Alps
        </span>
      </div>
      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-icon">
            <Map size={21} />
          </span>
          <div>
            <span>Upcoming adventures</span>
            <strong>{upcoming.length.toString().padStart(2, "0")}</strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon peach">
            <Heart size={21} />
          </span>
          <div>
            <span>Places on your wishlist</span>
            <strong>{saved.length.toString().padStart(2, "0")}</strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon lilac">
            <Clock size={21} />
          </span>
          <div>
            <span>{next ? "Until your next trip" : "Your next departure"}</span>
            <strong>
              {countdown === null ? "Wide open" : `${countdown} days`}
            </strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon sand">
            <Wallet size={21} />
          </span>
          <div>
            <span>Next trip’s planned budget</span>
            <strong>
              {next
                ? formatMoney(next.plan.budgetMinor, next.plan.currency)
                : "Your call"}
            </strong>
          </div>
        </div>
      </div>
      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <h2>Your journeys</h2>
            <p>The best plans are the ones you make your own.</p>
          </div>
          <Link className="text-link" to="/app/trips">
            View all trips
          </Link>
        </div>
        {trips.isPending ? (
          <div className="trip-grid">
            {[1, 2, 3].map((x) => (
              <Skeleton className="h-64" key={x} />
            ))}
          </div>
        ) : trips.isError ? (
          <EmptyState
            title="Your trips need a moment"
            action={
              <Button onClick={() => void trips.refetch()}>Try again</Button>
            }
          >
            {trips.error.message}
          </EmptyState>
        ) : trips.data?.length ? (
          <div className="trip-grid">
            {trips.data.slice(0, 3).map((t) => (
              <TripCard trip={t} key={t.id} />
            ))}
          </div>
        ) : (
          <div className="first-trip-card">
            <div className="empty-illustration">
              <Map size={55} strokeWidth={1} />
              <span>
                <Sparkles size={22} />
              </span>
            </div>
            <div>
              <h3>A blank page. A world of possibilities.</h3>
              <p>
                Your journeys will live here. Start with somewhere you’ve always
                wanted to go.
              </p>
            </div>
            {config?.demo ? (
              <Button variant="secondary" onClick={sample} disabled={loading}>
                {loading ? "Preparing your sample…" : "Try a sample Bali trip"}
                <Sparkles size={16} />
              </Button>
            ) : (
              <Button asChild>
                <Link to="/plan">Plan your first trip</Link>
              </Button>
            )}
          </div>
        )}
      </section>
      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FOR YOUR NEXT “WHAT IF”</span>
            <h2>A few places to fall in love with</h2>
          </div>
          <Link className="text-link" to="/discover">
            Keep exploring <Compass size={16} />
          </Link>
        </div>
        <div className="destination-grid">
          {(picks.data || []).slice(0, 4).map((d) => (
            <DestinationCard destination={d} key={d.id} compact />
          ))}
        </div>
      </section>
    </>
  );
}
export function TripList() {
  const trips = useTrips();
  const [filter, setFilter] = useState("all"),
    [search, setSearch] = useState("");
  const filtered =
    trips.data?.filter(
      (t) =>
        (filter === "all" || t.status === filter) &&
        t.title.toLowerCase().includes(search.toLowerCase()),
    ) || [];
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR TRAVEL JOURNAL</span>
          <h1>Every journey, in one place.</h1>
          <p>Big adventures, little escapes and ideas still taking shape.</p>
        </div>
        <Button asChild>
          <Link to="/plan">
            <Plus size={17} />
            New trip
          </Link>
        </Button>
      </div>
      <div className="filter-bar">
        <div className="tab-list">
          {["all", "draft", "planned", "active", "completed"].map((f) => (
            <button
              className={f === filter ? "active" : ""}
              onClick={() => setFilter(f)}
              key={f}
            >
              {f === "all" ? "All trips" : f}
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={17} />
          <input
            placeholder="Find a trip"
            aria-label="Find a trip"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {trips.isPending ? (
        <Skeleton className="h-64" />
      ) : trips.isError ? (
        <EmptyState
          title="Couldn’t load your trips"
          action={<Button onClick={() => void trips.refetch()}>Retry</Button>}
        >
          {trips.error.message}
        </EmptyState>
      ) : filtered.length ? (
        <div className="trip-grid">
          {filtered.map((t) => (
            <TripCard trip={t} key={t.id} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Map size={38} />}
          title="A little space for something new"
          action={
            <Button asChild>
              <Link to="/plan">Plan a trip</Link>
            </Button>
          }
        >
          No journeys match this view yet.
        </EmptyState>
      )}
    </>
  );
}
export function SavedPlaces() {
  const { data: destinations = [] } = useCatalog();
  const { saved } = useSaved();
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">SOMEDAY STARTS HERE</span>
          <h1>Places on your mind.</h1>
          <p>Keep a little collection of places you’d love to see.</p>
        </div>
        <Button asChild variant="secondary">
          <Link to="/discover">Explore more</Link>
        </Button>
      </div>
      {saved.length ? (
        <div className="destination-grid">
          {destinations
            .filter((d) => saved.includes(d.id))
            .map((d) => (
              <DestinationCard destination={d} key={d.id} />
            ))}
        </div>
      ) : (
        <EmptyState
          icon={<Heart size={38} />}
          title="Save a little inspiration"
          action={
            <Button asChild>
              <Link to="/discover">Find your next destination</Link>
            </Button>
          }
        >
          Tap the heart on a destination to keep it here for later.
        </EmptyState>
      )}
    </>
  );
}
