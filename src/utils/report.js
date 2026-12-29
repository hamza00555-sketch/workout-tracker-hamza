import { currentMonth, monthsRemaining } from './format.js';
import {
  isCommitmentDue, goalContribFor, calcCommitmentsTotal,
  calcGoalsMonthlyTotal, calcGoalProgress, bankAllocation,
} from './calc.js';

// Builds the whole financial report from a snapshot. Pure: no React, no
// IndexedDB, no clock of its own — `now` is injectable so every figure can be
// tested across months.
//
// A report is only worth as much as its honesty about what it cannot see, so
// `gaps` is part of the output, not an afterthought. Three limits are
// structural in this app today:
//   · nothing writes to the expenses store, so actual spending is unknown;
//   · a month's record stores totals, not which commitments were settled, so
//     payment progress is knowable for the current month alone;
//   · months are calendar months, not salary cycles, so a month's figures
//     cover the 1st to the end regardless of the salary date.

const MONTH_NAMES = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

export function monthLabel(month) {
  if (!month) return '';
  const [y, m] = String(month).split('-');
  return `${MONTH_NAMES[Number(m) - 1] || m} ${y}`;
}

// Every month the report can cover: any month with a saved plan, plus the
// current one even before it has been planned.
export function reportableMonths(monthlyRecords = [], now = new Date()) {
  const set = new Set((monthlyRecords || []).map(r => r.month).filter(Boolean));
  set.add(currentMonth(now));
  return [...set].sort().reverse();
}

const sum = (xs, f) => xs.reduce((s, x) => s + (Number(f(x)) || 0), 0);

// Where an item is filed. Banks and accounts are organisational tags, so a
// missing or stale id is normal — it means "not filed anywhere", not an error.
function placeOf(item, banks) {
  const bank = banks.find(b => b.id === item.bankId);
  if (!bank) return { bankName: null, accountName: null, label: null };
  const account = (bank.accounts || []).find(a => a.id === item.accountId);
  return {
    bankName: bank.name,
    accountName: account?.name || null,
    label: account ? `${bank.name} — ${account.name}` : bank.name,
  };
}
const round = n => Math.round((Number(n) || 0) * 100) / 100;

