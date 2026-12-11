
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
app.use(express.json({ limit: "1mb" }));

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

const GEOCODE_CACHE_TTL = 24 * 60 * 60 * 1000;
const TRAVEL_CACHE_TTL = 10 * 60 * 1000;
const STALE_CACHE_TTL = 6 * 60 * 60 * 1000;

let lastGeocodeRequest = 0;

// ======================================
// SAFE JSON FETCH
// ======================================

async function fetchJSON(url, options = {}, timeoutMs = 30000) {
  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });

    const responseText = await response.text();

    if (!response.ok) {
      throw new Error(
        `External service returned HTTP ${response.status}: ` +
        responseText.slice(0, 200)
      );
    }

    if (!responseText.trim()) {
      throw new Error("External service returned an empty response.");
    }

    try {
      return JSON.parse(responseText);
    } catch {
      const preview = responseText
        .replace(/\s+/g, " ")
        .slice(0, 150);

      throw new Error(
        `External service returned non-JSON data: ${preview}`
      );
    }
  } finally {
    clearTimeout(timeout);
  }
}

// ======================================
// GEOCODING WITH DESTINATION BOUNDARIES
// ======================================

async function geocodeDestination(destination) {
  const key = destination.trim().toLowerCase();

  const cached = geocodeCache.get(key);

  if (
    cached &&
    Date.now() - cached.fetchedAt < GEOCODE_CACHE_TTL
  ) {
    return cached.location;
  }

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

  const results = await fetchJSON(
    url,
    {
      headers: {
        "User-Agent": "TRAVEXA-TravelPlanner/1.0",
        Accept: "application/json",
      },
    },
    20000
  );

  if (!Array.isArray(results) || !results.length) {
    throw new Error(
      "Destination not found. Try a more specific city or location."
    );
  }

  const result = results[0];

  const latitude = Number(result.lat);
  const longitude = Number(result.lon);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    throw new Error("Invalid destination coordinates.");
  }

  let boundingBox = null;

  if (
    Array.isArray(result.boundingbox) &&
    result.boundingbox.length === 4
  ) {
    const [south, north, west, east] =
      result.boundingbox.map(Number);

    if (
      [south, north, west, east].every(Number.isFinite) &&
      south <= north &&
      west <= east
    ) {
      boundingBox = { south, north, west, east };
    }
  }

  let areaId = null;

  if (result.osm_type === "relation" && result.osm_id) {
    areaId = 3600000000 + Number(result.osm_id);
  } else if (result.osm_type === "way" && result.osm_id) {
    areaId = 2400000000 + Number(result.osm_id);
  }

  const location = {
    name: result.display_name,
    latitude,
    longitude,
    boundingBox,
    osmType: result.osm_type || null,
    osmId: result.osm_id || null,
    areaId: Number.isSafeInteger(areaId) ? areaId : null,
    placeClass: result.class || null,
    placeType: result.type || null,
  };

  geocodeCache.set(key, {
    location,
    fetchedAt: Date.now(),
  });

  return location;
}

// ======================================
// OVERPASS QUERY BUILDERS
// ======================================

function buildOverpassSelectors() {
  return `
    nwr(AREA_FILTER)
      [tourism~"^(attraction|museum|gallery|hotel|hostel|guest_house|motel|apartment|chalet|camp_site)$"];

    nwr(AREA_FILTER)
      [amenity~"^(place_of_worship|museum|hotel|hostel|guest_house|motel)$"];

    nwr(AREA_FILTER)
      [historic];

    nwr(AREA_FILTER)
      [natural~"^(waterfall|beach|cave|peak)$"];

    nwr(AREA_FILTER)
      [leisure~"^(park|garden|nature_reserve)$"];
  `;
}

