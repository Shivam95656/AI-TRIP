import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  Sparkles,
  Search,
  MapPin,
  CalendarDays,
  Compass,
  Wallet,
  Users,
  Check,
  Plus,
  Minus,
  Leaf,
  Map,
} from "lucide-react";
import { Button } from "@tripai/ui";
import { destinations } from "@tripai/shared";
import { DestinationCard } from "../components/DestinationCard";
const faqs = [
  [
    "What does TripAI help me plan?",
    "Build a day-by-day itinerary around your dates, budget and interests. Edit your activities, keep track of expenses and bring your travel companions into the plan.",
  ],
  [
    "Are prices and bookings live?",
    "Costs are planning estimates. TripAI links to external travel providers for bookings; availability and final prices must be checked directly. Live weather and location services are shown only when configured and available.",
  ],
  [
    "Can I change an AI-generated itinerary?",
    "Absolutely. Move activities, add your own discoveries, change times and review previous versions. Assistant suggestions stay proposals until you explicitly confirm them.",
  ],
  [
    "What happens in demo mode?",
    "The demo gives you an isolated local workspace with deterministic sample itineraries. It makes no live AI or booking claims. Real accounts and collaboration require Supabase configuration.",
  ],
  [
    "Is my travel information private?",
    "Private trips are scoped to your account and approved collaborators. Public itinerary links are optional, expire after seven days and can be revoked. Documents and private activity notes are excluded from public shares.",
  ],
];
export default function Landing() {
  const [search, setSearch] = useState(""),
    [faq, setFaq] = useState<number | null>(0);
  const navigate = useNavigate(),
    reduced = useReducedMotion();
  return (
    <>
      <section className="hero container">
        <div
          className="hero-image"
          role="img"
          aria-label="Temple gardens by a lake in Bali"
        />
        <div className="hero-shade" />
        <motion.div
          className="hero-copy"
          initial={reduced ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div className="hero-eyebrow">
            <span className="eyebrow-line" /> BIG IDEAS. BEAUTIFUL JOURNEYS.
          </div>
          <h1>
            The world is waiting.
            <br />
            Make it <em>your kind</em>
            <br />
            of adventure.
          </h1>
          <p>
            Thoughtful itineraries. Hidden little gems.
            <br />
            An intelligent travel companion, every step of the way.
          </p>
          <Button className="hero-cta" asChild>
            <Link to="/plan">
              <Sparkles size={18} />
              Create my trip
            </Link>
          </Button>
          <div className="hero-small">
            <Check size={14} /> Your pace. Your budget. Your possibilities.
          </div>
        </motion.div>
        <div className="hero-location">
          <MapPin size={16} />
          <div>
            <strong>Somewhere worth slowing down.</strong>
            <span>Bali · Indonesia</span>
          </div>
        </div>
        <form
          className="hero-search"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(`/discover?q=${encodeURIComponent(search)}`);
          }}
        >
          <label className="hero-search-destination">
            <MapPin size={22} />
            <span>
              <strong>WHERE TO?</strong>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="A place you’ve been dreaming of"
                aria-label="Search destinations"
              />
            </span>
          </label>
          <div className="search-divider" />
          <div className="hero-search-note">
            <CalendarDays size={22} />
            <span>
              <strong>WHENEVER YOU’RE READY</strong>
              <small>Find inspiration for your next escape</small>
            </span>
          </div>
          <Button type="submit">
            <Search size={18} />
            Let’s explore
          </Button>
        </form>
      </section>
      <section className="intro-strip container">
        <span>
          <Sparkles size={18} />
          Plans that feel personal
        </span>
        <span>
          <Wallet size={18} />A budget you can keep track of
        </span>
        <span>
          <Users size={18} />
          Better together
        </span>
        <span>
          <Leaf size={18} />
          Space for the unexpected
        </span>
      </section>
      <section className="section container">
        <div className="section-heading">
          <div>
            <span className="eyebrow">A LITTLE INSPIRATION</span>
            <h2>Where will curiosity take you?</h2>
            <p>From familiar favourites to somewhere wonderfully new.</p>
          </div>
          <Link className="text-link" to="/discover">
            Explore all destinations <Compass size={17} />
          </Link>
        </div>
        <div className="destination-grid">
          {[
            destinations[0],
            destinations[1],
            destinations[2],
            destinations[3],
          ].map((d) => (
            <DestinationCard destination={d} key={d.id} />
          ))}
        </div>
      </section>
      <section id="how-it-works" className="how-section">
        <div className="container how-inner">
          <div className="how-intro">
            <span className="eyebrow">THE JOY IS IN THE JOURNEY</span>
            <h2>
              Less figuring it out.
              <br />
              More <em>being there.</em>
            </h2>
            <p>Start with a daydream. We’ll help with the details.</p>
            <Button asChild>
              <Link to="/plan">
                Let’s plan something <Sparkles size={16} />
              </Link>
            </Button>
          </div>
          <div className="how-steps">
            <article>
              <div className="feature-icon">
                <Compass />
              </div>
              <div>
                <h3>Tell us what moves you</h3>
                <p>
                  A place, a pace, a few favourite things. Your trip begins with
                  you.
                </p>
              </div>
            </article>
            <article>
              <div className="feature-icon">
                <Sparkles />
              </div>
              <div>
                <h3>Watch your journey take shape</h3>
                <p>
                  Get a day-by-day plan with thoughtful stops and estimated
                  costs.
                </p>
              </div>
            </article>
            <article>
              <div className="feature-icon">
                <Map />
              </div>
              <div>
                <h3>Make it your own, together</h3>
                <p>
                  Move things around, invite your people and leave room for a
                  detour.
                </p>
              </div>
            </article>
          </div>
        </div>
      </section>
      <section className="section container">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FOLLOW YOUR FEELING</span>
            <h2>There’s more than one way to get away.</h2>
          </div>
        </div>
        <div className="category-grid">
          {[
            {
              name: "A little adventure",
              tag: "Adventure",
              image: destinations[6].image,
            },
            {
              name: "Culture, up close",
              tag: "Culture",
              image: destinations[2].image,
            },
            {
              name: "Life by the water",
              tag: "Beaches",
              image: destinations[3].image,
            },
          ].map((c) => (
            <Link
              to={`/discover?interest=${c.tag}`}
              className="category-card"
              key={c.tag}
            >
              <img src={c.image} alt="" loading="lazy" />
              <div>
                <span>{c.tag.toUpperCase()}</span>
                <h3>{c.name}</h3>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <section id="faq" className="section container faq-section">
        <div>
          <span className="eyebrow">BEFORE YOU SET OFF</span>
          <h2>
            A few good
            <br />
            questions.
          </h2>
          <p>Curiosity is always a good place to start.</p>
          <Link to="/contact" className="text-link">
            Get in touch
          </Link>
        </div>
        <div className="faq-list">
          {faqs.map(([question, answer], i) => (
            <article key={question}>
              <button
                onClick={() => setFaq(faq === i ? null : i)}
                aria-expanded={faq === i}
                aria-controls={`faq-${i}`}
              >
                <span>{question}</span>
                {faq === i ? <Minus size={18} /> : <Plus size={18} />}
              </button>
              {faq === i && <p id={`faq-${i}`}>{answer}</p>}
            </article>
          ))}
        </div>
      </section>
      <section className="container closing-banner">
        <div>
          <span className="eyebrow">YOUR NEXT CHAPTER</span>
          <h2>Somewhere wonderful is calling.</h2>
          <p>You bring the curiosity. We’ll bring a little clarity.</p>
        </div>
        <Button asChild>
          <Link to="/plan">
            <Sparkles size={17} />
            Start my adventure
          </Link>
        </Button>
      </section>
    </>
  );
}
