
import { useEffect, useMemo, useState, type FormEvent } from "react";

type Trip = {
  id: number;
  destination: string;
  startDate: string;
  endDate: string;
  budget: number;
  travelers: number;
};

type BudgetPlannerProps = {
  trips: Trip[];
};

type Category =
  | "Accommodation"
  | "Food"
  | "Transport"
  | "Activities"
  | "Other";

type Expense = {
  id: number;
  tripId: number;
  title: string;
  amount: number;
  category: Category;
  date: string;
  notes: string;
};

type Allocation = Record<Category, number>;

const EXPENSE_STORAGE_KEY = "TRAVEXA_expenses";
const ALLOCATION_STORAGE_KEY = "TRAVEXA_budget_allocations";

const CATEGORIES: Category[] = [
  "Accommodation",
  "Food",
  "Transport",
  "Activities",
  "Other",
];

const DEFAULT_ALLOCATION: Allocation = {
  Accommodation: 35,
  Food: 25,
  Transport: 20,
  Activities: 15,
  Other: 5,
};

const CATEGORY_ICONS: Record<Category, string> = {
  Accommodation: "⌂",
  Food: "♨",
  Transport: "↗",
  Activities: "✦",
  Other: "＋",
};

function readExpenses(): Expense[] {
  try {
    const raw = localStorage.getItem(EXPENSE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Expense[]) : [];
  } catch {
    return [];
  }
}

function readAllocations(): Record<string, Allocation> {
  try {
    const raw = localStorage.getItem(ALLOCATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, Allocation>)
      : {};
  } catch {
    return {};
  }
}

function formatCurrency(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function todayString(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function exportExpensesToCSV(
  expenses: Expense[],
  destination: string
): void {
  if (!expenses.length) {
    window.alert("No expenses available to export.");
    return;
  }

  const headers = [
    "Trip",
    "Expense",
    "Category",
    "Amount (INR)",
    "Date",
    "Notes",
  ];

  const escapeCSV = (value: string | number) =>
    `"${String(value).replace(/"/g, '""')}"`;

  const rows = expenses.map((expense) => [
    destination,
    expense.title,
    expense.category,
    expense.amount,
    expense.date,
    expense.notes,
  ]);

  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCSV).join(","))
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  const safeDestination = destination
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "");

  link.href = url;
  link.download = `TRAVEXA-${safeDestination || "trip"}-expenses.csv`;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

function getTripDates(
  startDate: string,
  endDate: string
): string[] {
  if (!startDate || !endDate) return [];

  const start = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end < start
  ) {
    return [];
  }

  const dates: string[] = [];
  const cursor = new Date(start);

  while (cursor <= end && dates.length < 90) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, "0");
    const day = String(cursor.getDate()).padStart(2, "0");

    dates.push(`${year}-${month}-${day}`);
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

