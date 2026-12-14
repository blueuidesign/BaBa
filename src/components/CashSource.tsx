import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { vnd } from '../lib/format';

/**
 * Nguồn tiền của khoản chi, phiếu nhập (0177, Tùng 14/12 10:48, thiết kế NT01–NT05).
 * till = Tiền két: trừ vào tiền két, hiện ở Kiểm tiền. outside = Không lấy từ két: không trừ két.
 * Mặc định theo vai trò ở cơ sở đang ghi (máy chủ quyết định, fn_cash_source_default): chủ cơ sở và admin Không lấy từ két, nhân viên Tiền két.
 * Cờ org_cash_settings.expense_cash_source_on tắt thì không hiện ô, máy chủ tính như cũ.
 */
export type CashSource = 'till' | 'outside';
export const CASH_SOURCE_NAME: Record<CashSource, string> = { till: 'Tiền két', outside: 'Không lấy từ két' };

export function useCashSource(outletId: string | undefined, preset?: CashSource | null) {
  const [on, setOn] = useState(false);
  const [def, setDef] = useState<CashSource>('till');
  const [value, setValue] = useState<CashSource | null>(preset ?? null);
  useEffect(() => {
    if (!outletId) return;
    let live = true;
    supabase.rpc('fn_cash_source_default', { p_outlet: outletId }).then(({ data }) => {
      if (!live || !data) return;
      const d = data as { on: boolean; default: CashSource };
      setOn(!!d.on);
      setDef(d.default);
    });
    return () => { live = false; };
  }, [outletId]);
  const v: CashSource = value ?? def;
  return { on, value: v, setValue, owner: def === 'outside', payload: on ? { cash_source: v } : {} };
}

/** Ô chọn Nguồn tiền, tiêu đề in đậm (Tùng 14/12 10:48). `was`: nguồn đang lưu khi sửa, để báo trước két đổi bao nhiêu. */
export function CashSourceField({ value, onChange, owner, note, was, amount, date }: {
  value: CashSource; onChange: (v: CashSource) => void; owner: boolean; note?: string;
  was?: CashSource | null; amount?: number; date?: string;
}) {
  const hint = value === 'till'
    ? 'Trừ vào tiền két. Hiện ở Kiểm tiền cuối ngày.'
    : owner ? 'Không trừ két. Ví dụ chủ trả bằng tiền riêng hoặc chuyển khoản.' : 'Không trừ két. Bạn tự bỏ tiền ra thì tự tính với chủ.';
  const changed = was && was !== value;
  const day = date ? `${date.slice(8, 10)}/${date.slice(5, 7)}` : '';
  return (
    <label className="field">
      <span className="row" style={{ gap: 6, fontSize: 15, fontWeight: 800 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 14.5h2" /></svg>
        Nguồn tiền
      </span>
      <span className="input-wrap" style={{ borderColor: 'var(--ink-brand)' }}>
        <select value={value} onChange={(e) => onChange(e.target.value as CashSource)} aria-label="Nguồn tiền"
          style={{ width: '100%', border: 0, background: 'transparent', fontSize: 16, fontWeight: 600, padding: '10px 0', font: 'inherit', color: 'inherit' }}>
          <option value="till">Tiền két</option>
          <option value="outside">Không lấy từ két</option>
        </select>
      </span>
      {changed
        ? <span className="alert warn small">Đang lưu là <strong>{CASH_SOURCE_NAME[was!]}</strong>. Đổi sang {CASH_SOURCE_NAME[value]} thì lẽ ra trong két{day ? ` ngày ${day}` : ''} {value === 'till' ? 'giảm' : 'tăng'}{amount ? ` ${vnd(amount)}` : ''}. Ngày đã đếm tiền thì thay đổi này hiện ở phần Sau khi đếm của Kiểm tiền.</span>
        : <span className="xs muted">{note || hint}</span>}
    </label>
  );
}
