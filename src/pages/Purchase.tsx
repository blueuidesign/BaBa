import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { GROUPS, useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { fetchOrgSettings } from '../lib/settings';
import { ddmm, num, unitLabel, uuid, vnd, vnToday } from '../lib/format';
import { Header, Icon, Nav, NumberField, confirmDialog, reasonDialog } from '../components/ui';
import { CashSourceField, tillOf, useCashSource, type CashSource } from '../components/CashSource';
import { BeforeCountAsk, useBeforeCount } from '../components/BeforeCountAsk';
import PurchaseChecked, { type CheckedRow } from '../components/PurchaseChecked';

type Line = { key: string; ingredient_id: string; qty: string; price: string; expires: string; /** ngày nấu, chỉ dòng đồ đã nấu */ cooked_on?: string };
/** Loại kho nhập vào (Tùng 10/12 09:38, KH06): Khô · Đã ngâm · Đã nấu · Cấp đông. Phiếu khác Khô thì dòng chọn loại hạt khô, lúc lưu đổi sang mặt hàng của loại đó. */
type Kind = 'dry' | 'soaked' | 'cooked' | 'frozen';
const KINDS: [Kind, string, string][] = [['dry', 'Gốc', 'kho'], ['soaked', 'Sơ chế', 'da-ngam'], ['cooked', 'Sẵn dùng', 'da-nau'], ['frozen', 'Cấp đông', 'cap-dong']];

/** Cộng ngày cho chuỗi yyyy-mm-dd */
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export default function Purchase() {
  const { outlet, catalog, bump, canManage } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  // Sửa phiếu (Tùng 09/12 18:58, 0130): ?sua=<id phiếu>; lưu = hủy phiếu cũ rồi ghi phiếu mới, phải có lý do
  const editId = params.get('sua');
  // Mở từ Kế hoạch nấu-giao thì lưu hay bấm quay lại đều về đúng chỗ đang làm dở (Tùng 25/12 16:06)
  const home = params.get('ve')?.startsWith('/bep/') ? params.get('ve')! : '/kho';
  const [loaded, setLoaded] = useState<string | null>(null);
  // Loại phiếu (Tùng 09/12 21:05; 10/12 10:06): bắt buộc chọn, mặc định Khô; mở từ tab nào của Tồn kho thì chọn sẵn loại đó
  const [kind, setKind] = useState<Kind>(KINDS.find((k) => k[2] === params.get('loai'))?.[0] || 'dry');
  const [supplier, setSupplier] = useState<string>('');
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(vnToday());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 0177 (Tùng 14/12 10:48, NT05): nguồn tiền chung cho cả phiếu; sửa phiếu thì điền sẵn nguồn đang lưu
  const src = useCashSource(outlet?.id);
  const total = lines.reduce((s, l) => s + (Number(l.price) || 0), 0);
  // 0206 (SD13): phiếu lấy tiền két, két ngày đó đã đếm thì hỏi như ở Thêm khoản chi
  const ask = useBeforeCount(total > 0 ? tillOf(src, outlet?.id) : null, date, total, editId || undefined);
  // Chọn nguồn tiền xong thì tắt câu báo chưa chọn
  useEffect(() => { setErr(null); }, [src.choice, src.till, ask.before]);
  // 0222 (SB06): dòng nào của phiếu đang sửa có trước lần cân, kiểm kho thì kho đã theo số thật
  const [checked, setChecked] = useState<CheckedRow[]>([]);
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
    if (!editId || !catalog || loaded === editId) return; // chờ danh mục, nếu không sẽ không biết phiếu là hàng gốc hay sẵn dùng
    supabase.rpc('fn_purchase_checked', { p_id: editId }).then(({ data }) => setChecked((data as CheckedRow[]) || []));
    (async () => {
      const { data } = await supabase.from('purchases').select('id,business_date,supplier_id,note,status,cash_source,fund_place,fund_skip,till_outlet_id,purchase_lines(ingredient_id,qty,unit_cost_vnd,expires_at)').eq('id', editId).maybeSingle();
      if (!data) return setErr('Không tìm thấy phiếu nhập này.');
      // Phiếu cũ chưa có nguồn tiền: lấy theo khoản chi của phiếu (cách tính cũ)
      const was = ((data as any).cash_source as CashSource | null)
        ?? await supabase.from('expenses').select('in_till').eq('purchase_id', editId).eq('status', 'active').limit(1).maybeSingle()
          .then(({ data: e }) => (e ? ((e as any).in_till ? 'till' : 'outside') as CashSource : null));
      if (was) src.load({ cash_source: was, fund_place: (data as any).fund_place, fund_skip: (data as any).fund_skip, till_outlet_id: (data as any).till_outlet_id });
      if (data.status !== 'posted') setErr('Phiếu này đã được hủy hoặc đã sửa, không sửa tiếp được.');
      setSupplier(data.supplier_id || '');
      setDate(data.business_date);
      setNote(data.note || '');
      setLines(((data as any).purchase_lines || []).map((l: any) => ({
        key: uuid(), ingredient_id: l.ingredient_id, qty: String(Number(l.qty)),
        price: l.unit_cost_vnd != null ? String(Math.round(Number(l.qty) * l.unit_cost_vnd)) : '', expires: l.expires_at || '',
        cooked_on: catalog?.ingredientById[l.ingredient_id]?.cooked_of && l.expires_at ? addDays(l.expires_at, -(sellDays ?? 2)) : undefined
      })).map((l: Line) => ({ ...l, ingredient_id: dryOf(l.ingredient_id) })));
      const ls = (data as any).purchase_lines || [];
      // Phiếu cũ: dòng là mặt hàng đã ngâm, đã nấu, cấp đông thì mở đúng loại đó, dòng hiện tên loại hạt khô
      const kinds = ls.map((l: any) => stateOf(l.ingredient_id));
      if (kinds.length && kinds.every((k: Kind) => k === kinds[0])) setKind(kinds[0]);
      setLoaded(editId);
    })();
  }, [editId, loaded, !!catalog]);

  function stateOf(id: string): Kind {
    const i = catalog?.ingredientById[id];
    return i?.soaked_of ? 'soaked' : i?.cooked_of ? 'cooked' : i?.frozen_of ? 'frozen' : 'dry';
  }
  function dryOf(id: string): string {
    const i = catalog?.ingredientById[id];
    if (!i) return id;
    if (i.soaked_of) return i.soaked_of;
    if (i.cooked_of) return i.cooked_of;
    if (i.frozen_of) return catalog?.ingredientById[i.frozen_of]?.cooked_of || id;
    return id;
  }
  if (!outlet || !catalog) return null;
  const buyable = catalog.ingredients.filter((i) => i.kind === 'purchased');
  // Loại khác Khô chỉ có ở các loại hạt, đậu (nhóm nguyên liệu chính)
  const grains = buyable.filter((i) => i.grp === 'main' && !i.cooked_of && !i.soaked_of && !i.frozen_of);
  const days = sellDays ?? 2;
  const cookedExpiry = (l: Line) => addDays(l.cooked_on || date, days);
  const kindLabel = KINDS.find((k) => k[0] === kind)![1];
  function switchKind(k: Kind) {
    if (k === kind) return;
    setKind(k);
    setLines((ls) => ls.map((l) => ({ ...l, expires: k === 'dry' ? l.expires : '', cooked_on: k === 'cooked' ? l.cooked_on || date : undefined })));
  }
  const mismatched = kind === 'dry' ? [] : lines.filter((l) => l.ingredient_id && !grains.some((x) => x.id === l.ingredient_id));
  /** Mặt hàng thật sự nhập vào: Khô là chính nó; loại khác lấy từ danh mục, chưa có thì máy chủ tạo (fn_state_item). */
  async function targetOf(id: string): Promise<string> {
    if (kind === 'dry') return id;
    const hit = kind === 'soaked' ? catalog!.ingredients.find((x) => x.soaked_of === id)
      : kind === 'cooked' ? catalog!.ingredients.find((x) => x.cooked_of === id)
      : (() => { const c = catalog!.ingredients.find((x) => x.cooked_of === id); return c ? catalog!.ingredients.find((x) => x.frozen_of === c.id) : undefined; })();
    if (hit) return hit.id;
    const { data, error } = await supabase.rpc('fn_state_item', { p_raw: id, p_state: kind });
    if (error) throw error;
    return data as string;
  }
  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function save(force = false) {
    setErr(null);
    const valid = lines.filter((l) => l.ingredient_id && Number(l.qty) > 0);
    if (!valid.length) return setErr('Thêm ít nhất một vật tư có số lượng.');
    if (mismatched.length) return setErr(`${mismatched.map((l) => catalog!.ingredientById[l.ingredient_id]?.name).join(', ')} không có loại ${kindLabel.toLowerCase()}. Chỉ các loại hạt, đậu mới nhập được vào kho ${kindLabel.toLowerCase()}. Sửa hoặc bỏ dòng đó rồi lưu.`);
    // Phiếu có tiền thì phải biết tiền lấy từ đâu; phiếu không ghi tiền thì bỏ qua
    if (total > 0 && src.problem) return setErr(src.problem);
    if (total > 0 && ask.problem) return setErr(ask.problem);
    // Nhập thẳng hàng trung gian (Tùng 09/12 20:18; 10/12 09:38): hiếm dùng, phải xác nhận
    if (kind !== 'dry' && !(await confirmDialog({
      title: `Chắc chắn nhập vào kho ${kindLabel.toLowerCase()}?`, tone: 'warn', ok: 'Đúng, nhập vào kho', cancel: 'Xem lại',
      text: <>Chỉ dùng để đưa hàng {kindLabel.toLowerCase()} có sẵn vào kho. Bình thường nhập hàng khô rồi ghi Mẻ ngâm, Mẻ nấu. Số này hiện riêng ở Tồn kho, tab Tổng quan.<br /><br />
        {valid.map((l) => `${catalog!.ingredientById[l.ingredient_id].name} (${kindLabel.toLowerCase()}): ${num(Number(l.qty))} g${kind === 'cooked' ? `, hạn bán ${ddmm(cookedExpiry(l))}` : ''}`).join(' · ')}</>
    }))) return;
    let payloadLines: { ingredient_id: string; qty: number; unit_cost_vnd: number | null; expires_at: string | null }[];
    try {
      payloadLines = await Promise.all(valid.map(async (l) => {
        // Số lượng nhập theo đơn vị kho (gam, ml, cái), không theo kg (Tùng 09/12 18:58)
        const stockQty = Number(l.qty);
        return {
          ingredient_id: await targetOf(l.ingredient_id),
          qty: stockQty,
          unit_cost_vnd: l.price ? Math.round(Number(l.price) / stockQty) : null,
          expires_at: kind === 'cooked' ? cookedExpiry(l) : kind === 'dry' ? l.expires || null : null
        };
      }));
    } catch (e) { return setErr(`Chưa lưu: ${errorText(e as any)}.`); }
    const sig = JSON.stringify(payloadLines.map((l) => [l.ingredient_id, l.qty]));
    if (editId) {
      const why = await reasonDialog({
        title: 'Lưu phiếu đã sửa?', text: 'Phiếu cũ sẽ hủy (kho và chi phí trừ lại), phiếu mới ghi theo số vừa sửa.', ok: 'Lưu', cancel: 'Thôi',
        reason: { label: 'Lý do sửa', placeholder: 'Vd: gõ nhầm số gam', required: true }
      });
      if (!why?.trim()) return;
      setBusy(true);
      const { error } = await supabase.rpc('fn_edit_purchase', {
        p_id: editId, p_reason: why.trim(),
        p: { client_id: uuid(), business_date: date, supplier_id: supplier || null, note: note || null, total_vnd: total || null, lines: payloadLines, ...src.payload, ...ask.payload }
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
      p: { outlet_id: outlet!.id, client_id: uuid(), business_date: date, supplier_id: supplier || null, note: note || null, total_vnd: total || null, lines: payloadLines, ...src.payload, ...ask.payload }
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    const ls = { sig, at: Date.now() };
    sessionStorage.setItem('kho-baba-last-purchase', JSON.stringify(ls));
    setLastSaved(ls);
    bump();
    nav(home, { replace: true });
  }

  return (
    <div className="screen">
      <Header title={editId ? 'Sửa phiếu nhập' : 'Nhập hàng'} back={editId ? '/kho/nhap/phieu' : home} sub={outlet.name}
        right={editId ? undefined : <Link to="/kho/nhap/phieu" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', paddingRight: 6 }}>Phiếu đã nhập ›</Link>} />
      {editId && !canManage && <p className="err" style={{ margin: '8px 16px 0' }}>Chỉ chủ cơ sở sửa được phiếu nhập.</p>}
      <main className="main with-bar">
        <section className="card">
          {/* Tùng 10/12 10:11: chỉ tiêu đề in đỏ; bắt buộc chọn, mặc định Khô */}
          <div className="h2" style={{ color: 'var(--danger)' }}>Nhập vào kho loại nào?</div>
          <div className="seg" role="tablist" aria-label="Nhập vào kho loại nào">
            {KINDS.map(([k, label]) => <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => switchKind(k)}>{label}</button>)}
          </div>
          {mismatched.length > 0 && (
            <span className="xs err">{mismatched.map((l) => catalog.ingredientById[l.ingredient_id]?.name).join(', ')} không có loại {kindLabel.toLowerCase()}, sửa hoặc bỏ dòng này.</span>
          )}
        </section>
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
                    {kind === 'dry' && GROUPS.filter((g) => g.id !== 'made').map((g) => (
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
                    {kind !== 'dry' && (
                      <optgroup label={`Hạt, đậu · nhập vào kho ${kindLabel.toLowerCase()}`}>
                        {grains.map((i) => (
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
                {kind === 'cooked' && ing && (
                  <>
                    <label className="row small">
                      <span className="grow muted">Ngày nấu</span>
                      <input type="date" className="input sm" style={{ width: 170 }} value={l.cooked_on || date} max={vnToday()} onChange={(e) => update(l.key, { cooked_on: e.target.value })} />
                    </label>
                    <span className="xs muted">Hạn bán {ddmm(cookedExpiry(l))}.</span>
                  </>
                )}
                {kind === 'dry' && ing?.shelf_days != null && (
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
        {src.on && (
          <section className="card">
            <CashSourceField src={src} outletName={outlet.name} amount={total || undefined} date={date}
              note={src.fund ? 'Dùng chung cho cả phiếu.' : src.value === 'till' ? 'Trừ vào tiền két. Hiện ở Kiểm tiền cuối ngày. Dùng chung cho cả phiếu.' : undefined} />
          </section>
        )}
        {editId && loaded === editId && <PurchaseChecked rows={checked} kindOf={stateOf} lines={lines} kind={kind} dryOf={dryOf} nameOf={(id) => catalog.ingredientById[id]?.name || 'Vật tư'} unitOf={(id) => unitLabel(catalog.ingredientById[id]?.unit || '')} />}
        {ask.info && <section className="card"><BeforeCountAsk ask={ask} vnd={total} what="phiếu nhập này" /></section>}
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
