import { Link } from 'react-router-dom';
import { Icon } from './ui';
import { vnd } from '../lib/format';
import { timingPath } from '../lib/cashTiming';
import { afterLabel, afterTag, afterTime, handoverHM, type AfterCount } from '../lib/afterCount';

/**
 * Phần "Sau khi đếm" của thẻ Kiểm tiền (0171, thiết kế BL06–BL09, Tùng 12/12 20:25–20:38):
 * từng khoản tiền mặt đổi sau giờ đếm; chưa bàn giao thì ghi "chưa đếm" và Trong két bây giờ lẽ ra;
 * có bàn giao sau các khoản đó thì ghi "Đã gộp vào bàn giao HH:MM". Không tính thiếu, thừa ở phần này.
 */
export function AfterCountPart({ a, date, outAt, onRecount }: { a: AfterCount; date: string; outAt: string | null; onRecount?: () => void }) {
  const hm = handoverHM(a);
  const settled = !!hm && a.pending_vnd === 0;
  // 0201: tiền nhân viên bù nằm trong két cùng số đếm được
  // 0206: phần bù dư nhân viên lấy lại nằm ở mục Tiền bù (SD14), không phải khoản bán hay chi sau khi đếm
  const back = a.items.filter((x) => x.kind === 'topup_back').reduce((s, x) => s + x.amount_vnd, 0);
  const items = a.items.filter((x) => x.kind !== 'topup_back'), delta = a.delta_vnd - back;
  const counted = (a.counted_vnd ?? 0) + (a.topup_vnd ?? 0) + back;
  const label = (t: string) => <span className="xs strong muted" style={{ letterSpacing: '.3px' }}>{t}</span>;
  const unpaid = a.unpaid_now.n > 0 && (
    <Link to={`/hoa-don?d=${date}&chua-nhan=1`} className="row between small" style={{ color: 'var(--warn)', minHeight: 40, textDecoration: 'none' }}>
      <span>Bây giờ còn chưa nhận tiền: <b>{a.unpaid_now.n} đơn · {vnd(a.unpaid_now.vnd)}</b></span><Icon name="chev" size={16} />
    </Link>
  );
  if (!items.length) return unpaid || null;
  return (
    <div style={{ borderTop: '1px solid var(--border)', marginTop: 8, paddingTop: 8 }}>
      <div className="row between">
        {label(settled ? 'SAU KHI ĐẾM' : 'SAU KHI ĐẾM · CHƯA ĐẾM')}
        {settled && <span className="xs strong" style={{ color: 'var(--ink-brand)', display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="check" size={14} sw={2.4} />Đã gộp vào bàn giao {hm}</span>}
      </div>
      <AfterLines items={items} outAt={outAt} link />
      {!settled && (<>
        <div className="row between small" style={{ borderTop: '1px dashed var(--border)', paddingTop: 4, marginTop: 2 }}><b>Trong két bây giờ lẽ ra</b><b className="num">{vnd(counted + delta)}</b></div>
        <span className="xs muted">{vnd(counted).replace(' đ', '')} {a.topup_vnd ? 'sau khi bù' : 'đếm được'} {delta >= 0 ? '+' : '−'} {vnd(Math.abs(delta)).replace(' đ', '')} sau khi đếm</span>
        <div className="xs" style={{ marginTop: 8, background: '#f2f2f2', borderRadius: 10, padding: '8px 10px' }}>
          Khoản này vẫn tính vào tiền két. Nó được kiểm ở lần bàn giao tiền tới, hoặc chuyển vào két đầu ngày mai nếu chưa bàn giao. <b>Không phải làm lại báo cáo.</b>
        </div>
      </>)}
      {unpaid}
      {!settled && onRecount && <button className="btn secondary block" style={{ marginTop: 8 }} onClick={onRecount}>Đếm lại</button>}
    </div>
  );
}

/** Từng khoản đổi sau giờ đếm. link: chạm là mở màn sửa của khoản đó (đang sửa báo cáo thì không, vì rời màn là mất số tiền). */
export function AfterLines({ items, outAt = null, link }: { items: AfterCount['items']; outAt?: string | null; link?: boolean }) {
  return (
    <>
      {items.map((x, i) => {
        const tag = afterTag(x, outAt);
        const body = (<>
          <span className="xs muted" style={{ width: 38, flex: 'none' }}>{afterTime(x)}</span>
          <span style={{ flex: 1, minWidth: 0 }} className="small">{afterLabel(x)}{tag && <><br /><span className="xs" style={{ background: '#f2f2f2', borderRadius: 6, padding: '1px 6px' }}>{tag}</span></>}</span>
          <b className="num small" style={{ whiteSpace: 'nowrap', color: x.amount_vnd < 0 ? 'var(--danger)' : undefined }}>{x.amount_vnd > 0 ? '+' : '−'}{vnd(Math.abs(x.amount_vnd)).replace(' đ', '')}</b>
        </>);
        // SD34: chạm một khoản là mở đúng màn sửa của khoản đó
        const to = link && timingPath(x.order_id ? 'order' : x.ref_kind, x.order_id || x.ref_id);
        return to
          ? <Link key={i} to={to} className="row" style={{ gap: 8, minHeight: 44, color: 'inherit', textDecoration: 'none', alignItems: 'center' }}>{body}<Icon name="chev" size={16} /></Link>
          : <div key={i} className="row" style={{ gap: 8, minHeight: 36, alignItems: 'center' }}>{body}</div>;
      })}
    </>
  );
}

/** Dòng "Chưa nhận tiền lúc đếm" (K8, BL05): không tính vào lẽ ra trong hộp */
export function UnpaidAtCount({ a, date }: { a: AfterCount; date: string }) {
  if (!a.unpaid_at_count.n) return null;
  return (
    <Link to={`/hoa-don?d=${date}&chua-nhan=1`} className="row between small" style={{ color: 'var(--warn)', minHeight: 40, textDecoration: 'none' }}>
      <span>Chưa nhận tiền lúc đếm: <b>{a.unpaid_at_count.n} đơn · {vnd(a.unpaid_at_count.vnd)}</b><br /><span className="xs muted">Không tính vào lẽ ra trong hộp</span></span>
      <Icon name="chev" size={16} />
    </Link>
  );
}
