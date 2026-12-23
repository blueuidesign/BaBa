import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { Empty, Header, Icon, Loading, useToast } from '../components/ui';
import { MiniStep } from '../components/WeighParts';
import { col, line, linkBtn, muted, Sec } from '../components/TransferBody';
import { supabase } from '../lib/supabase';
import { ACTION_LABEL, DUE_COLOR, dueOf, dueText, fetchDueStock, fetchItemLots, fetchStockTasks, returnLink, rpcStock, taskTitle, type DueItem, type StockTask, type TaskAction } from '../lib/dueStock';

/**
 * Hàng tươi sắp hết hạn (Tùng 23/12/2026 15:30, 16:39; thiết kế PG14–PG16; 0206).
 * Chủ chọn cách xử lý từng loại rồi gửi; nhân viên làm xong, xác nhận thì kho mới đổi (R4).
 */
const errMsg = (e: unknown) => ((e as Error).message || 'lỗi không rõ').replace(/\.$/, '');
const f1 = (n: number) => `${n < 0 ? '− ' : ''}${(Math.round(Math.abs(n) * 10) / 10).toLocaleString('vi-VN')}`;
const Fail = ({ error, reload }: { error: string | null; reload: () => void }) => <section className="card"><span className="strong">Chưa tải được</span><span className="small muted">{error}. Kiểm tra mạng rồi thử lại.</span><button type="button" className="btn secondary" onClick={reload}>Thử lại</button></section>;
/** Bếp nào nhận hàng trả: chi nhánh chưa gắn bếp thì không trả được */
const hasKitchen = (o: { kitchen_id?: string | null } | null) => !!o?.kitchen_id;

const ACTIONS: TaskAction[] = ['sell', 'freeze', 'return'];
const HINT: Record<TaskAction, (d: DueItem) => string> = {
  sell: () => 'Nhắc nhân viên bán loại này trước. Kho không đổi.',
  freeze: (d) => (d.product_id ? 'Giữ ở chi nhánh, thành ly cấp đông.' : 'Giữ ở chi nhánh, chuyển sang phần cấp đông.'),
  return: () => 'Nhân viên lập phiếu trả, bếp nhận rồi cất đông.'
};

/** Chủ chọn cách xử lý (PG15) */
export function StockDue() {
  const { outlet, canManage } = useApp();
  const nav = useNavigate();
  const today = vnToday();
  const [pick, setPick] = useState<Record<string, TaskAction>>({});
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId] = useState(() => uuid());
  const { data, loading, error, reload } = useLoad((oid) => fetchDueStock(oid), []);
  if (!outlet) return null;
  const key = (d: DueItem) => `${d.item_id}|${d.cooked_on || ''}`;
  const n = Object.keys(pick).length;
  async function send() {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      await rpcStock('fn_post_stock_tasks', { outlet_id: outlet!.id, client_id: clientId, note, items: (data || []).filter((d) => pick[key(d)]).map((d) => ({ item_id: d.item_id, action: pick[key(d)], qty: d.qty, cooked_on: d.cooked_on })) });
      nav('/kho/viec-nho', { replace: true });
    } catch (e) { setErr(`Chưa gửi được: ${errMsg(e)}. Bấm Gửi lại.`); setBusy(false); }
  }
  return (
    <div className="screen fit">
      <Header title="Hàng sắp hết hạn" sub={`${outlet.name} · ${ddmm(today)}`} back={true} />
      <main className="main no-nav">
        {!data ? (loading ? <Loading /> : <Fail error={error} reload={reload} />) : !data.length ? (
          <Empty icon="check" title="Không có hàng nào sắp hết hạn" text="Ly và hàng sẵn dùng của chi nhánh đều còn hạn."><Link to="/kho" className="btn">Xem Tồn kho</Link></Empty>
        ) : (
          <>
            <span className="small muted">{canManage ? 'Chọn cách xử lý từng loại. Nhân viên làm xong và bấm xác nhận thì kho mới đổi.' : 'Chủ cơ sở chọn cách xử lý từng loại. Bạn vẫn cất đông hoặc trả về bếp được khi bấm vào một loại.'}</span>
            {data.map((d) => { const k = key(d), on = pick[k]; return (
              <section key={k} className="card" style={{ gap: 10 }}>
                <Link to={`/kho/con/${d.item_id}`} className="row between" style={{ textDecoration: 'none', color: 'inherit', gap: 8 }}>
                  <span style={col}><span className="strong">{d.name}</span><span className="xs" style={{ color: DUE_COLOR[dueOf(d.sell_until, today)], fontWeight: 600 }}>{dueText(d.sell_until, today)}</span>
                    <span className="xs muted">{[d.code, d.cooked_on ? `làm ${ddmm(d.cooked_on)}` : ''].filter(Boolean).join(' · ')}{d.asked ? ' · đã nhờ nhân viên' : ''}</span></span>
                  <strong className="num" style={{ whiteSpace: 'nowrap' }}>{f1(d.qty)} {d.unit}</strong></Link>
                {canManage && <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.15fr', gap: 6 }}>{ACTIONS.map((a) => (
                    <button key={a} type="button" aria-pressed={on === a} disabled={a === 'return' && !hasKitchen(outlet)} onClick={() => { setErr(null); setPick((p) => { const x = { ...p }; if (x[k] === a) delete x[k]; else x[k] = a; return x; }); }}
                      style={{ minHeight: 42, padding: '0 4px', borderRadius: 'var(--radius-md)', fontFamily: 'inherit', fontSize: 13, whiteSpace: 'nowrap', cursor: 'pointer', fontWeight: on === a ? 700 : 500, background: 'var(--bg-100)', border: on === a ? '2px solid var(--brand)' : '1.5px solid var(--border)', color: on === a ? 'var(--ink-brand)' : 'var(--ink)' }}>{ACTION_LABEL[a]}</button>))}</div>
                  {on && <span className="xs muted">{HINT[on](d)}</span>}
                </>}
              </section>); })}
            {canManage && <input className="input sm" placeholder="Nhắn thêm (không bắt buộc)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}
          </>
        )}
      </main>
      {canManage && !!data?.length && (
        <div className="bar">{err && <span className="err">{err}</span>}
          <div className="bar-row"><div className="bar-total"><span className="strong small">{n ? `${n} việc` : 'Chưa chọn việc nào'}</span><span className="label">nhân viên ở quầy nhận</span></div>
            <button type="button" className="btn lg" disabled={!n || busy} onClick={send}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu'}</button></div></div>
      )}
    </div>
  );
}

