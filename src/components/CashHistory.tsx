import { useState } from 'react';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Empty, Loading } from './ui';
import { fetchCashGives, GIVE_STATE, type CashGive } from '../lib/cashGive';
import { cashMonth, dayHasShort, fetchCashHandovers, fetchCashOpens, latestOpens, openShort, type CashHandover } from '../lib/cash';

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };

/** Lịch sử tiền mặt theo tháng (thiết kế TM07): tổng tháng, lọc theo cơ sở và ngày có thiếu, mỗi ngày gồm két đầu ngày và các lần bàn giao. */
export default function CashHistory({ outletIds, ver, renderHandover }: { outletIds: string[]; ver: number; renderHandover: (h: CashHandover) => React.ReactNode }) {
  const [month, setMonth] = useState(vnToday().slice(0, 7));
  const [only, setOnly] = useState<string | null>(null);
  const [shortOnly, setShortOnly] = useState(false);
  const { data, loading, error } = useLoad(async () => {
    const from = `${month}-01`, to = monthEnd(month);
    const [rows, opens, gl] = await Promise.all([fetchCashHandovers(null, from, to), fetchCashOpens(from, to),
      Promise.all(outletIds.map((id) => fetchCashGives(id, from, to).catch(() => [] as CashGive[])))]);
    // Chủ giao tiền mặt (0148, Tùng 10/12 20:53): gộp, bỏ trùng khi chọn bếp (bếp trả cả phiếu của chi nhánh)
    const gives = [...new Map(gl.flat().filter((g) => outletIds.includes(g.outlet_id)).map((g) => [g.id, g])).values()];
    // Chỉ các cơ sở trong phạm vi đang chọn (Tùng 09/12 16:26)
    return { rows: rows.filter((r) => outletIds.includes(r.outlet_id) && !r.cancel_topup && (r.state !== 'cancelled' || r.events.length > 1)), opens: opens.filter((o) => outletIds.includes(o.outlet_id)), gives };
  }, [month, outletIds.join(','), ver]);
  const thisMonth = vnToday().slice(0, 7);
  const rows = (data?.rows || []).filter((r) => !only || r.outlet_id === only);
  const gives = (data?.gives || []).filter((g) => !only || g.outlet_id === only);
  const openMap = latestOpens((data?.opens || []).filter((o) => !only || o.outlet_id === only));
  const outlets = [...new Map([...(data?.rows || []).map((r) => [r.outlet_id, r.outlet_name] as const), ...(data?.gives || []).map((g) => [g.outlet_id, g.outlet] as const)]).entries()];
  const nameOf = new Map(outlets);
  // Gom theo ngày rồi theo cơ sở; ngày chỉ có két đầu ngày (chưa báo giao) vẫn hiện
  const keys = new Set<string>([...rows.map((r) => `${r.business_date}|${r.outlet_id}`), ...gives.map((g) => `${g.business_date}|${g.outlet_id}`), ...[...openMap.keys()].map((k) => k.split('|').reverse().join('|'))]);
  const days = [...new Set([...keys].map((k) => k.split('|')[0]))].sort().reverse()
    .map((d) => ({ d, items: [...keys].filter((k) => k.startsWith(`${d}|`)).map((k) => k.split('|')[1])
      .map((oid) => ({ oid, hs: rows.filter((r) => r.business_date === d && r.outlet_id === oid), open: openMap.get(`${oid}|${d}`), gs: gives.filter((g) => g.business_date === d && g.outlet_id === oid) }))
      .filter((x) => !shortOnly || dayHasShort(x.hs, x.open)) }))
    .filter((x) => x.items.length);
  const sum = cashMonth(rows, [...openMap.values()]);
  const given = gives.filter((g) => g.state !== 'cancelled');
  const givenVnd = given.reduce((a, g) => a + g.effective_vnd, 0);
  return (
    <>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="chip" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <span className="chip on">Tháng {month.slice(5, 7)}/{month.slice(0, 4)}</span>
        <button type="button" className="chip" aria-label="Tháng sau" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>
      {outlets.length > 1 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className={`chip ${!only ? 'on' : ''}`} onClick={() => setOnly(null)}>Tất cả</button>
          {outlets.map(([id, name]) => <button key={id} type="button" className={`chip ${only === id ? 'on' : ''}`} onClick={() => setOnly(id)}>{name}</button>)}
        </div>
      )}
      <div className="row"><button type="button" className={`chip ${shortOnly ? 'on' : ''}`} onClick={() => setShortOnly(!shortOnly)}>Chỉ ngày có thiếu</button></div>
      {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được lịch sử tiền mặt" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : (
        <>
          <section className="card">
            <div className="row between small" style={{ padding: '3px 0' }}><span>Chủ đã nhận</span><span className="num strong">{vnd(sum.received)}</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Chủ đã giao · {given.length} lần</span><span className="num strong">{vnd(givenVnd)}</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Chủ nhận về sau khi trừ tiền đã giao</span><span className="num">{vnd(sum.received - givenVnd)}</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Thiếu khi bàn giao · {sum.shortCount} lần</span><span className="num" style={sum.shortVnd ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>{sum.shortVnd ? `− ${vnd(sum.shortVnd)}` : '0'}</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Két đầu ngày không đủ</span><span className="num" style={sum.boxShort ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>{sum.boxShort} lần</span></div>
            <div className="row between small" style={{ padding: '3px 0' }}><span>Chờ nhận</span><span className="num">{vnd(sum.waiting)}</span></div>
          </section>
          {days.length === 0 ? (
            <Empty icon="history" title={shortOnly ? 'Tháng này không có ngày nào thiếu' : 'Tháng này chưa có lần giao tiền nào'} text={shortOnly ? 'Bỏ chọn "Chỉ ngày có thiếu" để xem mọi ngày.' : 'Mỗi lần báo giao, nhận tiền hay đổi trạng thái đều được ghi lại ở đây.'} />
          ) : days.map(({ d, items }) => (
            <div key={d} style={{ display: 'grid', gap: 8 }}>
              <span className="small strong muted" style={{ paddingTop: 4 }}>{weekdayLabel(d)}</span>
              {items.map(({ oid, hs, open, gs }) => (
                <div key={oid} style={{ display: 'grid', gap: 6 }}>
                  {open && (
                    <section className="card tight" style={{ padding: '10px 14px' }}>
                      <div className="row between"><span className="strong">{nameOf.get(oid) || hs[0]?.outlet_name || 'Cơ sở'} · {ddmm(d)}</span>
                        <span className="small" style={openShort(open) ? { color: 'var(--danger)', fontWeight: 700 } : { color: 'var(--ink-brand)' }}>{openShort(open) ? `Két thiếu ${vnd(open.expected_vnd! - open.amount_vnd)}` : 'Két đủ'}</span></div>
                      <span className="xs muted" style={{ display: 'block' }}>{timeHM(open.created_at)} · xác nhận két có {vnd(open.amount_vnd)}{open.expected_vnd != null && openShort(open) ? `, lẽ ra ${vnd(open.expected_vnd)}` : ''}{open.note ? ` · "${open.note}"` : ''}</span>
                    </section>
                  )}
                  {gs.map((g) => (
                    <section key={g.id} className="card tight" style={{ padding: '10px 14px' }}>
                      <div className="row between"><span className="strong">{g.outlet} · Chủ giao tiền mặt</span><span className="num strong">{vnd(g.amount_vnd)}</span></div>
                      <span className="xs muted" style={{ display: 'block' }}>{timeHM(g.created_at)} · {g.by || 'Chủ'}{g.note ? ` · ${g.note}` : ''} · <b style={{ color: g.state === 'short' || g.state === 'over' ? 'var(--danger)' : g.state === 'pending' ? 'var(--warn)' : undefined }}>{GIVE_STATE[g.state]}{g.received_vnd != null && g.received_vnd !== g.amount_vnd ? ` ${vnd(g.received_vnd)}` : ''}</b>{g.reason ? ` · lý do: ${g.reason}` : ''}</span>
                    </section>
                  ))}
                  {hs.map((h) => <div key={h.id}>{renderHandover(h)}</div>)}
                </div>
              ))}
            </div>
          ))}
          <span className="xs muted">Mỗi lần bấm là một dòng mới, có giờ và tên người. Không dòng nào bị sửa hay xóa. Bấm "Đổi thành chưa nhận" ở lần nhận gần nhất để đổi trạng thái.</span>
        </>
      )}
    </>
  );
}
