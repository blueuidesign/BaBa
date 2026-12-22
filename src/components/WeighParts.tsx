import { STATE_LABEL, lineNet, partOf, partsOf, type SyrupCfg, type WeighBox, type WeighInput, type WeighLine, type WeighPart, type WeighState } from '../lib/weigh';

/** Các mảnh dùng chung để cân: bước Cân nguyên liệu (Ghi cuối ngày) và màn Nấu nước đường (0193). */
/** App nhớ hộp và số hộp của từng nguyên liệu, từng trạng thái trên máy này (KT01). */
const BOX_KEY = 'baba.weigh.box2';
type Remember = Record<string, { box: string; label?: string; tare: string; n: number }>;
export const loadBox = (): Remember => { try { return JSON.parse(localStorage.getItem(BOX_KEY) || '{}'); } catch { return {}; } };
export const saveBox = (k: string, v: Remember[string]) => { try { localStorage.setItem(BOX_KEY, JSON.stringify({ ...loadBox(), [k]: v })); } catch { /* máy không cho lưu thì lần sau chọn lại */ } };
const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');

export function MiniStep({ v, set, label }: { v: number; set: (n: number) => void; label?: string }) {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      {label && <span className="xs muted">{label}</span>}
      <span className="row" style={{ gap: 0, height: 38, background: '#fff', border: `1px solid ${v ? 'var(--brand)' : 'var(--border)'}`, borderRadius: 10 }}>
        <button type="button" aria-label={`Bớt ${label || ''}`} onClick={() => set(Math.max(0, v - 1))} style={{ width: 30, height: 36, border: 0, background: 'none', fontSize: 18, color: 'var(--ink-muted)', cursor: 'pointer' }}>−</button>
        <span className="num strong" style={{ width: 22, textAlign: 'center', fontSize: 15, color: v ? 'var(--ink)' : 'var(--ink-muted)' }}>{v}</span>
        <button type="button" aria-label={`Thêm ${label || ''}`} onClick={() => set(v + 1)} style={{ width: 30, height: 36, border: 0, background: 'none', fontSize: 18, color: 'var(--ink-brand)', cursor: 'pointer' }}>+</button>
      </span>
    </span>
  );
}

/** Một lần cân theo hộp: hộp → số hộp → tổng cân; app trừ hộp. Nhiều trạng thái thì có hàng chọn trạng thái. */
export function BoxLine({ l, unit, states = ['goc'], boxes, onChange, onRemove }: {
  l: WeighLine; unit: string; states?: WeighState[]; boxes: WeighBox[]; onChange: (patch: Partial<WeighLine>) => void; onRemove?: () => void;
}) {
  const net = lineNet(l);
  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 12, background: 'var(--bg-200)', display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 8 }}>
      {(states.length > 1 || onRemove) && (
        <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
          {states.length > 1 && states.map((s) => <button key={s} type="button" className={`chip ${l.state === s ? 'on' : ''}`} style={{ minHeight: 32, fontSize: 12.5, padding: '0 9px', background: '#fff' }} onClick={() => onChange({ state: s })}>{STATE_LABEL[s]}</button>)}
          <span className="grow" />
          {onRemove && <button type="button" className="xs" style={{ border: 0, background: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0 }} onClick={onRemove}>Bỏ</button>}
        </div>
      )}
      <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
        <label className="xs muted" style={{ flex: 1, minWidth: 0 }}>Hộp
          <select className="input sm" style={{ width: '100%', background: '#fff', color: 'var(--ink)' }} value={l.box}
            onChange={(e) => { const v = e.target.value; const b = boxes.find((x) => x.id === v);
              onChange({ box: v, boxLabel: b ? b.name : v === 'bag' ? 'Túi nilon' : v === 'custom' ? 'Tùy chọn' : undefined, tare: v === 'bag' ? '0' : b ? String(b.tare_g) : v === 'custom' ? '' : l.tare }); }}>
            {l.box === '' && <option value="">Chọn hộp</option>}
            {boxes.map((b) => <option key={b.id} value={b.id}>{b.name} ({f1(b.tare_g)}g)</option>)}
            <option value="bag">0g - Túi nilon</option>
            <option value="custom">Tùy chọn (gõ số gam)</option>
          </select></label>
        {l.box === 'custom' && <label className="xs muted" style={{ width: 76 }}>Hộp nặng (g)
          <input className="input sm num" inputMode="decimal" style={{ background: '#fff', color: 'var(--ink)' }} value={l.tare} onChange={(e) => onChange({ tare: e.target.value })} /></label>}
        <label className="xs muted" style={{ display: 'flex', flexDirection: 'column' }}>Số hộp<MiniStep v={l.n} set={(n) => onChange({ n: Math.max(1, n) })} /></label>
      </div>
      <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
        <label className="xs muted" style={{ flex: 1, minWidth: 0 }}>Tổng cân cả hộp ({unit})
          <input className="input sm num" inputMode="decimal" placeholder="Đặt lên cân rồi gõ số" style={{ background: '#fff', color: 'var(--ink)' }} value={l.gross} onChange={(e) => onChange({ gross: e.target.value })} /></label>
        <span style={{ flex: '0 0 96px', textAlign: 'right', paddingBottom: 4, display: 'flex', flexDirection: 'column' }}>
          <strong className="num" style={{ color: net == null ? 'var(--ink-muted)' : undefined }}>{net == null ? (l.gross.trim() ? 'chưa đúng' : '—') : `= ${f1(net)} ${unit}`}</strong>
          {!!Number(l.tare) && <span className="xs muted">trừ hộp {f1(Number(l.tare.replace(',', '.')) * l.n)} g</span>}
        </span>
      </div>
    </div>
  );
}

