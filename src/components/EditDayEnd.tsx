import type { ReactNode } from 'react';
import { ddmm, num, timeHM, vnd, vnDay } from '../lib/format';
import { handLech } from '../lib/till';
import type { CashHandover } from '../lib/cash';
import { AfterLines } from './CashAtCount';
import type { AfterCount } from '../lib/afterCount';
import type { StockMove } from '../lib/dayDraft';
import { Icon } from './ui';

/** Sửa báo cáo cuối ngày giữ giờ đếm cũ (0222, Tùng 25/12 10:12, 10:25; thiết kế SB01–SB05). */
const word = (d: number) => (d ? `${d < 0 ? 'thiếu' : 'thừa'} ${vnd(Math.abs(d))}` : 'khớp');

/** SB01: chọn sửa số đã ghi (giờ đếm giữ nguyên) hay đếm lại két bây giờ. */
export function EditChoice({ at, noRecount, onFix, onRecount, onClose }: { at: string; /** vì sao không đếm lại được */ noRecount: string | null; onFix: () => void; onRecount: () => void; onClose: () => void }) {
  const opt = (t: string, d: ReactNode, f: () => void, off = false) => (
    <button type="button" disabled={off} onClick={f} style={{ display: 'flex', gap: 10, alignItems: 'center', textAlign: 'left', width: '100%', padding: 12, borderRadius: 12, background: '#fff', border: '1px solid var(--border)', color: 'inherit', font: 'inherit', cursor: off ? 'default' : 'pointer', opacity: off ? 0.6 : 1 }}>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}><span className="strong">{t}</span><span className="xs muted">{d}</span></span>
      {!off && <Icon name="chev" size={18} sw={2} />}
    </button>);
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label="Bạn muốn sửa gì?" style={{ gap: 10 }}>
        <div className="row between"><span className="h2">Bạn muốn sửa gì?</span><button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose}><Icon name="x" size={22} sw={2} /></button></div>
        {opt('Sửa số đã ghi', `Lúc ghi gõ nhầm hoặc thiếu. App vẫn tính theo lúc đếm ${timeHM(at)}.`, onFix)}
        {opt('Đếm lại tiền bây giờ', noRecount || `Vừa mở két đếm lại. App tính theo lúc này, gồm cả tiền sau ${timeHM(at)}.`, onRecount, !!noRecount)}
      </div>
    </>
  );
}

/** Dòng nhắc trên đầu mỗi bước khi đang sửa. */
export function EditNote({ at, date, recount, what = 'đếm' }: { at: string; date: string; recount: boolean; what?: 'đếm' | 'đong' }) {
  const day = vnDay(at) === date ? '' : ` ngày ${ddmm(vnDay(at))}`;
  return (
    <div className="alert small" role="status"><Icon name="clock" size={18} sw={2} />
      {recount ? <span>Mở két đếm <b>ngay bây giờ</b>. Số này thay cho lần đếm {timeHM(at)}.</span>
        : <span>Đang sửa số của <b>lúc {what} {timeHM(at)}{day}</b>. Giờ này giữ nguyên.</span>}</div>
  );
}

/** SB02, SB04: tiền ghi sau lúc đếm để riêng; lần bàn giao sau đó được tính lại theo số vừa sửa. delta: số trong hộp mới trừ số cũ. */
export function AfterEdit({ after, hands, endAt, box, delta }: { after: AfterCount | null; /** các lần giao của ngày, đã bỏ lần hủy */ hands: CashHandover[]; endAt: string; box: number; delta: number }) {
  const h = hands.find((x) => x.counted_vnd != null && x.expected_vnd != null);
  const was = h ? handLech(h, endAt) : 0;
  return (
    <>
      {!!after?.items.length && (
        <section className="card" style={{ gap: 2 }}>
          <span className="xs strong muted" style={{ letterSpacing: 0.3 }}>SAU {timeHM(endAt)}, TÍNH RIÊNG</span>
          <AfterLines items={after.items} />
          {!hands.length && <div className="row between small strong" style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 6 }}><span>Trong két bây giờ lẽ ra</span><span className="num">{vnd(box + after.delta_vnd)}</span></div>}
        </section>
      )}
      {h && delta !== 0 && (
        <section className="card" style={{ gap: 2, borderColor: 'var(--warn)' }}>
          <span className="small strong">Lần bàn giao {timeHM(h.created_at)} được tính lại</span>
          <div className="row between small"><span>Đếm lúc bàn giao</span><span className="num">{vnd(h.counted_vnd || 0)}</span></div>
          <div className="row between small"><span>Trước khi sửa</span><span className="num">{word(was)}</span></div>
          <div className="row between strong"><span>Sau khi sửa</span><span className="num" style={{ color: was - delta ? 'var(--danger)' : 'var(--ink-brand)' }}>{word(was - delta)}</span></div>
          <span className="xs muted">Tiền chủ giữ {vnd(h.declared_vnd)} và tiền để lại két {vnd(h.keep_vnd)} không đổi.</span>
        </section>
      )}
    </>
  );
}

const MOVE: Record<string, string> = { purchases: 'Nhập hàng', stock_transfers: 'Phiếu giao', waste_records: 'Hủy hàng', stock_counts: 'Kiểm kho' };
/** SB05: số cân cũ đã điền sẵn; hàng vào ra sau lúc đong để riêng, không cộng vào ô cân. */
export function AfterWeigh({ at, moves, nameOf, unitOf }: { at: string | null; moves: StockMove[]; nameOf: (id: string) => string; unitOf: (id: string) => string }) {
  if (!at) return null;
  const rows = new Map<string, { at: string; what: string; id: string; qty: number }>();
  for (const m of [...moves].reverse()) {
    if (m.created_at <= at) continue;
    const k = `${m.ref_table}|${m.ingredient_id}`, r = rows.get(k);
    if (r) r.qty += Number(m.qty_delta || 0); else rows.set(k, { at: m.created_at, what: MOVE[m.ref_table || ''] || 'Khác', id: m.ingredient_id || '', qty: Number(m.qty_delta || 0) });
  }
  const list = [...rows.values()].filter((r) => Math.abs(r.qty) >= 0.1);
  return (
    <>
      <div className="alert small" role="status"><Icon name="clock" size={18} sw={2} /><span>Số cân của <b>lúc đong {timeHM(at)}</b> đã điền sẵn. Chỉ sửa ô bị nhầm.</span></div>
      {list.length > 0 && (
        <section className="card" style={{ gap: 4 }}>
          <span className="xs strong muted" style={{ letterSpacing: 0.3 }}>SAU {timeHM(at)}, TÍNH RIÊNG</span>
          {list.slice(0, 6).map((r) => <div key={`${r.what}${r.id}`} className="row between small" style={{ gap: 8 }}><span>{timeHM(r.at)} · {r.what} · {nameOf(r.id)}</span><b className="num" style={{ whiteSpace: 'nowrap' }}>{r.qty > 0 ? '+' : '−'}{num(Math.abs(r.qty))} {unitOf(r.id)}</b></div>)}
          {list.length > 6 && <span className="xs muted">và {list.length - 6} loại nữa</span>}
          <span className="xs muted">Đừng cộng các khoản này vào số cân. App tự tính vào kho sau khi lưu.</span>
        </section>
      )}
    </>
  );
}
