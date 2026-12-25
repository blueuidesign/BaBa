import type { Info } from './CustomerSheet';
import { birthText, missingInfo, phoneText } from '../lib/customers';
import { Icon } from './ui';

/** Ô khách trong hộp "Đã lưu đơn": khách còn thiếu số điện thoại, ngày sinh thì có nút thêm (thiết kế KQ13, KQ16, KQ17). */
export default function SavedCustomer({ c, done, onAdd }: { c: Info; /** vừa lưu thông tin xong, không hỏi tiếp */ done: boolean; onAdd: () => void }) {
  const miss = missingInfo(c);
  if (!miss.length && !done) return null;
  const has = [phoneText(c.phone), birthText(c) && `sinh ${birthText(c)}`].filter(Boolean);
  const sub = done ? has.join(' · ') || 'Đã lưu' : has.length ? `${has[0]} · chưa có ${miss[0]}` : `Chưa có ${miss.join(', ')}`;
  return (
    <div style={{ alignSelf: 'stretch', marginTop: 8, padding: 12, border: `1px solid ${done ? 'var(--brand)' : 'var(--border)'}`, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="row" style={{ gap: 10 }}>
        <span className="ico-box"><Icon name={done ? 'check' : 'user'} size={20} /></span>
        <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span className="strong">{c.name}</span>
          <span className="small muted">{sub}</span>
        </span>
      </div>
      {!done && <button type="button" className="btn block" onClick={onAdd}><Icon name="plus" size={18} sw={2.2} /> {miss.length > 1 ? 'Thêm số, ngày sinh' : `Thêm ${miss[0]}`}</button>}
    </div>
  );
}
