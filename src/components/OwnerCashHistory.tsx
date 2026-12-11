import { useState } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnToday } from '../lib/format';
import { fetchCashHandovers, receivedOf, type CashHandover } from '../lib/cash';
import { Empty, Loading } from './ui';

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };

/** Tổng tháng ở TM12: nhân viên giao mà chủ đã nhận, chủ tự lấy khỏi két, thiếu khi nhận; tổng chủ đã cầm về = hai khoản đầu. */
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
    const rows = await fetchCashHandovers(null, `${month}-01`, monthEnd(month));
    return rows.filter((r) => outletIds.includes(r.outlet_id) && r.state !== 'cancelled' && r.declared_vnd > 0);
  }, [month, outletIds.join(','), ver]);
  const branches = outlets.filter((o) => outletIds.includes(o.id) && o.model !== 'KITCHEN');
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(thisMonth, -i));
  const rows = (data || []).filter((r) => !only || r.outlet_id === only)
    .sort((a, b) => (a.business_date === b.business_date ? b.created_at.localeCompare(a.created_at) : b.business_date.localeCompare(a.business_date)));
  const sum = ownerMonth(rows);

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
            <div className="row between small" style={{ padding: '3px 0' }}><span>Chủ tự lấy khỏi két</span><span className="num">{vnd(sum.self)}</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Thiếu khi nhận</span><span className="num" style={sum.short ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>{vnd(sum.short)}</span></div>
            <div className="row between" style={{ padding: '6px 0 0', marginTop: 4, borderTop: '1px solid var(--border)' }}><span className="strong">Tổng chủ đã cầm về</span><span className="num strong">{vnd(sum.total)}</span></div>
          </section>
          {rows.length === 0 ? (
            <Empty icon="history" title="Tháng này chưa có lần nhận tiền nào" text="Đổi tháng hoặc chi nhánh ở bộ lọc phía trên để xem các lần khác." />
          ) : (
            <section className="card tight">
              {rows.map((h, n) => {
                const r = receivedOf(h);
                const who = h.created_by_name || 'Nhân viên';
                const text = h.self_received ? 'Chủ lấy khỏi két'
                  : h.state === 'received' ? `${who} báo giao · chủ nhận đủ`
                  : h.state === 'short' || h.state === 'over' ? `${who} báo giao ${vnd(h.declared_vnd)} · chủ nhận`
                  : `${who} báo giao · chờ chủ nhận`;
                const last = [...h.events].reverse().find((e) => e.received_vnd != null);
                return (
                  <div key={h.id} style={{ padding: '10px 0', borderBottom: n < rows.length - 1 ? '1px solid var(--border)' : 0 }}>
                    <button type="button" onClick={() => setOpen(open === h.id ? null : h.id)} style={{ all: 'unset', display: 'block', width: '100%', cursor: 'pointer' }} aria-expanded={open === h.id}>
                      <div className="row between"><span className="small strong">{ddmm(h.business_date)} · {h.outlet_name}</span><span className="num strong">{vnd(r ?? h.declared_vnd)}</span></div>
                      <span className="xs muted" style={{ display: 'block', ...(r == null ? { color: 'var(--warn)' } : {}) }}>{text}</span>
                      {h.state === 'short' && <span className="xs" style={{ display: 'block', color: 'var(--danger)' }}>Thiếu {vnd(h.declared_vnd - (r || 0))}{last?.note ? ` · ghi chú: ${last.note}` : ''}</span>}
                      {h.state === 'over' && <span className="xs" style={{ display: 'block', color: 'var(--danger)' }}>Thừa {vnd((r || 0) - h.declared_vnd)}{last?.note ? ` · ghi chú: ${last.note}` : ''}</span>}
                    </button>
                    {open === h.id && (
                      <div style={{ marginTop: 6 }}>
                        <span className="xs muted" style={{ display: 'block' }}>{timeHM(h.created_at)} · {h.self_received ? 'chủ lấy' : `${who} báo giao`} {vnd(h.declared_vnd)}, trong két {vnd(h.box_vnd)}, để lại {vnd(h.keep_vnd)}</span>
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
