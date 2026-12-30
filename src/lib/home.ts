import { supabase } from './supabase';
import { parseAttSettings, type AttRow, type AttSettings } from './attendance';
import type { CashHandover } from './cash';
import { parseCashGives, type CashGive } from './cashGive';
import type { OldCash } from './backdate';
import type { AfterCount } from './afterCount';
import { parseCookBatches } from './cookBatch';
import { parseCashLive } from './dayReport';
import { parseStockTasks } from './dueStock';
import { parseFlow } from './flow';
import { buildKet } from './ket';
import { parseKitchenStock } from './kitchenStock';
import { parsePrep } from './prep';
import { parseReminders } from './reminders';
import type { OutletPhotos } from './shopPhotos';
import { parseSyrupPlan, parseSyrupState } from './syrup';
import { parseTransfers } from './transfers';

/**
 * Mọi số liệu của Trang chủ trong một lượt gửi (0237, Tùng 30/12 15:31).
 * Trước đây màn này gửi 30–40 lệnh cùng lúc, máy chủ gói miễn phí bị hãm nên chờ tới vài chục giây.
 * Cần thêm dữ liệu thì thêm vào fn_home, đừng gửi thêm lệnh riêng.
 */
export async function fetchHome(oid: string, date: string, allHandovers: boolean) {
  const t0 = Date.now();
  const { data, error } = await supabase.rpc('fn_home', { p_outlet: oid, p_date: date, p_all_handovers: allHandovers });
  if (error) throw error;
  return parseHome(data as Record<string, any>, oid, date, t0);
}

export function parseHome(d: Record<string, any>, oid: string, date: string, t0: number) {
  const err: Record<string, string> = d.err || {};
  // Phần không áp dụng cho cơ sở này, hoặc máy chủ tính lỗi, thì coi như chưa có; Trang chủ vẫn chạy
  const part = <T, R>(k: string, f: (x: any) => T, none: R): T | R => (d[k] == null || err[k] ? none : f(d[k]));
  const row = (k: string) => part(k, (x) => x[0] ?? null, null);
  const end = row('ends'), open = row('cash_opens');
  const handovers = part('handovers', (x) => x as CashHandover[], [] as CashHandover[]);
  const gives = part('gives', parseCashGives, [] as CashGive[]);
  return {
    err,
    flow: part('flow', parseFlow, null),
    sales: part('sales', (x) => x as { bottles: number; revenue_vnd: number; orders_count: number; gift_orders_count?: number }, null),
    lastEnd: end, open, handovers, gives,
    att: part('attendance', (x) => x as AttRow[], null),
    attSt: part('att_settings', (x) => parseAttSettings(x, t0), null as AttSettings | null),
    pendingDay: part('pending_day', (x) => x as string, null),
    grant: row('grants') as { business_date: string; reason: string | null } | null,
    transfers: part('transfers', parseTransfers, []),
    photos: part('photos', (x) => x as OutletPhotos, null),
    reminders: part('reminders', parseReminders, []),
    syrupPlan: part('syrup_plan', parseSyrupPlan, null),
    /** ml nước đường trên sổ; null khi chưa tải được */
    syrupMl: part('syrup', (x) => parseSyrupState(x).syrup.book, null),
    tasks: part('tasks', parseStockTasks, []).filter((t) => t.status === 'open'),
    copiedAt: (row('copies') as { at: string } | null)?.at || null,
    live: part('live', parseCashLive, null),
    kitchen: part('cook', parseCookBatches, null), kstock: part('kstock', parseKitchenStock, null), prep: part('prep', parsePrep, null),
    // Két còn (TM20, TM21): chỉ chi nhánh. Thiếu một khoản thì không hiện số, vì số sẽ sai.
    ket: d.pays == null || ['ends', 'cash_opens', 'pays', 'shift', 'gives', 'handovers', 'after', 'old_cash'].some((k) => err[k]) ? null : buildKet(oid, date, {
      e: end?.business_date === date ? end : null, o: open, pays: d.pays, spent: Number(d.shift) || 0,
      gives: gives.filter((g) => g.business_date === date), hands: handovers, after: (d.after as AfterCount | null) ?? null, old: (d.old_cash || []) as OldCash[], people: d.people || []
    })
  };
}
