import { useEffect, useState } from 'react';
import { errorText, supabase } from '../lib/supabase';
import { formError, phoneOf, type Customer, type CustomerForm } from '../lib/customers';
import { uuid, vnToday } from '../lib/format';
import { Icon } from './ui';

export type Info = Pick<Customer, 'id' | 'name' | 'phone' | 'birth_day' | 'birth_month' | 'birth_year'>;
type Found = { id: string; name: string; here: boolean; outlets: string[] };

/**
 * Thêm hoặc sửa hồ sơ khách (0216, thiết kế KQ02, KQ03, KQ08). Gõ đủ số điện thoại thì hỏi máy chủ số đã có ở khách nào,
 * để khách mua ở chi nhánh thứ hai không bị tạo hồ sơ trùng.
 */
export default function CustomerSheet({ outletId, cur, name = '', consented = false, saveLabel = 'Lưu', useLabel, note, onUse, onClose, onSaved }: {
  outletId: string; cur?: Info; name?: string; consented?: boolean; saveLabel?: string; useLabel: (name: string) => string; note?: string;
  onUse: (f: Found) => void; onClose: () => void; onSaved: (c: Info) => void;
}) {
  const [f, setF] = useState<CustomerForm>(() => {
    // Ô tìm khách nhận cả số điện thoại: gõ số rồi bấm thêm thì số vào đúng ô
    const phone = !cur && phoneOf(name);
    return {
      name: cur?.name || (phone ? '' : name), phone: cur?.phone || (phone ? name : ''),
      day: cur?.birth_day ? String(cur.birth_day) : '', month: cur?.birth_month ? String(cur.birth_month) : '', year: cur?.birth_year ? String(cur.birth_year) : '',
      consent: consented || !!cur?.phone || !!cur?.birth_day
    };
  });
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [clientId] = useState(uuid);
  const set = (p: Partial<CustomerForm>) => { setErr(null); setF((x) => ({ ...x, ...p })); };

  const phone = phoneOf(f.phone);
  useEffect(() => {
    setFound(null);
    if (!phone || phone === cur?.phone) return;
    let live = true;
    supabase.rpc('fn_customer_by_phone', { p_outlet: outletId, p_phone: phone }).then(({ data }) => {
      if (live && data && (data as Found).id !== cur?.id) setFound(data as Found);
    });
    return () => { live = false; };
  }, [phone, outletId, cur?.id, cur?.phone]);

  async function save() {
    const e = formError(f, vnToday());
    if (e) return setErr(e);
    setBusy(true);
    const { data, error } = await supabase.rpc('fn_save_customer', { p: {
      ...(cur ? { id: cur.id } : { client_id: clientId }), outlet_id: outletId, name: f.name.trim(), phone: f.phone.trim(),
      birth_day: f.day, birth_month: f.month, birth_year: f.year, consent: f.consent
    } });
    setBusy(false);
    if (error) return setErr(errorText(error));
    onSaved(data as Info);
  }

  const left = { textAlign: 'left' as const };
  const num = (k: 'day' | 'month' | 'year', label: string, max: number) => (
    <label className="input-wrap"><input style={left} inputMode="numeric" value={f[k]} placeholder={label} aria-label={`${label} sinh`} maxLength={max} onChange={(e) => set({ [k]: e.target.value.replace(/\D/g, '') })} /></label>
  );
  const needConsent = !!f.phone.trim() || !!f.day || !!f.month;
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-labelledby="cus-t">
        <div className="row between" style={{ minHeight: 32 }}>
          <h2 id="cus-t" style={{ fontSize: 18 }}>{cur ? 'Sửa thông tin khách' : 'Khách mới'}</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose}><Icon name="x" size={20} /></button>
        </div>
        <div className="field"><span className="label">Tên khách</span>
          <label className="input-wrap"><input style={left} value={f.name} onChange={(e) => set({ name: e.target.value })} aria-label="Tên khách" maxLength={60} autoComplete="off" /></label>
          {cur && <span className="xs muted">Đơn cũ vẫn giữ tên đã ghi lúc bán.</span>}
        </div>
        <div className="field"><span className="label">Số điện thoại</span>
          <label className="input-wrap" style={found ? { borderColor: 'var(--warn)' } : undefined}><input style={left} type="tel" inputMode="tel" value={f.phone} placeholder="Không bắt buộc" onChange={(e) => set({ phone: e.target.value })} aria-label="Số điện thoại" maxLength={16} autoComplete="off" /></label>
        </div>
        {found ? (
          <>
            <div className="alert warn"><Icon name="user" size={20} />
              <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="strong">Số này đã có: {found.name}</span>
                <span>Khách của {found.outlets.join(', ')}. Một số điện thoại chỉ thuộc một khách.</span>
              </span>
            </div>
            <button type="button" className="btn lg block" onClick={() => onUse(found)}>{useLabel(found.name)}</button>
            <button type="button" className="btn secondary block" onClick={() => set({ phone: '' })}>Gõ lại số khác</button>
          </>
        ) : (
          <>
            <div className="field"><span className="label">Ngày sinh</span>
              <div className="grid3">{num('day', 'Ngày', 2)}{num('month', 'Tháng', 2)}{num('year', 'Năm', 4)}</div>
              <span className="xs muted">Không biết năm thì để trống ô Năm.</span>
            </div>
            {needConsent && (
              <button type="button" role="checkbox" aria-checked={f.consent} className="row" onClick={() => set({ consent: !f.consent })}
                style={{ gap: 10, minHeight: 44, border: 0, background: 'transparent', padding: 0, textAlign: 'left', color: 'var(--ink)', cursor: 'pointer' }}>
                <span style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
                  background: f.consent ? 'var(--brand)' : 'transparent', border: f.consent ? 0 : '1.5px solid var(--border-strong)' }}>{f.consent && <Icon name="check" size={16} sw={3} />}</span>
                <span className="small">Khách đồng ý cho lưu số và ngày sinh</span>
              </button>
            )}
            {note && <span className="xs muted">{note}</span>}
            {err && <span className="err" role="alert">{err}</span>}
            <button type="button" className="btn lg block" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : saveLabel}</button>
          </>
        )}
      </div>
    </>
  );
}
