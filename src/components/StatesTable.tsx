import { Link } from 'react-router-dom';
import { directByState, type KitchenStates } from '../lib/kitchenStates';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');

/**
 * Bảng kho theo loại (thiết kế KH07, KH10): mỗi nguyên liệu một dòng, 4 cột Khô · Đã ngâm · Đã nấu · Cấp đông (gam),
 * dưới là phần nhập thẳng hàng trung gian 30 ngày để chú ý (Tùng 10/12 09:38). Bấm một ô mở màn mặt hàng đó.
 */
export default function StatesTable({ data }: { data: KitchenStates }) {
  const cell = (v: number | null, id: string | null, hint?: string) => {
    const st: React.CSSProperties = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', padding: '7px 0 7px 6px', ...(v != null && v < 0 ? { color: 'var(--danger)' } : {}), ...(v == null ? { color: 'var(--ink-muted)' } : {}) };
    const t = v == null ? (hint || '–') : g(v);
    return <td style={st}>{id && v != null ? <Link to={`/kho/${id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{t}</Link> : t}</td>;
  };
  const direct = directByState(data.direct);
  return (
    <>
      <section className="card">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr className="muted">{['Gam', 'Gốc', 'Sơ chế', 'Sẵn dùng', 'Cấp đông'].map((h, i) => <th key={h} style={{ fontWeight: 600, textAlign: i ? 'right' : 'left', padding: '4px 0 4px 6px', paddingLeft: i ? 6 : 0 }}>{h}</th>)}</tr></thead>
          <tbody>
            {data.items.map((r) => (
              <tr key={r.ingredient_id} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={{ padding: '7px 0' }}>{r.name}</td>
                {cell(r.dry, r.ingredient_id)}
                {cell(r.soaked ?? (r.needs_soak ? 0 : null), r.soaked_id, 'không ngâm')}
                {cell(r.cooked, r.cooked_id)}
                {cell(r.frozen, r.frozen_id)}
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && <span className="small muted">Chưa có loại hạt nào bếp nấu hoặc cần ngâm.</span>}
        <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Bấm một số để mở mặt hàng đó. Số âm tô đỏ: đã lấy ra nhiều hơn sổ đang có.</span>
      </section>
      <section className="card">
        <div className="strong" style={{ marginBottom: 4 }}>Nhập thẳng hàng trung gian · 30 ngày</div>
        {direct.map((d) => (
          <div key={d.state} className="row between small" style={{ padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ display: 'flex', flexDirection: 'column' }}><span>{d.label}</span>{d.rows.length > 0 && <span className="xs muted">{d.rows.map((x) => `${x.name} ${g(x.qty)}`).join(' · ')}</span>}</span>
            <strong className="num">{g(d.total)} g</strong>
          </div>
        ))}
        <span className="xs" style={{ display: 'block', marginTop: 6, color: 'var(--warn)' }}>Bình thường chỉ nhập hàng khô rồi ngâm, nấu. Số ở đây là hàng trung gian nhập thẳng, để chú ý.</span>
      </section>
    </>
  );
}
