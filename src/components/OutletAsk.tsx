import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { timeHM } from '../lib/format';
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
