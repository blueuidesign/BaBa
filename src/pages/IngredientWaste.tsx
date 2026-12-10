import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad, fetchStock } from '../lib/data';
import { ddmm, vnd, vnToday } from '../lib/format';
import { addDays } from '../lib/period';
import { Empty, Header, Loading, useToast } from '../components/ui';
import DamageStep, { damageCount, type Damage } from '../components/DamageStep';
import WhoFields from '../components/WhoFields';
import { damageLines, damageTotal, defaultWho, usePeople, useWasteCosts } from '../lib/waste';

const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const dayLabel = (d: string, today: string) =>
  d === today ? `Hôm nay, ${ddmm(d)}` : d === addDays(today, -1) ? `Hôm qua, ${ddmm(d)}` : `${WD[new Date(d + 'T00:00:00Z').getUTCDay()]}, ${ddmm(d)}`;

/**
 * Hủy hàng hỏng · màn riêng của chủ cơ sở (thiết kế HH02, HH03, Tùng duyệt 08/12/2026).
 * Giống bước Hủy hàng hỏng của Ghi cuối ngày: 3 tab Đã nấu · Gốc · Vật tư, lý do theo dòng, ghi chú tùy chọn.
 * Thêm: ngày hủy trong 7 ngày gần nhất, ghi nhiều lần (mỗi lần một phiếu), người hủy, người phụ trách, tiền ước tính.
 * Chỉ chủ cơ sở hoặc admin (DB chặn ở fn_post_ingredient_waste); nhân viên hủy ở Ghi cuối ngày.
 */
export default function IngredientWaste() {
  const { outlet, catalog, canManage, bump, session } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const today = vnToday();
  const [date, setDate] = useState(today);
  const [damage, setDamage] = useState<Damage>({});
  const [who, setWho] = useState<{ by: string | null; resp: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const people = usePeople(outlet?.id);
  const costs = useWasteCosts(outlet?.id, date);
  const me = session?.user.id;
  useEffect(() => { if (!who && people.length) setWho(defaultWho(people, me)); }, [people, me, who]);
  const { data: stock } = useLoad((oid) => fetchStock(oid), []);
  const onHand = useMemo(() => Object.fromEntries((stock || []).map((s) => [s.ingredient_id, Number(s.qty_on_hand)])), [stock]);
  // 0136 (KH11): mặt hàng đã ngâm, đã nấu, cấp đông chưa có giá riêng thì ước tính theo giá hàng khô (máy chủ tính giống vậy)
  const costsAll = useMemo(() => {
    const out: Record<string, number> = { ...costs };
    const by = catalog?.ingredientById || {};
    for (const i of catalog?.ingredients || []) {
      const dry = i.soaked_of || i.cooked_of || (i.frozen_of ? by[i.frozen_of]?.cooked_of : null);
      if (dry && out[i.id] == null && out[dry] != null) out[i.id] = out[dry];
    }
    return out;
  }, [costs, catalog]);
  if (!outlet) return null;

  if (!canManage) return (
    <div className="screen">
      <Header title="Hủy hàng hỏng" sub={outlet.name} back="/tai-khoan" />
      <main className="main no-nav">
        <Empty icon="trash" title="Chỉ chủ cơ sở dùng màn này" text="Nhân viên ghi hàng hỏng ở bước Hủy hàng hỏng của Ghi cuối ngày." />
        <button className="btn block" onClick={() => nav('/cuoi-ngay')}>Mở Ghi cuối ngày</button>
      </main>
    </div>
  );

  const c = damageCount(damage);
  const total = damageTotal(damage, costsAll);
  const why = !c.total ? 'Chọn mục cần hủy' : c.missing ? `Chọn lý do cho ${c.missing} mục` : null;
  const days = Array.from({ length: 7 }, (_, k) => addDays(today, -k));
  const otherMonth = date.slice(0, 7) !== today.slice(0, 7);

  async function save() {
    if (why || busy) return;
    setErr(null);
    setBusy(true);
    const { data, error } = await supabase.rpc('fn_post_ingredient_waste', {
      p: { outlet_id: outlet!.id, client_id: crypto.randomUUID(), business_date: date,
           destroyed_by: who?.by, responsible_id: who?.resp, lines: damageLines(damage) }
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    toast.show(`Đã ghi hủy ${c.total} mục · ${vnd((data as any)?.total_vnd || 0)}, đã trừ kho`);
    setDamage({});
    bump();
  }

  return (
    <div className="screen">
      <Header title="Hủy hàng hỏng" sub={outlet.name} back="/tai-khoan"
        right={<Link to="/kho/huy/phieu" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', paddingRight: 6 }}>Phiếu đã ghi ›</Link>} />
      <main className="main no-nav with-bar">
        {!catalog ? <Loading /> : (
          <>
            <WhoFields people={people} by={who?.by ?? me ?? null} resp={who?.resp ?? null} onChange={setWho}
              extra={(
                <label className="who-row" style={{ cursor: 'default' }}>
                  <span className="muted">Ngày hủy</span>
                  <select value={date} onChange={(e) => setDate(e.target.value)} aria-label="Ngày hủy"
                    style={{ border: 0, background: 'transparent', font: 'inherit', fontWeight: 700, color: 'var(--ink)', textAlign: 'right', cursor: 'pointer' }}>
                    {days.map((d) => <option key={d} value={d}>{dayLabel(d, today)}</option>)}
                  </select>
                </label>
              )} />
            {otherMonth && <span className="warn-line">Ngày {ddmm(date)} thuộc tháng {Number(date.slice(5, 7))}. Ghi hủy ngày này sẽ làm đổi báo cáo lãi tháng {Number(date.slice(5, 7))}.</span>}
            <DamageStep ingredients={catalog.ingredients} onHand={onHand} value={damage} costs={costsAll} banner={false} kitchen={outlet.model === 'KITCHEN'}
              onChange={(d) => { setErr(null); setDamage(d); }} />
            <p className="xs muted">Tiền tính theo giá chuẩn ngày hủy, nằm ở mục Hao hụt của báo cáo lãi ròng. Chỉ ghi được trong 7 ngày gần nhất.</p>
          </>
        )}
      </main>
      <div className="bar no-nav" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
        {err && <span className="err">{err}</span>}
        {c.total > 0 && <div className="row between small"><span className="muted">{c.total} mục ở cả 3 tab</span><strong className="num">≈ {vnd(total)}</strong></div>}
        <button className="btn lg block" disabled={!!why || busy} onClick={save}>{busy ? 'Đang ghi…' : why || `Ghi hủy ${c.total} mục`}</button>
      </div>
      {toast.node}
    </div>
  );
}
