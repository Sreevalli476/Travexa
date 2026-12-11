
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { PrismaClient } from "./generated/prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

dotenv.config();

const { Pool } = pg;
const app = express();

app.use(cors());
app.use(express.json());

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing from .env");
  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is missing from .env");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

console.log("PRISMA USER DELEGATE:", typeof prisma.user);
console.log("PRISMA TRIP DELEGATE:", typeof prisma.trip);

// ======================================
// LIVE TRAVEL DATA HELPERS
// ======================================

const geocodeCache = new Map();
const travelCache = new Map();

let lastGeocodeRequest = 0;

async function fetchJSON(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    throw new Error(
      `External service returned HTTP ${response.status}`
    );
  }

  return response.json();
}

async function geocodeDestination(destination) {
  const key = destination.trim().toLowerCase();

  if (geocodeCache.has(key)) {
    return geocodeCache.get(key);
  }

  // Respect the public Nominatim request limit.
  const waitTime = Math.max(
    0,
    1200 - (Date.now() - lastGeocodeRequest)
  );

  if (waitTime > 0) {
    await new Promise((resolve) =>
      setTimeout(resolve, waitTime)
    );
  }

  lastGeocodeRequest = Date.now();

  const url = new URL(
    "https://nominatim.openstreetmap.org/search"
  );

  url.searchParams.set("q", destination);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");

  const results = await fetchJSON(url, {
    headers: {
      "User-Agent": "TRAVEXA-TravelPlanner/1.0",
      Accept: "application/json",
    },
  });

  if (!results.length) {
    throw new Error(
      "Destination not found. Try a more specific city or location."
    );
  }

  const location = {
    name: results[0].display_name,
    latitude: Number(results[0].lat),
    longitude: Number(results[0].lon),
  };

  geocodeCache.set(key, location);
  return location;
}

// ======================================
// OVERPASS LIVE PLACES SEARCH
// ======================================

function buildOverpassQuery(latitude, longitude, radius) {
  return `
    [out:json][timeout:20];

    (
      nwr(around:${radius},${latitude},${longitude})
        [tourism~"^(attraction|museum|gallery|hotel|hostel|guest_house|motel|apartment|chalet|camp_site)$"];

      nwr(around:${radius},${latitude},${longitude})
        [amenity~"^(place_of_worship|museum|hotel|hostel|guest_house|motel)$"];

      nwr(around:${radius},${latitude},${longitude})
        [historic];

      nwr(around:${radius},${latitude},${longitude})
        [natural~"^(waterfall|beach|cave|peak)$"];

      nwr(around:${radius},${latitude},${longitude})
        [leisure~"^(park|garden|nature_reserve)$"];
    );

    out center tags;
  `;
}

function getCategory(tags) {
  if (
    tags.tourism === "hotel" ||
    tags.tourism === "hostel" ||
    tags.tourism === "guest_house" ||
    tags.tourism === "motel" ||
    tags.tourism === "apartment" ||
    tags.tourism === "chalet" ||
    tags.tourism === "camp_site" ||
    tags.amenity === "hotel" ||
    tags.amenity === "hostel" ||
    tags.amenity === "guest_house" ||
    tags.amenity === "motel"
  ) {
    return "Accommodation";
  }

  if (
    tags.tourism === "museum" ||
    tags.amenity === "museum"
  ) {
    return "Museum";
  }

  if (
    tags.amenity === "place_of_worship"
  ) {
    return "Temple / Place of Worship";
  }

  if (tags.historic) {
    return "Historical Place";
  }

  if (tags.natural === "waterfall") {
    return "Waterfall";
  }

  if (tags.natural === "cave") {
    return "Cave";
  }

  if (tags.natural === "peak") {
    return "Mountain / Viewpoint";
  }

  if (tags.leisure) {
    return "Park / Garden";
  }

  if (tags.tourism === "gallery") {
    return "Gallery";
  }

  return "Tourist Attraction";
}

function formatPlace(element) {
  const tags = element.tags || {};

  const latitude =
    element.lat ?? element.center?.lat;

  const longitude =
    element.lon ?? element.center?.lon;

  if (
    latitude === undefined ||
    longitude === undefined ||
    !tags.name
  ) {
    return null;
  }

  const address = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"],
    tags["addr:city"] || tags["addr:town"],
    tags["addr:state"],
  ]
    .filter(Boolean)
    .join(", ");

  const image = tags.image
    ? tags.image
    : tags.wikimedia_commons
      ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(
          tags.wikimedia_commons.replace("File:", "")
        )}`
      : null;

  return {
    id: `${element.type}-${element.id}`,
    name: tags.name,
    category: getCategory(tags),
    latitude: Number(latitude),
    longitude: Number(longitude),
    address: address || "Address not listed in OpenStreetMap",
    description:
      tags.description ||
      tags["description:en"] ||
      "Description not available in OpenStreetMap.",
    openingHours: tags.opening_hours || null,
    website: tags.website || tags["contact:website"] || null,
    phone: tags.phone || tags["contact:phone"] || null,
    image,
    stars: tags.stars || null,
    mapsUrl:
      `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`,
    directionsUrl:
      `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`,
    bookingUrl:
      getCategory(tags) === "Accommodation"
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            tags.name + " " + address
          )}`
        : null,
    dataSource: "OpenStreetMap",
  };
}