const styles = `
.budget-page {
  color: #24342d;
  font-family: 'DM Sans', Arial, sans-serif;
}

.budget-hero {
  padding: 28px 30px;
  border-radius: 18px;
  color: #fff;
  background: linear-gradient(115deg, #123f32, #32775b);
  margin-bottom: 22px;
}

.budget-hero-kicker {
  margin: 0 0 9px;
  color: #c5ddce;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 2px;
}

.budget-hero h1 {
  margin: 0;
  font-size: clamp(25px, 3vw, 34px);
}

.budget-hero p {
  margin: 9px 0 0;
  color: #e0ece3;
  font-size: 13px;
  line-height: 1.6;
}

.budget-panel {
  background: #fff;
  border: 1px solid #e6ebe5;
  border-radius: 15px;
  padding: 20px;
  min-width: 0;
}

.budget-trip-select {
  width: 100%;
  max-width: 420px;
  border: 1px solid #dce5dd;
  border-radius: 10px;
  padding: 12px 13px;
  background: #fff;
  color: #24342d;
  font: inherit;
  outline: none;
}

.budget-label {
  display: block;
  margin: 0 0 8px;
  color: #75847a;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1px;
}

.budget-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 13px;
  margin: 18px 0;
}

.budget-stat {
  background: #fff;
  border: 1px solid #e6ebe5;
  border-radius: 14px;
  padding: 18px;
  min-width: 0;
}

.budget-stat-label {
  color: #7d8a81;
  font-size: 11px;
}

.budget-stat-value {
  margin-top: 9px;
  color: #174b38;
  font-size: clamp(19px, 2vw, 25px);
  font-weight: 800;
  overflow-wrap: anywhere;
}

.budget-progress-track,
.budget-allocation-track {
  width: 100%;
  height: 9px;
  overflow: hidden;
  border-radius: 99px;
  background: #e7ede7;
}

.budget-progress-fill,
.budget-allocation-fill {
  height: 100%;
  border-radius: 99px;
  background: #32805a;
  transition: width .2s ease;
}

.budget-progress-fill.over {
  background: #c45a4d;
}

.budget-section-title {
  margin: 0;
  color: #24342d;
  font-size: 18px;
}

.budget-muted {
  color: #829087;
  font-size: 12px;
  line-height: 1.6;
}

.budget-allocation-list {
  display: grid;
  gap: 14px;
  margin-top: 18px;
}

.budget-allocation-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  margin-bottom: 7px;
  font-size: 13px;
}

.budget-allocation-name {
  display: flex;
  gap: 9px;
  align-items: center;
  font-weight: 700;
}

.budget-category-icon {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  background: #edf4ee;
  color: #286047;
  font-weight: 800;
}

.budget-allocation-sub {
  margin-top: 5px;
  color: #89958d;
  font-size: 11px;
}

.budget-grid-two {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(280px, .85fr);
  gap: 16px;
  margin-top: 16px;
}

.budget-insight {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 14px;
  border-radius: 11px;
  background: #eaf2eb;
  color: #315a43;
  font-size: 13px;
  line-height: 1.6;
}

.budget-insight.warning {
  background: #fff4e5;
  color: #8b5a1b;
}

.budget-insight.danger {
  background: #fff0ee;
  color: #a33d34;
}

.budget-expense-list {
  display: grid;
  gap: 0;
  margin-top: 12px;
}

.budget-expense-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px solid #edf0ec;
}

.budget-expense-row:last-child {
  border-bottom: 0;
}

.budget-expense-title {
  font-size: 13px;
  font-weight: 800;
}

.budget-expense-meta {
  margin-top: 4px;
  color: #87938b;
  font-size: 11px;
}

.budget-expense-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.budget-expense-amount {
  font-size: 14px;
  font-weight: 800;
  white-space: nowrap;
}

.budget-small-btn {
  border: 1px solid #dce5dd;
  border-radius: 8px;
  background: #fff;
  color: #315a43;
  padding: 7px 9px;
  cursor: pointer;
  font-size: 11px;
}

.budget-danger-btn {
  border-color: #f0d4d1;
  color: #b33b34;
  background: #fff8f7;
}

.budget-primary-btn {
  border: 0;
  border-radius: 10px;
  padding: 11px 16px;
  background: #17513d;
  color: #fff;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}

.budget-primary-btn:hover {
  background: #236b50;
}

.budget-secondary-btn {
  border: 1px solid #dce5dd;
  border-radius: 10px;
  padding: 10px 14px;
  background: #fff;
  color: #28523f;
  font-size: 12px;
  cursor: pointer;
}

.budget-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 13px;
}

.budget-field label {
  display: block;
  margin-bottom: 6px;
  color: #53645a;
  font-size: 11px;
  font-weight: 800;
}

.budget-field input,
.budget-field select,
.budget-field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 11px 12px;
  border: 1px solid #dce5dd;
  border-radius: 9px;
  background: #fff;
  color: #24342d;
  font: inherit;
  font-size: 13px;
  outline: none;
}

.budget-field textarea {
  min-height: 70px;
  resize: vertical;
}

.budget-field input:focus,
.budget-field select:focus,
.budget-field textarea:focus {
  border-color: #367b5a;
  box-shadow: 0 0 0 3px rgba(54, 123, 90, .1);
}

.budget-empty {
  padding: 28px 15px;
  text-align: center;
  border: 1px dashed #cbd8ce;
  border-radius: 12px;
  color: #829087;
  font-size: 13px;
}

.budget-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgba(10, 30, 22, .62);
}

.budget-modal {
  width: 100%;
  max-width: 520px;
  max-height: 90vh;
  overflow: auto;
  padding: 24px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 20px 70px rgba(0, 0, 0, .22);
}

.budget-modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
}

.budget-modal-head h2 {
  margin: 0;
  font-size: 20px;
}

.budget-close {
  border: 0;
  background: transparent;
  color: #6d7b71;
  font-size: 25px;
  cursor: pointer;
}

.budget-filter {
  border: 1px solid #dce5dd;
  border-radius: 9px;
  padding: 9px 11px;
  background: #fff;
  color: #315a43;
  font: inherit;
  font-size: 12px;
}

.budget-alert {
  margin-top: 12px;
  color: #b33b34;
  font-size: 12px;
}

.budget-chart-list {
  display: grid;
  gap: 13px;
  margin-top: 16px;
}

.budget-chart-row {
  display: grid;
  grid-template-columns: 105px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  font-size: 12px;
}

.budget-chart-label {
  color: #64746a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.budget-chart-track {
  height: 11px;
  border-radius: 99px;
  overflow: hidden;
  background: #e9eee9;
}

.budget-chart-fill {
  height: 100%;
  border-radius: 99px;
  background: linear-gradient(90deg, #2e7958, #76aa83);
}

.budget-chart-value {
  color: #315a43;
  font-weight: 800;
  white-space: nowrap;
}

.budget-day-card {
  padding: 13px 0;
  border-bottom: 1px solid #edf0ec;
}

.budget-day-card:last-child {
  border-bottom: 0;
}

.budget-day-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  font-size: 12px;
}

.budget-day-date {
  color: #315a43;
  font-weight: 800;
}

.budget-day-meta {
  color: #87938b;
  font-size: 11px;
  margin-top: 4px;
}

.budget-allocation-warning {
  margin-top: 12px;
  padding: 11px 13px;
  border-radius: 9px;
  background: #fff4e5;
  color: #8b5a1b;
  font-size: 12px;
  line-height: 1.5;
}

@media (max-width: 850px) {
  .budget-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .budget-grid-two {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .budget-hero {
    padding: 23px 20px;
  }

  .budget-summary {
    gap: 9px;
  }

  .budget-stat {
    padding: 14px;
  }

  .budget-form-grid {
    grid-template-columns: 1fr;
  }

  .budget-expense-row {
    align-items: flex-start;
  }

  .budget-expense-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}
`;

