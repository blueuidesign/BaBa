import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { GROUPS, useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { fetchOrgSettings } from '../lib/settings';
import { ddmm, num, unitLabel, uuid, vnd, vnToday } from '../lib/format';
import { Header, Icon, Nav, NumberField, confirmDialog, reasonDialog } from '../components/ui';

type Line = { key: string; ingredient_id: string; qty: string; price: string; expires: string; /** ngày nấu, chỉ dòng đồ đã nấu */ cooked_on?: string };

/** Cộng ngày cho chuỗi yyyy-mm-dd */
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export default function Purchase() {
  const { outlet, catalog, bump, canManage } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  // Sửa phiếu (Tùng 09/12 18:58, 0130): ?sua=<id phiếu>; lưu = hủy phiếu cũ rồi ghi phiếu mới, phải có lý do
  const editId = params.get('sua');
  const [loaded, setLoaded] = useState<string | null>(null);
  // Loại phiếu (Tùng 09/12 21:05): nhập vào kho hàng gốc hay kho đồ đã nấu; đổi loại thì mọi dòng đổi theo
  const [kind, setKind] = useState<'raw' | 'cooked'>(params.get('loai') === 'da-nau' ? 'cooked' : 'raw');
  const [supplier, setSupplier] = useState<string>('');
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(vnToday());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastSaved, setLastSaved] = useState<{ sig: string; at: number } | null>(() => JSON.parse(sessionStorage.getItem('kho-baba-last-purchase') || 'null'));

  // Nhập đồ đã nấu (Tùng 09/12 20:18): hiếm dùng, để đưa vào kho đồ đã nấu từ trước. Hạn bán = ngày nấu + số ngày bán đồ nấu ở Thiết lập
  const { data: sellDays } = useLoad(async (oid) => (await fetchOrgSettings(oid)).kitchen.cooked_sell_days, []);
  const { data: sups } = useLoad(async (oid) => (await supabase.from('suppliers').select('id,name').eq('outlet_id', oid).order('name')).data || []);

  useEffect(() => {
    const vt = params.get('vt');
    if (vt && !lines.length) setLines([{ key: uuid(), ingredient_id: vt, qty: '', price: '', expires: '' }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    if (!editId || loaded === editId) return;
    (async () => {
      const { data } = await supabase.from('purchases').select('id,business_date,supplier_id,note,status,purchase_lines(ingredient_id,qty,unit_cost_vnd,expires_at)').eq('id', editId).maybeSingle();
      if (!data) return setErr('Không tìm thấy phiếu nhập này.');
      if (data.status !== 'posted') setErr('Phiếu này đã được hủy hoặc đã sửa, không sửa tiếp được.');
      setSupplier(data.supplier_id || '');
      setDate(data.business_date);
      setNote(data.note || '');
      setLines(((data as any).purchase_lines || []).map((l: any) => ({
        key: uuid(), ingredient_id: l.ingredient_id, qty: String(Number(l.qty)),
        price: l.unit_cost_vnd != null ? String(Math.round(Number(l.qty) * l.unit_cost_vnd)) : '', expires: l.expires_at || '',
        cooked_on: catalog?.ingredientById[l.ingredient_id]?.cooked_of && l.expires_at ? addDays(l.expires_at, -(sellDays ?? 2)) : undefined
      })));
      const ls = (data as any).purchase_lines || [];
      if (ls.length && ls.every((l: any) => catalog?.ingredientById[l.ingredient_id]?.cooked_of)) setKind('cooked');
      setLoaded(editId);
    })();
  }, [editId, loaded]);

  if (!outlet || !catalog) return null;
  const buyable = catalog.ingredients.filter((i) => i.kind === 'purchased');
  const cookedItems = catalog.ingredients.filter((i) => !!i.cooked_of);
  const isCooked = (id: string) => !!catalog.ingredientById[id]?.cooked_of;
  const days = sellDays ?? 2;
  const cookedExpiry = (l: Line) => addDays(l.cooked_on || date, days);
  const twinOf = (id: string) => {
    const i = catalog.ingredientById[id];
    if (!i) return undefined;
    return i.cooked_of ? catalog.ingredientById[i.cooked_of] : cookedItems.find((c) => c.cooked_of === i.id);
  };
  function switchKind(k: 'raw' | 'cooked') {
    if (k === kind) return;
    setKind(k);
    setLines((ls) => ls.map((l) => {
      if (!l.ingredient_id || isCooked(l.ingredient_id) === (k === 'cooked')) return l;
      const t = twinOf(l.ingredient_id);
      return t ? { ...l, ingredient_id: t.id, expires: '', cooked_on: k === 'cooked' ? l.cooked_on || date : undefined } : l;
    }));
  }
  const mismatched = lines.filter((l) => l.ingredient_id && isCooked(l.ingredient_id) !== (kind === 'cooked'));
  const total = lines.reduce((s, l) => s + (Number(l.price) || 0), 0);
  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function save(force = false) {
    setErr(null);
    const valid = lines.filter((l) => l.ingredient_id && Number(l.qty) > 0);
    if (!valid.length) return setErr('Thêm ít nhất một vật tư có số lượng.');
    if (mismatched.length) return setErr(`Phiếu đang chọn nhập vào kho ${kind === 'cooked' ? 'đồ đã nấu' : 'hàng gốc'}, nhưng còn dòng khác loại. Sửa hoặc bỏ dòng đó rồi lưu.`);
    const payloadLines = valid.map((l) => {
      // Số lượng nhập theo đơn vị kho (gam, ml, cái), không theo kg (Tùng 09/12 18:58)
      const stockQty = Number(l.qty);
      return {
        ingredient_id: l.ingredient_id,
        qty: stockQty,
        unit_cost_vnd: l.price ? Math.round(Number(l.price) / stockQty) : null,
        expires_at: isCooked(l.ingredient_id) ? cookedExpiry(l) : l.expires || null
      };
    });
    const sig = JSON.stringify(payloadLines.map((l) => [l.ingredient_id, l.qty]));
    const cookedLines = valid.filter((l) => isCooked(l.ingredient_id));
    if (cookedLines.length && !(await confirmDialog({
      title: 'Chắc chắn nhập đồ đã nấu?', tone: 'warn', ok: 'Đúng, nhập vào kho', cancel: 'Xem lại',
      text: <>Chỉ dùng để đưa vào kho đồ đã nấu từ trước. Đồ nấu hằng ngày ghi ở Mẻ nấu, không nhập ở đây.<br /><br />
        {cookedLines.map((l) => `${catalog!.ingredientById[l.ingredient_id].name}: ${num(Number(l.qty))} g, hạn bán ${ddmm(cookedExpiry(l))}`).join(' · ')}</>
    }))) return;
    if (editId) {
      const why = await reasonDialog({
        title: 'Lưu phiếu đã sửa?', text: 'Phiếu cũ sẽ hủy (kho và chi phí trừ lại), phiếu mới ghi theo số vừa sửa.', ok: 'Lưu', cancel: 'Thôi',
        reason: { label: 'Lý do sửa', placeholder: 'Vd: gõ nhầm số gam', required: true }
      });
      if (!why?.trim()) return;
      setBusy(true);
      const { error } = await supabase.rpc('fn_edit_purchase', {
        p_id: editId, p_reason: why.trim(),
        p: { client_id: uuid(), business_date: date, supplier_id: supplier || null, note: note || null, total_vnd: total || null, lines: payloadLines }
      });
      setBusy(false);
      if (error) return setErr(errorText(error));
      bump();
      return nav('/kho/nhap/phieu', { replace: true });
    }
    if (!force && lastSaved && lastSaved.sig === sig && Date.now() - lastSaved.at < 120000) {
      if (!(await confirmDialog({ title: 'Nhập thêm lần nữa?', text: 'Bạn vừa nhập giống hệt cách đây chưa tới 2 phút. Nếu đây là lần mua khác thì cứ nhập.', ok: 'Vẫn nhập', cancel: 'Thôi' }))) return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('fn_post_purchase', {
      p: { outlet_id: outlet!.id, client_id: uuid(), business_date: date, supplier_id: supplier || null, note: note || null, total_vnd: total || null, lines: payloadLines }
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    const ls = { sig, at: Date.now() };
    sessionStorage.setItem('kho-baba-last-purchase', JSON.stringify(ls));
    setLastSaved(ls);
    bump();
    nav('/kho', { replace: true });
  }

  return (
    <div className="screen">
      <Header title={editId ? 'Sửa phiếu nhập' : 'Nhập hàng'} back={editId ? '/kho/nhap/phieu' : '/kho'} sub={outlet.name}
        right={editId ? undefined : <Link to="/kho/nhap/phieu" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', paddingRight: 6 }}>Phiếu đã nhập ›</Link>} />
      {editId && !canManage && <p className="err" style={{ margin: '8px 16px 0' }}>Chỉ chủ cơ sở sửa được phiếu nhập.</p>}
      <main className="main with-bar">
        {cookedItems.length > 0 && (
          <section className="card">
            <div className="h2">Nhập vào kho</div>
            <div className="seg" role="tablist" aria-label="Loại phiếu nhập">
              <button type="button" className={kind === 'raw' ? 'on' : ''} onClick={() => switchKind('raw')}>Hàng gốc</button>
              <button type="button" className={kind === 'cooked' ? 'on' : ''} onClick={() => switchKind('cooked')}>Đồ đã nấu</button>
            </div>
            {kind === 'cooked' && <span className="xs muted">Hiếm dùng: đưa vào kho đồ đã nấu từ trước. Đồ nấu hằng ngày ghi ở Mẻ nấu. Giá để trống hoặc 0 cũng được.</span>}
            {mismatched.length > 0 && (
              <span className="xs err">{mismatched.map((l) => catalog.ingredientById[l.ingredient_id]?.name).join(', ')} chưa có mặt hàng {kind === 'cooked' ? 'đã nấu' : 'gốc'} tương ứng, sửa hoặc bỏ dòng này.</span>
            )}
          </section>
        )}
        <section className="card">
          <div className="h2">Nhà cung cấp</div>
          <div className="chips wrap">
            {(sups || []).map((s: any) => (
              <button key={s.id} className={`chip ${supplier === s.id ? 'on' : ''}`} onClick={() => setSupplier(supplier === s.id ? '' : s.id)}>
                {s.name}
              </button>
            ))}
            {!(sups || []).length && <span className="small muted">Chưa có nhà cung cấp; gán ở trang chi tiết vật tư.</span>}
          </div>
        </section>

        <section className="card">
          {lines.map((l) => {
            const ing = catalog.ingredientById[l.ingredient_id];
            // Hàng mua theo kg vẫn nhập bằng gam; dòng phụ đổi ra kg và giá mỗi kg để dễ đối chiếu hóa đơn
            const perKg = ing && ing.unit === 'g' && ing.purchase_factor === 1000;
            const q = Number(l.qty) || 0;
            const conv = ing && q ? [perKg ? `= ${num(q / 1000, 3)} kg` : '', l.price ? `giá ${vnd(perKg ? (Number(l.price) / q) * 1000 : Number(l.price) / q)}/${perKg ? 'kg' : unitLabel(ing.unit)}` : ''].filter(Boolean).join(' · ') : '';
            return (
              <div key={l.key} style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
                <div className="row">
                  <select className="input sm grow" value={l.ingredient_id} onChange={(e) => update(l.key, { ingredient_id: e.target.value })} aria-label="Vật tư">
                    <option value="">Chọn vật tư…</option>
                    {kind === 'raw' && GROUPS.filter((g) => g.id !== 'made').map((g) => (
                      <optgroup key={g.id} label={g.name}>
                        {buyable
                          .filter((i) => i.grp === g.id)
                          .map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                    {kind === 'cooked' && (
                      <optgroup label="Đồ đã nấu">
                        {cookedItems.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button className="icon-btn" aria-label="Bỏ dòng này" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                    <Icon name="x" size={18} sw={2} />
                  </button>
                </div>
                <div className="row">
                  <NumberField value={l.qty} onChange={(v) => update(l.key, { qty: v })} unit={ing ? unitLabel(ing.unit) : ''} label="Số lượng" width={140} decimals />
                  <NumberField value={l.price} onChange={(v) => update(l.key, { price: v })} unit="đ" label="Thành tiền (không bắt buộc)" width={160} />
                </div>
                {conv && <span className="small muted num">{conv}</span>}
                {ing?.cooked_of && (
                  <>
                    <label className="row small">
                      <span className="grow muted">Ngày nấu</span>
                      <input type="date" className="input sm" style={{ width: 170 }} value={l.cooked_on || date} max={vnToday()} onChange={(e) => update(l.key, { cooked_on: e.target.value })} />
                    </label>
                    <span className="xs muted">Hạn bán {ddmm(cookedExpiry(l))}.</span>
                  </>
                )}
                {!ing?.cooked_of && ing?.shelf_days != null && (
                  <label className="row small">
                    <span className="grow muted">Hạn dùng (không bắt buộc)</span>
                    <input type="date" className="input sm" style={{ width: 170 }} value={l.expires} onChange={(e) => update(l.key, { expires: e.target.value })} />
                  </label>
                )}
              </div>
            );
          })}
          <button className="btn secondary block" onClick={() => setLines((ls) => [...ls, { key: uuid(), ingredient_id: '', qty: '', price: '', expires: '' }])}>
            <Icon name="plus" size={20} sw={2.2} /> Thêm vật tư
          </button>
          <p className="xs muted">Thành tiền không bắt buộc. Dòng có thành tiền sẽ tự ghi vào Chi phí theo nhóm của món: nguyên liệu chính, phụ liệu hoặc vật tư tiêu hao. Không cần ghi lại ở màn Chi phí.</p>
        </section>

        <section className="card">
          <label className="field">
            <span className="label">Ngày nhập</span>
            <input type="date" className="input sm" value={date} max={vnToday()} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Ghi chú</span>
            <input className="input sm" placeholder="Số lô, người giao, chứng từ…" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </section>
      </main>
      <div className="bar">
        {err && <span className="err">{err}</span>}
        <div className="bar-row">
          <div className="bar-total">
            <span className="label">{lines.filter((l) => l.ingredient_id).length} vật tư</span>
            <span className="value">{vnd(total)}</span>
          </div>
          <button className="btn lg" disabled={busy || (!!editId && (!canManage || loaded !== editId))} onClick={() => save()}>
            <Icon name="check" size={22} sw={2.2} /> {busy ? 'Đang lưu…' : editId ? 'Lưu phiếu' : 'Thêm vào kho'}
          </button>
        </div>
      </div>
      <Nav />
    </div>
  );
}
