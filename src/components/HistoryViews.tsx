import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ddmm, num, qty as fq, timeHM, unitLabel, vnd } from '../lib/format';
import { hoursLabel, PENDING_LABEL, signedPhotoUrls, workFrom, type AttRow, type AttSettings } from '../lib/attendance';
import { editLink, STATUS_TEXT } from '../lib/history';
import { sourceLabel } from './CashSource';
import { moveText, type Detail, type Move, type StartDetail } from '../lib/historyDetail';
import { reasonLabel } from './DamageStep';
import { PhotoViewer } from './PhotoViewer';
import { Icon, Loading } from './ui';

/* ===== Khối dùng chung ===== */
const box = { display: 'grid', gap: 6 } as const;
export function Card({ title, right, children }: { title?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card" style={box}>
      {(title || right) && <div className="row between"><span className="strong">{title}</span>{right}</div>}
      {children}
    </section>
  );
}
export function KV({ k, v, strong, color }: { k: ReactNode; v: ReactNode; strong?: boolean; color?: string }) {
  return <div className="row between small" style={{ gap: 12 }}><span className="muted" style={{ flexShrink: 0 }}>{k}</span><span className={`num ${strong ? 'strong' : ''}`} style={{ textAlign: 'right', color }}>{v}</span></div>;
}
function Pill({ status }: { status: string }) {
  const t = STATUS_TEXT[status];
  if (!t) return <span className="xs strong" style={{ color: 'var(--ink-brand)' }}>Đang hiệu lực</span>;
  return <span className="xs strong" style={{ color: status === 'reversal' ? 'var(--muted)' : 'var(--warn)' }}>{t}</span>;
}
const signed = (n: number, unit: string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fq(Math.abs(n), unit)}`;
const moneySigned = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${vnd(Math.abs(n))}`;
const lnk = { color: 'var(--ink-brand)' } as const;

/** Ai ghi, lúc nào, tính vào ngày nào */
function WhoWhen({ d }: { d: Pick<Detail, 'by' | 'at' | 'date'> & { extra?: ReactNode } }) {
  return (
    <Card title="Ghi chép">
      <KV k="Người ghi" v={d.by || '—'} />
      <KV k="Ghi lúc" v={d.at ? `${timeHM(d.at)} · ${ddmm(new Date(new Date(d.at).getTime() + 7 * 3600000).toISOString().slice(0, 10))}` : '—'} />
      <KV k="Tính vào ngày" v={ddmm(d.date)} />
      {d.extra}
    </Card>
  );
}

/** Bản ghi bị hủy, hoàn tác: ai, lúc nào, lý do */
function ReversedCard({ r, word = 'Hủy' }: { r: Detail['reversed']; word?: string }) {
  if (!r) return null;
  return (
    <section className="card" style={{ ...box, borderLeft: '3px solid var(--warn)' }}>
      <span className="strong" style={{ color: 'var(--warn)' }}>Đã {word.toLowerCase()}</span>
      <span className="small">{r.at ? `${timeHM(r.at)} ${ddmm(new Date(new Date(r.at).getTime() + 7 * 3600000).toISOString().slice(0, 10))}` : ''}{r.by ? ` · ${r.by}` : ''}</span>
      {r.reason && <span className="small">Lý do: "{r.reason}"</span>}
      <span className="xs muted">Bản ghi vẫn giữ để xem lại, không còn tính vào kho, tiền, báo cáo.</span>
    </section>
  );
}

/** Sổ kho bản ghi này tạo ra: mỗi mặt hàng cộng, trừ bao nhiêu */
function MovesCard({ moves, title = 'Sổ kho' }: { moves: Move[]; title?: string }) {
  if (!moves.length) return null;
  const groups = new Map<string, Move[]>();
  for (const m of moves) groups.set(m.reason, [...(groups.get(m.reason) || []), m]);
  return (
    <Card title={title}>
      {[...groups].map(([reason, list]) => (
        <div key={reason} style={{ display: 'grid', gap: 4 }}>
          <span className="xs muted strong">{moveText(reason)}</span>
          {list.map((m, i) => <KV key={i} k={m.name} v={signed(m.qty, m.unit)} color={m.qty < 0 ? 'var(--danger)' : 'var(--ink-brand)'} />)}
        </div>
      ))}
      <span className="xs muted">Số trên sổ kho của cơ sở do bản ghi này tạo ra{moves.some((m) => m.reason === 'reversal') ? ', gồm cả phần hoàn tác' : ''}.</span>
    </Card>
  );
}

