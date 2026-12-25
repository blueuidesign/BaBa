import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { errorText } from '../lib/supabase';
import { uuid } from '../lib/format';
import { confirmDialog, useToast } from '../components/ui';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnToday, weekdayLabel } from '../lib/format';
import CashGiveForm from '../components/CashGiveForm';
import CancelHandover from '../components/CancelHandover';
import { asksTopup } from '../lib/cancelTopup';
import CashHistory from '../components/CashHistory';
import { Empty, Header, Loading } from '../components/ui';
import { handLech } from '../lib/till';
import { fetchAfterCount } from '../lib/afterCount';
import { fetchKet } from '../lib/ket';
import { fetchOrgSettings } from '../lib/settings';
import { fetchCashHandovers, handbackText, isWaiting, receivedOf, STATE_LABEL, type CashHandover } from '../lib/cash';

/**
 * Bàn giao tiền (BG02, BG03; Tùng 11/12 10:35), trước đây là Giao tiền cho chủ (thiết kế GH01, GH03, GH04; Tùng 11/12 08:48, 08:51, 09:16, 09:22, 09:46): ghi số tiền muốn giao, giao giữa ca
 * khi chưa ghi cuối ngày, nhiều lần trong ngày; chủ đứng bán tự giao cho mình không cần xác nhận.
 * Bên dưới giữ Chờ nhận và Lịch sử (tổng tháng như trước).
 */