function TaskCard({ t, canManage, done }: { t: StockTask; canManage: boolean; done: (msg: string) => void }) {
  const most = Math.max(0, Math.floor(t.on_hand));
  const [n, setN] = useState(() => String(t.product_id ? Math.min(t.qty, most) : Math.round(t.qty)));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => PromiseLike<unknown>, msg: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { await f(); done(msg); } catch (e) { setErr(`Chưa lưu được: ${errMsg(e)}.`); } finally { setBusy(false); }
  };
  const finish = (qty: number | null, msg: string) => run(() => rpcStock('fn_finish_stock_task', { task_id: t.id, qty }), msg);
  const v = Number(n.replace(',', '.') || 0);
  return (
    <section className="card" style={{ gap: 10 }}>
      <span style={col}><span className="strong">{taskTitle(t)}</span><span className="xs muted">{t.by} nhờ lúc {timeHM(t.at)} {ddmm(t.at.slice(0, 10))}{t.cooked_on ? ` · phần làm ngày ${ddmm(t.cooked_on)}` : ''}</span>{t.note && <span className="small">"{t.note}"</span>}</span>
      {t.action === 'freeze' && <>
        <div className="row between" style={{ minHeight: 44, gap: 8 }}><span className="small">{t.product_id ? 'Số ly đã cất đông' : 'Số gam đã cất đông'}</span>
          {t.product_id ? <MiniStep v={v} set={(x) => setN(String(x))} /> : <input className="input sm num" inputMode="decimal" aria-label="Số gam đã cất đông" value={n} onChange={(e) => setN(e.target.value.replace(/[^0-9.,]/g, ''))} style={{ width: 100, textAlign: 'right' }} />}</div>
        <button type="button" className="btn lg" disabled={busy || Number.isNaN(v)} onClick={() => finish(v, v ? 'Đã chuyển sang cấp đông' : 'Đã ghi: không còn để cất đông')}>{v ? 'Đã cấp đông' : 'Không còn để cất đông'}</button></>}
      {t.action === 'sell' && <button type="button" className="btn secondary lg" disabled={busy} onClick={() => finish(null, 'Đã ghi')}>Đã biết, sẽ bán trước</button>}
      {t.action === 'return' && <>
        <Link to={returnLink({ item_id: t.item_id, cooked_on: t.cooked_on, qty: Math.min(t.qty, most) || t.qty, task_id: t.id })} className="btn secondary lg">Lập phiếu trả về bếp</Link>
        <button type="button" className="small" style={{ ...linkBtn, minHeight: 40 }} disabled={busy} onClick={() => finish(0, 'Đã ghi: không còn để trả')}>Không còn để trả</button></>}
      {canManage && <button type="button" className="small" style={{ ...linkBtn, minHeight: 36, color: 'var(--ink-muted)' }} disabled={busy} onClick={() => run(async () => { const { error } = await supabase.rpc('fn_cancel_stock_task', { p_id: t.id }); if (error) throw error; }, 'Đã rút yêu cầu')}>Rút yêu cầu này</button>}
      {err && <span className="err">{err}</span>}
    </section>
  );
}