function EditCard({ d }: { d: Detail }) {
  const l = editLink({ kind: d.kind as any, id: d.id, date: d.date, status: d.status });
  if (!l || ['reversed', 'reversal'].includes(d.status)) return null;
  return (
    <section className="card" style={{ display: 'grid', gap: 8 }}>
      <span className="small muted">Sửa, hủy ở màn đang dùng, luật giữ như cũ.</span>
      <Link to={l.to} className="btn secondary block">{l.text}</Link>
    </section>
  );
}

/* ===== Các loại đọc qua fn_history_detail ===== */
export function RecordView({ d }: { d: Detail }) {
  return (
    <>
      <Summary d={d} />
      {d.kind === 'expense' && <ExpenseBody d={d} />}
      {d.kind === 'purchase' && <PurchaseBody d={d} />}
      {d.kind === 'waste' && <WasteBody d={d} />}
      {d.kind === 'count' && <CountBody d={d} />}
      {d.kind === 'cook' && (
        <Card title="Số chai đã nấu">
          {(d.lines || []).map((l, i) => <KV key={i} k={l.name} v={`${num(l.qty)} chai`} />)}
          <span className="xs muted">Cách ghi nấu cũ (trước 17/11/2026), nguyên liệu trừ lúc nấu.</span>
        </Card>
      )}
      {(d.kind === 'soak' || d.kind === 'cook_batch' || d.kind === 'thaw' || d.kind === 'freeze') && <PrepBody d={d} />}
      <ReversedCard r={d.reversed || (d.status === 'reversed' && d.reason ? { at: null, by: null, reason: d.reason } : null)} word={d.kind === 'expense' || d.kind === 'purchase' ? 'Hủy' : 'Hoàn tác'} />
      <MovesCard moves={d.moves} />
      <WhoWhen d={{ ...d, extra: d.kind === 'soak' || d.kind === 'cook_batch' ? (d.finished_at ? <KV k="Ghi số cân sau" v={`${timeHM(d.finished_at)}${d.finished_by ? ` · ${d.finished_by}` : ''}`} /> : <KV k="Số cân sau" v="Chưa ghi (đang làm)" />) : undefined }} />
      <EditCard d={d} />
    </>
  );
}

const TITLE: Record<string, (d: Detail) => string> = {
  expense: (d) => d.status === 'reversal' ? 'Hủy khoản chi' : `Chi phí · ${d.category || 'Khác'}`,
  purchase: (d) => (d.status === 'reversal' ? 'Bản hủy phiếu nhập' : `Nhập hàng${d.supplier ? ` từ ${d.supplier}` : ''}`),
  waste: () => 'Hủy hàng hỏng',
  count: (d) => (d.count_kind === 'reset' ? 'Kiểm lại từ đầu' : 'Kiểm kho'),
  batch: (d) => `Nấu ${d.recipe || 'nước đường'}`,
  cook: () => 'Nấu (cách cũ)',
  soak: (d) => (d.method === 'luoc' ? `Luộc ${d.raw}` : `Ngâm ${d.raw}`),
  cook_batch: (d) => `Nấu ${d.raw}`,
  thaw: (d) => `Rã đông ${d.raw}`,
  freeze: (d) => `Cất đông ${d.raw}`
};

function Summary({ d }: { d: Detail }) {
  const big = d.kind === 'batch' ? (d.output_qty != null ? fq(d.output_qty, d.output_unit || 'ml') : `${num(d.batch_count, 2)} mẻ`)
    : d.total != null ? vnd(d.status === 'reversal' ? -Math.abs(d.total) : d.total) : null;
  return (
    <section className="card" style={box}>
      <div className="row between"><span className="strong">{TITLE[d.kind]?.(d) || d.kind}</span><Pill status={d.status} /></div>
      {big && <span className="num strong" style={{ fontSize: 24 }}>{big}</span>}
      {d.kind === 'expense' && d.item && <span className="small">{d.item}</span>}
      {d.note && d.kind !== 'count' && <span className="small">Ghi chú: {d.note}</span>}
      <span className="xs muted">{ddmm(d.date)} · {d.at ? timeHM(d.at) : ''} · {d.by || '—'}</span>
    </section>
  );
}

