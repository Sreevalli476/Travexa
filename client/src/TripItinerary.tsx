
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
  message?: string;
};

type WeatherDay = {
  date: string;
  maxTemp: number;
  minTemp: number;
  rainProbability: number;
  rainSum: number;
  weatherCode: number;
};

type WeatherResponse = {
  daily?: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    rain_sum: number[];
    weather_code: number[];
  };
};

type ItineraryStop = {
  place: Place;
  period: "Morning" | "Afternoon" | "Evening";
};

type ItineraryDay = {
  day: number;
  date: string;
  stops: ItineraryStop[];
  estimatedBudget: number;
};

type Props = {
  trip: Trip;
  onClose: () => void;
};

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const STORAGE_KEY = "TRAVEXA_itineraries";

const PERIODS: ItineraryStop["period"][] = [
  "Morning",
  "Afternoon",
  "Evening",
];

// ======================================
// DATE HELPERS
// ======================================

function getDateRange(start: string, end: string): string[] {
  const dates: string[] = [];

  const current = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);

  if (
    Number.isNaN(current.getTime()) ||
    Number.isNaN(last.getTime()) ||
    current > last
  ) {
    return dates;
  }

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

// ======================================
// WEATHER HELPERS
// ======================================

function getWeatherDescription(code: number) {
  if (code === 0) return "Clear sky";
  if ([1, 2].includes(code)) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if ([45, 48].includes(code)) return "Fog";
  if ([51, 53, 55].includes(code)) return "Drizzle";
  if ([61, 63, 65].includes(code)) return "Rain";
  if ([66, 67].includes(code)) return "Freezing rain";
  if ([71, 73, 75, 77].includes(code)) return "Snow";
  if ([80, 81, 82].includes(code)) return "Rain showers";
  if ([85, 86].includes(code)) return "Snow showers";
  if (code === 95) return "Thunderstorm";
  if ([96, 99].includes(code)) return "Thunderstorm with hail";

  return "Weather information unavailable";
}

function getWeatherIcon(code: number) {
  if (code === 0) return "☀️";
  if ([1, 2].includes(code)) return "🌤️";
  if (code === 3) return "☁️";
  if ([45, 48].includes(code)) return "🌫️";
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) {
    return "🌧️";
  }
  if ([95, 96, 99].includes(code)) return "⛈️";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄️";

  return "🌡️";
}

function hasRainRisk(weather: WeatherDay) {
  return weather.rainProbability >= 50 || weather.rainSum >= 2;
}

// ======================================
// PLACE CLASSIFICATION
// ======================================

function isAccommodation(place: Place) {
  return place.category.toLowerCase().includes("accommodation");
}

function getCategoryPriority(category: string): number {
  const value = category.toLowerCase();

  if (
    value.includes("tourist attraction") ||
    value.includes("attraction")
  ) {
    return 1;
  }

  if (
    value.includes("historical") ||
    value.includes("heritage") ||
    value.includes("historic")
  ) {
    return 2;
  }

  if (
    value.includes("temple") ||
    value.includes("worship")
  ) {
    return 3;
  }

  if (
    value.includes("waterfall") ||
    value.includes("beach") ||
    value.includes("natural") ||
    value.includes("cave")
  ) {
    return 4;
  }

  if (
    value.includes("museum") ||
    value.includes("gallery")
  ) {
    return 5;
  }

  if (
    value.includes("park") ||
    value.includes("garden") ||
    value.includes("recreation")
  ) {
    return 6;
  }

  return 7;
}

// ======================================
// RANDOMIZATION
// ======================================

function shuffleArray<T>(items: T[], seed: number): T[] {
  const result = [...items];
  let currentSeed = seed || 1;

  for (let i = result.length - 1; i > 0; i--) {
    currentSeed = (currentSeed * 9301 + 49297) % 233280;

    const randomIndex = Math.floor(
      (currentSeed / 233280) * (i + 1)
    );

    [result[i], result[randomIndex]] = [
      result[randomIndex],
      result[i],
    ];
  }

  return result;
}

