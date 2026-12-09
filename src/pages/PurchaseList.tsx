import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, num, unitLabel, vnd, vnToday } from '../lib/format';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';

type Rec = {
  id: string; business_date: string; total_vnd: number | null; note: string | null; status: string; reversal_reason: string | null; edit_of: string | null;
  suppliers: { name: string } | null;
  purchase_lines: { ingredient_id: string; qty: number; unit_cost_vnd: number | null }[];
};

const monthEnd = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
};
const shiftMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
};

/**
 * Phiếu đã nhập theo tháng (Tùng 09/12/2026 18:58, migration 0130).
 * Chủ cơ sở sửa hoặc hủy phiếu; sửa = hủy phiếu cũ rồi ghi phiếu mới (sổ cái chỉ thêm). Số lượng hiện theo gam, ml hoặc cái.
 * Phiếu ghi từ màn Chi phí cũng sửa được ở đây (0131, Tùng 09/12 20:36): khoản chi ghi lại theo số mới, giữ loại chi cũ.
 */
export default function PurchaseList() {
  const { outlet, catalog, canManage, bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [month, setMonth] = useState(vnToday().slice(0, 7));
  const [showOld, setShowOld] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const { data, loading } = useLoad(async (oid) => {
    const { data: ps } = await supabase.from('purchases')
      .select('id,business_date,total_vnd,note,status,reversal_reason,edit_of,suppliers(name),purchase_lines(ingredient_id,qty,unit_cost_vnd)')
      .eq('outlet_id', oid).neq('status', 'reversal').gte('business_date', `${month}-01`).lte('business_date', monthEnd(month))
      .order('business_date', { ascending: false }).order('created_at', { ascending: false });
    const recs = (ps || []) as unknown as Rec[];
    const ids = recs.map((r) => r.id);
    const fromExpense = new Set<string>();
    if (ids.length) {
      const { data: es } = await supabase.from('expenses').select('purchase_id').in('purchase_id', ids).eq('source', 'manual').eq('status', 'active');
      (es || []).forEach((e: any) => fromExpense.add(e.purchase_id));
    }
    return { recs, fromExpense };
  }, [month, ver]);
  if (!outlet || !catalog) return null;
  const all = catalog.ingredientById;
  const recs = (data?.recs || []).filter((r) => showOld || r.status === 'posted');
  const posted = (data?.recs || []).filter((r) => r.status === 'posted');
  const oldCount = (data?.recs || []).length - posted.length;
  const thisMonth = vnToday().slice(0, 7);

  async function cancel(r: Rec) {
    const why = await reasonDialog({
      title: `Hủy phiếu nhập ${ddmm(r.business_date)}?`, text: 'Kho trừ lại số đã nhập, khoản chi của phiếu cũng hủy theo.', ok: 'Hủy phiếu', cancel: 'Thôi', danger: true,
      reason: { label: 'Lý do hủy', placeholder: 'Vd: nhập nhầm cơ sở', required: true }
    });
    if (!why?.trim()) return;
    setErr(null);
    const { error } = await supabase.rpc('fn_reverse_purchase', { p_id: r.id, p_reason: why.trim() });
    if (error) return setErr(errorText(error));
    toast.show('Đã hủy phiếu nhập, kho đã trừ lại');
    setVer((v) => v + 1);
    bump();
  }

  return (
    <div className="screen">
      <Header title="Phiếu đã nhập" sub={outlet.name} back="/kho/nhap" />
      <main className="main no-nav">
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <span className="chip on">Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</span>
          <button type="button" className="chip" aria-label="Tháng sau" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
          <span className="small muted num" style={{ marginLeft: 'auto' }}>{posted.length} phiếu · {vnd(posted.reduce((a, r) => a + (r.total_vnd || 0), 0))}</span>
        </div>
        {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
        {loading && !data ? <Loading /> : !recs.length ? (
          <Empty icon="truck" title="Tháng này chưa có phiếu nhập" text="Phiếu ghi ở Nhập hàng sẽ hiện ở đây.">
            <Link to="/kho/nhap" className="btn secondary">Nhập hàng</Link>
          </Empty>
        ) : (
          <section className="card tight">
            {recs.map((r) => {
              const live = r.status === 'posted';
              const viaExpense = data!.fromExpense.has(r.id);
              return (
                <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: live ? 1 : 0.55 }}>
                  <div className="row between">
                    <span className="strong">{ddmm(r.business_date)}{r.suppliers?.name ? ` · ${r.suppliers.name}` : ''}{r.purchase_lines.length && r.purchase_lines.every((l) => all[l.ingredient_id]?.cooked_of) ? ' · đồ đã nấu' : ''}{r.edit_of ? ' · đã sửa' : ''}{!live ? ' · đã hủy' : ''}</span>
                    <span className="num strong">{r.total_vnd ? (live ? vnd(r.total_vnd) : <s>{vnd(r.total_vnd)}</s>) : ''}</span>
                  </div>
                  <span className="xs muted" style={{ display: 'block' }}>
                    {r.purchase_lines.map((l) => `${all[l.ingredient_id]?.name || 'Vật tư'} ${num(Number(l.qty), 1)} ${unitLabel(all[l.ingredient_id]?.unit || 'g')}`).join(' · ')}
                    {r.note ? ` · ${r.note}` : ''}{r.reversal_reason ? ` · lý do: ${r.reversal_reason}` : ''}
                  </span>
                  {viaExpense && <span className="xs muted" style={{ display: 'block', marginTop: 2 }}>Ghi từ màn Chi phí. Sửa ở đây thì khoản chi đổi theo, giữ loại chi cũ.</span>}
                  {live && canManage && (
                    <div className="row" style={{ gap: 4, marginTop: 4 }}>
                      <button className="btn quiet sm" style={{ paddingLeft: 0 }} onClick={() => nav(`/kho/nhap?sua=${r.id}`)}>Sửa phiếu</button>
                      <button className="btn quiet sm" onClick={() => cancel(r)}>Hủy phiếu</button>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}
        {oldCount > 0 && (
          <button className="btn quiet sm" onClick={() => setShowOld(!showOld)}>{showOld ? 'Ẩn phiếu đã hủy, đã sửa' : `Hiện ${oldCount} phiếu đã hủy, đã sửa`}</button>
        )}
        {!canManage && <p className="xs muted">Chỉ chủ cơ sở sửa hoặc hủy được phiếu nhập.</p>}
      </main>
      {toast.node}
    </div>
  );
}
