import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText } from '../lib/supabase';
import { uuid } from '../lib/format';
import { fetchLabelDay, intOf, labelGap, postLabel, reverseLabel } from '../lib/label';
import { Empty, Header, Loading, useToast } from '../components/ui';

const localHM = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(11, 16);

/**
 * Dán tem vào ly, chai (Tùng 10/12/2026 08:56; 0135): nhân viên ghi số ly, số chai vừa dán tem, ghi được nhiều lần trong ngày.
 * Báo cáo so số đã dán với số đã bán hôm nay. Chỉ để báo cáo: không trừ kho, bán vẫn trừ tem như cũ (Tùng chọn).
 */
export default function Labels() {
  const { outlet } = useApp();
  const toast = useToast();
  const [cups, setCups] = useState('');
  const [bottles, setBottles] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; reason: string } | null>(null);
  const [ver, setVer] = useState(0);
  const [clientId, setClientId] = useState(() => uuid());
  const { data, loading } = useLoad((oid) => fetchLabelDay(oid), [ver]);
  if (!outlet) return null;
  if (outlet.model === 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Dán tem" sub={outlet.name} back="/" />
        <main className="main no-nav"><Empty icon="tag" title="Bếp không dán tem" text={`${outlet.name} là bếp, không bán. Dán tem ghi ở chi nhánh.`}><Link to="/co-so" className="btn secondary">Đổi cơ sở</Link></Empty></main>
      </div>
    );

  const c = intOf(cups), b = intOf(bottles);
  async function save() {
    if (c == null || b == null) return setErr('Chưa lưu: số ly, số chai là số nguyên, không âm.');
    if (c + b === 0) return setErr('Chưa lưu: nhập số ly hoặc số chai vừa dán tem.');
    setBusy(true); setErr(null);
    try {
      await postLabel(outlet!.id, c, b, clientId);
      toast.show(`Đã ghi ${c} ly, ${b} chai đã dán tem.`);
      setCups(''); setBottles(''); setClientId(uuid()); setVer((v) => v + 1);
    } catch (e) { setErr(`Chưa ghi được: ${errorText(e as any)}. Kiểm tra mạng rồi bấm Lưu lần nữa.`); }
    finally { setBusy(false); }
  }
  async function doUndo() {
    if (!undo) return;
    if (!undo.reason.trim()) return setErr('Chưa hoàn tác: cần ghi lý do, ví dụ gõ nhầm số.');
    setBusy(true); setErr(null);
    try { await reverseLabel(undo.id, undo.reason.trim()); toast.show('Đã hoàn tác lần ghi.'); setUndo(null); setVer((v) => v + 1); }
    catch (e) { setErr(`Chưa hoàn tác được: ${errorText(e as any)}.`); }
    finally { setBusy(false); }
  }
  const gc = data ? labelGap(data.cups, data.sold_cups) : null, gb = data ? labelGap(data.bottles, data.sold_bottles) : null;

  return (
    <div className="screen">
      <Header title="Dán tem" sub={outlet.name} back="/" />
      {toast.node}
      <main className="main no-nav with-bar">
        {loading && !data ? <Loading /> : (
          <>
            <section className="card" style={{ display: 'grid', gap: 8 }}>
              <span className="strong">Vừa dán tem</span>
              <div className="row" style={{ gap: 8 }}>
                <label className="field" style={{ flex: 1 }}><span className="small">Ly</span>
                  <input className="input num" inputMode="numeric" placeholder="0" value={cups} onChange={(e) => { setCups(e.target.value.replace(/[^0-9]/g, '')); setErr(null); }} /></label>
                <label className="field" style={{ flex: 1 }}><span className="small">Chai</span>
                  <input className="input num" inputMode="numeric" placeholder="0" value={bottles} onChange={(e) => { setBottles(e.target.value.replace(/[^0-9]/g, '')); setErr(null); }} /></label>
              </div>
              <span className="xs muted">Dán thêm lúc nào thì ghi thêm lúc đó, app cộng dồn trong ngày. Chỉ để báo cáo, không trừ kho: tem vẫn trừ lúc bán.</span>
            </section>
            {data && (
              <section className="card" style={{ display: 'grid', gap: 4 }}>
                <span className="strong">Hôm nay</span>
                <div className="row between small" style={{ fontWeight: 600 }}><span /><span style={{ display: 'flex', gap: 16 }}><span style={{ width: 44, textAlign: 'right' }}>Ly</span><span style={{ width: 44, textAlign: 'right' }}>Chai</span></span></div>
                <div className="row between small"><span>Đã dán tem</span><span className="num" style={{ display: 'flex', gap: 16 }}><span style={{ width: 44, textAlign: 'right' }}>{data.cups}</span><span style={{ width: 44, textAlign: 'right' }}>{data.bottles}</span></span></div>
                <div className="row between small"><span>Đã bán</span><span className="num" style={{ display: 'flex', gap: 16 }}><span style={{ width: 44, textAlign: 'right' }}>{data.sold_cups}</span><span style={{ width: 44, textAlign: 'right' }}>{data.sold_bottles}</span></span></div>
                <div className="row between small" style={{ borderTop: '1px solid var(--border)', paddingTop: 4 }}><span>Chênh</span>
                  <span className="num strong" style={{ display: 'flex', gap: 16 }}>
                    <span style={{ width: 44, textAlign: 'right', color: gc!.diff < 0 ? 'var(--warn)' : undefined }}>{gc!.diff > 0 ? '+' : ''}{gc!.diff}</span>
                    <span style={{ width: 44, textAlign: 'right', color: gb!.diff < 0 ? 'var(--warn)' : undefined }}>{gb!.diff > 0 ? '+' : ''}{gb!.diff}</span></span></div>
                <span className="xs muted">Dương là tem đang nằm trên ly, chai chưa bán. Âm là đã bán nhiều hơn số ghi dán: có thể quên ghi, hoặc dùng ly, chai dán từ hôm trước.</span>
              </section>
            )}
            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 4px' }}>Các lần ghi hôm nay</div>
              {!data?.entries.length && <span className="small muted" style={{ display: 'block', padding: '4px 0 12px' }}>Chưa ghi lần nào. Dán xong thì nhập số ly, số chai rồi bấm Lưu.</span>}
              {data?.entries.map((x) => (
                <div key={x.id} style={{ padding: '8px 0', borderTop: '1px solid var(--border)', opacity: x.reversed ? 0.55 : 1 }}>
                  <div className="row between small"><span>{localHM(x.at)} · {x.by}</span><strong className="num">{x.cups} ly · {x.bottles} chai</strong></div>
                  {x.reversed ? <span className="xs muted">Đã hoàn tác: "{x.reason}"</span>
                    : undo?.id === x.id ? (
                      <div className="row" style={{ gap: 8, marginTop: 6 }}>
                        <input className="input sm" style={{ flex: 1 }} placeholder="Lý do hoàn tác" value={undo.reason} onChange={(e) => setUndo({ ...undo, reason: e.target.value })} />
                        <button className="btn sm secondary" onClick={() => setUndo(null)}>Thôi</button>
                        <button className="btn sm" disabled={busy} onClick={doUndo}>Hoàn tác</button>
                      </div>
                    ) : <button type="button" className="btn quiet" style={{ paddingLeft: 0 }} onClick={() => setUndo({ id: x.id, reason: '' })}>Hoàn tác</button>}
                </div>
              ))}
            </section>
          </>
        )}
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        <button className="btn lg block" disabled={busy} onClick={save}>Lưu</button>
      </div>
    </div>
  );
}
