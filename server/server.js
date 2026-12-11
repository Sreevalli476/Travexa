import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";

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
          const boxFilter =
      `${south},${west},${north},${east}`;

    const boxSelectors = selectors.replaceAll(
      "AREA_FILTER",
      boxFilter
    );

    return `
      [out:json][timeout:45];

      (
        ${boxSelectors}
      );

      out center tags;
    `;
  }

  const radiusSelectors = selectors.replaceAll(
    "AREA_FILTER",
    `around:${radius},${location.latitude},${location.longitude}`
  );

  return `
    [out:json][timeout:45];

    (
      ${radiusSelectors}
    );

    out center tags;
  `;
}

// ======================================
// OVERPASS LIVE PLACES SEARCH
// ======================================

async function findNearbyPlaces(location, radius = 10000) {
  const cacheKey = [
    location.latitude.toFixed(3),
    location.longitude.toFixed(3),
    radius,
    location.areaId || "radius",
  ].join(":");

  const cached = travelCache.get(cacheKey);

  if (
    cached &&
    Date.now() - cached.fetchedAt < TRAVEL_CACHE_TTL
  ) {
    return cached.places;
  }

  const query = buildOverpassQuery(location, radius);

  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];

  let data = null;
  let lastError = null;

  for (const endpoint of endpoints) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        data = await fetchJSON(
          endpoint,
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/x-www-form-urlencoded;charset=UTF-8",
              "User-Agent":
                "TRAVEXA-TravelPlanner/1.0",
              Accept: "application/json",
            },
            body: new URLSearchParams({ data: query }),
          },
          55000
        );

        if (!Array.isArray(data.elements)) {
          throw new Error("Invalid Overpass response.");
        }

        break;
      } catch (error) {
        lastError = error;
        data = null;

        console.warn(
          `Overpass failed: ${endpoint}, attempt ${attempt + 1}:`,
          error.message
        );

        if (attempt < 2) {
          const delay = 2000 * Math.pow(2, attempt);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    if (data && Array.isArray(data.elements)) {
      break;
    }
  }

  if (!data || !Array.isArray(data.elements)) {
    if (
      cached &&
      Date.now() - cached.fetchedAt < STALE_CACHE_TTL
    ) {
      console.warn("Using cached places.");
      return cached.places;
    }

    console.warn(
      "Live places unavailable:",
      lastError?.message
    );

    return [];
  }

  const places = data.elements
    .map(element => {
      const tags = element.tags || {};

      const latitude = element.lat ?? element.center?.lat;
      const longitude = element.lon ?? element.center?.lon;

      if (
        !Number.isFinite(Number(latitude)) ||
        !Number.isFinite(Number(longitude))
      ) {
        return null;
      }

      const name =
        tags.name ||
        tags["name:en"] ||
        tags.brand ||
        tags.operator ||
        "";

      if (!name.trim()) return null;

      const category =
        tags.tourism ||
        tags.amenity ||
        tags.historic ||
        tags.natural ||
        tags.leisure ||
        "place";

      const addressParts = [
        tags["addr:housenumber"],
        tags["addr:street"],
        tags["addr:suburb"],
        tags["addr:city"],
        tags["addr:state"],
        tags["addr:postcode"],
      ].filter(Boolean);

      const address =
        addressParts.join(", ") ||
        tags.address ||
        location.name;

      const mapsUrl =
        "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(`${name}, ${address}`);

      const directionsUrl =
        "https://www.google.com/maps/dir/?api=1&destination=" +
        encodeURIComponent(`${latitude},${longitude}`);

      return {
        id: `${element.type}-${element.id}`,
        osmId: element.id,
        osmType: element.type,
        name,
        category,
        address,
        description:
          tags.description ||
          tags.information ||
          `${name} is listed as a ${category} in OpenStreetMap.`,
        openingHours: tags.opening_hours || null,
        website: tags.website || tags["contact:website"] || null,
        phone: tags.phone || tags["contact:phone"] || null,
        latitude: Number(latitude),
        longitude: Number(longitude),
        mapsUrl,
        directionsUrl,
        dataSource: "OpenStreetMap",
        tags,
      };
    })
    .filter(Boolean);

  const uniquePlaces = Array.from(
    new Map(places.map(place => [place.id, place])).values()
  );

  travelCache.set(cacheKey, {
    places: uniquePlaces,
    fetchedAt: Date.now(),
  });

  return uniquePlaces;
}

       
      
     

// ======================================
// CATEGORY FILTERING
// ======================================

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[_-]/g, " ")
    .trim();
}

