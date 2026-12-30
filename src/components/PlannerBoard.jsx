import { useEffect, useMemo, useState } from 'react';
import { FaPlus, FaTrashAlt, FaExclamationTriangle, FaBullseye } from 'react-icons/fa';
import {
  formatINR,
  allocationSummary,
  dueDateTimeline,
  emiBurden,
  closureFundSimulation,
} from '../utils/finance';

// Planner board: monthly income sources, fixed/variable/savings allocations
// with due days, a due-date timeline, and a debt & closure-goal simulator
// for loans that do not allow part-prepayment.
//
// Sample values below are generic placeholders so the board is easy to
// explore; every field is editable and stored only in this browser's
// localStorage.

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const SAMPLE_INCOME = [
  { id: 'sample-income-1', name: 'Salary', amount: 80000 },
  { id: 'sample-income-2', name: 'Household contribution', amount: 20000 },
];

const SAMPLE_ALLOCATIONS = [
  { id: 'sample-alloc-1', name: 'Rent', amount: 15000, kind: 'fixed', dueDay: 1 },
  { id: 'sample-alloc-2', name: 'Recurring deposit', amount: 10000, kind: 'savings', dueDay: 1 },
  { id: 'sample-alloc-3', name: 'Education', amount: 5000, kind: 'fixed', dueDay: 5 },
  { id: 'sample-alloc-4', name: 'Utilities', amount: 3000, kind: 'fixed', dueDay: 10 },
  { id: 'sample-alloc-5', name: 'Subscriptions', amount: 1000, kind: 'fixed', dueDay: 15 },
  { id: 'sample-alloc-6', name: 'Family support', amount: 5000, kind: 'fixed', dueDay: 28 },
  { id: 'sample-alloc-7', name: 'Groceries', amount: 12000, kind: 'variable', dueDay: '' },
  { id: 'sample-alloc-8', name: 'Fuel & transport', amount: 6000, kind: 'variable', dueDay: '' },
  { id: 'sample-alloc-9', name: 'Dining', amount: 4000, kind: 'variable', dueDay: '' },
  { id: 'sample-alloc-10', name: 'Misc spends', amount: 3000, kind: 'variable', dueDay: '' },
];

const SAMPLE_LOANS = [
  { id: 'sample-loan-1', name: 'Home loan', balance: 1800000, annualRatePct: 8.5, emi: 16000, dueDay: 5 },
  { id: 'sample-loan-2', name: 'Personal loan', balance: 400000, annualRatePct: 12, emi: 9000, dueDay: 7 },
  { id: 'sample-loan-3', name: 'Vehicle loan', balance: 300000, annualRatePct: 9, emi: 6500, dueDay: 12 },
];

const SAMPLE_GOAL = {
  loanId: 'sample-loan-2',
  monthlySaving: 10000,
  startOffsetMonths: 2,
  fundAnnualReturnPct: 5,
  foreclosureChargePct: 2,
};

const loadStored = (key, fallback) => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch {
    return fallback;
  }
};

const numberInput = (value, onChange, extra = {}) => (
  <input
    type="number"
    className="form-control form-control-sm"
    value={value}
    min="0"
    onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
    {...extra}
  />
);

