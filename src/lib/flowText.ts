import type { FlowPlan } from './flow';
export const planCups = (p: FlowPlan) => p.cups.reduce((a, c) => a + c.cups, 0);
/** Một dòng tóm tắt kế hoạch: tổng ly, số chi nhánh. */
export function cupsWord(p: FlowPlan, kitchen: boolean): string {
  const n = planCups(p), o = new Set(p.cups.filter((c) => c.cups > 0).map((c) => c.outlet_id)).size;
  return kitchen ? `Đã chốt ${n} ly cho ${o} chi nhánh` : `Đã chốt ${n} ly`;
}
