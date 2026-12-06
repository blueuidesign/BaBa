import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { GROUP_COLOR, GROUP_NAME, GROUP_ORDER } from '../lib/reports';
import { loadExpenseCats, type ExpCat, type ExpenseRow } from '../lib/expenses';
import { addDays } from '../lib/period';
import { vnd } from '../lib/format';
import { Empty, Header, Loading, Nav } from '../components/ui';

const isDay = (x: string | null) => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x);

/**
 * Chi tiết chi phí (Tùng 06/12): mở từ nút "Chi tiết" ở card biểu đồ tròn màn Chi phí.
 * Cùng kỳ với màn Chi phí (?tu=&den= cả hai đầu đều tính; không có tu = Toàn bộ). Số tiền đầy đủ, không rút gọn.
 * Mỗi nhóm một card: tổng nhóm, % trên tổng chi, rồi từng loại với số tiền, số khoản, % trong nhóm.
 */
export default function ExpenseDetail() {
  const { outlet } = useApp();
  const [sp] = useSearchParams();
  const tu = isDay(sp.get('tu')) ? sp.get('tu')! : null;
  const den = isDay(sp.get('den')) ? sp.get('den')! : null;
  const label = sp.get('nhan') || 'Toàn bộ';
  const focus = sp.get('nhom');
  const [cats, setCats] = useState<ExpCat[]>([]);
  useEffect(() => {
    loadExpenseCats().then(setCats).catch(() => setCats([]));
  }, []);

  const { data, loading, error } = useLoad(
    async (oid) => {
      const out: ExpenseRow[] = [];
      for (let off = 0; ; off += 1000) {
        let q = supabase.from('expenses').select('*').eq('outlet_id', oid).order('id').range(off, off + 999);
        if (tu) q = q.gte('spent_on', tu);
        if (den) q = q.lt('spent_on', addDays(den, 1));
        const { data, error } = await q;
        if (error) throw error;
        out.push(...((data || []) as ExpenseRow[]));
        if ((data || []).length < 1000) break;
      }
      return out;
    },
    [tu, den]
  );

  const catById = useMemo(() => Object.fromEntries(cats.map((c) => [c.id, c])), [cats]);
  // Tổng gồm cả bản gốc đã hủy và bản đảo (tự triệt tiêu), như màn Chi phí và báo cáo
  const groups = useMemo(() => {
    const rows = data || [];
    return GROUP_ORDER.map((g) => {
      const inG = rows.filter((r) => ((r.category_id && catById[r.category_id]?.group_code) || 'van_hanh') === g);
      const m = new Map<string, { name: string; vnd: number; n: number; sort: number }>();
      inG.forEach((r) => {
        const c = r.category_id ? catById[r.category_id] : undefined;
        const k = c?.id || 'khac';
        const x = m.get(k) || { name: c?.name || 'Chưa có loại', vnd: 0, n: 0, sort: c?.sort_order ?? 999 };
        x.vnd += r.amount_vnd;
        if (r.status === 'active') x.n += 1;
        m.set(k, x);
      });
      const types = [...m.values()].filter((t) => t.vnd !== 0).sort((a, b) => b.vnd - a.vnd || a.sort - b.sort);
      return { g, vnd: types.reduce((s, t) => s + t.vnd, 0), types };
    });
  }, [data, catById]);
  const total = groups.reduce((s, x) => s + x.vnd, 0);
  const pct = (v: number, of: number) => (of ? `${Math.round((v / of) * 100)}%` : '0%');

  useEffect(() => {
    if (focus && data && cats.length) document.getElementById(`nhom-${focus}`)?.scrollIntoView({ block: 'start' });
  }, [focus, data, cats.length]);

  if (!outlet) return null;
  return (
    <div className="screen">
      <Header title="Chi tiết chi phí" sub={`${outlet.name} · ${label}`} back="/chi-phi" />
      <main className="main">
        {(loading && !data) || !cats.length ? (
          <Loading />
        ) : error ? (
          <Empty icon="coin" title="Không tải được chi phí" text="Kiểm tra mạng rồi quay lại màn Chi phí, bấm Chi tiết lần nữa." />
        ) : total === 0 ? (
          <Empty icon="coin" title="Kỳ này chưa có khoản chi nào" text="Quay lại màn Chi phí để chọn kỳ khác hoặc thêm khoản chi." />
        ) : (
          <>
            <section className="card">
              <span className="small strong muted">Tổng chi · {label}</span>
              <span className="num" style={{ fontSize: 26, fontWeight: 700 }}>{vnd(total)}</span>
              <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--border)' }} aria-hidden>
                {groups.filter((x) => x.vnd > 0).map((x) => (
                  <span key={x.g} style={{ width: `${(x.vnd / total) * 100}%`, background: GROUP_COLOR[x.g] }} />
                ))}
              </div>
            </section>
            {groups.filter((x) => x.vnd !== 0).map((x) => (
              <section key={x.g} id={`nhom-${x.g}`} className="card tight" style={{ scrollMarginTop: 72 }}>
                <div className="row" style={{ gap: 8, padding: '12px 0 6px' }}>
                  <span className="sw" style={{ width: 12, height: 12, borderRadius: 3, background: GROUP_COLOR[x.g], flexShrink: 0 }} />
                  <span className="h2 grow" style={{ margin: 0 }}>{GROUP_NAME[x.g]}</span>
                  <span className="xs muted">{pct(x.vnd, total)}</span>
                  <strong className="num">{vnd(x.vnd)}</strong>
                </div>
                {x.types.map((t) => (
                  <div key={t.name} className="list-row" style={{ minHeight: 48, borderTop: '1px solid var(--border)' }}>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span>{t.name}</span>
                      <span className="xs muted">{t.n} khoản · {pct(t.vnd, x.vnd)} của nhóm</span>
                    </span>
                    <span className="num strong">{vnd(t.vnd)}</span>
                  </div>
                ))}
              </section>
            ))}
            <p className="xs muted">Số tiền đầy đủ theo từng loại chi, cùng kỳ với màn Chi phí. Khoản đã sửa hoặc hủy không tính. Đầu tư thiết bị không trừ vào lãi tháng, chỉ trừ ở báo cáo Toàn bộ.</p>
          </>
        )}
      </main>
      <Nav />
    </div>
  );
}
