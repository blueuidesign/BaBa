import { useState } from 'react';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnToday, weekdayLabel } from '../lib/format';
import CashGiveForm from '../components/CashGiveForm';
import CashHistory from '../components/CashHistory';
import { Empty, Header, Loading } from '../components/ui';
import { fetchCashHandovers, isWaiting, receivedOf, STATE_LABEL } from '../lib/cash';

/**
 * Giao tiền cho chủ (thiết kế GH01; Tùng 11/12 08:48, 08:51, 09:04): nhân viên ghi số tiền muốn giao, hai nút nhanh
 * Để lại 200.000 và Giao hết; Hủy là thoát màn. Phải ghi cuối ngày trước (GH02 thay bằng lời nhắc).
 * Bên dưới giữ Chờ nhận và Lịch sử (tổng tháng như trước).
 */
export default function CashToOwner() {
  const { outlet, bump } = useApp();
  const today = vnToday();
  const [ver, setVer] = useState(0);
  const [tab, setTab] = useState<'wait' | 'hist'>('wait');
  const { data, loading } = useLoad(async (oid) => {
    const [rows, end, keep] = await Promise.all([
      fetchCashHandovers(oid, vnToday(-45)),
      supabase.from('day_ends').select('cash_counted_vnd,created_at').eq('outlet_id', oid).eq('business_date', today).eq('status', 'active').order('created_at', { ascending: false }).limit(1),
      supabase.rpc('cash_keep_default', { p_outlet: oid })
    ]);
    const e = (end.data || [])[0] as { cash_counted_vnd: number | null; created_at: string } | undefined;
    return { rows: rows.filter((r) => r.outlet_id === oid), box: { counted: e?.cash_counted_vnd ?? null, at: e?.created_at ?? null }, keepDefault: (keep.data as number) ?? 200000 };
  }, [ver]);
  if (!outlet) return null;
  const reload = () => { setVer((v) => v + 1); bump(); };
  const rows = data?.rows || [];
  const mine = rows.find((r) => r.business_date === today && r.state !== 'cancelled') || null;
  const waiting = rows.filter(isWaiting);

  return (
    <div className="screen">
      <Header title="Giao tiền cho chủ" sub={`${outlet.name} · ${weekdayLabel(today)}`} back="/" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data ? null : (
          <>
            <CashGiveForm outletId={outlet.id} box={data.box} keepDefault={data.keepDefault} today={mine} mode="give" onDone={reload} back="/" />
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className={`chip ${tab === 'wait' ? 'on' : ''}`} onClick={() => setTab('wait')}>Chờ nhận {waiting.length || ''}</button>
              <button type="button" className={`chip ${tab === 'hist' ? 'on' : ''}`} onClick={() => setTab('hist')}>Lịch sử</button>
            </div>
            {tab === 'wait' && (waiting.length === 0 ? (
              <Empty icon="coin" title="Không có phiếu chờ chủ nhận" text="Sau khi bạn bấm Giao, phiếu nằm ở đây tới khi chủ bấm nhận." />
            ) : waiting.map((h) => (
              <section key={h.id} className="card tight" style={{ padding: '10px 14px' }}>
                <div className="row between"><span className="strong">{weekdayLabel(h.business_date)} · Giao cho chủ</span><span className="num strong">{vnd(h.declared_vnd)}</span></div>
                <span className="xs muted" style={{ display: 'block' }}>{timeHM(h.created_at)} · {h.created_by_name || 'Nhân viên'} báo giao, để lại {vnd(h.keep_vnd)} · <b style={{ color: 'var(--warn)' }}>Chờ chủ nhận</b></span>
              </section>
            )))}
            {tab === 'hist' && <CashHistory outletIds={[outlet.id]} ver={ver} renderHandover={(h) => {
              const r = receivedOf(h);
              const bad = h.state === 'short' || h.state === 'over';
              return (
                <section className="card tight" style={{ padding: '10px 14px' }}>
                  <div className="row between"><span className="strong">{ddmm(h.business_date)} · {h.self_received ? 'Chủ lấy khỏi két' : 'Giao cho chủ'}</span><span className="num strong">{vnd(h.declared_vnd)}</span></div>
                  <span className="xs muted" style={{ display: 'block' }}>{timeHM(h.created_at)} · {h.created_by_name || 'Nhân viên'} {h.declared_vnd > 0 ? 'báo giao' : 'ghi chưa giao'}, để lại {vnd(h.keep_vnd)} · <b style={{ color: bad ? 'var(--danger)' : r != null ? 'var(--ink-brand)' : 'var(--warn)' }}>
                    {h.state === 'short' ? `Chủ nhận ${vnd(r)}, thiếu ${vnd(h.declared_vnd - (r || 0))}` : h.state === 'over' ? `Chủ nhận ${vnd(r)}, thừa ${vnd((r || 0) - h.declared_vnd)}` : h.state === 'received' ? 'Chủ đã nhận đủ' : STATE_LABEL[h.state]}</b></span>
                </section>
              );
            }} />}
          </>
        )}
      </main>
    </div>
  );
}
