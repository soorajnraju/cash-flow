// Pure finance helpers for the Planner tab.
// All amounts are plain numbers in rupees; rates are annual percentages
// (e.g. 12 means 12% per year). No data leaves the browser.

const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const roundMoney = (value) => Math.round(value * 100) / 100;

const sumAmounts = (items) =>
  (Array.isArray(items) ? items : []).reduce((sum, item) => sum + toNumber(item?.amount), 0);

/**
 * Format an amount as Indian rupees with Indian digit grouping,
 * e.g. formatINR(1234567) -> "₹12,34,567".
 */
export function formatINR(amount, { decimals = 0 } = {}) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(toNumber(amount));
}

/**
 * Summarise a monthly allocation plan.
 * incomeSources: [{ name, amount }]
 * allocations:   [{ name, amount, kind: 'fixed' | 'variable' | 'savings', dueDay? }]
 */
export function allocationSummary(incomeSources, allocations) {
  const items = Array.isArray(allocations) ? allocations : [];
  const totalIncome = sumAmounts(incomeSources);
  const byKind = (kind) =>
    items.filter((item) => item?.kind === kind).reduce((sum, item) => sum + toNumber(item.amount), 0);

  const fixed = byKind('fixed');
  const variable = byKind('variable');
  const savings = byKind('savings');
  const totalAllocated = fixed + variable + savings;
  const residual = totalIncome - totalAllocated;

  return {
    totalIncome,
    fixed,
    variable,
    savings,
    totalAllocated,
    residual,
    isOverAllocated: residual < 0,
    allocatedPctOfIncome: totalIncome > 0 ? (totalAllocated / totalIncome) * 100 : 0,
    savingsPctOfIncome: totalIncome > 0 ? (savings / totalIncome) * 100 : 0,
  };
}

/**
 * Build a due-date timeline from allocation items that have a dueDay (1-31).
 * Returns per-day totals with cumulative outflow, plus an early-month
 * "crunch" indicator when a large share of income leaves early in the month.
 */
export function dueDateTimeline(
  allocations,
  { totalIncome = 0, earlyMonthDay = 10, crunchThresholdPct = 50 } = {}
) {
  const items = (Array.isArray(allocations) ? allocations : []).filter((item) => {
    const day = Math.trunc(toNumber(item?.dueDay));
    return day >= 1 && day <= 31 && toNumber(item.amount) > 0;
  });

  const byDay = new Map();
  items.forEach((item) => {
    const day = Math.trunc(toNumber(item.dueDay));
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(item);
  });

  let cumulative = 0;
  const entries = [...byDay.keys()]
    .sort((a, b) => a - b)
    .map((day) => {
      const dayItems = byDay.get(day);
      const dayTotal = sumAmounts(dayItems);
      cumulative += dayTotal;
      return {
        day,
        items: dayItems,
        dayTotal,
        cumulative,
        cumulativePctOfIncome: totalIncome > 0 ? (cumulative / totalIncome) * 100 : null,
      };
    });

  const earlyMonthOutflow = entries
    .filter((entry) => entry.day <= earlyMonthDay)
    .reduce((sum, entry) => sum + entry.dayTotal, 0);
  const earlyMonthPctOfIncome =
    totalIncome > 0 ? (earlyMonthOutflow / totalIncome) * 100 : null;

  return {
    entries,
    totalDatedOutflow: cumulative,
    earlyMonthDay,
    earlyMonthOutflow,
    earlyMonthPctOfIncome,
    hasEarlyMonthCrunch:
      earlyMonthPctOfIncome !== null && earlyMonthPctOfIncome >= crunchThresholdPct,
  };
}

/**
 * Total EMI burden of a set of loans as a share of monthly income.
 * loans: [{ name, balance, annualRatePct, emi, dueDay? }]
 */
export function emiBurden(loans, monthlyIncome) {
  const list = Array.isArray(loans) ? loans : [];
  const totalEmi = list.reduce((sum, loan) => sum + toNumber(loan?.emi), 0);
  const income = toNumber(monthlyIncome);
  return {
    totalEmi,
    loanCount: list.length,
    pctOfIncome: income > 0 ? (totalEmi / income) * 100 : null,
  };
}

/**
 * Outstanding balance after `payments` monthly EMIs, with interest
 * accruing monthly at annualRatePct. Never drops below zero.
 */
export function loanBalanceAfter({ balance, annualRatePct = 0, emi, payments }) {
  const monthlyRate = toNumber(annualRatePct) / 100 / 12;
  let outstanding = Math.max(0, toNumber(balance));
  const count = Math.max(0, Math.trunc(toNumber(payments)));

  for (let i = 0; i < count && outstanding > 0; i += 1) {
    outstanding = outstanding * (1 + monthlyRate) - toNumber(emi);
  }
  return roundMoney(Math.max(0, outstanding));
}

/**
 * Simulate saving into a separate closure fund for a loan that does not
 * allow part-prepayment: EMIs keep reducing the balance while the fund
 * grows, until the fund can cover the outstanding balance plus any
 * foreclosure charge in a single payment.
 *
 * startOffsetMonths delays the first monthly saving (e.g. saving starts
 * two months from now); EMIs are paid from month 1 regardless.
 * Returns the crossover details, or null if the fund does not catch up
 * within horizonMonths.
 */
export function closureFundSimulation({
  balance,
  annualRatePct = 0,
  emi,
  monthlySaving,
  startOffsetMonths = 0,
  fundAnnualReturnPct = 0,
  foreclosureChargePct = 0,
  initialFund = 0,
  horizonMonths = 360,
}) {
  const loanMonthlyRate = toNumber(annualRatePct) / 100 / 12;
  const fundMonthlyRate = toNumber(fundAnnualReturnPct) / 100 / 12;
  const chargeRate = Math.max(0, toNumber(foreclosureChargePct)) / 100;
  const offset = Math.max(0, Math.trunc(toNumber(startOffsetMonths)));
  const horizon = Math.max(0, Math.trunc(toNumber(horizonMonths)));

  let outstanding = Math.max(0, toNumber(balance));
  let fund = Math.max(0, toNumber(initialFund));

  for (let month = 1; month <= horizon; month += 1) {
    outstanding = Math.max(0, outstanding * (1 + loanMonthlyRate) - toNumber(emi));
    fund *= 1 + fundMonthlyRate;
    if (month > offset) {
      fund += Math.max(0, toNumber(monthlySaving));
    }

    const closureCost = outstanding * (1 + chargeRate);
    if (fund >= closureCost) {
      return {
        crossoverMonth: month,
        monthsOfSaving: Math.max(0, month - offset),
        balanceAtCrossover: roundMoney(outstanding),
        fundAtCrossover: roundMoney(fund),
        closureCost: roundMoney(closureCost),
        surplus: roundMoney(fund - closureCost),
      };
    }
    if (outstanding === 0) {
      // Loan finished on EMIs alone before the fund caught up.
      return {
        crossoverMonth: month,
        monthsOfSaving: Math.max(0, month - offset),
        balanceAtCrossover: 0,
        fundAtCrossover: roundMoney(fund),
        closureCost: 0,
        surplus: roundMoney(fund),
      };
    }
  }
  return null;
}
