import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { kitchenOf, useApp } from '../../lib/app';
import { useLoad } from '../../lib/data';
import { errorText, supabase } from '../../lib/supabase';
import { rpcFlow } from '../../lib/flow';
import { Empty, Header, Loading, useToast } from '../../components/ui';
import { Card, Col, LinkBtn, Seg, dm, hm, dayOfIso, line } from '../../components/FlowBits';
import { vnToday } from '../../lib/format';

/** LH01 (Tùng 25/12 10:15, 11:07): chủ cơ sở đặt ở bếp chính từng nguyên liệu mỗi chi nhánh tự nấu hay nhận từ bếp. Hiệu lực từ ngày lưu; kế hoạch đã chốt giữ cài đặt cũ.
 * Tùng 28/12 14:08: chỉ nằm trong Thiết lập (Tài khoản → Thiết lập), không mở từ màn Kế hoạch nấu-giao. Đang ở chi nhánh thì cài cho bếp cấp hàng của chi nhánh đó. */
type Src = 'self' | 'kitchen';
type D = { can_edit: boolean; items: { id: string; name: string }[]; outlets: { id: string; name: string; src: Record<string, Src>; log: { at: string; from: string; by: string; name: string; source: Src }[] }[] };
export default function Sources() {
  const { outlet, outlets, bump } = useApp();
  const toast = useToast();
  const [params] = useSearchParams(), kid = kitchenOf(outlet), cn = params.get('cn') || (outlet?.model === 'KITCHEN' ? null : outlet?.id);
  const [pickO, setOi] = useState<number | null>(null);
  const [ed, setEd] = useState<Record<string, Record<string, Src>>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => { if (!kid) return null; const { data: d, error: e } = await supabase.rpc('fn_ingredient_sources', { p_kitchen: kid }); if (e) throw e; return d as D; }, [kid]);
  if (!outlet) return null;
  const oi = pickO ?? Math.max(0, data?.outlets.findIndex((x) => x.id === cn) ?? 0);
  const o = data?.outlets[oi], cur = (id: string): Src => ed[o!.id]?.[id] ?? o!.src[id], today = dm(vnToday());
  const set = (m: Record<string, Src>) => { setErr(null); setEd({ ...ed, [o!.id]: { ...ed[o!.id], ...m } }); };
  const changed = (x: D['outlets'][number]) => Object.entries(ed[x.id] || {}).filter(([k, v]) => x.src[k] !== v);
  const all = data?.outlets.filter((x) => changed(x).length) || [];
  async function save() {
    setBusy(true); setErr(null);
    try { for (const x of all) await rpcFlow('fn_save_ingredient_sources', { kitchen_id: kid, outlet_id: x.id, sources: Object.fromEntries(changed(x)) }); setEd({}); bump(); toast.show('Đã lưu, áp dụng từ hôm nay'); await reload(); }
    catch (e) { setErr(`Chưa lưu được: ${errorText(e)}`); } finally { setBusy(false); }
  }
  // Gom các dòng lưu cùng một lần
  const log: { at: string; by: string; k: string[]; s: string[] }[] = [];
  for (const l of o?.log || []) { const last = log[log.length - 1], g = last && Math.abs(Date.parse(last.at) - Date.parse(l.at)) < 5000 && last.by === l.by ? last : (log.push({ at: l.at, by: l.by, k: [], s: [] }), log[log.length - 1]); (l.source === 'kitchen' ? g.k : g.s).push(l.name.toLowerCase()); }
  const kitName = outlets.find((x) => x.id === kid)?.name;
  const fromKit = o ? data!.items.filter((i) => cur(i.id) === 'kitchen').map((i) => i.name.toLowerCase()) : [];
  return (
    <div className="screen"><Header title="Tự nấu hay nhận từ bếp" sub={`Thiết lập${kitName ? ` · ${kitName}` : ''}`} back />
      <main className={`main no-nav ${data?.can_edit ? 'with-bar' : ''}`}>
        {error && <div className="alert error small" role="alert">Chưa tải được: {error}</div>}
        {!kid && <Empty icon="truck" title={`${outlet.name} chưa gắn với bếp nào`} text="Admin gắn chi nhánh vào bếp ở Tài khoản → Thiết lập → Bếp và chi nhánh." />}
        {loading && kid && !data && <Loading />}
        {data && !o && <Empty icon="truck" title="Chưa có chi nhánh nào nhận hàng từ bếp này" />}
        {data && o && <>
          {data.outlets.length > 1 && <Seg l={data.outlets.map((x) => x.name)} on={oi} set={setOi} />}
          {data.can_edit && <div className="row small" style={{ gap: 16 }}><span className="muted grow">Chọn nhanh</span>{([['Tự nấu hết', 'self'], ['Từ bếp hết', 'kitchen']] as const).map(([t, v]) => <LinkBtn key={v} onClick={() => set(Object.fromEntries(data.items.map((i) => [i.id, v])))}>{t}</LinkBtn>)}</div>}
          <Card t="Từng nguyên liệu">{data.items.map((i) => <div key={i.id} className="row between" style={{ borderTop: line, padding: '7px 0', gap: 8 }}><Col><span className="strong small">{i.name}</span></Col>{data.can_edit ? <Seg w={190} l={['Tự nấu', 'Từ bếp']} on={cur(i.id) === 'kitchen' ? 1 : 0} set={(k) => set({ [i.id]: k ? 'kitchen' : 'self' })} /> : <span className="small">{cur(i.id) === 'kitchen' ? 'Từ bếp' : 'Tự nấu'}</span>}</div>)}</Card>
          <span className="xs muted">Thanh long, bột, đậu phộng không phải nấu nên không có ở đây. Bếp giao theo ly được khi mọi loại phải nấu trong món đều đặt Từ bếp. Kế hoạch đã chốt giữ cài đặt cũ.</span>
          <Card t={`Lịch sử của ${o.name}`}>{log.length ? log.map((l) => <div key={l.at} style={{ borderTop: line, padding: '8px 0' }}><Col><span className="small">{[l.k.length ? `Từ bếp: ${l.k.join(', ')}` : '', l.s.length ? `Tự nấu: ${l.s.join(', ')}` : ''].filter(Boolean).join('. ')}</span><span className="xs muted">{hm(l.at)}, {dm(dayOfIso(l.at))} · {l.by}</span></Col></div>) : <span className="small muted" style={{ borderTop: line, padding: '8px 0' }}>Chưa đổi lần nào, mọi loại đang tự nấu.</span>}</Card></>}
      </main>
      {data?.can_edit && o && <div className="bar no-nav">{err ? <span className="err">{err}</span> : <span className="small muted">{o.name} {fromKit.length ? `nhận ${fromKit.length > 4 ? `${fromKit.length} loại` : fromKit.join(', ')} từ bếp` : 'tự nấu hết'}{all.length ? `. Hiệu lực từ hôm nay, ${today}` : ''}</span>}<button type="button" className="btn lg block" disabled={busy || !all.length} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu'}</button></div>}
      {toast.node}
    </div>);
}
