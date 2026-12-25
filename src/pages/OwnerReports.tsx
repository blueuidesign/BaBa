import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { scopeName, useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, vnToday } from '../lib/format';
import { Empty, Header, Icon, Loading } from '../components/ui';
import { attentionIn, byDay, byItem, daysBetween, fetchAttention, fetchExpiry, fetchStockCheck, KIND_LABEL, markAttention, moneyTotals, pctOfUse, type AttentionItem, type AttentionKind } from '../lib/ownerReports';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const signed = (n: number) => `${n > 0 ? '+ ' : n < 0 ? '− ' : ''}${g(Math.abs(n))}`;
const plus = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const monthStart = (d: string) => `${d.slice(0, 8)}01`;
const monthEnd = (d: string) => { const t = new Date(`${d.slice(0, 8)}01T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() + 1); t.setUTCDate(0); return t.toISOString().slice(0, 10); };
const weekStart = (d: string) => { const t = new Date(`${d}T00:00:00Z`); const w = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - w); return t.toISOString().slice(0, 10); };

/** Thanh lùi, tiến ngày dùng chung */
function DayNav({ date, setDate, label }: { date: string; setDate: (d: string) => void; label: string }) {
  const today = vnToday();
  return (
    <div className="row between" style={{ gap: 8 }}>
      <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} onClick={() => setDate(plus(date, -1))} aria-label="Ngày trước">‹</button>
      <strong className="small">{label}</strong>
      <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} disabled={date >= today} onClick={() => setDate(plus(date, 1))} aria-label="Ngày sau">›</button>
    </div>
  );
}

const KIND_COLOR: Record<AttentionKind, string> = { tien: '#B7791F', kho: '#C0392B', cong: '#2B6CB0', anh: '#2F855A', han: '#C05621', van_de: '#6B46C1' };
/**
 * Cần xử lý (thiết kế BK02): mọi việc bất thường của một ngày ở một chỗ, nặng nhất trước. Bấm một dòng mở đúng màn chi tiết.
 * Chủ cơ sở bấm Đã xem thì việc xuống nhóm Đã xem và không còn đếm ở Trang chủ (Tùng 09/12 17:47); Bỏ đã xem để đưa lại.
 */
export function Attention() {
  const [params] = useSearchParams();
  const [date, setDate] = useState(params.get('d') || vnToday());
  const [f, setF] = useState<AttentionKind | 'all'>('all');
  const [ver, setVer] = useState(0);
  const [showSeen, setShowSeen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { outlet, chain, canManage, viewIds, outlets } = useApp();
  // Chỉ hiện việc của phạm vi đang chọn: chi nhánh, cụm của bếp, hoặc Cả chuỗi ở thanh chọn cơ sở (Tùng 09/12 16:26, 16:38).
  // Nhân viên xem danh sách của cơ sở mình, không mở chi tiết, không bấm Đã xem (Tùng 09/12 16:16).
  const { data, loading } = useLoad(() => fetchAttention(date), [date, ver]);
  const all = attentionIn(data?.items || [], viewIds, true);
  const items = all.filter((i) => !i.seen);
  const seen = all.filter((i) => i.seen);
  const shown = f === 'all' ? items : items.filter((i) => i.kind === f);
  const kinds: AttentionKind[] = ['tien', 'kho', 'cong', 'anh', 'han', 'van_de'];
  const managesOf = (oid: string) => { const o = outlets.find((x) => x.id === oid); return !!o && (o.role === 'owner' || o.role === 'admin'); };
  async function mark(i: AttentionItem, v: boolean) {
    if (!i.key) return;
    setBusy(i.key); setErr(null);
    try { await markAttention(i.outlet_id, i.key, v); setVer((x) => x + 1); }
    catch (e) { setErr(`Chưa ${v ? 'ghi Đã xem' : 'bỏ Đã xem'} được: ${(e as Error).message}. Bấm lại lần nữa.`); }
    finally { setBusy(null); }
  }
  const row = (i: AttentionItem, n: number, list: AttentionItem[]) => {
    const can = canManage && (managesOf(i.outlet_id) || outlet?.role === 'admin');
    const body = (<>
      <span className="badge" style={{ background: `${KIND_COLOR[i.kind]}1A`, color: KIND_COLOR[i.kind], flexShrink: 0, marginTop: 2 }}>{KIND_LABEL[i.kind]}</span>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span className="small strong">{i.title}</span><span className="xs muted">{i.sub}{i.seen && i.seen_by ? ` · ${i.seen_by} đã xem` : ''}</span></span>
    </>);
    const st = { gap: 10, textDecoration: 'none', color: 'inherit', alignItems: 'flex-start', flex: 1, minWidth: 0 } as const;
    return (
      <div key={i.key || n} className="row" style={{ gap: 8, padding: '10px 0', borderBottom: n < list.length - 1 ? '1px solid var(--border)' : 0, alignItems: 'center', opacity: i.seen ? 0.7 : 1 }}>
        {canManage || /^\/(giao-hang|tien-mat|nuoc-duong|kho\/het-han|kho\/viec-nho)/.test(i.link) ? <Link to={i.link} className="row" style={st}>{body}</Link> : <div className="row" style={st}>{body}</div>}
        {can && i.key && <button type="button" className="btn secondary sm" style={{ flexShrink: 0, minHeight: 36, padding: '0 10px' }} disabled={busy === i.key} onClick={() => mark(i, !i.seen)}>{i.seen ? 'Bỏ đã xem' : 'Đã xem'}</button>}
      </div>
    );
  };
  return (
    <div className="screen">
      <Header title="Cần xử lý" sub={`${scopeName(outlet, chain)} · ${ddmm(date)}`} back={canManage ? '/bao-cao' : '/'} />
      <main className="main no-nav">
        <DayNav date={date} setDate={setDate} label={date === vnToday() ? `Hôm nay ${ddmm(date)}` : ddmm(date)} />
        <div className="chips">
          <button type="button" className={`chip ${f === 'all' ? 'on' : ''}`} onClick={() => setF('all')}>Tất cả {items.length}</button>
          {kinds.map((k) => { const n = items.filter((i) => i.kind === k).length; return n ? <button key={k} type="button" className={`chip ${f === k ? 'on' : ''}`} onClick={() => setF(k)}>{KIND_LABEL[k]} {n}</button> : null; })}
        </div>
        {err && <span className="err">{err}</span>}
        {loading && !data ? <Loading /> : !items.length ? (
          <Empty icon="check" title={seen.length ? 'Đã xem hết các việc' : 'Không có việc nào bất thường'} text={seen.length ? `${seen.length} việc đã xem nằm ở nhóm Đã xem bên dưới.` : 'Két khớp, nguyên liệu trong mức, không có phiếu treo, không ai chấm vào trễ.'}>
            {canManage ? <Link to="/bao-cao-ngay" className="btn secondary">Xem báo cáo cuối ngày</Link> : <Link to="/" className="btn secondary">Về Trang chủ</Link>}
          </Empty>
        ) : (
          <section className="card tight">{shown.map((i, n) => row(i, n, shown))}</section>
        )}
        {seen.length > 0 && (
          <>
            <button type="button" className="row between card tight" style={{ border: 0, width: '100%', textAlign: 'left', cursor: 'pointer', minHeight: 48 }} onClick={() => setShowSeen((x) => !x)}>
              <span className="strong small">Đã xem {seen.length}</span><span className="small" style={{ color: 'var(--ink-brand)' }}>{showSeen ? 'Thu gọn' : 'Mở'}</span>
            </button>
            {showSeen && <section className="card tight">{seen.map((i, n) => row(i, n, seen))}</section>}
          </>
        )}
        <span className="small muted">Việc tự hết khi đã xong, ví dụ bếp nhận phiếu trả về hoặc chủ chốt khối lượng. Việc đã biết mà chưa cần làm gì thì bấm Đã xem; việc đó không còn đếm ở Trang chủ.</span>
      </main>
    </div>
  );
}

/** Đối chiếu kho (thiết kế BK04 theo ngày, BK05 cộng dồn theo tuần, tháng) của một chi nhánh. Chủ cơ sở xem. */
export function StockCheckReport() {
  const { scopeOutlets, outlet } = useApp();
  const [params] = useSearchParams();
  // Chỉ chọn được chi nhánh trong phạm vi đang chọn: chi nhánh thì chỉ nó, bếp thì các chi nhánh của cụm (Tùng 09/12 16:26)
  const managed = scopeOutlets.filter((o) => o.model !== 'KITCHEN');
  const [pick, setOid] = useState(params.get('o') || '');
  const oid = managed.some((o) => o.id === pick) ? pick : (outlet && outlet.model !== 'KITCHEN' && managed.some((o) => o.id === outlet.id) ? outlet.id : managed[0]?.id) || '';
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');
  const [date, setDate] = useState(params.get('d') || vnToday());
  const [f, setF] = useState<'all' | 'ok' | 'over'>('all');
  const from = period === 'day' ? date : period === 'week' ? weekStart(date) : monthStart(date);
  const to = period === 'day' ? date : period === 'week' ? plus(weekStart(date), 6) : monthEnd(date);
  const { data, loading, error } = useLoad(() => (oid ? fetchStockCheck(oid, from, to) : Promise.resolve(null)), [oid, from, to]);
  const name = managed.find((o) => o.id === oid)?.name || '';
  const rows = data?.rows || [];
  const tot = moneyTotals(rows);
  const items = byItem(rows);
  const days = byDay(rows);
  const maxDay = Math.max(1, ...days.map((d) => Math.abs(d.money)));
  const shownRows = rows.filter((r) => f === 'all' || (f === 'over' ? r.over : !r.over));
  const label = period === 'day' ? ddmm(date) : period === 'week' ? `Tuần ${ddmm(from)}–${ddmm(to)}` : `Tháng ${date.slice(5, 7)}/${date.slice(0, 4)}`;

  return (
    <div className="screen">
      <Header title="Đối chiếu kho" sub={`${name} · ${label}`} back="/bao-cao" />
      <main className="main no-nav">
        {managed.length > 1 && (
          <select className="input sm" value={oid} onChange={(e) => setOid(e.target.value)} aria-label="Chọn chi nhánh">
            {managed.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        <div className="seg">{(['day', 'week', 'month'] as const).map((p) => <button key={p} type="button" className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'day' ? 'Ngày' : p === 'week' ? 'Tuần' : 'Tháng'}</button>)}</div>
        <DayNav date={date} setDate={(d) => setDate(period === 'day' ? d : plus(date, (d > date ? 1 : -1) * (period === 'week' ? 7 : 30)))} label={label} />
        {!oid ? <Empty icon="scale" title="Chưa có chi nhánh để đối chiếu" text="Đối chiếu kho dành cho chủ cơ sở. Bạn chưa là chủ chi nhánh nào." />
          : loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được đối chiếu" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data ? null : !rows.length ? (
          <Empty icon="scale" title={period === 'day' ? 'Ngày này chưa có số cân' : 'Kỳ này chưa có số cân'}
            text="Số cân có khi chi nhánh dùng bếp ghi cuối ngày và cân đồ đã nấu. Chi nhánh tự nấu thì chưa cân nên không có đối chiếu.">
            <Link to="/bao-cao-ngay" className="btn secondary">Xem báo cáo cuối ngày</Link>
          </Empty>
        ) : period === 'day' ? (
          <>
            <div className="chips">
              <button type="button" className={`chip ${f === 'all' ? 'on' : ''}`} onClick={() => setF('all')}>Tất cả {rows.length}</button>
              <button type="button" className={`chip ${f === 'ok' ? 'on' : ''}`} onClick={() => setF('ok')}>Trong mức {rows.filter((r) => !r.over).length}</button>
              <button type="button" className={`chip ${f === 'over' ? 'on' : ''}`} onClick={() => setF('over')} style={{ color: 'var(--danger)' }}>Vượt mức {rows.filter((r) => r.over).length}</button>
            </div>
            <section className="card">
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, whiteSpace: 'nowrap' }}>
                <thead><tr className="muted"><th style={{ textAlign: 'left', fontWeight: 600 }}>Mặt hàng</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Lẽ ra còn</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Cân</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Lệch</th><th style={{ textAlign: 'right', fontWeight: 600 }}>%</th></tr></thead>
                <tbody>
                  {shownRows.map((r) => { const pc = pctOfUse(r.diff, r.used); const c = r.over ? { color: 'var(--danger)', fontWeight: 600 } : undefined; return (
                    <tr key={r.ingredient_id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '6px 6px 6px 0', whiteSpace: 'normal' }}>{r.cup ? <span className="strong">{r.name} <span className="xs muted">ly chia sẵn</span></span> : <Link to={`/bao-cao/doi-chieu-kho/${r.ingredient_id}?o=${oid}&d=${date}`} className="strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', display: 'inline-block', padding: '4px 0' }}>{r.name} ›</Link>}{r.baseline && <span className="xs muted" style={{ display: 'block' }}>Số khởi đầu, không tính lệch</span>}{r.reason && !r.baseline && <span className="xs muted" style={{ display: 'block' }}>{r.by}: {r.reason}</span>}</td>
                      <td className="num" style={{ textAlign: 'right', paddingLeft: 6 }}>{g(r.expected)}</td><td className="num" style={{ textAlign: 'right', paddingLeft: 6 }}>{g(r.net)}</td>
                      <td className="num" style={{ textAlign: 'right', paddingLeft: 6, ...c }}>{r.baseline ? '–' : r.diff ? `${r.diff > 0 ? '+' : '−'}${g(Math.abs(r.diff))} ${r.cup ? 'ly' : 'g'}` : r.extra ? `dư ${r.extra} ly` : '0'}</td>
                      <td className="num" style={{ textAlign: 'right', paddingLeft: 6, ...c }}>{!r.baseline && r.diff && pc != null ? `${pc.toLocaleString('vi-VN')}%` : ''}</td>
                    </tr>); })}
                </tbody>
              </table>
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Bấm tên nguyên liệu để xem vì sao lệch. % tính trên lượng dùng trong ngày. Lẽ ra còn đã trừ phần nằm trong chai tồn. Nước đường, đường thốt nốt, hoa nhài kiểm ở mỗi lần nấu nước đường nên không có dòng.</span>
            </section>
            {rows.some((r) => r.baseline) && <span className="small muted">Số khởi đầu là lần cân đầu tiên sau khi kho được đặt về 0. App lấy số cân làm tồn, từ lần kiểm sau mới so lệch.</span>}
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Tiền của phần lệch</div>
              <div className="row between small"><span>Thiếu</span><span className="num">{signed(tot.short)} đ</span></div>
              <div className="row between small"><span>Thừa</span><span className="num">{signed(tot.extra)} đ</span></div>
              <div className="row between small strong" style={{ borderTop: '1px solid var(--border)', paddingTop: 4, marginTop: 4 }}><span>Chênh lệch cả ngày</span><span className="num">{signed(tot.net)} đ</span></div>
              <span className="xs muted">Tính theo giá chuẩn hàng khô, đồ đã nấu tính 1:1. Đây là Hao hụt chênh lệch của {name}.</span>
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Đi kèm</div>
              <div className="row between small"><span>Hàng đang giao tới</span><span>{data.incoming.length ? data.incoming.map((t) => t.code).join(', ') : 'không có'}</span></div>
              <div className="row between small"><span>Trả về bếp</span><span>{data.returns.length ? data.returns.map((t) => `${g(t.grams)} g · ${t.state === 'sent' ? 'chờ bếp nhận' : t.state === 'cancelled' ? 'đã hủy' : 'bếp đã nhận'}`).join(', ') : 'không có'}</span></div>
            </section>
          </>
        ) : (
          <>
            <div className="row" style={{ gap: 10 }}>
              <section className="card" style={{ flex: 1 }}><span className="xs muted">Lệch cộng dồn</span><div className="h2 num" style={{ color: tot.net < 0 ? 'var(--danger)' : undefined }}>{signed(tot.net)} đ</div>
                <span className="xs muted">{data.cogs ? `${(Math.round(Math.abs(tot.net) / data.cogs * 1000) / 10).toLocaleString('vi-VN')}% giá vốn` : 'chưa có giá vốn'}</span></section>
              <section className="card" style={{ flex: 1 }}><span className="xs muted">Ghi cuối ngày</span><div className="h2 num">{data.end_days} / {data.sell_days}</div>
                <span className="xs muted">{data.late_end_days ? `${data.late_end_days} ngày ghi bù` : 'ngày có bán'}</span></section>
            </div>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Lệch cộng dồn theo mặt hàng</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, whiteSpace: 'nowrap' }}>
                <thead><tr className="muted"><th style={{ textAlign: 'left', fontWeight: 600 }}>Mặt hàng</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Đã dùng</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Lệch dồn</th><th style={{ textAlign: 'right', fontWeight: 600 }}>%</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Tiền</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Vượt</th></tr></thead>
                <tbody>{items.map((x) => { const pc = pctOfUse(x.diff, x.used); const bad = pc != null && pc > 5; return (
                  <tr key={x.ingredient_id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '6px 0' }}>{x.name}</td><td className="num" style={{ textAlign: 'right' }}>{x.unit === 'ly' ? '' : `${g(x.used)} g`}</td>
                    <td className="num" style={{ textAlign: 'right', color: bad ? 'var(--danger)' : undefined }}>{x.diff > 0 ? '+' : x.diff < 0 ? '−' : ''}{g(Math.abs(x.diff))} {x.unit === 'ly' ? 'ly' : 'g'}</td>
                    <td className="num" style={{ textAlign: 'right', color: bad ? 'var(--danger)' : undefined }}>{pc != null ? `${pc.toLocaleString('vi-VN')}%` : ''}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{signed(x.money)}</td><td className="num" style={{ textAlign: 'right' }}>{x.overs}</td>
                  </tr>); })}</tbody>
              </table>
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Xếp theo tiền. Sai số cân lúc thừa lúc thiếu tự bù nhau khi cộng dồn, còn hao hụt thật thì dồn lại.</span>
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 6 }}>Theo ngày</div>
              <div className="row" style={{ gap: 4, alignItems: 'flex-end', height: 70 }}>
                {days.map((d) => (
                  <button key={d.date} type="button" onClick={() => { setPeriod('day'); setDate(d.date); }} aria-label={`${ddmm(d.date)}: ${signed(d.money)} đ`}
                    style={{ flex: 1, border: 0, padding: 0, cursor: 'pointer', background: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, height: '100%', justifyContent: 'flex-end' }}>
                    <span style={{ width: '100%', maxWidth: 26, height: `${Math.max(3, Math.abs(d.money) / maxDay * 52)}px`, borderRadius: 3, background: d.over ? 'var(--danger)' : 'var(--border)' }} />
                    <span className="xs muted">{d.date.slice(8, 10)}</span>
                  </button>
                ))}
              </div>
              <span className="xs muted">Cột đỏ là ngày có dòng vượt mức. Bấm một ngày mở đối chiếu ngày đó.</span>
            </section>
            <section className="card">
              <div className="row between"><span className="strong">Vật tư</span><Link to="/kho/kiem-ke" className="small strong" style={{ color: 'var(--ink-brand)' }}>Kiểm kho ›</Link></div>
              <span className="xs muted">Vật tư không kiểm lúc ghi cuối ngày, đếm ở Kiểm kho vào cuối tháng.</span>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

/** Hạn dùng (thiết kế BK10): chi nhánh nào có đồ nấu tới hạn, quá hạn bán, đồ cấp đông cũ nhất, tỷ lệ trả về 3 lần giao gần nhất. */
export function ExpiryReport() {
  const { outlet, chain, scopeId } = useApp();
  const { data, loading } = useLoad(() => fetchExpiry(scopeId), [scopeId]);
  const today = data?.date || vnToday();
  return (
    <div className="screen">
      <Header title="Hạn dùng" sub={`${scopeName(outlet, chain)} · ${ddmm(today)}`} back="/bao-cao" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data ? null : (
          <>
            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Đồ nấu tới hạn, quá hạn bán</div>
              {data.due.map((d) => (
                <div key={d.outlet_id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small strong">{d.name} · đồ nấu {ddmm(d.cooked_on)}</span><span className="xs muted">{d.items} loại · theo sổ còn {d.cups ? `${d.cups} ly, tổng ` : ''}{g(d.grams)} g</span></span>
                  <span className="badge warn">{d.sell_until < today ? 'Quá hạn' : 'Cuối ngày'}</span>
                </div>
              ))}
              {!data.due.length && <span className="small muted" style={{ display: 'block', padding: '8px 0' }}>Không chi nhánh nào có đồ nấu hết hạn bán hôm nay.</span>}
              <span className="xs muted" style={{ display: 'block', padding: '6px 0' }}>App không tự trả về bếp. Chủ chọn bán nốt, cấp đông hoặc mang về bếp ở Tồn kho của chi nhánh, mục Hàng sắp hết hạn.</span>
            </section>
            {data.frozen.map((k) => (
              <section key={k.outlet_id} className="card">
                <div className="strong" style={{ marginBottom: 4 }}>Đồ cấp đông ở {k.name}</div>
                <div className="row between small"><span>Tổng</span><span className="num">{g(k.grams)} g</span></div>
                <div className="row between small"><span>Lô cũ nhất</span>
                  <span>{k.oldest ? <>cấp đông {ddmm(k.oldest)} · {daysBetween(k.oldest, today)} ngày {daysBetween(k.oldest, today) >= 25 && <span className="badge warn">gần 1 tháng</span>}</> : 'chưa có'}</span></div>
                <span className="xs muted">Đồ cấp đông để được khoảng một tháng (biên bản 08/12 mục 10). Quá số ngày ở Thiết lập thì app báo chủ bếp.</span>
              </section>
            ))}
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Tỷ lệ trả về · 3 lần giao gần nhất</div>
              {data.return_rates.map((o) => (
                <div key={o.outlet_id} className="row between small" style={{ padding: '3px 0' }}><span>{o.name}</span>
                  <span className="num">{o.rates.length ? o.rates.map((r) => (r.pct == null ? '–' : `${r.pct}%`)).join(' · ') : 'chưa đủ lần giao'}</span></div>
              ))}
              {!data.return_rates.length && <span className="small muted">Chưa có chi nhánh nào dùng bếp.</span>}
              <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>Trả về nhiều nghĩa là số ly ở kế hoạch đang cao hơn sức bán. Chỉnh ở Kế hoạch nấu-giao hoặc Thiết lập.</span>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

/** Lối vào các báo cáo cho chủ ở tab Báo cáo */
export function OwnerReportLinks() {
  // Báo cáo theo phạm vi đang chọn (Tùng 09/12 16:26, 16:38): chi nhánh không có báo cáo của cụm; bếp xem cả cụm; Cả chuỗi xem mọi cơ sở
  const { outlet, chain, viewIds, scopeOutlets } = useApp();
  const wide = chain || outlet?.model === 'KITCHEN';
  const hasKitchen = scopeOutlets.some((o) => o.model === 'KITCHEN');
  const { data } = useLoad(() => fetchAttention(), []);
  const n = attentionIn(data?.items || [], viewIds).length;
  const link = (to: string, icon: string, title: string, sub: string, badge?: number) => (
    <Link to={to} className="list-row card tight" style={{ textDecoration: 'none', color: 'inherit' }}>
      <span className="ico-box"><Icon name={icon} size={20} /></span>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span className="strong">{title}</span><span className="small muted">{sub}</span></span>
      {badge ? <span className="badge danger">{badge}</span> : null}
      <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
    </Link>
  );
  return (
    <>
      {link('/bao-cao/can-xu-ly', 'warn', 'Cần xử lý', 'Két lệch, nguyên liệu lệch, phiếu treo, chấm công trễ', n)}
      {link('/bao-cao/doi-chieu-kho', 'scale', 'Đối chiếu kho', 'Lẽ ra còn, cân được, lệch theo ngày, tuần, tháng')}
      {link('/bao-cao/han-dung', 'history', 'Hạn dùng', wide ? 'Đồ nấu tới hạn, cấp đông, tỷ lệ trả về' : 'Đồ nấu tới hạn, tỷ lệ trả về')}
      {wide && link('/tong-quan', 'chart', chain ? 'Tổng quan chuỗi' : 'Tổng quan cụm', chain ? 'Mọi cơ sở trong một màn: ngày, tuần, tháng' : 'Bếp và các chi nhánh của bếp: ngày, tuần, tháng')}
      {wide && link('/bao-cao/lai-lo-co-so', 'chart', 'Lãi lỗ từng cơ sở', '3 tháng gần nhất; từ khi mở, đầu tư, hoàn vốn')}
      {link('/bao-cao/hao-hut', 'trash', 'Hao hụt', 'Tặng, hủy, chênh lệch khi cân')}
      {link('/bao-cao/gia-tri-ton', 'box', 'Giá trị hàng tồn', 'Hàng đang có ở đâu, là hàng gì')}
      {hasKitchen && link('/bao-cao/bep', 'blender', 'Báo cáo bếp', 'Đồ nấu ra đã đi đâu, tỷ lệ nấu thật, chi của bếp')}
    </>
  );
}
