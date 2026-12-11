
import { useState, type FormEvent } from "react";

type LocationResult = {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
};

type CurrentWeather = {
  temperature_2m: number;
  relative_humidity_2m: number;
  apparent_temperature: number;
  is_day: number;
  precipitation: number;
  weather_code: number;
  wind_speed_10m: number;
};

type DailyWeather = {
  time: string[];
  weather_code: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_probability_max: number[];
  rain_sum: number[];
  sunrise: string[];
  sunset: string[];
};

type WeatherData = {
  current?: CurrentWeather;
  daily?: DailyWeather;
  timezone?: string;
};

function weatherDescription(code: number) {
  if (code === 0) return "Clear sky";
  if ([1, 2].includes(code)) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if ([45, 48].includes(code)) return "Fog";
  if ([51, 53, 55].includes(code)) return "Drizzle";
  if ([56, 57, 66, 67].includes(code)) return "Freezing rain";
  if ([61, 63, 65].includes(code)) return "Rain";
  if ([71, 73, 75, 77].includes(code)) return "Snow";
  if ([80, 81, 82].includes(code)) return "Rain showers";
  if ([85, 86].includes(code)) return "Snow showers";
  if (code === 95) return "Thunderstorm";
  if ([96, 99].includes(code)) return "Thunderstorm with hail";
  return "Weather information unavailable";
}