function buildOverpassQuery(location, radius) {
  const selectors = buildOverpassSelectors();

  if (location.areaId) {
    const areaSelectors = selectors.replaceAll(
      "AREA_FILTER",
      "area.searchArea"
    );

    return `
      [out:json][timeout:45];

      area(${location.areaId})->.searchArea;

      (
        ${areaSelectors}
      );

      out center tags;
    `;
  }

  if (location.boundingBox) {
    const { south, west, north, east } =
      location.boundingBox;

    const bbox = `${south},${west},${north},${east}`;

    const bboxSelectors = selectors.replaceAll(
      "AREA_FILTER",
      bbox
    );

    return `
      [out:json][timeout:45];

      (
        ${bboxSelectors}
      );

      out center tags;
    `;
  }

  const radiusSelectors = selectors.replaceAll(
    "AREA_FILTER",
    `around:${radius},${location.latitude},${location.longitude}`
  );

  return `
    [out:json][timeout:30];

    (
      ${radiusSelectors}
    );

    out center tags;
  `;
}

// ======================================
// CATEGORY DETECTION
// ======================================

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

  if (tags.amenity === "place_of_worship") {
    return "Temple / Place of Worship";
  }

  if (tags.historic) {
    return "Historical Place";
  }

  if (tags.natural === "waterfall") {
    return "Waterfall";
  }

  if (tags.natural === "beach") {
    return "Beach";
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

// ======================================
// FORMAT PLACE
// ======================================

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

  const category = getCategory(tags);

  return {
    id: `${element.type}-${element.id}`,
    name: tags.name,
    category,

    latitude: Number(latitude),
    longitude: Number(longitude),

    address:
      address || "Address not listed in OpenStreetMap",

    description:
      tags.description ||
      tags["description:en"] ||
      "Description not available in OpenStreetMap.",

    openingHours: tags.opening_hours || null,

    website:
      tags.website ||
      tags["contact:website"] ||
      null,

    phone:
      tags.phone ||
      tags["contact:phone"] ||
      null,

    image,
    stars: tags.stars || null,

    mapsUrl:
      `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`,

    directionsUrl:
      `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`,

    bookingUrl:
      category === "Accommodation"
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            tags.name + " " + address
          )}`
        : null,

    dataSource: "OpenStreetMap",
  };
}

// ======================================
// NEARBY PLACES SEARCH
// ======================================

async function findNearbyPlaces(location, radius = 10000) {
  const cacheKey = location.areaId
    ? `area-${location.areaId}`
    : location.boundingBox
      ? `bbox-${Object.values(location.boundingBox).join(",")}`
      : `${location.latitude},${location.longitude},${radius}`;

  const cached = travelCache.get(cacheKey);

  if (
    cached &&
    Date.now() - cached.fetchedAt < TRAVEL_CACHE_TTL
  ) {
    console.log("TRAVEXA: Returning cached travel results.");
    return cached.places;
  }

  const query = buildOverpassQuery(location, radius);

  const endpoints = [
    "https://ovp.dresel.systems/api-as/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];

  let data = null;
  let lastError = null;

  for (const endpoint of endpoints) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        console.log(
          `Trying Overpass endpoint: ${endpoint} (attempt ${attempt + 1})`
        );

        const response = await fetchJSON(
          endpoint,
          {
            method: "POST",

            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              "User-Agent": "TRAVEXA-TravelPlanner/1.0",
              Accept: "application/json",
            },

            body: new URLSearchParams({
              data: query,
            }),
          },
          50000
        );

        if (
          !response ||
          !Array.isArray(response.elements)
        ) {
          throw new Error(
            "Invalid Overpass response: expected an elements array."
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

        if (attempt === 0) {
          const delay = 1000 * Math.pow(2, attempt);

          console.log(`Retrying after ${delay} ms...`);

          await new Promise((resolve) =>
            setTimeout(resolve, delay)
          );
        }
      }
    }

    if (data) break;
  }

  if (!data) {
    console.error(
      "All Overpass endpoints failed:",
      lastError?.message
    );

    if (
      cached &&
      Date.now() - cached.fetchedAt < STALE_CACHE_TTL
    ) {
      console.log(
        "TRAVEXA: Returning previously cached results."
      );

      return cached.places;
    }

    throw new Error(
      "Live places are temporarily unavailable. " +
      "The OpenStreetMap services did not respond successfully. " +
      "Please try again later."
    );
  }

  const unique = new Map();

  for (const element of data.elements) {
    const place = formatPlace(element);

    if (place) {
      unique.set(place.id, place);
    }
  }

  const places = Array.from(unique.values());

  travelCache.set(cacheKey, {
    places,
    fetchedAt: Date.now(),
  });

  console.log(
    `TRAVEXA: ${places.length} places processed.`
  );

  return places;
}

// ======================================
// ROOT ROUTE
// ======================================

app.get("/", (req, res) => {
  res.json({
    message: "TRAVEXA Travel API is running",

    services: [
      "/api/auth/register",
      "/api/auth/login",
      "/api/trips",
      "/api/travel/places",
      "/api/travel/weather",
      "/api/travel/route",
      "/api/travel/assistant",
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

    if (String(password).length < 6) {
      return res.status(400).json({
        message: "Password must contain at least 6 characters",
      });
    }

    const normalizedEmail = String(email)
      .trim()
      .toLowerCase();

    const existingUser = await prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        name: String(name).trim(),
        email: normalizedEmail,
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

    const normalizedEmail = String(email)
      .trim()
      .toLowerCase();

    const user = await prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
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
      budget === undefined ||
      travelers === undefined ||
      interests === undefined
    ) {
      return res.status(400).json({
        message: "All trip fields are required",
      });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end < start
    ) {
      return res.status(400).json({
        message: "Please provide valid trip dates.",
      });
    }

    if (
      !Number.isFinite(Number(budget)) ||
      Number(budget) < 0 ||
      !Number.isFinite(Number(travelers)) ||
      Number(travelers) < 1
    ) {
      return res.status(400).json({
        message: "Invalid budget or traveler count.",
      });
    }

    const trip = await prisma.trip.create({
      data: {
        destination: String(destination).trim(),
        startDate: start,
        endDate: end,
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

    const results = await findNearbyPlaces(
      location,
      radius
    );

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

      boundingBox: location.boundingBox,

      searchArea: location.areaId
        ? "OpenStreetMap administrative area"
        : location.boundingBox
          ? "OpenStreetMap bounding box"
          : "Radius around destination centre",

      radiusMeters: radius,

      total: selected.length,

      places:
        type === "accommodation" ? [] : places,

      accommodations:
        type === "places" ? [] : accommodations,

      results: selected,

      source: "OpenStreetMap / Overpass API",

      notice:
        "Listings depend on OpenStreetMap coverage. " +
        "Hotel prices and room availability are not verified.",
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
        message:
          "Valid start and destination coordinates are required.",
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
// RAG TRAVEL KNOWLEDGE ASSISTANT
// ======================================

function getAssistantKeywords(question) {
  const q = question.toLowerCase();

  const groups = [
    {
      category: "Accommodation",
      keywords: [
        "hotel", "hotels", "stay", "stays", "room",
        "rooms", "accommodation", "resort", "hostel",
        "guest house", "lodge"
      ],
    },
    {
      category: "Temple / Place of Worship",
      keywords: [
        "temple", "temples", "worship", "religious",
        "spiritual", "darshan"
      ],
    },
    {
      category: "Historical Place",
      keywords: [
        "history", "historical", "fort", "palace",
        "heritage", "monument"
      ],
    },
    {
      category: "Museum",
      keywords: ["museum", "museums"],
    },
    {
      category: "Waterfall",
      keywords: ["waterfall", "falls"],
    },
    {
      category: "Beach",
      keywords: ["beach", "beaches", "sea"],
    },
    {
      category: "Park / Garden",
      keywords: [
        "park", "parks", "garden", "gardens",
        "nature", "green space"
      ],
    },
    {
      category: "Mountain / Viewpoint",
      keywords: [
        "mountain", "hill", "hills", "viewpoint",
        "view", "peak"
      ],
    },
    {
      category: "Gallery",
      keywords: ["gallery", "art"],
    },
  ];

  return groups
    .filter((group) =>
      group.keywords.some((keyword) => q.includes(keyword))
    )
    .map((group) => group.category);
}

function scoreAssistantPlace(place, question, categories) {
  const q = question.toLowerCase();

  const searchableText = [
    place.name,
    place.category,
    place.address,
    place.description,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  let score = 0;

  const words = q
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);

  for (const word of words) {
    if (searchableText.includes(word)) {
      score += 2;
    }
  }

  if (categories.includes(place.category)) {
    score += 8;
  }

  if (q.includes(place.name.toLowerCase())) {
    score += 10;
  }

  return score;
}

app.post("/api/travel/assistant", async (req, res) => {
  try {
    const destination = String(
      req.body.destination || ""
    ).trim();

    const question = String(
      req.body.question || ""
    ).trim();

    if (
      !destination ||
      destination.length > 150 ||
      !question ||
      question.length > 500
    ) {
      return res.status(400).json({
        message:
          "A valid destination and question are required.",
      });
    }

    const location = await geocodeDestination(destination);

    const allPlaces = await findNearbyPlaces(
      location,
      20000
    );

    const categories = getAssistantKeywords(question);

    const rankedPlaces = allPlaces
      .map((place) => ({
        ...place,
        relevanceScore: scoreAssistantPlace(
          place,
          question,
          categories
        ),
      }))
      .filter((place) => place.relevanceScore > 0)
      .sort(
        (a, b) => b.relevanceScore - a.relevanceScore
      )
      .slice(0, 8);

    if (!rankedPlaces.length) {
      return res.json({
        destination: location.name,
        question,
        answer:
          `I could not find matching information for ` +
          `"${question}" in the available OpenStreetMap ` +
          `records for ${destination}. Try asking about ` +
          `temples, hotels, historical places, beaches, ` +
          `waterfalls, parks or museums.`,
        sources: [],
        source: "OpenStreetMap",
        method: "Keyword-based retrieval",
      });
    }

    const sourceNames = rankedPlaces
      .map((place) => place.name)
      .join(", ");

    const answer =
      `I found ${rankedPlaces.length} relevant ` +
      `places for your question about ${destination}. ` +
      `The matching places are: ${sourceNames}. ` +
      `You can explore their addresses, descriptions, ` +
      `opening hours and map directions in the sources below.`;

    const sources = rankedPlaces.map((place) => ({
      id: place.id,
      name: place.name,
      category: place.category,
      address: place.address,
      description: place.description,
      openingHours: place.openingHours,
      website: place.website,
      latitude: place.latitude,
      longitude: place.longitude,
      mapsUrl: place.mapsUrl,
      directionsUrl: place.directionsUrl,
      dataSource: place.dataSource,
    }));

    return res.json({
      destination: location.name,
      question,
      answer,
      sources,
      source: "OpenStreetMap / Overpass API",
      method: "Keyword-based retrieval and relevance ranking",
      notice:
        "Answers are based on available OpenStreetMap records. " +
        "Missing or unlisted information cannot be verified.",
    });
  } catch (error) {
    console.error("Travel Assistant error:", error);

    return res.status(502).json({
      message:
        error.message || "Unable to answer your travel question.",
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
  console.log("Travel Assistant API: /api/travel/assistant");
  console.log("==============================");
  console.log("");
});

// ======================================
// GRACEFUL SHUTDOWN
// ======================================

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log("Shutting down TRAVEXA backend...");

  server.close(async () => {
    try {
      await prisma.$disconnect();
      await pool.end();

      console.log("Database connections closed.");
      process.exit(0);
    } catch (error) {
      console.error("Shutdown error:", error);
      process.exit(1);
    }
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
