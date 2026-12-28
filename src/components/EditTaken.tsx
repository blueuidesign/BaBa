import { useState } from 'react';
import { Col, LinkBtn, Num, Sheet, g1, green, hm, line, numOf, nw, rawText, red, warnC } from './FlowBits';
import { cookVerb, offBy, pieceG, pos, preVerb, readyFrom, toGram, toUnit, type FlowItem } from '../lib/flow';

/**
 * Sửa lượng đã mang đi ngâm, sơ chế hoặc nấu (Tùng 28/12 14:10; thiết kế CT31–CT35).
 * Chỉ đổi đúng phần chênh giữa kho nguồn và phần đang làm. Số cân được, ly đã chia, phiếu giao không đổi.
 */
export type Taken = { kind: 'soak' | 'start' | 'weigh'; id: string; qty: number; at: string; by: string; soaked?: boolean; out?: number; locked?: string | null };
/** Giới hạn khi sửa. Ngâm: không ít hơn phần đã lấy đi nấu. Mọi lần: không nhiều hơn phần đang có ở kho nguồn (Tùng 28/12 14:58). */
export function editRange(i: FlowItem, t: Taken): { min: number; max: number } {
  return { min: t.kind === 'soak' ? Math.max(0, t.qty - pos(i.soaked)) : 0, max: t.qty + pos(t.soaked ? i.soaked : i.raw) };
}
export default function EditTaken({ i, t, warnPct, busy, onSave, onUndo, onClose, onOther }: { i: FlowItem; t: Taken; warnPct: number; busy: boolean; onSave: (g: number) => void; onUndo: () => void; onClose: () => void; onOther?: () => void }) {
  const [v, setV] = useState(String(toUnit(i, t.qty)).replace('.', ','));
  const n = numOf(v), same = n === toUnit(i, t.qty), q = n && !Number.isNaN(n) ? (same ? t.qty : toGram(i, n)) : 0, d = q - t.qty;
  const { min, max } = editRange(i, t), low = q > 0 && q < min - 0.05, high = d > 0 && q > max + 0.05;
  const vb = t.kind === 'soak' ? preVerb(i) : cookVerb(i), from = t.soaked ? `Đã ${preVerb(i)}, chưa mang đi` : 'Kho gốc', src = t.soaked ? i.soaked : i.raw;
  const rows: [string, number, number][] = !q || low || high ? [] : [[from, src, src - d], ...(t.kind === 'soak' ? [[i.needs_boil ? 'Đã luộc, chưa mang đi' : 'Đang ngâm', i.soaked, i.soaked + d] as [string, number, number]] : t.kind === 'start' ? [['Đang chế biến', t.qty, q] as [string, number, number]] : [])];
  const est = readyFrom(q, i.ratio);
  if (t.locked) return <Sheet t={`Sửa lần ${vb} ${i.name}`} onClose={onClose}>
    <span className="small">Lần này ghi {rawText(i, t.qty)} lúc {hm(t.at)}. Đã kiểm kho {i.name} lúc <b>{hm(t.locked)}</b>, sau lần ghi này, nên số trong kho đã là số đếm thật. Sửa nữa thì kho bị tính hai lần.</span>
    <span className="small muted">Thấy số trong kho chưa đúng thì kiểm kho lại loại này.</span>
    <button type="button" className="btn lg block" onClick={onClose}>Đã hiểu</button></Sheet>;
  return <Sheet t={`Sửa lần ${vb} ${i.name}`} onClose={onClose}>
    <span className="small muted">{t.by} ghi {rawText(i, t.qty)} lúc {hm(t.at)}. Sửa lại đúng số đã mang đi.</span>
    <Num l={i.needs_boil && t.kind === 'soak' ? 'Mang đi luộc' : `Mang đi ${vb}`} u={pieceG(i) ? 'trái' : 'g'} v={v} set={setV} label={`Mang đi ${vb} ${i.name}`} />
    {rows.length > 0 && <div>{rows.map(([l, a, b]) => <div key={l} className="row between small" style={{ borderTop: line, padding: '8px 0', gap: 8 }}><span>{l}</span><span className="num" style={nw}>{Math.abs(a - b) < 0.05 ? <b>{rawText(i, a)}</b> : <>{rawText(i, a)} → <b style={b < -0.05 ? red : green}>{rawText(i, b)}</b></>}</span></div>)}
      {t.out != null && <div className="row between small" style={{ borderTop: line, padding: '8px 0', gap: 8 }}><Col><span>Cân được</span><span className="xs muted">Số cân thật nên giữ nguyên</span></Col><b className="num" style={nw}>{g1(t.out)} g</b></div>}</div>}
    {t.out != null && !same && !!q && !high && offBy(t.out, est, warnPct) && <b className="xs" style={warnC}>{rawText(i, q)} thường ra khoảng {g1(est)} g, đang cân được {g1(t.out)} g. Xem lại số vừa gõ.</b>}
    {low && <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><b className="small" style={red}>Đã mang {rawText(i, min)} đi {cookVerb(i)}, nên không sửa xuống dưới số đó được.</b><span className="xs muted">Lần mang đi {cookVerb(i)} cũng ghi nhầm thì sửa lần đó trước, rồi quay lại đây.</span>{onOther && <LinkBtn onClick={onOther} style={{ alignSelf: 'flex-start' }}>Sửa lần mang đi {cookVerb(i)}</LinkBtn>}</div>}
    {high && <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><b className="small" style={red}>{t.soaked ? `Chỉ có ${rawText(i, max)} đã ${preVerb(i)}, tính cả lần này.` : `Kho chỉ còn ${rawText(i, pos(i.raw))} gốc, nhiều nhất sửa thành ${rawText(i, max)}.`}</b>
      <span className="xs muted">{t.soaked ? `Lúc ${preVerb(i)} ghi thiếu thì sửa lần ${preVerb(i)} trước.` : 'Hàng về mà chưa ghi thì Nhập hàng trước. Sổ kho sai thì Kiểm kho.'}</span></div>}
    <button type="button" className="btn lg block" disabled={busy || !q || same || low || high} onClick={() => onSave(q)}>{busy ? 'Đang lưu…' : 'Lưu số mới'}</button>
    <LinkBtn onClick={onUndo} style={{ alignSelf: 'center', padding: '6px 0' }}>{t.kind === 'weigh' ? 'Cân nhầm? Hoàn tác lần cân' : 'Không có lần này? Hoàn tác cả lần'}</LinkBtn>
  </Sheet>;
}