function filterPlacesByCategory(places, category) {
  const selected = normalizeText(category);

  if (!selected || selected === "all") {
    return places;
  }

  const categoryAliases = {
    hotels: ["hotel", "hostel", "guest house", "motel", "apartment"],
    accommodation: ["hotel", "hostel", "guest house", "motel", "apartment"],
    attractions: ["attraction", "museum", "gallery"],
    temples: ["place of worship"],
    religious: ["place of worship"],
    nature: ["waterfall", "beach", "cave", "peak", "nature reserve"],
    parks: ["park", "garden", "nature reserve"],
    historical: ["historic"],
  };

  const matches = categoryAliases[selected] || [selected];

  return places.filter((place) => {
    const placeCategory = normalizeText(place.category);

    return matches.some((item) =>
      placeCategory.includes(item)
    );
  });
}

// ======================================
// ASSISTANT KEYWORD HELPERS
// ======================================

function getAssistantKeywords(question) {
  const text = normalizeText(question);

  const keywordGroups = {
    temples: ["temple", "religious", "worship", "spiritual"],
    hotels: ["hotel", "stay", "accommodation", "hostel", "resort"],
    historical: ["history", "historical", "heritage", "fort", "palace"],
    beaches: ["beach", "coast", "sea"],
    waterfalls: ["waterfall", "falls"],
    parks: ["park", "garden", "nature"],
    museums: ["museum", "gallery"],
    attractions: ["attraction", "tourist", "visit", "sightseeing"],
  };

  return Object.entries(keywordGroups)
    .filter(([, keywords]) =>
      keywords.some((keyword) => text.includes(keyword))
    )
    .map(([category]) => category);
}
// ======================================
// ASSISTANT PLACE RELEVANCE SCORING
// ======================================

function scoreAssistantPlace(place, question, categories = []) {
  const text = normalizeText(question);
  const name = normalizeText(place.name);
  const category = normalizeText(place.category);
  const description = normalizeText(place.description);

  let score = 0;

  if (name && text.includes(name)) {
    score += 10;
  }

  if (category && text.includes(category)) {
    score += 5;
  }

  if (description && text.includes(description)) {
    score += 2;
  }

  const categoryMap = {
    temples: ["temple", "place of worship", "religious"],
    hotels: ["hotel", "hostel", "guest house", "accommodation"],
    historical: ["historic", "historical"],
    beaches: ["beach"],
    waterfalls: ["waterfall"],
    parks: ["park", "garden"],
    museums: ["museum", "gallery"],
    attractions: ["attraction", "tourist"],
  };

  for (const selected of categories) {
    const terms = categoryMap[selected] || [selected];

    if (
      terms.some((term) =>
        category.includes(normalizeText(term))
      )
    ) {
      score += 8;
    }
  }

  const words = text
    .split(/\s+/)
    .filter((word) => word.length > 3);

  for (const word of words) {
    if (name.includes(word)) score += 3;
    if (category.includes(word)) score += 2;
    if (description.includes(word)) score += 1;
  }

  return score;
}

// ======================================
// INPUT VALIDATION HELPERS
// ======================================

function cleanString(value, maxLength = 200) {
  if (typeof value !== "string") return "";

  return value.trim().slice(0, maxLength);
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validDate(value) {
  const date = new Date(value);

  return (
    value !== undefined &&
    value !== null &&
    !Number.isNaN(date.getTime())
  );
}

function validPositiveNumber(value) {
  const number = Number(value);

  return Number.isFinite(number) && number > 0;
}

// ======================================
// JWT AUTHENTICATION MIDDLEWARE
// ======================================

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;

  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      message: "Authentication token is required.",
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (!decoded || !decoded.id) {
      return res.status(403).json({
        message: "Invalid authentication token.",
      });
    }

    req.user = {
      id: Number(decoded.id),
      email: decoded.email,
      name: decoded.name,
    };

    if (!Number.isInteger(req.user.id)) {
      return res.status(403).json({
        message: "Invalid user in authentication token.",
      });
    }

    next();
  } catch (error) {
    return res.status(403).json({
      message: "Your session is invalid or expired. Please log in again.",
    });
  }
}

// ======================================
// HEALTH CHECK
// ======================================

app.get("/", (req, res) => {
  res.json({
    message: "TRAVEXA Travel Planner API is running.",
    status: "OK",
    services: [
      "Authentication",
      "Personal Trips",
      "Group Trips",
      "Live Places",
      "Weather",
      "Route Planning",
      "Travel Assistant",
    ],
  });
});

// ======================================
// USER REGISTRATION
// ======================================