export default function CashToOwner({ history = false }: { history?: boolean }) {
  const { outlet: cur, outlets, bump, canManage, session } = useApp();
  // TM27 (Tùng 11/12 11:35): ở bếp, Bàn giao tiền chọn chi nhánh trước (?cn=)
  const [sp] = useSearchParams();
  const kitchen = cur?.model === 'KITCHEN';
  const branches = kitchen ? outlets.filter((o) => o.model !== 'KITCHEN' && o.kitchen_id === cur!.id) : [];
  const outlet = kitchen ? branches.find((o) => o.id === sp.get('cn')) || null : cur;
  const toast = useToast();
  const today = vnToday();
  const [ver, setVer] = useState(0);
  const [stale, setStale] = useState<string | null>(null);
  const [asking, setAsking] = useState<CashHandover | null>(null);
  const [tab, setTab] = useState<'wait' | 'hist'>('wait');
  const { data, loading, error, reload: again } = useLoad(async () => {
    const oid = outlet?.id;
    if (!oid) return null;
    const [rows, end, keep, ac, ignore] = await Promise.all([
      fetchCashHandovers(oid, vnToday(-45)),
      supabase.from('day_ends').select('cash_counted_vnd,cash_topup_vnd,cash_diff_reason,created_at,created_by').eq('outlet_id', oid).eq('business_date', today).eq('status', 'active').order('created_at', { ascending: false }).limit(1),
      supabase.rpc('cash_keep_default', { p_outlet: oid }),
      fetchAfterCount(oid, today),
      fetchOrgSettings(oid).then((x) => Number(x.cash.diff_ignore_vnd ?? 1000)).catch(() => 1000)
    ]);
    const e = (end.data || [])[0] as { cash_counted_vnd: number | null; cash_topup_vnd: number; cash_diff_reason: string | null; created_at: string; created_by: string | null } | undefined;
    // Tùng 22/12 13:47: tiền mặt thu sau lúc đếm phải nằm trong số bàn giao; không tải được thì báo lỗi, không điền số thiếu
    if (e && !ac) throw new Error('Không tải được tiền mặt ghi sau lúc đếm.');
    const by = e?.created_by ? (await supabase.from('profiles').select('full_name,email').eq('id', e.created_by).maybeSingle()).data : null;
    const mine = rows.filter((r) => r.outlet_id === oid);
    // Đã giao sau lúc ghi cuối ngày hôm nay (0154): trừ khỏi tiền trong két
    // 0205: tiền bù ở các lần đó nằm trong số giao chủ, không lấy từ két
    const later = e ? mine.filter((r) => r.business_date === today && !r.in_shift && r.state !== 'cancelled') : [];
    const laterTopup = later.reduce((a, r) => a + (r.topup_vnd || 0), 0);
    const after = later.reduce((a, r) => a + r.declared_vnd - handLech(r, e!.created_at), 0) - laterTopup; // 0213: gồm phần đếm lệch ở lần bàn giao trước
    // 0205 (G1, G3): thiếu lúc kiểm tiền chưa bù; chưa ghi cuối ngày thì lẽ ra trong két tính như bước Kiểm tiền
    const lack = e && e.cash_counted_vnd != null ? Math.max(0, -(ac?.diff_at_count_vnd ?? 0)) : 0;
    const known = Math.max(0, lack - (ac?.bu_vnd ?? (e?.cash_topup_vnd || 0) + laterTopup));
    const ket = e ? null : await fetchKet(oid, today);
    return { rows: mine, box: { counted: e ? e.cash_counted_vnd ?? 0 : null, topup: e?.cash_topup_vnd ?? 0, at: e?.created_at ?? null, after, by: by ? (by.full_name || '').trim() || by.email : null, delta: ac?.delta_vnd ?? 0, items: ac?.items ?? [], lack, laterTopup, known, reason: e?.cash_diff_reason ?? null, ignore, noCount: !!e && e.cash_counted_vnd == null,
      ket: ket && ket.opened ? { total: Math.max(0, ket.total), lines: ket.lines } : null }, keepDefault: (keep.data as number) ?? 200000 };
  }, [ver, outlet?.id]);
  if (kitchen && !outlet) return (
    <div className="screen">
      <Header title="Bàn giao tiền" sub={`${cur!.name} · chọn chi nhánh`} back="/tien-mat" />
      <main className="main no-nav">
        <section className="card tight" style={{ padding: '2px 14px' }}>
          {branches.length === 0 && <span className="small muted" style={{ display: 'block', padding: '10px 0' }}>Bếp chưa có chi nhánh nào.</span>}
          {branches.map((b, i) => (
            <Link key={b.id} to={`?cn=${b.id}`} className="row between" style={{ padding: '12px 0', borderTop: i ? '1px solid var(--border)' : 0, textDecoration: 'none', color: 'inherit' }}>
              <span className="strong">{b.name}</span><span className="muted">›</span>
            </Link>
          ))}
        </section>
      </main>
    </div>
  );
  if (!outlet) return null;
  const reload = () => { setVer((v) => v + 1); bump(); };
  const rows = data?.rows || [];
  async function cancel(id: string, amount: number) {
    if (!(await confirmDialog({ title: 'Hủy lần giao này?', text: `Lần giao ${vnd(amount)} sẽ bị hủy. Giao lại thì ghi lần mới.`, ok: 'Hủy lần giao', cancel: 'Giữ', danger: true }))) return;
    const { error } = await supabase.rpc('fn_cancel_cash_handover', { p: { handover_id: id, client_id: uuid(), reason: 'Báo nhầm' } });
    if (error) { toast.show(errorText(error)); return; }
    toast.show('Đã hủy lần giao'); reload();
  }
  const waiting = rows.filter(isWaiting);

  return (
    <div className="screen">
      {/* BG06, BG07 (Tùng 11/12 10:56): lịch sử vào nút nhỏ góc trên bên phải, mở màn riêng */}
      {history
        ? <Header title="Lịch sử tiền mặt" sub={outlet.name} back="/tien-mat" />
        : <Header title="Bàn giao tiền" sub={`${outlet.name} · ${weekdayLabel(today)}`} back={true}
            right={<Link to="/tien-mat/lich-su" className="chip" style={{ textDecoration: 'none', whiteSpace: 'nowrap' }}>Lịch sử{waiting.length ? ` · ${waiting.length}` : ''}</Link>} />}
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data ? (error ? <Empty icon="coin" title="Chưa tải được tiền trong két" text={`${error} Chưa ghi gì cả. Kiểm tra mạng rồi bấm Tải lại.`}><button type="button" className="btn" onClick={again}>Tải lại</button></Empty> : null) : (
          <>
            {!history && stale && <div className="alert warn small" role="alert">{stale} Số bên dưới là số mới. Đã có người bàn giao rồi thì không cần bấm nữa.</div>}
            {!history && <CashGiveForm key={`${outlet.id}-${data.box.counted}-${data.box.topup}-${data.box.delta}-${data.box.after}-${data.box.known}-${data.box.ket?.total}`} outletId={outlet.id} box={data.box} keepDefault={data.keepDefault} canManage={canManage} onDone={reload} onStale={(t) => { setStale(t); reload(); window.scrollTo(0, 0); }} back="/" />}
            {history && <>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className={`chip ${tab === 'wait' ? 'on' : ''}`} onClick={() => setTab('wait')}>Chờ nhận {waiting.length || ''}</button>
              <button type="button" className={`chip ${tab === 'hist' ? 'on' : ''}`} onClick={() => setTab('hist')}>Lịch sử</button>
            </div>
            {tab === 'wait' && (waiting.length === 0 ? (
              <Empty icon="coin" title="Không có phiếu chờ chủ nhận" text="Sau khi bạn bấm Bàn giao, lần bàn giao nằm ở đây tới khi chủ bấm nhận." />
            ) : waiting.map((h) => (
              <section key={h.id} className="card tight" style={{ padding: '10px 14px' }}>
                <div className="row between"><span className="strong">{weekdayLabel(h.business_date)} · {h.handback ? 'Bàn giao' : 'Giao cho chủ'}</span><span className="num strong">{vnd(h.declared_vnd)}</span></div>
                <span className="xs muted" style={{ display: 'block' }}>{timeHM(h.created_at)} · {h.created_by_name || 'Nhân viên'} {handbackText(h) ? `· ${handbackText(h)}, chủ giữ` : `báo giao${h.in_shift ? ' giữa ca' : `, để lại ${vnd(h.keep_vnd)}`}`} · <b style={{ color: 'var(--warn)' }}>Chờ chủ nhận</b></span>
                {h.created_by === session?.user.id && <button type="button" className="xs strong" style={{ background: 'none', border: 0, padding: 0, color: 'var(--danger)', cursor: 'pointer', alignSelf: 'flex-start' }} onClick={() => (asksTopup(h) ? setAsking(h) : cancel(h.id, h.declared_vnd))}>Báo nhầm? Hủy</button>}
              </section>
            )))}
            {tab === 'hist' && <CashHistory outletIds={[outlet.id]} ver={ver} renderHandover={(h) => {
              const r = receivedOf(h);
              const bad = h.state === 'short' || h.state === 'over';
              return (
                <section className="card tight" style={{ padding: '10px 14px' }}>
                  <div className="row between"><span className="strong">{ddmm(h.business_date)} · {h.self_received ? 'Chủ tự giao cho mình' : h.handback ? 'Bàn giao' : h.in_shift ? 'Giao chủ giữa ca' : 'Giao cho chủ'}</span><span className="num strong">{vnd(h.declared_vnd)}</span></div>
                  <span className="xs muted" style={{ display: 'block' }}>{timeHM(h.created_at)} · {h.created_by_name || 'Nhân viên'} {handbackText(h) ? `· ${handbackText(h)}, chủ giữ` : <>{h.declared_vnd > 0 ? 'báo giao' : 'ghi chưa giao'}{h.in_shift ? '' : `, để lại ${vnd(h.keep_vnd)}`}</>} · <b style={{ color: bad ? 'var(--danger)' : r != null ? 'var(--ink-brand)' : 'var(--warn)' }}>
                    {h.state === 'short' ? `Chủ nhận ${vnd(r)}, thiếu ${vnd(h.declared_vnd - (r || 0))}` : h.state === 'over' ? `Chủ nhận ${vnd(r)}, thừa ${vnd((r || 0) - h.declared_vnd)}` : h.state === 'received' ? 'Chủ đã nhận đủ' : STATE_LABEL[h.state]}</b></span>
                </section>
              );
            }} />}
            </>}
          </>
        )}
      </main>
      {asking && <CancelHandover id={asking.id} outletId={asking.outlet_id} date={asking.business_date} mine onClose={() => setAsking(null)} onDone={() => { setAsking(null); toast.show('Đã hủy lần giao'); reload(); }} />}
    </div>
  );
}
