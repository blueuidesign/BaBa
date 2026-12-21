import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { OrderChangesList } from './OrderChanges';
import { useApp } from '../lib/app';
import { removeFromQueue } from '../lib/queue';
import { errorText } from '../lib/supabase';
import { dateVN, timeHM, vnd, vnToday, weekdayLabel } from '../lib/format';
import { fetchHistory, groupHistory, HistoryRow, ICON, inTab, isChanged, OLD_LOC, STATUS_TEXT, tabsFor, viewLink, ViewRow } from '../lib/history';
import { Empty, Header, Icon, Loading, Nav } from '../components/ui';

const STEP = 7; // mỗi lần tải 7 ngày

/** Danh sách lần tải gần nhất và vị trí cuộn, để quay lại từ chi tiết không phải tải, không mất chỗ */
let cache: { key: string; rows: HistoryRow[]; scroll: number } | null = null;

/** Chi tiết dòng giữ lại để màn chi tiết hiện ngay, không phải tải lại */
export const rowState = (r: ViewRow | HistoryRow) => ({ row: r });

export default function History() {
  const { outlet, queue, dataVersion, canManage } = useApp();
  // Lịch sử bản ghi chỉ dành cho chủ cơ sở và admin (Tùng 17/11, 11/12 11:19)
  const [sp, setSp] = useSearchParams();
  // Bộ lọc và số ngày đã tải nằm trên địa chỉ (?loc=, ?n=) để mở chi tiết rồi quay lại vẫn giữ (Tùng 21/12/2026 10:43).
  // ?loc= mở sẵn một tab, ?sub= lọc phụ (Kho: nhập, hủy, kiểm…; Đơn: sửa-huy). Địa chỉ cũ đổi sang tab mới (OLD_LOC).
  const tabs = tabsFor(outlet?.model === 'KITCHEN');
  const rawLoc = sp.get('loc') || 'all';
  const [locKey, oldSub] = OLD_LOC[rawLoc] || [rawLoc];
  const tab = tabs.find((t) => t.key === locKey) || tabs[0];
  const sub = sp.get('sub') || oldSub || null;
  const setTab = (k: string, sb?: string | null) => setSp((p) => {
    const n = new URLSearchParams(p);
    if (k === 'all') n.delete('loc'); else n.set('loc', k);
    if (sb) n.set('sub', sb); else n.delete('sub');
    return n;
  }, { replace: true });
  const filter = tab.key === 'order' && sub === 'sua-huy' ? 'changes' : tab.key;
  const days = Math.min(63, Math.max(STEP, Number(sp.get('n')) || STEP));
  const setDays = (n: number) => setSp((p) => { const x = new URLSearchParams(p); if (n === STEP) x.delete('n'); else x.set('n', String(n)); return x; }, { replace: true });
  const cacheKey = `${outlet?.id}|${days}`;
  // Giữ danh sách vừa tải để quay lại từ chi tiết hiện ngay, đúng chỗ đang cuộn
  const [rows, setRows] = useState<HistoryRow[] | null>(() => (cache?.key === cacheKey ? cache.rows : null));
  const [err, setErr] = useState<string | null>(null);
  const [showReversed, setShowReversed] = useState(false);

  useEffect(() => {
    if (!outlet || !canManage) return;
    let live = true;
    setErr(null);
    fetchHistory(outlet.id, vnToday(-(days - 1)), vnToday())
      .then((r) => { if (!live) return; cache = { key: `${outlet.id}|${days}`, rows: r, scroll: cache?.scroll ?? 0 }; setRows(r); })
      .catch((e) => live && setErr(`Chưa tải được lịch sử: ${errorText(e)}. Kiểm tra mạng rồi mở lại.`));
    return () => { live = false; };
  }, [outlet?.id, days, dataVersion, canManage]);
  // Đổi cơ sở: tải lại từ 7 ngày gần nhất (lần đầu mở màn thì giữ số ngày trên địa chỉ)
  const firstOutlet = useRef(outlet?.id);
  useEffect(() => {
    if (firstOutlet.current === outlet?.id) return;
    firstOutlet.current = outlet?.id;
    setRows(null);
    if (days !== STEP) setDays(STEP);
  }, [outlet?.id]);
  // Quay lại từ chi tiết: cuộn về chỗ cũ khi danh sách đã có
  useLayoutEffect(() => {
    if (rows && cache?.key === cacheKey && cache.scroll) { window.scrollTo(0, cache.scroll); cache.scroll = 0; }
  }, [rows === null]);
  const remember = () => { if (cache) cache.scroll = window.scrollY; };

  if (!outlet) return null;
  const rejected = queue.filter((q) => q.rejected && q.outletId === outlet.id);
  // Đơn đã hoàn tác (đơn gốc và bản đảo) ẩn mặc định trong Tất cả; bộ lọc Đã sửa, hủy luôn hiện
  const isReversedOrder = (r: ViewRow) => r.kind === 'order' && (r.status === 'reversed' || r.status === 'reversal');
  const shown = groupHistory(rows || []).filter((r) => inTab(r, tab, sub));
  const hiddenCount = filter === 'changed' ? 0 : shown.filter(isReversedOrder).length;
  const byDay = new Map<string, ViewRow[]>();
  shown.filter((r) => filter === 'changed' || showReversed || !isReversedOrder(r)).forEach((r) => byDay.set(r.date, [...(byDay.get(r.date) || []), r]));

  const rejectedCard = rejected.length > 0 && (
          <section className="card">
            <div className="h2" style={{ color: 'var(--danger)' }}>Chưa gửi được</div>
            {rejected.map((q) => (
              <div key={q.id} className="list-row">
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="strong">{q.summary}</span>
                  <span className="xs muted">{dateVN(q.createdAt)} {timeHM(q.createdAt)} · {q.lastError}</span>
                </span>
                <button className="btn quiet" onClick={() => removeFromQueue(q.id)}>Bỏ</button>
              </div>
            ))}
          </section>
  );
  // Nhân viên không xem lịch sử bản ghi (Tùng 17/11); chỉ thấy các bản ghi trên máy này bị máy chủ từ chối, để không mất đơn
  if (!canManage)
    return (
      <div className="screen">
        <Header title="Bản ghi chưa gửi được" back="/tai-khoan" sub={outlet.name} />
        <main className="main">
          {rejectedCard || <Empty icon="history" title="Không có bản ghi nào bị kẹt" text="Lịch sử bản ghi chỉ chủ cơ sở xem được." />}
        </main>
        <Nav />
      </div>
    );

  return (
    <div className="screen">
      <Header title="Lịch sử" back="/tai-khoan" sub={`Mọi bản ghi của ${outlet.name}`} />
      <main className="main">
        <div className="chips">
          {tabs.map((t) => (
            <button key={t.key} className={`chip ${tab.key === t.key ? 'on' : ''}`} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        {/* Lọc phụ: Kho chia theo loại phiếu; Đơn có thêm lịch sử sửa, hủy đơn */}
        {(tab.sub || tab.key === 'order') && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: -4 }}>
            {[{ key: '', label: tab.key === 'order' ? 'Mọi đơn' : 'Tất cả' }, ...(tab.key === 'order' ? [{ key: 'sua-huy', label: 'Lịch sử sửa, hủy đơn' }] : tab.sub || [])].map((x) => (
              <button key={x.key} type="button" className="small strong" onClick={() => setTab(tab.key, x.key || null)}
                style={{ border: 0, borderRadius: 99, padding: '5px 12px', cursor: 'pointer', background: (sub || '') === x.key ? 'var(--bg-brand-soft)' : 'transparent', color: (sub || '') === x.key ? 'var(--ink-brand)' : 'var(--ink-muted)' }}>
                {x.label}
              </button>
            ))}
          </div>
        )}

        {filter === 'changes' ? (
          <OrderChangesList />
        ) : (
        <>
        {hiddenCount > 0 || showReversed ? (
          <label className="row small" style={{ cursor: 'pointer' }}>
            <input type="checkbox" checked={showReversed} onChange={(e) => setShowReversed(e.target.checked)} style={{ width: 20, height: 20 }} />
            <span>Hiện cả đơn đã hoàn tác{hiddenCount ? ` (${hiddenCount})` : ''}</span>
          </label>
        ) : null}

        {rejectedCard}

        {err && <p className="err">{err}</p>}
        {!rows ? (
          !err && <Loading />
        ) : byDay.size === 0 ? (
          <Empty icon="history" title={`Không có bản ghi nào trong ${days} ngày gần đây`} text="Bấm Xem thêm để xem các ngày trước." />
        ) : (
          [...byDay.entries()].map(([d, items]) => (
            <section key={d} className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>{d === vnToday() ? 'Hôm nay' : weekdayLabel(d)}</div>
              {items.map((r) => {
                const changed = isChanged(r);
                return (
                  <Link key={`${r.kind}-${r.id}`} to={viewLink(r)} state={rowState(r)} onClick={remember} className="list-row" style={{ alignItems: 'flex-start', textDecoration: 'none', color: 'inherit', opacity: changed && r.status !== 'reversal' ? 0.6 : 1 }}>
                    <span className={`ico-box ${r.status === 'reversal' ? 'warn' : ''}`}>
                      <Icon name={r.status === 'reversal' ? 'undo' : ICON[r.kind] || 'history'} size={20} sw={2} />
                    </span>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="row between" style={{ gap: 8 }}>
                        <span className="strong">{r.title}</span>
                        {r.amount != null && <strong className="num small">{vnd(r.amount)}</strong>}
                      </span>
                      {r.detail && <span className="small muted">{r.detail}</span>}
                      <span className="xs muted">
                        {r.at ? timeHM(r.at) : ''} · {r.by || '—'}
                        {STATUS_TEXT[r.status] && <strong style={{ color: 'var(--warn)' }}> · {STATUS_TEXT[r.status]}</strong>}
                        {r.warn && <strong style={{ color: 'var(--warn)' }}> · {r.warn}</strong>}
                      </span>
                    </span>
                    <Icon name="chev" size={18} />
                  </Link>
                );
              })}
            </section>
          ))
        )}
        {rows && days < 63 && (
          <button className="btn secondary block" onClick={() => setDays(Math.min(63, days + STEP))}>
            Xem thêm 7 ngày trước
          </button>
        )}
        <p className="xs muted" style={{ textAlign: 'center' }}>Bản ghi không xóa được. Bấm một dòng để xem đầy đủ, sửa hoặc hủy; bản cũ vẫn còn trong lịch sử. Ghi đầu ngày, Chụp ảnh, Chấm công cuối ngày gom một dòng mỗi ngày như thẻ Hôm nay.</p>
        </>
        )}
      </main>
      <Nav />
    </div>
  );
}
