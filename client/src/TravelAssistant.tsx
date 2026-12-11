
import { useState, type FormEvent } from "react";

type Place = {
  id: string;
  name: string;
  category: string;
  address: string;
  description: string;
  openingHours?: string | null;
  website?: string | null;
  latitude: number;
  longitude: number;
  mapsUrl: string;
  directionsUrl: string;
  dataSource: string;
};

type AssistantResponse = {
  destination: string;
  question: string;
  answer: string;
  sources: Place[];
  source: string;
  method: string;
  notice: string;
};

export default function TravelAssistant() {
  const [destination, setDestination] = useState("");
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState<AssistantResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function askAssistant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!destination.trim() || !question.trim()) {
      setError("Please enter a destination and your question.");
      return;
    }

    setLoading(true);
    setError("");
    setResponse(null);

    try {
      const result = await fetch(
        "http://localhost:5000/api/travel/assistant",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            destination: destination.trim(),
            question: question.trim(),
          }),
        }
      );

      const data = await result.json();

      if (!result.ok) {
        throw new Error(data.message || "Unable to get travel recommendations.");
      }

      setResponse(data as AssistantResponse);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to connect to the Travel Assistant. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="ta-page">
      <style>{`
        .ta-page {
          color: #24342d;
          font-family: 'DM Sans', Arial, sans-serif;
        }

        .ta-hero {
          padding: 30px;
          border-radius: 18px;
          color: white;
          background: linear-gradient(120deg, #174c39, #32775b);
        }

        .ta-hero small {
          color: #c0d9c8;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 2px;
        }

        .ta-hero h1 {
          margin: 12px 0;
          font-size: 30px;
        }

        .ta-hero p {
          max-width: 650px;
          color: #e0ece3;
          line-height: 1.7;
          font-size: 14px;
        }

        .ta-form {
          display: grid;
          gap: 16px;
          margin: 25px 0;
          padding: 25px;
          border: 1px solid #e5ebe5;
          border-radius: 16px;
          background: white;
        }

        .ta-form label {
          display: block;
          margin-bottom: 8px;
          color: #53645a;
          font-size: 13px;
          font-weight: 700;
        }

        .ta-form input,
        .ta-form textarea {
          width: 100%;
          padding: 13px;
          border: 1px solid #dce5dd;
          border-radius: 9px;
          outline: none;
          color: #24342d;
          background: #fff;
          font: inherit;
        }

        .ta-form input:focus,
        .ta-form textarea:focus {
          border-color: #367b5a;
          box-shadow: 0 0 0 3px rgba(54,123,90,.1);
        }

        .ta-form textarea {
          min-height: 105px;
          resize: vertical;
        }

        .ta-submit {
          width: fit-content;
          border: 0;
          border-radius: 9px;
          padding: 13px 20px;
          color: white;
          background: #17513d;
          font-weight: 700;
          cursor: pointer;
        }

        .ta-submit:disabled {
          opacity: .6;
          cursor: not-allowed;
        }

        .ta-error {
          padding: 13px;
          border-radius: 9px;
          color: #a52f2a;
          background: #fff0ee;
          font-size: 13px;
        }

        .ta-answer {
          margin: 25px 0;
          padding: 24px;
          border: 1px solid #dce9df;
          border-radius: 15px;
          background: #f0f6f0;
          line-height: 1.7;
        }

        .ta-answer h2 {
          margin-top: 0;
          color: #174b38;
        }

        .ta-results-heading {
          margin: 30px 0 15px;
          font-size: 21px;
        }

        .ta-results {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 15px;
        }

        .ta-card {
          padding: 20px;
          border: 1px solid #e5ebe5;
          border-radius: 13px;
          background: white;
          min-width: 0;
        }

        .ta-card h3 {
          margin: 0 0 10px;
          color: #174b38;
          font-size: 17px;
        }

        .ta-category {
          display: inline-block;
          margin-bottom: 10px;
          padding: 5px 9px;
          border-radius: 20px;
          color: #28604d;
          background: #e5eee7;
          font-size: 11px;
          font-weight: 700;
        }

        .ta-card p {
          color: #718078;
          font-size: 13px;
          line-height: 1.6;
          overflow-wrap: anywhere;
        }

        .ta-links {
          display: flex;
          flex-wrap: wrap;
          gap: 14px;
          margin-top: 15px;
        }

        .ta-links a {
          color: #176044;
          font-size: 12px;
          font-weight: 700;
          text-decoration: none;
        }

        .ta-links a:hover {
          text-decoration: underline;
        }

        .ta-notice {
          margin-top: 22px;
          color: #819087;
          font-size: 12px;
          line-height: 1.6;
        }

        .ta-empty {
          padding: 35px;
          border: 1px dashed #cbd8ce;
          border-radius: 14px;
          background: white;
          text-align: center;
          color: #718078;
        }

        @media(max-width: 650px) {
          .ta-results {
            grid-template-columns: 1fr;
          }

          .ta-hero {
            padding: 23px;
          }

          .ta-hero h1 {
            font-size: 25px;
          }

          .ta-form {
            padding: 18px;
          }
        }
      `}</style>

      <section className="ta-hero">
        <small>YOUR PERSONAL TRAVEL GUIDE</small>
        <h1>Travel Assistant ✨</h1>
        <p>
          Ask questions about destinations, temples, accommodation,
          restaurants and attractions. Get recommendations based on
          available live travel place records.
        </p>
      </section>

      <form className="ta-form" onSubmit={askAssistant}>
        <div>
          <label htmlFor="ta-destination">Travel destination</label>
          <input
            id="ta-destination"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            placeholder="Example: Srisailam, Goa, Hyderabad"
            required
          />
        </div>

        <div>
          <label htmlFor="ta-question">What would you like to know?</label>
          <textarea
            id="ta-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Example: Show me temples and accommodation"
            required
          />
        </div>

        <button className="ta-submit" type="submit" disabled={loading}>
          {loading ? "Finding recommendations..." : "Ask Travel Assistant →"}
        </button>

        {error && <div className="ta-error">{error}</div>}
      </form>

      {response && (
        <>
          <section className="ta-answer">
            <h2>Travel Assistant Response</h2>
            <p>{response.answer}</p>
            <p>
              <strong>Destination:</strong> {response.destination}
            </p>
          </section>

          <h2 className="ta-results-heading">
            Recommended Places ({response.sources?.length ?? 0})
          </h2>

          {response.sources?.length ? (
            <div className="ta-results">
              {response.sources.map((place) => (
                <article className="ta-card" key={place.id}>
                  <span className="ta-category">{place.category}</span>
                  <h3>{place.name}</h3>
                  <p>{place.description}</p>
                  <p>
                    <strong>Address:</strong> {place.address}
                  </p>

                  {place.openingHours && (
                    <p>
                      <strong>Opening hours:</strong> {place.openingHours}
                    </p>
                  )}

                  <div className="ta-links">
                    <a
                      href={place.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View map ↗
                    </a>

                    <a
                      href={place.directionsUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Get directions ↗
                    </a>

                    {place.website && (
                      <a
                        href={place.website}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Website ↗
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="ta-empty">
              No matching places were found for this question.
            </div>
          )}

          <p className="ta-notice">
            Source: {response.source} · Method: {response.method}
            <br />
            {response.notice}
          </p>
        </>
      )}
    </div>
  );
}
