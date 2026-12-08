import { useState } from 'react';
import type { Person } from '../lib/waste';
import { Icon } from './ui';

/**
 * Người hủy và Người phụ trách của phiếu hủy hàng hỏng (Tùng 08/12/2026, thiết kế HH02, HH03, HH05).
 * Người hủy: người làm hỏng hoặc phát hiện. Người phụ trách: người chịu trách nhiệm ca, cơ sở.
 * Danh sách: nhân viên và chủ cơ sở. Điền sẵn ở trang gọi; bấm một dòng để đổi.
 */
export default function WhoFields({ people, by, resp, onChange, extra }: {
  people: Person[];
  by: string | null;
  resp: string | null;
  onChange: (v: { by: string | null; resp: string | null }) => void;
  /** Dòng thêm ở đầu khung (vd ngày hủy) */
  extra?: React.ReactNode;
}) {
  const [open, setOpen] = useState<'by' | 'resp' | null>(null);
  const nameOf = (id: string | null) => people.find((p) => p.user_id === id)?.name || (id ? 'Người khác' : 'Chưa chọn');
  const roleOf = (r: string) => (r === 'owner' ? 'Chủ cơ sở' : 'Nhân viên');
  const row = (k: 'by' | 'resp', label: string, id: string | null) => (
    <button type="button" className="who-row" onClick={() => setOpen(k)} aria-label={`${label}: ${nameOf(id)}. Bấm để đổi`}>
      <span className="muted">{label}</span>
      <span className="strong">{nameOf(id)} <Icon name="chev" size={14} sw={2.4} style={{ transform: 'rotate(90deg)', color: 'var(--ink-brand)' }} /></span>
    </button>
  );
  const cur = open === 'by' ? by : resp;
  return (
    <>
      <section className="card tight who">
        {extra}
        {row('by', 'Người hủy', by)}
        {row('resp', 'Người phụ trách', resp)}
      </section>
      {open && (
        <>
          <div className="sheet-back" onClick={() => setOpen(null)} />
          <div className="sheet" role="dialog" aria-labelledby="who-t">
            <div>
              <h2 id="who-t" className="h2" style={{ margin: 0 }}>{open === 'by' ? 'Người hủy' : 'Người phụ trách'}</h2>
              <span className="small muted">{open === 'by' ? 'Người làm hỏng hoặc phát hiện hàng hỏng' : 'Người chịu trách nhiệm ca hoặc cơ sở'}</span>
            </div>
            <div role="radiogroup" style={{ display: 'flex', flexDirection: 'column' }}>
              {people.map((p) => (
                <button key={p.user_id} type="button" role="radio" aria-checked={cur === p.user_id} className="who-opt"
                  onClick={() => { onChange(open === 'by' ? { by: p.user_id, resp } : { by, resp: p.user_id }); setOpen(null); }}>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                    <span>{p.name}</span><span className="xs muted">{roleOf(p.role)}</span>
                  </span>
                  <span className={`who-rad ${cur === p.user_id ? 'on' : ''}`} />
                </button>
              ))}
              {!people.length && <span className="small muted">Chưa có ai trong danh sách nhân viên của cơ sở.</span>}
            </div>
          </div>
        </>
      )}
    </>
  );
}
