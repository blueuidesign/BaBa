import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnd, vnDay } from '../lib/format';
import { errorText, supabase } from '../lib/supabase';
import { cancelCashRecord, diffAfter, editCashRecord, EDIT_REASONS, fetchCashRecord, recordPath, recordVnd, RECORD_KINDS, type CashRecord, type CashRecordKind } from '../lib/cashRecord';
import { fetchOrgSettings } from '../lib/settings';
import CancelHandover from '../components/CancelHandover';
import { TOPUP_AT_DONE } from '../lib/cancelTopup';
import { CashTimingCard, useCashTiming } from '../components/CashTiming';
import { Empty, Header, Loading, MoneyInput, reasonDialog, useToast } from '../components/ui';

const TITLE: Record<CashRecordKind, string> = { handover: 'lần giao tiền', give: 'lần chủ giao tiền', open: 'két đầu ngày' };
const sec = (t: string) => <div className="xs strong muted" style={{ letterSpacing: 0.3 }}>{t}</div>;
const diffWord = (d: number) => (d === 0 ? 'KHỚP' : d < 0 ? `THIẾU ${vnd(-d).replace(' đ', '')}` : `THỪA ${vnd(d).replace(' đ', '')}`);
const line = (a: React.ReactNode, b: React.ReactNode, strong = false) => (
  <div className={`row between ${strong ? 'strong' : 'small'}`} style={{ padding: '2px 0' }}><span>{a}</span><span className="num">{b}</span></div>
);

function typeLabel(r: CashRecord) {
  if (r.kind === 'open') return 'Két đầu ngày';
  if (r.kind === 'give') return 'Chủ đưa cho chi nhánh';
  return r.self_received ? `Chủ tự giao cho mình${r.in_shift ? ', giữa ca' : ''}` : r.handback ? 'Bàn giao tiền' : r.in_shift ? 'Giao chủ giữa ca' : 'Giao tiền cho chủ';
}
const stateLabel = (r: CashRecord) => r.state === 'cancelled' ? 'ĐÃ HỦY'
  : r.kind === 'open' ? 'ĐANG DÙNG'
  : r.state === 'pending' || r.state === 'unreceived' ? 'CHỜ NHẬN' : r.state === 'short' ? 'NHẬN THIẾU' : r.state === 'over' ? 'NHẬN THỪA' : r.state === 'skipped' ? 'CHƯA GIAO' : 'ĐÃ NHẬN';

/**
 * Chi tiết một bản ghi tiền mặt (thiết kế ST02, ST04, ST05) và màn sửa (ST03, ST06, ST07); 0173, Tùng 13/12 20:35–20:36.
 * Chủ cơ sở và admin sửa, hủy; nhân viên chỉ xem. Không đổi cơ sở, ngày, giờ: giờ gốc giữ để biết trước hay sau lúc đếm.
 */
