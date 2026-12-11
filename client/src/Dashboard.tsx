import { useState, useEffect, type FormEvent } from "react";
import LiveExplore from "./LiveExplore";
import TripItinerary from "./TripItinerary";
import BudgetPlanner from "./BudgetPlanner";
import Weather from "./Weather";
import TravelAssistant from "./TravelAssistant";

type Trip = {
  id: number;
  destination: string;
  startDate: string;
  endDate: string;
  budget: number;
  travelers: number;
};

type GroupMember = {
  id: number;
  userId: number;
  role: string;
  user: {
    id: number;
    name: string;
    email: string;
  };
};

type GroupActivity = {
  id: number;
  title: string;
  description?: string | null;
  location?: string | null;
  activityDate: string;
  addedById: number;
};

type GroupExpense = {
  id: number;
  title: string;
  amount: number;
  category: string;
  expenseDate: string;
  paidById: number;
  paidBy: {
    id: number;
    name: string;
  };
};

type GroupTrip = {
  id: number;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  totalBudget: number;
  inviteCode: string;
  creatorId: number;
  myRole?: string;
  memberCount?: number;
  members: GroupMember[];
  activities?: GroupActivity[];
  expenses?: GroupExpense[];
};

type DashboardProps = {
  name: string;
  onLogout: () => void;
};

type Page =
  | "Overview"
  | "My Trips"
  | "Explore"
  | "Weather"
  | "Budget Planner"
  | "Travel Assistant"
  | "Group Planning"
  | "Profile";

const STORAGE_KEY = "TRAVEXA_trips";
const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

function loadTrips(): Trip[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    return Array.isArray(parsed) ? (parsed as Trip[]) : [];
  } catch {
    return [];
  }
}

async function groupApi<T>(
  endpoint: string,
  method = "GET",
  body?: Record<string, unknown>
): Promise<T> {
  const token = localStorage.getItem("travexa_token");

  if (!token) {
    throw new Error("Your session has expired. Please log in again.");
  }

  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message || `Request failed with status ${response.status}.`
    );
  }

  return data as T;
}

