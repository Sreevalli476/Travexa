
import { useEffect, useMemo, useState } from "react";

type Trip = {
  id: number;
  destination: string;
  startDate: string;
  endDate: string;
  budget: number;
  travelers: number;
};

type Place = {
  id: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  address?: string;
  description?: string;
  openingHours?: string | null;
  image?: string | null;
  mapsUrl?: string;
  directionsUrl?: string;
};

type ApiResponse = {
  destination: string;
  places?: Place[];
  accommodations?: Place[];
  results?: Place[];
  notice?: string;
};

type ItineraryStop = {
  place: Place;
  period: "Morning" | "Afternoon" | "Evening";
};

type ItineraryDay = {
  day: number;
  date: string;
  stops: ItineraryStop[];
};

type Props = {
  trip: Trip;
  onClose: () => void;
};

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const STORAGE_KEY = "TRAVEXA_itineraries";

function getDateRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const current = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);

  while (current <= last && dates.length < 30) {
    dates.push(
      `${current.getFullYear()}-${String(
        current.getMonth() + 1
      ).padStart(2, "0")}-${String(current.getDate()).padStart(2, "0")}`
    );
    current.setDate(current.getDate() + 1);
  }

  return dates;
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function isAccommodation(place: Place) {
  return place.category.toLowerCase().includes("accommodation");
}

function buildItinerary(
  places: Place[],
  dates: string[]
): ItineraryDay[] {
  const attractions = places.filter((place) => !isAccommodation(place));

  const periods: ItineraryStop["period"][] = [
    "Morning",
    "Afternoon",
    "Evening",
  ];

  return dates.map((date, index) => {
    const dayPlaces = attractions.slice(index * 3, index * 3 + 3);

    return {
      day: index + 1,
      date,
      stops: dayPlaces.map((place, stopIndex) => ({
        place,
        period: periods[stopIndex],
      })),
    };
  });
}