export default function BudgetPlanner({
  trips,
}: BudgetPlannerProps) {
  const [expenses, setExpenses] = useState<Expense[]>(readExpenses);

  const [allocationsByTrip, setAllocationsByTrip] =
    useState<Record<string, Allocation>>(readAllocations);

  const [selectedTripId, setSelectedTripId] = useState<string>(
    trips.length ? String(trips[0].id) : ""
  );

  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const [filterCategory, setFilterCategory] = useState("All");
  const [formError, setFormError] = useState("");

  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState<Category>("Food");
  const [expenseDate, setExpenseDate] = useState(todayString());
  const [expenseNotes, setExpenseNotes] = useState("");

  useEffect(() => {
    if (!selectedTripId && trips.length) {
      setSelectedTripId(String(trips[0].id));
    }

    if (
      selectedTripId &&
      !trips.some((trip) => String(trip.id) === selectedTripId)
    ) {
      setSelectedTripId(trips.length ? String(trips[0].id) : "");
    }
  }, [trips, selectedTripId]);

  useEffect(() => {
    try {
      localStorage.setItem(EXPENSE_STORAGE_KEY, JSON.stringify(expenses));
    } catch {
      // Keep the current session usable if browser storage is unavailable.
    }
  }, [expenses]);

  useEffect(() => {
    try {
      localStorage.setItem(
        ALLOCATION_STORAGE_KEY,
        JSON.stringify(allocationsByTrip)
      );
    } catch {
      // Keep the current session usable if browser storage is unavailable.
    }
  }, [allocationsByTrip]);

  const selectedTrip = trips.find(
    (trip) => String(trip.id) === selectedTripId
  );

  const tripExpenses = useMemo(
    () =>
      expenses.filter(
        (expense) => String(expense.tripId) === selectedTripId
      ),
    [expenses, selectedTripId]
  );

  const totalSpent = tripExpenses.reduce(
    (sum, expense) => sum + expense.amount,
    0
  );

  const tripBudget = selectedTrip?.budget ?? 0;
  const remaining = tripBudget - totalSpent;

  const spentPercent =
    tripBudget > 0 ? (totalSpent / tripBudget) * 100 : 0;

  const allocation =
    allocationsByTrip[selectedTripId] ?? DEFAULT_ALLOCATION;

  const categoryTotals = useMemo(() => {
    const totals: Record<Category, number> = {
      Accommodation: 0,
      Food: 0,
      Transport: 0,
      Activities: 0,
      Other: 0,
    };

    tripExpenses.forEach((expense) => {
      totals[expense.category] += expense.amount;
    });

    return totals;
  }, [tripExpenses]);

  const tripDates = useMemo(
    () =>
      selectedTrip
        ? getTripDates(selectedTrip.startDate, selectedTrip.endDate)
        : [],
    [selectedTrip]
  );

  const dailyTotals = useMemo(() => {
    const totals: Record<string, number> = {};

    tripExpenses.forEach((expense) => {
      totals[expense.date] = (totals[expense.date] ?? 0) + expense.amount;
    });

    return totals;
  }, [tripExpenses]);

  const dailyBudget =
    tripDates.length > 0 ? tripBudget / tripDates.length : 0;

  const maxDailySpent = Math.max(
    dailyBudget,
    ...Object.values(dailyTotals),
    1
  );

  const visibleExpenses = tripExpenses
    .filter(
      (expense) =>
        filterCategory === "All" ||
        expense.category === filterCategory
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.id - a.id
    );

  const insight = useMemo(() => {
    if (!selectedTrip) {
      return "Create a trip in My Trips to start planning your travel budget.";
    }

    if (tripBudget <= 0) {
      return "Add a trip budget in My Trips to activate budget tracking.";
    }

    if (totalSpent > tripBudget) {
      return `You are ${formatCurrency(
        totalSpent - tripBudget
      )} over your total trip budget. Review your recent expenses.`;
    }

    const overCategory = CATEGORIES.find(
      (category) =>
        categoryTotals[category] >
        (tripBudget * allocation[category]) / 100
    );

    if (overCategory) {
      return `${overCategory} spending has exceeded its suggested allocation. You still have ${formatCurrency(
        remaining
      )} in your overall trip budget.`;
    }

    if (spentPercent >= 80) {
      return `You have used ${spentPercent.toFixed(
        0
      )}% of your total budget. Consider limiting non-essential spending.`;
    }

    return `You have used ${spentPercent.toFixed(
      1
    )}% of your budget and have ${formatCurrency(
      Math.max(0, remaining)
    )} remaining. Keep tracking your expenses to stay on plan.`;
  }, [
    selectedTrip,
    tripBudget,
    totalSpent,
    categoryTotals,
    allocation,
    remaining,
    spentPercent,
  ]);

  function persistExpenses(next: Expense[]) {
    setExpenses(next);
  }

  function openAddExpense() {
    setEditingExpenseId(null);
    setExpenseTitle("");
    setExpenseAmount("");
    setExpenseCategory("Food");
    setExpenseDate(todayString());
    setExpenseNotes("");
    setFormError("");
    setShowExpenseForm(true);
  }

  function openEditExpense(expense: Expense) {
    setEditingExpenseId(expense.id);
    setExpenseTitle(expense.title);
    setExpenseAmount(String(expense.amount));
    setExpenseCategory(expense.category);
    setExpenseDate(expense.date);
    setExpenseNotes(expense.notes);
    setFormError("");
    setShowExpenseForm(true);
  }

  function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    const amount = Number(expenseAmount);

    if (!selectedTrip) {
      setFormError("Select a trip before adding an expense.");
      return;
    }

    if (!expenseTitle.trim()) {
      setFormError("Enter an expense name.");
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Enter a valid amount greater than zero.");
      return;
    }

    if (!expenseDate) {
      setFormError("Select the expense date.");
      return;
    }

    if (
      expenseDate < selectedTrip.startDate ||
      expenseDate > selectedTrip.endDate
    ) {
      setFormError(
        "Choose a date within your selected trip dates."
      );
      return;
    }

    if (editingExpenseId !== null) {
      persistExpenses(
        expenses.map((expense) =>
          expense.id === editingExpenseId
            ? {
                ...expense,
                title: expenseTitle.trim(),
                amount,
                category: expenseCategory,
                date: expenseDate,
                notes: expenseNotes.trim(),
              }
            : expense
        )
      );
    } else {
      const newExpense: Expense = {
        id: Date.now(),
        tripId: selectedTrip.id,
        title: expenseTitle.trim(),
        amount,
        category: expenseCategory,
        date: expenseDate,
        notes: expenseNotes.trim(),
      };

      persistExpenses([newExpense, ...expenses]);
    }

    setShowExpenseForm(false);
  }

  function deleteExpense(id: number) {
    if (!window.confirm("Delete this expense?")) return;

    persistExpenses(
      expenses.filter((expense) => expense.id !== id)
    );
  }

  function updateAllocation(category: Category, value: number) {
    setAllocationsByTrip((current) => ({
      ...current,
      [selectedTripId]: {
        ...(current[selectedTripId] ?? DEFAULT_ALLOCATION),
        [category]: value,
      },
    }));
  }

  const allocationTotal = CATEGORIES.reduce(
    (sum, category) => sum + allocation[category],
    0
  );

  return (
    <div className="budget-page">
      <style>{styles}</style>

      <section className="budget-hero">
        <p className="budget-hero-kicker">
          TRAVEL FINANCE ASSISTANT
        </p>

        <h1>Travel smarter. Spend wiser.</h1>

        <p>
          Your complete travel budget, expenses and spending insights
          in one place.
        </p>
      </section>

      <section className="budget-panel">
        <label
          className="budget-label"
          htmlFor="budget-trip-select"
        >
          SELECT YOUR TRIP
        </label>

        {trips.length > 0 ? (
          <select
            id="budget-trip-select"
            className="budget-trip-select"
            value={selectedTripId}
            onChange={(event) => {
              setSelectedTripId(event.target.value);
              setFilterCategory("All");
            }}
          >
            {trips.map((trip) => (
              <option key={trip.id} value={String(trip.id)}>
                {trip.destination} · {trip.startDate} to {trip.endDate}
              </option>
            ))}
          </select>
        ) : (
          <div className="budget-empty">
            No trips found. Create a trip in{" "}
            <strong>My Trips</strong> first. Your trip budget will
            appear here automatically.
          </div>
        )}

        {selectedTrip && (
          <p
            className="budget-muted"
            style={{ marginBottom: 0 }}
          >
            {selectedTrip.startDate} – {selectedTrip.endDate} ·{" "}
            {selectedTrip.travelers} traveller(s)
          </p>
        )}
      </section>

      {selectedTrip && (
        <>
          <section className="budget-summary">
            <div className="budget-stat">
              <div className="budget-stat-label">TOTAL BUDGET</div>
              <div className="budget-stat-value">
                {formatCurrency(tripBudget)}
              </div>
            </div>

            <div className="budget-stat">
              <div className="budget-stat-label">TOTAL SPENT</div>
              <div
                className="budget-stat-value"
                style={{ color: "#b56a36" }}
              >
                {formatCurrency(totalSpent)}
              </div>
            </div>

            <div className="budget-stat">
              <div className="budget-stat-label">REMAINING</div>
              <div
                className="budget-stat-value"
                style={{
                  color: remaining < 0 ? "#b33b34" : "#174b38",
                }}
              >
                {formatCurrency(remaining)}
              </div>
            </div>

            <div className="budget-stat">
              <div className="budget-stat-label">BUDGET USED</div>
              <div className="budget-stat-value">
                {spentPercent.toFixed(1)}%
              </div>
            </div>
          </section>

          <section className="budget-panel">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "center",
                marginBottom: 12,
              }}
            >
              <div>
                <h2 className="budget-section-title">
                  Overall budget progress
                </h2>

                <p
                  className="budget-muted"
                  style={{ margin: "5px 0 0" }}
                >
                  Track how much of your trip budget has been used.
                </p>
              </div>

              <strong
                style={{
                  color: remaining < 0 ? "#b33b34" : "#286047",
                  whiteSpace: "nowrap",
                }}
              >
                {spentPercent.toFixed(1)}%
              </strong>
            </div>

            <div className="budget-progress-track">
              <div
                className={`budget-progress-fill ${
                  spentPercent > 100 ? "over" : ""
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(0, spentPercent)
                  )}%`,
                }}
              />
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                marginTop: 8,
              }}
            >
              <span className="budget-muted">
                {formatCurrency(totalSpent)} spent
              </span>

              <span className="budget-muted">
                {formatCurrency(tripBudget)} budget
              </span>
            </div>
          </section>

          <section
            className="budget-panel"
            style={{ marginTop: 16 }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "flex-start",
                flexWrap: "wrap",
              }}
            >
              <div>
                <h2 className="budget-section-title">
                  Daily spending analytics
                </h2>

                <p
                  className="budget-muted"
                  style={{ margin: "5px 0 0" }}
                >
                  Compare your recorded daily expenses with an
                  even-share daily budget.
                </p>
              </div>

              <div style={{ textAlign: "right" }}>
                <strong
                  style={{ color: "#174b38", fontSize: 15 }}
                >
                  {formatCurrency(dailyBudget)}
                </strong>

                <div className="budget-muted">
                  Suggested per day
                </div>
              </div>
            </div>

            {tripDates.length ? (
              <div className="budget-chart-list">
                {tripDates.map((date) => {
                  const spent = dailyTotals[date] ?? 0;
                  const width = Math.min(
                    100,
                    (spent / maxDailySpent) * 100
                  );
                  const overDaily =
                    dailyBudget > 0 && spent > dailyBudget;

                  return (
                    <div className="budget-day-card" key={date}>
                      <div className="budget-day-head">
                        <span className="budget-day-date">
                          {new Date(
                            `${date}T12:00:00`
                          ).toLocaleDateString("en-IN", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                          })}
                        </span>

                        <strong
                          style={{
                            color: overDaily
                              ? "#b33b34"
                              : "#315a43",
                          }}
                        >
                          {formatCurrency(spent)}
                        </strong>
                      </div>

                      <div
                        className="budget-chart-track"
                        style={{ marginTop: 8 }}
                      >
                        <div
                          className="budget-chart-fill"
                          style={{
                            width: `${width}%`,
                            background: overDaily
                              ? "#c45a4d"
                              : undefined,
                          }}
                        />
                      </div>

                      <div className="budget-day-meta">
                        {spent === 0
                          ? "No expenses recorded"
                          : `${formatCurrency(spent)} spent`}

                        {dailyBudget > 0
                          ? ` · ${formatCurrency(
                              Math.max(0, dailyBudget - spent)
                            )} of daily allocation left`
                          : ""}

                        {overDaily
                          ? " · Daily allocation exceeded"
                          : ""}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="budget-empty">
                Add valid trip dates in My Trips to see daily analytics.
              </div>
            )}
          </section>

          <div className="budget-grid-two">
            <section className="budget-panel">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                  alignItems: "flex-start",
                }}
              >
                <div>
                  <h2 className="budget-section-title">
                    Suggested budget allocation
                  </h2>

                  <p
                    className="budget-muted"
                    style={{ margin: "5px 0 0" }}
                  >
                    Edit percentages to match your travel priorities.
                  </p>
                </div>

                <button
                  className="budget-secondary-btn"
                  onClick={() =>
                    setAllocationsByTrip((current) => ({
                      ...current,
                      [selectedTripId]: {
                        ...DEFAULT_ALLOCATION,
                      },
                    }))
                  }
                >
                  Reset
                </button>
              </div>

              <div className="budget-allocation-list">
                {CATEGORIES.map((category) => {
                  const categoryBudget =
                    (tripBudget * allocation[category]) / 100;

                  const used = categoryTotals[category];

                  const percent =
                    categoryBudget > 0
                      ? (used / categoryBudget) * 100
                      : 0;

                  return (
                    <div key={category}>
                      <div className="budget-allocation-head">
                        <span className="budget-allocation-name">
                          <span className="budget-category-icon">
                            {CATEGORY_ICONS[category]}
                          </span>

                          {category}
                        </span>

                        <strong>
                          {formatCurrency(categoryBudget)}
                        </strong>
                      </div>

                      <div
                        className="budget-allocation-sub"
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <span>
                          {allocation[category]}% allocation ·{" "}
                          {formatCurrency(used)} spent
                        </span>

                        <span>{percent.toFixed(0)}% used</span>
                      </div>

                      <div
                        className="budget-allocation-track"
                        style={{ marginTop: 7 }}
                      >
                        <div
                          className="budget-allocation-fill"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, percent)
                            )}%`,
                            background:
                              percent > 100
                                ? "#c45a4d"
                                : "#32805a",
                          }}
                        />
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 9,
                          marginTop: 7,
                        }}
                      >
                        <input
                          aria-label={`${category} allocation percentage`}
                          type="range"
                          min="0"
                          max="100"
                          value={allocation[category]}
                          onChange={(event) =>
                            updateAllocation(
                              category,
                              Number(event.target.value)
                            )
                          }
                          style={{
                            flex: 1,
                            accentColor: "#286047",
                          }}
                        />

                        <span
                          style={{
                            minWidth: 38,
                            textAlign: "right",
                            fontSize: 11,
                            color: "#718278",
                          }}
                        >
                          {allocation[category]}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p
                className="budget-muted"
                style={{ marginBottom: 0 }}
              >
                Allocation total:{" "}
                <strong
                  style={{
                    color:
                      allocationTotal === 100
                        ? "#286047"
                        : "#b56a36",
                  }}
                >
                  {allocationTotal}%
                </strong>
                . Adjust the sliders so your allocation adds up to
                100%.
              </p>

              {allocationTotal !== 100 && (
                <div className="budget-allocation-warning" role="status">
                  Your category allocations currently total{" "}
                  {allocationTotal}%. Set the total to exactly 100% so
                  the suggested category budgets match your trip budget.
                </div>
              )}
            </section>

            <section className="budget-panel">
              <h2 className="budget-section-title">
                Smart budget insight
              </h2>

              <p
                className="budget-muted"
                style={{ margin: "5px 0 15px" }}
              >
                Automatic guidance based on your recorded expenses.
              </p>

              <div
                className={`budget-insight ${
                  remaining < 0
                    ? "danger"
                    : spentPercent >= 80
                      ? "warning"
                      : ""
                }`}
              >
                <span style={{ fontSize: 20 }}>✦</span>
                <span>{insight}</span>
              </div>

              <div style={{ marginTop: 18 }}>
                <h3
                  style={{
                    margin: "0 0 12px",
                    fontSize: 14,
                  }}
                >
                  Category spending
                </h3>

                {CATEGORIES.map((category) => {
                  const categoryMax = Math.max(
                    ...CATEGORIES.map(
                      (item) => categoryTotals[item]
                    ),
                    1
                  );

                  return (
                    <div
                      key={category}
                      style={{
                        padding: "9px 0",
                        borderBottom: "1px solid #edf0ec",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 10,
                          fontSize: 12,
                        }}
                      >
                        <span style={{ color: "#65756a" }}>
                          {category}
                        </span>

                        <strong>
                          {formatCurrency(categoryTotals[category])}
                        </strong>
                      </div>

                      <div
                        className="budget-chart-track"
                        style={{ height: 7, marginTop: 7 }}
                      >
                        <div
                          className="budget-chart-fill"
                          style={{
                            width: `${
                              (categoryTotals[category] /
                                categoryMax) *
                              100
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <section
            className="budget-panel"
            style={{ marginTop: 16 }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <h2 className="budget-section-title">
                  Expense history
                </h2>

                <p
                  className="budget-muted"
                  style={{ margin: "5px 0 0" }}
                >
                  Add, edit and review your trip expenses.
                </p>
              </div>

              <div
                style={{
                  display: "flex",
                  gap: 9,
                  flexWrap: "wrap",
                }}
              >
                <select
                  className="budget-filter"
                  aria-label="Filter expenses by category"
                  value={filterCategory}
                  onChange={(event) =>
                    setFilterCategory(event.target.value)
                  }
                >
                  <option value="All">All categories</option>

                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>

                <button
                  className="budget-secondary-btn"
                  onClick={() =>
                    selectedTrip &&
                    exportExpensesToCSV(
                      tripExpenses,
                      selectedTrip.destination
                    )
                  }
                  disabled={tripExpenses.length === 0}
                  style={{
                    opacity: tripExpenses.length === 0 ? 0.55 : 1,
                    cursor:
                      tripExpenses.length === 0
                        ? "not-allowed"
                        : "pointer",
                  }}
                >
                  ↓ Export CSV
                </button>

                <button
                  className="budget-primary-btn"
                  onClick={openAddExpense}
                >
                  ＋ Add Expense
                </button>
              </div>
            </div>

            {visibleExpenses.length ? (
              <div className="budget-expense-list">
                {visibleExpenses.map((expense) => (
                  <div
                    className="budget-expense-row"
                    key={expense.id}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="budget-expense-title">
                        {expense.title}
                      </div>

                      <div className="budget-expense-meta">
                        {expense.category} · {expense.date}
                        {expense.notes
                          ? ` · ${expense.notes}`
                          : ""}
                      </div>
                    </div>

                    <div className="budget-expense-actions">
                      <span className="budget-expense-amount">
                        {formatCurrency(expense.amount)}
                      </span>

                      <button
                        className="budget-small-btn"
                        onClick={() => openEditExpense(expense)}
                      >
                        Edit
                      </button>

                      <button
                        className="budget-small-btn budget-danger-btn"
                        onClick={() => deleteExpense(expense.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                className="budget-empty"
                style={{ marginTop: 16 }}
              >
                No expenses recorded yet. Select{" "}
                <strong>Add Expense</strong> to record your first
                travel expense.
              </div>
            )}
          </section>
        </>
      )}

      {showExpenseForm && selectedTrip && (
        <div
          className="budget-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowExpenseForm(false);
            }
          }}
        >
          <section
            className="budget-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="budget-expense-title"
          >
            <div className="budget-modal-head">
              <h2 id="budget-expense-title">
                {editingExpenseId === null
                  ? "Add travel expense"
                  : "Edit expense"}
              </h2>

              <button
                className="budget-close"
                aria-label="Close"
                onClick={() => setShowExpenseForm(false)}
              >
                ×
              </button>
            </div>

            <form
              onSubmit={saveExpense}
              style={{ display: "grid", gap: 14 }}
            >
              <div className="budget-field">
                <label htmlFor="expense-title">
                  Expense name
                </label>

                <input
                  id="expense-title"
                  value={expenseTitle}
                  onChange={(event) =>
                    setExpenseTitle(event.target.value)
                  }
                  placeholder="e.g. Hotel booking"
                  required
                />
              </div>

              <div className="budget-form-grid">
                <div className="budget-field">
                  <label htmlFor="expense-amount">
                    Amount (₹)
                  </label>

                  <input
                    id="expense-amount"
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

                <div className="budget-field">
                  <label htmlFor="expense-category">
                    Category
                  </label>

                  <select
                    id="expense-category"
                    value={expenseCategory}
                    onChange={(event) =>
                      setExpenseCategory(
                        event.target.value as Category
                      )
                    }
                  >
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="budget-field">
                  <label htmlFor="expense-date">Date</label>

                  <input
                    id="expense-date"
                    type="date"
                    min={selectedTrip.startDate}
                    max={selectedTrip.endDate}
                    value={expenseDate}
                    onChange={(event) =>
                      setExpenseDate(event.target.value)
                    }
                    required
                  />
                </div>
              </div>

              <div className="budget-field">
                <label htmlFor="expense-notes">
                  Notes (optional)
                </label>

                <textarea
                  id="expense-notes"
                  value={expenseNotes}
                  onChange={(event) =>
                    setExpenseNotes(event.target.value)
                  }
                  placeholder="Add a short note..."
                />
              </div>

              {formError && (
                <p className="budget-alert">{formError}</p>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 9,
                }}
              >
                <button
                  type="button"
                  className="budget-secondary-btn"
                  onClick={() => setShowExpenseForm(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="budget-primary-btn"
                >
                  {editingExpenseId === null
                    ? "Save expense"
                    : "Update expense"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