/** Đếm nước đường (Tùng 10/12 10:38, 13:48): chai nguyên theo số chai, chai dở cân cả vỏ rồi app trừ vỏ và quy ra ml. */
export function SyrupCount({ w, cfg, onChange }: { w: WeighInput; cfg: SyrupCfg; onChange: (patch: Partial<WeighInput>) => void }) {
  const parts = partsOf(w);
  const setPart = (i: number, patch: Partial<WeighPart>) => {
    if (i === 0) return onChange({ ...patch, empty: false });
    const more = [...(w.more || [])]; more[i - 1] = { ...more[i - 1], ...patch }; onChange({ more, empty: false });
  };
  return (
    <>
      <div style={{ marginTop: 10 }}>
        <div className="small strong">Chai nguyên <span className="xs muted" style={{ fontWeight: 400 }}>· mỗi chai {cfg.bottle_ml.toLocaleString('vi-VN')} ml</span></div>
        <input className="input sm num" style={{ marginTop: 4 }} inputMode="numeric" placeholder="Số chai nguyên, không có thì gõ 0" aria-label="Số chai nguyên" value={w.full || ''} onChange={(e) => onChange({ full: e.target.value.replace(/[^0-9]/g, ''), empty: false })} />
      </div>
      <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px dashed var(--border)' }}>
        <div className="small strong">Chai dở <span className="xs muted" style={{ fontWeight: 400 }}>· cân cả vỏ, app trừ vỏ {cfg.tare_g.toLocaleString('vi-VN')} g mỗi chai</span></div>
        {parts.map((p, i) => {
          const x = partOf({ ...p, tare: String(cfg.tare_g) });
          return (
            <div key={i} style={{ marginTop: 6 }}>
              {(parts.length > 1 || x) && <div className="row between xs muted"><span>{parts.length > 1 ? `Lần cân ${i + 1}` : 'Ra'}{x ? ` · ${f1(((x.gross - x.tare) * cfg.bottle_ml) / cfg.net_g)} ml` : ''}</span>
                {i > 0 && <button type="button" className="xs" style={{ border: 0, background: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0 }} onClick={() => onChange({ more: (w.more || []).filter((_, j) => j !== i - 1) })}>Bỏ lần cân này</button>}</div>}
              <div className="row" style={{ gap: 8 }}>
                <label className="xs muted" style={{ flex: 1 }}>Cân cả vỏ (g)
                  <input className="input sm" style={{ color: 'var(--ink)' }} inputMode="decimal" placeholder="Không có thì để trống" value={p.gross} onChange={(e) => setPart(i, { gross: e.target.value })} /></label>
                <label className="xs muted" style={{ width: 70 }}>Số chai
                  <input className="input sm num" style={{ color: 'var(--ink)' }} inputMode="numeric" value={p.n ?? '1'} onChange={(e) => setPart(i, { n: e.target.value.replace(/[^0-9]/g, '') })} /></label>
              </div>
            </div>
          );
        })}
        <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: '6px 0 0' }} onClick={() => onChange({ more: [...(w.more || []), { gross: '', tare: '', n: '1' }], empty: false })}>+ Cân thêm chai dở</button>
        <span className="xs muted" style={{ display: 'block' }}>Quy đổi: chai đầy {cfg.bottle_ml.toLocaleString('vi-VN')} ml = {cfg.net_g.toLocaleString('vi-VN')} g nước đường (không tính vỏ). Sửa ở Thiết lập.</span>
      </div>
    </>
  );
}