export default function TripItinerary({ trip, onClose }: Props) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const dates = useMemo(
    () => getDateRange(trip.startDate, trip.endDate),
    [trip.startDate, trip.endDate]
  );

  const itinerary = useMemo(
    () => buildItinerary(places, dates),
    [places, dates]
  );

  const accommodations = useMemo(
    () => places.filter(isAccommodation),
    [places]
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadPlaces() {
      setLoading(true);
      setError("");

      try {
        const params = new URLSearchParams({
          destination: trip.destination,
          type: "all",
          radius: "20000",
        });

        const response = await fetch(
          `${API_BASE}/api/travel/places?${params.toString()}`,
          { signal: controller.signal }
        );

        const result: ApiResponse = await response.json();

        if (!response.ok) {
          throw new Error(
            (result as { message?: string }).message ||
              "Could not load live places."
          );
        }

        const combined = Array.isArray(result.results)
          ? result.results
          : [
              ...(result.places || []),
              ...(result.accommodations || []),
            ];

        const unique = new Map<string, Place>();

        for (const place of combined) {
          if (
            place &&
            place.id &&
            place.name &&
            Number.isFinite(place.latitude) &&
            Number.isFinite(place.longitude)
          ) {
            unique.set(place.id, place);
          }
        }

        setPlaces(Array.from(unique.values()));
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load places for this itinerary."
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadPlaces();

    return () => controller.abort();
  }, [trip.destination]);

  function saveItinerary() {
    try {
      const existing = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "{}"
      ) as Record<string, unknown>;

      existing[String(trip.id)] = {
        trip,
        itinerary,
        accommodations,
        generatedAt: new Date().toISOString(),
      };

      localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
      setSaved(true);
    } catch {
      setError("Could not save the itinerary in this browser.");
    }
  }

  function openDirections(place: Place) {
    const url =
      place.directionsUrl ||
      `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;

    window.open(url, "_blank", "noopener,noreferrer");
  }

  const totalAttractions = itinerary.reduce(
    (sum, day) => sum + day.stops.length,
    0
  );

  return (
    <div className="ti-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="ti-panel" role="dialog" aria-modal="true">
        <style>{`
          .ti-backdrop {
            position: fixed;
            inset: 0;
            z-index: 1000;
            background: rgba(10,30,22,.65);
            display: grid;
            place-items: center;
            padding: 18px;
          }
          .ti-panel {
            width: min(900px, 100%);
            max-height: 92vh;
            overflow-y: auto;
            background: #f7f9f6;
            color: #24342d;
            border-radius: 17px;
            padding: 25px;
            font-family: 'DM Sans', Arial, sans-serif;
          }
          .ti-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 15px;
          }
          .ti-header h2 { margin: 0 0 7px; font-size: 24px; }
          .ti-muted { color: #78877d; font-size: 12px; line-height: 1.6; }
          .ti-close {
            border: 0; background: transparent; font-size: 27px;
            color: #64756a; cursor: pointer;
          }
          .ti-summary {
            display: grid; grid-template-columns: repeat(3,1fr);
            gap: 10px; margin: 20px 0;
          }
          .ti-summary div {
            background: white; border: 1px solid #e4ebe5;
            border-radius: 11px; padding: 15px;
          }
          .ti-summary strong { display: block; color: #17513d; font-size: 20px; }
          .ti-summary span { color: #849087; font-size: 11px; }
          .ti-day {
            background: white; border: 1px solid #e4ebe5;
            border-radius: 13px; padding: 18px; margin: 14px 0;
          }
          .ti-day h3 { margin: 0 0 15px; font-size: 17px; }
          .ti-stop {
            border-left: 3px solid #347a57;
            padding: 2px 0 13px 13px; margin: 0 0 8px 5px;
          }
          .ti-period {
            color: #347a57; font-size: 10px; font-weight: 800;
            text-transform: uppercase; letter-spacing: 1px;
          }
          .ti-stop h4 { margin: 5px 0; font-size: 14px; }
          .ti-stop p { margin: 4px 0; color: #78877d; font-size: 12px; line-height: 1.6; }
          .ti-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
          .ti-actions button, .ti-actions a {
            display: inline-block; border: 1px solid #dce5dd;
            border-radius: 8px; padding: 8px 11px;
            color: #28523f; background: white; text-decoration: none;
            font-size: 11px; cursor: pointer;
          }
          .ti-section {
            background: white; border: 1px solid #e4ebe5;
            border-radius: 13px; padding: 18px; margin-top: 16px;
          }
          .ti-section h3 { margin: 0 0 12px; }
          .ti-accommodation {
            padding: 12px 0; border-bottom: 1px solid #edf0ec;
          }
          .ti-accommodation:last-child { border: 0; }
          .ti-accommodation strong { font-size: 13px; }
          .ti-footer { display:flex; gap:10px; flex-wrap:wrap; margin-top:20px; }
          .ti-primary {
            border:0; border-radius:9px; padding:12px 17px;
            color:white; background:#17513d; font-weight:700; cursor:pointer;
          }
          .ti-secondary {
            border:1px solid #dce5dd; border-radius:9px;
            padding:12px 17px; background:white; color:#28523f; cursor:pointer;
          }
          .ti-notice {
            padding:12px; background:#eef4ee; border-radius:9px;
            color:#55715d; font-size:11px; line-height:1.7; margin-top:15px;
          }
          .ti-error {
            background:#fff2f0; color:#a83e36; border-radius:9px;
            padding:13px; font-size:12px;
          }
          @media(max-width:600px) {
            .ti-panel { padding:17px; }
            .ti-summary { grid-template-columns:1fr; }
          }
        `}</style>

        <div className="ti-header">
          <div>
            <h2>✈ Your travel itinerary</h2>
            <div className="ti-muted">
              {trip.destination} · {formatDate(trip.startDate)} –{" "}
              {formatDate(trip.endDate)}
            </div>
          </div>
          <button className="ti-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="ti-summary">
          <div>
            <strong>{dates.length}</strong>
            <span>Travel days</span>
          </div>
          <div>
            <strong>{totalAttractions}</strong>
            <span>Mapped attractions in plan</span>
          </div>
          <div>
            <strong>{accommodations.length}</strong>
            <span>Accommodation listings</span>
          </div>
        </div>

        {loading && (
          <p className="ti-muted">
            Finding real attractions near {trip.destination}...
          </p>
        )}

        {error && <div className="ti-error">{error}</div>}

        {!loading && !error && (
          <>
            {itinerary.map((day) => (
              <article className="ti-day" key={day.date}>
                <h3>
                  Day {day.day} — {formatDate(day.date)}
                </h3>

                {day.stops.length > 0 ? (
                  day.stops.map((stop) => (
                    <div className="ti-stop" key={stop.place.id}>
                      <div className="ti-period">{stop.period}</div>
                      <h4>{stop.place.name}</h4>
                      <p>{stop.place.category}</p>
                      <p>
                        {stop.place.address ||
                          "Address not listed in OpenStreetMap"}
                      </p>
                      {stop.place.description && (
                        <p>{stop.place.description}</p>
                      )}
                      {stop.place.openingHours && (
                        <p>Listed hours: {stop.place.openingHours}</p>
                      )}
                      <div className="ti-actions">
                        <button onClick={() => openDirections(stop.place)}>
                          Get directions
                        </button>
                        {stop.place.mapsUrl && (
                          <a
                            href={stop.place.mapsUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View map listing
                          </a>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="ti-muted">
                    No additional mapped attractions were returned for this
                    day. Explore the destination map to add places manually.
                  </p>
                )}
              </article>
            ))}

            <section className="ti-section">
              <h3>🏨 Accommodation options</h3>
              {accommodations.length > 0 ? (
                accommodations.map((place) => (
                  <div className="ti-accommodation" key={place.id}>
                    <strong>{place.name}</strong>
                    <p className="ti-muted">
                      {place.address || "Address not listed"}
                    </p>
                    <div className="ti-actions">
                      <button onClick={() => openDirections(place)}>
                        Directions
                      </button>
                      {place.mapsUrl && (
                        <a
                          href={place.mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View listing
                        </a>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <p className="ti-muted">
                  No accommodation listings were found in the mapped results.
                </p>
              )}
            </section>

            <div className="ti-notice">
              This itinerary is assembled from live OpenStreetMap listings.
              It distributes available attractions across your travel dates;
              it does not verify opening hours, travel time, ticket prices,
              hotel room availability or booking prices. The order is a
              suggested schedule, not an optimized route.
              <br />
              Trip budget: ₹{trip.budget.toLocaleString("en-IN")} ·{" "}
              {trip.travelers} traveller(s).
            </div>

            <div className="ti-footer">
              <button className="ti-primary" onClick={saveItinerary}>
                Save itinerary
              </button>
              <button className="ti-secondary" onClick={onClose}>
                Close
              </button>
              {saved && (
                <span className="ti-muted">
                  Itinerary saved in this browser.
                </span>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