// ======================================
// SMART ITINERARY GENERATOR
// ======================================

function buildItinerary(
  places: Place[],
  dates: string[],
  budget: number,
  seed: number
): ItineraryDay[] {
  const attractions = places.filter(
    (place) => !isAccommodation(place)
  );

  const uniquePlaces = Array.from(
    new Map(
      attractions.map((place) => [
        place.name.trim().toLowerCase(),
        place,
      ])
    ).values()
  );

  const categoryGroups = new Map<string, Place[]>();

  uniquePlaces.forEach((place) => {
    const category = place.category || "Other";

    if (!categoryGroups.has(category)) {
      categoryGroups.set(category, []);
    }

    categoryGroups.get(category)!.push(place);
  });

  const shuffledGroups = Array.from(categoryGroups.entries())
    .sort(
      (a, b) =>
        getCategoryPriority(a[0]) -
        getCategoryPriority(b[0])
    )
    .map(([category, categoryPlaces], index) => ({
      category,
      places: shuffleArray(
        categoryPlaces,
        seed + index * 31
      ),
    }));

  const balancedPlaces: Place[] = [];

  let remaining = true;
  let position = 0;

  while (remaining) {
    remaining = false;

    shuffledGroups.forEach((group) => {
      if (group.places[position]) {
        balancedPlaces.push(group.places[position]);
        remaining = true;
      }
    });

    position++;
  }

  let placeIndex = 0;

  return dates.map((date, index) => {
    const dailyPlaces = balancedPlaces.slice(
      placeIndex,
      placeIndex + 3
    );

    placeIndex += 3;

    const stops: ItineraryStop[] = dailyPlaces.map(
      (place, stopIndex) => ({
        place,
        period: PERIODS[stopIndex],
      })
    );

    const dailyBudget =
      dates.length > 0
        ? Math.round(budget / dates.length)
        : 0;

    return {
      day: index + 1,
      date,
      stops,
      estimatedBudget: dailyBudget,
    };
  });
}

// ======================================
// CURRENCY FORMAT
// ======================================

function formatCurrency(amount: number) {
  return `₹${amount.toLocaleString("en-IN")}`;
}

// ======================================
// MAIN COMPONENT
// ======================================

