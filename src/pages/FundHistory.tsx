import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, vnToday, weekdayLabel } from '../lib/format';
import { cancelFundMove, dayOf, fetchFundHistory, historyDays, money, signed, type HistFilter, type HistRow } from '../lib/fund';
import { DateRange, Empty, Header, Icon, Loading, reasonDialog, useToast } from '../components/ui';
import { BRAND, col } from '../components/FundBits';
import { useFundKitchen } from './Fund';

const FILTERS: [HistFilter, string][] = [['all', 'Tất cả'], ['in', 'Tiền vào'], ['out', 'Tiền ra'], ['move', 'Chuyển'], ['count', 'Kiểm']];

/** Lịch sử quỹ (QY10): theo ngày ghi, mới nhất trên cùng, mỗi ngày kèm số quỹ cuối ngày. Mặc định 30 ngày gần đây. */
export default function FundHistoryPage() {
  const nav = useNavigate();
  const { bump } = useApp();
  const toast = useToast();
  const k = useFundKitchen();
  const today = vnToday();
  const [filter, setFilter] = useState<HistFilter>('all');
  const [pick, setPick] = useState(false);
  const [from, setFrom] = useState(vnToday(-30));
  const [to, setTo] = useState(today);
  const { data, error, loading } = useLoad(() => fetchFundHistory(k.id!, from, to), [k.id, from, to]);
  const days = data ? historyDays(data, k.nameOf, filter) : [];
  const start = data?.started_at ? dayOf(data.started_at) : null;

  async function cancel(r: HistRow) {
    const why = await reasonDialog({ title: `Hủy lần ghi "${r.title}" ${money(r.amount)}?`, text: 'Quỹ tính lại như chưa có lần ghi này. Nếu đã kiểm quỹ sau lần ghi này thì quỹ bây giờ không đổi, vì đang tính từ số đếm. Dòng này vẫn hiện trong lịch sử, ghi là đã hủy.', ok: 'Hủy lần ghi', cancel: 'Thôi', danger: true,
      reason: { label: 'Lý do hủy', placeholder: 'Vd: gõ nhầm số tiền', required: true } });
    if (!why?.trim()) return;
    const e = await cancelFundMove(r.cancelId!, why.trim());
    toast.show(e || 'Đã hủy lần ghi');
    if (!e) bump();
  }
  return (
    <div className="screen">
      <Header title="Lịch sử quỹ" sub={`Quỹ chủ cơ sở · ${pick || !start || start < from ? `${ddmm(from)} – ${ddmm(to)}` : `từ ${ddmm(start)}`}`} back={true}
        right={<button className="btn quiet" aria-expanded={pick} onClick={() => setPick(!pick)}><Icon name="calendar" size={18} />Ngày</button>} />
      <main className="main no-nav">
        {pick && <DateRange from={from} to={to} min={start || undefined} max={today} onChange={(a, b) => { setFrom(a); setTo(b); }} />}
        <div className="row" style={{ gap: 5 }}>
          {FILTERS.map(([v, t]) => <button key={v} className={`chip ${filter === v ? 'on' : ''}`} aria-pressed={filter === v} style={{ padding: '0 9px', fontSize: 13 }} onClick={() => setFilter(v)}>{t}</button>)}
        </div>
        {error && !data ? <div className="alert danger">Chưa tải được lịch sử: {error}</div> : loading && !data ? <Loading />
          : days.length === 0 ? <Empty icon="history" title="Không có dòng nào" text="Đổi khoảng ngày hoặc bấm Tất cả để xem hết." /> : days.map((d) => (
            <section key={d.day} className="card tight" style={{ paddingTop: 10 }}>
              <div className="row between small" style={{ paddingBottom: 8 }}>
                <strong>{d.day === today ? `Hôm nay ${ddmm(d.day)}` : weekdayLabel(d.day)}</strong>
                <span className="muted num">{d.day === today ? 'Bây giờ' : 'Cuối ngày'} {money(d.cash + d.bank).slice(0, -2)}</span>
              </div>
              {d.rows.map((r) => (
                <div key={r.key} className="row" style={{ gap: 10, padding: '9px 0', borderTop: '1px solid var(--border)', alignItems: 'flex-start' }}>
                  <button type="button" className="grow" disabled={!r.to} onClick={() => r.to && nav(r.to)}
                    style={{ ...col(1), border: 0, background: 'transparent', padding: 0, font: 'inherit', color: 'inherit', textAlign: 'left', minWidth: 0 }}>
                    <span className="strong" style={{ fontSize: 14 }}>{r.title}{r.to ? ' ›' : ''}</span><span className="xs muted">{r.sub}</span>
                  </button>
                  <span style={{ ...col(2), alignItems: 'flex-end' }}>
                    <span className={`num ${r.skipped ? 'muted' : 'strong'}`} style={{ whiteSpace: 'nowrap', ...(r.vnd != null && r.vnd > 0 ? BRAND : {}), ...(r.skipped ? { textDecoration: r.key.startsWith('x-') ? 'line-through' : undefined } : {}) }}>
                      {r.vnd == null ? r.amount.toLocaleString('vi-VN') : signed(r.vnd)}
                    </span>
                    {r.cancelId && <button type="button" className="xs strong" style={{ border: 0, background: 'transparent', padding: '4px 0 4px 12px', font: 'inherit', fontSize: 12, fontWeight: 700, color: 'var(--danger)', cursor: 'pointer' }} onClick={() => cancel(r)}>Hủy</button>}
                  </span>
                </div>
              ))}
            </section>
          ))}
      </main>
      {toast.node}
    </div>
  );
}
