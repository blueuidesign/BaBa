import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnToday } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { DayNav } from './KitchenReports';
import { cardDay, fetchStockCard, moveLabel } from '../lib/stockCard';

const unitTxt = (u: string) => (u === 'cai' ? 'cái' : u);
/** Thẻ kho một mặt hàng trong một ngày (thiết kế BK06): đầu ngày, phát sinh, cuối ngày, số cân và lệch, từ lúc nhận tới lúc trả, lịch sử. */
export default function StockCard() {
  const { outlet, canManage } = useApp();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const today = vnToday();
  const [date, setDate] = useState(params.get('d') && params.get('d')! <= today ? params.get('d')! : today);
  const { data, loading, error } = useLoad((oid) => fetchStockCard(oid, id, date), [id, date]);
  if (!outlet) return null;
  const u = data ? unitTxt(data.unit) : '';
  const q = (n: number, sign = true) => `${sign && n > 0 ? '+ ' : n < 0 ? '− ' : ''}${Math.abs(Math.round(n)).toLocaleString('vi-VN')} ${u}`;
  const row = (a: React.ReactNode, b: React.ReactNode, opt: { strong?: boolean; red?: boolean; sub?: React.ReactNode } = {}) => (
    <div style={{ padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
      <div className={`row between small${opt.strong ? ' strong' : ''}`}><span>{a}</span><span className="num" style={{ whiteSpace: 'nowrap', paddingLeft: 8, ...(opt.red ? { color: 'var(--danger)', fontWeight: 700 } : {}) }}>{b}</span></div>
      {opt.sub && <div className="xs muted">{opt.sub}</div>}
    </div>
  );
  const d = data ? cardDay(data) : null;
  const w = data?.weigh;
  const s = data?.since;
  return (
    <div className="screen">
      <Header title={data?.name || 'Thẻ kho'} sub={`${outlet.name} · ${ddmm(date)}${s?.lots.length ? ` · nhận ${ddmm(s.lots[s.lots.length - 1].date)}` : ''}`} back={`/kho/${id}`} />
      <main className="main no-nav">
        <DayNav date={date} today={today} onChange={setDate} />
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được thẻ kho" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data || !d ? null : (
          <>
            <section className="card">
              <div className="strong" style={{ marginBottom: 2 }}>Trong ngày {ddmm(date)}</div>
              {row('Sổ đầu ngày', q(data.start, false), { strong: true })}
              {d.before.length ? d.before.map((x) => (
                <div key={`${x.reason}${x.ref}`}>{row(moveLabel(x.reason, x.ref, x.refs), q(x.qty),
                  { sub: x.reason === 'sale_packaging' ? <Link to={`/bao-cao/don?d=${date}`} style={{ color: 'var(--ink-brand)' }}>Xem đơn trong ngày ›</Link>
                    : x.reason === 'card_return' && data.cards ? `Khách đưa ${data.cards.given}${data.cards.given > data.cards.returned ? `, ${data.cards.given - data.cards.returned} card rách, hỏng không cộng` : ''}` : undefined })}</div>
              )) : row('Không có phát sinh', '')}
              {row('Sổ cuối ngày', q(d.book, false), { strong: true })}
              {w ? (
                <>
                  {d.inBottles > 0 && row('Nằm trong chai tồn chưa bán', q(-d.inBottles))}
                  {row('Lẽ ra còn trong hộp', q(w.expected, false), { strong: true })}
                  {row(`Cân được ${timeHM(w.at)}`, q(w.net, false), { strong: true, sub: `Tổng cân ${Math.round(w.gross).toLocaleString('vi-VN')} ${u}${w.tare ? `, trừ hộp ${Math.round(w.tare).toLocaleString('vi-VN')} ${u}` : ''}` })}
                  {row('Lệch', `${q(w.diff)}${w.vnd != null && w.vnd !== 0 ? ` · ${Math.abs(w.vnd).toLocaleString('vi-VN')} đ` : ''}`,
                    { red: w.over, sub: w.reason ? `${w.by ? `${w.by}: ` : ''}${w.reason}${w.note ? ` · ${w.note}` : ''}` : w.over ? 'Vượt mức' : `Trong mức cho phép (${Math.round(w.limit)} ${u})` })}
                </>
              ) : data.group ? (
                <div className="xs muted" style={{ paddingTop: 6 }}>Đã kiểm nguyên liệu lúc {timeHM(data.group.at)}{data.group.by ? ` · ${data.group.by}` : ''}, tính chung mọi dạng của nguyên liệu này. Sổ cuối ngày là số sau khi chỉnh.{canManage && <> <Link to={`/bao-cao/doi-chieu-kho/${data.group.id}?o=${outlet.id}&d=${date}`} style={{ color: data.group.over ? 'var(--danger)' : 'var(--ink-brand)' }}>Xem lệch bao nhiêu, vì sao ›</Link></>}</div>
              ) : <span className="xs muted" style={{ display: 'block', paddingTop: 6 }}>Ngày này chưa cân lúc ghi cuối ngày. Sổ cuối ngày là số app tính.</span>}
            </section>
            {s && (
              <section className="card">
                <div className="strong" style={{ marginBottom: 2 }}>Từ lúc nhận đến lúc trả</div>
                {s.lots.map((l) => <div key={l.code}>{row(`Nhận ${ddmm(l.date)} · ${l.code}`, q(l.qty))}</div>)}
                {s.by_reason.sale_packaging ? row(`Bán từ ${ddmm(s.from)}`, q(s.by_reason.sale_packaging)) : null}
                {s.by_reason.card_return ? row('Khách trả card', q(s.by_reason.card_return)) : null}
                {s.by_reason.waste ? row('Hủy', q(s.by_reason.waste)) : null}
                {s.by_reason.count_adjust ? row('Chênh lệch khi cân', q(s.by_reason.count_adjust)) : null}
                {['transfer_adjust', 'freeze_out', 'freeze_in', 'thaw_out', 'thaw_in', 'batch_use', 'batch_in', 'purchase', 'reversal'].map((r) => (s.by_reason[r] ? <div key={r}>{row(moveLabel(r, null), q(s.by_reason[r]))}</div> : null))}
                {s.by_reason.count_reset ? row('Kiểm lại từ đầu', q(s.by_reason.count_reset)) : null}
                {s.returns.map((l) => <div key={l.code}>{row(`Trả về bếp ${ddmm(l.date)} · ${l.code}`, q(-l.qty))}</div>)}
                {row(d.inBottles > 0 ? 'Còn lại, nằm trong chai tồn' : 'Còn lại trên sổ', q(data.end, false), { strong: true })}
                <span className="xs muted">Tính từ lần nhận hàng gần nhất ({ddmm(s.from)}) tới hết ngày đang xem.</span>
              </section>
            )}
            <section className="card tight">
              <div className="strong" style={{ padding: '8px 0 4px' }}>Lịch sử</div>
              {data.history.length ? data.history.map((h, n) => (
                <div key={n} className="list-row"><span className="grow small">{timeHM(h.at)} · {h.by ? `${h.by} · ` : ''}{moveLabel(h.reason, h.ref)}</span><span className="small num">{q(h.qty)}</span></div>
              )) : <span className="small muted" style={{ display: 'block', paddingBottom: 10 }}>Ngoài bán hàng, ngày này không có dòng sổ nào.</span>}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