export default function CashRecordPage({ edit = false }: { edit?: boolean }) {
  const { kind: k, id } = useParams<{ kind: string; id: string }>();
  const kind = (RECORD_KINDS.includes(k as CashRecordKind) ? k : 'handover') as CashRecordKind;
  const { bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [ver, setVer] = useState(0);
  const { data: r, loading, error } = useLoad(async () => fetchCashRecord(kind, id!), [kind, id, ver]);

  return (
    <div className="screen">
      <Header title={`${edit ? 'Sửa' : 'Chi tiết'} ${TITLE[kind]}`} sub={r ? `${r.outlet} · ${ddmm(r.business_date)} · ${timeHM(r.first_at)}${r.by ? ` · ${r.by}` : ''}` : undefined} back={true} />
      {toast.node}
      <main className="main no-nav">
        {loading && !r ? <Loading /> : error || !r ? <Empty icon="warn" title="Không mở được bản ghi này" text={`${error || 'Không tìm thấy'}. Quay lại Lịch sử tiền mặt rồi mở lại.`} />
          : edit ? <EditForm r={r} onDone={(newId) => { toast.show('Đã lưu bản sửa'); bump(); nav(recordPath(kind, newId), { replace: true }); }} />
          : <Detail r={r} onChanged={(msg) => { toast.show(msg); bump(); setVer((v) => v + 1); }} />}
      </main>
    </div>
  );
}

function Detail({ r, onChanged }: { r: CashRecord; onChanged: (msg: string) => void }) {
  const nav = useNavigate();
  const [cancelling, setCancelling] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [more, setMore] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const timing = useCashTiming(r.kind === 'open' ? null : r.kind, r.id, r); // SD31, SD32
  const cancelled = r.state === 'cancelled';
  const asks = r.kind === 'handover' && !r.in_shift && !!r.topup_vnd; // HB01: có tiền bù thì hỏi tiền bù đang ở đâu
  const reason = pick == null ? '' : pick === 'Khác' ? more.trim() : more.trim() ? `${pick}: ${more.trim()}` : pick;
  const cur = recordVnd(r);
  const after = r.kind !== 'open' ? diffAfter(r, -cur) : null;

  async function doCancel() {
    if (!reason || r.kind === 'open') return;
    setBusy(true); setErr(null);
    const e = await cancelCashRecord(r.kind, r.id, reason);
    setBusy(false);
    if (e) { setErr(e); return; }
    setCancelling(false); setPick(null); setMore('');
    onChanged('Đã hủy lần này');
  }
  async function unreceive() {
    const why = await reasonDialog({ title: 'Đổi thành chưa nhận?', text: `${r.outlet} · ${ddmm(r.business_date)} · ${vnd(r.declared_vnd)}. Lần bấm trước vẫn nằm trong lịch sử.`,
      ok: 'Đổi', cancel: 'Hủy', reason: { label: 'Lý do (bắt buộc)', placeholder: 'Ví dụ: bấm nhầm, đếm lại thấy thiếu', required: true } });
    if (!why) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('fn_unreceive_cash_handover', { p: { handover_id: r.id, reason: why, client_id: uuid() } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return; }
    onChanged('Đã đổi thành chưa nhận');
  }

  // Lịch sử: ghi gốc, các lần sửa, hủy, các lần nhận
  const v0 = r.versions[0];
  const v0Text = r.kind === 'handover' ? `Đưa chủ ${vnd(v0?.box_vnd)}, để lại két ${vnd(v0?.keep_vnd)}` : vnd(v0?.amount_vnd);
  type H = { at: string; who: string | null; text: string; tone?: 'bad' };
  const hist: H[] = [
    { at: r.first_at, who: r.by, text: `Ghi ${v0Text}${r.kind === 'handover' && r.self_received ? '. Chủ tự giao nên ghi đã nhận ngay.' : ''}` },
    ...r.edits.map((e) => ({ at: e.at, who: e.by, tone: e.cancel ? 'bad' as const : undefined,
      text: e.cancel ? `${e.old_vnd ? `Hủy ${vnd(e.old_vnd)}` : 'Chọn lại'}${e.topup_at ? ` · tiền bù ${TOPUP_AT_DONE[e.topup_at]}` : e.old_vnd ? '' : ' · chưa từng bù'} · lý do: ${e.reason}` : `Sửa ${vnd(e.old_vnd)} → ${vnd(e.new_vnd)} · lý do: ${e.reason}` })),
    ...r.events.filter((e) => e.kind !== 'cancelled' || !r.edits.some((x) => x.cancel)).map((e) => ({ at: e.at, who: e.by, tone: e.kind === 'cancelled' ? 'bad' as const : undefined,
      text: e.kind === 'received' ? `Nhận ${vnd(e.received_vnd)}` : e.kind === 'short' || e.kind === 'over' ? `Nhận ${vnd(e.received_vnd)}${e.note ? ` · "${e.note}"` : ''}`
        : e.kind === 'unreceived' ? `Đổi thành chưa nhận${e.note ? ` · "${e.note}"` : ''}` : `Hủy${e.note ? ` · "${e.note}"` : ''}` }))
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div className="row between">
          {sec(stateLabel(r))}
          {r.edited && !cancelled && <span className="chip" style={{ fontSize: 11 }}>đã sửa</span>}
        </div>
        {line('Loại', typeLabel(r))}
        {r.kind === 'handover' ? (<>
          {!!r.topup_vnd && <>{line('Đếm được', vnd(r.short_counted_vnd))}{line('Nhân viên bù', `+ ${vnd(r.topup_vnd)}`)}</>}
          {line('Đưa chủ', <span style={cancelled ? { textDecoration: 'line-through' } : undefined}>{vnd(r.box_vnd)}</span>)}
          {line('Để lại két', <span style={cancelled ? { textDecoration: 'line-through' } : undefined}>{vnd(r.keep_vnd)}</span>)}
          {line('Chủ giữ', <span style={cancelled ? { textDecoration: 'line-through' } : undefined}>{vnd(r.declared_vnd)}</span>, true)}
          {cancelled && !!r.topup_vnd && r.cancel_topup && <span className="xs muted">Tiền bù {vnd(r.topup_vnd)}: {TOPUP_AT_DONE[r.cancel_topup]}.</span>}
        </>) : r.kind === 'give' ? (<>
          {line('Chủ giao', <span style={cancelled ? { textDecoration: 'line-through' } : undefined}>{vnd(r.amount_vnd)}</span>, true)}
          {r.received_vnd != null && r.received_vnd !== r.amount_vnd && line('Chi nhánh nhận', vnd(r.received_vnd))}
        </>) : (<>
          {line('Số đếm được', vnd(r.amount_vnd), true)}
          {r.expected_vnd != null && line('Ước lượng lúc ghi', vnd(r.expected_vnd))}
        </>)}
      </section>

      <CashTimingCard t={timing} onSaved={onChanged} />

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {sec('ẢNH HƯỞNG TỚI')}
        <Link to={`/bao-cao-ngay?o=${r.outlet_id}&d=${r.business_date}`} className="row between small" style={{ textDecoration: 'none', color: 'inherit', minHeight: 36 }}>
          <span>Kiểm tiền {ddmm(r.business_date)}{r.counted_at ? ` · lúc đếm ${timeHM(r.counted_at)}` : ' · chưa ghi cuối ngày'}</span><span className="muted">›</span>
        </Link>
        <span className="xs muted">
          {!r.counted_at ? 'Chưa ghi cuối ngày: sửa xong thì lúc kiểm tiền app tính theo số mới.'
            : timing?.before ? 'Đã đổi thành trước khi kiểm tiền nên tính vào kết quả lúc đếm. Sửa hoặc hủy thì kết quả đổi theo.'
            : r.affects_count ? `Ghi trước lúc đếm nên tính vào kết quả lúc đếm${r.diff_at_count != null ? ` (hiện ${diffWord(r.diff_at_count)})` : ''}. Sửa thì kết quả đổi theo.`
            : r.before_count ? 'Ghi trước lúc đếm két đầu ca hoặc là lần bàn giao cuối ngày: không đổi kết quả lúc đếm.'
            : 'Ghi sau lúc đếm: không đổi kết quả lúc đếm, chỉ đổi tiền trong két từ lúc đó.'}
        </span>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sec('LỊCH SỬ')}
        {hist.map((h, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="xs muted">{ddmm(vnDay(h.at))} {timeHM(h.at)}{h.who ? ` · ${h.who}` : ''}</span>
            <span className="small" style={h.tone === 'bad' ? { color: 'var(--danger)' } : undefined}>{h.text}</span>
          </div>
        ))}
      </section>

      {err && <span className="err">{err}</span>}
      {r.can_edit && (!cancelling || asks) && (
        <>
          {r.kind === 'handover' && !r.self_received && ['received', 'short', 'over'].includes(r.state) && (
            <button type="button" className="btn secondary" disabled={busy} onClick={unreceive}>Đổi thành chưa nhận</button>
          )}
          <div className="row" style={{ gap: 8 }}>
            {r.kind !== 'open' && <button type="button" className="btn secondary" style={{ flex: 1, color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => setCancelling(true)}>Hủy lần này</button>}
            <button type="button" className="btn" style={{ flex: 1 }} onClick={() => nav(`${recordPath(r.kind, r.id)}/sua`)}>Sửa</button>
          </div>
          <span className="xs muted">Không đổi được cơ sở hay ngày: ghi nhầm cơ sở thì hủy rồi ghi lại.{r.kind === 'open' ? ' Két đầu ngày không hủy được, chỉ sửa số.' : ''}</span>
        </>
      )}
      {r.can_rechoose && <button type="button" className="btn secondary" onClick={() => setCancelling(true)}>Chọn lại tiền bù đang ở đâu</button>}
      {cancelling && asks && <CancelHandover id={r.id} outletId={r.outlet_id} date={r.business_date} onClose={() => setCancelling(false)} onDone={() => { setCancelling(false); onChanged(cancelled ? 'Đã đổi' : 'Đã hủy lần này'); }} />}
      {cancelling && !asks && r.kind !== 'open' && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="strong">Hủy {TITLE[r.kind]} {vnd(cur)}?</span>
          <span className="small">
            {r.kind === 'handover' ? `Tiền chủ giữ ${vnd(cur)} không còn tính.` : `Tiền chủ giao ${vnd(cur)} không còn tính vào két.`}
            {after != null && r.diff_at_count != null ? ` Kiểm tiền lúc đếm: ${diffWord(r.diff_at_count)} → ${diffWord(after)}.` : ''}
            {['received', 'short', 'over'].includes(r.state) ? ' Lần này đã nhận, hủy vẫn được.' : ''} Bản ghi được giữ, ghi là đã hủy.
          </span>
          <span className="small strong">Lý do (bắt buộc)</span>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {EDIT_REASONS.map((x) => <button key={x} type="button" className={`chip ${pick === x ? 'on' : ''}`} onClick={() => setPick(x)}>{x}</button>)}
          </div>
          <textarea rows={2} value={more} placeholder={pick === 'Khác' ? 'Ghi lý do (bắt buộc)' : 'Ghi thêm (không bắt buộc)'} onChange={(e) => setMore(e.target.value)} />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => { setCancelling(false); setErr(null); }}>Thôi</button>
            <button type="button" className="btn" style={{ flex: 1, background: 'var(--danger)', borderColor: 'var(--danger)' }} disabled={busy || !reason} onClick={doCancel}>Hủy lần này</button>
          </div>
        </section>
      )}
    </>
  );
}

