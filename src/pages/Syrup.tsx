import { useState } from 'react';
import { useBack } from '../lib/back';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText } from '../lib/supabase';
import { ddmm, uuid } from '../lib/format';
import { qtyLabel } from '../lib/transfers';
import { fetchSyrup, postSyrup, reverseSyrup, syrupUse } from '../lib/syrup';
import { Header, Loading, useToast } from '../components/ui';

const localHM = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(11, 16);

/** Nấu nước đường (Tùng 09/12/2026 15:57): chi nhánh và bếp gõ số ml syrup nấu ra; app trừ đường thốt nốt, hoa nhài theo công thức. */
export default function Syrup() {
  const { outlet, bump } = useApp();
  const toast = useToast();
  const back = useBack('/');
  const [ml, setMl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; reason: string } | null>(null);
  const [ver, setVer] = useState(0);
  const [clientId, setClientId] = useState(() => uuid());
  const { data, loading } = useLoad((oid) => fetchSyrup(oid), [ver]);
  if (!outlet) return null;
  const r = data?.recipe;
  const n = Number(ml.replace(',', '.'));
  const valid = ml.trim() !== '' && Number.isFinite(n) && n > 0;

  async function save() {
    if (!valid) return setErr('Chưa lưu: gõ số ml syrup nấu ra, lớn hơn 0.');
    setBusy(true); setErr(null);
    try {
      await postSyrup(outlet!.id, n, clientId);
      toast.show(`Đã ghi ${n.toLocaleString('vi-VN')} ml nước đường. Kho đã trừ nguyên liệu.`);
      setMl(''); setClientId(uuid()); setVer((v) => v + 1); bump();
    } catch (e) { setErr(`Chưa ghi được: ${errorText(e as any)}. Kiểm tra mạng rồi bấm Lưu lần nữa.`); }
    finally { setBusy(false); }
  }
  async function doUndo() {
    if (!undo) return;
    if (!undo.reason.trim()) return setErr('Chưa hoàn tác: cần ghi lý do.');
    setBusy(true); setErr(null);
    try { await reverseSyrup(undo.id, undo.reason.trim()); toast.show('Đã hoàn tác mẻ, kho cộng lại nguyên liệu.'); setUndo(null); setVer((v) => v + 1); bump(); }
    catch (e) { setErr(`Chưa hoàn tác được: ${errorText(e as any)}.`); }
    finally { setBusy(false); }
  }

  return (
    <div className="screen">
      <Header title="Nấu nước đường" sub={outlet.name} back={back} />
      {toast.node}
      <main className="main no-nav with-bar">
        {loading && !data ? <Loading /> : !r ? (
          <p className="err">Chưa có công thức nước đường. Báo admin thêm công thức rồi mở lại.</p>
        ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 6 }}>
              <div className="row between"><span className="strong">Công thức một mẻ</span><span className="small muted">ra {qtyLabel(r.output_qty, 'ml')}</span></div>
              {r.items.map((i) => <div key={i.ingredient_id} className="row between small"><span>{i.name}</span><span className="num">{qtyLabel(i.qty, i.unit)}</span></div>)}
              {r.note && <span className="xs muted">{r.note}</span>}
            </section>
            <section className="card" style={{ display: 'grid', gap: 8 }}>
              <label className="field"><span className="small strong">Số ml syrup nấu ra</span>
                <input className="input" inputMode="decimal" placeholder="Ví dụ 1250" value={ml} onChange={(e) => { setMl(e.target.value.replace(/[^0-9.,]/g, '')); setErr(null); }} /></label>
              <div className="xs muted">Kho sẽ trừ:</div>
              {r.items.map((i) => {
                const use = valid ? syrupUse(i, n, r.output_qty) : 0;
                return (
                  <div key={i.ingredient_id} className="row between small">
                    <span>{i.name}<span className="xs muted"> · kho còn {qtyLabel(Math.round(i.on_hand * 100) / 100, i.unit)}</span></span>
                    <strong className="num" style={use > i.on_hand ? { color: 'var(--warn)' } : undefined}>{valid ? `− ${qtyLabel(use, i.unit)}` : '–'}</strong>
                  </div>
                );
              })}
              <div className="row between small"><span>Syrup trong kho</span><strong className="num">{qtyLabel(Math.round(r.on_hand), 'ml')}{valid ? ` → ${qtyLabel(Math.round(r.on_hand + n), 'ml')}` : ''}</strong></div>
              <span className="xs muted">Đo bằng bình có vạch ml. Thiếu nguyên liệu vẫn ghi được, sổ kho để âm để chủ biết.</span>
            </section>
            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 4px' }}>7 ngày gần đây</div>
              {!data!.batches.length && <span className="small muted" style={{ display: 'block', padding: '4px 0 12px' }}>Chưa có mẻ nào.</span>}
              {data!.batches.map((b) => (
                <div key={b.id} style={{ padding: '8px 0', borderTop: '1px solid var(--border)', opacity: b.status === 'reversed' ? 0.55 : 1 }}>
                  <div className="row between small"><span>{ddmm(b.date)} {localHM(b.at)} · {b.by}</span><strong className="num">{qtyLabel(b.ml, 'ml')}</strong></div>
                  {b.status === 'reversed' ? <span className="xs muted">Đã hoàn tác: "{b.reason}"</span>
                    : undo?.id === b.id ? (
                      <div className="row" style={{ gap: 8, marginTop: 6 }}>
                        <input className="input sm" style={{ flex: 1 }} placeholder="Lý do hoàn tác" value={undo.reason} onChange={(e) => setUndo({ ...undo, reason: e.target.value })} />
                        <button className="btn sm secondary" onClick={() => setUndo(null)}>Thôi</button>
                        <button className="btn sm" disabled={busy} onClick={doUndo}>Hoàn tác</button>
                      </div>
                    ) : <button type="button" className="btn quiet" style={{ paddingLeft: 0 }} onClick={() => setUndo({ id: b.id, reason: '' })}>Hoàn tác</button>}
                </div>
              ))}
            </section>
          </>
        )}
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        <button className="btn lg block" disabled={busy || !r} onClick={save}>Lưu mẻ nước đường</button>
      </div>
    </div>
  );
}
