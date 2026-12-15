import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText } from '../lib/supabase';
import { ddmm, timeHM, uuid, vnToday, weekdayLabel } from '../lib/format';
import { dayNav } from '../lib/recall';
import { DayNavBar, RecallLink } from './RecallDays';
import { editLabel, fetchLabelDetail, LabelDetail } from '../lib/history';
import { ReasonPick } from './HistoryDetail';
import { fetchLabelDay, intOf, labelGap, postLabel, reverseLabel } from '../lib/label';
import { Empty, Header, Icon, Loading, useToast } from '../components/ui';

const localHM = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(11, 16);

/**
 * Dán tem vào ly, chai (Tùng 10/12/2026 08:56; 0135): nhân viên ghi số ly, số chai vừa dán tem, ghi được nhiều lần trong ngày.
 * Báo cáo so số đã dán với số đã bán hôm nay. Chỉ để báo cáo: không trừ kho, bán vẫn trừ tem như cũ (Tùng chọn).
 */
export default function Labels() {
  const [sp] = useSearchParams();
  const editId = sp.get('sua');
  if (editId) return <LabelEdit id={editId} />;
  // Ngày cũ chỉ xem (Tùng 15/12 11:36, X5; DT03)
  const d = sp.get('d');
  if (d && d < vnToday()) return <LabelDayView date={d} />;
  return <LabelsNew />;
}

