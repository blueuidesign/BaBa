import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { vnToday } from '../lib/format';
import CashGiveForm from '../components/CashGiveForm';
import { Header, Loading } from '../components/ui';
import { fetchCashHandovers } from '../lib/cash';

/**
 * Lấy tiền khỏi két (thiết kế TM11; Tùng 11/12 08:54, 08:58, 09:04): màn riêng của chủ, mở từ nút chữ ở màn Tiền mặt.
 * Chi nhánh ở ?cn= (màn Tiền mặt hỏi chi nhánh trước khi đang chọn bếp). Bấm Lấy là tiền chuyển sang chủ ngay.
 */
export default function CashTake() {
  const { outlets, isAdmin, bump } = useApp();
  const [sp] = useSearchParams();
  const cn = sp.get('cn') || '';
  const o = outlets.find((x) => x.id === cn);
  const ok = !!o && o.model !== 'KITCHEN' && (o.role === 'owner' || o.role === 'admin' || isAdmin);
  const today = vnToday();
  const [ver, setVer] = useState(0);
  const { data, loading } = useLoad(async () => {
    if (!ok) return null;
    const [rows, end, keep] = await Promise.all([
      fetchCashHandovers(cn, today),
      supabase.from('day_ends').select('cash_counted_vnd,created_at').eq('outlet_id', cn).eq('business_date', today).eq('status', 'active').order('created_at', { ascending: false }).limit(1),
      supabase.rpc('cash_keep_default', { p_outlet: cn })
    ]);
    const e = (end.data || [])[0] as { cash_counted_vnd: number | null; created_at: string } | undefined;
    return { mine: rows.find((r) => r.outlet_id === cn && r.business_date === today && r.state !== 'cancelled') || null, box: { counted: e?.cash_counted_vnd ?? null, at: e?.created_at ?? null }, keepDefault: (keep.data as number) ?? 200000 };
  }, [cn, ver]);
  if (!ok) return <Navigate to="/tien-mat" replace />;
  return (
    <div className="screen">
      <Header title="Lấy tiền khỏi két" sub={`${o!.name} · chủ tự lấy, không cần ai xác nhận`} back="/tien-mat" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data ? null : (
          <CashGiveForm outletId={cn} box={data.box} keepDefault={data.keepDefault} today={data.mine} mode="take" back="/tien-mat" onDone={() => { setVer((v) => v + 1); bump(); }} />
        )}
      </main>
    </div>
  );
}