export function buildReport({
  settings = {},
  commitments = [],
  goals = [],
  banks = [],
  debts = [],
  extraIncome = [],
  monthlyRecords = [],
  month,
  now = new Date(),
} = {}) {
  const thisMonth = currentMonth(now);
  const target = month || thisMonth;
  const isCurrent = target === thisMonth;
  const record = monthlyRecords.find(r => r.month === target) || null;

  // ── Plan ──────────────────────────────────────────────────────────────────
  // A past month reports what was saved then; the current month is computed
  // live so it tracks edits made since the plan was confirmed.
  const salary = Number(record?.salary) || Number(settings.salary) || 0;
  const commitmentsTotal = isCurrent
    ? calcCommitmentsTotal(commitments, target)
    : (Number(record?.commitmentsTotal) || 0);
  const goalsTotal = isCurrent
    ? calcGoalsMonthlyTotal(goals, record)
    : (Number(record?.goalsTotal) || 0);
  const remaining = salary - commitmentsTotal - goalsTotal;

  const plan = {
    month: target,
    label: monthLabel(target),
    isCurrent,
    planned: !!record,
    confirmedAt: record?.confirmedAt || null,
    salary,
    commitmentsTotal,
    goalsTotal,
    remaining,
    overAllocated: remaining < 0,
    shares: salary > 0 ? {
      commitments: round(commitmentsTotal / salary * 100),
      goals: round(goalsTotal / salary * 100),
      remaining: round(remaining / salary * 100),
    } : null,
  };

  // ── Commitments ───────────────────────────────────────────────────────────
  // paidThisMonth is a live flag with no month stamp, so it describes now and
  // nothing else. Reporting it for a past month would invent a fact.
  const due = commitments.filter(c => isCommitmentDue(c, target));
  const paused = commitments.filter(c => c.pausedMonth === target);
  const paid = due.filter(c => c.paidThisMonth);
  const commitmentsSection = {
    count: due.length,
    total: sum(due, c => c.amount),
    pausedCount: paused.length,
    pausedTotal: sum(paused, c => c.amount),
    settlementKnown: isCurrent,
    paidCount: isCurrent ? paid.length : null,
    paidTotal: isCurrent ? sum(paid, c => c.amount) : null,
    unpaidTotal: isCurrent ? sum(due.filter(c => !c.paidThisMonth), c => c.amount) : null,
    byCategory: Object.entries(
      due.reduce((acc, c) => {
        const k = c.category || 'other';
        acc[k] = (acc[k] || 0) + (Number(c.amount) || 0);
        return acc;
      }, {})
    ).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    unassignedTotal: sum(due.filter(c => !placeOf(c, banks).label), c => c.amount),
    taggedCount: due.filter(c => c.extraIncomeTag).length,
    items: due
      .map(c => ({
        id: c.id, name: c.name, amount: Number(c.amount) || 0,
        dayOfMonth: Number(c.dayOfMonth) || 1,
        category: c.category || 'other',
        paid: isCurrent ? !!c.paidThisMonth : null,
        extraIncomeTag: !!c.extraIncomeTag,
        place: placeOf(c, banks).label,
      }))
      .sort((a, b) => b.amount - a.amount),
    pausedItems: paused.map(c => ({
      id: c.id, name: c.name, amount: Number(c.amount) || 0,
      dayOfMonth: Number(c.dayOfMonth) || 1,
    })),
    archivedItems: commitments
      .filter(c => c.active === false)
      .map(c => ({ id: c.id, name: c.name, amount: Number(c.amount) || 0 })),
  };

  // ── Goals ─────────────────────────────────────────────────────────────────
  const goalItems = goals.map(g => {
    const left = g.targetDate ? monthsRemaining(g.targetDate) : null;
    const progress = calcGoalProgress(g);
    const remainingAmount = Math.max(0, (Number(g.targetAmount) || 0) - (Number(g.savedAmount) || 0));
    const contribution = goalContribFor(g, record);
    // Behind only counts while there is still something to save for.
    const behind = !g.completed && remainingAmount > 0 && left !== null && left < 0;
    const monthsNeeded = contribution > 0 ? Math.ceil(remainingAmount / contribution) : null;
    return {
      id: g.id, name: g.name,
      target: Number(g.targetAmount) || 0,
      saved: Number(g.savedAmount) || 0,
      remaining: remainingAmount,
      contribution, progress,
      completed: !!g.completed,
      monthsLeft: left, behind, monthsNeeded,
      targetDate: g.targetDate || null,
      category: g.category || 'other',
      extraIncomeTag: !!g.extraIncomeTag,
      place: placeOf(g, banks).label,
      // Salary Day can override a goal's contribution for one month only.
      scopedThisMonth: !!record?.goalContribs && record.goalContribs[g.id] !== undefined
        && Number(record.goalContribs[g.id]) !== Number(g.monthlyContribution || 0),
      // A finished goal that still draws a contribution keeps taking money.
      stillDrawing: !!g.completed && contribution > 0,
    };
  });
  const goalsSection = {
    count: goalItems.length,
    openCount: goalItems.filter(g => !g.completed).length,
    totalTarget: sum(goalItems, g => g.target),
    totalSaved: sum(goalItems, g => g.saved),
    monthlyTotal: sum(goalItems, g => g.contribution),
    totalRemaining: sum(goalItems.filter(g => !g.completed), g => g.remaining),
    completedCount: goalItems.filter(g => g.completed).length,
    taggedCount: goalItems.filter(g => g.extraIncomeTag).length,
    behind: goalItems.filter(g => g.behind),
    stillDrawing: goalItems.filter(g => g.stillDrawing),
    items: goalItems.sort((a, b) => b.progress - a.progress),
  };

  // ── Where the money is meant to sit ───────────────────────────────────────
  // Organisational tags, not balances: the app has no link to any bank.
  const bankItems = banks.map(b => {
    const a = bankAllocation(b.id, { commitments, goals, record, month: target });
    // One row per account, so the bank total can be checked against its parts.
    const accounts = (b.accounts || []).map(acc => {
      const sub = bankAllocation(b.id, { commitments, goals, record, month: target, accountId: acc.id });
      return {
        id: acc.id, name: acc.name, total: sub.total,
        items: [
          ...sub.commitments.map(c => ({ name: c.name, amount: Number(c.amount) || 0, kind: 'commitment' })),
          ...sub.goals.map(g => ({ name: g.name, amount: goalContribFor(g, record), kind: 'goal' })),
        ].sort((x, y) => y.amount - x.amount),
      };
    }).filter(acc => acc.total > 0).sort((x, y) => y.total - x.total);
    // Filed under the bank but under none of its accounts.
    const accountsTotal = sum(accounts, acc => acc.total);
    return { id: b.id, name: b.name, color: b.color, total: a.total,
             commitments: a.commitments.length, goals: a.goals.length,
             accounts, bankOnlyTotal: round(a.total - accountsTotal) };
  }).filter(b => b.total > 0).sort((a, b) => b.total - a.total);
  const mappedTotal = sum(bankItems, b => b.total);
  const purposeNoAccount = (commitmentsTotal + goalsTotal) - mappedTotal;
  const moneyMap = {
    banks: bankItems,
    mappedTotal,
    purposeNoAccount: Math.max(0, round(purposeNoAccount)),
    unallocated: Math.max(0, remaining),
    deficit: remaining < 0 ? Math.abs(remaining) : 0,
  };

  // ── Debts ─────────────────────────────────────────────────────────────────
  const debtItems = debts.map(d => {
    const total = Number(d.totalAmount) || 0;
    const paidAmt = Number(d.paidAmount) || 0;
    return { id: d.id, name: d.name, total, paid: paidAmt,
             remaining: Math.max(0, total - paidAmt),
             progress: total > 0 ? Math.min(100, Math.round(paidAmt / total * 100)) : 0,
             settled: !!d.paid || paidAmt >= total };
  });
  const debtsSection = {
    count: debtItems.length,
    openCount: debtItems.filter(d => !d.settled).length,
    totalOwed: sum(debtItems.filter(d => !d.settled), d => d.remaining),
    totalPaid: sum(debtItems, d => d.paid),
    items: debtItems.sort((a, b) => b.remaining - a.remaining),
  };

  // ── Extra income ──────────────────────────────────────────────────────────
  const inMonth = extraIncome.filter(e => String(e.date || '').startsWith(target));
  const year = target.slice(0, 4);
  const inYear = extraIncome.filter(e => String(e.date || '').startsWith(year));
  const extraSection = {
    monthTotal: sum(inMonth, e => e.amount),
    monthCount: inMonth.length,
    yearTotal: sum(inYear, e => e.amount),
    yearCount: inYear.length,
    bySource: Object.entries(
      inYear.reduce((acc, e) => {
        const k = e.source || 'أخرى';
        acc[k] = (acc[k] || 0) + (Number(e.amount) || 0);
        return acc;
      }, {})
    ).map(([source, amount]) => ({ source, amount })).sort((a, b) => b.amount - a.amount),
    items: inMonth.map(e => ({
      id: e.id, date: e.date, source: e.source, amount: Number(e.amount) || 0,
      split: e.distribution ? {
        debts: Number(e.distribution.debts) || 0,
        tagged: Number(e.distribution.tagged) || 0,
        personal: Number(e.distribution.personal) || 0,
      } : null,
      // The split is a suggestion the app records, not a transfer it performed.
      debtBreakdown: Array.isArray(e.debtBreakdown) ? e.debtBreakdown : [],
      taggedBreakdown: Array.isArray(e.taggedBreakdown) ? e.taggedBreakdown : [],
    })).sort((a, b) => String(b.date).localeCompare(String(a.date))),
  };

  // ── History ───────────────────────────────────────────────────────────────
  const history = [...monthlyRecords]
    .filter(r => r.month && r.month <= target)
    .sort((a, b) => a.month.localeCompare(b.month))
    .map(r => ({
      month: r.month, label: monthLabel(r.month),
      salary: Number(r.salary) || 0,
      commitments: Number(r.commitmentsTotal) || 0,
      goals: Number(r.goalsTotal) || 0,
      remaining: Number(r.remaining) || 0,
    }));
  const prev = history.length >= 2 ? history[history.length - 2] : null;
  const latest = history[history.length - 1] || null;
  const trend = (prev && latest) ? {
    previousLabel: prev.label,
    salary: latest.salary - prev.salary,
    commitments: latest.commitments - prev.commitments,
    remaining: latest.remaining - prev.remaining,
  } : null;
  const historySection = {
    months: history,
    count: history.length,
    trend,
    averageSalary: history.length ? round(sum(history, h => h.salary) / history.length) : 0,
    averageRemaining: history.length ? round(sum(history, h => h.remaining) / history.length) : 0,
  };

  // ── What this report cannot see ───────────────────────────────────────────
  const gaps = [];
  gaps.push({
    key: 'expenses',
    title: 'المصروف الفعلي غير مسجَّل',
    detail: 'التقرير يعرض خطتك لا إنفاقك. التطبيق ما فيه شاشة لتسجيل المصاريف اليومية، فما يقدر يقارن المخطط بالفعلي.',
  });
  if (!isCurrent) {
    gaps.push({
      key: 'settlement',
      title: 'ما يُعرف أي التزام اندفع في هذا الشهر',
      detail: 'سجل الشهر يحفظ المجاميع فقط. حالة الدفع علامة حيّة بلا تاريخ، فتصف وضعك الآن لا وضع شهر مضى.',
    });
  }
  gaps.push({
    key: 'cycle',
    title: 'الشهر ميلادي لا دورة راتب',
    detail: `أرقام التقرير تغطي ${monthLabel(target)} من أوله لآخره، مهما كان يوم نزول راتبك (${Number(settings.salaryDay) || 25}).`,
  });
  if (goalsSection.stillDrawing.length) {
    gaps.push({
      key: 'completed-draw',
      title: 'أهداف مكتملة ما زالت تخصم',
      detail: `${goalsSection.stillDrawing.map(g => g.name).join('، ')} — بلغت مبلغها لكن مساهمتها الشهرية ما زالت تُحسب. صفّرها لتتوقف.`,
    });
  }

  const setup = {
    salaryDay: Number(settings.salaryDay) || 25,
    currency: settings.currency || 'ريال',
    bankCount: banks.length,
    accountCount: banks.reduce((n, b) => n + (b.accounts?.length || 0), 0),
    commitmentCount: commitments.length,
    activeCommitmentCount: commitments.filter(c => c.active !== false).length,
    goalCount: goals.length,
    debtCount: debts.length,
    recordedMonths: monthlyRecords.length,
    lockEnabled: !!settings.lockEnabled,
    wishesBudget: Number(settings.rushdWishesBudget) || 0,
  };

  return {
    generatedAt: new Date(now).toISOString(),
    setup,
    plan,
    commitments: commitmentsSection,
    goals: goalsSection,
    moneyMap,
    debts: debtsSection,
    extraIncome: extraSection,
    history: historySection,
    gaps,
  };
}
