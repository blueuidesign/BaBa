import { useState } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, num, unitLabel, vnd, vnToday } from '../lib/format';
import { addDays } from '../lib/period';
import { Empty, Header, Loading, useToast } from '../components/ui';
import { isTwin, damageReasonLabel, partFromDb, partsText, reasonLabel } from '../components/DamageStep';
import { usePeople } from '../lib/waste';

type Rec = { id: string; business_date: string; reason_code: string; note: string | null; total_vnd: number; status: string; reversal_reason: string | null;
  day_end_id: string | null; destroyed_by: string | null; responsible_id: string | null; created_by: string | null;
  waste_record_lines: { ingredient_id: string; qty: number; reason_code: string | null; cooked: boolean; note: string | null }[];
  waste_record_parts?: { ingredient_id: string; cooked: boolean; seq: number; box_id: string | null; box_label: string | null; tare_each: number; box_count: number; gross_qty: number }[] };

const monthEnd = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
};
const shiftMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
};

/**
 * Phiếu hủy hàng hỏng theo tháng (thiết kế HH04, Tùng 08/12/2026): mọi phiếu của cơ sở, cả phiếu từ Ghi cuối ngày.
 * Phiếu ghi ở màn riêng hoàn tác được kèm lý do; phiếu của Ghi cuối ngày sửa, hoàn tác ở Ghi cuối ngày.
 */
export default function WasteRecords() {
  const { outlet, catalog, canManage, bump, session } = useApp();
  const toast = useToast();
  const [month, setMonth] = useState(vnToday().slice(0, 7));
  const [undo, setUndo] = useState<{ id: string; why: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const people = usePeople(outlet?.id);
  const { data: recs, loading } = useLoad(async (oid) => {
    const { data } = await supabase.from('waste_records')
      .select('id,business_date,reason_code,note,total_vnd,status,reversal_reason,day_end_id,destroyed_by,responsible_id,created_by,waste_record_lines(ingredient_id,qty,reason_code,cooked,note),waste_record_parts(ingredient_id,cooked,seq,box_id,box_label,tare_each,box_count,gross_qty)')
      .eq('outlet_id', oid).gte('business_date', `${month}-01`).lte('business_date', monthEnd(month))
      .order('business_date', { ascending: false }).order('created_at', { ascending: false });
    return (data || []) as Rec[];
  }, [month, ver]);
  if (!outlet) return null;
  const nameOf = (id: string | null) => (id && people.find((p) => p.user_id === id)?.name) || null;
  const active = (recs || []).filter((r) => r.status === 'active');
  const all = catalog?.ingredientById || {};
  const thisMonth = vnToday().slice(0, 7);

  async function reverse() {
    if (!undo || !undo.why.trim()) return;
    setErr(null);
    const { error } = await supabase.rpc('fn_reverse_ingredient_waste', { p_id: undo.id, p_reason: undo.why.trim() });
    if (error) return setErr(errorText(error));
    toast.show('Đã hoàn tác phiếu hủy, kho đã cộng lại');
    setUndo(null);
    setVer((v) => v + 1);
    bump();
  }

  return (
    <div className="screen">
      <Header title="Phiếu hủy hàng hỏng" sub={outlet.name} back="/kho/huy" />
      <main className="main no-nav">
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <span className="chip on">Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</span>
          <button type="button" className="chip" aria-label="Tháng sau" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
          <span className="small muted num" style={{ marginLeft: 'auto' }}>{active.length} phiếu · {vnd(active.reduce((a, r) => a + r.total_vnd, 0))}</span>
        </div>
        {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
        {loading && !recs ? <Loading /> : !recs?.length ? (
          <Empty icon="trash" title="Tháng này chưa có phiếu hủy" text="Hàng hỏng ghi ở Hủy hàng hỏng hoặc Ghi cuối ngày sẽ hiện ở đây." />
        ) : (
          <section className="card tight">
            {recs.map((r) => {
              const by = nameOf(r.destroyed_by) || nameOf(r.created_by);
              const resp = nameOf(r.responsible_id);
              // Nhân viên hoàn tác phiếu do chính mình ghi trong 7 ngày (Tùng 11/12 10:06); chủ mọi phiếu
              const canUndo = !r.day_end_id && r.status === 'active' && (canManage || (r.created_by === session?.user.id && r.business_date >= addDays(vnToday(), -6)));
              return (
                <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: r.status === 'active' ? 1 : 0.55 }}>
                  <div className="row between">
                    <span className="strong">{ddmm(r.business_date)} · {r.day_end_id ? 'Ghi cuối ngày' : r.waste_record_lines.every((l) => l.reason_code) ? 'Ghi bù' : reasonLabel(r.reason_code)}{r.status !== 'active' ? ' · đã hoàn tác' : ''}</span>
                    <span className="num strong">{r.status === 'active' ? vnd(r.total_vnd) : <s>{vnd(r.total_vnd)}</s>}</span>
                  </div>
                  {(by || resp) && <span className="xs muted" style={{ display: 'block' }}>{by ? `Hủy: ${by}` : ''}{by && resp ? ' · ' : ''}{resp ? `Phụ trách: ${resp}` : ''}</span>}
                  <span className="xs muted" style={{ display: 'block' }}>
                    {r.waste_record_lines.map((l) => `${all[l.ingredient_id]?.name || 'Nguyên liệu'}${l.cooked && !isTwin(all[l.ingredient_id]) ? ' (sẵn dùng)' : ''} ${num(Number(l.qty), 1)} ${unitLabel(all[l.ingredient_id]?.unit || 'g')}${l.reason_code ? ` (${damageReasonLabel(l.reason_code).toLowerCase()}${l.note ? `: ${l.note}` : ''})` : ''}${(() => { const ps = (r.waste_record_parts || []).filter((x) => x.ingredient_id === l.ingredient_id && !!x.cooked === !!l.cooked).sort((a, b) => a.seq - b.seq); return ps.length ? ` [${partsText(ps.map(partFromDb))}]` : ''; })()}`).join(' · ')}
                    {r.day_end_id && r.status === 'active' ? ` · sửa, hoàn tác ở Ghi cuối ngày ${ddmm(r.business_date)}` : ''}{r.reversal_reason ? ` · lý do hoàn tác: ${r.reversal_reason}` : ''}
                  </span>
                  {canUndo && (undo?.id === r.id ? (
                    <div className="row" style={{ gap: 8, marginTop: 8 }}>
                      <input className="input" autoFocus placeholder="Lý do hoàn tác" value={undo.why} onChange={(e) => setUndo({ id: r.id, why: e.target.value })} style={{ flex: 1 }} />
                      <button className="btn sm" disabled={!undo.why.trim()} onClick={reverse}>Hoàn tác</button>
                      <button className="btn quiet sm" onClick={() => setUndo(null)}>Thôi</button>
                    </div>
                  ) : (
                    <button className="btn quiet sm" style={{ marginTop: 4, paddingLeft: 0 }} onClick={() => setUndo({ id: r.id, why: '' })}>Hoàn tác phiếu này</button>
                  ))}
                </div>
              );
            })}
          </section>
        )}
      </main>
      {toast.node}
    </div>
  );
}