const PlannerBoard = () => {
  const [incomeSources, setIncomeSources] = useState(() =>
    loadStored('plannerIncomeSources', SAMPLE_INCOME)
  );
  const [allocations, setAllocations] = useState(() =>
    loadStored('plannerAllocations', SAMPLE_ALLOCATIONS)
  );
  const [loans, setLoans] = useState(() => loadStored('plannerLoans', SAMPLE_LOANS));
  const [goal, setGoal] = useState(() => loadStored('plannerClosureGoal', SAMPLE_GOAL));

  useEffect(() => {
    localStorage.setItem('plannerIncomeSources', JSON.stringify(incomeSources));
  }, [incomeSources]);
  useEffect(() => {
    localStorage.setItem('plannerAllocations', JSON.stringify(allocations));
  }, [allocations]);
  useEffect(() => {
    localStorage.setItem('plannerLoans', JSON.stringify(loans));
  }, [loans]);
  useEffect(() => {
    localStorage.setItem('plannerClosureGoal', JSON.stringify(goal));
  }, [goal]);

  const summary = useMemo(
    () => allocationSummary(incomeSources, allocations),
    [incomeSources, allocations]
  );
  const timeline = useMemo(
    () => dueDateTimeline(allocations, { totalIncome: summary.totalIncome }),
    [allocations, summary.totalIncome]
  );
  const burden = useMemo(() => emiBurden(loans, summary.totalIncome), [loans, summary.totalIncome]);

  const goalLoan = loans.find((loan) => loan.id === goal.loanId) || loans[0] || null;
  const simulation = useMemo(() => {
    if (!goalLoan) return null;
    return closureFundSimulation({
      balance: goalLoan.balance,
      annualRatePct: goalLoan.annualRatePct,
      emi: goalLoan.emi,
      monthlySaving: goal.monthlySaving,
      startOffsetMonths: goal.startOffsetMonths,
      fundAnnualReturnPct: goal.fundAnnualReturnPct,
      foreclosureChargePct: goal.foreclosureChargePct,
    });
  }, [goalLoan, goal]);

  const crossoverDateLabel = simulation
    ? new Date(
        new Date().getFullYear(),
        new Date().getMonth() + simulation.crossoverMonth,
        1
      ).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    : null;

  const updateItem = (setter) => (id, field, value) =>
    setter((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  const removeItem = (setter) => (id) =>
    setter((prev) => prev.filter((item) => item.id !== id));

  const updateIncome = updateItem(setIncomeSources);
  const updateAllocation = updateItem(setAllocations);
  const updateLoan = updateItem(setLoans);

  const summaryCards = [
    { label: 'Monthly income', value: formatINR(summary.totalIncome) },
    { label: 'Fixed', value: formatINR(summary.fixed) },
    { label: 'Variable', value: formatINR(summary.variable) },
    {
      label: 'Savings',
      value: `${formatINR(summary.savings)} (${summary.savingsPctOfIncome.toFixed(1)}%)`,
    },
    {
      label: 'Unallocated residual',
      value: formatINR(summary.residual),
      className: summary.isOverAllocated ? 'text-danger' : 'text-success',
    },
  ];

  return (
    <div className="planner-board">
      <h3>Monthly Planner</h3>
      <p className="text-muted">
        Plan the month the way a budget sheet does: income sources, fixed and variable
        allocations with due days, savings, and whatever is left unallocated. The sample
        values are placeholders — edit them to your own. Everything stays in this browser.
      </p>

      {/* Allocation summary */}
      <div className="row mb-3">
        {summaryCards.map((card) => (
          <div className="col-md mb-2" key={card.label}>
            <div className="card h-100">
              <div className="card-body text-center">
                <h6>{card.label}</h6>
                <h5 className={card.className || ''}>{card.value}</h5>
              </div>
            </div>
          </div>
        ))}
      </div>

      {summary.isOverAllocated && (
        <div className="alert alert-danger">
          <FaExclamationTriangle className="me-2" />
          Allocations exceed income by {formatINR(Math.abs(summary.residual))}. Trim a
          category or check for double-counting (for example, card spending counted both
          as a category and as a card payment).
        </div>
      )}
      {timeline.hasEarlyMonthCrunch && (
        <div className="alert alert-warning">
          <FaExclamationTriangle className="me-2" />
          Early-month crunch: {formatINR(timeline.earlyMonthOutflow)} (
          {timeline.earlyMonthPctOfIncome.toFixed(0)}% of income) is due by day{' '}
          {timeline.earlyMonthDay}. Make sure salary timing covers it.
        </div>
      )}

      {/* Income sources */}
      <h5 className="mt-4">Income sources</h5>
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead>
            <tr>
              <th>Source</th>
              <th>Amount / month</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {incomeSources.map((source) => (
              <tr key={source.id}>
                <td>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={source.name}
                    onChange={(e) => updateIncome(source.id, 'name', e.target.value)}
                  />
                </td>
                <td>{numberInput(source.amount, (v) => updateIncome(source.id, 'amount', v))}</td>
                <td>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => removeItem(setIncomeSources)(source.id)}
                    aria-label={`Remove ${source.name}`}
                  >
                    <FaTrashAlt />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        className="btn btn-outline-primary btn-sm mb-4"
        onClick={() =>
          setIncomeSources((prev) => [...prev, { id: makeId(), name: 'New source', amount: 0 }])
        }
      >
        <FaPlus className="me-1" /> Add income source
      </button>

      {/* Allocations */}
      <h5>Allocations</h5>
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead>
            <tr>
              <th>Item</th>
              <th>Kind</th>
              <th>Amount / month</th>
              <th>Due day</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {allocations.map((item) => (
              <tr key={item.id}>
                <td>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={item.name}
                    onChange={(e) => updateAllocation(item.id, 'name', e.target.value)}
                  />
                </td>
                <td>
                  <select
                    className="form-select form-select-sm"
                    value={item.kind}
                    onChange={(e) => updateAllocation(item.id, 'kind', e.target.value)}
                  >
                    <option value="fixed">Fixed</option>
                    <option value="variable">Variable</option>
                    <option value="savings">Savings</option>
                  </select>
                </td>
                <td>{numberInput(item.amount, (v) => updateAllocation(item.id, 'amount', v))}</td>
                <td>
                  {numberInput(item.dueDay, (v) => updateAllocation(item.id, 'dueDay', v), {
                    min: 1,
                    max: 31,
                    placeholder: '—',
                  })}
                </td>
                <td>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => removeItem(setAllocations)(item.id)}
                    aria-label={`Remove ${item.name}`}
                  >
                    <FaTrashAlt />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        className="btn btn-outline-primary btn-sm mb-4"
        onClick={() =>
          setAllocations((prev) => [
            ...prev,
            { id: makeId(), name: 'New item', amount: 0, kind: 'variable', dueDay: '' },
          ])
        }
      >
        <FaPlus className="me-1" /> Add allocation
      </button>

      {/* Due-date timeline */}
      <h5>Due-date timeline</h5>
      {timeline.entries.length === 0 ? (
        <p className="text-muted">Add due days to allocations to see the month&apos;s outflow.</p>
      ) : (
        <div className="table-responsive mb-4">
          <table className="table table-sm align-middle">
            <thead>
              <tr>
                <th>Day</th>
                <th>Items</th>
                <th>Due</th>
                <th>Cumulative outflow</th>
              </tr>
            </thead>
            <tbody>
              {timeline.entries.map((entry) => (
                <tr key={entry.day}>
                  <td>{entry.day}</td>
                  <td className="text-start">
                    {entry.items.map((item) => item.name).join(', ')}
                  </td>
                  <td>{formatINR(entry.dayTotal)}</td>
                  <td>
                    {formatINR(entry.cumulative)}
                    {entry.cumulativePctOfIncome !== null &&
                      ` (${entry.cumulativePctOfIncome.toFixed(0)}% of income)`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Loans */}
      <h5>Loans &amp; EMI burden</h5>
      <p className="text-muted">
        Total EMI {formatINR(burden.totalEmi)}/month
        {burden.pctOfIncome !== null &&
          ` — ${burden.pctOfIncome.toFixed(1)}% of monthly income`}
        .
      </p>
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead>
            <tr>
              <th>Loan</th>
              <th>Outstanding</th>
              <th>Rate % p.a.</th>
              <th>EMI / month</th>
              <th>Due day</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loans.map((loan) => (
              <tr key={loan.id}>
                <td>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={loan.name}
                    onChange={(e) => updateLoan(loan.id, 'name', e.target.value)}
                  />
                </td>
                <td>{numberInput(loan.balance, (v) => updateLoan(loan.id, 'balance', v))}</td>
                <td>
                  {numberInput(loan.annualRatePct, (v) => updateLoan(loan.id, 'annualRatePct', v), {
                    step: '0.1',
                  })}
                </td>
                <td>{numberInput(loan.emi, (v) => updateLoan(loan.id, 'emi', v))}</td>
                <td>
                  {numberInput(loan.dueDay, (v) => updateLoan(loan.id, 'dueDay', v), {
                    min: 1,
                    max: 31,
                    placeholder: '—',
                  })}
                </td>
                <td>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => removeItem(setLoans)(loan.id)}
                    aria-label={`Remove ${loan.name}`}
                  >
                    <FaTrashAlt />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        className="btn btn-outline-primary btn-sm mb-4"
        onClick={() =>
          setLoans((prev) => [
            ...prev,
            { id: makeId(), name: 'New loan', balance: 0, annualRatePct: 0, emi: 0, dueDay: '' },
          ])
        }
      >
        <FaPlus className="me-1" /> Add loan
      </button>

      {/* Closure goal simulator */}
      <h5>
        <FaBullseye className="me-2" />
        Closure goal — save aside, close in one shot
      </h5>
      <p className="text-muted">
        For loans that don&apos;t allow part-prepayment: keep paying the EMI while saving a
        fixed amount into a separate fund, then foreclose when the fund overtakes the
        outstanding balance.
      </p>
      <div className="row g-3 mb-3">
        <div className="col-md-4">
          <label className="form-label" htmlFor="goal-loan">Loan to close</label>
          <select
            id="goal-loan"
            className="form-select"
            value={goalLoan ? goalLoan.id : ''}
            onChange={(e) => setGoal((prev) => ({ ...prev, loanId: e.target.value }))}
          >
            {loans.map((loan) => (
              <option key={loan.id} value={loan.id}>
                {loan.name}
              </option>
            ))}
          </select>
        </div>
        <div className="col-md-2">
          <label className="form-label" htmlFor="goal-saving">Save / month</label>
          <input
            id="goal-saving"
            type="number"
            className="form-control"
            min="0"
            value={goal.monthlySaving}
            onChange={(e) =>
              setGoal((prev) => ({ ...prev, monthlySaving: Number(e.target.value) || 0 }))
            }
          />
        </div>
        <div className="col-md-2">
          <label className="form-label" htmlFor="goal-offset">Start after (months)</label>
          <input
            id="goal-offset"
            type="number"
            className="form-control"
            min="0"
            value={goal.startOffsetMonths}
            onChange={(e) =>
              setGoal((prev) => ({ ...prev, startOffsetMonths: Number(e.target.value) || 0 }))
            }
          />
        </div>
        <div className="col-md-2">
          <label className="form-label" htmlFor="goal-return">Fund return % p.a.</label>
          <input
            id="goal-return"
            type="number"
            className="form-control"
            min="0"
            step="0.1"
            value={goal.fundAnnualReturnPct}
            onChange={(e) =>
              setGoal((prev) => ({ ...prev, fundAnnualReturnPct: Number(e.target.value) || 0 }))
            }
          />
        </div>
        <div className="col-md-2">
          <label className="form-label" htmlFor="goal-charge">Foreclosure charge %</label>
          <input
            id="goal-charge"
            type="number"
            className="form-control"
            min="0"
            step="0.1"
            value={goal.foreclosureChargePct}
            onChange={(e) =>
              setGoal((prev) => ({ ...prev, foreclosureChargePct: Number(e.target.value) || 0 }))
            }
          />
        </div>
      </div>

      {!goalLoan ? (
        <div className="alert alert-secondary">Add a loan above to run the simulator.</div>
      ) : simulation ? (
        <div className="alert alert-success">
          Saving {formatINR(goal.monthlySaving)}/month
          {goal.startOffsetMonths > 0 &&
            ` starting after ${goal.startOffsetMonths} month${goal.startOffsetMonths === 1 ? '' : 's'}`}{' '}
          closes <strong>{goalLoan.name}</strong> in about{' '}
          <strong>
            {simulation.crossoverMonth} months ({crossoverDateLabel})
          </strong>
          . By then the balance is about {formatINR(simulation.balanceAtCrossover)} and the
          fund about {formatINR(simulation.fundAtCrossover)}
          {goal.foreclosureChargePct > 0 &&
            `, covering the ${goal.foreclosureChargePct}% foreclosure charge (total ${formatINR(simulation.closureCost)})`}
          , leaving a surplus of {formatINR(simulation.surplus)}.
        </div>
      ) : (
        <div className="alert alert-warning">
          At this saving rate the fund does not catch the outstanding balance within 30
          years. Try saving more each month, or check the loan figures.
        </div>
      )}
      <p className="text-muted small">
        Estimate only: it assumes the rate, EMI, and fund return stay constant and ignores
        taxes and fees. Confirm foreclosure terms with your lender before relying on it.
      </p>
    </div>
  );
};

export default PlannerBoard;
