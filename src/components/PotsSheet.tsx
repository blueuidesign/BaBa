import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Choice, Sheet, g1, hm } from './FlowBits';
import type { Pot } from '../lib/stockOverview';

/** CT14: đang đếm kho mà còn nồi chưa cân. Đếm trước rồi mới cân nồi thì phần đó bị cộng hai lần, nên phải chọn. Số đã gõ vẫn giữ. */
export default function PotsSheet({ pots, onOut, onClose, money }: { pots: Pot[]; onOut: () => void; onClose: () => void; /** Ghi cuối ngày: tiền không lưu tạm */ money?: boolean }) {
  const nav = useNavigate();
  const [on, setOn] = useState(0);
  const n = [...new Set(pots.map((p) => p.name))].join(', ');
  return <Sheet t={`${n || 'Có nồi'} đang nấu, chưa cân`} onClose={onClose}>
    <span className="small">{pots.map((p) => `Mang ${g1(p.qty)} g ${p.name.toLowerCase()} đi nấu lúc ${hm(p.at)}`).join('. ')}{pots.length ? '. ' : ''}Đếm kho trước rồi mới cân nồi này thì số bị cộng hai lần.</span>
    <Choice on={on === 0} onClick={() => setOn(0)} t="Nấu xong rồi, cân luôn" s={money ? 'Ghi số cân ở màn Chế biến, rồi quay lại lưu. Số cân nguyên liệu vẫn còn, tiền thì phải đếm lại' : 'Ghi số cân ở màn Chế biến, rồi quay lại lưu. Số đã gõ vẫn còn'} />
    <Choice on={on === 1} onClick={() => setOn(1)} t="Chưa chín, để ra ngoài" s="Số vừa đếm không gồm nồi này, nấu xong thì cân sau" />
    <button type="button" className="btn lg block" onClick={() => (on ? onOut() : nav('/bep/che-bien?buoc=duoc'))}>Tiếp tục</button></Sheet>;
}
