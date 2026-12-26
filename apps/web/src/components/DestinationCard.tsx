import { Link } from "react-router-dom";
import { Heart, MapPin } from "lucide-react";
import type { Destination } from "@tripai/shared";
import { useSaved } from "../lib/hooks";
export function DestinationCard({
  destination,
  compact = false,
}: {
  destination: Destination;
  compact?: boolean;
}) {
  const { saved, toggle, pending } = useSaved();
  return (
    <article className={`destination-card ${compact ? "compact" : ""}`}>
      <Link to={`/discover/${destination.id}`} className="destination-image">
        <img
          src={destination.image}
          alt={`${destination.name}, ${destination.country}`}
          loading="lazy"
        />
        <span className="destination-tag">{destination.tags[0]}</span>
      </Link>
      <button
        className={`save-button ${saved.includes(destination.id) ? "saved" : ""}`}
        aria-label={`${saved.includes(destination.id) ? "Unsave" : "Save"} ${destination.name}`}
        aria-pressed={saved.includes(destination.id)}
        disabled={pending}
        onClick={() => toggle(destination.id)}
      >
        <Heart
          size={18}
          fill={saved.includes(destination.id) ? "currentColor" : "none"}
        />
      </button>
      <div className="destination-card-body">
        <div className="destination-title">
          <Link to={`/discover/${destination.id}`}>
            <h3>{destination.name}</h3>
          </Link>
          <span className="country">
            <MapPin size={13} />
            {destination.country}
          </span>
        </div>
        <p>{destination.tagline}</p>
        <div className="destination-tags">
          {destination.tags.slice(1, 3).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      </div>
    </article>
  );
}
