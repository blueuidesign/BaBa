import type { BagKey } from '../components/Bags';

/** Số túi tự chọn cho túi 1 ly, 2 ly; parts là số ly lúc chọn, số ly đổi thì chọn lại từ đầu (T6). null = chưa chọn. */
export type BagPick = { one: number; two: number; parts: number } | null;
/** Số túi nhiều nhất mỗi loại của một đơn, máy chủ chặn cùng số (0235). */
export const BAG_MAX = 99;

/** Túi có sẵn: cứ 2 ly một túi 2 ly, lẻ thì thêm một túi 1 ly. Máy chủ tính giống vậy khi app không gửi (_set_order_bags). */
export const autoBags = (parts: number) => ({ one: parts % 2, two: Math.floor(parts / 2) });
export const bagsOf = (parts: number, pick: BagPick) => (pick && pick.parts === parts ? { one: pick.one, two: pick.two } : autoBags(parts));

export const BAG_LABEL: Record<BagKey, string> = { two: 'túi 2 ly', one: 'túi 1 ly', cool: 'túi giữ nhiệt' };
const KEY: Record<string, BagKey> = { tui_2: 'two', tui: 'one', tui_giu_nhiet: 'cool' };

/** Túi đã trừ kho của một đơn, từ fn_order_bags. vnd chỉ có với chủ, admin. */
export type OrderBag = { code: string; qty: number; vnd: number | null };
export const bagsText = (b: OrderBag[]) => b.map((x) => `${x.qty} ${BAG_LABEL[KEY[x.code]]}`).join(', ');
export const bagsVnd = (b: OrderBag[]) => b.reduce((s, x) => s + (Number(x.vnd) || 0), 0);
export const bagKey = (code: string) => KEY[code];

type Row = { bag_1?: number | null; bag_2?: number | null; bag_cool?: number | null };
/** Lịch sử sửa đơn: chỉ ghi khi lần sửa có đổi túi; đơn trước 0235 chưa có số thì không ghi. */
export function bagChange(a: Row, b: Row): string {
  const same = (['bag_1', 'bag_2', 'bag_cool'] as const).every((k) => (a[k] ?? null) === (b[k] ?? null));
  if (same || a.bag_1 == null || b.bag_1 == null) return '';
  const t = ([['two', a.bag_2], ['one', a.bag_1], ['cool', a.bag_cool]] as [BagKey, number | null | undefined][]).filter(([, n]) => n).map(([k, n]) => `${n} ${BAG_LABEL[k]}`).join(', ');
  return ` · ${t || 'không túi'}`;
}
