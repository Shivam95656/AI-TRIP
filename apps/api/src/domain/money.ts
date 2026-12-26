import { currencyDigits, type Currency, type Expense } from "@tripai/shared";
export function parseMoney(value: string, currency: Currency): number {
  const digits = currencyDigits(currency);
  if (
    !new RegExp(`^\\d{1,12}(?:\\.\\d{1,${digits || 1}})?$`).test(value) ||
    (digits === 0 && value.includes("."))
  )
    throw new Error("Invalid monetary amount");
  const [whole, decimal = ""] = value.split(".");
  const result =
    BigInt(whole) * 10n ** BigInt(digits) +
    BigInt(decimal.padEnd(digits, "0") || "0");
  if (result > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("Amount exceeds supported range");
  return Number(result);
}
export function splitExpense(
  amountMinor: number,
  participants: string[],
): Record<string, number> {
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor < 0 ||
    !participants.length ||
    new Set(participants).size !== participants.length
  )
    throw new Error("Invalid split");
  const people = [...participants].sort();
  const base = Math.floor(amountMinor / people.length),
    remainder = amountMinor % people.length;
  return Object.fromEntries(
    people.map((person, index) => [person, base + (index < remainder ? 1 : 0)]),
  );
}
export function settlements(expenses: Expense[], currency: Currency) {
  const balances: Record<string, number> = {};
  for (const expense of expenses.filter((e) => e.currency === currency)) {
    balances[expense.paidBy] =
      (balances[expense.paidBy] || 0) + expense.amountMinor;
    for (const [person, amount] of Object.entries(
      splitExpense(expense.amountMinor, expense.participants),
    ))
      balances[person] = (balances[person] || 0) - amount;
  }
  const debtors = Object.entries(balances)
    .filter(([, n]) => n < 0)
    .map(([name, amount]) => ({ name, amount: -amount }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const creditors = Object.entries(balances)
    .filter(([, n]) => n > 0)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const transfers: {
    from: string;
    to: string;
    amountMinor: number;
    currency: Currency;
  }[] = [];
  let d = 0,
    c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amountMinor = Math.min(debtors[d].amount, creditors[c].amount);
    transfers.push({
      from: debtors[d].name,
      to: creditors[c].name,
      amountMinor,
      currency,
    });
    debtors[d].amount -= amountMinor;
    creditors[c].amount -= amountMinor;
    if (!debtors[d].amount) d++;
    if (!creditors[c].amount) c++;
  }
  return { balances, transfers };
}
export function budgetSummary(
  budgetMinor: number,
  expenses: Expense[],
  currency: Currency,
  days = 1,
) {
  const included = expenses.filter((e) => e.currency === currency);
  const actualMinor = included.reduce((sum, e) => sum + e.amountMinor, 0);
  const byCategory = Object.entries(
    included.reduce<Record<string, number>>((acc, e) => {
      acc[e.category] = (acc[e.category] || 0) + e.amountMinor;
      return acc;
    }, {}),
  ).map(([category, amountMinor]) => ({ category, amountMinor }));
  return {
    budgetMinor,
    actualMinor,
    remainingMinor: budgetMinor - actualMinor,
    dailyLimitMinor: Math.floor(budgetMinor / Math.max(1, days)),
    overBudget: actualMinor > budgetMinor,
    byCategory,
    excludedCurrencies: [
      ...new Set(
        expenses.filter((e) => e.currency !== currency).map((e) => e.currency),
      ),
    ],
    settlements: settlements(expenses, currency),
  };
}
export function convertMinor(
  amount: number,
  rateMillionths: number,
  from: Currency,
  to: Currency,
) {
  if (
    !Number.isSafeInteger(amount) ||
    !Number.isSafeInteger(rateMillionths) ||
    amount < 0 ||
    rateMillionths <= 0
  )
    throw new Error("Invalid exchange");
  const numerator =
    BigInt(amount) * BigInt(rateMillionths) * 10n ** BigInt(currencyDigits(to));
  const denominator = 1_000_000n * 10n ** BigInt(currencyDigits(from));
  const result = (numerator + denominator / 2n) / denominator;
  if (result > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("Converted amount exceeds supported range");
  return Number(result);
}
