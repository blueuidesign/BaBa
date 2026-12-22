import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useBack } from '../lib/back';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText } from '../lib/supabase';
import { timeHM, vnToday, weekdayLabel } from '../lib/format';
import { diffText, fetchSyrupHistory, historyTotals, reverseSyrup, type CookCheck, type SyrupCook } from '../lib/syrup';
import { Empty, Header, Loading, useToast } from '../components/ui';

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
const weekStart = (d: string) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
const Row = ({ a, b, bad }: { a: string; b: string; bad?: boolean }) => (
  <div className="row between small" style={{ gap: 8 }}><span>{a}</span><span className="num" style={{ textAlign: 'right', ...(bad ? { color: 'var(--danger)', fontWeight: 700 } : {}) }}>{b}</span></div>
);
const result = (k: CookCheck) => k.baseline ? 'lấy mốc' : k.no_stock ? 'chưa ghi hàng vào' : `${diffText(k.diff, k.unit)}${k.diff !== 0 && k.used > 0 ? ` · ${Math.round((Math.abs(k.diff) / k.used) * 100)}%` : ''}`;

/** Lịch sử nước đường (thiết kế ND04): từng lần nấu, phần còn dư, nguyên liệu còn, lệch; hoàn tác có lý do. Mở từ Cần xử lý thì có ?o= và ?id=. */
export default function SyrupHistory() {
  const { outlet, outlets, bump } = useApp();
  const [params] = useSearchParams();
  const toast = useToast();
  const back = useBack('/nuoc-duong');
  const id = params.get('id');
  const oid = params.get('o') || outlet?.id || '';
  const today = vnToday();
  // Mở một lần nấu cụ thể thì xem 30 ngày gần đây để chắc chắn có lần đó
  const [range, setRange] = useState<'week' | 'month'>(id ? 'month' : 'week');
  const from = range === 'week' ? weekStart(today) : id ? new Date(Date.parse(`${today}T00:00:00Z`) - 60 * 86400000).toISOString().slice(0, 10) : `${today.slice(0, 8)}01`;
  const [ver, setVer] = useState(0);
  const { data, loading, error } = useLoad(() => fetchSyrupHistory(oid, from, today), [oid, from, ver]);
  const [undo, setUndo] = useState<{ id: string; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const hit = useRef<HTMLElement | null>(null);
  useEffect(() => { if (data && id) hit.current?.scrollIntoView({ block: 'center' }); }, [data, id]);

  async function doUndo() {
    if (!undo) return;
    if (!undo.reason.trim()) return setErr('Chưa hoàn tác: cần ghi lý do.');
    setBusy(true); setErr(null);
    try { await reverseSyrup(undo.id, undo.reason.trim()); toast.show('Đã hoàn tác. Sổ kho về như trước khi ghi lần nấu này.'); setUndo(null); setVer((v) => v + 1); bump(); }
    catch (e) { setErr(`Chưa hoàn tác được: ${errorText(e as Error)}.`); }
    finally { setBusy(false); }
  }
  const t = data ? historyTotals(data) : null;
  const cook = (c: SyrupCook) => (
    <section key={c.id} ref={c.id === id ? (el) => { hit.current = el; } : undefined} className="card" style={{ display: 'grid', gap: 5, opacity: c.status === 'reversed' ? 0.6 : 1, border: c.id === id ? '1.5px solid var(--brand)' : undefined }}>
      <div className="row between"><span className="strong">{weekdayLabel(c.date)} · {timeHM(c.at)}</span><strong className="num">nấu {f1(c.ml)} ml</strong></div>
      <span className="xs muted">{c.by} ghi{c.planned_ml ? ` · dự tính ${f1(c.planned_ml)} ml` : ''}{!c.checks.length ? ' · ghi kiểu cũ, không có số kiểm' : ''}</span>
      {c.checks.map((k) => <Row key={k.name} a={k.syrup ? `Còn dư từ trước ${f1(k.net)} ml` : `${k.name} còn ${f1(k.net)} ${k.unit}`} b={result(k)} bad={k.over} />)}
      {c.checks.filter((k) => k.over).map((k) => <span key={k.name} className="xs muted">{k.syrup ? 'Nước đường' : k.name} lẽ ra còn {f1(k.expected)} {k.unit}, đã dùng {f1(k.used)} {k.unit} theo công thức{k.syrup && !data?.kitchen && c.cups != null ? ` (${c.cups} ly, chai)` : ''} từ lần kiểm trước.</span>)}
      {c.note && <span className="small">Ghi chú: {c.note}</span>}
      {c.status === 'reversed' ? <span className="xs muted">Đã hoàn tác: "{c.reason}"</span>
        : undo?.id === c.id ? (
          <div style={{ display: 'grid', gap: 8, marginTop: 6 }}>
            <input className="input sm" placeholder="Lý do hoàn tác" value={undo.reason} onChange={(e) => { setErr(null); setUndo({ ...undo, reason: e.target.value }); }} />
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}><button className="btn sm secondary" style={{ flex: 1 }} onClick={() => { setUndo(null); setErr(null); }}>Thôi</button><button className="btn sm" style={{ flex: 1 }} disabled={busy} onClick={doUndo}>Hoàn tác</button></div>
          </div>
        ) : c.can_undo && <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: '4px 0 0', justifySelf: 'start' }} onClick={() => { setErr(null); setUndo({ id: c.id, reason: '' }); }}>Hoàn tác</button>}
    </section>
  );
  return (
    <div className="screen">
      <Header title="Lịch sử nước đường" sub={outlets.find((o) => o.id === oid)?.name || outlet?.name || ''} back={back} />
      {toast.node}
      <main className="main no-nav">
        <div className="seg">
          <button type="button" className={range === 'week' ? 'on' : ''} onClick={() => setRange('week')}>Tuần này</button>
          <button type="button" className={range === 'month' ? 'on' : ''} onClick={() => setRange('month')}>{id ? '60 ngày qua' : 'Tháng này'}</button>
        </div>
        {loading && !data ? <Loading /> : !data || !t ? <p className="err">Chưa tải được: {error || 'mất kết nối'}. Kiểm tra mạng rồi mở lại.</p> : !data.cooks.length ? (
          <Empty icon="blender" title={range === 'week' ? 'Tuần này chưa nấu nước đường' : 'Chưa có lần nấu nào'} text="Lên kế hoạch nấu, nấu xong bấm Đã nấu thì lần nấu hiện ở đây."><Link to="/nuoc-duong" className="btn secondary">Lên kế hoạch nấu</Link></Empty>
        ) : (
          <>
            {t.count > 0 && (
              <section className="card" style={{ display: 'grid', gap: 5 }}>
                <span className="h2">Cộng {t.count} lần nấu</span>
                <Row a="Nấu được" b={`${f1(t.ml)} ml`} />
                <Row a={data.kitchen ? 'Đã giao chi nhánh' : 'Đã bán theo công thức'} b={`${f1(data.out_ml)} ml`} />
                {t.checked > 0 && <Row a="Lệch nước đường" b={`${diffText(t.diff, 'ml')}${t.pct != null && t.diff !== 0 ? ` · ${t.pct}%` : ''}`} />}
                {t.items.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 4, display: 'grid', gap: 5 }}>
                    <div className="row between xs muted"><span>Nguyên liệu nấu</span><span>công thức · thực dùng</span></div>
                    {t.items.map((i) => <Row key={i.name} a={i.name} b={`${f1(i.recipe)} ${i.unit} · ${f1(i.actual)} ${i.unit}`} />)}
                  </div>
                )}
              </section>
            )}
            {data.cooks.map(cook)}
          </>
        )}
      </main>
    </div>
  );
}