app.post("/api/auth/register", async (req, res) => {
  try {
    const name = cleanString(req.body.name, 100);
    const email = cleanString(req.body.email, 150).toLowerCase();
    const password =
      typeof req.body.password === "string"
        ? req.body.password
        : "";

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email and password are required.",
      });
    }

    if (!validEmail(email)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must contain at least 8 characters.",
      });
    }

    if (password.length > 128) {
      return res.status(400).json({
        message: "Password is too long.",
      });
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    return res.status(201).json({
      message: "Registration successful. Please log in.",
      user,
    });
  } catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Unable to register. Please try again.",
    });
  }
});

// ======================================
// USER LOGIN
// ======================================

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = cleanString(req.body.email, 150).toLowerCase();
    const password =
      typeof req.body.password === "string"
        ? req.body.password
        : "";

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    return res.json({
      message: "Login successful.",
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
      message: "Unable to log in. Please try again.",
    });
  }
});

// ======================================
// GET CURRENT USER
// ======================================

app.get(
  "/api/auth/me",
  authenticateToken,
  async (req, res) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
        },
      });

      if (!user) {
        return res.status(404).json({
          message: "User account not found.",
        });
      }

      return res.json({ user });
    } catch (error) {
      console.error("Current user error:", error);

      return res.status(500).json({
        message: "Unable to load your account.",
      });
    }
  }
);
// ======================================
// CREATE PERSONAL TRIP
// ======================================

app.post(
  "/api/trips",
  authenticateToken,
  async (req, res) => {
    try {
      const destination = cleanString(
        req.body.destination,
        200
      );

      const startDate = req.body.startDate;
      const endDate = req.body.endDate;

      const budget = Number(req.body.budget);
      const travelers = Number(req.body.travelers);

      const interests = Array.isArray(req.body.interests)
        ? req.body.interests.join(", ")
        : cleanString(req.body.interests, 1000);

      if (
        !destination ||
        !validDate(startDate) ||
        !validDate(endDate) ||
        !validPositiveNumber(budget) ||
        !Number.isInteger(travelers) ||
        travelers < 1 ||
        travelers > 100
      ) {
        return res.status(400).json({
          message: "Please provide valid trip details.",
        });
      }

      const start = new Date(startDate);
      const end = new Date(endDate);

      if (end < start) {
        return res.status(400).json({
          message: "End date cannot be before start date.",
        });
      }

      const trip = await prisma.trip.create({
        data: {
          destination,
          startDate: start,
          endDate: end,
          budget,
          travelers,
          interests,
          userId: req.user.id,
        },
      });

      return res.status(201).json({
        message: "Trip created successfully.",
        trip,
      });
    } catch (error) {
      console.error("Create trip error:", error);

      return res.status(500).json({
        message: "Unable to create trip.",
      });
    }
  }
);

// ======================================
// GET PERSONAL TRIPS
// ======================================

