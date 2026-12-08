import { useState } from 'react';
import type { Box } from '../lib/settings';

/** Chọn hộp để trừ bì (thiết kế CN10): danh sách hộp do chủ đặt ở Thiết lập, thêm Túi (không trừ bì) và Nhập số khác. */
export default function BoxPicker({ title, boxes, tare, onPick, onClose }: { title: string; boxes: Box[]; tare: string; onPick: (tare: string) => void; onClose: () => void }) {
  const cur = tare.trim() === '' || Number(tare) === 0 ? 'bag' : boxes.find((b) => String(b.tare_g) === tare.trim())?.id || 'other';
  const [pick, setPick] = useState<string>(cur);
  const [other, setOther] = useState(cur === 'other' ? tare : '');
  const opts: { id: string; name: string; sub: string }[] = [...boxes.map((b) => ({ id: b.id, name: b.name, sub: `${b.tare_g.toLocaleString('vi-VN')} g` })), { id: 'bag', name: 'Túi', sub: 'Không trừ bì' }, { id: 'other', name: 'Nhập số khác', sub: '' }];
  const ok = pick !== 'other' || (other.trim() !== '' && Number(other.replace(',', '.')) >= 0);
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
        <span className="xs muted">Danh sách hộp do chủ đặt trong Thiết lập. App nhớ hộp của từng nguyên liệu cho lần sau.</span>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={onClose}>Thôi</button>
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={!ok} onClick={() => onPick(pick === 'bag' ? '' : pick === 'other' ? other.replace(',', '.') : String(boxes.find((b) => b.id === pick)!.tare_g))}>Chọn</button>
        </div>
      </div>
    </>
  );
}

/** Chữ hiện trên nút chọn hộp. */
export function boxLabel(boxes: Box[], tare: string) {
  if (tare.trim() === '' || Number(tare) === 0) return 'Túi';
  const b = boxes.find((x) => String(x.tare_g) === tare.trim());
  return b ? `${b.name} · ${b.tare_g.toLocaleString('vi-VN')} g` : `Hộp ${tare} g`;
}
