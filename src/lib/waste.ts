import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { parseDamageKey, partNet, partsQty, type Damage, type DamageKind } from '../components/DamageStep';

/** Người chọn được ở màn hủy hàng hỏng: nhân viên và chủ cơ sở (0082 fn_outlet_people) */
export type Person = { user_id: string; name: string; role: string };

export function usePeople(outletId: string | undefined) {
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    if (!outletId) return;
    let live = true;
    supabase.rpc('fn_outlet_people', { p_outlet: outletId }).then(({ data }) => { if (live) setPeople((data as Person[]) || []); });
    return () => { live = false; };
  }, [outletId]);
  return people;
}

/** Giá chuẩn mỗi đơn vị gốc (g, ml, cái) ở ngày hủy, cùng giá với phiếu hủy và mục Hao hụt */
export function useWasteCosts(outletId: string | undefined, date: string) {
  const [costs, setCosts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!outletId) return;
    let live = true;
    supabase.rpc('fn_waste_unit_costs', { p_outlet: outletId, p_date: date }).then(({ data }) => {
      if (live) setCosts(Object.fromEntries(((data as any[]) || []).filter((r) => r.unit_cost != null).map((r) => [r.ingredient_id, Number(r.unit_cost)])));
    });
    return () => { live = false; };
  }, [outletId, date]);
  return costs;
}

/** Tiền ước tính của cả bảng hàng hỏng */
export const damageTotal = (d: Damage, costs: Record<string, number>, ings: Record<string, { cook_ratio?: number | null }>) =>
  Math.round(Object.entries(d).reduce((a, [k, x]) => { const { kind, id } = parseDamageKey(k); return a + (x.qty > 0 ? x.qty * (unitCost(kind, costs[id], ings[id]) || 0) : 0); }, 0));
/** Giá một đơn vị của dòng hủy: dạng sẵn dùng của hàng gốc (thanh long đã gọt) = giá gốc ÷ tỷ lệ sẵn dùng/gốc, như 0214 ở database. */
export const unitCost = (kind: DamageKind, cost: number | undefined, i: { cook_ratio?: number | null } | undefined) => (cost == null ? undefined : kind === 'cooked' ? cost / (Number(i?.cook_ratio) || 1) : cost);
/** Dấu của số hủy, để biết người ghi vừa đổi số hay chỉ chọn lý do. */
export const damageSig = (d: Damage) => JSON.stringify(Object.entries(d).filter(([, x]) => x.qty > 0).map(([k, x]) => [k, x.qty]).sort());

/** Dòng gửi lên DB */
/** Dòng gửi lên DB. Dòng cân theo hộp gửi kèm từng lần cân (0188); qty = cộng các lần cân. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const damageLines = (d: Damage) => Object.entries(d).filter(([, x]) => x.qty > 0).map(([k, x]) => {
  const { kind, id } = parseDamageKey(k);
  const ps = (x.parts || []).filter((p) => partNet(p) != null);
  return { ingredient_id: id, qty: ps.length ? partsQty(ps) : x.qty, reason_code: x.reason, cooked: kind === 'cooked', note: x.note?.trim() || null,
    ...(ps.length ? { parts: ps.map((p) => ({ box_id: UUID.test(p.box) ? p.box : null, box_label: p.boxLabel || null, tare: p.box === 'bag' ? 0 : Number(p.tare.replace(',', '.')) || 0, n: p.box === 'bag' ? 1 : p.n, gross: Number(p.gross.replace(',', '.')) })) } : {}) };
});

/** Số ly ghi hủy theo mặt hàng ly (0207). */
export const cupQty = (d: Damage): Record<string, number> => Object.fromEntries(Object.entries(d).filter(([k, x]) => parseDamageKey(k).kind === 'cup' && x.qty > 0).map(([k, x]) => [parseDamageKey(k).id, x.qty]));
/** Số ly hủy theo món mà sổ kho chưa trừ: phần đang nhập, trừ phần của bản đã lưu khi đang sửa (bản cũ đã trừ sổ rồi). */
export function cupDamage(d: Damage, saved: { ingredient_id: string; qty: number }[], editing: boolean, ings: Record<string, { cup_of?: string | null }>): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (id: string, n: number) => { const p = ings[id]?.cup_of; if (p) out[p] = (out[p] || 0) + n; };
  for (const [id, n] of Object.entries(cupQty(d))) add(id, n);
  if (editing) for (const x of saved) add(x.ingredient_id, -x.qty);
  return out;
}

/** Mặc định: người hủy = người đang dùng máy (nếu thuộc cơ sở), người phụ trách = chủ cơ sở đầu tiên */
export function defaultWho(people: Person[], me: string | undefined) {
  const owner = people.find((p) => p.role === 'owner')?.user_id || null;
  const by = (me && people.some((p) => p.user_id === me) ? me : null) || me || null;
  return { by, resp: owner };
}
