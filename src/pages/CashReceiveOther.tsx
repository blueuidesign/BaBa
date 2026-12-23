import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText, supabase } from '../lib/supabase';
import { timeHM, uuid, vnd, vnToday } from '../lib/format';
import { fetchCashHandovers, isWaiting } from '../lib/cash';
import { fetchCashGives, receiveCashGive } from '../lib/cashGive';
import { Empty, Header, Loading, MoneyInput, useToast } from '../components/ui';

/**
 * Nhận số khác (thiết kế TM28; Tùng 11/12 11:29, 11:35): màn chi tiết thay cho bảng nhỏ.
 * bg = chủ nhận tiền nhân viên bàn giao; cg = nhân viên nhận tiền chủ giao.
 * Gõ số thực nhận, thấy ngay thiếu hay thừa, lý do bắt buộc (chọn sẵn hoặc Khác kèm ghi thêm).
 */
const REASONS = {
  bg: ['Nhân viên đưa thiếu', 'Đếm nhầm lúc bàn giao', 'Chủ đưa lại khác số', 'Khác'],
  cg: ['Chủ đưa thiếu', 'Đếm nhầm lúc giao', 'Khác']
};

export default function CashReceiveOther() {
  const { kind, id } = useParams<{ kind: 'bg' | 'cg'; id: string }>();
  const { bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [more, setMore] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const k = kind === 'cg' ? 'cg' : 'bg';

  const { data, loading } = useLoad(async (oid) => {
    if (k === 'bg') {
      const h = (await fetchCashHandovers(null, vnToday(-60))).find((x) => x.id === id);
      return h ? { outlet: h.outlet_name, who: h.created_by_name || 'Nhân viên', at: h.created_at, expect: h.declared_vnd, open: isWaiting(h),
        rows: h.handback ? [...(h.topup_vnd ? [['Nhân viên đếm được', h.counted_vnd], ['Nhân viên bù tiền thiếu', h.topup_vnd]] : []), ['Nhân viên đưa bạn', h.box_vnd], ['Bạn đưa lại làm két', h.keep_vnd]] as [string, number][] : [] } : null;
    }
    const g = (await fetchCashGives(oid, vnToday(-7), vnToday())).find((x) => x.id === id);
    return g ? { outlet: g.outlet, who: g.by || 'Chủ', at: g.created_at, expect: g.amount_vnd, open: g.state === 'pending', rows: [] as [string, number][] } : null;
  }, [id, k]);

  const got = amount === '' ? null : Number(amount);
  const diff = got == null || !data ? 0 : got - data.expect;
  const reason = pick == null ? '' : pick === 'Khác' ? more.trim() : more.trim() ? `${pick}: ${more.trim()}` : pick;
  const ok = got != null && diff !== 0 && !!reason;

  async function save() {
    if (!ok || got == null) return;
    setBusy(true); setErr(null);
    let e: string | null = null;
    if (k === 'bg') {
      const { error } = await supabase.rpc('fn_confirm_cash_handover', { p: { handover_id: id, client_id: uuid(), received_vnd: got, note: reason } });
      e = error ? errorText(error) : null;
    } else e = await receiveCashGive({ give_id: id!, received_vnd: got, reason });
    setBusy(false);
    if (e) { setErr(e); return; }
    toast.show(`Đã ghi nhận ${vnd(got)}, ${diff < 0 ? 'thiếu' : 'thừa'} ${vnd(Math.abs(diff))}`);
    bump();
    nav(-1);
  }

  const sec = (t: string) => <div className="xs strong muted" style={{ letterSpacing: 0.3 }}>{t}</div>;
  return (
    <div className="screen">
      <Header title="Nhận số khác" sub={data ? `${data.outlet} · ${data.who} · ${timeHM(data.at)}` : undefined} back={true} />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data || !data.open ? (
          <Empty icon="coin" title="Không còn chờ nhận" text="Lần giao này đã được nhận hoặc đã hủy." />
        ) : (
          <>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {sec(k === 'bg' ? 'NHÂN VIÊN BÁO' : 'CHỦ GHI')}
              {data.rows.map(([a, b]) => <div key={a} className="row between small"><span>{a}</span><span className="num">{vnd(b)}</span></div>)}
              <div className="row between strong" style={data.rows.length ? { borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 4 } : undefined}>
                <span>{k === 'bg' ? (data.rows.length ? 'Bạn giữ lại' : 'Nhân viên giao') : 'Chủ giao'}</span><span className="num">{vnd(data.expect)}</span>
              </div>
            </section>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="small strong">{k === 'bg' && data.rows.length ? 'Số tiền bạn thực giữ lại' : 'Số tiền bạn thực nhận'}</span>
              <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErr(null); }} label="Số tiền thực nhận" placeholder="Đếm rồi gõ số" big />
              {got != null && (diff === 0
                ? <span className="small" style={{ color: 'var(--ink-brand)' }}>Bằng số {k === 'bg' ? 'nhân viên báo' : 'chủ ghi'}. Quay lại bấm Đã nhận đủ.</span>
                : <strong style={{ color: 'var(--danger)' }}>{diff < 0 ? 'Thiếu' : 'Thừa'} {vnd(Math.abs(diff))} so với {k === 'bg' ? 'nhân viên báo' : 'chủ ghi'}</strong>)}
            </section>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="small strong">Lý do (bắt buộc)</span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {REASONS[k].map((r) => <button key={r} type="button" className={`chip ${pick === r ? 'on' : ''}`} onClick={() => setPick(r)}>{r}</button>)}
              </div>
              <textarea rows={2} value={more} placeholder={pick === 'Khác' ? 'Ghi lý do (bắt buộc)' : 'Ghi thêm, ví dụ: đếm 2 lần, thiếu 1 tờ 20k'} onChange={(e) => setMore(e.target.value)} />
              <span className="xs muted">Lưu xong, {k === 'bg' ? 'nhân viên' : 'chủ'} nhận thông báo kèm lý do. Khoản lệch hiện ở Lịch sử tiền mặt.</span>
              {err && <span className="err">{err}</span>}
            </section>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={() => nav(-1)}>Hủy</button>
              <button className="btn" style={{ flex: 1 }} disabled={busy || !ok} onClick={save}>Lưu</button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
