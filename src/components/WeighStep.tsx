import { useEffect, useState } from 'react';
import { fetchBoxes, type Box } from '../lib/settings';
import { Header, Icon } from './ui';
import { SYRUP_DEFAULT, WEIGH_REASONS, buildWeighs, checkWeighs, diffLabel, netOf, partOf, partsOf, syrupNetOf, type SyrupCfg, type WeighCheck, type WeighInput, type WeighItem, type WeighPart } from '../lib/weigh';
import { fetchOrgSettings } from '../lib/settings';

const TARE_KEY = 'baba.weigh.tare';
const loadTare = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(TARE_KEY) || '{}'); } catch { return {}; } };
const saveTare = (id: string, v: string, n = '1') => { try { localStorage.setItem(TARE_KEY, JSON.stringify({ ...loadTare(), [id]: v, [`${id}#n`]: n })); } catch { /* máy không cho lưu thì thôi, lần sau gõ lại */ } };
const g = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString('vi-VN')} g`;

/**
 * Bước Cân nguyên liệu và Đối chiếu trong Ghi cuối ngày (thiết kế CN09, CN11), chỉ có ở chi nhánh dùng bếp.
 * Cân đủ mọi dòng rồi mới thấy số lẽ ra còn. Dòng lệch vượt mức phải có lý do mới đi tiếp.
 */
export default function WeighStep({ items, input, setInput, outletId, date, lines, sub, right, onBack, onNext }: {
  items: WeighItem[]; input: Record<string, WeighInput>; setInput: (v: Record<string, WeighInput>) => void;
  outletId: string; date: string; lines: unknown[]; sub: string; right?: React.ReactNode; onBack: () => void; onNext: () => void;
}) {
  const [check, setCheck] = useState<WeighCheck[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tares] = useState(loadTare);
  const [boxes, setBoxes] = useState<Box[]>([]);
  useEffect(() => { fetchBoxes(outletId).then(setBoxes).catch(() => setBoxes([])); }, [outletId]);
  // 0138, 0141: quy đổi nước đường lấy ở Thiết lập (chai đầy 360 ml = 400 g nước đường, vỏ 19,9 g)
  const [cfg, setCfg] = useState<SyrupCfg>(SYRUP_DEFAULT);
  useEffect(() => { fetchOrgSettings(outletId).then((x) => setCfg({ bottle_ml: Number(x.kitchen.syrup_bottle_ml) || 360, tare_g: Number(x.kitchen.syrup_bottle_tare_g ?? 19.9), net_g: Number(x.kitchen.syrup_bottle_net_g) || 400 })).catch(() => {}); }, [outletId]);
  // Ô hộp dạng dropdown (Tùng 10/12 13:36): giá trị là mã hộp, 'bag' (túi nilon 0 g), 'custom' (tự nhập) hoặc '' (chưa chọn)
  const [custom, setCustom] = useState<Record<string, boolean>>({});
  const gs = (n: number) => n.toLocaleString('vi-VN');
  const boxValue = (tare: string, key: string) => {
    if (custom[key]) return 'custom';
    const t = tare.trim();
    if (t === '') return '';
    const n = Number(t.replace(',', '.'));
    if (n === 0) return 'bag';
    return boxes.find((b) => b.tare_g === n)?.id || 'custom';
  };
  const net = (it: WeighItem) => (it.unit === 'ml' ? syrupNetOf(input[it.ingredient_id], cfg) : netOf(input[it.ingredient_id]));
  const blank = (id: string): WeighInput => ({ gross: '', tare: tares[id] || '', n: tares[`${id}#n`] || '1' });
  const set = (id: string, patch: Partial<WeighInput>) => { setErr(null); const base: WeighInput = input[id] || blank(id); setInput({ ...input, [id]: { ...base, ...patch } }); };
  /** Sửa lần cân thứ i (0 là lần đầu nằm ở gross, tare, n; từ 1 nằm ở more). */
  const setPart = (id: string, i: number, patch: Partial<WeighPart>) => {
    const w = input[id] || blank(id);
    if (i === 0) return set(id, { ...patch, empty: false });
    const more = [...(w.more || [])]; more[i - 1] = { ...more[i - 1], ...patch };
    set(id, { more, empty: false });
  };
  const addPart = (id: string) => { const w = input[id] || blank(id); set(id, { more: [...(w.more || []), { gross: '', tare: w.tare, n: '1' }], empty: false }); };
  const dropPart = (id: string, i: number) => { const w = input[id] || blank(id); set(id, { more: (w.more || []).filter((_, j) => j !== i - 1) }); };
  const done = items.filter((it) => net(it) != null).length;

  async function compare() {
    const b = buildWeighs(items, input, cfg);
    if (b.error) return setErr(b.error);
    setBusy(true); setErr(null);
    try { setCheck(await checkWeighs({ outlet_id: outletId, business_date: date, lines, weighs: b.weighs })); }
    catch (e) { setErr(`Chưa đối chiếu được: ${(e as Error).message}. Kiểm tra mạng rồi bấm lại.`); }
    finally { setBusy(false); }
  }

  if (check) {
    const over = check.filter((c) => c.over);
    const missing = over.filter((c) => !(input[c.ingredient_id]?.reason || '').trim() || (input[c.ingredient_id]?.reason === 'Khác' && !(input[c.ingredient_id]?.note || '').trim())).length;
    return (
      <div className="screen">
        <Header title="ĐỐI CHIẾU" sub={sub} back={() => { setCheck(null); setErr(null); }} right={right} />
        <main className="main with-bar">
          <div className="row" style={{ gap: 8 }}>
            <span className="badge ok">{check.length - over.length} trong mức</span>
            {over.length > 0 && <span className="badge danger">{over.length} vượt mức</span>}
          </div>
          {over.map((c) => {
            const w = input[c.ingredient_id] || { gross: '', tare: '' };
            return (
              <section key={c.ingredient_id} className="card" style={{ border: '1.5px solid var(--danger)', display: 'grid', gap: 4 }}>
                <div className="row between"><span className="strong">{c.name}</span><span className="badge danger">{c.diff_qty < 0 ? 'Thiếu' : 'Thừa'}, vượt mức</span></div>
                <div className="row between small"><span>{c.unit === 'ml' ? 'Đếm được' : 'Cân được'}</span><strong className="num">{c.unit === 'ml' ? `${c.net_qty.toLocaleString('vi-VN')} ml` : g(c.net_qty)}</strong></div>
                <div className="row between small"><span>{c.expected_qty < 0 ? 'Sổ đang âm' : 'Lẽ ra còn'}</span><strong className="num">{c.unit === 'ml' ? `${Math.round(c.expected_qty).toLocaleString('vi-VN')} ml` : g(c.expected_qty)}</strong></div>
                <div className="row between small"><span>Lệch</span><strong className="num" style={{ color: 'var(--danger)' }}>{diffLabel(c.diff_qty, c.unit === 'ml' ? 'ml' : 'g')}{c.used_qty > 0 ? ` · ${Math.round((Math.abs(c.diff_qty) / c.used_qty) * 100)}% lượng dùng` : ''}</strong></div>
                <span className="xs muted">Mức cho qua hôm nay: {g(c.limit_qty)} (hôm nay dùng {g(c.used_qty)}).</span>
                <span className="strong small" style={{ marginTop: 6 }}>Lý do (bắt buộc)</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {WEIGH_REASONS.map((r) => <button key={r} type="button" className={`chip ${w.reason === r ? 'on' : ''}`} onClick={() => set(c.ingredient_id, { reason: r })}>{r}</button>)}
                </div>
                <input className="input sm" placeholder={w.reason === 'Khác' ? 'Ghi rõ lý do (bắt buộc)' : 'Ghi thêm (không bắt buộc)'} maxLength={200} value={w.note || ''} onChange={(e) => set(c.ingredient_id, { note: e.target.value })} />
              </section>
            );
          })}
          <section className="card tight">
            {check.filter((c) => !c.over).map((c) => (
              <div key={c.ingredient_id} className="list-row">
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="strong">{c.name}</span>
                  <span className="xs muted">Cân {g(c.net_qty)} · lẽ ra còn {g(c.expected_qty)}</span>
                </span>
                <strong className="num" style={{ color: 'var(--ok)' }}>{diffLabel(c.diff_qty, c.unit === 'ml' ? 'ml' : 'g')}</strong>
              </div>
            ))}
            {check.every((c) => c.over) && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Không có dòng nào trong mức.</span>}
          </section>
          <span className="xs muted">Lẽ ra còn đã trừ phần nằm trong chai tồn và chai hủy vừa ghi. Lưu xong, sổ kho được chỉnh về đúng số cân; phần lệch ghi vào hao hụt chênh lệch của chi nhánh.</span>
        </main>
        <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setCheck(null); setErr(null); }}>Cân lại</button>
            <button className="btn lg" style={{ flex: 1 }} onClick={() => (missing ? setErr(`Còn ${missing} dòng vượt mức chưa có lý do. Chọn lý do rồi bấm Tiếp.`) : onNext())}>Tiếp <Icon name="chev" size={20} sw={2.4} /></button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <Header title="CÂN NGUYÊN LIỆU" sub={sub} back={onBack} right={right} />
      <main className="main with-bar">
        <span className="small muted">Cân cả hộp rồi nhập tổng cân, chọn hộp trong danh sách (hộp không có thì chọn Tùy chọn rồi gõ số gam), ghi số hộp đặt lên cân cùng lúc, app tự trừ bì. Một loại đựng nhiều hộp thì cân từng lần, bấm Cân thêm hộp khác. Đựng trong túi nilon thì chọn 0g - Túi nilon. Hết thì bấm Hết. Cân đủ mọi dòng rồi app mới cho xem số lẽ ra còn.</span>
        <section className="card tight">
          <div className="h2" style={{ padding: '12px 0 2px' }}>Đồ đã nấu</div>
          {items.map((it) => {
            const w = input[it.ingredient_id] || blank(it.ingredient_id);
            if (it.unit === 'ml') {
              // 0138 (Tùng 10/12 10:38, 10:39): nước đường = chai nguyên + chai dở cân lên, app trừ vỏ và quy ra ml
              const ml = syrupNetOf(input[it.ingredient_id], cfg);
              const parts = partsOf(w);
              return (
                <div key={it.ingredient_id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                  <div className="row between"><span className="strong">{it.name}</span>
                    <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                      {!w.empty && <button type="button" className="btn secondary" style={{ minHeight: 32, padding: '0 12px' }} onClick={() => set(it.ingredient_id, { empty: true, gross: '', full: '', more: [] })}>Hết</button>}
                      <span className="num strong" style={{ color: ml == null ? 'var(--ink-muted)' : undefined }}>{ml == null ? 'chưa đếm' : `= ${ml.toLocaleString('vi-VN')} ml`}</span>
                    </span></div>
                  {!w.empty && (
                    <>
                      {/* Tùng 10/12 13:48: chữ Chai nguyên, Chai dở đậm hơn, hai mục cách xa nhau để dễ phân biệt */}
                      <div style={{ marginTop: 10 }}>
                        <div className="small strong">Chai nguyên <span className="xs muted" style={{ fontWeight: 400 }}>· mỗi chai {cfg.bottle_ml.toLocaleString('vi-VN')} ml</span></div>
                        <input className="input sm num" style={{ marginTop: 4 }} inputMode="numeric" placeholder="Số chai nguyên, không có thì gõ 0" aria-label="Số chai nguyên" value={w.full || ''} onChange={(e) => set(it.ingredient_id, { full: e.target.value.replace(/[^0-9]/g, ''), empty: false })} />
                      </div>
                      <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px dashed var(--border)' }}>
                        <div className="small strong">Chai dở <span className="xs muted" style={{ fontWeight: 400 }}>· cân cả vỏ, app trừ vỏ {cfg.tare_g.toLocaleString('vi-VN')} g mỗi chai</span></div>
                        {parts.map((p, i) => {
                          const x = partOf({ ...p, tare: String(cfg.tare_g) });
                          return (
                            <div key={i} style={{ marginTop: 6 }}>
                              {(parts.length > 1 || x) && <div className="row between xs muted"><span>{parts.length > 1 ? `Lần cân ${i + 1}` : 'Ra'}{x ? ` · ${((x.gross - x.tare) * cfg.bottle_ml / cfg.net_g).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ml` : ''}</span>
                                {i > 0 && <button type="button" className="xs" style={{ border: 0, background: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0 }} onClick={() => dropPart(it.ingredient_id, i)}>Bỏ lần cân này</button>}</div>}
                              <div className="row" style={{ gap: 8 }}>
                                <label className="xs muted" style={{ flex: 1 }}>Cân cả vỏ (g)
                                  <input className="input sm" inputMode="decimal" placeholder="Không có thì để trống" value={p.gross} onChange={(e) => setPart(it.ingredient_id, i, { gross: e.target.value })} /></label>
                                <label className="xs muted" style={{ width: 70 }}>Số chai
                                  <input className="input sm num" inputMode="numeric" value={p.n ?? '1'} onChange={(e) => setPart(it.ingredient_id, i, { n: e.target.value.replace(/[^0-9]/g, '') })} /></label>
                              </div>
                            </div>
                          );
                        })}
                        <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: '6px 0 0' }} onClick={() => addPart(it.ingredient_id)}>+ Cân thêm chai dở</button>
                        <span className="xs muted" style={{ display: 'block' }}>Quy đổi: chai đầy {cfg.bottle_ml.toLocaleString('vi-VN')} ml = {cfg.net_g.toLocaleString('vi-VN')} g nước đường (không tính vỏ). Sửa ở Thiết lập.</span>
                      </div>
                    </>
                  )}
                  {w.empty && <div className="row between small" style={{ marginTop: 6 }}><span className="muted">Đã dùng hết</span>
                    <button type="button" className="btn secondary" style={{ minHeight: 36 }} onClick={() => set(it.ingredient_id, { empty: false })}>Còn, đếm lại</button></div>}
                </div>
              );
            }
            const net = netOf(input[it.ingredient_id]);
            const parts = partsOf(w);
            return (
              <div key={it.ingredient_id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div className="row between">
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{it.name}</span>
                    {it.returns && <span className="xs" style={{ color: 'var(--danger)' }}>Nấu {it.cooked_on?.slice(8, 10)}/{it.cooked_on?.slice(5, 7)}, hết hạn bán hôm nay · lưu xong trả về {it.kitchen || 'bếp'}</span>}
                  </span>
                  <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                    {!w.empty && <button type="button" className="btn secondary" style={{ minHeight: 32, padding: '0 12px' }} onClick={() => set(it.ingredient_id, { empty: true, gross: '', more: [] })}>Hết</button>}
                    <span className="num strong" style={{ color: net == null ? 'var(--ink-muted)' : undefined }}>{net == null ? 'chưa cân' : `= ${g(net)}`}</span>
                  </span>
                </div>
                {!w.empty && parts.map((p, i) => {
                  const x = partOf(p);
                  return (
                    <div key={i} style={{ marginTop: 6 }}>
                      {parts.length > 1 && <div className="row between xs muted"><span>Lần cân {i + 1}{x ? ` · còn ${g(x.gross - x.tare)}` : ''}</span>
                        {i > 0 && <button type="button" className="xs" style={{ border: 0, background: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0 }} onClick={() => dropPart(it.ingredient_id, i)}>Bỏ lần cân này</button>}</div>}
                      <div className="row" style={{ gap: 8 }}>
                        <label className="xs muted" style={{ flex: '0 0 76px' }}>Tổng cân (g)
                          <input className="input sm" inputMode="decimal" placeholder="Tổng cân" value={p.gross} onChange={(e) => setPart(it.ingredient_id, i, { gross: e.target.value })} /></label>
                        {/* Tùng 10/12 13:36, 19:37: ô hộp là dropdown "P3 · Hộp inox (140,2g)", nhỏ tới lớn; có "0g - Túi nilon"; cuối là Tùy chọn (nhập tự do) */}
                        <label className="xs muted" style={{ flex: 1, minWidth: 0 }}>Hộp
                          <select className="input sm" style={{ width: '100%' }} value={boxValue(p.tare, `${it.ingredient_id}#${i}`)}
                            onChange={(e) => { const v = e.target.value; const key = `${it.ingredient_id}#${i}`;
                              if (v === 'custom') { setCustom((c) => ({ ...c, [key]: true })); return; }
                              setCustom((c) => ({ ...c, [key]: false }));
                              const t = v === 'bag' ? '0' : String(boxes.find((b) => b.id === v)?.tare_g ?? '');
                              if (i === 0) saveTare(it.ingredient_id, t, p.n || '1'); setPart(it.ingredient_id, i, { tare: t }); }}>
                            {boxValue(p.tare, `${it.ingredient_id}#${i}`) === '' && <option value="">Chọn hộp</option>}
                            {boxes.map((b) => <option key={b.id} value={b.id}>{b.name} ({gs(b.tare_g)}g)</option>)}
                            <option value="bag">0g - Túi nilon</option>
                            <option value="custom">Tùy chọn</option>
                          </select></label>
                        <label className="xs muted" style={{ width: 52 }}>Số hộp
                          <input className="input sm num" inputMode="numeric" value={p.n ?? '1'} onChange={(e) => { const n = e.target.value.replace(/[^0-9]/g, ''); if (i === 0) saveTare(it.ingredient_id, p.tare, n || '1'); setPart(it.ingredient_id, i, { n }); }} /></label>

                      </div>
                      {boxValue(p.tare, `${it.ingredient_id}#${i}`) === 'custom' && (
                        <label className="xs muted" style={{ display: 'block', marginTop: 6 }}>Khối lượng hộp tự nhập (g)
                          <input className="input sm" inputMode="decimal" autoFocus placeholder="Gõ số gam của hộp" value={p.tare} onChange={(e) => { if (i === 0) saveTare(it.ingredient_id, e.target.value, p.n || '1'); setPart(it.ingredient_id, i, { tare: e.target.value }); }} /></label>
                      )}
                    </div>
                  );
                })}
                {w.empty ? (
                  <div className="row between small" style={{ marginTop: 6 }}><span className="muted">Đã dùng hết</span>
                    <button type="button" className="btn secondary" style={{ minHeight: 36 }} onClick={() => set(it.ingredient_id, { empty: false })}>Còn hàng, cân lại</button></div>
                ) : (
                  <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: '6px 0 0' }} onClick={() => addPart(it.ingredient_id)}>+ Cân thêm hộp khác</button>
                )}
              </div>
            );
          })}
        </section>
        <span className="xs muted">Bột, vật tư hôm nay không phải cân. App nhớ khối lượng hộp của từng nguyên liệu trên máy này cho lần sau.</span>
      </main>
      <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
        {err && <span className="err">{err}</span>}
        <div className="row between small"><span className="muted">Đã cân {done} / {items.length} loại đã nấu</span></div>
        <button className="btn lg block" disabled={busy} onClick={compare}>Đối chiếu <Icon name="chev" size={20} sw={2.4} /></button>
      </div>
    </div>
  );
}
