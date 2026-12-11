import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { timeHM, vnToday } from '../lib/format';
import { canAsk, countAsk, readAsk, writeAsk } from '../lib/outletAsk';
import { confirmDialog } from './ui';

type Check = { ask: boolean; staff?: string[]; here_id?: string | null; here_name?: string | null; here_at?: string | null };

/**
 * Bọc màn có thao tác ghi mà nhân viên làm ở Trang chủ, Bán, Chi phí (đề xuất v0.4 mục 0.1).
 * Mở màn ở chi nhánh có nhân viên thì hỏi chủ có đúng đang làm cho cơ sở này không (KC01, KC02).
 * Chỉ nhắc, không chặn: bấm "Đúng" là làm tiếp; database không chặn ghi.
 */
export function OutletAsk({ fn, children }: { fn: string; children: ReactNode }) {
  const { outlet, outlets, selectOutlet } = useApp();
  const nav = useNavigate();
  const id = outlet?.id;
  useEffect(() => {
    if (!id || !outlet || outlet.model === 'KITCHEN' || !canAsk(readAsk(), id, fn)) return;
    let off = false;
    supabase.rpc('fn_outlet_check', { p_outlet: id }).then(async ({ data, error }) => {
      const c = data as Check | null;
      if (off || error || !c?.ask || !canAsk(readAsk(), id, fn)) return;
      writeAsk(countAsk(readAsk(), id, fn));
      const here = c.here_id ? outlets.find((o) => o.id === c.here_id) : undefined;
      const staff = (c.staff || []).join(', ');
      const go = await confirmDialog({
        title: `Bạn đang làm cho ${outlet.name}?`,
        text: here
          ? `${outlet.name} có nhân viên riêng (${staff}). Hôm nay bạn chấm công ở ${here.name}${c.here_at ? ` lúc ${timeHM(c.here_at)}` : ''}.`
          : `${outlet.name} có nhân viên riêng (${staff}). Nếu bạn đang đứng ở cơ sở khác, hãy đổi cơ sở trước khi ghi.`,
        cancel: `Đúng, ${outlet.name}`,
        ok: here ? `Chuyển sang ${here.name}` : 'Đổi cơ sở',
        tone: 'warn',
      });
      if (!go || off) return;
      if (here) selectOutlet(here.id);
      else nav('/co-so');
    });
    return () => { off = true; };
    // Hỏi một lần mỗi lần mở màn, và lại hỏi khi đổi cơ sở ngay trên màn đó
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fn]);
  return <>{children}</>;
}

/**
 * KC03 (Tùng 11/12 14:46): chủ, admin chọn một chi nhánh có người khác đứng quầy thì hỏi xác nhận trước khi chuyển.
 * Tên người vận hành: người khác đã chấm công ở đó hôm nay, không có thì nhân viên. Trả true khi được chuyển.
 * Sau khi chuyển, popup ở từng chức năng vẫn hỏi như cũ (Tùng 14:51).
 */
export async function confirmSwitch(o: { id: string; name: string; model: string }, me: string | undefined): Promise<boolean> {
  if (o.model === 'KITCHEN') return true;
  const { data, error } = await supabase.rpc('fn_outlet_check', { p_outlet: o.id });
  const c = data as Check | null;
  if (error || !c?.ask) return true;
  let name = (c.staff || []).join(', ');
  let q = supabase.from('attendance_events').select('user_id,at').eq('outlet_id', o.id).eq('business_date', vnToday()).eq('kind', 'in');
  if (me) q = q.neq('user_id', me);
  const { data: ins } = await q.order('at', { ascending: false }).limit(1);
  const uid = (ins as { user_id: string }[] | null)?.[0]?.user_id;
  if (uid) {
    const { data: p } = await supabase.from('profiles').select('full_name,email').eq('id', uid).maybeSingle();
    const n = (p as { full_name: string | null; email: string } | null);
    if (n) name = n.full_name?.trim() || n.email.split('@')[0];
  }
  return confirmDialog({
    title: `Chuyển sang ${o.name}?`,
    text: `Cơ sở ${o.name} đang được vận hành bởi ${name}. Bạn có muốn xem, thao tác với cơ sở này không?`,
    cancel: 'Không',
    ok: `Có, mở ${o.name}`,
    tone: 'warn',
  });
}
