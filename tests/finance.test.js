import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatINR,
  allocationSummary,
  dueDateTimeline,
  emiBurden,
  loanBalanceAfter,
  closureFundSimulation,
} from '../src/utils/finance.js';

test('formatINR uses Indian digit grouping', () => {
  assert.equal(formatINR(1234567), '₹12,34,567');
  assert.equal(formatINR(100000), '₹1,00,000');
  assert.equal(formatINR(0), '₹0');
  assert.equal(formatINR(-5000), '-₹5,000');
  assert.equal(formatINR('not a number'), '₹0');
});

test('allocationSummary totals kinds and residual', () => {
  const summary = allocationSummary(
    [
      { name: 'Salary', amount: 80000 },
      { name: 'Household contribution', amount: 20000 },
    ],
    [
      { name: 'Rent', amount: 15000, kind: 'fixed', dueDay: 1 },
      { name: 'Groceries', amount: 12000, kind: 'variable' },
      { name: 'Recurring deposit', amount: 10000, kind: 'savings', dueDay: 1 },
    ]
  );
  assert.equal(summary.totalIncome, 100000);
  assert.equal(summary.fixed, 15000);
  assert.equal(summary.variable, 12000);
  assert.equal(summary.savings, 10000);
  assert.equal(summary.totalAllocated, 37000);
  assert.equal(summary.residual, 63000);
  assert.equal(summary.isOverAllocated, false);
  assert.equal(summary.savingsPctOfIncome, 10);
});

test('allocationSummary flags over-allocation', () => {
  const summary = allocationSummary(
    [{ name: 'Salary', amount: 50000 }],
    [{ name: 'Rent', amount: 60000, kind: 'fixed', dueDay: 1 }]
  );
  assert.equal(summary.residual, -10000);
  assert.equal(summary.isOverAllocated, true);
});

test('dueDateTimeline groups by day with cumulative outflow', () => {
  const timeline = dueDateTimeline(
    [
      { name: 'Rent', amount: 15000, kind: 'fixed', dueDay: 1 },
      { name: 'Deposit', amount: 10000, kind: 'savings', dueDay: 1 },
      { name: 'Loan EMI', amount: 9000, kind: 'fixed', dueDay: 7 },
      { name: 'Family support', amount: 5000, kind: 'fixed', dueDay: 28 },
      { name: 'Groceries', amount: 12000, kind: 'variable' },
    ],
    { totalIncome: 100000 }
  );
  assert.equal(timeline.entries.length, 3);
  assert.equal(timeline.entries[0].day, 1);
  assert.equal(timeline.entries[0].dayTotal, 25000);
  assert.equal(timeline.entries[1].cumulative, 34000);
  assert.equal(timeline.totalDatedOutflow, 39000);
  assert.equal(timeline.earlyMonthOutflow, 34000);
  assert.equal(timeline.earlyMonthPctOfIncome, 34);
  assert.equal(timeline.hasEarlyMonthCrunch, false);
});

test('dueDateTimeline flags an early-month crunch', () => {
  const timeline = dueDateTimeline(
    [
      { name: 'Rent', amount: 20000, kind: 'fixed', dueDay: 1 },
      { name: 'EMI', amount: 25000, kind: 'fixed', dueDay: 5 },
      { name: 'EMI 2', amount: 15000, kind: 'fixed', dueDay: 7 },
    ],
    { totalIncome: 100000 }
  );
  assert.equal(timeline.earlyMonthPctOfIncome, 60);
  assert.equal(timeline.hasEarlyMonthCrunch, true);
});

test('emiBurden totals EMIs as a share of income', () => {
  const burden = emiBurden(
    [
      { name: 'Home loan', emi: 16000 },
      { name: 'Personal loan', emi: 9000 },
    ],
    100000
  );
  assert.equal(burden.totalEmi, 25000);
  assert.equal(burden.pctOfIncome, 25);
  assert.equal(emiBurden([], 0).pctOfIncome, null);
});

test('loanBalanceAfter amortises with interest', () => {
  // No interest: balance falls by the EMI each month.
  assert.equal(
    loanBalanceAfter({ balance: 120000, annualRatePct: 0, emi: 10000, payments: 5 }),
    70000
  );
  // With interest the balance falls more slowly.
  const withInterest = loanBalanceAfter({
    balance: 500000,
    annualRatePct: 12,
    emi: 10000,
    payments: 12,
  });
  assert.ok(withInterest > 500000 - 120000);
  assert.ok(withInterest < 500000);
  // Never below zero.
  assert.equal(
    loanBalanceAfter({ balance: 10000, annualRatePct: 0, emi: 10000, payments: 5 }),
    0
  );
});

test('closureFundSimulation finds the crossover month', () => {
  // Zero rates: balance 120000 falling 10000/month, fund growing 10000/month.
  // They meet at month 6 with both at 60000.
  const result = closureFundSimulation({
    balance: 120000,
    annualRatePct: 0,
    emi: 10000,
    monthlySaving: 10000,
  });
  assert.equal(result.crossoverMonth, 6);
  assert.equal(result.monthsOfSaving, 6);
  assert.equal(result.balanceAtCrossover, 60000);
  assert.equal(result.fundAtCrossover, 60000);
  assert.equal(result.surplus, 0);
});

test('closureFundSimulation honours a delayed start', () => {
  const result = closureFundSimulation({
    balance: 120000,
    annualRatePct: 0,
    emi: 10000,
    monthlySaving: 10000,
    startOffsetMonths: 2,
  });
  assert.equal(result.crossoverMonth, 7);
  assert.equal(result.monthsOfSaving, 5);
});

test('closureFundSimulation includes foreclosure charges', () => {
  const result = closureFundSimulation({
    balance: 120000,
    annualRatePct: 0,
    emi: 10000,
    monthlySaving: 10000,
    foreclosureChargePct: 10,
  });
  // Month 6: fund 60000 vs cost 66000. Month 7: fund 70000 vs cost 55000.
  assert.equal(result.crossoverMonth, 7);
  assert.equal(result.closureCost, 55000);
  assert.ok(result.fundAtCrossover >= result.closureCost);
});

test('closureFundSimulation with interest and fund returns', () => {
  const result = closureFundSimulation({
    balance: 500000,
    annualRatePct: 12,
    emi: 10000,
    monthlySaving: 15000,
    fundAnnualReturnPct: 6,
    foreclosureChargePct: 2,
  });
  assert.ok(result !== null);
  assert.ok(result.fundAtCrossover >= result.closureCost);
  assert.ok(result.balanceAtCrossover < 500000);
});

test('closureFundSimulation returns null when the fund never catches up', () => {
  const result = closureFundSimulation({
    balance: 1000000,
    annualRatePct: 24,
    emi: 5000,
    monthlySaving: 1000,
    horizonMonths: 24,
  });
  assert.equal(result, null);
});
