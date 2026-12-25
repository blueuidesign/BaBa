import { useLayoutEffect, useRef } from 'react';
import { birthDigits, birthMask } from '../lib/customers';

/** Ô ngày sinh (Tùng 25/12 09:44): một ô, bàn phím số, chỉ gõ số; app tự chèn dấu gạch: 2 số ngày, 2 số tháng, 4 số năm. value là các chữ số. */
export default function BirthInput({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null); // số chữ số đứng trước con trỏ, để sửa giữa chừng thì con trỏ không nhảy về cuối
  const text = birthMask(value);
  useLayoutEffect(() => {
    if (caret.current == null || !ref.current || document.activeElement !== ref.current) return;
    const at = birthMask(value.slice(0, caret.current)).length;
    ref.current.setSelectionRange(at, at);
    caret.current = null;
  });
  return (
    <input ref={ref} style={{ textAlign: 'left' }} type="text" inputMode="numeric" value={text} placeholder="Ngày/tháng/năm" aria-label="Ngày sinh" autoComplete="off"
      onChange={(e) => {
        const raw = e.target.value;
        const end = e.target.selectionStart ?? raw.length;
        const typing = end >= raw.length && !String((e.nativeEvent as InputEvent).inputType || '').startsWith('delete');
        const d = birthDigits(raw, typing);
        caret.current = end >= raw.length ? d.length : Math.min(d.length, raw.slice(0, end).replace(/\D/g, '').length);
        onChange(d);
      }} />
  );
}
