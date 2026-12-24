import { useState } from 'react';
import { ddmm, vnToday } from '../lib/format';
import { birthText, nameKey, phoneText, sameName, searchCustomers, type Customer, type CustomerList } from '../lib/customers';
import CustomerSheet, { type Info } from './CustomerSheet';
import { Icon } from './ui';

/** Khách của đơn: chưa chọn hồ sơ thì chỉ có tên đang gõ (info null). */
export type CustomerPick = { name: string; info: (Info & { orders?: number; far?: boolean }) | null };
export const NO_CUSTOMER: CustomerPick = { name: '', info: null };

/** Khách gửi kèm đơn. Gõ tên mà không chọn (K5): trùng một khách thì gắn khách đó, trùng nhiều thì báo để chọn, tên mới thì máy chủ tạo hồ sơ. */
export function pickPayload(p: CustomerPick, list: Customer[]): { customer_name?: string; customer_id?: string } | { error: string } {
  if (p.info) return { customer_name: p.name.trim() || p.info.name, customer_id: p.info.id };
  if (!nameKey(p.name)) return {};
  const same = sameName(list, p.name);
  if (same.length > 1) return { error: `Có ${same.length} khách cùng tên “${p.name.trim()}”. Chọn đúng khách trong danh sách rồi lưu.` };
  return { customer_name: p.name.trim(), ...(same.length ? { customer_id: same[0].id } : {}) };
}

/** Ô chọn khách ở Rà soát đơn và Sửa đơn (0216, thiết kế KQ01–KQ04). */
export default function CustomerPicker({ outletId, data, value, onChange, onSaved }: {
  outletId: string; data: CustomerList | null; value: CustomerPick; onChange: (p: CustomerPick) => void; onSaved?: () => void;
}) {
  const [sheet, setSheet] = useState<'new' | 'edit' | null>(null);
  const list = data?.rows || [];
  const today = vnToday();
  const q = value.name.trim();
  const hits = q ? searchCustomers(list, q).slice(0, 5) : list.slice(0, 6);
  const pick = (c: Customer) => onChange({ name: c.name, info: c });
  const bought = (c: Customer) => (c.orders ? `mua ${c.orders} lần${c.last ? `, gần nhất ${c.last === today ? 'hôm nay' : ddmm(c.last)}` : ''}` : 'chưa mua');
  const cur = value.info;
  const missing = cur && !cur.far ? [!cur.phone && 'số điện thoại', !cur.birth_day && 'ngày sinh'].filter(Boolean).join(', ') : '';
  return (
    <section className="card">
      <div className="h2">Khách hàng</div>
      {cur ? (
        <>
          <div className="row" style={{ gap: 10, padding: '10px 12px', border: '1.5px solid var(--brand)', borderRadius: 14 }}>
            <span className="ico-box"><Icon name="user" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span className="strong">{cur.name}</span>
              <span className="small muted">{[cur.far ? '' : phoneText(cur.phone) || 'Chưa có số điện thoại', birthText(cur) && `sinh ${birthText(cur)}`, cur.far ? 'Lần đầu mua ở chi nhánh này' : cur.orders ? `đã mua ${cur.orders} lần` : ''].filter(Boolean).join(' · ')}</span>
            </span>
            <button type="button" className="icon-btn" aria-label="Bỏ chọn khách" onClick={() => onChange(NO_CUSTOMER)}><Icon name="x" size={20} /></button>
          </div>
          {data?.on && missing && <button type="button" className="btn quiet" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => setSheet('edit')}><Icon name="plus" size={18} sw={2.2} /> Thêm {missing}</button>}
        </>
      ) : (
        <>
          <label className="input-wrap">
            <Icon name="user" size={20} style={{ color: 'var(--ink-muted)' }} />
            <input value={value.name} onChange={(e) => onChange({ name: e.target.value, info: null })} placeholder="Tên hoặc số điện thoại" aria-label="Tên hoặc số điện thoại khách" maxLength={60} autoComplete="off" enterKeyHint="done" style={{ textAlign: 'left' }} />
            {value.name && <button type="button" className="icon-btn" style={{ width: 32, height: 32 }} aria-label="Xóa tên khách" onClick={() => onChange(NO_CUSTOMER)}><Icon name="x" size={18} sw={2} /></button>}
          </label>
          {!q && <span className="xs muted">Để trống nếu là khách lẻ.</span>}
          {!q && hits.length > 0 && (
            <>
              <span className="xs strong muted">Khách quen gần đây</span>
              <div className="chips wrap">
                {hits.map((c) => <button key={c.id} type="button" className="chip" style={{ minHeight: 36, fontSize: 14 }} onClick={() => pick(c)}>{c.name}</button>)}
              </div>
            </>
          )}
          {q && (hits.length > 0 || data?.on) && (
            <div className="suggest-list" role="listbox" aria-label="Khách có sẵn">
              {hits.map((c) => (
                <button key={c.id} type="button" role="option" aria-selected={false} onClick={() => pick(c)}>
                  <span className="strong">{c.name}</span>
                  <span className="xs muted">{phoneText(c.phone) || 'Chưa có số điện thoại'} · {bought(c)}</span>
                </button>
              ))}
              {data?.on && (
                <button type="button" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 8 }} onClick={() => setSheet('new')}>
                  <Icon name="plus" size={18} sw={2.2} style={{ color: 'var(--ink-brand)' }} />
                  <span className="strong" style={{ color: 'var(--ink-brand)' }}>Thêm khách mới “{q}”</span>
                </button>
              )}
            </div>
          )}
        </>
      )}
      {sheet && (
        <CustomerSheet outletId={outletId} cur={sheet === 'edit' && cur ? cur : undefined} name={q} saveLabel={sheet === 'new' ? 'Lưu khách, chọn cho đơn này' : 'Lưu'}
          useLabel={(n) => `Dùng khách ${n}`} onClose={() => setSheet(null)}
          onUse={(f) => { setSheet(null); const c = list.find((x) => x.id === f.id); onChange({ name: f.name, info: c || { id: f.id, name: f.name, phone: null, birth_day: null, birth_month: null, birth_year: null, far: true } }); }}
          onSaved={(c) => { setSheet(null); onChange({ name: sheet === 'edit' ? value.name : c.name, info: { ...(cur || {}), ...c } }); onSaved?.(); }} />
      )}
    </section>
  );
}
