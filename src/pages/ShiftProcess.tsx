import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { supabase } from '../lib/supabase';
import { vnd, vnToday, weekdayLabel } from '../lib/format';
import { fetchAttendance, fetchAttSettings, fetchPendingDay } from '../lib/attendance';
import { fetchOutletPhotos } from '../lib/shopPhotos';
import { fetchTransfers, waitingToReceive } from '../lib/transfers';
import { fetchCashHandovers, isWaiting } from '../lib/cash';
import { draftKey, readDraft } from '../lib/dayDraft';
import { todaySteps, type TodayStep } from '../lib/today';
import { fetchReminders, mergeReminders, weekdayOf } from '../lib/reminders';
import { QUY_TRINH_CA, blockEnd, currentBlock, nowLineAfter, type QtMark } from '../data/quyTrinhCa';
import { Header, Loading } from '../components/ui';

const vnHM = (ts: string) => new Date(Date.parse(ts) + 7 * 3600000).toISOString().slice(11, 16);
const vnDate = (ts: string) => new Date(Date.parse(ts) + 7 * 3600000).toISOString().slice(0, 10);

/**
 * Xem quy trình (thiết kế QT01; Tùng 11/12 15:03, 15:53): timeline cả ca theo giờ, vạch Bây giờ,
 * việc bắt buộc làm trên app đánh dấu đã làm / chưa làm / quá giờ theo đúng trạng thái thẻ Hôm nay.
 */
