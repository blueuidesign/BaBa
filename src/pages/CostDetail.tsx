import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { fetchCogsDetail, fetchProfit, mergeCogsRows, mergeProfitRows, reportProductId, type CogsDetail, type CogsSegment, type CostDetail as UnitDetail } from '../lib/profit';
import { ddmm, num, unitLabel, vnd, vnToday } from '../lib/format';
import { Bottle, Cup, Empty, Header, Icon, Loading, Nav } from '../components/ui';

const isDay = (x: string | null) => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x);
const span = (a: string, b: string) => (a === b ? ddmm(a) : `${ddmm(a)} – ${ddmm(b)}`);
/** Đơn giá: số lẻ (syrup 22,2 đ/ml) giữ 1 chữ số thập phân */
const price = (p: number | null, u: string) => (p == null ? 'chưa có giá' : `${num(Number(p), Number(p) < 100 ? 1 : 0)} đ/${unitLabel(u)}`);
/** 0174, 0175 (Tùng 14/12): công thức ghi gam sẵn dùng, đơn giá = giá gốc ÷ tỷ lệ; hiện cả phép chia khi tỷ lệ khác 1 */
const ratioNote = (raw: number | null | undefined, r: number | undefined, u: string) => (raw != null && r != null && Math.abs(Number(r) - 1) > 1e-9 ? ` (giá mua ${price(raw, u)} ÷ ${num(Number(r), 2)})` : '');
const KIND: Record<string, { title: string; color: string }> = {
  nl: { title: 'Nguyên liệu', color: '#296241' },
  syrup: { title: 'Syrup', color: '#7a5b2e' },
  pack: { title: 'Bao bì chai, cốc', color: '#C9A24A' }
};

/**
 * Chi tiết giá vốn hàng đã bán (thiết kế GV02–GV04, Tùng 06/12). Mở từ dòng "Giá vốn hàng đã bán" ở Báo cáo, cùng kỳ (?tu=&den=&nhan=).
 * Tổng = giá vốn món (chốt lúc bán) + túi đựng (theo đơn, từ 17/11). Hai cách xem: theo món, theo nguyên liệu và vật tư.
 * Một món hay một nguyên liệu có nhiều mức giá trong kỳ thì tách dòng theo mức giá, ghi khoảng ngày.
 */
