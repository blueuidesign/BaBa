import { ddmm, num, timeHM } from '../lib/format';
import { Icon } from './ui';

/** Kết quả fn_purchase_checked (0222): lần kiểm đầu tiên sau phiếu của từng mặt hàng. */
export type CheckedRow = { ingredient_id: string; qty: number; kind: 'weigh' | 'count' | 'syrup'; at: string; day: string; /** một đơn vị của mặt hàng bằng bao nhiêu gam gốc */ factor: number; diff: number | null };
const KIND = { weigh: 'lần cân', count: 'lần kiểm kho', syrup: 'lần kiểm nước đường' };
const word = (d: number, unit: string) => (Math.abs(d) < 0.05 ? 'khớp' : `${d < 0 ? 'thiếu' : 'thừa'} ${num(Math.round(Math.abs(d) * 10) / 10)} ${unit}`);

/** Lệch của lần kiểm sau khi sửa phiếu: nhập thêm bao nhiêu thì lẽ ra còn tăng bấy nhiêu, nên lệch giảm bấy nhiêu. */
export const diffAfter = (r: CheckedRow, newQty: number) => (r.diff ?? 0) - (newQty - Number(r.qty)) * Number(r.factor);

/** SB06: sửa phiếu nhập có trước lần cân thì kho giữ nguyên số đã cân, chỉ lệch của lần cân đó đổi. */
export default function PurchaseChecked({ rows, lines, kind, kindOf, dryOf, nameOf, unitOf }: {
  rows: CheckedRow[]; lines: { ingredient_id: string; qty: string }[]; kind: string; kindOf: (id: string) => string; dryOf: (id: string) => string; nameOf: (id: string) => string; unitOf: (id: string) => string;
}) {
  const list = rows.map((r) => {
    // Dòng trên màn ghi theo tên hàng gốc; đổi sang loại kho khác thì mặt hàng cũ coi như bỏ khỏi phiếu
    const qty = kindOf(r.ingredient_id) === kind ? lines.filter((l) => l.ingredient_id === dryOf(r.ingredient_id)).reduce((s, l) => s + (Number(l.qty) || 0), 0) : 0;
    return { r, qty, changed: Math.abs(qty - Number(r.qty)) > 0.001 };
  }).filter((x) => x.changed);
  if (!list.length) return null;
  return (
    <section className="card" style={{ gap: 6 }}>
      <div className="row" style={{ gap: 8 }}><Icon name="scale" size={18} sw={2} /><strong>Phiếu này có trước lần cân, kiểm kho</strong></div>
      <span className="small muted">Kho đã lấy theo số cân thật nên không cộng, trừ thêm. Chỉ phần lệch của lần đó được tính lại.</span>
      {list.map(({ r, qty }) => (
        <div key={r.ingredient_id} className="small" style={{ borderTop: '1px solid var(--border)', paddingTop: 6, display: 'grid', gap: 2 }}>
          <div className="row between" style={{ gap: 8 }}><b>{nameOf(r.ingredient_id)}</b><span className="num">{num(Number(r.qty))} → {num(qty)} {unitOf(r.ingredient_id)}</span></div>
          <div className="row between"><span className="muted">Kho</span><span>giữ nguyên</span></div>
          {r.diff != null && <div className="row between" style={{ gap: 8 }}><span className="muted">Lệch {KIND[r.kind]} {timeHM(r.at)} {ddmm(r.day)}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{word(r.diff, unitOf(r.ingredient_id))} → <b>{word(diffAfter(r, qty), unitOf(r.ingredient_id))}</b></span></div>}
        </div>
      ))}
    </section>
  );
}
