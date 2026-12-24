import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText, supabase } from '../lib/supabase';
import { ddmm, timeHM, uuid, vnd } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { itemName, type TimingKind } from '../lib/cashTiming';
import { Pair, col } from '../components/FundBits';

type Line = { at: string; by: string | null; vnd: number };
type Due = { outlet: string; counted_at: string; due_vnd: number; excess_vnd: number; diff_vnd: number; was_diff_vnd: number; fund_on: boolean; handover_at: string | null;
  topups: (Line & { where: 'count' | 'handover' })[]; expenses: (Line & { id: string; name: string })[]; /** 0212: khoản chủ đổi thành trước khi kiểm */ marks?: (Line & { kind: TimingKind; seq: number | null })[]; returns: (Line & { source: 'till' | 'owner' })[] };

/**
 * Trả lại tiền bù dư (0206; việc 24, Tùng 23/12 16:52, 17:00; thiết kế SD12): nhân viên bù tiền thiếu, đã bàn giao, sau đó mới nhớ khoản chi.
 * Chủ trả bằng tiền mặt của quỹ, két chi nhánh không đổi. Khoản chi sai thì sửa, hủy khoản chi: phần phải trả tự hết.
 */
export default function TopupReturn() {
  const [params] = useSearchParams();
  const oid = params.get('o') || '', date = params.get('d') || '';
  const { bump } = useApp();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const clientId = useMemo(uuid, [ver]);
  const { data: x, loading, error } = useLoad(async () => {
    if (!oid || !date) return null;
    const { data, error } = await supabase.rpc('fn_topup_due', { p_outlet: oid, p_date: date });
    if (error) throw error;
    return data as Due | null;
  }, [oid, date, ver]);

  async function done() {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('fn_return_topup', { p: { client_id: clientId, outlet_id: oid, business_date: date, amount_vnd: x!.due_vnd } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return; }
    bump(); setVer((v) => v + 1);
  }

  const who = [...new Set((x?.topups || []).map((t) => t.by).filter(Boolean))].join(', ') || 'nhân viên';
  const steps = !x ? [] : [
    { at: x.counted_at, k: 0, a: `Két ${x.was_diff_vnd < 0 ? 'thiếu' : x.was_diff_vnd > 0 ? 'thừa' : 'khớp'} khi đếm`, b: x.was_diff_vnd ? vnd(Math.abs(x.was_diff_vnd)) : '' },
    ...x.topups.map((t) => ({ at: t.at, k: 1, a: `${t.by || 'Nhân viên'} bù tiền túi${t.where === 'handover' ? ' lúc bàn giao' : ''}`, b: `+ ${vnd(t.vnd)}` })),
    ...(x.handover_at ? [{ at: x.handover_at, k: 2, a: 'Bàn giao cho chủ', b: 'gồm tiền bù' }] : []),
    ...x.expenses.map((e) => ({ at: e.at, k: 3, a: `${e.by || 'Nhân viên'} ghi ${e.name}`, b: vnd(e.vnd) })),
    ...(x.marks || []).map((m) => ({ at: m.at, k: 3, a: `${m.by || 'Chủ'} đổi ${itemName(m)} thành trước khi kiểm`, b: vnd(Math.abs(m.vnd)) })),
    ...x.returns.map((r) => ({ at: r.at, k: 4, a: r.source === 'till' ? `${r.by || 'Nhân viên'} lấy lại từ két` : `${r.by || 'Chủ'} đã trả lại`, b: `− ${vnd(r.vnd)}` }))
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.k - b.k);
  return (
    <div className="screen">
      <Header title="Trả lại tiền bù dư" sub={x ? `${x.outlet} · ${ddmm(date)}` : undefined} back="/bao-cao/can-xu-ly" />
      <main className="main with-bar">
        {loading && !x ? <Loading /> : error ? <span className="err">{errorText(error as never)}</span>
          : !x || (!x.due_vnd && !x.returns.length) ? <Empty icon="coin" title="Không có tiền phải trả lại" text="Khoản chi đã được sửa hoặc hủy, hoặc ngày này không có ai bù dư."><button className="btn secondary" onClick={() => nav('/bao-cao/can-xu-ly')}>Về Cần xử lý</button></Empty> : (<>
          <section className="card" style={{ alignItems: 'center', gap: 4 }}>
            <span className="small muted">{x.due_vnd ? `Trả lại cho ${who}` : `Đã trả lại xong cho ${who}`}</span>
            <strong className="num" style={{ fontSize: 30 }}>{vnd(x.due_vnd || x.returns.reduce((a, r) => a + r.vnd, 0))}</strong>
          </section>
          <section className="card" style={col(6)}>
            <strong>Vì sao phải trả lại</strong>
            {steps.map((s, i) => <Pair key={i} a={`${timeHM(s.at)} ${s.a}`} b={s.b} />)}
            <Pair a={x.diff_vnd > 0 ? 'Thừa thật' : 'Thiếu thật'} b={vnd(Math.abs(x.diff_vnd))} strong style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }} />
            <Pair a="Bù dư" b={vnd(x.excess_vnd)} strong className="" />
            {x.expenses.map((e) => <Link key={e.id} to={`/lich-su/expense/${e.id}`} className="small strong" style={{ color: 'var(--ink-brand)', minHeight: 36, display: 'flex', alignItems: 'center' }}>Xem khoản chi {e.name} ›</Link>)}
          </section>
          {x.due_vnd > 0 && (<>
            <div className="small" style={{ background: '#f2f2f2', borderRadius: 10, padding: '9px 11px', lineHeight: '19px' }}>Bấm <b>Đã trả lại</b> {x.fund_on ? <>thì tiền mặt trong quỹ giảm {vnd(x.due_vnd)}.</> : 'sau khi đã đưa tiền cho nhân viên.'} Két của chi nhánh không đổi.</div>
            <span className="small muted">Khoản chi không đúng? Mở khoản chi để sửa hoặc hủy, app tự bỏ yêu cầu trả lại.</span>
          </>)}
        </>)}
      </main>
      {!!x?.due_vnd && <div className="bar" style={{ bottom: 0 }}>{err && <span className="err">{err}</span>}<button className="btn lg block" disabled={busy} onClick={done}>{busy ? 'Đang lưu…' : `Đã trả lại ${vnd(x.due_vnd)}`}</button></div>}
    </div>
  );
}
