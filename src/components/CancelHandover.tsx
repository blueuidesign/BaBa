import { useState } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { fetchCashHandovers } from '../lib/cash';
import { cancelCashRecord, EDIT_REASONS } from '../lib/cashRecord';
import { afterCancel, originOf, type TopupAt } from '../lib/cancelTopup';
import { fetchKet } from '../lib/ket';
import { uuid, vnd, vnToday } from '../lib/format';
import { errorText, supabase } from '../lib/supabase';
import { Icon, Loading } from './ui';

/**
 * Hủy lần bàn giao có tiền bù (0216; thiết kế HB01–HB03): hỏi tiền bù đang ở đâu, hiện số két sau khi hủy để so với tiền thật.
 * mine: nhân viên hủy lần mình vừa báo, không cần lý do. Mở từ bản đã hủy thì là chọn lại.
 */
export default function CancelHandover({ id, outletId, date, mine = false, onClose, onDone }: { id: string; outletId: string; date: string; mine?: boolean; onClose: () => void; onDone: () => void }) {
  const { session } = useApp();
  const [at, setAt] = useState<TopupAt | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [more, setMore] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, loading, error } = useLoad(async () => {
    const [hs, end, ket] = await Promise.all([
      fetchCashHandovers(outletId, date, date),
      supabase.from('day_ends').select('created_at').eq('outlet_id', outletId).eq('business_date', date).eq('status', 'active').maybeSingle(),
      date === vnToday() ? fetchKet(outletId, date).catch(() => null) : null
    ]);
    const h = originOf(id, hs), cur = hs.find((x) => x.id === id);
    if (!h || !cur) throw new Error('Không tìm thấy lần bàn giao này.');
    return { h, cur, endAt: (end.data as { created_at: string } | null)?.created_at ?? null, ket: ket?.ended ? ket.total : null };
  }, [id, outletId, date]);

  const reason = mine ? 'Báo nhầm' : why == null ? '' : why === 'Khác' ? more.trim() : more.trim() ? `${why}: ${more.trim()}` : why;
  async function save() {
    if (!at || !reason) return;
    setBusy(true); setErr(null);
    let e: string | null;
    if (mine) {
      const { error } = await supabase.rpc('fn_cancel_cash_handover', { p: { handover_id: id, client_id: uuid(), reason, topup_at: at } });
      e = error ? errorText(error) : null;
    } else e = await cancelCashRecord('handover', id, reason, at);
    setBusy(false);
    if (e) { setErr(e); return; }
    onDone();
  }

  const h = data?.h, again = !!data?.cur.cancel_topup;
  const who = h && h.created_by === session?.user.id ? 'bạn' : h?.created_by_name || 'nhân viên';
  const Who = who.charAt(0).toUpperCase() + who.slice(1);
  const topup = h?.topup_vnd || 0, lack = (h?.expected_vnd ?? 0) - (h?.counted_vnd ?? 0);
  const res = data && at ? afterCancel(data.h, data.cur, at, data.ket, data.endAt) : null;
  const opts: [TopupAt, string, string][] = [
    ['taken', `${Who} đã lấy lại ${vnd(topup)}`, `Trong két chỉ còn số đếm được, vẫn thiếu ${vnd(lack)}`],
    ['left', 'Vẫn để trong két', topup >= lack ? 'Tiền bù vẫn được tính, két không thiếu' : 'Tiền bù vẫn được tính'],
    ['none', 'Chưa từng bù, ghi nhầm', 'Coi như chưa có lần bàn giao này']
  ];
  const row = (a: string, b: string, cls = 'small', color?: string) => <div className={`row between ${cls}`} style={{ padding: '2px 0' }}><span>{a}</span><span className="num" style={{ whiteSpace: 'nowrap', color }}>{b}</span></div>;
  return (
    <>
      <div className="sheet-back" onClick={busy ? undefined : onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="cancel-hand-t" style={{ gap: 10, maxHeight: '92dvh', overflowY: 'auto' }}>
        <div className="row between"><span className="h2" id="cancel-hand-t">{again ? 'Tiền bù đang ở đâu?' : 'Hủy lần bàn giao này?'}</span>
          <button type="button" className="icon-btn" aria-label="Đóng" disabled={busy} onClick={onClose}><Icon name="x" size={22} sw={2} /></button></div>
        {loading && !data ? <Loading /> : !data || !h ? <span className="err">{error || 'Không tải được lần bàn giao này.'} Chưa hủy gì. Đóng rồi mở lại.</span> : (
          <>
            <span className="small">Lúc bàn giao, đếm được {vnd(h.counted_vnd)}, thiếu {vnd(lack)} và {who} đã bù {vnd(topup)}. <b>Tiền bù đó giờ ở đâu?</b></span>
            <div role="radiogroup" aria-labelledby="cancel-hand-t" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {opts.map(([k, t, d]) => (
                <button key={k} type="button" role="radio" aria-checked={at === k} onClick={() => { setAt(k); setErr(null); }}
                  style={{ display: 'flex', gap: 10, alignItems: 'flex-start', textAlign: 'left', width: '100%', padding: '10px 12px', borderRadius: 12, background: at === k ? '#eef4f0' : '#fff', border: at === k ? '1.5px solid var(--brand)' : '1px solid var(--border)', color: 'inherit', font: 'inherit', cursor: 'pointer' }}>
                  <span style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, marginTop: 1, boxSizing: 'border-box', border: at === k ? '6px solid var(--brand)' : '1.5px solid var(--ink-muted)', background: '#fff' }} />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><span className="small strong">{t}</span><span className="xs muted">{d}</span></span>
                </button>
              ))}
            </div>
            {res && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <span className="xs strong muted" style={{ letterSpacing: 0.3 }}>{again ? 'SAU KHI ĐỔI' : 'SAU KHI HỦY'}</span>
                {!again && row('Tiền chủ giữ', `${vnd(h.declared_vnd)} → 0 đ`)}
                {res.ket != null && row('Trong két còn', `${vnd(data.ket)} → ${vnd(res.ket)}`, 'strong')}
                {res.short > 0 && row('Còn thiếu, chưa bù', vnd(res.short), 'small', 'var(--danger)')}
              </div>
            )}
            {!mine && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="small strong">Lý do (bắt buộc)</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{EDIT_REASONS.map((x) => <button key={x} type="button" className={`chip ${why === x ? 'on' : ''}`} onClick={() => setWhy(x)}>{x}</button>)}</div>
                {why === 'Khác' && <textarea rows={2} value={more} placeholder="Ghi lý do (bắt buộc)" onChange={(e) => setMore(e.target.value)} />}
              </div>
            )}
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn secondary" style={{ flex: 1 }} disabled={busy} onClick={onClose}>Giữ lại</button>
              <button type="button" className="btn" style={{ flex: 1, ...(again ? {} : { background: 'var(--danger)', borderColor: 'var(--danger)' }) }} disabled={busy || !at || !reason} onClick={save}>{again ? 'Lưu' : 'Hủy lần này'}</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