const dashboardCss = `
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');

.wf-dashboard,
.wf-dashboard * {
  box-sizing: border-box;
}

.wf-dashboard {
  min-height: 100vh;
  display: flex;
  background: #f5f7f4;
  color: #24342d;
  font-family: 'DM Sans', Arial, sans-serif;
}

.wf-sidebar {
  width: 255px;
  min-height: 100vh;
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  padding: 30px 20px;
  background: #123f32;
  color: white;
  display: flex;
  flex-direction: column;
  z-index: 5;
}

.wf-logo {
  font-size: 27px;
  font-weight: 800;
  letter-spacing: -1px;
  padding: 4px 12px;
}

.wf-tagline {
  padding: 0 12px;
  color: #b5c9bd;
  font-size: 10px;
  letter-spacing: 2px;
  text-transform: uppercase;
}

.wf-menu-label {
  margin: 48px 12px 15px;
  color: #9db7a9;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 2px;
  text-transform: uppercase;
}

.wf-nav {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wf-nav button {
  width: 100%;
  border: 0;
  border-radius: 10px;
  padding: 14px 13px;
  text-align: left;
  color: #d6e3da;
  background: transparent;
  font-size: 14px;
  cursor: pointer;
  transition: .2s;
}

.wf-nav button:hover,
.wf-nav button.active {
  color: white;
  background: #28604d;
}

.wf-sidebar-bottom {
  margin-top: auto;
  border-top: 1px solid rgba(255,255,255,.15);
  padding-top: 20px;
}

.wf-logout {
  width: 100%;
  padding: 13px;
  border: 1px solid rgba(255,255,255,.2);
  border-radius: 10px;
  background: transparent;
  color: white;
  cursor: pointer;
}

.wf-main {
  width: calc(100% - 255px);
  margin-left: 255px;
  padding: 35px 5%;
  min-width: 0;
}

.wf-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 35px;
}

.wf-topbar p {
  margin: 0;
  color: #819087;
  font-size: 13px;
}

.wf-topbar h2 {
  margin: 5px 0 0;
  font-size: 23px;
}

.wf-avatar {
  width: 43px;
  height: 43px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #dce9df;
  color: #174b38;
  font-weight: 800;
}

.wf-primary {
  border: 0;
  border-radius: 10px;
  padding: 13px 19px;
  background: #17513d;
  color: white;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: .2s;
}

.wf-primary:hover {
  background: #236b50;
  transform: translateY(-1px);
}

.wf-primary:disabled {
  opacity: .6;
  cursor: not-allowed;
}

.wf-secondary {
  border: 1px solid #dce5dd;
  border-radius: 9px;
  padding: 10px 15px;
  background: white;
  color: #28523f;
  font-size: 13px;
  cursor: pointer;
}

.wf-welcome {
  padding: 35px;
  border-radius: 18px;
  background: linear-gradient(115deg, #174c39, #32775b);
  color: white;
  position: relative;
  overflow: hidden;
}

.wf-welcome::after {
  content: '✈';
  position: absolute;
  right: 8%;
  top: 10px;
  font-size: 115px;
  opacity: .12;
  transform: rotate(-15deg);
}

.wf-welcome .wf-eyebrow {
  color: #c0d9c8;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 2px;
}

.wf-welcome h1 {
  margin: 15px 0 10px;
  font-size: clamp(27px, 4vw, 39px);
}

.wf-welcome p {
  color: #e0ece3;
  font-size: 14px;
}

.wf-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 17px;
  margin: 25px 0 35px;
}

.wf-stat {
  padding: 23px;
  border: 1px solid #e8ece7;
  border-radius: 14px;
  background: white;
}

.wf-stat-label {
  color: #87938b;
  font-size: 12px;
}

.wf-stat-value {
  margin-top: 10px;
  font-size: 28px;
  font-weight: 800;
  color: #174b38;
}

.wf-section-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 15px;
  margin: 30px 0 18px;
}

.wf-section-heading h2 {
  margin: 0;
  font-size: 21px;
}

.wf-section-heading p {
  margin: 7px 0 0;
  color: #849087;
  font-size: 13px;
}

.wf-empty {
  padding: 45px 20px;
  text-align: center;
  border: 1px dashed #cbd8ce;
  border-radius: 15px;
  background: white;
}

.wf-empty-icon {
  font-size: 35px;
}

.wf-empty h3 {
  margin: 12px 0 8px;
}

.wf-empty p {
  color: #849087;
  font-size: 13px;
}

.wf-promo {
  margin-top: 25px;
  padding: 28px;
  border-radius: 15px;
  background: #e5eee7;
}

.wf-promo span {
  color: #668675;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 2px;
}

.wf-promo h2 {
  margin: 10px 0 17px;
  color: #174b38;
  font-size: 25px;
}

.wf-trip-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

.wf-trip-card {
  overflow: hidden;
  padding: 21px;
  border: 1px solid #e6ebe5;
  border-radius: 14px;
  background: white;
}

.wf-trip-card h3 {
  margin: 0 0 12px;
}

.wf-trip-card p {
  color: #77857b;
  font-size: 13px;
  line-height: 1.8;
}

.wf-trip-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 15px;
}

.wf-danger {
  border: 1px solid #f0d4d1;
  border-radius: 9px;
  padding: 9px 13px;
  color: #b33b34;
  background: #fff8f7;
  cursor: pointer;
}

.wf-profile-card {
  max-width: 650px;
  padding: 30px;
  border: 1px solid #e5ebe5;
  border-radius: 16px;
  background: white;
}

.wf-profile-row {
  padding: 17px 0;
  border-bottom: 1px solid #edf0ec;
}

.wf-profile-row:last-child {
  border-bottom: 0;
}

.wf-profile-label {
  color: #849087;
  font-size: 12px;
}

.wf-profile-value {
  margin-top: 6px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.wf-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(10, 30, 22, .65);
}

.wf-modal {
  width: 100%;
  max-width: 490px;
  max-height: 90vh;
  overflow-y: auto;
  padding: 30px;
  border-radius: 17px;
  background: white;
  box-shadow: 0 20px 80px rgba(0,0,0,.2);
}

.wf-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 22px;
}

.wf-modal-header h2 {
  margin: 0;
  font-size: 22px;
}

.wf-close {
  border: 0;
  background: transparent;
  color: #6d7b71;
  font-size: 25px;
  cursor: pointer;
}

.wf-form {
  display: grid;
  gap: 15px;
}

.wf-field label {
  display: block;
  margin-bottom: 7px;
  color: #53645a;
  font-size: 12px;
  font-weight: 700;
}

.wf-field input,
.wf-field select,
.wf-field textarea {
  width: 100%;
  padding: 12px;
  border: 1px solid #dce5dd;
  border-radius: 9px;
  outline: none;
  color: #24342d;
  background: white;
  font: inherit;
}

.wf-field input:focus,
.wf-field select:focus,
.wf-field textarea:focus {
  border-color: #367b5a;
  box-shadow: 0 0 0 3px rgba(54,123,90,.1);
}

.wf-error {
  color: #b33b34;
  font-size: 12px;
}

.wf-notice {
  margin-top: 20px;
  padding: 13px;
  border-radius: 10px;
  background: #eef4ee;
  color: #376448;
  font-size: 12px;
  line-height: 1.6;
}

.wf-group-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.wf-group-card {
  padding: 22px;
  border: 1px solid #e2eae2;
  border-radius: 15px;
  background: white;
}

.wf-group-card h3 {
  margin: 0 0 8px;
  color: #174b38;
}

.wf-group-card p {
  color: #77857b;
  font-size: 13px;
  line-height: 1.7;
}

.wf-group-detail {
  padding: 23px;
  border: 1px solid #e2eae2;
  border-radius: 15px;
  background: white;
  margin-top: 20px;
}

.wf-group-detail h3 {
  margin-top: 0;
}

.wf-group-list {
  display: grid;
  gap: 10px;
}

.wf-group-item {
  display: flex;
  justify-content: space-between;
  gap: 15px;
  align-items: center;
  padding: 13px;
  border: 1px solid #edf0ec;
  border-radius: 10px;
}

.wf-group-item small {
  display: block;
  color: #849087;
  margin-top: 4px;
}

.wf-code {
  padding: 10px 13px;
  border-radius: 8px;
  background: #edf4ed;
  color: #174b38;
  font-weight: 800;
  letter-spacing: 2px;
  overflow-wrap: anywhere;
}

.wf-balance {
  color: #236b50;
  font-weight: 800;
}

.wf-group-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 20px;
}

@media (max-width: 900px) {
  .wf-sidebar { width: 205px; }

  .wf-main {
    width: calc(100% - 205px);
    margin-left: 205px;
    padding: 25px 3%;
  }
}

@media (max-width: 650px) {
  .wf-dashboard { display: block; }

  .wf-sidebar {
    width: 100%;
    min-height: auto;
    position: relative;
    padding: 15px;
  }

  .wf-logo { font-size: 23px; }

  .wf-tagline,
  .wf-menu-label { display: none; }

  .wf-nav {
    flex-direction: row;
    flex-wrap: wrap;
    margin-top: 15px;
    gap: 5px;
  }

  .wf-nav button {
    width: auto;
    padding: 10px;
    font-size: 12px;
  }

  .wf-sidebar-bottom { display: none; }

  .wf-main {
    width: 100%;
    margin: 0;
    padding: 22px 16px;
  }

  .wf-topbar { margin-bottom: 20px; }

  .wf-stats {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .wf-stat { padding: 17px; }
  .wf-stat-value { font-size: 23px; }
  .wf-trip-grid,
  .wf-group-grid { grid-template-columns: 1fr; }

  .wf-welcome { padding: 25px; }

  .wf-welcome::after {
    right: 3%;
    font-size: 75px;
  }

  .wf-modal { padding: 22px; }
}
`;
export default function Dashboard({
  name,
  onLogout,
}: DashboardProps) {
  const [page, setPage] = useState<Page>("Overview");
  const [trips, setTrips] = useState<Trip[]>(loadTrips);

  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [itineraryTrip, setItineraryTrip] = useState<Trip | null>(null);

  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [budget, setBudget] = useState("");
  const [travelers, setTravelers] = useState("1");

  // GROUP PLANNING STATE
  const [groups, setGroups] = useState<GroupTrip[]>([]);
  const [selectedGroup, setSelectedGroup] =
    useState<GroupTrip | null>(null);

  const [groupLoading, setGroupLoading] = useState(false);
  const [groupError, setGroupError] = useState("");
  const [groupMessage, setGroupMessage] = useState("");

  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showJoinGroup, setShowJoinGroup] = useState(false);

  const [groupName, setGroupName] = useState("");
  const [groupDestination, setGroupDestination] = useState("");
  const [groupStartDate, setGroupStartDate] = useState("");
  const [groupEndDate, setGroupEndDate] = useState("");
  const [groupBudget, setGroupBudget] = useState("");

  const [inviteCode, setInviteCode] = useState("");

  const [activityTitle, setActivityTitle] = useState("");
  const [activityDescription, setActivityDescription] = useState("");
  const [activityLocation, setActivityLocation] = useState("");
  const [activityDate, setActivityDate] = useState("");

  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] =
    useState("Food");
  const [expenseDate, setExpenseDate] = useState("");

  const totalBudget = trips.reduce(
    (sum, trip) => sum + trip.budget,
    0
  );

  const totalTravelers = trips.reduce(
    (sum, trip) => sum + trip.travelers,
    0
  );

  // LOAD GROUPS FROM BACKEND
  async function loadGroups() {
    setGroupLoading(true);
    setGroupError("");

    try {
      const response = await groupApi<{
        groupTrips: GroupTrip[];
      }>("/api/group-trips");

      setGroups(response.groupTrips || []);

      if (selectedGroup) {
        const updated = (response.groupTrips || []).find(
          (group) => group.id === selectedGroup.id
        );

        setSelectedGroup(updated || null);
      }
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to load your groups."
      );
    } finally {
      setGroupLoading(false);
    }
  }

  // REFRESH GROUP DATA WHEN OPENING GROUP PLANNING
  useEffect(() => {
    if (page === "Group Planning") {
      void loadGroups();
    }
  }, [page]);

  // CREATE A NEW GROUP TRIP
  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setGroupError("");
    setGroupMessage("");

    if (
      !groupName.trim() ||
      !groupDestination.trim() ||
      !groupStartDate ||
      !groupEndDate ||
      !groupBudget
    ) {
      setGroupError("Please complete all group trip fields.");
      return;
    }

    if (groupEndDate < groupStartDate) {
      setGroupError("End date must be after start date.");
      return;
    }

    const budgetValue = Number(groupBudget);

    if (!Number.isFinite(budgetValue) || budgetValue <= 0) {
      setGroupError("Enter a valid group budget.");
      return;
    }

    setGroupLoading(true);

    try {
      await groupApi("/api/group-trips", "POST", {
        name: groupName.trim(),
        destination: groupDestination.trim(),
        startDate: groupStartDate,
        endDate: groupEndDate,
        totalBudget: budgetValue,
      });

      setGroupMessage("Group trip created successfully!");

      setGroupName("");
      setGroupDestination("");
      setGroupStartDate("");
      setGroupEndDate("");
      setGroupBudget("");
      setShowCreateGroup(false);

      await loadGroups();
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to create group trip."
      );
    } finally {
      setGroupLoading(false);
    }
  }

  // JOIN AN EXISTING GROUP
  async function joinGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setGroupError("");
    setGroupMessage("");

    if (!inviteCode.trim()) {
      setGroupError("Enter the group invite code.");
      return;
    }

    setGroupLoading(true);

    try {
      await groupApi("/api/group-trips/join", "POST", {
        inviteCode: inviteCode.trim(),
      });

      setGroupMessage("You joined the group successfully!");
      setInviteCode("");
      setShowJoinGroup(false);

      await loadGroups();
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to join this group."
      );
    } finally {
      setGroupLoading(false);
    }
  }

  // OPEN GROUP DETAILS
  async function openGroup(group: GroupTrip) {
    setGroupError("");
    setGroupMessage("");
    setGroupLoading(true);

    try {
      const response = await groupApi<{
        groupTrip: GroupTrip;
      }>(`/api/group-trips/${group.id}`);

      setSelectedGroup(response.groupTrip);
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to load group details."
      );
    } finally {
      setGroupLoading(false);
    }
  }

  // ADD AN ACTIVITY TO THE GROUP
  async function addGroupActivity(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!selectedGroup) return;

    setGroupError("");
    setGroupMessage("");

    if (!activityTitle.trim() || !activityDate) {
      setGroupError("Activity title and date are required.");
      return;
    }

    setGroupLoading(true);

    try {
      await groupApi(
        `/api/group-trips/${selectedGroup.id}/activities`,
        "POST",
        {
          title: activityTitle.trim(),
          description: activityDescription.trim(),
          location: activityLocation.trim(),
          activityDate,
        }
      );

      setActivityTitle("");
      setActivityDescription("");
      setActivityLocation("");
      setActivityDate("");

      setGroupMessage("Activity added successfully.");

      await refreshSelectedGroup();
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to add activity."
      );
    } finally {
      setGroupLoading(false);
    }
  }

  // ADD A GROUP EXPENSE
  async function addGroupExpense(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!selectedGroup) return;

    setGroupError("");
    setGroupMessage("");

    const amount = Number(expenseAmount);

    if (
      !expenseTitle.trim() ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !expenseDate
    ) {
      setGroupError("Enter valid expense details.");
      return;
    }

    setGroupLoading(true);

    try {
      await groupApi(
        `/api/group-trips/${selectedGroup.id}/expenses`,
        "POST",
        {
          title: expenseTitle.trim(),
          amount,
          category: expenseCategory,
          expenseDate,
        }
      );

      setExpenseTitle("");
      setExpenseAmount("");
      setExpenseCategory("Food");
      setExpenseDate("");

      setGroupMessage("Expense added successfully.");

      await refreshSelectedGroup();
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to add expense."
      );
    } finally {
      setGroupLoading(false);
    }
  }

  // REFRESH SELECTED GROUP DETAILS
  async function refreshSelectedGroup() {
    if (!selectedGroup) return;

    const response = await groupApi<{
      groupTrip: GroupTrip;
    }>(`/api/group-trips/${selectedGroup.id}`);

    setSelectedGroup(response.groupTrip);

    setGroups((previous) =>
      previous.map((group) =>
        group.id === response.groupTrip.id
          ? response.groupTrip
          : group
      )
    );
  }

  // DELETE A GROUP ACTIVITY
  async function deleteGroupActivity(activityId: number) {
    if (!selectedGroup) return;

    const confirmed = window.confirm(
      "Delete this group activity?"
    );

    if (!confirmed) return;

    setGroupError("");
    setGroupMessage("");

    try {
      await groupApi(
        `/api/group-trips/${selectedGroup.id}/activities/${activityId}`,
        "DELETE"
      );

      setGroupMessage("Activity deleted.");
      await refreshSelectedGroup();
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to delete activity."
      );
    }
  }

  // DELETE A GROUP EXPENSE
  async function deleteGroupExpense(expenseId: number) {
    if (!selectedGroup) return;

    const confirmed = window.confirm(
      "Delete this group expense?"
    );

    if (!confirmed) return;

    setGroupError("");
    setGroupMessage("");

    try {
      await groupApi(
        `/api/group-trips/${selectedGroup.id}/expenses/${expenseId}`,
        "DELETE"
      );

      setGroupMessage("Expense deleted.");
      await refreshSelectedGroup();
    } catch (err) {
      setGroupError(
        err instanceof Error
          ? err.message
          : "Unable to delete expense."
      );
    }
  }

  function saveTrips(updatedTrips: Trip[]) {
    setTrips(updatedTrips);

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(updatedTrips)
      );
    } catch {
      setError("Unable to save trips in this browser.");
    }
  }

  function openCreateTrip(destinationName = "") {
    setEditingId(null);
    setDestination(destinationName);
    setStartDate("");
    setEndDate("");
    setBudget("");
    setTravelers("1");
    setError("");
    setShowModal(true);
  }

  function openEditTrip(trip: Trip) {
    setEditingId(trip.id);
    setDestination(trip.destination);
    setStartDate(trip.startDate);
    setEndDate(trip.endDate);
    setBudget(String(trip.budget));
    setTravelers(String(trip.travelers));
    setError("");
    setShowModal(true);
  }
  // SAVE OR UPDATE PERSONAL TRIP
  function saveTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!destination.trim() || !startDate || !endDate || !budget) {
      setError("Please complete all the fields.");
      return;
    }

    if (endDate < startDate) {
      setError("End date must be after the start date.");
      return;
    }

    const budgetValue = Number(budget);
    const travelerValue = Number(travelers);

    if (!Number.isFinite(budgetValue) || budgetValue <= 0) {
      setError("Please enter a valid budget.");
      return;
    }

    if (
      !Number.isInteger(travelerValue) ||
      travelerValue < 1 ||
      travelerValue > 30
    ) {
      setError("Travellers must be between 1 and 30.");
      return;
    }

    if (editingId !== null) {
      const updatedTrips = trips.map((trip) =>
        trip.id === editingId
          ? {
              ...trip,
              destination: destination.trim(),
              startDate,
              endDate,
              budget: budgetValue,
              travelers: travelerValue,
            }
          : trip
      );

      saveTrips(updatedTrips);

      const updatedSelectedTrip = updatedTrips.find(
        (trip) => trip.id === editingId
      );

      setSelectedTrip(updatedSelectedTrip ?? null);
    } else {
      const newTrip: Trip = {
        id: Date.now(),
        destination: destination.trim(),
        startDate,
        endDate,
        budget: budgetValue,
        travelers: travelerValue,
      };

      saveTrips([newTrip, ...trips]);
    }

    setShowModal(false);
    setEditingId(null);
    setPage("My Trips");
  }

  // DELETE PERSONAL TRIP
  function deleteTrip(id: number) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this trip?"
    );

    if (!confirmed) return;

    saveTrips(trips.filter((trip) => trip.id !== id));

    if (selectedTrip?.id === id) {
      setSelectedTrip(null);
    }

    if (itineraryTrip?.id === id) {
      setItineraryTrip(null);
    }
  }

  // DATE FORMATTER
  function formatDate(date: string) {
    if (!date) return "Date not set";

    return new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString(
      "en-IN",
      {
        day: "numeric",
        month: "short",
        year: "numeric",
      }
    );
  }

  // PERSONAL TRIP CARDS
  function renderTripCards() {
    return (
      <div className="wf-trip-grid">
        {trips.map((trip) => (
          <article className="wf-trip-card" key={trip.id}>
            <h3>✈ {trip.destination}</h3>

            <p>
              <strong>Dates:</strong>{" "}
              {formatDate(trip.startDate)} –{" "}
              {formatDate(trip.endDate)}
              <br />
              <strong>Travellers:</strong> {trip.travelers}
              <br />
              <strong>Budget:</strong>{" "}
              ₹{trip.budget.toLocaleString("en-IN")}
            </p>

            <div className="wf-trip-actions">
              <button
                className="wf-secondary"
                onClick={() => setSelectedTrip(trip)}
              >
                View details
              </button>

              <button
                className="wf-secondary"
                onClick={() => openEditTrip(trip)}
              >
                Edit trip
              </button>

              <button
                className="wf-primary"
                onClick={() => setItineraryTrip(trip)}
              >
                ✨ Generate Itinerary
              </button>

              <button
                className="wf-danger"
                onClick={() => deleteTrip(trip.id)}
              >
                Delete trip
              </button>
            </div>
          </article>
        ))}
      </div>
    );
  }

  // GROUP EXPENSE TOTAL
  function getGroupExpenseTotal(group: GroupTrip) {
    return (group.expenses || []).reduce(
      (sum, expense) => sum + Number(expense.amount),
      0
    );
  }

  // GROUP EXPENSE PER MEMBER
  function getPerPersonExpense(group: GroupTrip) {
    const memberCount = group.members?.length || 0;

    if (!memberCount) return 0;

    return getGroupExpenseTotal(group) / memberCount;
  }

  // GROUP EXPENSE CATEGORY FORMAT
  function formatCurrency(amount: number) {
    return `₹${Number(amount || 0).toLocaleString("en-IN", {
      maximumFractionDigits: 2,
    })}`;
  }

  // COPY INVITE CODE
  async function copyInviteCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setGroupMessage("Invite code copied successfully!");
      setGroupError("");
    } catch {
      setGroupError(
        "Unable to copy automatically. Please select and copy the invite code."
      );
    }
  }

  // RETURN TO GROUP LIST
  function backToGroups() {
    setSelectedGroup(null);
    setGroupError("");
    setGroupMessage("");
    void loadGroups();
  }

  // OPEN CREATE GROUP FORM
  function openGroupCreateForm() {
    setGroupError("");
    setGroupMessage("");
    setGroupName("");
    setGroupDestination("");
    setGroupStartDate("");
    setGroupEndDate("");
    setGroupBudget("");
    setShowCreateGroup(true);
    setShowJoinGroup(false);
  }

  // OPEN JOIN GROUP FORM
  function openGroupJoinForm() {
    setGroupError("");
    setGroupMessage("");
    setInviteCode("");
    setShowJoinGroup(true);
    setShowCreateGroup(false);
  }
  return (
    <>
      <style>{dashboardCss}</style>

      <div className="wf-dashboard">
        <aside className="wf-sidebar">
          <div className="wf-logo">TRAVEXA</div>

          <div className="wf-tagline">
            Your World. Your Journey.
          </div>

          <p className="wf-menu-label">Workspace</p>

          <nav className="wf-nav">
            {(
              [
                "Overview",
                "My Trips",
                "Explore",
                "Weather",
                "Budget Planner",
                "Travel Assistant",
                "Group Planning",
                "Profile",
              ] as Page[]
            ).map((item) => (
              <button
                key={item}
                className={page === item ? "active" : ""}
                onClick={() => {
                  setPage(item);
                  setGroupError("");
                  setGroupMessage("");
                }}
              >
                {item === "Overview" && "⌂ "}
                {item === "My Trips" && "✈ "}
                {item === "Explore" && "◎ "}
                {item === "Weather" && "🌦️ "}
                {item === "Budget Planner" && "₹ "}
                {item === "Travel Assistant" && "🤖 "}
                {item === "Group Planning" && "👥 "}
                {item === "Profile" && "◉ "}
                {item}
              </button>
            ))}
          </nav>

          <div className="wf-sidebar-bottom">
            <button className="wf-logout" onClick={onLogout}>
              Log out
            </button>
          </div>
        </aside>

        <main className="wf-main">
          <header className="wf-topbar">
            <div>
              <p>YOUR TRAVEL WORKSPACE</p>
              <h2>{page}</h2>
            </div>

            <div className="wf-avatar">
              {name.trim().charAt(0).toUpperCase() || "T"}
            </div>
          </header>

          {/* OVERVIEW */}
          {page === "Overview" && (
            <>
              <section className="wf-welcome">
                <p className="wf-eyebrow">
                  YOUR NEXT ADVENTURE BEGINS HERE
                </p>

                <h1>Welcome back, {name}!</h1>

                <p>
                  Your world is waiting. Where will you go next?
                </p>

                <button
                  className="wf-primary"
                  onClick={() => openCreateTrip()}
                >
                  + Create new trip
                </button>
              </section>

              <section className="wf-stats">
                <div className="wf-stat">
                  <div className="wf-stat-label">Total trips</div>
                  <div className="wf-stat-value">
                    {trips.length}
                  </div>
                </div>

                <div className="wf-stat">
                  <div className="wf-stat-label">
                    Travellers planned
                  </div>
                  <div className="wf-stat-value">
                    {totalTravelers}
                  </div>
                </div>

                <div className="wf-stat">
                  <div className="wf-stat-label">
                    Total planned budget
                  </div>
                  <div className="wf-stat-value">
                    ₹{totalBudget.toLocaleString("en-IN")}
                  </div>
                </div>
              </section>

              <div className="wf-section-heading">
                <div>
                  <h2>Recent trips</h2>
                  <p>Your travel plans in one place</p>
                </div>

                {trips.length > 0 && (
                  <button
                    className="wf-secondary"
                    onClick={() => setPage("My Trips")}
                  >
                    View all →
                  </button>
                )}
              </div>

              {trips.length > 0 ? (
                <div className="wf-trip-grid">
                  {trips.slice(0, 2).map((trip) => (
                    <article
                      className="wf-trip-card"
                      key={trip.id}
                    >
                      <h3>✈ {trip.destination}</h3>

                      <p>
                        {formatDate(trip.startDate)} –{" "}
                        {formatDate(trip.endDate)}
                        <br />
                        {trip.travelers} traveller(s)
                        <br />
                        ₹{trip.budget.toLocaleString("en-IN")}
                      </p>

                      <div className="wf-trip-actions">
                        <button
                          className="wf-secondary"
                          onClick={() => setItineraryTrip(trip)}
                        >
                          ✨ Generate Itinerary
                        </button>

                        <button
                          className="wf-danger"
                          onClick={() => deleteTrip(trip.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="wf-empty">
                  <div className="wf-empty-icon">✈</div>
                  <h3>No trips planned yet</h3>
                  <p>
                    Create your first trip and start exploring.
                  </p>

                  <button
                    className="wf-primary"
                    onClick={() => openCreateTrip()}
                  >
                    Create your first trip
                  </button>
                </div>
              )}

              <section className="wf-promo">
                <span>FIND YOUR NEXT DESTINATION</span>
                <h2>Life is short. Take the trip.</h2>

                <button
                  className="wf-primary"
                  onClick={() => setPage("Explore")}
                >
                  Explore places →
                </button>
              </section>
            </>
          )}

          {/* MY TRIPS */}
          {page === "My Trips" && (
            <>
              <div className="wf-section-heading">
                <div>
                  <h2>All your journeys</h2>
                  <p>Manage the trips you have planned.</p>
                </div>

                <button
                  className="wf-primary"
                  onClick={() => openCreateTrip()}
                >
                  + Create new trip
                </button>
              </div>

              {selectedTrip && (
                <section
                  className="wf-profile-card"
                  style={{ marginBottom: 20 }}
                >
                  <div
                    className="wf-section-heading"
                    style={{ marginTop: 0 }}
                  >
                    <h2>
                      Trip details: {selectedTrip.destination}
                    </h2>

                    <button
                      className="wf-secondary"
                      onClick={() => setSelectedTrip(null)}
                    >
                      Close details
                    </button>
                  </div>

                  <div className="wf-profile-row">
                    <div className="wf-profile-label">
                      Travel dates
                    </div>
                    <div className="wf-profile-value">
                      {formatDate(selectedTrip.startDate)} –{" "}
                      {formatDate(selectedTrip.endDate)}
                    </div>
                  </div>

                  <div className="wf-profile-row">
                    <div className="wf-profile-label">
                      Travellers
                    </div>
                    <div className="wf-profile-value">
                      {selectedTrip.travelers}
                    </div>
                  </div>

                  <div className="wf-profile-row">
                    <div className="wf-profile-label">Budget</div>
                    <div className="wf-profile-value">
                      ₹{selectedTrip.budget.toLocaleString("en-IN")}
                    </div>
                  </div>

                  <button
                    className="wf-primary"
                    onClick={() => openEditTrip(selectedTrip)}
                  >
                    Edit this trip
                  </button>
                </section>
              )}

              {trips.length > 0 ? (
                renderTripCards()
              ) : (
                <div className="wf-empty">
                  <div className="wf-empty-icon">🧳</div>
                  <h3>Your trip list is empty</h3>
                  <p>Create a trip to see it here.</p>

                  <button
                    className="wf-primary"
                    onClick={() => openCreateTrip()}
                  >
                    Create trip
                  </button>
                </div>
              )}
            </>
          )}
          {/* LIVE EXPLORE */}
          {page === "Explore" && (
            <LiveExplore
              onPlanTrip={(destinationName) => {
                openCreateTrip(destinationName);
              }}
            />
          )}

          {/* WEATHER */}
          {page === "Weather" && <Weather />}

          {/* BUDGET PLANNER */}
          {page === "Budget Planner" && (
            <BudgetPlanner trips={trips} />
          )}

          {/* TRAVEL ASSISTANT */}
          {page === "Travel Assistant" && <TravelAssistant />}

          {/* GROUP PLANNING */}
          {page === "Group Planning" && (
            <>
              {!selectedGroup ? (
                <>
                  <div className="wf-section-heading">
                    <div>
                      <h2>Travel together, plan together</h2>
                      <p>
                        Create a group trip or join your friends
                        using an invite code.
                      </p>
                    </div>
                  </div>

                  <div className="wf-group-actions">
                    <button
                      className="wf-primary"
                      onClick={openGroupCreateForm}
                    >
                      + Create group trip
                    </button>

                    <button
                      className="wf-secondary"
                      onClick={openGroupJoinForm}
                    >
                      Join with invite code
                    </button>

                    <button
                      className="wf-secondary"
                      onClick={() => void loadGroups()}
                      disabled={groupLoading}
                    >
                      ↻ Refresh
                    </button>
                  </div>

                  {groupError && (
                    <p className="wf-error">{groupError}</p>
                  )}

                  {groupMessage && (
                    <div className="wf-notice">{groupMessage}</div>
                  )}

                  <div className="wf-section-heading">
                    <div>
                      <h2>Your group trips</h2>
                      <p>
                        Groups you created or joined.
                      </p>
                    </div>
                  </div>

                  {groupLoading ? (
                    <div className="wf-empty">
                      Loading your group trips...
                    </div>
                  ) : groups.length > 0 ? (
                    <div className="wf-group-grid">
                      {groups.map((group) => (
                        <article
                          className="wf-group-card"
                          key={group.id}
                        >
                          <h3>👥 {group.name}</h3>

                          <p>
                            <strong>Destination:</strong>{" "}
                            {group.destination}
                            <br />
                            <strong>Dates:</strong>{" "}
                            {formatDate(group.startDate)} –{" "}
                            {formatDate(group.endDate)}
                            <br />
                            <strong>Budget:</strong>{" "}
                            {formatCurrency(group.totalBudget)}
                            <br />
                            <strong>Members:</strong>{" "}
                            {group.members?.length || 0}
                          </p>

                          <button
                            className="wf-primary"
                            onClick={() => void openGroup(group)}
                          >
                            Open group →
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="wf-empty">
                      <div className="wf-empty-icon">👥</div>
                      <h3>No group trips yet</h3>
                      <p>
                        Create a group trip and invite your friends
                        to plan together.
                      </p>

                      <button
                        className="wf-primary"
                        onClick={openGroupCreateForm}
                      >
                        Create your first group
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="wf-section-heading">
                    <div>
                      <h2>{selectedGroup.name}</h2>
                      <p>
                        {selectedGroup.destination} ·{" "}
                        {formatDate(selectedGroup.startDate)} –{" "}
                        {formatDate(selectedGroup.endDate)}
                      </p>
                    </div>

                    <button
                      className="wf-secondary"
                      onClick={backToGroups}
                    >
                      ← All groups
                    </button>
                  </div>

                  {groupError && (
                    <p className="wf-error">{groupError}</p>
                  )}

                  {groupMessage && (
                    <div className="wf-notice">{groupMessage}</div>
                  )}

                  <section className="wf-stats">
                    <div className="wf-stat">
                      <div className="wf-stat-label">
                        Group members
                      </div>
                      <div className="wf-stat-value">
                        {selectedGroup.members?.length || 0}
                      </div>
                    </div>

                    <div className="wf-stat">
                      <div className="wf-stat-label">
                        Total expenses
                      </div>
                      <div className="wf-stat-value">
                        {formatCurrency(
                          getGroupExpenseTotal(selectedGroup)
                        )}
                      </div>
                    </div>

                    <div className="wf-stat">
                      <div className="wf-stat-label">
                        Equal share per member
                      </div>
                      <div className="wf-stat-value">
                        {formatCurrency(
                          getPerPersonExpense(selectedGroup)
                        )}
                      </div>
                    </div>
                  </section>

                  <section className="wf-group-detail">
                    <h3>📨 Invite your friends</h3>
                    <p>
                      Share this invite code with your travel
                      companions so they can join your group.
                    </p>

                    <div className="wf-group-actions">
                      <span className="wf-code">
                        {selectedGroup.inviteCode}
                      </span>

                      <button
                        className="wf-secondary"
                        onClick={() =>
                          void copyInviteCode(
                            selectedGroup.inviteCode
                          )
                        }
                      >
                        Copy code
                      </button>
                    </div>
                  </section>

                  <section className="wf-group-detail">
                    <h3>👤 Group members</h3>

                    <div className="wf-group-list">
                      {selectedGroup.members?.map((member) => (
                        <div
                          className="wf-group-item"
                          key={member.id}
                        >
                          <div>
                            <strong>{member.user.name}</strong>
                            <small>{member.user.email}</small>
                          </div>

                          <span className="wf-code">
                            {member.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="wf-group-detail">
                    <h3>🗓 Shared activities</h3>

                    <form
                      className="wf-form"
                      onSubmit={addGroupActivity}
                    >
                      <div className="wf-field">
                        <label>Activity title</label>
                        <input
                          value={activityTitle}
                          onChange={(event) =>
                            setActivityTitle(event.target.value)
                          }
                          placeholder="Example: Visit the beach"
                          required
                        />
                      </div>

                      <div className="wf-field">
                        <label>Description</label>
                        <textarea
                          value={activityDescription}
                          onChange={(event) =>
                            setActivityDescription(event.target.value)
                          }
                          placeholder="Add activity details"
                          rows={2}
                        />
                      </div>

                      <div className="wf-field">
                        <label>Location</label>
                        <input
                          value={activityLocation}
                          onChange={(event) =>
                            setActivityLocation(event.target.value)
                          }
                          placeholder="Enter location"
                        />
                      </div>

                      <div className="wf-field">
                        <label>Activity date</label>
                        <input
                          type="date"
                          value={activityDate}
                          onChange={(event) =>
                            setActivityDate(event.target.value)
                          }
                          required
                        />
                      </div>

                      <button
                        className="wf-primary"
                        type="submit"
                        disabled={groupLoading}
                      >
                        + Add activity
                      </button>
                    </form>

                    <div className="wf-group-list" style={{ marginTop: 20 }}>
                      {selectedGroup.activities?.length ? (
                        selectedGroup.activities.map((activity) => (
                          <div
                            className="wf-group-item"
                            key={activity.id}
                          >
                            <div>
                              <strong>{activity.title}</strong>
                              <small>
                                {formatDate(activity.activityDate)}
                                {activity.location
                                  ? ` · ${activity.location}`
                                  : ""}
                              </small>
                              {activity.description && (
                                <small>{activity.description}</small>
                              )}
                            </div>

                            <button
                              className="wf-danger"
                              onClick={() =>
                                void deleteGroupActivity(activity.id)
                              }
                            >
                              Delete
                            </button>
                          </div>
                        ))
                      ) : (
                        <p>No activities added yet.</p>
                      )}
                    </div>
                  </section>

                  <section className="wf-group-detail">
                    <h3>💰 Shared expenses</h3>

                    <form
                      className="wf-form"
                      onSubmit={addGroupExpense}
                    >
                      <div className="wf-field">
                        <label>Expense title</label>
                        <input
                          value={expenseTitle}
                          onChange={(event) =>
                            setExpenseTitle(event.target.value)
                          }
                          placeholder="Example: Hotel booking"
                          required
                        />
                      </div>

                      <div className="wf-field">
                        <label>Amount (₹)</label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={expenseAmount}
                          onChange={(event) =>
                            setExpenseAmount(event.target.value)
                          }
                          placeholder="Enter amount"
                          required
                        />
                      </div>

                      <div className="wf-field">
                        <label>Category</label>
                        <select
                          value={expenseCategory}
                          onChange={(event) =>
                            setExpenseCategory(event.target.value)
                          }
                        >
                          <option>Food</option>
                          <option>Accommodation</option>
                          <option>Transport</option>
                          <option>Activities</option>
                          <option>Shopping</option>
                          <option>Other</option>
                        </select>
                      </div>

                      <div className="wf-field">
                        <label>Expense date</label>
                        <input
                          type="date"
                          value={expenseDate}
                          onChange={(event) =>
                            setExpenseDate(event.target.value)
                          }
                          required
                        />
                      </div>

                      <button
                        className="wf-primary"
                        type="submit"
                        disabled={groupLoading}
                      >
                        + Add expense
                      </button>
                    </form>

                    <div className="wf-group-list" style={{ marginTop: 20 }}>
                      {selectedGroup.expenses?.length ? (
                        selectedGroup.expenses.map((expense) => (
                          <div
                            className="wf-group-item"
                            key={expense.id}
                          >
                            <div>
                              <strong>{expense.title}</strong>
                              <small>
                                {expense.category} ·{" "}
                                {formatDate(expense.expenseDate)}
                              </small>
                              <small>
                                Paid by: {expense.paidBy?.name || "Member"}
                              </small>
                            </div>

                            <div style={{ textAlign: "right" }}>
                              <strong className="wf-balance">
                                {formatCurrency(expense.amount)}
                              </strong>
                              <div style={{ marginTop: 7 }}>
                                <button
                                  className="wf-danger"
                                  onClick={() =>
                                    void deleteGroupExpense(expense.id)
                                  }
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p>No expenses recorded yet.</p>
                      )}
                    </div>

                    <div className="wf-notice">
                      Equal share is calculated as total recorded
                      expenses divided by the number of group members.
                      It is an estimate, not a settlement of who owes
                      whom.
                    </div>
                  </section>
                </>
              )}
            </>
          )}
          {/* PROFILE */}
          {page === "Profile" && (
            <>
              <div className="wf-section-heading">
                <div>
                  <h2>Your profile</h2>
                  <p>Your TRAVEXA account information.</p>
                </div>
              </div>

              <section className="wf-profile-card">
                <div className="wf-profile-row">
                  <div className="wf-profile-label">Name</div>
                  <div className="wf-profile-value">{name}</div>
                </div>

                <div className="wf-profile-row">
                  <div className="wf-profile-label">Account</div>
                  <div className="wf-profile-value">
                    TRAVEXA traveller
                  </div>
                </div>

                <div className="wf-profile-row">
                  <div className="wf-profile-label">
                    Total personal trips
                  </div>
                  <div className="wf-profile-value">
                    {trips.length}
                  </div>
                </div>

                <div className="wf-profile-row">
                  <div className="wf-profile-label">
                    Group trips
                  </div>
                  <div className="wf-profile-value">
                    {groups.length}
                  </div>
                </div>

                <div className="wf-notice">
                  Your account is authenticated through the TRAVEXA
                  backend. Group trips, activities and expenses are
                  stored through the group APIs.
                </div>

                <button
                  className="wf-primary"
                  style={{ marginTop: 20 }}
                  onClick={onLogout}
                >
                  Log out
                </button>
              </section>
            </>
          )}
        </main>
      </div>

      {/* CREATE / EDIT PERSONAL TRIP MODAL */}
      {showModal && (
        <div
          className="wf-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setShowModal(false);
            }
          }}
        >
          <section
            className="wf-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trip-modal-title"
          >
            <div className="wf-modal-header">
              <h2 id="trip-modal-title">
                {editingId !== null ? "Edit trip" : "Create a trip"}
              </h2>

              <button
                className="wf-close"
                onClick={() => setShowModal(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form className="wf-form" onSubmit={saveTrip}>
              <div className="wf-field">
                <label>Destination</label>
                <input
                  value={destination}
                  onChange={(event) =>
                    setDestination(event.target.value)
                  }
                  placeholder="Where do you want to go?"
                  required
                />
              </div>

              <div className="wf-field">
                <label>Start date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(event) =>
                    setStartDate(event.target.value)
                  }
                  required
                />
              </div>

              <div className="wf-field">
                <label>End date</label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) =>
                    setEndDate(event.target.value)
                  }
                  required
                />
              </div>

              <div className="wf-field">
                <label>Total budget (₹)</label>
                <input
                  type="number"
                  min="1"
                  value={budget}
                  onChange={(event) =>
                    setBudget(event.target.value)
                  }
                  placeholder="Enter your budget"
                  required
                />
              </div>

              <div className="wf-field">
                <label>Number of travellers</label>
                <input
                  type="number"
                  min="1"
                  max="30"
                  value={travelers}
                  onChange={(event) =>
                    setTravelers(event.target.value)
                  }
                  required
                />
              </div>

              {error && <p className="wf-error">{error}</p>}

              <button className="wf-primary" type="submit">
                {editingId !== null ? "Save changes" : "Create trip"}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* CREATE GROUP MODAL */}
      {showCreateGroup && (
        <div
          className="wf-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setShowCreateGroup(false);
            }
          }}
        >
          <section className="wf-modal">
            <div className="wf-modal-header">
              <h2>Create group trip</h2>

              <button
                className="wf-close"
                onClick={() => setShowCreateGroup(false)}
              >
                ×
              </button>
            </div>

            <form className="wf-form" onSubmit={createGroup}>
              <div className="wf-field">
                <label>Group name</label>
                <input
                  value={groupName}
                  onChange={(event) =>
                    setGroupName(event.target.value)
                  }
                  placeholder="Example: Friends Goa Trip"
                  required
                />
              </div>

              <div className="wf-field">
                <label>Destination</label>
                <input
                  value={groupDestination}
                  onChange={(event) =>
                    setGroupDestination(event.target.value)
                  }
                  placeholder="Enter destination"
                  required
                />
              </div>

              <div className="wf-field">
                <label>Start date</label>
                <input
                  type="date"
                  value={groupStartDate}
                  onChange={(event) =>
                    setGroupStartDate(event.target.value)
                  }
                  required
                />
              </div>

              <div className="wf-field">
                <label>End date</label>
                <input
                  type="date"
                  min={groupStartDate || undefined}
                  value={groupEndDate}
                  onChange={(event) =>
                    setGroupEndDate(event.target.value)
                  }
                  required
                />
              </div>

              <div className="wf-field">
                <label>Total group budget (₹)</label>
                <input
                  type="number"
                  min="1"
                  value={groupBudget}
                  onChange={(event) =>
                    setGroupBudget(event.target.value)
                  }
                  placeholder="Enter total group budget"
                  required
                />
              </div>

              {groupError && (
                <p className="wf-error">{groupError}</p>
              )}

              <button
                className="wf-primary"
                type="submit"
                disabled={groupLoading}
              >
                {groupLoading ? "Creating..." : "Create group"}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* JOIN GROUP MODAL */}
      {showJoinGroup && (
        <div
          className="wf-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setShowJoinGroup(false);
            }
          }}
        >
          <section className="wf-modal">
            <div className="wf-modal-header">
              <h2>Join a group trip</h2>

              <button
                className="wf-close"
                onClick={() => setShowJoinGroup(false)}
              >
                ×
              </button>
            </div>

            <form className="wf-form" onSubmit={joinGroup}>
              <div className="wf-field">
                <label>Group invite code</label>
                <input
                  value={inviteCode}
                  onChange={(event) =>
                    setInviteCode(event.target.value.toUpperCase())
                  }
                  placeholder="Enter invite code"
                  required
                />
              </div>

              {groupError && (
                <p className="wf-error">{groupError}</p>
              )}

              <button
                className="wf-primary"
                type="submit"
                disabled={groupLoading}
              >
                {groupLoading ? "Joining..." : "Join group"}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* GENERATED ITINERARY */}
      {itineraryTrip && (
        <TripItinerary
          trip={itineraryTrip}
          onClose={() => setItineraryTrip(null)}
        />
      )}
    </>
  );
}
