import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { hm, dayOf, cupCount, fetchTransfers, groupOf, waitingToReceive, type Transfer } from '../lib/transfers';
import { ddmm, vnToday } from '../lib/format';
import { pendingSize } from '../lib/saleStock';
import { Icon } from './ui';

/** Phiếu gửi tới chi nhánh mà chưa bấm nhận. null: đang tải hoặc không tải được (chỉ là nhắc nên không báo lỗi). */
export function useWaiting(outletId: string | undefined): Transfer[] | null {
  const [list, setList] = useState<{ id: string; rows: Transfer[] } | null>(null);
  useEffect(() => {
    if (!outletId) return;
    let on = true;
    fetchTransfers(outletId).then((t) => on && setList({ id: outletId, rows: waitingToReceive(t) })).catch(() => undefined);
    return () => { on = false; };
  }, [outletId]);
  return list && list.id === outletId ? list.rows : null;
}

/** "12 ly, 3 loại vật tư" */
const size = (t: Transfer) => { const pack = t.lines.filter((l) => groupOf(l) === 'pack').length; return pendingSize({ cups: cupCount(t.lines), packs: pack, foods: t.lines.filter((l) => !l.product_id).length - pack }); };

export const TruckBox = () => <span className="ico-box" style={{ flexShrink: 0, background: '#fff1e0', color: 'var(--warn)' }}><Icon name="truck" size={20} /></span>;

/**
 * Nhắc nhận hàng trước khi bán (thiết kế NH01–NH03, Tùng 24/12 17:07) ở Ghi đầu ngày và Chụp ảnh cơ sở. Chỉ nhắc, không chặn.
 * later: chưa phải lúc nhận (đang chấm công), chỉ báo trước, không có nút.
 */
export default function ReceiveFirst({ rows, later }: { rows: Transfer[] | null; later?: string }) {
  if (!rows?.length) return null;
  const t = rows[0], today = vnToday(), more = rows.length - 1;
  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, border: '1.5px solid var(--warn)' }}>
      <span className="row" style={{ gap: 10 }}>
        <TruckBox />
        <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span className="strong">{t.from_model === 'KITCHEN' ? 'Bếp' : t.from_name} giao hàng, chưa nhận</span>
          <span className="small muted">{t.code} · {t.from_name} gửi {hm(t.created_at)}{dayOf(t.created_at) === today ? '' : ` ngày ${ddmm(dayOf(t.created_at))}`}</span>
          <span className="small muted">{size(t)}{more ? ` · và ${more} phiếu khác` : ''}</span>
        </span>
      </span>
      {later ? <span className="small strong" style={{ color: 'var(--warn)' }}>{later}</span> : (
        <>
          <span className="small">Nhận trước khi bán ly đầu tiên thì kho mới trừ đúng.</span>
          <Link to={more ? '/giao-hang' : `/giao-hang/${t.id}`} className="btn" style={{ minHeight: 42 }}>Nhận hàng</Link>
        </>
      )}
    </section>
  );
}
