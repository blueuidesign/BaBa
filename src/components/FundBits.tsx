import type { CSSProperties, ReactNode } from 'react';

/** Các mảnh giao diện dùng chung của quỹ chủ cơ sở (0204, thiết kế QY01–QY16) */
export const col = (gap: number): CSSProperties => ({ display: 'flex', flexDirection: 'column', gap });
export const ruled: CSSProperties = { borderTop: '1px solid var(--border)', paddingTop: 10 };
export const BRAND: CSSProperties = { color: 'var(--ink-brand)' };

/** Một lựa chọn dạng thẻ có chấm tròn, tiêu đề và một dòng giải thích */
export function FundOption({ on, title, sub, onPick, children }: { on: boolean; title: string; sub: ReactNode; onPick: () => void; children?: ReactNode }) {
  return (
    <div style={{ border: on ? '1.5px solid var(--brand)' : '1px solid var(--border)', borderRadius: 12, padding: '10px 12px', background: 'var(--bg-100, #fff)', ...col(8) }}>
      <button type="button" role="radio" aria-checked={on} onClick={onPick} className="row"
        style={{ alignItems: 'flex-start', gap: 10, border: 0, background: 'transparent', padding: 0, font: 'inherit', color: 'inherit', textAlign: 'left', width: '100%', cursor: 'pointer' }}>
        <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, marginTop: 1, boxSizing: 'border-box', border: on ? '6px solid var(--brand)' : '1.5px solid var(--ink-muted)' }} />
        <span style={col(1)}><span className="strong">{title}</span><span className="xs muted">{sub}</span></span>
      </button>
      {on && children}
    </div>
  );
}

/** Hàng hai cột: chữ bên trái, số bên phải */
export function Pair({ a, b, strong, className = 'small', style }: { a: ReactNode; b: ReactNode; strong?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <div className={`row between ${className}`} style={{ alignItems: 'flex-start', gap: 10, ...style }}>
      <span className={strong ? 'strong' : ''}>{a}</span>
      <span className={`num ${strong ? 'strong' : ''}`} style={{ whiteSpace: 'nowrap' }}>{b}</span>
    </div>
  );
}

export function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label style={col(5)}>
      <span className="small strong">{label}</span>
      <span className="input-wrap"><input value={value} placeholder={placeholder} aria-label={label} maxLength={200} onChange={(e) => onChange(e.target.value)} style={{ textAlign: 'left', fontSize: 16, fontWeight: 500 }} /></span>
    </label>
  );
}
