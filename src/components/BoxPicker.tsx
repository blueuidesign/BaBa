import { useState } from 'react';
import type { Box } from '../lib/settings';

/**
 * Chọn hộp để trừ bì (thiết kế CN10): danh sách hộp của chi nhánh do chủ đặt ở Thiết lập, thêm Túi (không trừ bì) và Nhập số khác.
 * Có ô Số hộp khi cân nhiều hộp cùng một lần (Tùng 10/12 08:56): trừ bì = khối lượng hộp × số hộp.
 */
export default function BoxPicker({ title, boxes, tare, n, onPick, onClose }: { title: string; boxes: Box[]; tare: string; n?: string; onPick: (tare: string, n: string) => void; onClose: () => void }) {
  const cur = tare.trim() === '' || Number(tare) === 0 ? 'bag' : boxes.find((b) => String(b.tare_g) === tare.trim())?.id || 'other';
  const [pick, setPick] = useState<string>(cur);
  const [other, setOther] = useState(cur === 'other' ? tare : '');
  const [count, setCount] = useState(n && n.trim() ? n : '1');
  const countOk = /^\d+$/.test(count.trim()) && Number(count) >= 1;
  const opts: { id: string; name: string; sub: string }[] = [...boxes.map((b) => ({ id: b.id, name: b.name, sub: `${b.tare_g.toLocaleString('vi-VN')} g` })), { id: 'bag', name: 'Túi', sub: 'Không trừ bì' }, { id: 'other', name: 'Nhập số khác', sub: '' }];
  const ok = (pick !== 'other' || (other.trim() !== '' && Number(other.replace(',', '.')) >= 0)) && (pick === 'bag' || countOk);
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label={title}>
        <strong style={{ fontSize: 17 }}>{title}</strong>
        <span className="small muted">Khối lượng hộp không có nguyên liệu</span>
        <div style={{ display: 'grid', gap: 6, maxHeight: '45dvh', overflowY: 'auto' }}>
          {opts.map((o) => (
            <button key={o.id} type="button" onClick={() => setPick(o.id)} className="row between"
              style={{ all: 'unset', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 12, cursor: 'pointer', boxSizing: 'border-box', border: `1.5px solid ${pick === o.id ? 'var(--brand)' : 'var(--border)'}` }}>
              <span className="small strong">{o.name}</span><span className="small muted">{o.sub}</span>
            </button>
          ))}
        </div>
        {pick === 'other' && <input className="input num" inputMode="decimal" autoFocus placeholder="Khối lượng hộp (g)" value={other} onChange={(e) => setOther(e.target.value)} />}
        {pick !== 'bag' && (
          <label className="row between small" style={{ gap: 8 }}><span><span className="strong">Số hộp cân cùng lúc</span><br /><span className="xs muted">Trừ bì = khối lượng hộp × số hộp</span></span>
            <span className="row" style={{ gap: 4 }}>
              <button type="button" className="btn secondary" style={{ minHeight: 40, width: 40, padding: 0 }} aria-label="Bớt một hộp" onClick={() => setCount(String(Math.max(1, (Number(count) || 1) - 1)))}>−</button>
              <input className="input sm num" inputMode="numeric" aria-label="Số hộp" style={{ width: 56, textAlign: 'center' }} value={count} onChange={(e) => setCount(e.target.value.replace(/[^0-9]/g, ''))} />
              <button type="button" className="btn secondary" style={{ minHeight: 40, width: 40, padding: 0 }} aria-label="Thêm một hộp" onClick={() => setCount(String((Number(count) || 0) + 1))}>+</button>
            </span></label>
        )}
        <span className="xs muted">Danh sách hộp của chi nhánh do chủ đặt trong Thiết lập. App nhớ hộp của từng nguyên liệu cho lần sau.</span>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={onClose}>Thôi</button>
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={!ok} onClick={() => onPick(pick === 'bag' ? '' : pick === 'other' ? other.replace(',', '.') : String(boxes.find((b) => b.id === pick)!.tare_g), pick === 'bag' ? '1' : count.trim())}>Chọn</button>
        </div>
      </div>
    </>
  );
}

/** Chữ hiện trên nút chọn hộp: "2 × Hộp 490 ml · 38,1 g". */
export function boxLabel(boxes: Box[], tare: string, n?: string) {
  if (tare.trim() === '' || Number(tare) === 0) return 'Túi';
  const k = n && Number(n) > 1 ? `${Number(n)} × ` : '';
  const b = boxes.find((x) => String(x.tare_g) === tare.trim());
  return k + (b ? `${b.name} · ${b.tare_g.toLocaleString('vi-VN')} g` : `Hộp ${tare} g`);
}