function ExpenseBody({ d }: { d: Detail }) {
  return (
    <>
      <Card title="Khoản chi">
        <KV k="Loại chi" v={d.category} />
        {d.item && <KV k="Mua gì" v={d.item} />}
        {d.qty != null && <KV k="Số lượng" v={`${num(d.qty, 2)} ${unitLabel(d.qty_unit || '')}`} />}
        {d.ingredient && <KV k="Cộng vào kho" v={d.ingredient} />}
        <KV k="Số tiền" v={vnd(d.total)} strong />
        {d.period_from && <KV k="Tính cho kỳ" v={`${ddmm(d.period_from)} – ${ddmm(d.period_to || d.period_from)}`} />}
      </Card>
      <Card title="Nguồn tiền">
        <KV k="Lấy từ đâu" v={sourceLabel(d.cash_source, d.fund_place) || 'Không ghi (khoản trước 14/12)'} />
        {d.in_till && d.move?.till && <KV k="Két đã trả" v={d.move.till} />}
        <KV k="Trừ vào két trong ca" v={d.in_till ? 'Có' : 'Không'} strong color={d.in_till ? 'var(--danger)' : undefined} />
        <span className="xs muted">{d.in_till ? 'Khoản này làm giảm số lẽ ra trong hộp lúc kiểm tiền cuối ngày.' : d.fund_place ? (d.fund_skip ? 'Khoản này có trước lần kiểm quỹ nên không trừ quỹ thêm.' : 'Khoản này trừ vào quỹ chủ cơ sở, không trừ tiền trong két.') : 'Khoản này chỉ ghi ra, không trừ tiền trong két.'}</span>
      </Card>
      {d.move && (d.move.from || d.move.to) && (
        <Card title="Chuyển cơ sở">
          {d.move.from && <KV k="Chuyển từ" v={d.move.from} />}
          {d.move.to && <KV k="Đã chuyển sang" v={d.move.to} />}
          {d.move.by && <KV k="Người chuyển" v={`${d.move.by}${d.move.at ? ` · ${timeHM(d.move.at)} ${ddmm(new Date(d.move.at).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }))}` : ''}`} />}
          {d.moved_from_id && <Link to={`/lich-su/expense/${d.moved_from_id}`} className="small strong" style={lnk}>Xem khoản cũ trước khi chuyển ›</Link>}
          {d.moved_into && <Link to={`/lich-su/expense/${d.moved_into}`} className="small strong" style={lnk}>Xem khoản sau khi chuyển ›</Link>}
        </Card>
      )}
      {(d.purchase_id || d.replaces || d.replaced_by || d.reversal_of) && (
        <Card title="Liên quan">
          {d.purchase_id && <Link to={`/lich-su/purchase/${d.purchase_id}`} className="small strong" style={lnk}>Phiếu nhập hàng đi kèm ›</Link>}
          {d.replaces && <Link to={`/lich-su/expense/${d.replaces}`} className="small strong" style={lnk}>Xem khoản cũ trước khi sửa ›</Link>}
          {d.replaced_by && <Link to={`/lich-su/expense/${d.replaced_by}`} className="small strong" style={lnk}>Xem khoản mới sau khi sửa ›</Link>}
          {d.reversal_of && <Link to={`/lich-su/expense/${d.reversal_of}`} className="small strong" style={lnk}>Xem khoản chi bị hủy ›</Link>}
        </Card>
      )}
    </>
  );
}