export default function CostDetail() {
  const { outlet, catalog, canManage } = useApp();
  const [sp, setSp] = useSearchParams();
  const tu = isDay(sp.get('tu')) ? sp.get('tu')! : vnToday();
  const den = isDay(sp.get('den')) ? sp.get('den')! : tu;
  const label = sp.get('nhan') || span(tu, den);
  const tab = sp.get('xem') === 'nguyen-lieu' ? 'ing' : 'mon';
  const [open, setOpen] = useState<string | null>(null);

  const { data, loading, error } = useLoad(async (oid) => {
    const [d, p] = await Promise.all([fetchCogsDetail(oid, tu, den), fetchProfit(oid, tu, den)]);
    return { d, profit: p.by_product };
  }, [tu, den]);

  if (!outlet) return null;
  // Chỉ chủ cơ sở và admin xem chi tiết giá vốn; nhân viên chỉ thấy con số ở Báo cáo (Tùng 09/12 14:39)
  if (!canManage) return (
    <div className="screen">
      <Header title="Giá vốn hàng đã bán" back="/bao-cao" />
      <main className="main no-nav">
        <Empty icon="lock" title="Chỉ chủ cơ sở xem được chi tiết giá vốn" text="Số giá vốn vẫn hiện ở tab Báo cáo. Cần xem chi tiết thì nhờ chủ cơ sở mở giúp.">
          <Link to="/bao-cao" className="btn secondary">Về Báo cáo</Link>
        </Empty>
      </main>
    </div>
  );
  const prod = (id: string) => catalog?.allProducts.find((p) => p.id === id);
  // 0185: món đã gộp (Mầm Sáng Trí Tuệ) cộng vào món đích ở cả danh sách món và chi phí một chai
  const target = (pid: string) => reportProductId(catalog?.allProducts, pid);
  const unit: Record<string, UnitDetail | null> = {};
  if (data) mergeProfitRows(data.profit, target).forEach((x) => (unit[`${x.product_id}-${x.container}`] = x.detail));
  const d = data ? { ...data.d, by_product: mergeCogsRows(data.d.by_product, target) } : undefined;
  const total = d ? d.mon + d.bag : 0;
  const diff = d ? d.mon - d.recomputed : 0;
  const pick = (t: 'mon' | 'ing') => {
    const n = new URLSearchParams(sp);
    if (t === 'ing') n.set('xem', 'nguyen-lieu'); else n.delete('xem');
    setSp(n, { replace: true });
  };

  return (
    <div className="screen">
      <Header title="Chi tiết giá vốn" sub={`${outlet.name} · ${label}`} back="/bao-cao" />
      <main className="main">
        {loading && !d ? (
          <Loading />
        ) : error || !d ? (
          <Empty icon="chart" title="Không tải được giá vốn" text="Kiểm tra mạng rồi quay lại Báo cáo, bấm vào dòng Giá vốn hàng đã bán lần nữa." />
        ) : d.parts === 0 ? (
          <Empty icon="chart" title="Kỳ này chưa bán phần nào" text="Quay lại Báo cáo để chọn kỳ khác." />
        ) : (
          <>
            <section className="card" style={{ gap: 10 }}>
              <span className="small strong muted">Giá vốn hàng đã bán · {label}</span>
              <span className="num" style={{ fontSize: 26, fontWeight: 700 }}>{vnd(total)}</span>
              <div className="cd-sum">
                <div><span className="xs muted">Giá vốn món</span><strong className="num">{vnd(d.mon)}</strong></div>
                <div><span className="xs muted">Túi, quà tặng</span><strong className="num">{vnd(d.bag)}</strong></div>
              </div>
              <span className="xs muted">{d.parts} phần đã bán. Bằng đúng số "Giá vốn hàng đã bán" ở Báo cáo cùng kỳ.</span>
            </section>

            <div className="cd-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'mon'} className={tab === 'mon' ? 'on' : ''} onClick={() => pick('mon')}>Theo món</button>
              <button type="button" role="tab" aria-selected={tab === 'ing'} className={tab === 'ing' ? 'on' : ''} onClick={() => pick('ing')}>Theo nguyên liệu</button>
            </div>

            {tab === 'mon' ? (
              <section className="card tight">
                {d.by_product.map((r) => {
                  const p = prod(r.product_id);
                  const key = `${r.product_id}-${r.container}`;
                  const isOpen = open === key;
                  const segs = r.custom ? [] : r.segments;
                  const multi = segs.length > 1;
                  return (
                    <div key={key} style={{ borderBottom: '1px solid var(--border)' }}>
                      <button type="button" className="list-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}
                        style={{ border: 0, background: 'transparent', width: '100%', textAlign: 'left', cursor: 'pointer', color: 'var(--ink)' }}>
                        {r.container === 'coc' ? <Cup color={p?.color || null} size={28} /> : <Bottle color={p?.color || null} size={28} />}
                        <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                          <span className="strong">{p?.name || 'Món đã bỏ'}{r.container === 'coc' ? ' · cốc giấy' : ''}</span>
                          <span className="xs muted">
                            {r.custom ? `${r.qty} phần · tính theo gam khách chọn ở từng chai`
                              : multi ? <>{r.qty} phần · <span className="cd-tier">{segs.length} mức giá</span></>
                              : `${r.qty} phần × ${vnd(segs[0]?.unit)}${segs[0]?.less ? ' · ít đường' : ''}`}
                          </span>
                        </span>
                        <span className="num strong">{vnd(r.amount)}</span>
                        <span className="muted"><span style={{ display: 'inline-flex', transform: isOpen ? 'rotate(90deg)' : undefined }}><Icon name="chev" size={16} sw={2.2} /></span></span>
                      </button>
                      {multi && segs.map((s: CogsSegment, i) => (
                        <div key={i} className="cd-sub"><span>{span(s.first, s.last)}{s.less ? ' · ít đường' : ''}: {s.qty} phần × {vnd(s.unit)}</span><span className="num">{vnd(s.qty * s.unit)}</span></div>
                      ))}
                      {isOpen && <UnitBox detail={r.custom ? null : unit[key]} custom={r.custom} den={den} />}
                    </div>
                  );
                })}
              </section>
            ) : (
              <IngredientView d={d} />
            )}

            <BagCard d={d} />

            <section className="card" style={{ gap: 8 }}>
              <span className="h2">Đối chiếu</span>
              <div className="pl-line"><span>Giá vốn món</span><span>{vnd(d.mon)}</span></div>
              <div className="pl-line"><span>Túi đựng, quà tặng (tính theo đơn)</span><span>{vnd(d.bag)}</span></div>
              <div className="pl-line" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><span className="strong">Giá vốn hàng đã bán</span><span>{vnd(total)}</span></div>
              {Math.abs(diff) >= 1 && (
                <p className="xs muted" style={{ margin: 0 }}>
                  Tính lại từ công thức và đơn giá chuẩn ra {vnd(d.recomputed)}, khác số đã chốt lúc bán {vnd(Math.abs(diff))}. Lý do: công thức hoặc đơn giá được nhập, sửa sau ngày bán, cộng phần làm tròn. Báo cáo lãi dùng số đã chốt lúc bán.
                </p>
              )}
              {d.no_cost.length > 0 && (
                <div className="cd-warn">
                  <strong>Chưa tính giá vốn: {d.no_cost.reduce((s, x) => s + x.qty, 0)} phần</strong><br />
                  {d.no_cost.map((x) => `${prod(x.product_id)?.name || 'Món đã bỏ'} (${x.qty} phần, ${span(x.first, x.last)})`).join('; ')}. Món chưa có công thức hoặc nguyên liệu chưa có đơn giá lúc bán, nên giá vốn tính 0 đ và lãi đang cao hơn thực tế.
                </div>
              )}
              <span className="xs muted">Chai tặng, dùng thử (cả túi của đơn tặng) và chai hủy tính ở mục Hao hụt, không nằm trong trang này.</span>
            </section>
          </>
        )}
      </main>
      <Nav />
    </div>
  );
}