function weatherIcon(code: number) {
  if (code === 0) return "☀️";
  if ([1, 2].includes(code)) return "🌤️";
  if (code === 3) return "☁️";
  if ([45, 48].includes(code)) return "🌫️";
  if (
    [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)
  ) {
    return "🌧️";
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄️";
  if ([95, 96, 99].includes(code)) return "⛈️";
  return "🌡️";
}

function formatForecastDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function formatTime(value: string) {
  if (!value) return "Unavailable";

  return new Date(value).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Weather() {
  const [destination, setDestination] = useState("");
  const [location, setLocation] = useState<LocationResult | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function searchWeather(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const query = destination.trim();

    if (!query) {
      setError("Please enter a city or destination.");
      return;
    }

    setLoading(true);
    setError("");
    setWeather(null);
    setLocation(null);

    try {
      const geoResponse = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          query
        )}&count=5&language=en&format=json`
      );

      if (!geoResponse.ok) {
        throw new Error("Unable to search for this destination.");
      }

      const geoData = await geoResponse.json();
      const results: LocationResult[] = geoData.results || [];

      if (results.length === 0) {
        throw new Error(
          "Destination not found. Try another city name."
        );
      }

      const selectedLocation = results[0];

      const forecastResponse = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${selectedLocation.latitude}&longitude=${selectedLocation.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,rain_sum,sunrise,sunset&forecast_days=7&timezone=auto`
      );

      if (!forecastResponse.ok) {
        throw new Error("Weather information is currently unavailable.");
      }

      const result: WeatherData = await forecastResponse.json();

      if (!result.current || !result.daily) {
        throw new Error("The weather service returned incomplete data.");
      }

      setLocation(selectedLocation);
      setWeather(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading weather."
      );
    } finally {
      setLoading(false);
    }
  }

  const current = weather?.current;
  const daily = weather?.daily;

  return (
    <div className="wx-page">
      <style>{`
        .wx-page {
          color: #24342d;
          width: 100%;
          font-family: 'DM Sans', Arial, sans-serif;
        }

        .wx-heading {
          margin-bottom: 24px;
        }

        .wx-heading h1 {
          margin: 0 0 8px;
          font-size: 25px;
        }

        .wx-heading p {
          color: #849087;
          font-size: 13px;
          margin: 0;
        }

        .wx-search-card {
          padding: 22px;
          background: white;
          border: 1px solid #e5ebe5;
          border-radius: 15px;
          margin-bottom: 22px;
        }

        .wx-search-card label {
          display: block;
          font-size: 12px;
          font-weight: 700;
          color: #53645a;
          margin-bottom: 9px;
        }

        .wx-search-row {
          display: flex;
          gap: 10px;
        }

        .wx-search-row input {
          flex: 1;
          min-width: 0;
          padding: 13px 14px;
          border: 1px solid #dce5dd;
          border-radius: 9px;
          font: inherit;
          outline: none;
        }

        .wx-search-row input:focus {
          border-color: #367b5a;
          box-shadow: 0 0 0 3px rgba(54,123,90,.1);
        }

        .wx-search-row button {
          border: 0;
          border-radius: 9px;
          padding: 12px 20px;
          background: #17513d;
          color: white;
          font-weight: 700;
          cursor: pointer;
        }

        .wx-search-row button:disabled {
          opacity: .6;
          cursor: wait;
        }

        .wx-error {
          margin-top: 13px;
          color: #b33b34;
          background: #fff2f0;
          padding: 12px;
          border-radius: 9px;
          font-size: 12px;
        }

        .wx-current {
          padding: 27px;
          border-radius: 17px;
          background: linear-gradient(120deg, #174b38, #34785a);
          color: white;
          margin-bottom: 22px;
        }

        .wx-location {
          color: #d1e3d7;
          font-size: 13px;
        }

        .wx-current-main {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          margin: 20px 0;
        }

        .wx-current-temp {
          font-size: 55px;
          font-weight: 800;
          line-height: 1.1;
        }

        .wx-current-description {
          margin-top: 8px;
          color: #e0ece3;
          font-size: 14px;
        }

        .wx-current-icon {
          font-size: 75px;
        }

        .wx-current-stats {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
        }

        .wx-current-stat {
          padding: 13px;
          background: rgba(255,255,255,.12);
          border-radius: 10px;
        }

        .wx-current-stat span {
          display: block;
          color: #c7ddd0;
          font-size: 11px;
        }

        .wx-current-stat strong {
          display: block;
          margin-top: 6px;
          font-size: 16px;
        }

        .wx-section-title {
          margin: 28px 0 15px;
          font-size: 19px;
        }

        .wx-forecast-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }

        .wx-day-card {
          padding: 17px 13px;
          background: white;
          border: 1px solid #e5ebe5;
          border-radius: 13px;
          text-align: center;
        }

        .wx-day-name {
          font-size: 12px;
          font-weight: 700;
        }

        .wx-day-icon {
          font-size: 31px;
          margin: 14px 0;
        }

        .wx-day-condition {
          color: #77857b;
          font-size: 11px;
          min-height: 30px;
        }

        .wx-day-temp {
          margin: 12px 0 8px;
          font-size: 15px;
          font-weight: 700;
        }

        .wx-day-rain {
          color: #4282a0;
          font-size: 11px;
        }

        .wx-day-rain-alert {
          color: #a65b27;
          font-size: 11px;
          margin-top: 9px;
        }

        .wx-details {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 13px;
          margin-top: 22px;
        }

        .wx-detail-card {
          padding: 19px;
          background: white;
          border: 1px solid #e5ebe5;
          border-radius: 12px;
        }

        .wx-detail-card span {
          display: block;
          color: #849087;
          font-size: 12px;
        }

        .wx-detail-card strong {
          display: block;
          margin-top: 9px;
          font-size: 18px;
          color: #17513d;
        }

        .wx-empty {
          padding: 55px 20px;
          text-align: center;
          background: white;
          border: 1px dashed #cbd8ce;
          border-radius: 15px;
        }

        .wx-empty-icon {
          font-size: 48px;
        }

        .wx-empty h3 {
          margin: 14px 0 8px;
        }

        .wx-empty p {
          color: #849087;
          font-size: 13px;
        }

        .wx-attribution {
          margin-top: 22px;
          padding: 13px;
          background: #eaf1eb;
          border-radius: 10px;
          color: #55715d;
          font-size: 11px;
          line-height: 1.7;
        }

        @media(max-width: 1000px) {
          .wx-forecast-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media(max-width: 650px) {
          .wx-search-row {
            flex-direction: column;
          }

          .wx-search-row button {
            width: 100%;
          }

          .wx-current-stats {
            grid-template-columns: repeat(2, 1fr);
          }

          .wx-forecast-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .wx-current-main {
            align-items: flex-start;
          }

          .wx-current-temp {
            font-size: 43px;
          }

          .wx-current-icon {
            font-size: 52px;
          }
        }
      `}</style>

      <div className="wx-heading">
        <h1>🌦️ Weather Forecast</h1>
        <p>
          Explore current weather and the next 7 days for any destination.
        </p>
      </div>

      <form className="wx-search-card" onSubmit={searchWeather}>
        <label htmlFor="wx-destination">
          Enter city or travel destination
        </label>

        <div className="wx-search-row">
          <input
            id="wx-destination"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            placeholder="Example: Hyderabad, Srisailam, Goa"
          />

          <button type="submit" disabled={loading}>
            {loading ? "Searching..." : "Search weather"}
          </button>
        </div>

        {error && <div className="wx-error">{error}</div>}
      </form>

      {!weather && !loading && (
        <div className="wx-empty">
          <div className="wx-empty-icon">🌤️</div>
          <h3>Discover the weather at your destination</h3>
          <p>
            Search for a city to see current conditions, temperatures,
            rainfall chances and a 7-day forecast.
          </p>
        </div>
      )}

      {loading && (
        <div className="wx-empty">
          <div className="wx-empty-icon">🌍</div>
          <h3>Checking the weather...</h3>
          <p>Finding your destination and loading its forecast.</p>
        </div>
      )}

      {weather && current && daily && location && (
        <>
          <section className="wx-current">
            <div className="wx-location">
              {location.name}
              {location.admin1 ? `, ${location.admin1}` : ""}
              {location.country ? `, ${location.country}` : ""}
            </div>

            <div className="wx-current-main">
              <div>
                <div className="wx-current-temp">
                  {Math.round(current.temperature_2m)}°C
                </div>

                <div className="wx-current-description">
                  {weatherDescription(current.weather_code)}
                </div>

                <div className="wx-location">
                  Feels like {Math.round(current.apparent_temperature)}°C
                </div>
              </div>

              <div className="wx-current-icon">
                {weatherIcon(current.weather_code)}
              </div>
            </div>

            <div className="wx-current-stats">
              <div className="wx-current-stat">
                <span>Humidity</span>
                <strong>{current.relative_humidity_2m}%</strong>
              </div>

              <div className="wx-current-stat">
                <span>Wind speed</span>
                <strong>{current.wind_speed_10m} km/h</strong>
              </div>

              <div className="wx-current-stat">
                <span>Precipitation</span>
                <strong>{current.precipitation} mm</strong>
              </div>

              <div className="wx-current-stat">
                <span>Day status</span>
                <strong>{current.is_day ? "Daytime" : "Night"}</strong>
              </div>
            </div>
          </section>

          <h2 className="wx-section-title">
            7-day weather forecast
          </h2>

          <div className="wx-forecast-grid">
            {daily.time.map((date, index) => {
              const code = daily.weather_code[index];
              const rain = daily.precipitation_probability_max[index] ?? 0;
              const rainAmount = daily.rain_sum[index] ?? 0;
              const rainy = rain >= 50 || rainAmount >= 2;

              return (
                <article className="wx-day-card" key={date}>
                  <div className="wx-day-name">
                    {formatForecastDate(date)}
                  </div>

                  <div className="wx-day-icon">
                    {weatherIcon(code)}
                  </div>

                  <div className="wx-day-condition">
                    {weatherDescription(code)}
                  </div>

                  <div className="wx-day-temp">
                    {Math.round(daily.temperature_2m_max[index])}° /{" "}
                    {Math.round(daily.temperature_2m_min[index])}°C
                  </div>

                  <div className="wx-day-rain">
                    💧 {rain}% rain chance
                  </div>

                  {rainy && (
                    <div className="wx-day-rain-alert">
                      ⚠️ Rain alert
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <h2 className="wx-section-title">
            Sunrise and sunset
          </h2>

          <div className="wx-details">
            <div className="wx-detail-card">
              <span>🌅 Today's sunrise</span>
              <strong>{formatTime(daily.sunrise[0])}</strong>
            </div>

            <div className="wx-detail-card">
              <span>🌇 Today's sunset</span>
              <strong>{formatTime(daily.sunset[0])}</strong>
            </div>
          </div>

          <div className="wx-attribution">
            Weather information provided by Open-Meteo. Forecasts
            are estimates and can change. Rain alerts are informational;
            check local conditions before travelling or planning
            outdoor activities.
          </div>
        </>
      )}
    </div>
  );
}
