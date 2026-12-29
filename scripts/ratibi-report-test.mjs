/**
 * ratibi-report-test.mjs — financial report builder
 * Run: node scripts/ratibi-report-test.mjs
 *
 * Every figure here is invented. This repository is public, so no real salary,
 * commitment or goal of the owner's belongs in a fixture.
 */
import assert from 'assert/strict';
import { buildReport, reportableMonths, monthLabel } from '../src/utils/report.js';

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓  ${name}`); passed++; }
  catch (e) { console.error(`  ✕  ${name}\n     ${e.message}`); failed++; }
}
const at = s => new Date(`${s}T12:00:00`);
const NOV = '2026-11';

const base = {
  settings: { salary: 10000, salaryDay: 25 },
  commitments: [
    { id: 'c1', name: 'إيجار', amount: 3000, dayOfMonth: 1, category: 'rent', active: true, paidThisMonth: true },
    { id: 'c2', name: 'نت',   amount: 500,  dayOfMonth: 5, category: 'internet', active: true, paidThisMonth: false },
    { id: 'c3', name: 'موقف', amount: 400,  dayOfMonth: 7, category: 'bills', active: true, pausedMonth: NOV },
  ],
  goals: [
    { id: 'g1', name: 'سفر',  targetAmount: 6000, savedAmount: 3000, monthlyContribution: 500, completed: false, targetDate: '2027-06-01' },
    { id: 'g2', name: 'منتهٍ', targetAmount: 2000, savedAmount: 2000, monthlyContribution: 300, completed: true },
    { id: 'g3', name: 'متأخر', targetAmount: 5000, savedAmount: 1000, monthlyContribution: 200, completed: false, targetDate: '2026-08-01' },
  ],
  banks: [{ id: 'b1', name: 'بنك', color: '#fff', accounts: [{ id: 'a1', name: 'رئيسي' }] }],
  debts: [
    { id: 'd1', name: 'دين قائم', totalAmount: 4000, paidAmount: 1000, paid: false },
    { id: 'd2', name: 'دين مسدَّد', totalAmount: 1000, paidAmount: 1000, paid: true },
  ],
  extraIncome: [
    { id: 'e1', date: '2026-11-05', source: 'مكافأة', amount: 800 },
    { id: 'e2', date: '2026-03-01', source: 'عمل حر', amount: 500 },
  ],
  monthlyRecords: [
    { month: '2026-09', salary: 9000,  commitmentsTotal: 3000, goalsTotal: 800, remaining: 5200 },
    { month: '2026-10', salary: 10000, commitmentsTotal: 3200, goalsTotal: 900, remaining: 5900 },
  ],
};
const R = (over = {}, month = NOV) =>
  buildReport({ ...base, ...over, month, now: at('2026-11-20') });

console.log('\nراتبي — اختبارات التقرير المالي\n');

console.log('الخطة');
test('المجاميع تُحسب حيّة للشهر الحالي', () => {
  const r = R();
  assert.equal(r.plan.salary, 10000);
  assert.equal(r.plan.commitmentsTotal, 3500, 'الموقوف مستثنى');
  assert.equal(r.plan.goalsTotal, 1000, 'كل هدف يحمل مساهمة');
  assert.equal(r.plan.remaining, 5500);
});
test('الراتب = التزامات + أهداف + متبقي', () => {
  const p = R().plan;
  assert.equal(p.commitmentsTotal + p.goalsTotal + p.remaining, p.salary);
});
test('النسب تُحسب من الراتب', () => {
  const s = R().plan.shares;
  assert.equal(s.commitments, 35);
  assert.equal(s.goals, 10);
  assert.equal(s.remaining, 55);
});
test('العجز يُعلَن صراحةً', () => {
  const r = R({ settings: { salary: 3000, salaryDay: 25 } });
  assert.equal(r.plan.overAllocated, true);
  assert.equal(r.plan.remaining, -1500);
  assert.equal(r.moneyMap.deficit, 1500);
  assert.equal(r.moneyMap.unallocated, 0, 'لا يوجد فائض مع العجز');
});
test('شهر ماضٍ يُقرأ من سجله لا من الحالة الحالية', () => {
  const r = R({}, '2026-10');
  assert.equal(r.plan.salary, 10000);
  assert.equal(r.plan.commitmentsTotal, 3200, 'من السجل');
  assert.equal(r.plan.isCurrent, false);
});
test('راتب بصفر لا يكسر النسب', () => {
  const r = R({ settings: { salary: 0, salaryDay: 25 }, monthlyRecords: [] });
  assert.equal(r.plan.shares, null);
});

console.log('\nالالتزامات');
test('حالة الدفع معروفة للشهر الحالي فقط', () => {
  const now = R();
  assert.equal(now.commitments.settlementKnown, true);
  assert.equal(now.commitments.paidTotal, 3000);
  assert.equal(now.commitments.unpaidTotal, 500);
  const past = R({}, '2026-10');
  assert.equal(past.commitments.settlementKnown, false);
  assert.equal(past.commitments.paidTotal, null, 'لا يُخترع ما لم يُسجَّل');
});
test('الموقوف يُعدّ منفصلاً لا يُخفى', () => {
  const c = R().commitments;
  assert.equal(c.pausedCount, 1);
  assert.equal(c.pausedTotal, 400);
  assert.equal(c.count, 2);
});
test('التصنيف بالفئة مرتّب تنازلياً', () => {
  const cats = R().commitments.byCategory;
  assert.equal(cats[0].category, 'rent');
  assert.equal(cats[0].amount, 3000);
});

console.log('\nالأهداف');
test('الهدف المتأخر يُرصد', () => {
  const g = R().goals;
  assert.equal(g.behind.length, 1);
  assert.equal(g.behind[0].name, 'متأخر');
});
test('الهدف المكتمل الذي ما زال يخصم يُرصد', () => {
  const g = R().goals;
  assert.equal(g.stillDrawing.length, 1);
  assert.equal(g.stillDrawing[0].name, 'منتهٍ');
});
test('المكتمل لا يُعدّ متأخراً', () => {
  assert.ok(!R().goals.behind.some(g => g.completed));
});
test('الشهور المتبقية لبلوغ الهدف', () => {
  const g = R().goals.items.find(x => x.name === 'سفر');
  assert.equal(g.remaining, 3000);
  assert.equal(g.monthsNeeded, 6);
});
test('هدف بلا مساهمة لا يعطي شهوراً مضلِّلة', () => {
  const r = R({ goals: [{ id: 'g', name: 'ساكن', targetAmount: 1000, savedAmount: 0, monthlyContribution: 0 }] });
  assert.equal(r.goals.items[0].monthsNeeded, null);
});

console.log('\nخريطة المال');
test('بلا بنوك: كل شيء بلا حساب', () => {
  const r = R({ banks: [] });
  assert.equal(r.moneyMap.banks.length, 0);
  assert.equal(r.moneyMap.purposeNoAccount, 4500);
});
test('المعيَّن لحساب ينفصل عمّا بلا حساب', () => {
  const r = R({
    commitments: [{ id: 'c1', name: 'إيجار', amount: 3000, dayOfMonth: 1, active: true, bankId: 'b1', accountId: 'a1' }],
    goals: [],
  });
  assert.equal(r.moneyMap.banks[0].total, 3000);
  assert.equal(r.moneyMap.purposeNoAccount, 0);
});

console.log('\nالديون والدخل الإضافي');
test('المسدَّد لا يُحسب ضمن المتبقي', () => {
  const d = R().debts;
  assert.equal(d.openCount, 1);
  assert.equal(d.totalOwed, 3000);
  assert.equal(d.totalPaid, 2000);
});
test('الدخل الإضافي يُفصل بالشهر والسنة', () => {
  const e = R().extraIncome;
  assert.equal(e.monthTotal, 800);
  assert.equal(e.yearTotal, 1300);
});

console.log('\nالمسار');
test('الاتجاه يقارن بالشهر المسجَّل السابق', () => {
  const t = R({}, '2026-10').history.trend;
  assert.equal(t.previousLabel, 'سبتمبر 2026');
  assert.equal(t.salary, 1000);
  assert.equal(t.remaining, 700);
});
test('سجل واحد لا يعطي اتجاهاً مفتعلاً', () => {
  assert.equal(R({ monthlyRecords: [base.monthlyRecords[0]] }, '2026-09').history.trend, null);
});
test('الشهور اللاحقة للمطلوب مستثناة', () => {
  assert.equal(R({}, '2026-09').history.count, 1);
});

console.log('\nالصدق في ما لا يُعرف');
test('غياب تسجيل المصاريف يُذكر دائماً', () => {
  assert.ok(R().gaps.some(g => g.key === 'expenses'));
});
test('حدود الشهر الماضي تُذكر له وحده', () => {
  assert.ok(R({}, '2026-10').gaps.some(g => g.key === 'settlement'));
  assert.ok(!R().gaps.some(g => g.key === 'settlement'));
});
test('الشهر الميلادي مقابل دورة الراتب يُذكر', () => {
  const g = R().gaps.find(x => x.key === 'cycle');
  assert.ok(g && g.detail.includes('25'));
});
test('الأهداف المكتملة الخاصمة تُذكر بالاسم', () => {
  const g = R().gaps.find(x => x.key === 'completed-draw');
  assert.ok(g && g.detail.includes('منتهٍ'));
});

console.log('\nحالات حدّية');
test('مستخدم جديد بلا أي بيانات لا يكسر التقرير', () => {
  const r = buildReport({ now: at('2026-11-20') });
  assert.equal(r.plan.salary, 0);
  assert.equal(r.commitments.count, 0);
  assert.equal(r.goals.count, 0);
  assert.equal(r.history.count, 0);
  assert.ok(r.gaps.length >= 2);
});
test('الشهور المتاحة تشمل الحالي ولو بلا خطة', () => {
  const ms = reportableMonths(base.monthlyRecords, at('2026-11-20'));
  assert.equal(ms[0], NOV);
  assert.deepEqual(ms, ['2026-11', '2026-10', '2026-09']);
});
test('اسم الشهر بالميلادي كما يختاره المستخدم', () => {
  assert.equal(monthLabel('2026-11'), 'نوفمبر 2026');
});

console.log('');
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
