import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { useLoad } from '../../lib/data';
import { fetchTransfers, groupLines, qtyLabel, sizeText } from '../../lib/transfers';
import { Empty, Header, Loading } from '../../components/ui';
import { Card, Tick, line, nw, plain } from '../../components/FlowBits';

/** KG06: soạn hàng theo phiếu, tick từng dòng. Chỉ nhớ trên máy này, không đổi gì trong kho. */
const keyOf = (id: string) => `baba.soan.${id}`;
export default function PickList() {
  const { id = '' } = useParams();
  const { outlet } = useApp();
  const nav = useNavigate();
  const [on, setOn] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(keyOf(id)) || '{}'); } catch { return {}; } });
  const { data, loading, error } = useLoad(async (oid) => (await fetchTransfers(oid, id))[0] || null, [id]);
  const tick = (l: string) => setOn((m) => { const n = { ...m, [l]: !m[l] }; try { localStorage.setItem(keyOf(id), JSON.stringify(n)); } catch { /* bỏ qua */ } return n; });
  const n = data ? data.lines.filter((l) => on[l.id]).length : 0;
  return <div className="screen"><Header title="Soạn hàng" sub={data ? `${data.code} · ${data.to_name}` : outlet?.name} back={`/giao-hang/${id}`} /><main className="main no-nav with-bar">
    {loading && !data && <Loading />}{!loading && !data && <Empty icon="truck" title="Không mở được phiếu này" text={error || undefined} />}
    {data && groupLines(data.lines).map((g) => <Card key={g.key} t={{ cups: 'Hộp chia theo ly', done: 'Hộp đồ đã nấu', raw: 'Gốc, bột, syrup', pack: 'Vật tư' }[g.key]} r={<span className="small muted">{sizeText(g.lines)}</span>}>{g.lines.map((l) => <button key={l.id} type="button" role="checkbox" aria-checked={!!on[l.id]} onClick={() => tick(l.id)} className="row" style={{ ...plain, display: 'flex', width: '100%', borderTop: line, padding: '10px 0', gap: 10 }}><span style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', background: on[l.id] ? 'var(--brand)' : '#fff', border: on[l.id] ? 0 : '2px solid var(--border-strong)', color: '#fff' }}>{on[l.id] && <Tick />}</span><span className="grow" style={{ color: on[l.id] ? 'var(--ink-muted)' : undefined }}>{l.name}{l.cup_state === 'frozen' ? ' cấp đông' : ''}</span><strong className="num" style={nw}>{qtyLabel(l.qty, l.product_id ? 'ly' : l.unit)}</strong></button>)}</Card>)}
  </main>{data && <div className="bar no-nav"><span className="small muted">Đã soạn {n}/{data.lines.length} dòng</span><button type="button" className="btn lg block" disabled={n < data.lines.length} onClick={() => nav('/giao-hang')}>Đã giao đi</button></div>}</div>;
}
