import { useState, type FormEvent } from "react";
import Dashboard from "./Dashboard";

type User = {
  id: number;
  name: string;
  email: string;
};

type AuthResponse = {
  message: string;
  token: string;
  user: User;
};

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

const css = `
@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800;900&family=DM+Sans:wght@400;500;600;700&display=swap');

* { box-sizing: border-box; }

html { scroll-behavior: smooth; }

body {
  margin: 0;
  min-width: 320px;
  font-family: 'DM Sans', Arial, sans-serif;
}

button, input { font: inherit; }
button { cursor: pointer; }

.travel-background {
  min-height: 100vh;
  padding: 4.5vw;
  background: #004b39;
}

.main-panel {
  min-height: 86vh;
  background: #f3f3f1;
  border: 7px solid white;
  border-radius: 32px;
  padding: 0 7.2%;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.navbar {
  height: 105px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.brand {
  color: #073f31;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 27px;
  font-weight: 900;
  text-decoration: none;
  letter-spacing: -1px;
}

.nav-links {
  display: flex;
  align-items: center;
  gap: 39px;
}

.nav-links a {
  color: #252b29;
  text-decoration: none;
  font-size: 14px;
  transition: color .2s;
}

.nav-links a:hover { color: #087454; }

.mobile-start { display: none; }

.hero-section {
  flex: 1;
  min-height: 620px;
  display: grid;
  grid-template-columns: 52% 48%;
  align-items: center;
  position: relative;
}

.hero-copy {
  z-index: 2;
  padding-bottom: 15px;
}

.hero-copy h1 {
  font-family: 'Barlow Condensed', Impact, sans-serif;
  color: #00503c;
  font-size: clamp(65px, 7.4vw, 112px);
  font-weight: 800;
  line-height: .88;
  letter-spacing: -2px;
  margin: 0 0 27px;
}

.hero-description {
  color: #646b68;
  font-size: 14px;
  line-height: 1.65;
  margin-bottom: 40px;
}

.start-button {
  border: 0;
  border-radius: 40px;
  background: #00503c;
  color: white;
  padding: 16px 25px;
  font-weight: 600;
  font-size: 14px;
  transition: background .2s, transform .2s;
}

.start-button:hover {
  background: #08765a;
  transform: translateY(-2px);
}

.hero-art {
  height: 540px;
  position: relative;
}

.photo-card {
  position: absolute;
  overflow: hidden;
  border: 7px solid white;
  border-radius: 27px;
  background: white;
  box-shadow: 0 5px 14px rgba(0,0,0,.05);
}

.photo-card img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}

.photo-card-back {
  width: 76%;
  height: 54%;
  left: 0;
  bottom: 4%;
  transform: rotate(-7deg);
  z-index: 1;
}

.photo-card-front {
  width: 78%;
  height: 59%;
  right: 0;
  top: 19%;
  transform: rotate(7deg);
  z-index: 2;
}

.sailboat {
  position: absolute;
  top: 0;
  left: 35%;
  z-index: 3;
  font-size: 55px;
  transform: rotate(-8deg);
}

.route {
  position: absolute;
  color: #d7b64b;
  font-size: 55px;
  z-index: 3;
}

.route-top {
  top: 10%;
  left: 49%;
  transform: rotate(40deg);
}

.route-bottom {
  bottom: 7%;
  right: 7%;
  transform: rotate(25deg);
}

.airplane {
  position: absolute;
  right: 1%;
  bottom: -3%;
  color: #7b8992;
  font-size: 65px;
  transform: rotate(18deg);
  z-index: 3;
}

.panel-footer {
  display: flex;
  justify-content: space-between;
  color: #789087;
  font-size: 10px;
  letter-spacing: 2px;
  padding: 15px 0 20px;
}

.mobile-eyebrow { display: none; }

.below-section {
  max-width: 1050px;
  margin: 100px auto;
  padding: 20px;
  text-align: center;
  color: white;
}

.eyebrow {
  color: #8bb8a8;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 2px;
}

.below-section h2 {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: clamp(38px, 5vw, 65px);
  margin: 15px 0;
}

.below-section > p:not(.eyebrow) {
  max-width: 650px;
  margin: 15px auto;
  color: #d2e1da;
  line-height: 1.8;
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
  margin-top: 45px;
  text-align: left;
}

.feature-grid article {
  padding: 30px;
  border: 1px solid rgba(255,255,255,.2);
  border-radius: 18px;
  background: rgba(255,255,255,.07);
}
.feature-grid span {
  color: #a6cbbb;
  font-size: 13px;
}

.feature-grid h3 { font-size: 22px; }

.feature-grid p {
  color: #d2e1da;
  line-height: 1.7;
}

.contact-section { padding-bottom: 90px; }

.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: rgba(0,35,26,.7);
  display: grid;
  place-items: center;
  padding: 20px;
}

.auth-modal {
  width: 100%;
  max-width: 430px;
  padding: 38px;
  background: #f8f8f5;
  border-radius: 22px;
  position: relative;
  color: #073f31;
}

.auth-modal h2 {
  font-size: 29px;
  margin: 10px 0;
}

.modal-description {
  color: #69736e;
  font-size: 14px;
  margin-bottom: 25px;
}

.close-modal {
  position: absolute;
  right: 20px;
  top: 15px;
  border: 0;
  background: none;
  font-size: 30px;
  color: #073f31;
}

.auth-modal label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 17px;
}

.auth-modal input {
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 13px;
  border: 1px solid #d6dfd9;
  border-radius: 9px;
  background: white;
  outline-color: #00503c;
}

.auth-submit {
  width: 100%;
  margin-top: 8px;
}

.form-message {
  color: #b42318;
  font-size: 13px;
}

.auth-switch {
  text-align: center;
  font-size: 13px;
  margin-top: 22px;
  color: #68736d;
}

.auth-switch button {
  border: 0;
  background: none;
  color: #00503c;
  font-weight: 700;
  margin-left: 5px;
}

@media (max-width: 850px) {
  .travel-background { padding: 15px; }

  .main-panel {
    padding: 0 6%;
    border-width: 5px;
    border-radius: 22px;
  }

  .navbar { height: 75px; }
  .nav-links { gap: 15px; }

  .nav-links a { font-size: 12px; }

  .hero-section {
    grid-template-columns: 1fr;
    padding-top: 50px;
  }

  .hero-copy h1 {
    font-size: clamp(55px, 11vw, 85px);
  }

  .hero-art {
    height: 430px;
    max-width: 570px;
    width: 100%;
    margin: 30px auto;
  }

  .feature-grid { grid-template-columns: 1fr; }
}

@media (max-width: 560px) {
  .travel-background { padding: 8px; }

  .main-panel {
    padding: 0 6%;
    min-height: auto;
  }

  .brand { font-size: 24px; }
  .nav-links { display: none; }

  .mobile-start {
    display: block;
    border: 0;
    background: #00503c;
    color: white;
    border-radius: 25px;
    padding: 10px 17px;
  }

  .hero-section {
    padding-top: 45px;
    min-height: auto;
  }

  .mobile-eyebrow {
    display: block;
    font-size: 11px;
    letter-spacing: 2px;
    color: #52796f;
    font-weight: 700;
  }

  .hero-copy h1 {
    font-size: clamp(49px, 12vw, 68px);
    letter-spacing: -1px;
  }

  .hero-description { font-size: 13px; }
  .desktop-break { display: none; }

  .hero-art {
    height: 320px;
    margin: 20px auto;
  }

  .photo-card {
    border-width: 5px;
    border-radius: 17px;
  }

  .sailboat { font-size: 37px; }
  .airplane { font-size: 45px; }

  .panel-footer {
    font-size: 8px;
    letter-spacing: 1px;
  }

  .auth-modal { padding: 28px 22px; }
}
`;
export default function App() {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const savedUser = localStorage.getItem("travel_user");
      const token = localStorage.getItem("travexa_token");

      if (savedUser && token) {
        return JSON.parse(savedUser) as User;
      }
    } catch {
      localStorage.removeItem("travel_user");
      localStorage.removeItem("travexa_token");
    }

    return null;
  });

  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<
    "register" | "login"
  >("register");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  function openAuth() {
    const savedUser = localStorage.getItem("travel_user");
    const token = localStorage.getItem("travexa_token");

    setAuthMode(
      savedUser && token ? "login" : "register"
    );

    setShowAuth(true);
    setMessage("");
  }

  async function authenticate(
    endpoint: "register" | "login",
    credentials: Record<string, string>
  ): Promise<AuthResponse> {
    const response = await fetch(
      `${API_BASE_URL}/api/auth/${endpoint}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(credentials),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Authentication failed."
      );
    }

    return data as AuthResponse;
  }

  async function register(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (
      !normalizedName ||
      !normalizedEmail ||
      !password
    ) {
      setMessage("Please complete all fields.");
      return;
    }

    if (password.length < 8) {
      setMessage(
        "Password must contain at least 8 characters."
      );
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      await authenticate("register", {
        name: normalizedName,
        email: normalizedEmail,
        password,
      });

      // Register creates the account.
      // Login returns the JWT token for API access.
      const result = await authenticate("login", {
        email: normalizedEmail,
        password,
      });

      localStorage.setItem(
        "travexa_token",
        result.token
      );

      localStorage.setItem(
        "travel_user",
        JSON.stringify(result.user)
      );

      setUser(result.user);
      setShowAuth(false);
      setPassword("");
      setName("");
      setEmail("");
      setMessage("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to create your account."
      );
    } finally {
      setLoading(false);
    }
  }

  async function login(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setMessage("");

    try {
      const result = await authenticate("login", {
        email: email.trim().toLowerCase(),
        password,
      });

      localStorage.setItem(
        "travexa_token",
        result.token
      );

      localStorage.setItem(
        "travel_user",
        JSON.stringify(result.user)
      );

      setUser(result.user);
      setShowAuth(false);
      setPassword("");
      setMessage("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to log in."
      );
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem("travexa_token");
    localStorage.removeItem("travel_user");
    localStorage.removeItem("travel_demo_password");

    setUser(null);
    setShowAuth(false);
    setPassword("");
    setMessage("");
  }
  return (
    <>
      <style>{css}</style>

      {user ? (
        <Dashboard
          name={user.name}
          onLogout={logout}
        />
      ) : (
        <div className="travel-background" id="home">
          <div className="main-panel">
            <nav className="navbar">
              <a href="#home" className="brand">
                TRAVEXA
              </a>

              <div className="nav-links">
                <a href="#about">About</a>
                <a href="#journeys">Journeys</a>
                <a href="#destinations">Destinations</a>
                <a href="#journal">Journal</a>
                <a href="#contact">Contact</a>
              </div>

              <button
                className="mobile-start"
                onClick={openAuth}
              >
                Start
              </button>
            </nav>

            <section className="hero-section">
              <div className="hero-copy">
                <p className="mobile-eyebrow">
                  YOUR WORLD. YOUR WAY.
                </p>

                <h1>
                  TRAVEL, DESIGNED
                  <br />
                  AROUND YOU.
                </h1>

                <p className="hero-description">
                  We design meaningful trips shaped by pace,
                  culture, and personal
                  <br className="desktop-break" />
                  taste — not templates.
                </p>

                <button
                  className="start-button"
                  onClick={openAuth}
                >
                  Start your journey
                </button>
              </div>

              <div className="hero-art">
                <div className="sailboat">⛵</div>
                <div className="route route-top">〰</div>

                <div className="photo-card photo-card-back">
                  <img
                    src="https://images.unsplash.com/photo-1510414842594-a61c69b5ae57?auto=format&fit=crop&w=1000&q=85"
                    alt="Tropical island and turquoise ocean"
                  />
                </div>

                <div className="photo-card photo-card-front">
                  <img
                    src="https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1100&q=85"
                    alt="Mountain lake"
                  />
                </div>

                <div className="route route-bottom">〰</div>
                <div className="airplane">✈</div>
              </div>
            </section>

            <div className="panel-footer">
              <span>GO BEYOND THE ORDINARY.</span>
              <span>MAKE EVERY JOURNEY YOURS.</span>
            </div>
          </div>

          <section className="below-section" id="about">
            <p className="eyebrow">
              A DIFFERENT WAY TO TRAVEL
            </p>

            <h2>Travel should feel like yours.</h2>

            <p>
              Every traveller is different. Your plans should be too.
              Build trips around the places, experiences and pace you love.
            </p>
          </section>

          <section className="below-section" id="journeys">
            <p className="eyebrow">
              YOUR JOURNEY, YOUR RULES
            </p>

            <h2>Thoughtful planning. Beautiful journeys.</h2>

            <div className="feature-grid">
              <article>
                <span>01</span>
                <h3>Discover</h3>
                <p>
                  Find places that inspire your next adventure.
                </p>
              </article>

              <article id="destinations">
                <span>02</span>
                <h3>Design</h3>
                <p>
                  Shape your journey around your interests and budget.
                </p>
              </article>

              <article id="journal">
                <span>03</span>
                <h3>Experience</h3>
                <p>
                  Keep your plans together and make memories.
                </p>
              </article>
            </div>
          </section>

          <section
            className="below-section contact-section"
            id="contact"
          >
            <p className="eyebrow">READY TO EXPLORE?</p>
            <h2>Your next story starts here.</h2>

            <button
              className="start-button"
              onClick={openAuth}
            >
              Start your journey
            </button>
          </section>

          {showAuth && (
            <div
              className="modal-overlay"
              onClick={() => setShowAuth(false)}
            >
              <section
                className="auth-modal"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  className="close-modal"
                  onClick={() => setShowAuth(false)}
                  aria-label="Close"
                >
                  ×
                </button>

                <p className="eyebrow">
                  WELCOME TO TRAVEXA
                </p>

                <h2>
                  {authMode === "register"
                    ? "Create your account"
                    : "Welcome back"}
                </h2>

                <p className="modal-description">
                  {authMode === "register"
                    ? "Let's begin planning your next journey."
                    : "Continue your travel story."}
                </p>

                <form
                  onSubmit={
                    authMode === "register"
                      ? register
                      : login
                  }
                >
                  {authMode === "register" && (
                    <label>
                      Full name
                      <input
                        value={name}
                        onChange={(event) =>
                          setName(event.target.value)
                        }
                        placeholder="Your name"
                        required
                      />
                    </label>
                  )}

                  <label>
                    Email address
                    <input
                      type="email"
                      value={email}
                      onChange={(event) =>
                        setEmail(event.target.value)
                      }
                      placeholder="you@example.com"
                      required
                    />
                  </label>

                  <label>
                    Password
                    <input
                      type="password"
                      value={password}
                      onChange={(event) =>
                        setPassword(event.target.value)
                      }
                      placeholder="Enter password"
                      required
                    />
                  </label>

                  {message && (
                    <p className="form-message">
                      {message}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="start-button auth-submit"
                    disabled={loading}
                  >
                    {loading
                      ? "Please wait..."
                      : authMode === "register"
                        ? "Create account"
                        : "Log in"}
                  </button>
                </form>

                <p className="auth-switch">
                  {authMode === "register"
                    ? "Already have an account?"
                    : "New to Travexa?"}

                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode(
                        authMode === "register"
                          ? "login"
                          : "register"
                      );

                      setMessage("");
                    }}
                  >
                    {authMode === "register"
                      ? "Log in"
                      : "Sign up"}
                  </button>
                </p>
              </section>
            </div>
          )}
        </div>
      )}
    </>
  );
}