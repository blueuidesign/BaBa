import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnToday } from '../lib/format';
import { fetchCashHandovers, receivedOf, type CashHandover } from '../lib/cash';
import { fetchCashGives, type CashGive } from '../lib/cashGive';
import { fetchCashOpenRows, recordPath, type CashOpenRow } from '../lib/cashRecord';
import { Empty, Icon, Loading } from './ui';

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
 * tổng tháng theo bộ lọc, rồi từng lần nhận hoặc lấy tiền, mới nhất lên đầu.
 * 0173 (Tùng 13/12 20:35, ST01): mỗi dòng bấm mở chi tiết để xem, sửa, hủy (đổi thành chưa nhận cũng ở đó); có cả két đầu ngày;
 * nhãn đã sửa; lần đã hủy ẩn, bật "Hiện cả lần đã hủy" để xem. Bản cũ của lần đã sửa xem trong chi tiết bản mới.
 */
export default function OwnerCashHistory({ outletIds, ver }: { outletIds: string[]; ver: number }) {
  const { outlets } = useApp();
  const nav = useNavigate();
  const thisMonth = vnToday().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [only, setOnly] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const { data, loading, error } = useLoad(async () => {
    const from = `${month}-01`, to = monthEnd(month);
    const [rows, gs, opens] = await Promise.all([fetchCashHandovers(null, from, to),
      // TM14 (Tùng 11/12 09:22): lịch sử có cả các lần chủ đưa tiền cho chi nhánh
      Promise.all(outletIds.map((id) => fetchCashGives(id, from, to).catch(() => [] as CashGive[]))),
      fetchCashOpenRows(outletIds, from, to).catch(() => [] as CashOpenRow[])]);
    const gives = new Map<string, CashGive>();
    for (const g of gs.flat()) if (outletIds.includes(g.outlet_id)) gives.set(g.id, g);
    const mine = rows.filter((r) => outletIds.includes(r.outlet_id));
    // Bản cũ của lần đã sửa không hiện thành dòng riêng
    const editedH = new Set(mine.map((h) => h.edit_of).filter(Boolean));
    // 0216: lần đã hủy mà còn giữ số đếm, tiền bù vẫn là lần đã hủy, không phải lần đã sửa
    const keptH = new Set(mine.filter((h) => h.cancel_topup).map((h) => h.edit_of));
    const editedG = new Set([...gives.values()].map((g) => g.edit_of).filter(Boolean));
    return {
      hands: mine.filter((r) => r.state !== 'cancelled' && r.declared_vnd > 0),
      handsX: mine.filter((r) => r.state === 'cancelled' && r.declared_vnd > 0 && (!editedH.has(r.id) || keptH.has(r.id))),
      gives: [...gives.values()].filter((g) => g.state !== 'cancelled'),
      givesX: [...gives.values()].filter((g) => g.state === 'cancelled' && !editedG.has(g.id)),
      opens
    };
  }, [month, outletIds.join(','), ver]);
  const branches = outlets.filter((o) => outletIds.includes(o.id) && o.model !== 'KITCHEN');
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(thisMonth, -i));
  const pickO = <T extends { outlet_id: string }>(xs: T[] | undefined) => (xs || []).filter((r) => !only || r.outlet_id === only);
  const rows = pickO(data?.hands);
  const gives = pickO(data?.gives);
  const nCancelled = pickO(data?.handsX).length + pickO(data?.givesX).length;
  type Item = { k: 'h'; h: CashHandover; date: string; at: string } | { k: 'g'; g: CashGive; date: string; at: string } | { k: 'o'; o: CashOpenRow; date: string; at: string };
  const items: Item[] = [
    ...[...rows, ...(showCancelled ? pickO(data?.handsX) : [])].map((h) => ({ k: 'h' as const, h, date: h.business_date, at: h.created_at })),
    ...[...gives, ...(showCancelled ? pickO(data?.givesX) : [])].map((g) => ({ k: 'g' as const, g, date: g.business_date, at: g.created_at })),
    ...pickO(data?.opens).map((o) => ({ k: 'o' as const, o, date: o.business_date, at: o.created_at }))
  ].sort((a, b) => (a.date === b.date ? b.at.localeCompare(a.at) : b.date.localeCompare(a.date)));
  const sum = ownerMonth(rows);
  const givenSum = gives.reduce((a, g) => a + g.effective_vnd, 0);
  const tag = (t: string, bad = false) => <span className="xs strong" style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 999, background: bad ? '#fdecea' : 'var(--bg-200, #eee)', color: bad ? 'var(--danger)' : 'var(--ink-2, #555)' }}>{t}</span>;
  const rowBtn = (to: string, children: React.ReactNode, line: string | 0, key: string) => (
    <button key={key} type="button" onClick={() => nav(to)} style={{ all: 'unset', display: 'flex', alignItems: 'center', gap: 6, width: '100%', boxSizing: 'border-box', cursor: 'pointer', padding: '10px 0', borderBottom: line }}>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div><Icon name="chev" size={16} />
    </button>
  );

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
          {nCancelled > 0 && (
            <label className="row small" style={{ gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
              <span>Hiện cả lần đã hủy ({nCancelled})</span>
            </label>
          )}
          {items.length === 0 ? (
            <Empty icon="history" title="Tháng này chưa có lần nhận tiền nào" text="Đổi tháng hoặc chi nhánh ở bộ lọc phía trên để xem các lần khác." />
          ) : (
            <section className="card tight">
              {items.map((it, n) => {
                const line = n < items.length - 1 ? '1px solid var(--border)' : 0;
                if (it.k === 'o') {
                  const o = it.o;
                  return rowBtn(recordPath('open', o.id), (<>
                    <div className="row between"><span className="small strong">{ddmm(o.business_date)} · {o.outlet}{o.edit_of && tag('đã sửa')}</span><span className="num strong">{vnd(o.amount_vnd)}</span></div>
                    <span className="xs muted" style={{ display: 'block' }}>Két đầu ngày {timeHM(o.created_at)}{o.by ? ` · ${o.by}` : ''}</span>
                  </>), line, `o${o.id}`);
                }
                if (it.k === 'g') {
                  const g = it.g;
                  const x = g.state === 'cancelled';
                  return rowBtn(recordPath('give', g.id), (<>
                    <div className="row between"><span className="small strong">{ddmm(g.business_date)} · {g.outlet}{x ? tag('đã hủy', true) : g.edit_of ? tag('đã sửa') : null}</span><span className="num strong" style={x ? { textDecoration: 'line-through', color: 'var(--muted, #888)' } : undefined}>+ {vnd(x ? g.amount_vnd : g.effective_vnd)}</span></div>
                    <span className="xs" style={{ display: 'block', color: x ? undefined : g.state === 'pending' ? 'var(--warn)' : '#1d5fa8' }}>{timeHM(g.created_at)} · Chủ đưa cho chi nhánh{x ? '' : ` · ${g.state === 'pending' ? 'chờ nhân viên nhận' : g.state === 'received' ? 'đã nhận đủ' : g.state === 'short' ? `nhận thiếu ${vnd(g.amount_vnd - (g.received_vnd || 0))}` : `nhận thừa ${vnd((g.received_vnd || 0) - g.amount_vnd)}`}`}</span>
                  </>), line, `g${g.id}`);
                }
                const h = it.h;
                const x = h.state === 'cancelled';
                const r = receivedOf(h);
                const who = h.created_by_name || 'Nhân viên';
                const text = h.self_received ? `${who} (chủ) tự giao cho mình${h.in_shift ? ' giữa ca' : ''}`
                  : x ? `${who} báo giao`
                  : h.state === 'received' ? `${who} báo giao · chủ nhận đủ`
                  : h.state === 'short' || h.state === 'over' ? `${who} báo giao ${vnd(h.declared_vnd)} · chủ nhận`
                  : `${who} báo giao · chờ chủ nhận`;
                const last = [...h.events].reverse().find((e) => e.received_vnd != null);
                return rowBtn(recordPath('handover', h.id), (<>
                  <div className="row between"><span className="small strong">{ddmm(h.business_date)} · {h.outlet_name}{x ? tag('đã hủy', true) : h.edit_of ? tag('đã sửa') : null}</span><span className="num strong" style={x ? { textDecoration: 'line-through', color: 'var(--muted, #888)' } : undefined}>{vnd(x ? h.declared_vnd : r ?? h.declared_vnd)}</span></div>
                  <span className="xs muted" style={{ display: 'block', ...(r == null && !x ? { color: 'var(--warn)' } : {}) }}>{timeHM(h.created_at)} · {text}</span>
                  {!x && h.state === 'short' && <span className="xs" style={{ display: 'block', color: 'var(--danger)' }}>Thiếu {vnd(h.declared_vnd - (r || 0))}{last?.note ? ` · ghi chú: ${last.note}` : ''}</span>}
                  {!x && h.state === 'over' && <span className="xs" style={{ display: 'block', color: 'var(--danger)' }}>Thừa {vnd((r || 0) - h.declared_vnd)}{last?.note ? ` · ghi chú: ${last.note}` : ''}</span>}
                </>), line, `h${h.id}`);
              })}
            </section>
          )}
        </>
      )}
    </>
  );
}