/** Việc chủ nhờ làm (PG16) */
export function StockTasks() {
  const { outlet, canManage } = useApp();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad((oid) => fetchStockTasks(oid), []);
  if (!outlet) return null;
  const open = (data || []).filter((t) => t.status === 'open'), done = (data || []).filter((t) => t.status === 'done');
  return (
    <div className="screen fit">
      <Header title="Việc chủ nhờ làm" sub={`${outlet.name} · ${ddmm(vnToday())}`} back="/" />
      <main className="main no-nav">
        {!data ? (loading ? <Loading /> : <Fail error={error} reload={reload} />) : (
          <>
            {open.length > 0 ? <span className="small muted">Làm xong việc nào thì bấm việc đó. Lúc đó kho mới đổi.</span>
              : <Empty icon="check" title="Không còn việc nào" text={canManage ? 'Nhờ nhân viên xử lý hàng sắp hết hạn ở màn Hàng sắp hết hạn.' : 'Chủ cơ sở nhờ việc mới thì hiện ở đây và ở Trang chủ.'}><Link to={canManage ? '/kho/het-han' : '/'} className="btn secondary">{canManage ? 'Xem hàng sắp hết hạn' : 'Về Trang chủ'}</Link></Empty>}
            {open.map((t) => <TaskCard key={t.id} t={t} canManage={canManage} done={(m) => { toast.show(m); reload(); }} />)}
            {open.some((t) => t.action !== 'sell') && <span className="xs muted">Bán mất rồi thì ghi đúng số còn lại. Số ít hơn chủ sẽ thấy.</span>}
            {done.length > 0 && <Sec t="Đã làm">{done.map((t) => { const less = t.action !== 'sell' && t.done_qty != null && t.done_qty < t.qty; const body = <span className="grow" style={col}><span className="small">{taskTitle(t)}</span><span className="xs muted">{t.done_by}{t.done_at ? ` · ${timeHM(t.done_at)} ${ddmm(t.done_at.slice(0, 10))}` : ''}</span>{less && <span className="xs" style={{ color: 'var(--warn)' }}>Làm thật {f1(t.done_qty!)} {t.unit}</span>}</span>;
              const st = { minHeight: 46, borderTop: line, gap: 8, padding: '5px 0', color: 'inherit', textDecoration: 'none' } as const;
              return t.transfer_id ? <Link key={t.id} to={`/giao-hang/${t.transfer_id}`} className="row" style={st}>{body}<Icon name="chev" size={16} style={muted} /></Link> : <div key={t.id} className="row" style={st}>{body}</div>; })}</Sec>}
          </>
        )}
      </main>
      {toast.node}
    </div>
  );
}

const Li = ({ a, n, b, to, strong }: { a: string; n?: string; b: string; to?: string; strong?: boolean }) => {
  const st = { minHeight: 42, borderTop: line, gap: 8, padding: '4px 0', color: 'inherit', textDecoration: 'none' } as const;
  const body = <><span className={`grow${strong ? ' strong' : ''}`}>{a}{n && <span className="small muted"> {n}</span>}</span><strong className="num" style={{ whiteSpace: 'nowrap' }}>{b}</strong></>;
  return to ? <Link to={to} className="row" style={st}>{body}</Link> : <div className="row" style={st}>{body}</div>;
};