function EditForm({ r, onDone }: { r: CashRecord; onDone: (newId: string) => void }) {
  const nav = useNavigate();
  const isH = r.kind === 'handover';
  const [box, setBox] = useState(String(isH ? r.box_vnd ?? 0 : r.amount_vnd ?? 0));
  const [keep, setKeep] = useState(String(r.keep_vnd ?? 0));
  const [pick, setPick] = useState<string | null>(null);
  const [more, setMore] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ignore, setIgnore] = useState(1000);
  useEffect(() => { fetchOrgSettings(r.outlet_id).then((x) => setIgnore(Number(x.cash.diff_ignore_vnd ?? 1000))).catch(() => {}); }, [r.outlet_id]);
  if (!r.can_edit) return <Empty icon="warn" title="Không sửa được bản ghi này" text={r.state === 'cancelled' ? 'Bản này đã hủy hoặc đã được sửa thành bản khác.' : 'Chỉ chủ cơ sở hoặc admin được sửa lịch sử tiền mặt.'} />;
  const b = box === '' ? null : Number(box), kp = keep === '' ? 0 : Number(keep);
  const oldV = recordVnd(r);
  const newV = b == null ? null : isH ? b - kp : b;
  const delta = newV == null ? 0 : newV - oldV;
  const same = isH ? b === r.box_vnd && kp === r.keep_vnd : b === r.amount_vnd;
  const bad = b == null ? 'Gõ số tiền' : isH && kp > b ? 'Số để lại két lớn hơn số đưa chủ' : r.kind === 'give' && b <= 0 ? 'Số tiền phải lớn hơn 0. Không giao nữa thì quay lại bấm Hủy lần này.' : same ? 'Số mới giống số cũ' : null;
  const reason = pick == null ? '' : pick === 'Khác' ? more.trim() : more.trim() ? `${pick}: ${more.trim()}` : pick;
  const after = newV == null ? null : diffAfter(r, delta);

  async function save() {
    if (bad || !reason || b == null) return;
    setBusy(true); setErr(null);
    const res = await editCashRecord(r.kind, isH ? { id: r.id, box_vnd: b, keep_vnd: kp, reason } : { id: r.id, amount_vnd: b, reason });
    setBusy(false);
    if (typeof res === 'string') { setErr(res); return; }
    onDone(res.id);
  }

  return (
    <>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {sec('BẢN ĐANG DÙNG')}
        {isH ? (<>{line('Đưa chủ', vnd(r.box_vnd))}{line('Để lại két', vnd(r.keep_vnd))}{line('Chủ giữ', vnd(r.declared_vnd), true)}</>)
          : line(r.kind === 'give' ? 'Chủ giao' : 'Số đếm được', vnd(r.amount_vnd), true)}
      </section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sec('SỐ ĐÚNG')}
        <span className="small strong">{isH ? 'Đưa chủ' : r.kind === 'give' ? 'Chủ giao' : 'Số đếm được trong két'}</span>
        <MoneyInput value={box} onChange={(v) => { setBox(v); setErr(null); }} label={isH ? 'Đưa chủ' : 'Số tiền'} big />
        {isH && (<>
          <span className="small strong">Để lại két</span>
          <MoneyInput value={keep} onChange={(v) => { setKeep(v); setErr(null); }} label="Để lại két" />
          <span className="xs muted">Đưa lại làm két cho ca sau. Không để lại thì gõ 0.</span>
          {newV != null && newV >= 0 && line('Chủ giữ', vnd(newV), true)}
        </>)}
        {newV != null && !bad && <span className="xs muted">{delta > 0 ? 'tăng' : 'giảm'} {vnd(Math.abs(delta))} so với bản cũ</span>}
        {bad && b != null && <span className="xs" style={{ color: 'var(--danger)' }}>{bad}</span>}
        <div className="row between small" style={{ marginTop: 4 }}><span>Giờ {r.kind === 'open' ? 'ghi' : 'giao'}</span><span className="num">{timeHM(r.first_at)} · khóa</span></div>
        <span className="xs muted">Giữ giờ gốc để app biết lần này {r.before_count ? 'ghi trước' : 'ghi sau'} lúc đếm.</span>
      </section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="small strong">Lý do (bắt buộc)</span>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {EDIT_REASONS.map((x) => <button key={x} type="button" className={`chip ${pick === x ? 'on' : ''}`} onClick={() => setPick(x)}>{x}</button>)}
        </div>
        <textarea rows={2} value={more} placeholder={pick === 'Khác' ? 'Ghi lý do (bắt buộc)' : 'Ghi thêm (không bắt buộc)'} onChange={(e) => setMore(e.target.value)} />
      </section>
      {!bad && newV != null && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {sec('SAU KHI LƯU')}
          {after != null && r.diff_at_count != null
            ? <div className="row between small"><span>Kiểm tiền {ddmm(r.business_date)} lúc đếm</span><span className="num strong">{diffWord(r.diff_at_count)} → {diffWord(after)}</span></div>
            : <span className="small">{r.counted_at ? 'Kết quả kiểm tiền lúc đếm không đổi.' : 'Chưa ghi cuối ngày: lúc kiểm tiền app tính theo số mới.'}</span>}
          <span className="xs muted">Bản cũ được giữ, ghi là đã sửa.{r.by ? ` ${r.by} nhận thông báo kèm lý do.` : ''}
            {after != null && Math.abs(after) > ignore && after !== r.diff_at_count ? ` Lệch mới vượt ${vnd(ignore)} nên app đưa việc "Két lệch sau khi sửa" vào Cần xử lý.` : ''}</span>
        </section>
      )}
      {err && <span className="err">{err}</span>}
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => nav(-1)}>Thôi</button>
        <button type="button" className="btn" style={{ flex: 1 }} disabled={busy || !!bad || !reason} onClick={save}>Lưu bản sửa</button>
      </div>
    </>
  );
}