function PurchaseBody({ d }: { d: Detail }) {
  const lines = d.lines || [];
  return (
    <>
      <Card title={`Hàng nhập (${lines.length} dòng)`}>
        {lines.map((l, i) => (
          <div key={i} style={{ display: 'grid', gap: 2, paddingBottom: 6, borderBottom: i < lines.length - 1 ? '1px solid var(--line)' : undefined }}>
            <div className="row between small"><span className="strong">{l.name}</span><span className="num strong">{l.amount != null ? vnd(l.amount) : '—'}</span></div>
            <span className="xs muted">{fq(l.qty, l.unit)}{l.unit_cost != null ? ` × ${vnd(l.unit_cost)}/${unitLabel(l.unit)}${l.unit === 'g' ? ` (${vnd(Math.round(l.unit_cost * 1000))}/kg)` : ''}` : ''}{l.expires_at ? ` · hạn ${ddmm(l.expires_at)}` : ''}</span>
          </div>
        ))}
        <KV k="Tổng phiếu" v={vnd(d.total)} strong />
      </Card>
      <Card title="Thông tin phiếu">
        <KV k="Nhà cung cấp" v={d.supplier || 'Không ghi'} />
        <KV k="Nguồn tiền" v={sourceLabel(d.cash_source, d.fund_place) || 'Không ghi (phiếu trước 14/12)'} />
        {d.receipt_url && <a href={d.receipt_url} target="_blank" rel="noreferrer" className="small strong" style={lnk}>Xem ảnh hóa đơn ›</a>}
      </Card>
      {(d.edit_of || d.edited_into || d.reversal_of) && (
        <Card title="Lịch sử sửa">
          {d.edit_of && <Link to={`/lich-su/purchase/${d.edit_of}`} className="small strong" style={lnk}>Phiếu này thay cho phiếu cũ, xem phiếu cũ ›</Link>}
          {d.edited_into && <Link to={`/lich-su/purchase/${d.edited_into}`} className="small strong" style={lnk}>Phiếu đã được sửa, xem phiếu mới ›</Link>}
          {d.reversal_of && <Link to={`/lich-su/purchase/${d.reversal_of}`} className="small strong" style={lnk}>Xem phiếu bị hủy ›</Link>}
        </Card>
      )}
    </>
  );
}

function WasteBody({ d }: { d: Detail }) {
  const lines = d.lines || [];
  return (
    <>
      <Card title={`Hàng hủy (${lines.length} dòng)`}>
        {lines.map((l, i) => (
          <div key={i} style={{ display: 'grid', gap: 2, paddingBottom: 6, borderBottom: i < lines.length - 1 ? '1px solid var(--line)' : undefined }}>
            <div className="row between small"><span className="strong">{l.name}{l.cooked && !l.name.endsWith(')') ? ' (sẵn dùng)' : ''}</span><span className="num strong">{l.amount != null ? vnd(l.amount) : '—'}</span></div>
            <span className="xs muted">{fq(l.qty, l.unit)} · {reasonLabel(l.reason_code) || 'chưa chọn lý do'}{l.note ? ` · ${l.note}` : ''}</span>
            {l.parts && <span className="xs muted">Cân: {l.parts}</span>}
          </div>
        ))}
        <KV k="Tổng tiền hàng hủy" v={vnd(d.total)} strong />
        <span className="xs muted">Tiền tính theo giá chuẩn của hàng gốc ở ngày hủy.</span>
      </Card>
      <Card title="Người liên quan">
        <KV k="Người hủy" v={d.destroyed_by || '—'} />
        <KV k="Người phụ trách" v={d.responsible || '—'} />
      </Card>
    </>
  );
}

function CountBody({ d }: { d: Detail }) {
  const lines = d.lines || [];
  const diff = lines.filter((l) => (l.diff || 0) !== 0);
  const money = lines.reduce((a, l) => a + (l.amount || 0), 0);
  return (
    <>
      {d.count_kind === 'reset' && <section className="card"><span className="small">Lấy số vừa đếm làm số mới, không tính thừa thiếu và không ghi vào chi phí Hao hụt.</span></section>}
      <Card title={`Đã đếm ${lines.length} mặt hàng`} right={<span className="small muted">{diff.length} dòng lệch</span>}>
        <div className="row between xs muted"><span>Mặt hàng</span><span>Sổ → Đếm · Lệch</span></div>
        {lines.map((l, i) => (
          <div key={i} className="row between small" style={{ gap: 8, opacity: l.diff ? 1 : 0.6 }}>
            <span>{l.name}{l.baseline ? <span className="xs muted"> đếm lần đầu</span> : null}</span>
            <span className="num" style={{ textAlign: 'right' }}>{num(l.book, 1)} → {num(l.actual, 1)} · <strong style={{ color: (l.diff || 0) < 0 ? 'var(--danger)' : (l.diff || 0) > 0 ? 'var(--ink-brand)' : undefined }}>{l.diff ? signed(l.diff, l.unit) : 'khớp'}</strong></span>
          </div>
        ))}
        {money !== 0 && <KV k="Tiền lệch" v={moneySigned(money)} strong />}
      </Card>
      {(d.reason || d.note) && (
        <Card title="Lý do">
          {d.reason && <KV k="Lý do chung" v={d.reason} />}
          {d.note && <span className="small">{d.note}</span>}
        </Card>
      )}
    </>
  );
}