/** Bảng tính một phần của món, theo công thức và đơn giá chuẩn ngày cuối kỳ (GV03). */
function UnitBox({ detail, custom, den }: { detail: UnitDetail | null | undefined; custom: boolean; den: string }) {
  if (custom) return <p className="cd-box xs muted">Mỗi chai Buffet có công thức riêng theo gam khách chọn. Xem tab Theo nguyên liệu để thấy tổng từng loại hạt.</p>;
  if (!detail || detail.total == null) return <p className="cd-box xs muted">Món này chưa đủ công thức hoặc đơn giá để tính giá vốn một phần.</p>;
  return (
    <div className="cd-box">
      <span className="xs strong muted">Một phần, theo giá chuẩn ngày {ddmm(den)}</span>
      {(detail.items || []).map((i) => (
        <div key={i.ingredient_id} className="pl-line sub" style={{ paddingLeft: 0 }}><span>{i.name} {num(i.qty, 1)} {unitLabel(i.unit)} sẵn dùng × {price(i.cost_per_unit == null ? null : i.cost_per_unit / (i.ratio || 1), i.unit)}{ratioNote(i.cost_per_unit, i.ratio, i.unit)}</span><span>{vnd(i.cost)}</span></div>
      ))}
      <div className="pl-line sub" style={{ paddingLeft: 0 }}><span>Syrup {num(detail.syrup_ml)} ml (đường thường)</span><span>{vnd(detail.syrup)}</span></div>
      <div className="pl-line sub" style={{ paddingLeft: 0 }}><span>Bao bì ({(detail.packaging_breakdown || []).map((b) => b.name).join(', ')})</span><span>{vnd(detail.packaging)}</span></div>
      <div className="pl-line"><span className="strong">Giá vốn một phần</span><span>{vnd(detail.total)}</span></div>
    </div>
  );
}