async function findNearbyPlaces(location, radius = 10000) {
  const cacheKey =
    `${location.latitude},${location.longitude},${radius}`;

  // Return cached results if available
  if (travelCache.has(cacheKey)) {
    return travelCache.get(cacheKey);
  }

  const query = buildOverpassQuery(
    location.latitude,
    location.longitude,
    radius
  );

  // Try multiple public Overpass servers
  const endpoints = [
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];

  let data = null;
  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      console.log("Trying Overpass endpoint:", endpoint);

      const response = await fetchJSON(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "TRAVEXA-TravelPlanner/1.0",
          "Accept": "application/json",
        },
        body: new URLSearchParams({
          data: query,
        }),
      });

      // Reject unexpected response formats
      if (!response || !Array.isArray(response.elements)) {
        throw new Error(
          "Invalid Overpass response: expected JSON with an elements array."
        );
      }

      data = response;

      console.log(
        `Overpass success: ${data.elements.length} records received.`
      );

      break;
    } catch (error) {
      lastError = error;

      console.error(
        "Overpass endpoint failed:",
        endpoint,
        error.message
      );

      // Brief pause before trying the next server
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  // All endpoints failed
  if (!data) {
    console.error("All Overpass endpoints failed:", lastError?.message);

    throw new Error(
      "Live places are temporarily unavailable. Please try again shortly."
    );
  }

  // Convert API records into TRAVEXA place objects
  const unique = new Map();

  for (const element of data.elements) {
    const place = formatPlace(element);

    if (place) {
      unique.set(place.id, place);
    }
  }

  const places = Array.from(unique.values());

  // Cache only successful responses
  travelCache.set(cacheKey, places);

  console.log(`TRAVEXA: ${places.length} places processed.`);

  return places;
}


// ======================================
// ROOT ROUTE
// ======================================

app.get("/", (req, res) => {
  res.json({
    message: "TRAVEXA Travel API is running",
    services: [
      "/api/travel/places",
      "/api/travel/weather",
      "/api/travel/route",
    ],
  });
});

// ======================================
// REGISTER
// ======================================

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email and password are required",
      });
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
      },
    });

    return res.status(201).json({
      message: "User registered successfully",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Server error",
      error: error.message,
    });
  }
});

// ======================================
// LOGIN
// ======================================

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const passwordMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatch) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      {
        userId: user.id,
        email: user.email,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    return res.json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "Server error",
      error: error.message,
    });
  }
});

// ======================================
// JWT AUTHENTICATION
// ======================================

function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        message: "Authorization token required",
      });
    }

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Invalid authorization format",
      });
    }

    const token = authHeader.substring(7);

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
}

// ======================================
// CREATE TRIP
// ======================================

app.post("/api/trips", authenticateToken, async (req, res) => {
  try {
    const {
      destination,
      startDate,
      endDate,
      budget,
      travelers,
      interests,
    } = req.body;

    if (
      !destination ||
      !startDate ||
      !endDate ||
      !budget ||
      !travelers ||
      !interests
    ) {
      return res.status(400).json({
        message: "All trip fields are required",
      });
    }

    const trip = await prisma.trip.create({
      data: {
        destination,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        budget: Number(budget),
        travelers: Number(travelers),
        interests,
        userId: req.user.userId,
      },
    });

    return res.status(201).json({
      message: "Trip created successfully",
      trip,
    });
  } catch (error) {
    console.error("Create trip error:", error);

    return res.status(500).json({
      message: "Failed to create trip",
      error: error.message,
    });
  }
});

// ======================================
// GET USER TRIPS
// ======================================

app.get("/api/trips", authenticateToken, async (req, res) => {
  try {
    const trips = await prisma.$queryRaw`
      SELECT
        id,
        destination,
        "startDate",
        "endDate",
        budget,
        travelers,
        interests,
        "createdAt",
        "userId"
      FROM "Trip"
      WHERE "userId" = ${Number(req.user.userId)}
      ORDER BY "createdAt" DESC
    `;

    return res.json({ trips });
  } catch (error) {
    console.error("Get trips error:", error);

    return res.status(500).json({
      message: "Failed to fetch trips",
      error: error.message,
    });
  }
});

// ======================================
// LIVE PLACES AND ACCOMMODATION SEARCH
// ======================================

