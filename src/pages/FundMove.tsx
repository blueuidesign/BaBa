import { useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { uuid } from '../lib/format';
import { MOVE_NAME, PLACE_NAME, SOURCE_NAME, isMove, money, moveEffect, writeFund, type Fund, type FundMoveKind, type FundPlace } from '../lib/fund';
import { Header, Icon, MoneyInput } from '../components/ui';
import { BRAND, Pair, TextField, col, ruled } from '../components/FundBits';
import { fundGate, useFund, useFundKitchen } from './Fund';

/** Ghi tiền vào, ra quỹ (QY05, QY06, QY12; Tùng 23/12 10:45, 11:18): bốn việc đánh số, hai nhóm khác màu */
function Group({ title, sub, tag, bg, fg, children }: { title: string; sub: string; tag: string; bg: string; fg: string; children: ReactNode }) {
  return (
    <section className="card tight" style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <div style={{ ...col(3), background: bg, padding: '12px 16px' }}>
        <div className="row between" style={{ gap: 8 }}>
          <strong style={{ color: fg }}>{title}</strong>
          <span className="xs" style={{ background: 'var(--bg-100)', color: fg, fontWeight: 700, borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' }}>{tag}</span>
        </div>
        <span className="xs">{sub}</span>
      </div>
      {children}
    </section>
  );
}
function Pick({ n, kind, from, sub, effect }: { n: number; kind: FundMoveKind; from?: string; sub: string; effect: string }) {
  return (
    <Link to={`/tien-mat/quy/ghi/${kind}`} className="row" style={{ gap: 12, padding: '12px 16px', borderTop: '1px solid var(--border)', alignItems: 'flex-start', textDecoration: 'none', color: 'inherit' }}>
      <span className="num strong" aria-hidden="true" style={{ width: 26, height: 26, borderRadius: 13, flexShrink: 0, background: 'var(--bg-200)', display: 'grid', placeItems: 'center', fontSize: 14 }}>{n}</span>
      <span className="grow" style={col(3)}>
        <span><span className="strong">{MOVE_NAME[kind]}</span>{from && <span className="muted"> {from}</span>}</span>
        <span className="xs muted">{sub}</span>
        <span className="xs" style={{ fontWeight: 600 }}>{effect}</span>
      </span>
      <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
    </Link>
  );
}
export default function FundMoves() {
  const k = useFundKitchen();
  return (
    <div className="screen">
      <Header title="Ghi tiền vào, ra quỹ" sub={`${k.name} · Quỹ chủ cơ sở`} back="/tien-mat/quy" />
      <main className="main no-nav">
        <Group title="Chuyển chỗ trong quỹ" tag="Tổng quỹ giữ nguyên" sub="Tiền vẫn của quỹ, chỉ đổi giữa tiền mặt và tài khoản." bg="var(--info-bg)" fg="var(--info)">
          <Pick n={1} kind="deposit" from="(từ tiền mặt)" sub="Mang tiền mặt gửi vào ngân hàng" effect="Tiền mặt giảm, tài khoản tăng" />
          <Pick n={2} kind="withdraw" from="(từ tài khoản)" sub="Rút từ ngân hàng ra tiền mặt" effect="Tài khoản giảm, tiền mặt tăng" />
        </Group>
        <Group title="Quỹ nhiều lên hoặc ít đi" tag="Tổng quỹ thay đổi" sub="Tiền từ ngoài đưa vào, hoặc lấy hẳn ra ngoài." bg="var(--warn-bg)" fg="var(--warn)">
          <Pick n={3} kind="in" sub="Quỹ chủ đầu tư đưa, hoặc thu khác" effect="Tổng quỹ tăng" />
          <Pick n={4} kind="out" sub="Lấy ra mà không phải chi phí của cơ sở" effect="Tổng quỹ giảm" />
        </Group>
      </main>
    </div>
  );
}

const FORM: Record<FundMoveKind, { title: string; amount: string; verb: (v: string) => string; foot: string }> = {
  deposit: { title: 'Nộp vào tài khoản (từ tiền mặt)', amount: 'Số tiền mặt đã nộp vào ngân hàng', verb: (v) => `Ghi nộp ${v}`, foot: 'App chỉ ghi sổ, không chuyển tiền thật.' },
  withdraw: { title: 'Rút tiền (từ tài khoản)', amount: 'Số tiền đã rút ra tiền mặt', verb: (v) => `Ghi rút ${v}`, foot: 'App chỉ ghi sổ, không chuyển tiền thật.' },
  in: { title: 'Nhập thêm tiền', amount: 'Số tiền', verb: (v) => `Nhập ${v} vào quỹ`, foot: 'Tiền nhập vào không tính là doanh thu.' },
  out: { title: 'Lấy tiền ra khỏi quỹ', amount: 'Số tiền', verb: (v) => `Lấy ${v} ra khỏi quỹ`, foot: 'Khoản này không tính là chi phí. Mua đồ cho cơ sở thì ghi ở Chi phí.' }
};
function Chips<T extends string>({ label, value, options, onPick }: { label: string; value: T | null; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div style={col(6)}>
      <span className="small strong">{label}</span>
      <div className="chips wrap">{options.map(([v, t]) => <button key={v} type="button" className={`chip ${v === value ? 'on' : ''}`} aria-pressed={v === value} onClick={() => onPick(v)}>{t}</button>)}</div>
    </div>
  );
}

export function FundMoveForm() {
  const { kind = '' } = useParams();
  const nav = useNavigate();
  const { bump } = useApp();
  const { data: f, error, k } = useFund();
  const [amount, setAmount] = useState('');
  const [place, setPlace] = useState<FundPlace | null>(null);
  const [source, setSource] = useState<'investor' | 'other' | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cid] = useState(uuid);
  if (!isMove(kind as FundMoveKind)) return <Navigate to="/tien-mat/quy/ghi" replace />;
  const m = kind as FundMoveKind, w = FORM[m], v = Number(amount), outside = m === 'in' || m === 'out';
  const gate = fundGate(f, error);

  async function save() {
    if (m === 'in' && !source) return setErr('Chọn tiền này từ đâu.');
    if (outside && !place) return setErr(m === 'in' ? 'Chọn nhận bằng tiền mặt hay tài khoản.' : 'Chọn lấy từ tiền mặt hay tài khoản.');
    if (!v) return setErr('Nhập số tiền lớn hơn 0.');
    setBusy(true); setErr(null);
    const e = await writeFund('fn_fund_move', { kitchen_id: k.id, client_id: cid, kind: m, source: m === 'in' ? source : null, place: outside ? place : null, amount_vnd: v, note });
    setBusy(false);
    if (e) return setErr(e.msg);
    bump();
    nav('/tien-mat/quy', { replace: true });
  }
  return (
    <div className="screen">
      <Header title={w.title} sub="Quỹ chủ cơ sở" back="/tien-mat/quy/ghi" />
      <main className="main no-nav with-bar">
        {gate || (
          <>
            <section className="card">
              {m === 'in' && <Chips label="Tiền này từ đâu" value={source} options={[['investor', SOURCE_NAME.investor], ['other', SOURCE_NAME.other]]} onPick={setSource} />}
              {outside && <Chips label={m === 'in' ? 'Nhận bằng' : 'Lấy từ'} value={place} options={[['cash', PLACE_NAME.cash], ['bank', PLACE_NAME.bank]]} onPick={setPlace} />}
              <div style={col(5)}><span className="small strong">{w.amount}</span><MoneyInput value={amount} onChange={setAmount} label={w.amount} big /></div>
              <TextField label="Ghi chú" value={note} onChange={setNote} placeholder="Không bắt buộc" />
            </section>
            {v > 0 && (!outside || place) && <After f={f!} kind={m} v={v} place={place} />}
            <span className="xs muted" style={{ padding: '0 4px' }}>{w.foot}</span>
          </>
        )}
      </main>
      {!gate && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <button className="btn lg block" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : v ? w.verb(money(v)) : 'Lưu'}</button>
        </div>
      )}
    </div>
  );
}
function After({ f, kind, v, place }: { f: Fund; kind: FundMoveKind; v: number; place: FundPlace | null }) {
  const e = moveEffect(kind, v, place), t = e.cash + e.bank;
  const low = (e.cash < 0 && f.cash + e.cash < 0) || (e.bank < 0 && f.bank + e.bank < 0);
  const line = (l: string, from: number, d: number) => d !== 0 && <Pair a={l} b={<>{money(from).slice(0, -2)} → <b>{money(from + d)}</b></>} />;
  return (
    <section className="card" style={{ gap: 8 }}>
      <div className="h2">Sau khi ghi</div>
      {line('Tiền mặt', f.cash, e.cash)}
      {line('Tài khoản', f.bank, e.bank)}
      <Pair a="Tổng quỹ" style={ruled} b={t === 0 ? <b>không đổi</b> : <b style={t > 0 ? BRAND : undefined}>{t > 0 ? 'tăng' : 'giảm'} {money(Math.abs(t))}</b>} />
      {low && <span className="alert warn small">Trên app không đủ số tiền này. Kiểm lại số vừa gõ. Nếu gõ đúng thì vẫn ghi được, rồi kiểm đếm quỹ để tìm chỗ lệch.</span>}
    </section>
  );
}