app.get(
  "/api/trips",
  authenticateToken,
  async (req, res) => {
    try {
      const trips = await prisma.trip.findMany({
        where: {
          userId: req.user.id,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      return res.json({
        trips,
        count: trips.length,
      });
    } catch (error) {
      console.error("Get trips error:", error);

      return res.status(500).json({
        message: "Unable to load your trips.",
      });
    }
  }
);

// ======================================
// GET ONE PERSONAL TRIP
// ======================================

app.get(
  "/api/trips/:id",
  authenticateToken,
  async (req, res) => {
    try {
      const tripId = Number(req.params.id);

      if (!Number.isInteger(tripId) || tripId <= 0) {
        return res.status(400).json({
          message: "Invalid trip ID.",
        });
      }

      const trip = await prisma.trip.findFirst({
        where: {
          id: tripId,
          userId: req.user.id,
        },
      });

      if (!trip) {
        return res.status(404).json({
          message: "Trip not found.",
        });
      }

      return res.json({ trip });
    } catch (error) {
      console.error("Get trip error:", error);

      return res.status(500).json({
        message: "Unable to load trip.",
      });
    }
  }
);

// ======================================
// UPDATE PERSONAL TRIP
// ======================================

app.put(
  "/api/trips/:id",
  authenticateToken,
  async (req, res) => {
    try {
      const tripId = Number(req.params.id);

      if (!Number.isInteger(tripId) || tripId <= 0) {
        return res.status(400).json({
          message: "Invalid trip ID.",
        });
      }

      const existingTrip = await prisma.trip.findFirst({
        where: {
          id: tripId,
          userId: req.user.id,
        },
      });

      if (!existingTrip) {
        return res.status(404).json({
          message: "Trip not found.",
        });
      }

      const data = {};

      if (req.body.destination !== undefined) {
        const destination = cleanString(
          req.body.destination,
          200
        );

        if (!destination) {
          return res.status(400).json({
            message: "Destination cannot be empty.",
          });
        }

        data.destination = destination;
      }

      if (req.body.startDate !== undefined) {
        if (!validDate(req.body.startDate)) {
          return res.status(400).json({
            message: "Invalid start date.",
          });
        }

        data.startDate = new Date(req.body.startDate);
      }

      if (req.body.endDate !== undefined) {
        if (!validDate(req.body.endDate)) {
          return res.status(400).json({
            message: "Invalid end date.",
          });
        }

        data.endDate = new Date(req.body.endDate);
      }

      if (req.body.budget !== undefined) {
        if (!validPositiveNumber(req.body.budget)) {
          return res.status(400).json({
            message: "Budget must be greater than zero.",
          });
        }

        data.budget = Number(req.body.budget);
      }

      if (req.body.travelers !== undefined) {
        const travelers = Number(req.body.travelers);

        if (
          !Number.isInteger(travelers) ||
          travelers < 1 ||
          travelers > 100
        ) {
          return res.status(400).json({
            message: "Please provide a valid traveler count.",
          });
        }

        data.travelers = travelers;
      }

      if (req.body.interests !== undefined) {
        data.interests = Array.isArray(req.body.interests)
          ? req.body.interests.join(", ")
          : cleanString(req.body.interests, 1000);
      }

      const finalStartDate =
        data.startDate || existingTrip.startDate;

      const finalEndDate =
        data.endDate || existingTrip.endDate;

      if (finalEndDate < finalStartDate) {
        return res.status(400).json({
          message: "End date cannot be before start date.",
        });
      }

      const updatedTrip = await prisma.trip.update({
        where: {
          id: tripId,
        },
        data,
      });

      return res.json({
        message: "Trip updated successfully.",
        trip: updatedTrip,
      });
    } catch (error) {
      console.error("Update trip error:", error);

      return res.status(500).json({
        message: "Unable to update trip.",
      });
    }
  }
);

// ======================================
// DELETE PERSONAL TRIP
// ======================================

app.delete(
  "/api/trips/:id",
  authenticateToken,
  async (req, res) => {
    try {
      const tripId = Number(req.params.id);

      if (!Number.isInteger(tripId) || tripId <= 0) {
        return res.status(400).json({
          message: "Invalid trip ID.",
        });
      }

      const existingTrip = await prisma.trip.findFirst({
        where: {
          id: tripId,
          userId: req.user.id,
        },
      });

      if (!existingTrip) {
        return res.status(404).json({
          message: "Trip not found.",
        });
      }

      await prisma.trip.delete({
        where: {
          id: tripId,
        },
      });

      return res.json({
        message: "Trip deleted successfully.",
      });
    } catch (error) {
      console.error("Delete trip error:", error);

      return res.status(500).json({
        message: "Unable to delete trip.",
      });
    }
  }
);
// ======================================
// GROUP TRIP ACCESS HELPER
// ======================================

async function getGroupMembership(groupTripId, userId) {
  return prisma.groupMember.findUnique({
    where: {
      groupTripId_userId: {
        groupTripId,
        userId,
      },
    },
    include: {
      groupTrip: true,
    },
  });
}

// ======================================
// CREATE GROUP TRIP
// ======================================

app.post(
  "/api/group-trips",
  authenticateToken,
  async (req, res) => {
    try {
      const name = cleanString(req.body.name, 100);
      const destination = cleanString(
        req.body.destination,
        200
      );

      const startDate = req.body.startDate;
      const endDate = req.body.endDate;
      const totalBudget = Number(req.body.totalBudget);

      if (
        !name ||
        !destination ||
        !validDate(startDate) ||
        !validDate(endDate) ||
        !validPositiveNumber(totalBudget)
      ) {
        return res.status(400).json({
          message: "Please provide valid group trip details.",
        });
      }

      const start = new Date(startDate);
      const end = new Date(endDate);

      if (end < start) {
        return res.status(400).json({
          message: "End date cannot be before start date.",
        });
      }

      const inviteCode = randomBytes(5)
        .toString("hex")
        .toUpperCase();

      const groupTrip = await prisma.$transaction(
        async (tx) => {
          const group = await tx.groupTrip.create({
            data: {
              name,
              destination,
              startDate: start,
              endDate: end,
              totalBudget,
              inviteCode,
              creatorId: req.user.id,
            },
          });

          await tx.groupMember.create({
            data: {
              groupTripId: group.id,
              userId: req.user.id,
              role: "ADMIN",
            },
          });

          return group;
        }
      );

      return res.status(201).json({
        message: "Group trip created successfully.",
        groupTrip,
        inviteCode: groupTrip.inviteCode,
      });
    } catch (error) {
      console.error("Create group trip error:", error);

      return res.status(500).json({
        message: "Unable to create group trip.",
      });
    }
  }
);

// ======================================
// JOIN GROUP TRIP USING INVITE CODE
// ======================================

app.post(
  "/api/group-trips/join",
  authenticateToken,
  async (req, res) => {
    try {
      const inviteCode = cleanString(
        req.body.inviteCode,
        30
      ).toUpperCase();

      if (!inviteCode) {
        return res.status(400).json({
          message: "Invite code is required.",
        });
      }

      const groupTrip = await prisma.groupTrip.findUnique({
        where: {
          inviteCode,
        },
      });

      if (!groupTrip) {
        return res.status(404).json({
          message: "Invalid invite code. Group trip not found.",
        });
      }

      const existingMembership =
        await getGroupMembership(
          groupTrip.id,
          req.user.id
        );

      if (existingMembership) {
        return res.json({
          message: "You are already a member of this group.",
          groupTrip,
        });
      }

      await prisma.groupMember.create({
        data: {
          groupTripId: groupTrip.id,
          userId: req.user.id,
          role: "MEMBER",
        },
      });

      return res.status(200).json({
        message: "You joined the group trip successfully.",
        groupTrip,
      });
    } catch (error) {
      console.error("Join group trip error:", error);

      if (error.code === "P2002") {
        return res.status(409).json({
          message: "You are already a member of this group.",
        });
      }

      return res.status(500).json({
        message: "Unable to join group trip.",
      });
    }
  }
);

// ======================================
// LIST MY GROUP TRIPS
// ======================================

app.get(
  "/api/group-trips",
  authenticateToken,
  async (req, res) => {
    try {
      const memberships = await prisma.groupMember.findMany({
        where: {
          userId: req.user.id,
        },
        include: {
          groupTrip: {
            include: {
              creator: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
              members: {
                include: {
                  user: {
                    select: {
                      id: true,
                      name: true,
                      email: true,
                    },
                  },
                },
              },
              activities: {
                orderBy: {
                  activityDate: "asc",
                },
              },
              expenses: {
                orderBy: {
                  expenseDate: "desc",
                },
                include: {
                  paidBy: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: {
          joinedAt: "desc",
        },
      });

      const groupTrips = memberships.map(
        (membership) => ({
          ...membership.groupTrip,
          myRole: membership.role,
          memberCount: membership.groupTrip.members.length,
        })
      );

      return res.json({
        groupTrips,
        count: groupTrips.length,
      });
    } catch (error) {
      console.error("List group trips error:", error);

      return res.status(500).json({
        message: "Unable to load group trips.",
      });
    }
  }
);

// ======================================
// GET GROUP TRIP DETAILS
// ======================================

app.get(
  "/api/group-trips/:id",
  authenticateToken,
  async (req, res) => {
    try {
      const groupTripId = Number(req.params.id);

      if (
        !Number.isInteger(groupTripId) ||
        groupTripId <= 0
      ) {
        return res.status(400).json({
          message: "Invalid group trip ID.",
        });
      }

      const membership = await getGroupMembership(
        groupTripId,
        req.user.id
      );

      if (!membership) {
        return res.status(404).json({
          message: "Group trip not found or access denied.",
        });
      }

      const groupTrip = await prisma.groupTrip.findUnique({
        where: {
          id: groupTripId,
        },
        include: {
          creator: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          members: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
          activities: {
            orderBy: {
              activityDate: "asc",
            },
            include: {
              addedBy: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          expenses: {
            orderBy: {
              expenseDate: "desc",
            },
            include: {
              paidBy: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
      });

      return res.json({
        groupTrip: {
          ...groupTrip,
          myRole: membership.role,
          memberCount: groupTrip.members.length,
        },
      });
    } catch (error) {
      console.error("Get group trip error:", error);

      return res.status(500).json({
        message: "Unable to load group trip details.",
      });
    }
  }
);
// ======================================
// ADD GROUP ACTIVITY
// ======================================

app.post(
  "/api/group-trips/:id/activities",
  authenticateToken,
  async (req, res) => {
    try {
      const groupTripId = Number(req.params.id);

      const title = cleanString(req.body.title, 150);
      const description = cleanString(
        req.body.description,
        1000
      );
      const location = cleanString(
        req.body.location,
        200
      );
      const activityDate = req.body.activityDate;

      if (
        !Number.isInteger(groupTripId) ||
        groupTripId <= 0 ||
        !title ||
        !validDate(activityDate)
      ) {
        return res.status(400).json({
          message: "Valid group, activity title and date are required.",
        });
      }

      const membership = await getGroupMembership(
        groupTripId,
        req.user.id
      );

      if (!membership) {
        return res.status(403).json({
          message: "You are not a member of this group.",
        });
      }

      const activity = await prisma.groupActivity.create({
        data: {
          title,
          description: description || null,
          location: location || null,
          activityDate: new Date(activityDate),
          groupTripId,
          addedById: req.user.id,
        },
      });

      return res.status(201).json({
        message: "Activity added successfully.",
        activity,
      });
    } catch (error) {
      console.error("Add group activity error:", error);

      return res.status(500).json({
        message: "Unable to add group activity.",
      });
    }
  }
);

// ======================================
// DELETE GROUP ACTIVITY
// ======================================

app.delete(
  "/api/group-trips/:id/activities/:activityId",
  authenticateToken,
  async (req, res) => {
    try {
      const groupTripId = Number(req.params.id);
      const activityId = Number(req.params.activityId);

      if (
        !Number.isInteger(groupTripId) ||
        groupTripId <= 0 ||
        !Number.isInteger(activityId) ||
        activityId <= 0
      ) {
        return res.status(400).json({
          message: "Invalid group or activity ID.",
        });
      }

      const membership = await getGroupMembership(
        groupTripId,
        req.user.id
      );

      if (!membership) {
        return res.status(403).json({
          message: "You are not a member of this group.",
        });
      }

      const activity = await prisma.groupActivity.findFirst({
        where: {
          id: activityId,
          groupTripId,
        },
      });

      if (!activity) {
        return res.status(404).json({
          message: "Activity not found.",
        });
      }

      if (
        activity.addedById !== req.user.id &&
        membership.role !== "ADMIN"
      ) {
        return res.status(403).json({
          message: "Only the activity creator or group admin can delete it.",
        });
      }

      await prisma.groupActivity.delete({
        where: {
          id: activityId,
        },
      });

      return res.json({
        message: "Activity deleted successfully.",
      });
    } catch (error) {
      console.error("Delete group activity error:", error);

      return res.status(500).json({
        message: "Unable to delete activity.",
      });
    }
  }
);

// ======================================
// ADD GROUP EXPENSE
// ======================================

app.post(
  "/api/group-trips/:id/expenses",
  authenticateToken,
  async (req, res) => {
    try {
      const groupTripId = Number(req.params.id);

      const title = cleanString(req.body.title, 150);
      const category = cleanString(
        req.body.category,
        80
      );
      const amount = Number(req.body.amount);

      if (
        !Number.isInteger(groupTripId) ||
        groupTripId <= 0 ||
        !title ||
        !category ||
        !validPositiveNumber(amount)
      ) {
        return res.status(400).json({
          message: "Valid expense title, category and amount are required.",
        });
      }

      const membership = await getGroupMembership(
        groupTripId,
        req.user.id
      );

      if (!membership) {
        return res.status(403).json({
          message: "You are not a member of this group.",
        });
      }

      const expenseDate = req.body.expenseDate
        ? new Date(req.body.expenseDate)
        : new Date();

      if (Number.isNaN(expenseDate.getTime())) {
        return res.status(400).json({
          message: "Invalid expense date.",
        });
      }

      const expense = await prisma.groupExpense.create({
        data: {
          title,
          amount,
          category,
          expenseDate,
          groupTripId,
          paidById: req.user.id,
        },
        include: {
          paidBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      return res.status(201).json({
        message: "Expense added successfully.",
        expense,
      });
    } catch (error) {
      console.error("Add group expense error:", error);

      return res.status(500).json({
        message: "Unable to add group expense.",
      });
    }
  }
);

// ======================================
// DELETE GROUP EXPENSE
// ======================================

app.delete(
  "/api/group-trips/:id/expenses/:expenseId",
  authenticateToken,
  async (req, res) => {
    try {
      const groupTripId = Number(req.params.id);
      const expenseId = Number(req.params.expenseId);

      if (
        !Number.isInteger(groupTripId) ||
        groupTripId <= 0 ||
        !Number.isInteger(expenseId) ||
        expenseId <= 0
      ) {
        return res.status(400).json({
          message: "Invalid group or expense ID.",
        });
      }

      const membership = await getGroupMembership(
        groupTripId,
        req.user.id
      );

      if (!membership) {
        return res.status(403).json({
          message: "You are not a member of this group.",
        });
      }

      const expense = await prisma.groupExpense.findFirst({
        where: {
          id: expenseId,
          groupTripId,
        },
      });

      if (!expense) {
        return res.status(404).json({
          message: "Expense not found.",
        });
      }

      if (
        expense.paidById !== req.user.id &&
        membership.role !== "ADMIN"
      ) {
        return res.status(403).json({
          message: "Only the payer or group admin can delete this expense.",
        });
      }

      await prisma.groupExpense.delete({
        where: {
          id: expenseId,
        },
      });

      return res.json({
        message: "Expense deleted successfully.",
      });
    } catch (error) {
      console.error("Delete group expense error:", error);

      return res.status(500).json({
        message: "Unable to delete expense.",
      });
    }
  }
);

// ======================================
// GROUP EXPENSE SUMMARY AND EQUAL SPLIT
// ======================================

app.get(
  "/api/group-trips/:id/expense-summary",
  authenticateToken,
  async (req, res) => {
    try {
      const groupTripId = Number(req.params.id);

      if (
        !Number.isInteger(groupTripId) ||
        groupTripId <= 0
      ) {
        return res.status(400).json({
          message: "Invalid group trip ID.",
        });
      }

      const membership = await getGroupMembership(
        groupTripId,
        req.user.id
      );

      if (!membership) {
        return res.status(403).json({
          message: "You are not a member of this group.",
        });
      }

      const [members, expenses] = await Promise.all([
        prisma.groupMember.findMany({
          where: { groupTripId },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        }),

        prisma.groupExpense.findMany({
          where: { groupTripId },
          include: {
            paidBy: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        }),
      ]);

      const totalExpenses = expenses.reduce(
        (total, expense) => total + expense.amount,
        0
      );

      const memberCount = members.length;

      const equalShare = memberCount > 0
        ? totalExpenses / memberCount
        : 0;

      const memberSummary = members.map((member) => {
        const paid = expenses
          .filter((expense) =>
            expense.paidById === member.userId
          )
          .reduce(
            (total, expense) => total + expense.amount,
            0
          );

        return {
          userId: member.userId,
          name: member.user.name,
          role: member.role,
          paid: Number(paid.toFixed(2)),
          equalShare: Number(equalShare.toFixed(2)),
          balance: Number((paid - equalShare).toFixed(2)),
        };
      });

      return res.json({
        totalExpenses: Number(totalExpenses.toFixed(2)),
        memberCount,
        equalShare: Number(equalShare.toFixed(2)),
        members: memberSummary,
        expenses,
      });
    } catch (error) {
      console.error("Group expense summary error:", error);

      return res.status(500).json({
        message: "Unable to calculate group expenses.",
      });
    }
  }
);
// ======================================
// LIVE PLACES API
// ======================================

app.get(
  "/api/travel/places",
  async (req, res) => {
    try {
      const destination = cleanString(
        req.query.destination,
        200
      );

      const category = cleanString(
        req.query.category || "all",
        80
      );

      const radius = Math.min(
        Math.max(Number(req.query.radius) || 10000, 1000),
        30000
      );

      if (!destination) {
        return res.status(400).json({
          message: "Destination is required.",
        });
      }

      const location = await geocodeDestination(destination);

      const allPlaces = await findNearbyPlaces(
        location,
        radius
      );

      const filteredPlaces = filterPlacesByCategory(
        allPlaces,
        category
      );

      return res.json({
        destination: location.name,
        coordinates: {
          latitude: location.latitude,
          longitude: location.longitude,
        },
        places: filteredPlaces,
        count: filteredPlaces.length,
        category,
        source: "OpenStreetMap",
      });
    } catch (error) {
      console.error("Live places error:", error);

      return res.status(502).json({
        message:
          error.message || "Unable to retrieve nearby places.",
      });
    }
  }
);

// ======================================
// WEATHER API - OPEN METEO
// ======================================

app.get(
  "/api/travel/weather",
  async (req, res) => {
    try {
      const destination = cleanString(
        req.query.destination,
        200
      );

      if (!destination) {
        return res.status(400).json({
          message: "Destination is required.",
        });
      }

      const location = await geocodeDestination(destination);

      const weatherUrl = new URL(
        "https://api.open-meteo.com/v1/forecast"
      );

      weatherUrl.searchParams.set(
        "latitude",
        String(location.latitude)
      );

      weatherUrl.searchParams.set(
        "longitude",
        String(location.longitude)
      );

      weatherUrl.searchParams.set(
        "current",
        [
          "temperature_2m",
          "relative_humidity_2m",
          "apparent_temperature",
          "is_day",
          "precipitation",
          "weather_code",
          "wind_speed_10m",
        ].join(",")
      );

      weatherUrl.searchParams.set(
        "daily",
        [
          "weather_code",
          "temperature_2m_max",
          "temperature_2m_min",
          "precipitation_probability_max",
          "sunrise",
          "sunset",
        ].join(",")
      );

      weatherUrl.searchParams.set(
        "timezone",
        "auto"
      );

      weatherUrl.searchParams.set(
        "forecast_days",
        "7"
      );

      const weather = await fetchJSON(
        weatherUrl,
        {
          headers: {
            Accept: "application/json",
          },
        },
        20000
      );

      return res.json({
        destination: location.name,
        coordinates: {
          latitude: location.latitude,
          longitude: location.longitude,
        },
        current: weather.current,
        daily: weather.daily,
        timezone: weather.timezone,
        source: "Open-Meteo",
      });
    } catch (error) {
      console.error("Weather error:", error);

      return res.status(502).json({
        message:
          error.message || "Unable to load weather information.",
      });
    }
  }
);

// ======================================
// DRIVING ROUTE API - OSRM
// ======================================

app.get(
  "/api/travel/route",
  async (req, res) => {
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
        coordinates.some(
          (value) => !Number.isFinite(value)
        ) ||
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
        "https://router.project-osrm.org/route/v1/driving/" +
        `${startLon},${startLat};${endLon},${endLat}`;

      const route = await fetchJSON(
        `${url}?overview=full&geometries=geojson`,
        {
          headers: {
            Accept: "application/json",
          },
        },
        25000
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
        message:
          error.message || "Unable to calculate route.",
      });
    }
  }
);

// ======================================
// TRAVEL ASSISTANT KEYWORD SEARCH
// ======================================

app.post(
  "/api/travel/assistant",
  async (req, res) => {
    try {
      const destination = cleanString(
        req.body.destination,
        150
      );

      const question = cleanString(
        req.body.question,
        500
      );

      if (!destination || !question) {
        return res.status(400).json({
          message:
            "A valid destination and question are required.",
        });
      }

      const location = await geocodeDestination(
        destination
      );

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
        .filter(
          (place) => place.relevanceScore > 0
        )
        .sort(
          (a, b) =>
            b.relevanceScore - a.relevanceScore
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
        method:
          "Keyword-based retrieval and relevance ranking",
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
  }
);
// ======================================
// GLOBAL ERROR HANDLER
// ======================================

app.use((err, req, res, next) => {
  console.error("Unhandled application error:", err);

  if (res.headersSent) {
    return next(err);
  }

  return res.status(500).json({
    message: "An unexpected server error occurred.",
  });
});

// ======================================
// 404 HANDLER
// ======================================

app.use((req, res) => {
  return res.status(404).json({
    message: "API endpoint not found.",
    path: req.originalUrl,
  });
});

// ======================================
// START SERVER
// ======================================

const PORT = Number(process.env.PORT) || 5000;

const server = app.listen(PORT, () => {
  console.log("");
  console.log("================================");
  console.log("       TRAVEXA BACKEND");
  console.log("================================");
  console.log(`Server running on port ${PORT}`);
  console.log("");
  console.log("Available API endpoints:");
  console.log("GET    /");
  console.log("POST   /api/auth/register");
  console.log("POST   /api/auth/login");
  console.log("GET    /api/auth/me");
  console.log("POST   /api/trips");
  console.log("GET    /api/trips");
  console.log("GET    /api/trips/:id");
  console.log("PUT    /api/trips/:id");
  console.log("DELETE /api/trips/:id");
  console.log("POST   /api/group-trips");
  console.log("POST   /api/group-trips/join");
  console.log("GET    /api/group-trips");
  console.log("GET    /api/group-trips/:id");
  console.log("POST   /api/group-trips/:id/activities");
  console.log("DELETE /api/group-trips/:id/activities/:activityId");
  console.log("POST   /api/group-trips/:id/expenses");
  console.log("DELETE /api/group-trips/:id/expenses/:expenseId");
  console.log("GET    /api/group-trips/:id/expense-summary");
  console.log("GET    /api/travel/places");
  console.log("GET    /api/travel/weather");
  console.log("GET    /api/travel/route");
  console.log("POST   /api/travel/assistant");
  console.log("================================");
  console.log("");
});

// ======================================
// GRACEFUL SHUTDOWN
// ======================================

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log(`\n${signal} received. Shutting down TRAVEXA...`);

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

  setTimeout(() => {
    console.error("Shutdown timed out. Forcing exit.");
    process.exit(1);
  }, 10000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));