function PrepBody({ d }: { d: Detail }) {
  const unit = d.raw_unit || 'g';
  const ratio = d.raw_qty && d.out_qty ? d.out_qty / d.raw_qty : null;
  const word = d.kind === 'freeze' ? ['Lấy từ sẵn dùng', 'Thành cấp đông'] : d.kind === 'thaw' ? ['Lấy ra từ cấp đông', 'Thành đồ đã nấu'] : d.kind === 'soak' ? [d.method === 'luoc' ? 'Hạt gốc đem luộc' : 'Khô đem ngâm', d.method === 'luoc' ? 'Sau khi luộc' : 'Sau khi ngâm'] : ['Lấy ra để nấu', 'Cân sau khi nấu'];
  return (
    <Card title={d.kind === 'thaw' ? 'Rã đông' : d.kind === 'freeze' ? 'Cất đông' : 'Mẻ'}>
      <KV k={`${word[0]} · ${d.raw}`} v={fq(d.raw_qty, unit)} />
      <KV k={`${word[1]} · ${d.out}`} v={d.out_qty != null ? fq(d.out_qty, unit) : 'chưa ghi'} strong />
      {d.kind !== 'thaw' && d.kind !== 'freeze' && ratio != null && <KV k="Tỷ lệ ra" v={num(ratio, 2)} />}
      {d.kind !== 'thaw' && d.kind !== 'freeze' && <KV k="Theo kế hoạch nấu-giao" v={d.plan ? 'Có' : 'Ngoài kế hoạch'} />}
    </Card>
  );
}

