import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { LocateFixed, MapPin, Compass, ExternalLink } from "lucide-react";
import type { Activity, Coordinates } from "@tripai/shared";
import { Button } from "@tripai/ui";
import { api } from "../lib/api";
import { errorToast } from "../lib/hooks";
export default function TripMap({
  activities,
  center,
  onSelect,
  activeId,
}: {
  activities: Activity[];
  center: Coordinates;
  onSelect?: (id: string) => void;
  activeId?: string;
}) {
  const node = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    [nearbyLoading, setNearbyLoading] = useState(false),
    [tileState, setTileState] = useState<"loading" | "ready" | "unavailable">(
      "loading",
    );
  const select = useRef(onSelect);
  select.current = onSelect;
  useEffect(() => {
    if (!node.current) return;
    const instance = L.map(node.current, { scrollWheelZoom: false }).setView(
      [center.lat, center.lng],
      12,
    );
    map.current = instance;
    setTileState("loading");
    const tileTimeout = setTimeout(
      () =>
        setTileState((state) => (state === "loading" ? "unavailable" : state)),
      12000,
    );
    L.tileLayer(
      import.meta.env.VITE_MAP_TILE_URL ||
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution:
          import.meta.env.VITE_MAP_ATTRIBUTION ||
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
        detectRetina: false,
      },
    )
      .on("tileload", () => setTileState("ready"))
      .on("tileerror", () => setTileState("unavailable"))
      .addTo(instance);
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(node.current);
    return () => {
      clearTimeout(tileTimeout);
      observer.disconnect();
      instance.remove();
      map.current = null;
    };
  }, [center.lat, center.lng]);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const group = L.markerClusterGroup({
      maxClusterRadius: 35,
      showCoverageOnHover: false,
    });
    const points: L.LatLngExpression[] = [];
    activities.forEach((a, i) => {
      if (!a.coordinates) return;
      const latLng: L.LatLngExpression = [a.coordinates.lat, a.coordinates.lng];
      points.push(latLng);
      const marker = L.marker(latLng, {
        icon: L.divIcon({
          className: "",
          html: `<div class="map-pin" style="${activeId === a.id ? "background:#d29950;transform:scale(1.2)" : ""}">${i + 1}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      });
      const popup = document.createElement("div");
      popup.className = "map-popup";
      const title = document.createElement("strong");
      title.textContent = a.title;
      popup.append(title);
      const link = document.createElement("a");
      link.href = `https://www.google.com/maps/dir/?api=1&destination=${a.coordinates.lat},${a.coordinates.lng}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Get directions";
      popup.append(link);
      marker.bindPopup(popup);
      marker.on("click", () => select.current?.(a.id));
      group.addLayer(marker);
    });
    instance.addLayer(group);
    let line: L.Polyline | undefined;
    if (points.length > 1) {
      line = L.polyline(points, {
        color: "#24775b",
        weight: 3,
        dashArray: "7 8",
        opacity: 0.75,
      }).addTo(instance);
      instance.fitBounds(line.getBounds(), { padding: [35, 35], maxZoom: 14 });
    } else if (points.length === 1) instance.setView(points[0], 13);
    return () => {
      instance.removeLayer(group);
      line?.remove();
    };
  }, [activities, activeId, center]);
  function locate() {
    if (!navigator.geolocation)
      return errorToast(new Error("Location is unavailable in this browser."));
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point: [number, number] = [
          position.coords.latitude,
          position.coords.longitude,
        ];
        map.current?.setView(point, 13);
        L.circleMarker(point, {
          radius: 8,
          color: "#fff",
          weight: 3,
          fillColor: "#3774d9",
          fillOpacity: 1,
        })
          .bindTooltip("Your current location")
          .addTo(map.current!);
      },
      () =>
        errorToast(
          new Error(
            "Location permission was denied or your position could not be found.",
          ),
        ),
      { timeout: 12000 },
    );
  }
  async function nearby() {
    setNearbyLoading(true);
    try {
      const data = await api<{
        available: boolean;
        reason?: string;
        results: { name: string; coordinates: Coordinates }[];
      }>(`/nearby?lat=${center.lat}&lng=${center.lng}`);
      if (!data.available) throw new Error(data.reason);
      const instance = map.current;
      if (instance)
        for (const result of data.results) {
          const label = document.createElement("span");
          label.textContent = result.name;
          L.circleMarker([result.coordinates.lat, result.coordinates.lng], {
            radius: 5,
            color: "#d69a4b",
          })
            .bindPopup(label)
            .addTo(instance);
        }
    } catch (error) {
      errorToast(error);
    } finally {
      setNearbyLoading(false);
    }
  }
  return (
    <section className="panel map-panel">
      <div className="panel-heading">
        <h3>A sense of place</h3>
        <MapPin size={18} />
      </div>
      <div
        ref={node}
        className="map-canvas"
        aria-label="Interactive itinerary map"
      />
      {tileState !== "ready" && (
        <p className="map-note" role="status">
          {tileState === "loading"
            ? "Loading the map…"
            : "Map tiles are unavailable. Your itinerary is saved; use Open map to navigate externally."}
        </p>
      )}
      <div className="map-tools">
        <Button variant="ghost" size="sm" onClick={locate}>
          <LocateFixed size={14} />
          My location
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void nearby()}
          disabled={nearbyLoading}
        >
          <Compass size={14} />
          {nearbyLoading ? "Searching…" : "Nearby places"}
        </Button>
        <Button asChild variant="ghost" size="sm">
          <a
            href={`https://www.openstreetmap.org/?mlat=${center.lat}&mlon=${center.lng}#map=12/${center.lat}/${center.lng}`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={13} />
            Open map
          </a>
        </Button>
      </div>
      <p className="map-note">
        {activities.some((a) => a.coordinates)
          ? "Dashed lines are straight-line guides, not road routes. Open an activity marker for navigation."
          : "Showing an approximate destination centre. Add sourced locations in the activity editor to see your stops."}{" "}
        Map data © OpenStreetMap contributors.
      </p>
    </section>
  );
}