/** Một món ly hoặc một loại sẵn dùng: còn của ngày giao nào, vì sao ra số này (PG14) */
export function StockItemLots() {
  const { outlet, canManage } = useApp();
  const { id = '' } = useParams();
  const toast = useToast();
  const today = vnToday();
  const { data: d, loading, error, reload } = useLoad((oid) => fetchItemLots(oid, id), [id]);
  const [ask, setAsk] = useState(false);
  const [n, setN] = useState('');
  const [undo, setUndo] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId, setClientId] = useState(() => uuid());
  if (!outlet) return null;
  const u = d?.unit || '', q = (v: number) => `${f1(v)} ${u}`;
  const run = async (f: () => PromiseLike<unknown>, msg: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { await f(); toast.show(msg); setAsk(false); setUndo(null); setWhy(''); setClientId(uuid()); reload(); } catch (e) { setErr(`Chưa lưu được: ${errMsg(e)}.`); } finally { setBusy(false); }
  };
  const v = Number(n.replace(',', '.') || 0);
  const m = d?.moves, got = (d?.in || []).reduce((a, x) => a + x.qty, 0);
  // Phần không nằm trong các dòng dưới: chốt số khác phiếu, chai đang tồn, phần cấp đông nằm chung sổ
  const rest = d && m ? Math.round((d.qty - (m.opening + got - m.sold - m.wasted + m.counted + m.frozen - m.returned)) * 10) / 10 : 0;
  const canAct = !!d && !d.frozen && d.qty >= 1;
  const soon = d?.lots.find((l) => ['over', 'today', 'soon'].includes(dueOf(l.sell_until, today)));
  const firstQty = Math.floor(Math.min(soon ? soon.qty : d?.qty || 0, d?.qty || 0));
  return (
    <div className="screen fit">
      <Header title={d?.name || 'Còn của ngày giao nào'} sub={d ? `${d.product_id ? (d.frozen ? 'Ly cấp đông' : 'Ly chia sẵn') : d.label || 'Sẵn dùng'} · ${outlet.name} · ${ddmm(today)}` : outlet.name} back={true} />
      <main className="main no-nav">
        {!d || !m ? (loading ? <Loading /> : <Fail error={error} reload={reload} />) : (
          <>
            <Sec t={`Còn ${q(d.qty)}`} s={d.frozen ? 'Cấp đông' : d.lots.length ? 'Theo ngày giao' : undefined}>
              {d.frozen ? <span className="small muted">{d.qty > 0 && d.frozen_since ? `Cất đông từ ${ddmm(d.frozen_since)}, nên dùng trước ${ddmm(new Date(Date.parse(`${d.frozen_since}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10))}.` : 'Chi nhánh không còn phần cấp đông nào.'}</span>
                : d.lots.map((l, i) => { const k = dueOf(l.sell_until, today); return (
                  <div key={i} className="row between small" style={{ gap: 8, padding: '6px 0', borderTop: i ? line : 0 }}><span className="grow muted">{l.received_on ? `Giao ${ddmm(l.received_on)}${l.cooked_on ? `, làm ${ddmm(l.cooked_on)}` : ''}` : l.cooked_on ? `Làm ${ddmm(l.cooked_on)}` : 'Không rõ ngày giao'}</span>
                    <span style={{ whiteSpace: 'nowrap', color: DUE_COLOR[k], fontWeight: k === 'ok' || k === 'none' ? 400 : 600 }}>{dueText(l.sell_until, today)}</span><strong className="num" style={{ minWidth: 52, textAlign: 'right', whiteSpace: 'nowrap' }}>{q(l.qty)}</strong></div>); })}
              {!d.frozen && !d.lots.length && <span className="small muted">Chi nhánh đang hết loại này theo sổ.</span>}
            </Sec>
            <Sec t="Vì sao ra số này" s={d.frozen ? `Từ ${ddmm(d.since)}` : 'Giao trước thì bán trước'}>
              {Math.abs(m.opening) >= 0.05 && <Li a={`Có sẵn trước ${ddmm(d.since)}`} b={q(m.opening)} />}
              {d.in.map((x) => <Li key={x.id} a={`Giao ${ddmm(x.date)}`} n={x.code} b={q(x.qty)} to={`/giao-hang/${x.id}`} />)}
              {m.sold !== 0 && <Li a={`Đã bán từ ${ddmm(d.since)}`} n={m.orders ? `${m.orders} đơn` : undefined} b={q(-m.sold)} />}
              {m.wasted !== 0 && <Li a="Hủy" b={q(-m.wasted)} />}
              {m.frozen !== 0 && <Li a={m.frozen < 0 ? 'Cất đông' : d.frozen ? 'Cất đông vào' : 'Rã đông'} b={q(m.frozen)} />}
              {m.returned !== 0 && <Li a="Trả về bếp" b={q(-m.returned)} />}
              {m.counted !== 0 && <Li a="Chỉnh theo số đếm, số cân" b={`${m.counted > 0 ? '+ ' : ''}${q(m.counted)}`} />}
              {Math.abs(rest) >= 0.5 && <Li a={d.product_id ? 'Chai sữa còn tồn, chủ chốt số khác phiếu' : 'Phần cấp đông, chai sữa còn tồn, chủ chốt số khác phiếu'} b={`${rest > 0 ? '+ ' : ''}${q(rest)}`} />}
              <Li a="Còn lại" b={q(d.qty)} strong />
            </Sec>
            {!d.frozen && <span className="xs muted">{d.product_id ? 'Ly hủy hoặc đếm thiếu cũng trừ vào đợt giao cũ nhất. Ly đếm dư không rõ ngày thì ghi riêng một dòng.' : 'Phần bán, hủy hoặc cân thiếu trừ vào đợt giao cũ nhất trước.'}</span>}
            {d.freezes.length > 0 && <Sec t="Cất đông hôm nay">{d.freezes.map((x) => <div key={x.id} className="row between small" style={{ minHeight: 42, borderTop: line, gap: 8 }}><span className="grow">{timeHM(x.at)} · {x.by} · <b className="num">{q(x.qty)}</b></span><button type="button" style={linkBtn} onClick={() => { setErr(null); setUndo(x.id); }}>Hoàn tác</button></div>)}</Sec>}
            {canManage && canAct && <Link to="/kho/het-han" className="btn secondary block" style={{ textDecoration: 'none' }}>Nhờ nhân viên xử lý hàng sắp hết hạn</Link>}
            {!d.product_id && <Link to={`/kho/${d.item_id}`} className="small strong" style={{ color: 'var(--ink-brand)', textAlign: 'center', padding: 8 }}>Xem sổ kho của loại này ›</Link>}
          </>
        )}
      </main>
      {canAct && (
        <div className="bar"><div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setErr(null); setN(String(firstQty)); setAsk(true); }}>Cấp đông</button>
          {hasKitchen(outlet) && <Link to={returnLink({ item_id: d!.item_id, cooked_on: soon?.cooked_on, qty: firstQty })} className="btn lg" style={{ flex: 1 }}>Mang về bếp</Link>}</div></div>
      )}
      {ask && d && <>
        <div className="sheet-back" onClick={() => setAsk(false)} />
        <div className="sheet" role="dialog" aria-label="Cấp đông">
          <strong style={{ fontSize: 17 }}>Cấp đông {d.name}</strong>
          <span className="small muted">Chuyển từ sẵn dùng sang cấp đông ở chi nhánh. Đợt giao cũ nhất trừ trước.</span>
          <div className="row between" style={{ minHeight: 48 }}><span className="strong">Số đã cất đông</span>{d.product_id ? <MiniStep v={v} set={(x) => setN(String(Math.min(x, Math.floor(d.qty))))} /> : <input className="input sm num" inputMode="decimal" aria-label="Số gam cất đông" value={n} onChange={(e) => setN(e.target.value.replace(/[^0-9.,]/g, ''))} style={{ width: 110, textAlign: 'right' }} />}</div>
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}><button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => setAsk(false)}>Thôi</button>
            <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy || !(v > 0)} onClick={() => run(() => rpcStock('fn_post_freeze', { outlet_id: outlet.id, item_id: d.item_id, qty: v, client_id: clientId }), `Đã chuyển ${q(v)} sang cấp đông`)}>{busy ? 'Đang lưu…' : 'Đã cấp đông'}</button></div>
        </div></>}
      {undo && <>
        <div className="sheet-back" onClick={() => setUndo(null)} />
        <div className="sheet" role="dialog" aria-label="Hoàn tác cất đông">
          <strong style={{ fontSize: 17 }}>Hoàn tác lần cất đông này?</strong><span className="small muted">Số này quay lại phần sẵn dùng.</span>
          <input className="input" placeholder="Lý do (bắt buộc)" value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} />
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}><button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => setUndo(null)}>Thôi</button>
            <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy || !why.trim()} onClick={() => run(async () => { const r = await supabase.rpc('fn_reverse_freeze', { p_id: undo, p_reason: why.trim() }); if (r.error) throw r.error; }, 'Đã hoàn tác')}>Hoàn tác</button></div>
        </div></>}
      {toast.node}
    </div>
  );
}