/* ===== Ghi đầu ngày, Chấm công cuối ngày: như lúc nhân viên thao tác (L1, L3: không hiện lương) ===== */
function usePhotos(paths: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = paths.join('|');
  useEffect(() => { if (paths.length) signedPhotoUrls(paths).then(setUrls).catch(() => setUrls({})); }, [key]);
  return urls;
}
function PhotoGrid({ paths, title, sub }: { paths: string[]; title: string; sub: string }) {
  const urls = usePhotos(paths);
  const [open, setOpen] = useState<number | null>(null);
  const list = paths.map((p) => urls[p]).filter(Boolean) as string[];
  if (!paths.length) return <span className="small muted">Không có ảnh.</span>;
  if (!list.length) return <Loading text="Đang tải ảnh…" />;
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
        {list.map((u, i) => (
          <button key={u} type="button" className="photo-tap" onClick={() => setOpen(i)} aria-label={`Xem ảnh ${i + 1} toàn màn hình`}>
            <img src={u} alt={`${title} ${i + 1}`} style={{ width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 10, display: 'block' }} />
            <span className="photo-zoom"><Icon name="expand" size={14} sw={2} /></span>
          </button>
        ))}
      </div>
      {open != null && <PhotoViewer photos={list.map((u, i) => ({ url: u, title: `${title} ${i + 1}/${list.length}`, sub }))} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function StepHead({ n, total, label }: { n: number; total: number; label: string }) {
  return <span className="xs muted strong">Bước {n}/{total} · {label}</span>;
}

function AttCard({ kind, me, st, head }: { kind: 'in' | 'out'; me: AttRow; st: AttSettings; head?: ReactNode }) {
  const late = kind === 'in' ? me.in_late : me.out_late;
  return (
    <section className="card" style={box}>
      {head}
      <div className="row between"><span>{kind === 'in' ? 'Đã chấm công' : 'Đã chấm ra'}</span>
        <span className="strong num" style={{ color: late ? 'var(--danger)' : 'var(--ink-brand)' }}>{kind === 'in' ? me.in_time || '—' : me.out_time || '—'} · {late ? 'trễ' : 'đúng giờ'}</span></div>
      <KV k="Người chấm" v={me.name} />
      {kind === 'in' && me.in_note && <KV k="Lý do chấm muộn" v={`"${me.in_note}"`} />}
      {kind === 'in' && (!me.pending || me.pending === 'in_early') && me.in_time && <span className="xs muted">Công tính từ {workFrom(me.in_time, st.late_cutoff || '07:00', st.work_start)} tới {st.work_end}: {hoursLabel(me.work_minutes)}{me.penalty_vnd ? `, trừ ${vnd(me.penalty_vnd)} vì chấm muộn` : ''}.</span>}
      {me.pending === 'out_early' && <span className="xs muted">Chấm ra trước {st.work_end}: công tính tới giờ chấm ra ({hoursLabel(me.work_minutes)}), chờ chủ cơ sở duyệt.</span>}
      {(me.pending === 'in_early' || me.pending === 'out_late') && <span className="xs muted">Chấm {me.pending === 'in_early' ? `vào trước ${st.checkin_earliest || '05:45'}` : `ra sau ${st.checkout_deadline}`}: công vẫn tính {hoursLabel(me.work_minutes)}, chủ cơ sở xem lại lúc duyệt bảng công.</span>}
      {me.pending && me.pending !== 'in_early' && me.pending !== 'out_late' && me.pending !== 'out_early' && <span className="xs" style={{ color: 'var(--danger)' }}>Ngày này chờ chủ cơ sở duyệt mới tính công ({PENDING_LABEL[me.pending]}).</span>}
      {me.manual && <span className="xs muted">Ngày quên chấm vào, chủ ghi công thay.</span>}
    </section>
  );
}

function AdjustCard({ me }: { me: AttRow }) {
  if (!me.adjustments?.length) return null;
  return (
    <Card title="Chủ đã sửa giờ công">
      {me.adjustments.map((a, i) => (
        <div key={i} style={{ display: 'grid', gap: 2 }}>
          <span className="small">{a.work_from}–{a.work_to}: {hoursLabel(a.minutes)}{a.penalty_vnd ? `, trừ ${vnd(a.penalty_vnd)}` : ''}</span>
          <span className="xs muted">{timeHM(a.at)} · {a.by} · "{a.reason}"</span>
        </div>
      ))}
      <span className="xs muted">Lần sửa mới nhất có hiệu lực. Xem, sửa ở Bảng công.</span>
    </Card>
  );
}

export function StartView({ data, date }: { data: StartDetail; date: string }) {
  const { st, att: me, open, detail } = data;
  const expected = open?.expected_vnd ?? null;
  const counted = open?.amount_vnd ?? null;
  const diff = counted != null && expected != null ? counted - expected : null;
  return (
    <>
      {me && (me.in_id || me.manual) ? <AttCard kind="in" me={me} st={st} head={<StepHead n={1} total={2} label="Chấm công" />} /> : (
        <section className="card" style={box}>
          <StepHead n={1} total={2} label="Chấm công" />
          <span className="small muted">Ngày {ddmm(date)} không có ai chấm công vào.</span>
        </section>
      )}
      {me && me.in_photos?.length > 0 && <Card title="Ảnh lúc chấm công"><PhotoGrid paths={me.in_photos} title="Ảnh chấm công" sub={`${ddmm(date)} · ${me.in_time || ''} · ${me.name}`} /></Card>}
      {me && <AdjustCard me={me} />}

      <section className="card" style={box}>
        <StepHead n={2} total={2} label="Tiền có sẵn trong két" />
        {!open ? <span className="small muted">Chưa ghi tiền két đầu ca ngày {ddmm(date)}.</span> : (
          <>
            {detail && detail.prev != null ? (
              <div style={{ background: 'var(--bg-000)', borderRadius: 10, padding: '8px 12px', display: 'grid', gap: 4 }}>
                <div className="row between small"><span>Lần đếm cuối ngày gần nhất{detail.date ? ` (${ddmm(detail.date)})` : ''}</span><span className="num">{vnd(detail.prev)}</span></div>
                {!!detail.topup && <div className="row between small"><span>Nhân viên bù tiền thiếu</span><span className="num">+ {vnd(detail.topup)}</span></div>}
                {!!detail.changed && <div className="row between small"><span>Tiền mặt ghi sau lúc đếm</span><span className="num">{detail.changed > 0 ? '+' : '−'} {vnd(Math.abs(detail.changed))}</span></div>}
                {!!detail.lech && <div className="row between small"><span>Đếm lúc bàn giao {detail.lech < 0 ? 'thiếu' : 'thừa'}</span><span className="num">{detail.lech > 0 ? '+' : '−'} {vnd(Math.abs(detail.lech))}</span></div>}
                {!!detail.after && <div className="row between small"><span>Đã giao chủ sau lúc đếm</span><span className="num">− {vnd(detail.after)}</span></div>}
                {!!detail.given && <div className="row between small"><span>Chủ giao tiền mặt hôm nay</span><span className="num">+ {vnd(detail.given)}</span></div>}
                <div className="row between"><span className="strong">Ước lượng có khoảng</span><span className="num strong" style={{ fontSize: 17 }}>{vnd(detail.amount ?? expected)}</span></div>
              </div>
            ) : detail && detail.given ? (
              <div className="row between small"><span>Chủ giao tiền mặt hôm nay</span><span className="num">{vnd(detail.given)}</span></div>
            ) : expected != null ? (
              <>
                <div className="row between"><span className="strong">Ước lượng có khoảng</span><span className="num strong">{vnd(expected)}</span></div>
                <span className="xs muted">Bản ghi trước 21/12/2026 chỉ lưu số ước lượng tổng, không có từng dòng.</span>
              </>
            ) : <span className="xs muted">Lúc ghi chưa có số ước lượng (chưa có lần đếm cuối ngày nào trước đó).</span>}
            <span className="small strong">Số tiền đếm được</span>
            <span className="num strong" style={{ fontSize: 28 }}>{vnd(counted)}</span>
            {diff != null && diff !== 0 && <KV k="So với ước lượng" v={moneySigned(diff)} strong color={diff < 0 ? 'var(--danger)' : 'var(--ink-brand)'} />}
            <span className="xs muted">Ghi lúc {timeHM(open.first_at || open.at)} · {open.by || '—'}. Số này là tiền két đầu ca của ngày {ddmm(date)}.</span>
          </>
        )}
      </section>
      {open && open.edits?.length > 0 && (
        <Card title="Đã sửa số két">
          {open.edits.map((e, i) => (
            <div key={i} style={{ display: 'grid', gap: 2 }}>
              <span className="small">{vnd(e.old_vnd)} → {e.cancel ? 'hủy' : vnd(e.new_vnd)}</span>
              <span className="xs muted">{timeHM(e.at)} · {e.by || '—'} · "{e.reason}"</span>
            </div>
          ))}
        </Card>
      )}
      {open && <Link to={`/tien-mat/ban-ghi/open/${open.id}`} className="btn secondary block">Mở chi tiết tiền két để sửa</Link>}
      {me && (me.in_id || me.manual) && <Link to="/bang-cong" className="btn secondary block">Mở Bảng công để sửa giờ công</Link>}
    </>
  );
}

export function OutView({ data, date }: { data: { st: AttSettings; att: AttRow | null }; date: string }) {
  const { st, att: me } = data;
  if (!me) return <section className="card"><span className="small muted">Ngày {ddmm(date)} không có ai chấm ra.</span></section>;
  const need = st.photos_per_check ?? 2;
  return (
    <>
            <AttCard kind="out" me={me} st={st} />
      <section className="card" style={box}>
        <div className="row between"><span>Chấm vào</span><span className="strong num">{me.in_time || '—'}{me.in_late ? ' · trễ' : ''}</span></div>
        <div className="row between"><span>Giờ công ngày này</span><span className="strong">{hoursLabel(me.work_minutes || 0)}</span></div>
        {!!me.penalty_vnd && <div className="row between"><span>Tiền trừ</span><span className="strong num" style={{ color: 'var(--danger)' }}>{vnd(me.penalty_vnd)}</span></div>}
        <span className="xs muted">Công tính từ {me.work_from} tới {st.work_end}. Chấm ra trước {st.work_end} thì tính tới giờ chấm ra, chờ chủ duyệt.</span>
      </section>
      {/* Tùng 21/12 11:13: bỏ chụp ảnh ở Chấm công cuối ngày từ nay; ngày không có ảnh thì không hiện phần này */}
      {me.out_photos.length > 0 && (
        <section className="card" style={box}>
          <div className="row between"><span className="strong">Ảnh dọn quầy</span><span className="small muted">{me.out_photos.length}/{need} ảnh</span></div>
          <PhotoGrid paths={me.out_photos} title="Ảnh dọn quầy" sub={`${ddmm(date)} · ${me.out_time || ''} · ${me.name}`} />
        </section>
      )}
      <AdjustCard me={me} />
      <Link to="/bang-cong" className="btn secondary block">Mở Bảng công để sửa giờ công</Link>
    </>
  );
}
