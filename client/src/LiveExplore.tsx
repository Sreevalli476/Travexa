
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type TravelPlace = {
  id: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  address?: string;
  description?: string;
  openingHours?: string | null;
  website?: string | null;
  phone?: string | null;
  image?: string | null;
  stars?: string | number | null;
  mapsUrl?: string;
  directionsUrl?: string;
  bookingUrl?: string;
  dataSource?: string;
};

type PlacesResponse = {
  destination: string;
  center: {
    latitude: number;
    longitude: number;
  };
  radiusMeters: number;
  total: number;
  places: TravelPlace[];
  accommodations: TravelPlace[];
  results: TravelPlace[];
  source: string;
  notice?: string;
};

type WikimediaPhoto = {
  url: string;
  sourceUrl: string;
  title: string;
  artist: string;
  license: string;
};

type FilterType = "all" | "places" | "accommodation";

type LiveExploreProps = {
  onPlanTrip: (destination: string) => void;
};

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const defaultIcon = L.icon({
  iconUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const selectedIcon = L.icon({
  iconUrl:
    "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png",
  shadowUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

L.Marker.prototype.options.icon = defaultIcon;

function cleanText(value?: string): string {
  if (!value) return "";

  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/* -------------------------------------------------------
   MAP
------------------------------------------------------- */

function TravelMap({
  center,
  places,
  selectedPlace,
}: {
  center: [number, number];
  places: TravelPlace[];
  selectedPlace: TravelPlace | null;
}) {
  const map = useMap();

  useEffect(() => {
    map.invalidateSize();

    if (selectedPlace) {
      map.flyTo(
        [selectedPlace.latitude, selectedPlace.longitude],
        16,
        {
          animate: true,
          duration: 1.2,
        }
      );
    } else {
      map.flyTo(center, 13, {
        animate: true,
        duration: 1,
      });
    }
  }, [
    map,
    center[0],
    center[1],
    selectedPlace?.id,
    selectedPlace?.latitude,
    selectedPlace?.longitude,
  ]);

  return (
    <>
      {places.map((place) => (
        <Marker
          key={place.id}
          position={[place.latitude, place.longitude]}
          icon={
            selectedPlace?.id === place.id
              ? selectedIcon
              : defaultIcon
          }
          eventHandlers={{
            click: () => {
              map.flyTo(
                [place.latitude, place.longitude],
                16,
                { animate: true }
              );
            },
          }}
        >
          <Popup>
            <strong>{place.name}</strong>
            <br />
            {place.category}
            <br />
            {place.address || "Address not listed"}
            <br />
            <a
              href={place.mapsUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open OpenStreetMap
            </a>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

/* -------------------------------------------------------
   WIKIMEDIA PHOTO LOOKUP
------------------------------------------------------- */

function PlacePhoto({
  place,
  destination,
}: {
  place: TravelPlace;
  destination: string;
}) {
  const [photo, setPhoto] = useState<WikimediaPhoto | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function findPhoto() {
      // Use a photo already provided by OpenStreetMap if available.
      if (place.image) {
        setPhoto({
          url: place.image,
          sourceUrl: place.mapsUrl || "https://www.openstreetmap.org/",
          title: place.name,
          artist: "OpenStreetMap listing",
          license: "See original listing",
        });
        return;
      }

      setLoading(true);

      try {
        const searchText = `${place.name} ${destination}`;

        const params = new URLSearchParams({
          action: "query",
          generator: "search",
          gsrsearch: searchText,
          gsrnamespace: "6",
          gsrlimit: "5",
          prop: "imageinfo",
          iiprop: "url|extmetadata",
          iiurlwidth: "700",
          format: "json",
          origin: "*",
        });

        const response = await fetch(
          `https://commons.wikimedia.org/w/api.php?${params}`
        );

        if (!response.ok) {
          throw new Error("Photo search unavailable");
        }

        const result = await response.json();

        const pages = Object.values(
          result.query?.pages || {}
        ) as Array<{
          title?: string;
          imageinfo?: Array<{
            thumburl?: string;
            url?: string;
            descriptionurl?: string;
            extmetadata?: Record<
              string,
              { value?: string; short_name?: string }
            >;
          }>;
        }>;

        const match = pages.find(
          (page) =>
            page.imageinfo?.[0]?.thumburl ||
            page.imageinfo?.[0]?.url
        );

        const info = match?.imageinfo?.[0];

        if (!info) {
          if (!cancelled) setPhoto(null);
          return;
        }

        const metadata = info.extmetadata || {};

        const foundPhoto: WikimediaPhoto = {
          url: info.thumburl || info.url || "",
          sourceUrl:
            info.descriptionurl ||
            "https://commons.wikimedia.org/",
          title: match?.title || place.name,
          artist: cleanText(
            metadata.Artist?.value || "Unknown contributor"
          ),
          license:
            metadata.LicenseShortName?.value ||
            metadata.License?.value ||
            "Check source licence",
        };

        if (!cancelled) {
          setPhoto(foundPhoto);
        }
      } catch {
        if (!cancelled) {
          setPhoto(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void findPhoto();

    return () => {
      cancelled = true;
    };
  }, [
    place.id,
    place.name,
    place.image,
    place.mapsUrl,
    destination,
  ]);

  if (photo?.url) {
    return (
      <div className="tx-photo-wrapper">
        <img
          className="tx-place-image"
          src={photo.url}
          alt={`Wikimedia Commons image result for ${place.name}`}
          loading="lazy"
          onError={() => setPhoto(null)}
        />

        <div className="tx-photo-credit">
          <a
            href={photo.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Image source
          </a>
          {" · "}
          {photo.artist}
          {" · "}
          {photo.license}
        </div>
      </div>
    );
  }

  return (
    <div className="tx-place-placeholder">
      <div className="tx-placeholder-icon">
        {loading ? "⌛" : "📍"}
      </div>

      <span>
        {loading
          ? "Searching for a photograph..."
          : "No photograph found"}
      </span>
    </div>
  );
}

/* -------------------------------------------------------
   MAIN EXPLORE COMPONENT
------------------------------------------------------- */

export default function LiveExplore({
  onPlanTrip,
}: LiveExploreProps) {
  const [destination, setDestination] = useState(
    "Srisailam, Andhra Pradesh"
  );

  const [filter, setFilter] = useState<FilterType>("all");
  const [radius, setRadius] = useState("10000");

  const [data, setData] = useState<PlacesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [selectedPlace, setSelectedPlace] =
    useState<TravelPlace | null>(null);

  const [hasSearched, setHasSearched] = useState(false);

  const searchPlaces = useCallback(
    async (searchDestination = destination) => {
      if (!searchDestination.trim()) {
        setError("Please enter a destination.");
        return;
      }

      setLoading(true);
      setError("");
      setSelectedPlace(null);
      setHasSearched(true);

      try {
        const params = new URLSearchParams({
          destination: searchDestination.trim(),
          type: "all",
          radius,
        });

        const response = await fetch(
          `${API_BASE}/api/travel/places?${params.toString()}`
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.message || "Unable to retrieve places."
          );
        }

        setData(result);
      } catch (err) {
        setData(null);

        setError(
          err instanceof Error
            ? err.message
            : "Unable to connect to the travel service."
        );
      } finally {
        setLoading(false);
      }
    },
    [destination, radius]
  );

  // Initial destination search
  useEffect(() => {
    void searchPlaces("Srisailam, Andhra Pradesh");
    // Initial search only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allResults = useMemo(() => {
    if (!data) return [];

    if (Array.isArray(data.results)) {
      return data.results;
    }

    return [
      ...(data.places || []),
      ...(data.accommodations || []),
    ];
  }, [data]);

  const displayedPlaces = useMemo(() => {
    return allResults.filter((place) => {
      const isAccommodation = place.category
        .toLowerCase()
        .includes("accommodation");

      if (filter === "accommodation") {
        return isAccommodation;
      }

      if (filter === "places") {
        return !isAccommodation;
      }

      return true;
    });
  }, [allResults, filter]);

  
const mapCenter: [number, number] = (() => {
  const latitude = Number(data?.center?.latitude);
  const longitude = Number(data?.center?.longitude);

  if (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  ) {
    return [latitude, longitude];
  }

  const firstValidPlace = displayedPlaces.find(
    (place) =>
      Number.isFinite(Number(place.latitude)) &&
      Number.isFinite(Number(place.longitude)) &&
      Math.abs(Number(place.latitude)) <= 90 &&
      Math.abs(Number(place.longitude)) <= 180
  );

  if (firstValidPlace) {
    return [
      Number(firstValidPlace.latitude),
      Number(firstValidPlace.longitude),
    ];
  }

  return [16.0750457, 78.8725703];
})();


  function showPlaceOnMap(place: TravelPlace) {
    setSelectedPlace(place);

    requestAnimationFrame(() => {
      document
        .getElementById("tx-live-map")
        ?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
    });
  }

  function getCategoryIcon(category: string) {
    const value = category.toLowerCase();

    if (value.includes("accommodation")) return "🏨";
    if (value.includes("temple")) return "🛕";
    if (value.includes("waterfall")) return "💧";
    if (value.includes("beach")) return "🏖️";
    if (value.includes("museum")) return "🏛️";
    if (value.includes("park")) return "🌳";

    return "📍";
  }

  return (
    <div className="tx-explore">
      <style>{`
        .tx-explore {
          color: #24342d;
          font-family: 'DM Sans', Arial, sans-serif;
          width: 100%;
        }

        .tx-explore * {
          box-sizing: border-box;
        }

        .tx-search-panel {
          background: white;
          border: 1px solid #e4ebe5;
          border-radius: 16px;
          padding: 22px;
          margin-bottom: 22px;
        }

        .tx-search-panel h2 {
          margin: 0 0 7px;
          font-size: 21px;
        }

        .tx-search-panel p {
          margin: 0 0 18px;
          color: #829087;
          font-size: 13px;
          line-height: 1.6;
        }

        .tx-search-row {
          display: grid;
          grid-template-columns: minmax(150px, 1fr) 150px auto;
          gap: 10px;
        }

        .tx-search-row input,
        .tx-search-row select {
          width: 100%;
          min-width: 0;
          padding: 13px;
          border: 1px solid #dce5dd;
          border-radius: 9px;
          background: white;
          color: #24342d;
          font: inherit;
        }

        .tx-search-row button {
          border: 0;
          border-radius: 9px;
          padding: 12px 17px;
          background: #17513d;
          color: white;
          font-weight: 700;
          cursor: pointer;
        }

        .tx-search-row button:disabled {
          opacity: .6;
          cursor: wait;
        }

        .tx-filters {
          display: flex;
          gap: 9px;
          flex-wrap: wrap;
          margin-top: 17px;
        }

        .tx-filter {
          border: 1px solid #dce5dd;
          border-radius: 20px;
          padding: 9px 15px;
          color: #41614e;
          background: white;
          cursor: pointer;
          font-size: 12px;
        }

        .tx-filter.active {
          color: white;
          background: #17513d;
          border-color: #17513d;
        }

        .tx-map-section {
          margin-top: 20px;
          scroll-margin-top: 30px;
        }

        .tx-map-heading {
          margin-bottom: 10px;
        }

        .tx-map-heading h3 {
          margin: 0 0 5px;
          font-size: 18px;
        }

        .tx-map-heading p {
          margin: 0;
          color: #829087;
          font-size: 12px;
        }

        .tx-map {
          height: 420px;
          width: 100%;
          border-radius: 15px;
          overflow: hidden;
          border: 1px solid #dce5dd;
          z-index: 1;
        }

        .tx-results-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          margin: 26px 0 15px;
        }

        .tx-results-heading h3 {
          margin: 0;
          font-size: 19px;
        }

        .tx-results-heading span {
          color: #829087;
          font-size: 12px;
        }

        .tx-plan-trip {
          border: 0;
          border-radius: 9px;
          padding: 11px 15px;
          color: white;
          background: #17513d;
          font-weight: 700;
          cursor: pointer;
        }

        .tx-results-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 15px;
        }

        .tx-place-card {
          min-width: 0;
          overflow: hidden;
          border: 1px solid #e4ebe5;
          border-radius: 13px;
          background: white;
          transition: border-color .2s, box-shadow .2s;
        }

        .tx-place-card.selected {
          border: 2px solid #347a57;
          box-shadow: 0 5px 20px rgba(30, 90, 55, .1);
        }

        .tx-photo-wrapper {
          width: 100%;
          background: #e8efe9;
        }

        .tx-place-image {
          width: 100%;
          height: 190px;
          object-fit: cover;
          display: block;
          background: #e8efe9;
        }

        .tx-photo-credit {
          padding: 6px 11px;
          color: #7c8980;
          font-size: 10px;
          line-height: 1.5;
          overflow-wrap: anywhere;
        }

        .tx-photo-credit a {
          color: #285d43;
        }

        .tx-place-placeholder {
          height: 150px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 9px;
          background: linear-gradient(135deg, #e8efe9, #dce9df);
          color: #557662;
          font-size: 12px;
        }

        .tx-placeholder-icon {
          font-size: 38px;
        }

        .tx-place-content {
          padding: 16px;
        }

        .tx-place-category {
          color: #668675;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1px;
          text-transform: uppercase;
        }

        .tx-place-content h4 {
          margin: 8px 0;
          font-size: 16px;
          line-height: 1.4;
        }

        .tx-place-content p {
          color: #7c8980;
          font-size: 12px;
          line-height: 1.6;
          margin: 7px 0;
          overflow-wrap: anywhere;
        }

        .tx-place-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-top: 14px;
        }

        .tx-place-actions a,
        .tx-place-actions button {
          display: inline-block;
          border: 1px solid #dce5dd;
          border-radius: 8px;
          padding: 9px 11px;
          color: #28523f;
          background: white;
          text-decoration: none;
          font-size: 11px;
          cursor: pointer;
        }

        .tx-place-actions button:hover,
        .tx-place-actions a:hover {
          border-color: #347a57;
          background: #f1f7f2;
        }

        .tx-place-actions .tx-plan {
          color: white;
          background: #17513d;
          border-color: #17513d;
        }

        .tx-live-notice {
          margin-top: 16px;
          padding: 13px;
          border-radius: 9px;
          background: #eef4ee;
          color: #55715d;
          font-size: 11px;
          line-height: 1.7;
        }

        .tx-state {
          padding: 35px 20px;
          text-align: center;
          border: 1px dashed #cbd8ce;
          border-radius: 13px;
          background: white;
          color: #77857b;
          font-size: 13px;
          line-height: 1.7;
        }

        .tx-error {
          color: #a83e36;
          background: #fff3f1;
          border: 1px solid #f0d4d1;
          padding: 13px;
          border-radius: 9px;
          margin: 14px 0;
          font-size: 12px;
        }

        @media(max-width: 700px) {
          .tx-search-row {
            grid-template-columns: 1fr;
          }

          .tx-results-grid {
            grid-template-columns: 1fr;
          }

          .tx-map {
            height: 330px;
          }

          .tx-results-heading {
            align-items: flex-start;
            flex-direction: column;
          }
        }
      `}</style>

      {/* SEARCH */}
      <section className="tx-search-panel">
        <h2>Discover real places</h2>

        <p>
          Explore mapped attractions, hotels, resorts, lodges
          and guest houses around your destination.
        </p>

        <form
          className="tx-search-row"
          onSubmit={(event) => {
            event.preventDefault();
            void searchPlaces();
          }}
        >
          <input
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            placeholder="Enter a city or destination"
            aria-label="Destination"
          />

          <select
            value={radius}
            onChange={(event) => setRadius(event.target.value)}
            aria-label="Search radius"
          >
            <option value="5000">Within 5 km</option>
            <option value="10000">Within 10 km</option>
            <option value="20000">Within 20 km</option>
            <option value="30000">Within 30 km</option>
          </select>

          <button type="submit" disabled={loading}>
            {loading ? "Searching..." : "Search places"}
          </button>
        </form>

        <div className="tx-filters">
          {(
            [
              ["all", "All results"],
              ["places", "Attractions"],
              ["accommodation", "Hotels & stays"],
            ] as [FilterType, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`tx-filter ${
                filter === value ? "active" : ""
              }`}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {error && <div className="tx-error">{error}</div>}

      {loading && (
        <div className="tx-state">
          Finding places around {destination}...
          <br />
          This may take a few seconds.
        </div>
      )}

      {!loading && data && (
        <>
          {/* DESTINATION HEADER */}
          <div className="tx-results-heading">
            <div>
              <h3>{data.destination}</h3>
              <span>
                {displayedPlaces.length} mapped results ·{" "}
                {data.source}
              </span>
            </div>

            <button
              className="tx-plan-trip"
              onClick={() => onPlanTrip(destination)}
            >
              Plan this trip
            </button>
          </div>

          {/* INTERACTIVE MAP */}
          <section
            className="tx-map-section"
            id="tx-live-map"
          >
            <div className="tx-map-heading">
              <h3>Explore on map</h3>
              <p>
                Select a place below or click a marker to explore
                its location.
              </p>
            </div>

            <MapContainer
              center={mapCenter}
              zoom={13}
              scrollWheelZoom={true}
              className="tx-map"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <TravelMap
                center={mapCenter}
                places={displayedPlaces}
                selectedPlace={selectedPlace}
              />
            </MapContainer>
          </section>

          {/* PLACE CARDS */}
          <div className="tx-results-heading">
            <div>
              <h3>Explore nearby</h3>
              <span>{displayedPlaces.length} results found</span>
            </div>
          </div>

          {displayedPlaces.length > 0 ? (
            <div className="tx-results-grid">
              {displayedPlaces.map((place) => (
                <article
                  key={place.id}
                  className={`tx-place-card ${
                    selectedPlace?.id === place.id
                      ? "selected"
                      : ""
                  }`}
                >
                  <PlacePhoto
                    place={place}
                    destination={data.destination}
                  />

                  <div className="tx-place-content">
                    <div className="tx-place-category">
                      {getCategoryIcon(place.category)}{" "}
                      {place.category}
                    </div>

                    <h4>{place.name}</h4>

                    <p>
                      {place.address ||
                        "Address not listed in OpenStreetMap"}
                    </p>

                    {place.description && (
                      <p>{place.description}</p>
                    )}

                    {place.openingHours && (
                      <p>
                        <strong>Listed hours:</strong>{" "}
                        {place.openingHours}
                      </p>
                    )}

                    {place.phone && (
                      <p>
                        <strong>Phone:</strong> {place.phone}
                      </p>
                    )}

                    {place.website && (
                      <p>
                        <a
                          href={place.website}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Official website
                        </a>
                      </p>
                    )}

                    <div className="tx-place-actions">
                      <button
                        type="button"
                        onClick={() => showPlaceOnMap(place)}
                      >
                        Show on map
                      </button>

                      {place.directionsUrl && (
                        <a
                          href={place.directionsUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Directions
                        </a>
                      )}

                      {place.category
                        .toLowerCase()
                        .includes("accommodation") &&
                        place.bookingUrl && (
                          <a
                            href={place.bookingUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Find accommodation
                          </a>
                        )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="tx-state">
              No mapped results were found for this filter.
              <br />
              Try another filter or increase the search radius.
            </div>
          )}

          <div className="tx-live-notice">
            <strong>Data information</strong>
            <br />
            Place listings: OpenStreetMap / Overpass API.
            Photographs: Wikimedia Commons search results where
            available. Photo matches may not always depict the
            exact location, so check the source before relying
            on them.
            <br />
            Hotel prices and room availability are not verified.
            Opening hours, descriptions and addresses may be
            incomplete.
          </div>
        </>
      )}

      {!loading && !data && !error && hasSearched && (
        <div className="tx-state">
          Search for a destination to discover nearby places.
        </div>
      )}
    </div>
  );
}