app.get("/api/travel/places", async (req, res) => {
  try {
    const destination = String(
      req.query.destination || ""
    ).trim();

    const type = String(req.query.type || "all");

    const radiusValue = Number(req.query.radius || 10000);

    if (!destination || destination.length > 150) {
      return res.status(400).json({
        message: "Enter a valid destination.",
      });
    }

    if (!["all", "places", "accommodation"].includes(type)) {
      return res.status(400).json({
        message: "Invalid search type.",
      });
    }

    const radius = Math.min(
      Math.max(
        Number.isFinite(radiusValue) ? radiusValue : 10000,
        1000
      ),
      20000
    );

    const location = await geocodeDestination(destination);
    const results = await findNearbyPlaces(location, radius);

    const places = results.filter(
      (item) => item.category !== "Accommodation"
    );

    const accommodations = results.filter(
      (item) => item.category === "Accommodation"
    );

    const selected =
      type === "places"
        ? places
        : type === "accommodation"
          ? accommodations
          : results;

    return res.json({
      destination: location.name,
      center: {
        latitude: location.latitude,
        longitude: location.longitude,
      },
      radiusMeters: radius,
      total: selected.length,
      places:
        type === "accommodation" ? [] : places,
      accommodations:
        type === "places" ? [] : accommodations,
      results: selected,
      source: "OpenStreetMap / Overpass API",
      notice:
        "Listings depend on OpenStreetMap coverage. Hotel prices and room availability are not verified.",
    });
  } catch (error) {
    console.error("Live places error:", error);

    return res.status(502).json({
      message: error.message || "Unable to load places.",
    });
  }
});

// ======================================
// WEATHER FORECAST
// ======================================

app.get("/api/travel/weather", async (req, res) => {
  try {
    const destination = String(
      req.query.destination || ""
    ).trim();

    if (!destination) {
      return res.status(400).json({
        message: "Destination is required.",
      });
    }

    const location = await geocodeDestination(destination);

    const url = new URL(
      "https://api.open-meteo.com/v1/forecast"
    );

    url.searchParams.set(
      "latitude",
      String(location.latitude)
    );

    url.searchParams.set(
      "longitude",
      String(location.longitude)
    );

    url.searchParams.set(
      "daily",
      "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code"
    );

    url.searchParams.set("timezone", "auto");
    url.searchParams.set("forecast_days", "7");

    const weather = await fetchJSON(url);

    return res.json({
      destination: location.name,
      location: {
        latitude: location.latitude,
        longitude: location.longitude,
      },
      weather,
      source: "Open-Meteo",
    });
  } catch (error) {
    console.error("Weather error:", error);

    return res.status(502).json({
      message: error.message || "Unable to load weather.",
    });
  }
});

// ======================================
// DRIVING ROUTE
// ======================================

app.get("/api/travel/route", async (req, res) => {
  try {
    const startLat = Number(req.query.startLat);
    const startLon = Number(req.query.startLon);
    const endLat = Number(req.query.endLat);
    const endLon = Number(req.query.endLon);

    const coordinates = [
      startLat,
      startLon,
      endLat,
      endLon,
    ];

    if (
      coordinates.some((value) => !Number.isFinite(value)) ||
      Math.abs(startLat) > 90 ||
      Math.abs(endLat) > 90 ||
      Math.abs(startLon) > 180 ||
      Math.abs(endLon) > 180
    ) {
      return res.status(400).json({
        message: "Valid start and destination coordinates are required.",
      });
    }

    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${startLon},${startLat};${endLon},${endLat}`;

    const route = await fetchJSON(
      `${url}?overview=full&geometries=geojson`
    );

    if (
      route.code !== "Ok" ||
      !route.routes?.length
    ) {
      return res.status(404).json({
        message: "No driving route found.",
      });
    }

    const selectedRoute = route.routes[0];

    return res.json({
      distanceKm: Number(
        (selectedRoute.distance / 1000).toFixed(2)
      ),
      durationMinutes: Math.round(
        selectedRoute.duration / 60
      ),
      geometry: selectedRoute.geometry,
      source: "OSRM",
      notice:
        "Route estimates are approximate and may not reflect live traffic.",
    });
  } catch (error) {
    console.error("Route error:", error);

    return res.status(502).json({
      message: error.message || "Unable to calculate route.",
    });
  }
});

// ======================================
// START SERVER
// ======================================

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log("");
  console.log("==============================");
  console.log("TRAVEXA TRAVEL BACKEND");
  console.log("==============================");
  console.log(`Server running on http://localhost:${PORT}`);
  console.log("Live places API: /api/travel/places");
  console.log("Weather API: /api/travel/weather");
  console.log("Route API: /api/travel/route");
  console.log("==============================");
  console.log("");
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  await pool.end();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
