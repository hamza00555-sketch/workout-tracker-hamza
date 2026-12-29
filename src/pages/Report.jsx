import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { buildReport, reportableMonths, monthLabel } from '../utils/report.js';
import { formatAmount } from '../utils/format.js';
import { getCatData, COMMITMENT_CATEGORIES } from '../components/CategoryData.js';

// Numbers inside a sentence must be split out: Mestika has no digit glyphs, so
// a numeral left in body text renders blank.
function withDigits(text) {
  if (typeof text !== 'string') return text;
  return text.split(/(\d[\d,.]*)/g)
    .map((part, i) => (/^\d/.test(part) ? <span key={i} className="num">{part}</span> : part));
}

export default function Report() {
  const {
    settings, commitments, goals, banks, debts, extraIncome, monthlyRecords,
    setPage, fmt, privacyMode,
  } = useApp();

  const months = useMemo(() => reportableMonths(monthlyRecords), [monthlyRecords]);
  const [month, setMonth] = useState(months[0]);
  const [copied, setCopied] = useState(false);

  const r = useMemo(
    () => buildReport({ settings, commitments, goals, banks, debts, extraIncome, monthlyRecords, month }),
    [settings, commitments, goals, banks, debts, extraIncome, monthlyRecords, month],
  );

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(asText(r));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* clipboard blocked — the report stays readable on screen */ }
  }

  return (
    <div className="page" style={{ paddingBottom: 40 }}>
      <header style={{
        padding: '52px 20px 14px', background: 'var(--bg2)',
        borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 2 }}>تقرير مالي</div>
            <h1 style={{ fontSize: 22, fontWeight: 900 }}>{withDigits(r.plan.label)}</h1>
          </div>
          <button onClick={() => setPage('settings')} className="btn-icon"
            aria-label="رجوع إلى الإعدادات" style={{ color: 'var(--text2)', fontSize: 18 }}>
            ✕
          </button>
        </div>
      </header>

      <div style={{ padding: '18px 16px 0', display: 'flex', flexDirection: 'column', gap: 26 }}>

        {months.length > 1 && (
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
            {months.map(m => (
              <button key={m} onClick={() => setMonth(m)}
                aria-pressed={m === month}
                className={`chip chip-ghost ${m === month ? 'active' : ''}`}
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                {withDigits(monthLabel(m))}
              </button>
            ))}
          </div>
        )}

        {!r.plan.planned && (
          <Note tone="gold">
            ما رتّبت {r.plan.label} بعد، فالأرقام محسوبة من إعداداتك الحالية لا من خطة مؤكَّدة.
          </Note>
        )}

        {/* ── الخلاصة ── */}
        <section>
          <H>الخلاصة</H>
          <div className="card" style={{ padding: 18 }}>
            <Line label="الراتب" value={fmt(r.plan.salary)} strong />
            <Bar label="التزامات" amount={r.plan.commitmentsTotal} pct={r.plan.shares?.commitments}
              color="var(--danger)" fmt={fmt} />
            <Bar label="أهداف" amount={r.plan.goalsTotal} pct={r.plan.shares?.goals}
              color="var(--primary)" fmt={fmt} />
            <Bar label={r.plan.overAllocated ? 'العجز' : 'المتبقي'}
              amount={Math.abs(r.plan.remaining)} pct={r.plan.shares && Math.abs(r.plan.shares.remaining)}
              color={r.plan.overAllocated ? 'var(--danger)' : 'var(--accent)'} fmt={fmt} />
            {r.plan.overAllocated && (
              <div style={{ marginTop: 12, fontSize: 14, color: 'var(--danger)', lineHeight: 1.7 }}>
                ⚠ خطتك أكبر من راتبك بـ{' '}
                <span className="num">{fmt(Math.abs(r.plan.remaining))}</span> ريال.
              </div>
            )}
          </div>
        </section>

        {/* ── الالتزامات ── */}
        <section>
          <H>الالتزامات</H>
          <div className="card" style={{ padding: 18 }}>
            <Line label={`${r.commitments.count} التزام`} value={fmt(r.commitments.total)} strong />
            {r.commitments.settlementKnown ? (
              <>
                <Line label="مدفوع حتى الآن" value={fmt(r.commitments.paidTotal)} color="var(--accent)" />
                <Line label="باقٍ عليك" value={fmt(r.commitments.unpaidTotal)} color="var(--gold)" />
              </>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text2)', marginTop: 10, lineHeight: 1.7 }}>
                حالة الدفع لهذا الشهر غير محفوظة — انظر آخر التقرير.
              </p>
            )}
            {r.commitments.pausedCount > 0 && (
              <Line label={`${r.commitments.pausedCount} موقف هذا الشهر`}
                value={fmt(r.commitments.pausedTotal)} color="var(--gold)" />
            )}
            {r.commitments.unassignedTotal > 0 && (
              <Line label="بلا حساب محدد" value={fmt(r.commitments.unassignedTotal)} color="var(--gold)" />
            )}

            {r.commitments.byCategory.length > 0 && (
              <Fold label="حسب الفئة" count={r.commitments.byCategory.length}>
                {r.commitments.byCategory.map(c => {
                  const cat = getCatData(COMMITMENT_CATEGORIES, c.category);
                  return <Line key={c.category} label={cat.label} value={fmt(c.amount)} muted />;
                })}
              </Fold>
            )}

            {r.commitments.items.length > 0 && (
              <Fold label="كل التزام" count={r.commitments.items.length}>
                {r.commitments.items.map(c => (
                  <Row key={c.id} title={c.name}
                    sub={`يوم ${c.dayOfMonth}${c.place ? ` · ${c.place}` : ' · بلا حساب'}`}
                    value={fmt(c.amount)}
                    tags={[
                      ...(c.paid === true ? [{ text: '✓ مدفوع', color: '#00C9A7' }] : []),
                      ...(c.paid === false ? [{ text: 'غير مدفوع', color: '#FFB830' }] : []),
                      ...(c.extraIncomeTag ? [{ text: '💰 دخل إضافي', color: '#FFB830' }] : []),
                    ]} />
                ))}
              </Fold>
            )}

            {r.commitments.pausedItems.length > 0 && (
              <Fold label="موقف هذا الشهر" count={r.commitments.pausedItems.length}>
                {r.commitments.pausedItems.map(c => (
                  <Row key={c.id} title={c.name} sub={`يوم ${c.dayOfMonth}`}
                    value={fmt(c.amount)} color="var(--gold)" />
                ))}
              </Fold>
            )}

            {r.commitments.archivedItems.length > 0 && (
              <Fold label="مؤرشف (لا يُحتسب)" count={r.commitments.archivedItems.length}>
                {r.commitments.archivedItems.map(c => (
                  <Row key={c.id} title={c.name} value={fmt(c.amount)} color="var(--text2)" />
                ))}
              </Fold>
            )}
          </div>
        </section>

        {/* ── الأهداف ── */}
        {r.goals.count > 0 && (
          <section>
            <H>الأهداف</H>
            <div className="card" style={{ padding: 18 }}>
              <Line label="مُدخَر حتى الآن" value={fmt(r.goals.totalSaved)} strong color="var(--accent)" />
              <Line label="مجموع الأهداف" value={fmt(r.goals.totalTarget)} muted />
              <Line label="يُخصم شهرياً" value={fmt(r.goals.monthlyTotal)} muted />
              <Line label="باقٍ لبلوغها كلها" value={fmt(r.goals.totalRemaining)} muted />
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)',
                display: 'flex', flexDirection: 'column', gap: 14 }}>
                {r.goals.items.map(g => (
                  <div key={g.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, minWidth: 0 }}>
                        {g.name}
                        {g.completed && <span style={{ color: 'var(--accent)', fontSize: 12, fontWeight: 700, marginRight: 6 }}>✓ مكتمل</span>}
                        {g.behind && <span style={{ color: 'var(--danger)', fontSize: 12, fontWeight: 700, marginRight: 6 }}>متأخر</span>}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 800, flexShrink: 0 }}>
                        <span className="num">{g.progress}</span>%
                      </span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{
                        width: `${g.progress}%`,
                        background: g.completed ? 'var(--accent)' : g.behind ? 'var(--danger)' : 'var(--primary)',
                      }} />
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 5, lineHeight: 1.7 }}>
                      <span className="num">{fmt(g.saved)}</span> / <span className="num">{fmt(g.target)}</span> ريال
                      {g.monthsNeeded !== null && !g.completed && (
                        <> · باقي <span className="num">{g.monthsNeeded}</span> شهر بالوتيرة الحالية</>
                      )}
                      {g.targetDate && <> · موعده {withDigits(monthLabel(g.targetDate.slice(0, 7)))}</>}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 3, lineHeight: 1.7 }}>
                      يُخصم <span className="num">{fmt(g.contribution)}</span> شهرياً
                      {g.scopedThisMonth && <span style={{ color: 'var(--gold)' }}> (معدَّل لهذا الشهر فقط)</span>}
                      {g.place ? ` · ${g.place}` : ' · بلا حساب'}
                      {g.extraIncomeTag && ' · 💰 دخل إضافي'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── خريطة المال ── */}
        <section>
          <H>وين تحط فلوسك</H>
          <div className="card" style={{ padding: 18 }}>
            {r.moneyMap.banks.map(b => (
              <div key={b.id}>
                <Line label={b.name} value={fmt(b.total)} strong />
                {b.accounts.map(acc => (
                  <Fold key={acc.id} label={acc.name} count={acc.items.length}>
                    {acc.items.map((it, i) => (
                      <Row key={i} title={it.name}
                        sub={it.kind === 'goal' ? 'هدف' : 'التزام'}
                        value={fmt(it.amount)} />
                    ))}
                  </Fold>
                ))}
                {b.bankOnlyTotal > 0 && (
                  <Line label={`في ${b.name} بلا حساب محدد`} value={fmt(b.bankOnlyTotal)} muted color="var(--gold)" />
                )}
              </div>
            ))}
            {r.moneyMap.purposeNoAccount > 0 && (
              <Line label="له غرض بلا حساب محدد" value={fmt(r.moneyMap.purposeNoAccount)} color="var(--gold)" />
            )}
            {r.moneyMap.unallocated > 0 && (
              <Line label="غير مخصص" value={fmt(r.moneyMap.unallocated)} color="var(--accent)" />
            )}
            <p style={{ fontSize: 12, color: 'var(--text3)', marginTop: 12, lineHeight: 1.7 }}>
              راتبي ما يعرف أرصدتك الحقيقية — هذي خطتك أنت.
            </p>
          </div>
        </section>

        {/* ── الديون ── */}
        {r.debts.count > 0 && (
          <section>
            <H>الديون</H>
            <div className="card" style={{ padding: 18 }}>
              <Line label="باقٍ عليك" value={fmt(r.debts.totalOwed)} strong color="var(--danger)" />
              <Line label="سدّدت" value={fmt(r.debts.totalPaid)} color="var(--accent)" />
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                {r.debts.items.map(d => (
                  <Line key={d.id} label={d.name + (d.settled ? ' ✓' : '')}
                    value={fmt(d.settled ? d.total : d.remaining)} muted />
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── الدخل الإضافي ── */}
        {r.extraIncome.yearTotal > 0 && (
          <section>
            <H>الدخل الإضافي</H>
            <div className="card" style={{ padding: 18 }}>
              <Line label={`هذا الشهر (${r.extraIncome.monthCount})`} value={fmt(r.extraIncome.monthTotal)} strong color="var(--accent)" />
              <Line label={`${month.slice(0, 4)} كاملة (${r.extraIncome.yearCount})`} value={fmt(r.extraIncome.yearTotal)} muted />

              {r.extraIncome.bySource.length > 0 && (
                <Fold label="حسب المصدر" count={r.extraIncome.bySource.length}>
                  {r.extraIncome.bySource.map(s2 => (
                    <Line key={s2.source} label={s2.source} value={fmt(s2.amount)} muted />
                  ))}
                </Fold>
              )}

              {r.extraIncome.items.length > 0 && (
                <Fold label="دخل هذا الشهر" count={r.extraIncome.items.length}>
                  {r.extraIncome.items.map(e => (
                    <div key={e.id} style={{ paddingBottom: 6 }}>
                      <Row title={e.source || 'دخل إضافي'} sub={e.date} value={fmt(e.amount)} color="var(--accent)" />
                      {e.split && (
                        <div style={{ fontSize: 13, color: 'var(--text2)', paddingRight: 2, lineHeight: 1.8 }}>
                          وزّعته: ديون <span className="num">{fmt(e.split.debts)}</span> ·
                          {' '}مخصَّص <span className="num">{fmt(e.split.tagged)}</span> ·
                          {' '}شخصي <span className="num">{fmt(e.split.personal)}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </Fold>
              )}
            </div>
          </section>
        )}

        {/* ── المسار ── */}
        {r.history.count > 1 && (
          <section>
            <H>مسارك عبر الشهور</H>
            <div className="card" style={{ padding: 18 }}>
              {r.history.trend && (
                <div style={{ marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 8 }}>
                    مقارنة بـ{r.history.trend.previousLabel}
                  </div>
                  <Delta label="الراتب" value={r.history.trend.salary} fmt={fmt} />
                  <Delta label="الالتزامات" value={r.history.trend.commitments} fmt={fmt} invert />
                  <Delta label="المتبقي" value={r.history.trend.remaining} fmt={fmt} />
                </div>
              )}
              <Line label={`متوسط الراتب (${r.history.count} أشهر)`} value={fmt(r.history.averageSalary)} muted />
              <Line label="متوسط المتبقي" value={fmt(r.history.averageRemaining)} muted />
              <Fold label="كل شهر بتفصيله" count={r.history.count}>
                {[...r.history.months].reverse().map(h => (
                  <Row key={h.month} title={h.label}
                    sub={`راتب ${formatAmount(h.salary)} · التزامات ${formatAmount(h.commitments)} · أهداف ${formatAmount(h.goals)}`}
                    value={fmt(h.remaining)}
                    color={h.remaining >= 0 ? 'var(--accent)' : 'var(--danger)'} />
                ))}
              </Fold>
            </div>
          </section>
        )}

        {/* ── الإعداد ── */}
        <section>
          <H>إعدادك</H>
          <div className="card" style={{ padding: 18 }}>
            <Line label="يوم نزول الراتب" value={String(r.setup.salaryDay)} unit="" muted />
            <Line label="الالتزامات المسجَّلة" value={String(r.setup.commitmentCount)} unit="" muted />
            <Line label="الأهداف" value={String(r.setup.goalCount)} unit="" muted />
            <Line label="البنوك والحسابات" value={`${r.setup.bankCount} / ${r.setup.accountCount}`} unit="" muted />
            <Line label="الديون" value={String(r.setup.debtCount)} unit="" muted />
            <Line label="الشهور المرتَّبة" value={String(r.setup.recordedMonths)} unit="" muted />
            {r.plan.confirmedAt && (
              <Line label="أُكِّدت خطة الشهر" value={r.plan.confirmedAt.slice(0, 10)} unit="" muted />
            )}
          </div>
        </section>

        {/* ── ما لا يعرفه التقرير ── */}
        <section>
          <H>ما لا يعرفه هذا التقرير</H>
          <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {r.gaps.map(g => (
              <div key={g.key}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{g.title}</div>
                <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.8 }}>{withDigits(g.detail)}</div>
              </div>
            ))}
          </div>
        </section>

        <button className="btn btn-primary" onClick={copyReport} disabled={privacyMode}
          style={{ background: copied ? 'var(--accent)' : 'var(--primary)', color: copied ? '#0D0A26' : '#fff' }}>
          {copied ? '✓ تم النسخ' : '📋 انسخ التقرير نصاً'}
        </button>
        {privacyMode && (
          <p style={{ fontSize: 13, color: 'var(--text2)', textAlign: 'center', marginTop: -14, lineHeight: 1.7 }}>
            وضع الخصوصية مفعّل — أطفئه من الرئيسية لتنسخ الأرقام.
          </p>
        )}

      </div>
    </div>
  );
}

// ── Plain-text version, for sending the report somewhere ────────────────────
function asText(r) {
  const n = v => formatAmount(v);
  const L = [];
  L.push(`تقرير راتبي — ${r.plan.label}`, '');

  L.push('الخلاصة');
  L.push(`  الراتب: ${n(r.plan.salary)}`);
  L.push(`  الالتزامات: ${n(r.plan.commitmentsTotal)}`);
  L.push(`  الأهداف: ${n(r.plan.goalsTotal)}`);
  L.push(`  ${r.plan.overAllocated ? 'العجز' : 'المتبقي'}: ${n(Math.abs(r.plan.remaining))}`);

  L.push('', `الالتزامات (${r.commitments.count})`);
  if (r.commitments.settlementKnown) {
    L.push(`  مدفوع: ${n(r.commitments.paidTotal)} · باقٍ: ${n(r.commitments.unpaidTotal)}`);
  }
  r.commitments.items.forEach(c => {
    const st = c.paid === true ? ' ✓' : c.paid === false ? ' (غير مدفوع)' : '';
    L.push(`  ${c.name}: ${n(c.amount)} — يوم ${c.dayOfMonth}${c.place ? ` · ${c.place}` : ''}${st}`);
  });
  r.commitments.pausedItems.forEach(c => L.push(`  ${c.name}: ${n(c.amount)} — موقف هذا الشهر`));

  if (r.goals.count) {
    L.push('', `الأهداف (${r.goals.count})`);
    r.goals.items.forEach(g => {
      const flag = g.completed ? ' — مكتمل' : g.behind ? ' — متأخر' : '';
      const left = g.monthsNeeded !== null && !g.completed ? ` · باقي ${g.monthsNeeded} شهر` : '';
      L.push(`  ${g.name}: ${n(g.saved)}/${n(g.target)} (${g.progress}%) · يخصم ${n(g.contribution)}${left}${flag}`);
    });
  }

  L.push('', 'وين تحط فلوسك');
  r.moneyMap.banks.forEach(b => {
    L.push(`  ${b.name}: ${n(b.total)}`);
    b.accounts.forEach(a => L.push(`    ${a.name}: ${n(a.total)}`));
    if (b.bankOnlyTotal > 0) L.push(`    بلا حساب محدد: ${n(b.bankOnlyTotal)}`);
  });
  if (r.moneyMap.purposeNoAccount > 0) L.push(`  له غرض بلا حساب: ${n(r.moneyMap.purposeNoAccount)}`);
  if (r.moneyMap.unallocated > 0) L.push(`  غير مخصص: ${n(r.moneyMap.unallocated)}`);
  if (r.moneyMap.deficit > 0) L.push(`  العجز: ${n(r.moneyMap.deficit)}`);

  if (r.debts.count) {
    L.push('', `الديون — باقٍ ${n(r.debts.totalOwed)} · سُدِّد ${n(r.debts.totalPaid)}`);
    r.debts.items.forEach(d => L.push(`  ${d.name}: ${n(d.remaining)} من ${n(d.total)} (${d.progress}%)${d.settled ? ' ✓' : ''}`));
  }

  if (r.extraIncome.yearTotal > 0) {
    L.push('', `الدخل الإضافي — الشهر ${n(r.extraIncome.monthTotal)} · السنة ${n(r.extraIncome.yearTotal)}`);
    r.extraIncome.items.forEach(e => L.push(`  ${e.date} ${e.source || ''}: ${n(e.amount)}`));
  }

  if (r.history.count > 1) {
    L.push('', 'المسار');
    [...r.history.months].reverse().forEach(h =>
      L.push(`  ${h.label}: راتب ${n(h.salary)} · التزامات ${n(h.commitments)} · أهداف ${n(h.goals)} · متبقي ${n(h.remaining)}`));
  }

  L.push('', 'ما لا يعرفه هذا التقرير:');
  r.gaps.forEach(g => L.push(`  · ${g.title} — ${g.detail}`));
  return L.join('\n');
}

// ── bits ────────────────────────────────────────────────────────────────────

// The report shows everything, which is a lot. Long lists open on demand so
// the page stays scannable without hiding anything.
function Fold({ label, count, children, open: initial = false }) {
  const [open, setOpen] = useState(initial);
  return (
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
      <button
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        style={{
          width: '100%', background: 'transparent', border: 'none', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          padding: '6px 0', fontFamily: 'Mestika, Cairo, sans-serif',
          color: 'var(--text)', fontSize: 14, fontWeight: 700,
        }}
      >
        <span>{withDigits(count != null ? `${label} (${count})` : label)}</span>
        <span aria-hidden="true" style={{
          color: 'var(--text2)', fontSize: 13,
          transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .2s',
        }}>❯</span>
      </button>
      {open && <div style={{ marginTop: 10 }}>{children}</div>}
    </div>
  );
}

function Row({ title, sub, value, unit = 'ريال', color, tags }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '8px 0' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600 }}>{withDigits(title)}</div>
        {sub && <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 3 }}>{withDigits(sub)}</div>}
        {tags?.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
            {tags.map(t => (
              <span key={t.text} style={{
                fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 6,
                background: `${t.color}22`, color: t.color,
              }}>{t.text}</span>
            ))}
          </div>
        )}
      </div>
      <div style={{ fontSize: 14, fontWeight: 700, flexShrink: 0, color: color || 'var(--text)' }}>
        <span className="num">{value}</span>
        {unit && <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text2)', marginRight: 4 }}>{unit}</span>}
      </div>
    </div>
  );
}