export default function TripItinerary({
  trip,
  onClose,
}: Props) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [generation, setGeneration] = useState(1);

  const [weather, setWeather] = useState<WeatherDay[]>([]);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");

  const dates = useMemo(
    () => getDateRange(trip.startDate, trip.endDate),
    [trip.startDate, trip.endDate]
  );

  const itinerary = useMemo(
    () =>
      buildItinerary(
        places,
        dates,
        trip.budget,
        generation
      ),
    [places, dates, trip.budget, generation]
  );

  const accommodations = useMemo(
    () => places.filter(isAccommodation),
    [places]
  );

  const weatherByDate = useMemo(
    () => new Map(weather.map((item) => [item.date, item])),
    [weather]
  );

  // ======================================
  // LOAD LIVE PLACES
  // ======================================

  useEffect(() => {
    const controller = new AbortController();

    async function loadPlaces() {
      setLoading(true);
      setError("");
      setSaved(false);
      setPlaces([]);

      try {
        const params = new URLSearchParams({
          destination: trip.destination,
          type: "all",
          radius: "20000",
        });

        const response = await fetch(
          `${API_BASE}/api/travel/places?${params.toString()}`,
          {
            signal: controller.signal,
          }
        );

        const result: ApiResponse = await response.json();

        if (!response.ok) {
          throw new Error(
            result.message || "Could not load live places."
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
        if (
          err instanceof Error &&
          err.name === "AbortError"
        ) {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load places for this itinerary."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadPlaces();

    return () => controller.abort();
  }, [trip.destination]);

  // ======================================
  // LOAD WEATHER FORECAST
  // ======================================

  useEffect(() => {
    const controller = new AbortController();

    async function loadWeather() {
      if (!trip.destination.trim() || dates.length === 0) {
        setWeather([]);
        return;
      }

      setWeather([]);
      setWeatherError("");
      setWeatherLoading(true);

      try {
        const geoResponse = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            trip.destination
          )}&count=5&language=en&format=json`,
          { signal: controller.signal }
        );

        if (!geoResponse.ok) {
          throw new Error("Could not find destination coordinates.");
        }

        const geoData = await geoResponse.json();
        const locations = geoData.results || [];

        if (locations.length === 0) {
          throw new Error("Weather location was not found.");
        }

        const destinationWords = trip.destination
          .toLowerCase()
          .split(/[,\s]+/)
          .filter(Boolean);

        const location =
          locations.find((item: {
            name?: string;
            admin1?: string;
            country?: string;
          }) => {
            const locationText = [
              item.name,
              item.admin1,
              item.country,
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase();

            return destinationWords.some((word) =>
              locationText.includes(word)
            );
          }) || locations[0];

        const forecastResponse = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,rain_sum&forecast_days=16&timezone=auto`,
          { signal: controller.signal }
        );

        if (!forecastResponse.ok) {
          throw new Error("Weather forecast is currently unavailable.");
        }

        const result: WeatherResponse = await forecastResponse.json();

        if (!result.daily) {
          throw new Error("No daily weather forecast was returned.");
        }

        const daily = result.daily;

        const mappedWeather: WeatherDay[] = daily.time.map(
          (date, index) => ({
            date,
            maxTemp: daily.temperature_2m_max[index],
            minTemp: daily.temperature_2m_min[index],
            rainProbability:
              daily.precipitation_probability_max[index] ?? 0,
            rainSum: daily.rain_sum[index] ?? 0,
            weatherCode: daily.weather_code[index],
          })
        );

        setWeather(mappedWeather);
      } catch (err) {
        if (
          err instanceof Error &&
          err.name === "AbortError"
        ) {
          return;
        }

        setWeatherError(
          err instanceof Error
            ? err.message
            : "Unable to load weather information."
        );
      } finally {
        if (!controller.signal.aborted) {
          setWeatherLoading(false);
        }
      }
    }

    void loadWeather();

    return () => controller.abort();
  }, [trip.destination, dates]);

  // ======================================
  // REGENERATE ITINERARY
  // ======================================

  function regenerateItinerary() {
    setGeneration((previous) => previous + 1);
    setSaved(false);
  }

  // ======================================
  // SAVE ITINERARY
  // ======================================

  function saveItinerary() {
    try {
      const existing = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "{}"
      ) as Record<string, unknown>;

      existing[String(trip.id)] = {
        trip,
        itinerary,
        accommodations,
        weather,
        generatedAt: new Date().toISOString(),
      };

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(existing)
      );

      setSaved(true);
      setError("");
    } catch {
      setError(
        "Could not save the itinerary in this browser."
      );
    }
  }

  // ======================================
  // DIRECTIONS
  // ======================================

  function openDirections(place: Place) {
    const url =
      place.directionsUrl ||
      `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;

    window.open(url, "_blank", "noopener,noreferrer");
  }

  // ======================================
  // SUMMARY CALCULATIONS
  // ======================================

  const totalAttractions = itinerary.reduce(
    (sum, day) => sum + day.stops.length,
    0
  );

  const totalScheduledBudget = itinerary.reduce(
    (sum, day) => sum + day.estimatedBudget,
    0
  );

  const availableAttractions = places.filter(
    (place) => !isAccommodation(place)
  ).length;

  // ======================================
  // UI
  // ======================================

  return (
    <div
      className="ti-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="ti-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ti-title"
      >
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
            width: min(950px, 100%);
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

          .ti-header h2 {
            margin: 0 0 7px;
            font-size: 24px;
          }

          .ti-muted {
            color: #78877d;
            font-size: 12px;
            line-height: 1.6;
          }

          .ti-close {
            border: 0;
            background: transparent;
            font-size: 27px;
            color: #64756a;
            cursor: pointer;
          }

          .ti-summary {
            display: grid;
            grid-template-columns: repeat(4,1fr);
            gap: 10px;
            margin: 20px 0;
          }

          .ti-summary div {
            background: white;
            border: 1px solid #e4ebe5;
            border-radius: 11px;
            padding: 15px;
          }

          .ti-summary strong {
            display: block;
            color: #17513d;
            font-size: 20px;
          }

          .ti-summary span {
            color: #849087;
            font-size: 11px;
          }

          .ti-toolbar {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            margin: 15px 0 20px;
          }

          .ti-day {
            background: white;
            border: 1px solid #e4ebe5;
            border-radius: 13px;
            padding: 18px;
            margin: 14px 0;
          }

          .ti-day-heading {
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
          }

          .ti-day h3 {
            margin: 0 0 15px;
            font-size: 17px;
          }

          .ti-day-budget {
            color: #347a57;
            background: #eef5ef;
            padding: 7px 10px;
            border-radius: 8px;
            font-size: 11px;
            font-weight: 700;
          }

          .ti-stop {
            border-left: 3px solid #347a57;
            padding: 2px 0 13px 13px;
            margin: 0 0 8px 5px;
          }

          .ti-period {
            color: #347a57;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 1px;
          }

          .ti-stop h4 {
            margin: 5px 0;
            font-size: 14px;
          }

          .ti-stop p {
            margin: 4px 0;
            color: #78877d;
            font-size: 12px;
            line-height: 1.6;
          }

          .ti-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 10px;
          }

          .ti-actions button,
          .ti-actions a {
            display: inline-block;
            border: 1px solid #dce5dd;
            border-radius: 8px;
            padding: 8px 11px;
            color: #28523f;
            background: white;
            text-decoration: none;
            font-size: 11px;
            cursor: pointer;
          }

          .ti-section {
            background: white;
            border: 1px solid #e4ebe5;
            border-radius: 13px;
            padding: 18px;
            margin-top: 16px;
          }

          .ti-section h3 {
            margin: 0 0 12px;
          }

          .ti-accommodation {
            padding: 12px 0;
            border-bottom: 1px solid #edf0ec;
          }

          .ti-accommodation:last-child {
            border: 0;
          }

          .ti-accommodation strong {
            font-size: 13px;
          }

          .ti-weather-card {
            background: #f8fbf8;
            border: 1px solid #e6eee7;
            border-radius: 10px;
            padding: 13px;
            margin-top: 12px;
          }

          .ti-weather-icon {
            font-size: 25px;
          }

          .ti-weather-warning {
            color: #a65b27;
            background: #fff6eb;
            border-radius: 8px;
            padding: 9px;
            font-size: 12px;
            line-height: 1.6;
            margin-top: 10px;
          }

          .ti-weather-good {
            color: #347a57;
            font-size: 12px;
            margin-top: 8px;
          }

          .ti-footer {
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
            margin-top: 20px;
            align-items: center;
          }

          .ti-primary {
            border: 0;
            border-radius: 9px;
            padding: 12px 17px;
            color: white;
            background: #17513d;
            font-weight: 700;
            cursor: pointer;
          }

          .ti-secondary {
            border: 1px solid #dce5dd;
            border-radius: 9px;
            padding: 12px 17px;
            background: white;
            color: #28523f;
            cursor: pointer;
          }

          .ti-primary:hover {
            background: #23694e;
          }

          .ti-secondary:hover {
            background: #eef4ee;
          }

          .ti-notice {
            padding: 12px;
            background: #eef4ee;
            border-radius: 9px;
            color: #55715d;
            font-size: 11px;
            line-height: 1.7;
            margin-top: 15px;
          }

          .ti-error {
            background: #fff2f0;
            color: #a83e36;
            border-radius: 9px;
            padding: 13px;
            font-size: 12px;
            margin: 12px 0;
          }

          .ti-empty {
            padding: 15px;
            background: #f7f9f6;
            border-radius: 9px;
            color: #78877d;
            font-size: 12px;
          }

          @media(max-width:700px) {
            .ti-summary {
              grid-template-columns: repeat(2,1fr);
            }
          }

          @media(max-width:600px) {
            .ti-panel {
              padding: 17px;
            }

            .ti-summary {
              grid-template-columns: 1fr 1fr;
            }

            .ti-header h2 {
              font-size: 20px;
            }
          }
        `}</style>

        {/* HEADER */}

        <div className="ti-header">
          <div>
            <h2 id="ti-title">✈ Your travel itinerary</h2>

            <div className="ti-muted">
              {trip.destination} · {formatDate(trip.startDate)} –{" "}
              {formatDate(trip.endDate)}
            </div>
          </div>

          <button
            className="ti-close"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {/* SUMMARY */}

        <div className="ti-summary">
          <div>
            <strong>{dates.length}</strong>
            <span>Travel days</span>
          </div>

          <div>
            <strong>{totalAttractions}</strong>
            <span>Scheduled places</span>
          </div>

          <div>
            <strong>{accommodations.length}</strong>
            <span>Accommodation options</span>
          </div>

          <div>
            <strong>
              {formatCurrency(totalScheduledBudget)}
            </strong>
            <span>Daily budget allocation total</span>
          </div>
        </div>

        {/* LOADING */}

        {loading && (
          <p className="ti-muted">
            Finding real attractions near {trip.destination}...
            <br />
            Please wait while TRAVEXA builds your schedule.
          </p>
        )}

        {/* ERRORS */}

        {error && (
          <div className="ti-error">
            {error}
          </div>
        )}

        {!loading && !error && (
          <>
            {/* GENERATE TOOLBAR */}

            <div className="ti-toolbar">
              <button
                className="ti-primary"
                onClick={regenerateItinerary}
                disabled={availableAttractions === 0}
              >
                ↻ Regenerate itinerary
              </button>

              <span className="ti-muted">
                Generation {generation} · {availableAttractions} live
                attractions available
              </span>
            </div>

            {/* WEATHER FORECAST */}

            <section className="ti-section">
              <h3>🌦️ Weather forecast</h3>

              <p className="ti-muted">
                Check expected weather before visiting attractions.
              </p>

              {weatherLoading && (
                <p className="ti-muted">
                  Loading destination weather...
                </p>
              )}

              {weatherError && (
                <div className="ti-error">
                  {weatherError}
                </div>
              )}

              {!weatherLoading &&
                !weatherError &&
                weather.length === 0 && (
                  <p className="ti-muted">
                    No forecast data available.
                  </p>
                )}

              {dates.map((date) => {
                const forecast = weatherByDate.get(date);

                if (!forecast) {
                  return (
                    <div
                      className="ti-weather-card"
                      key={date}
                    >
                      <strong>{formatDate(date)}</strong>
                      <p className="ti-muted">
                        Forecast unavailable for this date or outside
                        the available forecast period.
                      </p>
                    </div>
                  );
                }

                const rainy = hasRainRisk(forecast);

                return (
                  <div
                    className="ti-weather-card"
                    key={date}
                  >
                    <div className="ti-day-heading">
                      <strong>{formatDate(date)}</strong>

                      <span className="ti-weather-icon">
                        {getWeatherIcon(forecast.weatherCode)}
                      </span>
                    </div>

                    <strong>
                      {getWeatherDescription(forecast.weatherCode)}
                    </strong>

                    <p className="ti-muted">
                      Temperature: {Math.round(forecast.minTemp)}°C –{" "}
                      {Math.round(forecast.maxTemp)}°C
                    </p>

                    <p className="ti-muted">
                      Rain probability: {forecast.rainProbability}%
                      {" · "}
                      Expected rainfall: {forecast.rainSum} mm
                    </p>

                    {rainy ? (
                      <div className="ti-weather-warning">
                        ⚠️ Rain may affect outdoor activities.
                        Consider indoor attractions or carrying
                        rain protection.
                      </div>
                    ) : (
                      <p className="ti-weather-good">
                        ✓ No significant rain risk indicated by this
                        forecast.
                      </p>
                    )}
                  </div>
                );
              })}

              <p className="ti-muted" style={{ marginTop: 12 }}>
                Weather forecasts can change. Check again before
                travelling.
              </p>
            </section>

            {/* DAILY SCHEDULE */}

            {itinerary.map((day) => {
              const dayWeather = weatherByDate.get(day.date);

              return (
                <article className="ti-day" key={day.date}>
                  <div className="ti-day-heading">
                    <h3>
                      Day {day.day} — {formatDate(day.date)}
                    </h3>

                    <span className="ti-day-budget">
                      Daily budget: {formatCurrency(day.estimatedBudget)}
                    </span>
                  </div>

                  {dayWeather && (
                    <p className="ti-muted">
                      {getWeatherIcon(dayWeather.weatherCode)}{" "}
                      {getWeatherDescription(dayWeather.weatherCode)}
                      {" · "}
                      {Math.round(dayWeather.minTemp)}°C –{" "}
                      {Math.round(dayWeather.maxTemp)}°C
                      {" · "}
                      Rain: {dayWeather.rainProbability}%
                    </p>
                  )}

                  {dayWeather && hasRainRisk(dayWeather) && (
                    <div className="ti-weather-warning">
                      ⚠️ Weather alert: Check conditions before
                      outdoor sightseeing on this day.
                    </div>
                  )}

                  {day.stops.length > 0 ? (
                    day.stops.map((stop) => (
                      <div
                        className="ti-stop"
                        key={stop.place.id}
                      >
                        <div className="ti-period">
                          {stop.period}
                        </div>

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
                          <p>
                            Listed hours: {stop.place.openingHours}
                          </p>
                        )}

                        <div className="ti-actions">
                          <button
                            onClick={() => openDirections(stop.place)}
                          >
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
                    <p className="ti-empty">
                      No additional mapped attractions were assigned
                      to this day. You can explore the destination map
                      for more places.
                    </p>
                  )}
                </article>
              );
            })}

            {/* ACCOMMODATION */}

            <section className="ti-section">
              <h3>🏨 Accommodation options</h3>

              <p className="ti-muted">
                Find places to stay during your trip.
              </p>

              {accommodations.length > 0 ? (
                accommodations.map((place) => (
                  <div
                    className="ti-accommodation"
                    key={place.id}
                  >
                    <strong>{place.name}</strong>

                    <p className="ti-muted">
                      {place.address || "Address not listed"}
                    </p>

                    <div className="ti-actions">
                      <button
                        onClick={() => openDirections(place)}
                      >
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
                <p className="ti-empty">
                  No accommodation listings were found in the
                  mapped results. Try the Explore section for
                  additional accommodation options.
                </p>
              )}
            </section>

            {/* BUDGET AND DATA NOTICE */}

            <div className="ti-notice">
              <strong>Budget planning</strong>
              <br />

              Total trip budget: {formatCurrency(trip.budget)}
              <br />

              Travellers: {trip.travelers}
              <br />

              Daily allocation is calculated by dividing your
              total trip budget across your travel days. It is a
              planning allowance, not a verified cost for
              attractions, food, transport or accommodation.

              <br />
              <br />

              <strong>Weather information</strong>
              <br />

              Weather data is provided by Open-Meteo. Forecast
              availability depends on the travel date. Dates outside
              the available forecast period are not predicted.
              Weather alerts are informational and do not
              automatically rearrange your itinerary.

              <br />
              <br />

              <strong>How this itinerary works</strong>
              <br />

              TRAVEXA uses live OpenStreetMap listings and a
              category-balancing algorithm to distribute available
              places across your dates. Regeneration changes the
              suggested schedule.

              <br />

              Opening hours, travel time, ticket prices, hotel room
              availability and booking prices are not verified.
              The schedule is a suggestion, not an optimized route.
            </div>

            {/* FOOTER */}

            <div className="ti-footer">
              <button
                className="ti-primary"
                onClick={saveItinerary}
              >
                Save itinerary
              </button>

              <button
                className="ti-secondary"
                onClick={onClose}
              >
                Close
              </button>

              {saved && (
                <span className="ti-muted">
                  ✓ Itinerary saved in this browser.
                </span>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
