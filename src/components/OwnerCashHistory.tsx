import { useState } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnToday } from '../lib/format';
import { fetchCashHandovers, receivedOf, type CashHandover } from '../lib/cash';
import { fetchCashGives, type CashGive } from '../lib/cashGive';
import { Empty, Loading } from './ui';

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };

/** Tổng tháng ở TM12, TM14: nhân viên giao mà chủ đã nhận, chủ tự giao cho mình, thiếu khi nhận; tổng chủ đã cầm về = hai khoản đầu. */
export function ownerMonth(rows: CashHandover[]) {
  let staff = 0, self = 0, short = 0;
  for (const h of rows) {
    const r = receivedOf(h);
    if (r == null) continue;
    if (h.self_received) self += r; else staff += r;
    if (h.state === 'short') short += h.declared_vnd - r;
  }
  return { staff, self, short, total: staff + self };
}

/**
 * Tab Lịch sử ở màn Tiền mặt của chủ (thiết kế TM12; Tùng 11/12 08:59): lọc theo chi nhánh và theo tháng,
 * tổng tháng theo bộ lọc, rồi từng lần nhận hoặc lấy tiền, mới nhất lên đầu. Bấm một dòng để xem các lần bấm và đổi thành chưa nhận.
 */
export default function OwnerCashHistory({ outletIds, ver, onUnreceive, busy }: { outletIds: string[]; ver: number; onUnreceive: (h: CashHandover) => void; busy: boolean }) {
  const { outlets } = useApp();
  const thisMonth = vnToday().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [only, setOnly] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const { data, loading, error } = useLoad(async () => {
    const from = `${month}-01`, to = monthEnd(month);
    const [rows, gs] = await Promise.all([fetchCashHandovers(null, from, to),
      // TM14 (Tùng 11/12 09:22): lịch sử có cả các lần chủ đưa tiền cho chi nhánh
      Promise.all(outletIds.map((id) => fetchCashGives(id, from, to).catch(() => [] as CashGive[])))]);
    const gives = new Map<string, CashGive>();
    for (const g of gs.flat()) if (outletIds.includes(g.outlet_id) && g.state !== 'cancelled') gives.set(g.id, g);
    return { hands: rows.filter((r) => outletIds.includes(r.outlet_id) && r.state !== 'cancelled' && r.declared_vnd > 0), gives: [...gives.values()] };
  }, [month, outletIds.join(','), ver]);
  const branches = outlets.filter((o) => outletIds.includes(o.id) && o.model !== 'KITCHEN');
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(thisMonth, -i));
  const rows = (data?.hands || []).filter((r) => !only || r.outlet_id === only);
  const gives = (data?.gives || []).filter((g) => !only || g.outlet_id === only);
  type Item = { k: 'h'; h: CashHandover; date: string; at: string } | { k: 'g'; g: CashGive; date: string; at: string };
  const items: Item[] = [...rows.map((h) => ({ k: 'h' as const, h, date: h.business_date, at: h.created_at })), ...gives.map((g) => ({ k: 'g' as const, g, date: g.business_date, at: g.created_at }))]
    .sort((a, b) => (a.date === b.date ? b.at.localeCompare(a.at) : b.date.localeCompare(a.date)));
  const sum = ownerMonth(rows);
  const givenSum = gives.reduce((a, g) => a + g.effective_vnd, 0);

  return (
    <>
      <div className="row" style={{ gap: 8 }}>
        <label className="field" style={{ flex: 1 }}>
          <span className="xs muted">Chi nhánh</span>
          <select className="input sm" value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Lọc theo chi nhánh">
            <option value="">Tất cả</option>
            {branches.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span className="xs muted">Tháng</span>
          <select className="input sm" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Lọc theo tháng">
            {months.map((m) => <option key={m} value={m}>{m.slice(5, 7)}/{m.slice(0, 4)}</option>)}
          </select>
        </label>
      </div>
      {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được lịch sử tiền mặt" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : (
        <>
          <section className="card">
            <div className="row between small" style={{ padding: '3px 0' }}><span>Nhân viên giao, chủ đã nhận</span><span className="num">{vnd(sum.staff)}</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Chủ tự giao cho mình</span><span className="num">{vnd(sum.self)}</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Thiếu khi nhận</span><span className="num" style={sum.short ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>{vnd(sum.short)}</span></div>
            <div className="row between" style={{ padding: '6px 0 0', marginTop: 4, borderTop: '1px solid var(--border)' }}><span className="strong">Tổng chủ đã cầm về</span><span className="num strong">{vnd(sum.total)}</span></div>
            {gives.length > 0 && (
              <div style={{ paddingTop: 8, marginTop: 6, borderTop: '1px solid var(--border)' }}>
                <div className="row between small"><span>Chủ đưa cho chi nhánh · {gives.length} lần</span><span className="num">{vnd(givenSum)}</span></div>
                <span className="xs muted">Dòng này đứng riêng, không trừ vào tổng chủ đã cầm về.</span>
              </div>
            )}
          </section>
          {items.length === 0 ? (
            <Empty icon="history" title="Tháng này chưa có lần nhận tiền nào" text="Đổi tháng hoặc chi nhánh ở bộ lọc phía trên để xem các lần khác." />
          ) : (
            <section className="card tight">
              {items.map((it, n) => {
                const line = n < items.length - 1 ? '1px solid var(--border)' : 0;
                if (it.k === 'g') {
                  const g = it.g;
                  return (
                    <div key={g.id} style={{ padding: '10px 0', borderBottom: line }}>
                      <div className="row between"><span className="small strong">{ddmm(g.business_date)} · {g.outlet}</span><span className="num strong">+ {vnd(g.effective_vnd)}</span></div>
                      <span className="xs" style={{ display: 'block', color: g.state === 'pending' ? 'var(--warn)' : '#1d5fa8' }}>{timeHM(g.created_at)} · Chủ đưa cho chi nhánh · {g.state === 'pending' ? 'chờ nhân viên nhận' : g.state === 'received' ? 'đã nhận đủ' : g.state === 'short' ? `nhận thiếu ${vnd(g.amount_vnd - (g.received_vnd || 0))}` : `nhận thừa ${vnd((g.received_vnd || 0) - g.amount_vnd)}`}</span>
                    </div>
                  );
                }
                const h = it.h;
                const r = receivedOf(h);
                const who = h.created_by_name || 'Nhân viên';
                const text = h.self_received ? `${who} (chủ) tự giao cho mình${h.in_shift ? ' giữa ca' : ''}`
                  : h.state === 'received' ? `${who} báo giao · chủ nhận đủ`
                  : h.state === 'short' || h.state === 'over' ? `${who} báo giao ${vnd(h.declared_vnd)} · chủ nhận`
                  : `${who} báo giao · chờ chủ nhận`;
                // 0155: Bàn giao hiện số đưa, số chủ đưa lại
                const last = [...h.events].reverse().find((e) => e.received_vnd != null);
                return (
                  <div key={h.id} style={{ padding: '10px 0', borderBottom: line }}>
                    <button type="button" onClick={() => setOpen(open === h.id ? null : h.id)} style={{ all: 'unset', display: 'block', width: '100%', cursor: 'pointer' }} aria-expanded={open === h.id}>
                      <div className="row between"><span className="small strong">{ddmm(h.business_date)} · {h.outlet_name}</span><span className="num strong">{vnd(r ?? h.declared_vnd)}</span></div>
                      <span className="xs muted" style={{ display: 'block', ...(r == null ? { color: 'var(--warn)' } : {}) }}>{text}</span>
                      {h.state === 'short' && <span className="xs" style={{ display: 'block', color: 'var(--danger)' }}>Thiếu {vnd(h.declared_vnd - (r || 0))}{last?.note ? ` · ghi chú: ${last.note}` : ''}</span>}
                      {h.state === 'over' && <span className="xs" style={{ display: 'block', color: 'var(--danger)' }}>Thừa {vnd((r || 0) - h.declared_vnd)}{last?.note ? ` · ghi chú: ${last.note}` : ''}</span>}
                    </button>
                    {open === h.id && (
                      <div style={{ marginTop: 6 }}>
                        <span className="xs muted" style={{ display: 'block' }}>{timeHM(h.created_at)} · {h.self_received ? 'chủ tự giao' : `${who} báo giao`} {vnd(h.declared_vnd)}{h.handback ? ` · bàn giao: đưa chủ ${vnd(h.box_vnd)}, chủ đưa lại ${vnd(h.keep_vnd)}` : h.in_shift ? ` giữa ca${h.recorded_late ? ', ghi lúc kiểm tiền' : ''}` : `, trong két ${vnd(h.box_vnd)}, để lại ${vnd(h.keep_vnd)}`}</span>
                        {h.events.map((e) => (
                          <span key={e.id} className="xs muted" style={{ display: 'block' }}>{ddmm(e.created_at.slice(0, 10))} {timeHM(e.created_at)} · {e.by_name || 'Chủ'} · {e.kind === 'received' ? `nhận ${vnd(e.received_vnd)}` : e.kind === 'short' || e.kind === 'over' ? `nhận ${vnd(e.received_vnd)}` : e.kind === 'unreceived' ? 'đổi thành chưa nhận' : 'hủy'}{e.note ? ` · "${e.note}"` : ''}</span>
                        ))}
                        {h.can_manage && !h.self_received && ['received', 'short', 'over'].includes(h.state) && (
                          <button type="button" className="chip" style={{ marginTop: 6 }} disabled={busy} onClick={() => onUnreceive(h)}>Đổi thành chưa nhận</button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </>
  );
}