function H({ children }) {
  return <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, padding: '0 4px' }}>{children}</h2>;
}

function Note({ children, tone }) {
  const c = tone === 'gold' ? 'var(--gold)' : 'var(--primary)';
  return (
    <div className="card" style={{ borderColor: c, background: 'var(--card)', padding: 16 }}>
      <p style={{ fontSize: 14, lineHeight: 1.8, color: 'var(--text2)' }}>{withDigits(children)}</p>
    </div>
  );
}

function Line({ label, value, strong, muted, color, unit = 'ريال' }) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
      gap: 12, padding: '5px 0',
    }}>
      <span style={{ fontSize: muted ? 13 : 14, color: muted ? 'var(--text2)' : 'var(--text)', minWidth: 0 }}>
        {withDigits(label)}
      </span>
      <span style={{
        fontSize: strong ? 18 : 14, fontWeight: strong ? 900 : 700,
        color: color || (muted ? 'var(--text2)' : 'var(--text)'), flexShrink: 0,
      }}>
        <span className="num">{value}</span>
        {unit && <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text2)', marginRight: 4 }}>{unit}</span>}
      </span>
    </div>
  );
}

function Bar({ label, amount, pct, color, fmt }) {
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 5 }}>
        <span style={{ fontSize: 14 }}>{label}</span>
        <span style={{ fontSize: 14, fontWeight: 700, color }}>
          <span className="num">{fmt(amount)}</span>
          {pct != null && <span style={{ fontSize: 12, color: 'var(--text2)', marginRight: 6 }}>
            <span className="num">{Math.round(pct)}</span>%
          </span>}
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${Math.min(100, pct ?? 0)}%`, background: color }} />
      </div>
    </div>
  );
}

function Delta({ label, value, fmt, invert }) {
  const up = value > 0;
  const good = invert ? !up : up;
  const flat = value === 0;
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '4px 0' }}>
      <span style={{ fontSize: 14, color: 'var(--text2)' }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 700,
        color: flat ? 'var(--text2)' : good ? 'var(--accent)' : 'var(--danger)' }}>
        {/* Arrow plus sign plus colour — never colour alone. */}
        {!flat && <span aria-hidden="true">{up ? '▲ ' : '▼ '}</span>}
        <span className="num">{fmt(Math.abs(value))}</span>
        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text2)', marginRight: 4 }}>ريال</span>
      </span>
    </div>
  );
}