function LabelsNew() {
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
      <Header title="Dán tem" sub={`${outlet.name} · Hôm nay, ${weekdayLabel(vnToday())}`} back="/" />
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
            <section className="card tight"><RecallLink to="/dan-tem/ngay" /></section>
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

/**
 * Dán tem ở chế độ sửa (LS03, LS04; Tùng 11/12 11:19, 14:34): mở từ Lịch sử bản ghi, chỉ chủ cơ sở.
 * Cơ sở, ngày giữ như bản cũ. Bước 1 sửa số; bước 2 xem lại cũ → mới và chọn lý do; lưu = hủy bản cũ + ghi bản mới (fn_edit_label).
 */
function LabelEdit({ id }: { id: string }) {
  const { outlet, canManage, bump } = useApp();
  const nav = useNavigate();
  const [d, setD] = useState<LabelDetail | null>(null);
  const [cups, setCups] = useState('');
  const [bottles, setBottles] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [reason, setReason] = useState('');
  const [dayTotal, setDayTotal] = useState<{ cups: number; bottles: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId] = useState(() => uuid());
  useEffect(() => {
    fetchLabelDetail(id).then((x) => {
      setD(x); setCups(String(x.cups)); setBottles(String(x.bottles));
      fetchLabelDay(x.outlet_id, x.date).then((t) => setDayTotal({ cups: t.cups, bottles: t.bottles })).catch(() => {});
    }).catch((e) => setErr(`Chưa tải được lần ghi: ${errorText(e)}.`));
  }, [id]);
  const back = `/lich-su/label/${id}`;
  if (!outlet) return null;
  if (!canManage)
    return (
      <div className="screen"><Header title="Sửa dán tem" back="/" />
        <main className="main no-nav"><Empty icon="tag" title="Chỉ chủ cơ sở sửa được" text="Ghi nhầm thì báo chủ cơ sở sửa ở Lịch sử bản ghi." /></main></div>
    );
  const c = intOf(cups), b = intOf(bottles);
  const blocked = d && (d.reversal || d.outlet_id !== outlet.id);
  function next() {
    if (c == null || b == null) return setErr('Số ly, số chai là số nguyên, không âm.');
    if (c + b === 0) return setErr('Số mới đều bằng 0. Muốn bỏ lần ghi này thì quay lại bấm Hủy bản ghi.');
    if (d && c === d.cups && b === d.bottles) return setErr('Số mới giống số cũ, chưa có gì để sửa.');
    setErr(null); setStep(2);
  }
  async function save() {
    if (!d || c == null || b == null) return;
    if (!reason.trim()) return setErr('Chưa lưu: cần lý do.');
    setBusy(true); setErr(null);
    try { const nid = await editLabel(d.id, c, b, reason.trim(), clientId); bump(); nav(`/lich-su/label/${nid}`, { replace: true }); }
    catch (e) { setErr(`Chưa lưu được: ${errorText(e as any)}. Kiểm tra mạng rồi bấm lại.`); }
    finally { setBusy(false); }
  }
  const row = (label: string, o: number, n: number) => (
    <div className="row between small" style={{ padding: '6px 0', borderTop: '1px solid var(--border)' }}>
      <span>{label}</span>
      <span className="num"><span className="muted" style={{ textDecoration: o !== n ? 'line-through' : undefined }}>{o}</span>{o !== n && <> → <strong>{n}</strong></>}</span>
    </div>
  );
  return (
    <div className="screen">
      <div style={{ background: '#fff6e8', padding: '10px 14px', borderBottom: '1px solid #f0c98a', fontSize: 12.5, color: '#6b3d06' }}>
        <b>Đang sửa</b>{d ? ` lần dán tem ${timeHM(d.at)} ngày ${ddmm(d.date)} · ${d.by}` : ''}. Cơ sở, ngày giữ như bản cũ.
      </div>
      <Header title={step === 1 ? 'Dán tem' : 'Xem lại thay đổi'} sub={outlet.name} back={step === 1 ? back : () => setStep(1)} />
      <main className="main no-nav with-bar">
        {!d ? (err ? <p className="err">{err}</p> : <Loading />) : blocked ? (
          <Empty icon="tag" title={d.reversal ? 'Lần ghi này đã hủy hoặc đã sửa' : 'Lần ghi này thuộc cơ sở khác'}
            text={d.reversal ? 'Mở bản mới nhất trong Lịch sử để sửa.' : 'Đổi sang đúng cơ sở rồi mở lại từ Lịch sử.'}>
            <Link to="/lich-su" className="btn secondary">Về Lịch sử</Link>
          </Empty>
        ) : step === 1 ? (
          <section className="card" style={{ display: 'grid', gap: 8 }}>
            <span className="strong">Số đã dán tem</span>
            <div className="row" style={{ gap: 8 }}>
              <label className="field" style={{ flex: 1 }}><span className="small">Ly</span>
                <input className="input num" inputMode="numeric" value={cups} onChange={(e) => { setCups(e.target.value.replace(/[^0-9]/g, '')); setErr(null); }} /></label>
              <label className="field" style={{ flex: 1 }}><span className="small">Chai</span>
                <input className="input num" inputMode="numeric" value={bottles} onChange={(e) => { setBottles(e.target.value.replace(/[^0-9]/g, '')); setErr(null); }} /></label>
            </div>
            <span className="xs muted">Số cũ: {d.cups} ly, {d.bottles} chai.</span>
          </section>
        ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 2 }}>
              <span className="strong" style={{ paddingBottom: 4 }}>Cũ → mới</span>
              {row('Số ly', d.cups, c!)}
              {row('Số chai', d.bottles, b!)}
            </section>
            {dayTotal && (
              <section className="card" style={{ display: 'grid', gap: 2 }}>
                <span className="strong" style={{ paddingBottom: 4 }}>Ảnh hưởng: tổng dán tem ngày {ddmm(d.date)} ở {outlet.name}</span>
                {row('Ly', dayTotal.cups, dayTotal.cups - d.cups + c!)}
                {row('Chai', dayTotal.bottles, dayTotal.bottles - d.bottles + b!)}
              </section>
            )}
            <section className="card"><ReasonPick value={reason} onChange={setReason} options={['Gõ nhầm số', 'Ghi trùng']} /></section>
            <p className="xs muted" style={{ textAlign: 'center' }}>Bản cũ vẫn giữ trong lịch sử. {d.by} sẽ nhận thông báo về lần sửa này.</p>
          </>
        )}
      </main>
      {d && !blocked && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary" style={{ flex: 1 }} onClick={() => (step === 1 ? nav(back) : setStep(1))}>{step === 1 ? 'Thoát' : 'Quay lại'}</button>
            {step === 1
              ? <button className="btn" style={{ flex: 1 }} onClick={next}>Tiếp: xem lại</button>
              : <button className="btn" style={{ flex: 1 }} disabled={busy || !reason.trim()} onClick={save}>Lưu thay đổi</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Dán tem một ngày cũ, chỉ xem (DT03). Chủ có lối sang Lịch sử bản ghi để sửa, hủy (Y4). */
function LabelDayView({ date }: { date: string }) {
  const { outlet, canManage } = useApp();
  const { data, loading, error } = useLoad((oid) => fetchLabelDay(oid, date), [date]);
  if (!outlet) return null;
  const nav = dayNav(date);
  const gc = data ? labelGap(data.cups, data.sold_cups) : null, gb = data ? labelGap(data.bottles, data.sold_bottles) : null;
  const cell = { width: 44, textAlign: 'right' as const };
  return (
    <div className="screen">
      <Header title="Dán tem" sub={`${outlet.name} · chỉ xem`} back="/dan-tem/ngay" />
      <main className="main no-nav">
        <DayNavBar base="/dan-tem" date={date} prev={nav.prev} next={nav.next} />
        {error && <p role="alert" className="err" style={{ margin: 0 }}>Chưa tải được ngày {ddmm(date)}: {error}. Kiểm tra mạng rồi mở lại.</p>}
        {loading && !data ? <Loading /> : data && (
          <>
            <section className="card" style={{ display: 'grid', gap: 4 }}>
              <span className="strong">Ngày {ddmm(date)}</span>
              <div className="row between small" style={{ fontWeight: 600 }}><span /><span style={{ display: 'flex', gap: 16 }}><span style={cell}>Ly</span><span style={cell}>Chai</span></span></div>
              <div className="row between small"><span>Đã dán tem</span><span className="num" style={{ display: 'flex', gap: 16 }}><span style={cell}>{data.cups}</span><span style={cell}>{data.bottles}</span></span></div>
              <div className="row between small"><span>Đã bán</span><span className="num" style={{ display: 'flex', gap: 16 }}><span style={cell}>{data.sold_cups}</span><span style={cell}>{data.sold_bottles}</span></span></div>
              <div className="row between small" style={{ borderTop: '1px solid var(--border)', paddingTop: 4 }}><span>Chênh</span>
                <span className="num strong" style={{ display: 'flex', gap: 16 }}>
                  <span style={{ ...cell, color: gc!.diff < 0 ? 'var(--warn)' : undefined }}>{gc!.diff > 0 ? '+' : ''}{gc!.diff}</span>
                  <span style={{ ...cell, color: gb!.diff < 0 ? 'var(--warn)' : undefined }}>{gb!.diff > 0 ? '+' : ''}{gb!.diff}</span></span></div>
            </section>
            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 4px' }}>Các lần ghi</div>
              {!data.entries.length && <span className="small muted" style={{ display: 'block', padding: '4px 0 12px' }}>Ngày này không ghi dán tem lần nào.</span>}
              {data.entries.map((x) => (
                <div key={x.id} style={{ padding: '8px 0', borderTop: '1px solid var(--border)', opacity: x.reversed ? 0.55 : 1 }}>
                  <div className="row between small"><span>{localHM(x.at)} · {x.by}</span><strong className="num">{x.cups} ly · {x.bottles} chai</strong></div>
                  {x.reversed && <span className="xs muted">Đã hoàn tác: "{x.reason}"</span>}
                </div>
              ))}
            </section>
            <p className="xs muted" style={{ margin: '0 4px' }}>Ngày cũ chỉ để xem, không ghi thêm được.</p>
            {canManage && <section className="card tight"><Link to="/lich-su?loc=label" className="list-row" style={{ textDecoration: 'none', color: 'var(--ink-brand)', fontWeight: 600, borderBottom: 0 }}><span className="grow">Sửa, hủy ở Lịch sử bản ghi</span><Icon name="chev" size={18} /></Link></section>}
          </>
        )}
      </main>
    </div>
  );
}