export default function ShiftProcess() {
  const { outlet, profile } = useApp();
  const today = vnToday();
  const { data, loading } = useLoad(async (oid) => {
    const [att, st, pending, cashOpen, photos, transfers, ends, copied, handovers, reminders] = await Promise.all([
      fetchAttendance(oid, today, today).catch(() => null),
      fetchAttSettings(oid),
      fetchPendingDay(oid).catch(() => null),
      supabase.from('cash_opens').select('amount_vnd').eq('outlet_id', oid).eq('business_date', today).order('created_at', { ascending: false }).limit(1),
      fetchOutletPhotos(oid).catch(() => null),
      fetchTransfers(oid).catch(() => []),
      supabase.from('day_ends').select('id').eq('outlet_id', oid).eq('business_date', today).eq('status', 'active').limit(1),
      supabase.from('day_end_copies').select('at').eq('outlet_id', oid).eq('business_date', today).order('at').limit(1),
      fetchCashHandovers(oid, today).catch(() => []),
      fetchReminders().catch(() => []),
    ]);
    const me = (att || []).find((r) => r.user_id === profile?.id && !!r.in_id) || (att || []).find((r) => !!r.in_id) || null;
    const hb = handovers.filter((h) => h.business_date === today && h.state !== 'cancelled' && h.declared_vnd > 0);
    const cash = ((cashOpen.data || [])[0] as { amount_vnd: number } | undefined)?.amount_vnd ?? null;
    const nowHM = st.server_now || vnHM(new Date().toISOString());
    const steps = todaySteps({
      draftAt: profile ? readDraft(draftKey(profile.id, oid, today), today)?.at : null, pendingDraftAt: profile && pending ? readDraft(draftKey(profile.id, oid, pending), today)?.at : null, 
      me, st, pending, cashOpen: cash, ended: (ends.data || []).length > 0, nowHM,
      reportCopiedAt: ((copied.data || [])[0] as { at: string } | undefined)?.at || null,
      photosDone: !!photos?.done_at,
      handover: hb.length ? { give: hb.reduce((a, h) => a + (h.handback ? h.box_vnd : h.declared_vnd), 0), keep: hb.reduce((a, h) => a + h.keep_vnd, 0), waiting: hb.some(isWaiting) } : null,
      receive: {
        waiting: waitingToReceive(transfers).map((t) => ({ id: t.id, code: t.code, from: t.from_name })),
        received: transfers.filter((t) => t.direction === 'in' && t.kind === 'deliver' && (t.state === 'received' || t.state === 'disputed') && !!t.received_at && vnDate(t.received_at) === today).map((t) => ({ code: t.code, at: t.received_at! })),
      },
    });
    return { steps, me, cash, nowHM, photos, photoUntil: st.photo_until || '08:00', reminders: reminders.filter((r) => r.outlet_ids.includes(oid)) };
  }, []);

  if (!outlet) return null;
  const header = <Header title={QUY_TRINH_CA.title} sub={`${weekdayLabel(today)} · ${outlet.name}`} back="/" />;
  if (loading && !data) return <div className="screen">{header}<Loading /></div>;
  if (!data) return null;

  const { steps, me, cash, nowHM } = data;
  const step = (k: string) => steps.find((s) => s.key === k);
  /** Trạng thái một việc bắt buộc: done kèm chữ bên phải, hoặc chưa làm, hoặc không có hôm nay */
  const markOf = (m: QtMark): { done: boolean; info?: string; skip?: string; s?: TodayStep } => {
    if (m === 'checkin') return { done: !!me?.in_time, info: me?.in_time || undefined, s: step('start') };
    if (m === 'cash') return { done: cash != null, info: cash != null ? vnd(cash) : undefined, s: step('start') };
    const s = step(m === 'receive' ? 'receive' : m);
    if (!s) return { done: false };
    if (s.state === 'none') return { done: false, skip: 'Hôm nay không có phiếu giao' };
    const info = m === 'receive' ? s.sub.replace(/^Đã nhận /, '').replace(' lúc ', ' · ')
      : m === 'photo' && data.photos?.done_at ? vnHM(data.photos.done_at)
      : m === 'out' ? me?.out_time || undefined
      : m === 'report' ? s.sub.replace(/^Đã sao chép lúc /, '')
      : m === 'handover' && s.state === 'done' ? s.sub.split(' · ')[0].replace(/^Đưa chủ /, '')
      : undefined;
    return { done: s.state === 'done', info, s };
  };

  const blocks = mergeReminders(QUY_TRINH_CA.blocks, data.reminders, weekdayOf(today));
  const cur = currentBlock(blocks, nowHM);
  const curAt = cur >= 0 ? blocks[cur].at! : '';
  const lineAfter = nowLineAfter(blocks, nowHM);

  const Mark = ({ done, late, skip }: { done: boolean; late: boolean; skip?: boolean }) => skip
    ? <span style={{ width: 18, height: 18, flexShrink: 0 }} />
    : done
      ? <span style={{ width: 18, height: 18, borderRadius: 9, background: 'var(--brand)', color: '#fff', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>✓</span>
      : <span style={{ width: 18, height: 18, borderRadius: 9, border: `2px solid ${late ? '#d9822b' : 'var(--border-strong, #c9c9c9)'}`, boxSizing: 'border-box', flexShrink: 0 }} />;

  const nowLine = (
    <div className="row" style={{ gap: 6, margin: '2px 0' }}>
                    <span className="xs strong num" style={{ color: 'var(--danger)', width: 44 }}>{nowHM}</span>
                    <span style={{ flex: 1, height: 2, background: 'var(--danger)' }} />
                    <span className="xs strong" style={{ color: 'var(--danger)' }}>BÂY GIỜ</span>
                  </div>
  );

  return (
    <div className="screen">
      {header}
      <main className="main no-nav">
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
            <span className="row xs" style={{ gap: 6 }}><Mark done late={false} />đã làm trên app</span>
            <span className="row xs" style={{ gap: 6 }}><Mark done={false} late={false} />chưa làm</span>
            <span className="row xs" style={{ gap: 6 }}><Mark done={false} late />quá giờ</span>
          </div>
          <span className="xs muted">Chỉ đánh dấu việc bắt buộc làm trên app. Việc khác chỉ để nhắc. Nhắc việc của thứ khác thì in mờ.</span>
        </section>

        <section className="card" style={{ padding: '8px 12px' }}>
          {lineAfter === -1 && nowLine}
          {blocks.map((b, i) => {
            const end = blockEnd(blocks, i);
            const isCur = !!b.at && b.at === curAt && !b.remind;
            const past = !!b.at && !b.remind && b.at < curAt;
            return (
              <div key={i}>
                <div style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: i ? '1px solid var(--border)' : undefined, opacity: b.off ? 0.55 : 1 }}>
                  <div className="small strong num" style={{ width: 44, flexShrink: 0, color: isCur ? 'var(--ink-brand)' : past ? 'var(--ink-muted)' : undefined }}>{b.at ? b.at.replace(/^0/, '') : 'Vắng'}</div>
                  <div className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="strong" style={past ? { color: 'var(--ink-muted)' } : undefined}>{b.title}</span>
                      {isCur && <span className="badge" style={{ background: 'var(--brand)', color: '#fff' }}>Đang diễn ra</span>}
                      {b.tag && <span className="badge ok">{b.tag}</span>}
                    </div>
                    {b.items.map((it, k) => {
                      if (it.note) return <span key={k} className="xs muted" style={{ paddingLeft: 26 }}>{it.text.replace('{photo_until}', data.photoUntil.replace(/^0/, ''))}</span>;
                      if (it.mark) {
                        const m = markOf(it.mark);
                        const due = it.mark === 'photo' ? data.photoUntil : end;
                        const late = !m.done && !m.skip && !!due && nowHM > due;
                        const go = !m.done && !m.skip && m.s?.state === 'now' && m.s.to;
                        return (
                          <div key={k} className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                            <Mark done={m.done} late={late} skip={!!m.skip} />
                            <span className="grow small" style={{ display: 'flex', flexDirection: 'column' }}>
                              <span>{it.text} <span className="badge" style={{ fontSize: 10, padding: '0 5px' }}>APP</span></span>
                              {m.skip && <span className="xs muted">{m.skip}</span>}
                            </span>
                            {m.done && m.info && <span className="xs muted num" style={{ whiteSpace: 'nowrap' }}>{m.info}</span>}
                            {go && <Link to={m.s!.to!} className="xs strong" style={{ color: 'var(--ink-brand)', whiteSpace: 'nowrap', textDecoration: 'none' }}>{m.s!.action} ›</Link>}
                          </div>
                        );
                      }
                      return (
                        <div key={k} className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                          <span style={{ width: 18, display: 'inline-flex', justifyContent: 'center', flexShrink: 0, paddingTop: 7 }}><span style={{ width: 5, height: 5, borderRadius: 3, background: 'var(--ink-muted)' }} /></span>
                          <span className="grow small">{it.text}{it.app && <> <span className="badge" style={{ fontSize: 10, padding: '0 5px' }}>APP</span></>}{it.app && it.to && it.text.startsWith('Nấu nước đường') ? <span className="xs muted"> · Không bắt buộc</span> : null}</span>
                          {it.app && it.to && <Link to={it.to} className="xs strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', whiteSpace: 'nowrap' }}>Mở ›</Link>}
                        </div>
                      );
                    })}
                  </div>
                </div>
                {i === lineAfter && nowLine}
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
