import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { parseDamageKey, type Damage } from '../components/DamageStep';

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

/** Tiền ước tính của cả bảng hàng hỏng (đã nấu tính 1 g = 1 g gốc) */
export const damageTotal = (d: Damage, costs: Record<string, number>) =>
  Math.round(Object.entries(d).reduce((a, [k, x]) => a + (x.qty > 0 ? x.qty * (costs[parseDamageKey(k).id] || 0) : 0), 0));

/** Dòng gửi lên DB */
export const damageLines = (d: Damage) => Object.entries(d).filter(([, x]) => x.qty > 0).map(([k, x]) => {
  const { kind, id } = parseDamageKey(k);
  return { ingredient_id: id, qty: x.qty, reason_code: x.reason, cooked: kind === 'cooked', note: x.note?.trim() || null };
});

/** Mặc định: người hủy = người đang dùng máy (nếu thuộc cơ sở), người phụ trách = chủ cơ sở đầu tiên */
export function defaultWho(people: Person[], me: string | undefined) {
  const owner = people.find((p) => p.role === 'owner')?.user_id || null;
  const by = (me && people.some((p) => p.user_id === me) ? me : null) || me || null;
  return { by, resp: owner };
}
