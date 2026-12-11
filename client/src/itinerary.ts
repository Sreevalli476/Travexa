
export type ItineraryInput = {
  destination: string;
  startDate: string;
  endDate: string;
  budget: number;
  travelers: number;
};

export type ItineraryDay = {
  day: number;
  date: string;
  morning: string;
  afternoon: string;
  evening: string;
  estimatedCost: number;
};

type DestinationPlan = {
  morning: string[];
  afternoon: string[];
  evening: string[];
};

const destinationPlans: Record<string, DestinationPlan> = {
  goa: {
    morning: [
      "Visit Baga Beach and enjoy the coastline",
      "Explore Fort Aguada",
      "Visit Calangute Beach",
      "Explore Chapora Fort",
    ],
    afternoon: [
      "Explore Candolim Beach and nearby cafes",
      "Visit Basilica of Bom Jesus",
      "Enjoy water activities at the beach",
      "Explore local markets and Portuguese architecture",
    ],
    evening: [
      "Watch the sunset at Anjuna Beach",
      "Enjoy dinner at a beachside restaurant",
      "Explore Goa's evening markets",
      "Take a relaxing coastal walk",
    ],
  },

  manali: {
    morning: [
      "Explore Hadimba Devi Temple",
      "Visit Solang Valley",
      "Explore Old Manali",
      "Visit Manu Temple",
    ],
    afternoon: [
      "Enjoy mountain views at Atal Tunnel",
      "Explore Vashisht hot springs",
      "Visit Naggar Castle",
      "Enjoy local Himachali food",
    ],
    evening: [
      "Walk along Mall Road",
      "Enjoy a peaceful mountain sunset",
      "Explore Old Manali cafes",
      "Relax at your accommodation",
    ],
  },

  kerala: {
    morning: [
      "Explore Alleppey backwaters",
      "Visit Munnar tea gardens",
      "Explore Fort Kochi",
      "Visit Mattancherry Palace",
    ],
    afternoon: [
      "Enjoy a backwater boat ride",
      "Visit Eravikulam National Park",
      "Explore local spice markets",
      "Enjoy traditional Kerala cuisine",
    ],
    evening: [
      "Watch the sunset near the waterfront",
      "Enjoy a peaceful nature walk",
      "Explore local cultural performances",
      "Relax beside the backwaters",
    ],
  },

  jaipur: {
    morning: [
      "Visit Amber Fort",
      "Explore Hawa Mahal",
      "Visit City Palace",
      "Explore Jantar Mantar",
    ],
    afternoon: [
      "Visit Jal Mahal",
      "Explore Jaipur's traditional markets",
      "Discover Albert Hall Museum",
      "Enjoy authentic Rajasthani food",
    ],
    evening: [
      "Explore the colourful streets of Jaipur",
      "Enjoy a traditional cultural show",
      "Visit local handicraft markets",
      "Enjoy dinner at a local restaurant",
    ],
  },

  srinagar: {
    morning: [
      "Enjoy a Shikara ride on Dal Lake",
      "Visit Mughal Gardens",
      "Explore Nishat Bagh",
      "Visit Shankaracharya Temple",
    ],
    afternoon: [
      "Explore Shalimar Bagh",
      "Visit Pari Mahal",
      "Explore local handicraft markets",
      "Enjoy traditional Kashmiri cuisine",
    ],
    evening: [
      "Enjoy the sunset beside Dal Lake",
      "Take a peaceful lakeside walk",
      "Explore local markets",
      "Relax and enjoy mountain views",
    ],
  },

  vijayawada: {
    morning: [
      "Visit Kanaka Durga Temple",
      "Explore Bhavani Island",
      "Visit Gandhi Hill",
      "Explore Prakasam Barrage",
    ],
    afternoon: [
      "Visit Undavalli Caves",
      "Explore Kondapalli Fort",
      "Enjoy local Andhra cuisine",
      "Visit a nearby cultural attraction",
    ],
    evening: [
      "Enjoy the Krishna River waterfront",
      "Watch the sunset near Prakasam Barrage",
      "Explore local shopping areas",
      "Enjoy a relaxing evening",
    ],
  },
};

const defaultPlan: DestinationPlan = {
  morning: [
    "Explore the main attractions of the destination",
    "Visit a popular local landmark",
    "Discover the destination's history and culture",
    "Explore a scenic location",
  ],
  afternoon: [
    "Enjoy local food and cuisine",
    "Explore nearby tourist attractions",
    "Visit local markets",
    "Discover cultural experiences",
  ],
  evening: [
    "Enjoy the local sunset views",
    "Explore the destination's evening atmosphere",
    "Enjoy dinner at a local restaurant",
    "Relax and prepare for the next day",
  ],
};

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function generateItinerary(
  input: ItineraryInput
): ItineraryDay[] {
  const { destination, startDate, endDate, budget, travelers } = input;

  if (!destination.trim()) {
    throw new Error("Please enter a destination.");
  }

  if (!startDate || !endDate) {
    throw new Error("Please select your travel dates.");
  }

  if (!Number.isFinite(budget) || budget <= 0) {
    throw new Error("Please enter a valid budget.");
  }

  if (!Number.isInteger(travelers) || travelers < 1) {
    throw new Error("Please enter a valid number of travellers.");
  }

  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end < start
  ) {
    throw new Error("Please select valid travel dates.");
  }

  const totalDays =
    Math.round((end.getTime() - start.getTime()) / 86400000) + 1;

  if (totalDays > 30) {
    throw new Error("Please create itineraries for trips up to 30 days.");
  }

  const plan =
    destinationPlans[destination.trim().toLowerCase()] ?? defaultPlan;

  const days: ItineraryDay[] = [];

  const dailyBudget = budget / totalDays;

  for (let i = 0; i < totalDays; i++) {
    const currentDate = new Date(start);
    currentDate.setDate(start.getDate() + i);

    days.push({
      day: i + 1,
      date: formatDate(currentDate),
      morning: plan.morning[i % plan.morning.length],
      afternoon: plan.afternoon[i % plan.afternoon.length],
      evening: plan.evening[i % plan.evening.length],
      estimatedCost: Math.round(dailyBudget),
    });
  }

  // Adjust the final day's estimate so the total matches the budget.
  const previousTotal = days
    .slice(0, -1)
    .reduce((sum, day) => sum + day.estimatedCost, 0);

  if (days.length > 0) {
    days[days.length - 1].estimatedCost = budget - previousTotal;
  }

  return days;
}
