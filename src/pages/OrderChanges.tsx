import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { bagChange } from '../lib/bags';
import { ddmm, timeHM, vnd, vnDay } from '../lib/format';
import { Empty, Icon, Loading } from '../components/ui';

const PAGE = 40;
const lineText = (ls: any[] | undefined) => (ls || []).map((l) => `${l.qty} ${l.name}${l.container === 'coc' ? ' (cốc)' : ''}`).join(' · ') || 'không có món';
/** Phần giảm của bản trước, sau khi sửa: tổng giảm, số card (0189) và số card cộng kho khi có card hỏng (0200); bản ghi cũ chưa có */
const discOf = (o: any) => (o.discount_vnd > 0 ? ` · giảm ${vnd(o.discount_vnd)}${o.card_count ? ` (${o.card_count} card${o.card_returned != null && o.card_returned < o.card_count ? `, cộng kho ${o.card_returned}` : ''})` : ''}` : '');
/** Số phần quà (0208) chỉ ghi khi lần sửa có đổi */
const giftOf = (a: any, b: any) => ((a.gift_packs ?? null) !== (b.gift_packs ?? null) ? ` · ${a.gift_packs ? `tặng ${a.gift_packs} phần quà` : 'không tặng quà'}` : '');
const pay = (m: string | null | undefined) => (m === 'cash' ? 'tiền mặt' : m === 'transfer' ? 'chuyển khoản' : 'chưa ghi');

/** Màn riêng cũ: giờ gộp vào Lịch sử bản ghi (bộ lọc "Sửa, hủy đơn"). Giữ đường dẫn cũ cho ai đã lưu. */
export default function OrderChanges() {
  return <Navigate to="/lich-su?loc=sua-huy" replace />;
}

/** Danh sách sửa, hủy đơn của cơ sở (chủ cơ sở, admin). Đọc từ v_order_changes (audit_log). Hiện trong màn Lịch sử. */
export function OrderChangesList() {
  const { outlet, canManage, dataVersion } = useApp();
  const [all, setAll] = useState(false); // false: chỉ sửa và hủy; true: thêm cả đổi cách nhận tiền, tên khách
  const [rows, setRows] = useState<any[] | null>(null);
  const [more, setMore] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});

  async function load(offset: number) {
    if (!outlet) return;
    let q = supabase.from('v_order_changes').select('*').eq('outlet_id', outlet.id).order('at', { ascending: false }).range(offset, offset + PAGE - 1);
    if (!all) q = q.in('action', ['cancel', 'edit', 'card']);
    const { data } = await q;
    const got = data || [];
    setRows((r) => (offset === 0 ? got : [...(r || []), ...got]));
    setMore(got.length === PAGE);
    const ids = [...new Set(got.map((x: any) => x.actor_id).filter(Boolean))];
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id,full_name,email').in('id', ids);
      setNames((n) => ({ ...n, ...Object.fromEntries((ps || []).map((p: any) => [p.id, p.full_name || p.email])) }));
    }
  }
  useEffect(() => {
    setRows(null);
    if (canManage) load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet?.id, all, dataVersion, canManage]);

  if (!outlet) return null;
  if (!canManage) return <section className="card"><p className="small muted">Chỉ chủ cơ sở hoặc admin xem được lịch sử sửa, hủy đơn.</p></section>;
  return (
          <>
            <div className="chips">
              <button type="button" className={`chip ${!all ? 'on' : ''}`} aria-pressed={!all} onClick={() => setAll(false)}>Sửa và hủy</button>
              <button type="button" className={`chip ${all ? 'on' : ''}`} aria-pressed={all} onClick={() => setAll(true)}>Kể cả nhận tiền, tên khách</button>
            </div>
            {rows === null ? (
              <Loading />
            ) : rows.length === 0 ? (
              <Empty icon="history" title="Chưa có lần sửa hay hủy đơn nào" text="Từ 15/11/2026, mỗi lần sửa hoặc hủy đơn sẽ hiện ở đây kèm người làm và lý do. Muốn sửa một đơn, mở đơn đó từ Trang chủ hoặc Báo cáo." >
                <Link to="/bao-cao/don" className="btn secondary">Mở các đơn hôm nay</Link>
              </Empty>
            ) : (
              <section className="card tight">
                {rows.map((r) => {
                  const o = r.old_row || {}; const n = r.new_row || {};
                  const who = names[r.actor_id] || 'Không rõ';
                  const title = r.action === 'cancel' ? `Hủy đơn số ${o.seq_in_day ?? r.seq_in_day}` : r.action === 'edit' ? `Sửa đơn số ${o.seq_in_day} thành đơn số ${n.seq_in_day}` : r.action === 'card' ? `Đơn số ${r.seq_in_day}: sửa số card cộng kho` : `Đơn số ${r.seq_in_day}: đổi thông tin`;
                  return (
                    <Link key={r.id} to={`/bao-cao/don/${r.order_id}`} className="list-row" style={{ alignItems: 'flex-start', padding: '12px 0', textDecoration: 'none', color: 'inherit' }}>
                      <span className={`ico-box ${r.action === 'cancel' ? 'danger' : ''}`}><Icon name={r.action === 'cancel' ? 'trash' : 'history'} size={20} /></span>
                      <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span className="strong">{title}</span>
                        <span className="xs muted">{timeHM(r.at)} {ddmm(vnDay(r.at))} · {who} · đơn ngày {ddmm(r.business_date)}</span>
                        {r.action === 'cancel' && <span className="small">{lineText(o.lines)}{discOf(o)} · {vnd(o.total_vnd || 0)}</span>}
                        {r.action === 'edit' && (
                          <>
                            <span className="small"><span className="muted">Trước:</span> {lineText(o.lines)}{discOf(o)}{giftOf(o, n)}{bagChange(o, n)} · {vnd(o.total_vnd || 0)}</span>
                            <span className="small"><span className="muted">Sau:</span> {lineText(n.lines)}{discOf(n)}{giftOf(n, o)}{bagChange(n, o)} · {vnd(n.total_vnd || 0)}</span>
                          </>
                        )}
                        {r.action === 'card' && <span className="small">Khách đưa {n.card_count} card. Cộng vào kho: {o.card_returned} → {n.card_returned}.</span>}
                        {r.action === 'set_info' && (
                          <span className="small">
                            {o.payment_method !== n.payment_method ? `Nhận tiền: ${pay(o.payment_method)} → ${pay(n.payment_method)}. ` : ''}
                            {o.customer_name !== n.customer_name ? `Khách: ${o.customer_name || 'khách lẻ'} → ${n.customer_name || 'khách lẻ'}.` : ''}
                          </span>
                        )}
                        {n.reason && <span className="small"><span className="muted">Lý do:</span> {n.reason}</span>}
                      </span>
                      <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)', marginTop: 2 }} />
                    </Link>
                  );
                })}
                {more && <button className="btn secondary block" style={{ margin: '8px 0 12px' }} onClick={() => load(rows.length)}>Xem thêm</button>}
              </section>
            )}
          </>
  );
}