/** Theo nguyên liệu và vật tư (GV04): mỗi loại một dòng; nhiều mức giá thì thêm dòng con theo khoảng ngày và giá bình quân. */
function IngredientView({ d }: { d: CogsDetail }) {
  const groups = (['nl', 'syrup', 'pack'] as const).map((k) => {
    const rows = d.by_item.filter((x) => x.kind === k);
    const m = new Map<string, typeof rows>();
    rows.forEach((x) => m.set(x.name, [...(m.get(x.name) || []), x]));
    const items = [...m.entries()].map(([name, tiers]) => ({
      name, unit: tiers[0].unit, tiers: tiers.sort((a, b) => a.first.localeCompare(b.first)),
      qty: tiers.reduce((s, t) => s + Number(t.qty), 0), amount: tiers.reduce((s, t) => s + t.amount, 0)
    })).sort((a, b) => b.amount - a.amount);
    return { k, items, amount: items.reduce((s, x) => s + x.amount, 0) };
  });
  const diff = d.mon - d.recomputed;
  return (
    <>
      {groups.filter((g) => g.items.length).map((g) => (
        <section key={g.k} className="card tight">
          <div className="cd-gh"><span className="sw" style={{ width: 12, height: 12, borderRadius: 3, background: KIND[g.k].color }} /><span className="h2 grow" style={{ margin: 0 }}>{KIND[g.k].title}</span><strong className="num">{vnd(g.amount)}</strong></div>
          {g.items.map((x) => (
            <div key={x.name} style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="strong">{x.name}{x.tiers.length > 1 && <span className="cd-tier" style={{ marginLeft: 6 }}>{x.tiers.length} mức giá</span>}</span>
                  <span className="xs muted">
                    {num(x.qty, 1)} {unitLabel(x.unit)} {x.tiers.length > 1 ? `· bình quân ${price(x.qty ? x.amount / x.qty : null, x.unit)}` : `× ${price(x.tiers[0].price, x.unit)}${ratioNote(x.tiers[0].raw_price, x.tiers[0].ratio, x.unit)}`}
                  </span>
                </span>
                <span className="num strong">{vnd(x.amount)}</span>
              </div>
              {x.tiers.length > 1 && x.tiers.map((t, i) => (
                <div key={i} className="cd-sub" style={{ paddingLeft: 12 }}><span>{span(t.first, t.last)}: {num(t.qty, 1)} {unitLabel(x.unit)} × {price(t.price, x.unit)}{ratioNote(t.raw_price, t.ratio, x.unit)}</span><span className="num">{vnd(t.amount)}</span></div>
              ))}
            </div>
          ))}
        </section>
      ))}
      {Math.abs(diff) >= 1 && (
        <section className="card" style={{ gap: 4 }}>
          <div className="pl-line"><span>Chênh lệch so với số đã chốt lúc bán</span><span>{diff > 0 ? '+ ' : '− '}{vnd(Math.abs(diff))}</span></div>
          <span className="xs muted">Nguyên liệu, syrup, bao bì ở trên tính lại theo công thức và đơn giá chuẩn của ngày bán. Dòng này để tổng khớp với giá vốn món.</span>
        </section>
      )}
      <p className="xs muted">Thành tiền tính riêng theo từng mức giá rồi mới cộng. Bình quân = tổng tiền ÷ tổng lượng, chỉ để tham khảo. Lượng tính theo công thức của món đã bán, không phải số đã nhập kho.</p>
    </>
  );
}

/** Túi đựng tính theo đơn (từ 17/11): số túi đã trừ kho × đơn giá túi. Không chia vào món. */
function BagCard({ d }: { d: CogsDetail }) {
  if (!d.bags.length) return null;
  return (
    <section className="card tight">
      <div className="cd-gh"><span className="sw" style={{ width: 12, height: 12, borderRadius: 3, background: '#8a6a3a' }} /><span className="h2 grow" style={{ margin: 0 }}>Túi đựng, quà tặng · tính theo đơn</span><strong className="num">{vnd(d.bag)}</strong></div>
      {d.bags.map((b, i) => (
        <div key={i} className="list-row" style={{ minHeight: 48 }}>
          <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
            <span>{b.name}</span>
            {d.bags.filter((x) => x.code === b.code).length > 1 && <span className="xs muted">{span(b.first, b.last)}</span>}
          </span>
          <span className="xs muted">{num(b.qty)} {b.code === 'phan_qua' ? 'phần' : 'cái'} × {b.code === 'phan_qua' && b.price != null ? `${num(b.price)} đ` : price(b.price, 'cái')}</span>
          <span className="num strong" style={{ minWidth: 84, textAlign: 'right' }}>{vnd(b.amount)}</span>
        </div>
      ))}
      <div className="list-row" style={{ minHeight: 48 }}>
        <span className="grow xs muted">Bình quân mỗi phần (chỉ để tham khảo, không chia vào món)</span>
        <span className="num strong">≈ {vnd(d.parts ? d.bag / d.parts : 0)}</span>
      </div>
    </section>
  );
}
