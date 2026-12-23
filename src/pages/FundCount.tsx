import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { fetchKet } from '../lib/ket';
import { atText, countDiff, dayOf, diffText, fetchFund, fetchFundCount, fundSums, money, writeFund, type Fund, type FundCountDetail } from '../lib/fund';
import { Header, Icon, Loading, MoneyInput } from '../components/ui';
import { BRAND, FundOption, Pair, TextField, col, ruled } from '../components/FundBits';
import { UnmarkedLink, fundGate, useFund } from './Fund';

const DANGER = { color: 'var(--danger)' }, WARN = { color: 'var(--warn)' };
/** Số đang đếm dở giữ trên máy trong ngày, để bấm sang ghi bàn giao, thêm khoản chi rồi quay lại không phải gõ lại */
type Draft = { day: string; cash: string; bank: string; step: 1 | 2 | 3 };
const draftKey = (k: string) => `kho-baba-kiem-quy-${k}`;
function readDraft(k: string): Draft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(draftKey(k)) || 'null') as Draft | null;
    return d && d.day === vnToday() ? d : null;
  } catch { return null; }
}

const Steps = ({ n }: { n: number }) => (
  <div className="row" style={{ gap: 6 }} aria-hidden="true">{[1, 2, 3].map((x) => <span key={x} style={{ flex: 1, height: 4, borderRadius: 2, background: x <= n ? 'var(--brand)' : 'var(--border)' }} />)}</div>
);

/** Kiểm đếm quỹ (QY07–QY09; Tùng 23/12 11:18): ghi số đếm được trước, rà ba mục, rồi mới so với số trên app */
export default function FundCountPage() {
  const { data, error, k } = useFund();
  const gate = fundGate(data, error);
  if (gate) return <div className="screen"><Header title="Kiểm đếm quỹ" sub="Quỹ chủ cơ sở" back="/tien-mat/quy" /><main className="main no-nav">{gate}</main></div>;
  return <Wizard key={k.id} kitchen={k.id!} f={data!} />;
}

function Wizard({ kitchen, f: loaded }: { kitchen: string; f: Fund }) {
  const nav = useNavigate();
  const { bump } = useApp();
  const [f, setF] = useState(loaded);
  const [d0] = useState(() => readDraft(kitchen));
  const [step, setStep] = useState<1 | 2 | 3>(d0?.step === 3 ? 2 : d0?.step || 1);
  const [cash, setCash] = useState(d0?.cash || '');
  const [bank, setBank] = useState(d0?.bank || '');
  // Lệch thì chọn sẵn Để đó: không đổi quỹ khi chưa rõ vì sao (Tùng 23/12 14:05)
  const [action, setAction] = useState<'keep' | 'adjust'>('keep');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cid] = useState(uuid);
  useEffect(() => setF(loaded), [loaded]);
  useEffect(() => { try { sessionStorage.setItem(draftKey(kitchen), JSON.stringify({ day: vnToday(), cash, bank, step } satisfies Draft)); } catch { /* máy chặn lưu thì bỏ qua */ } }, [kitchen, cash, bank, step]);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  const go = (s: 1 | 2 | 3) => { setErr(null); setStep(s); };
  async function toResult() {
    // Lấy số mới nhất ngay trước khi so, vì có thể vừa ghi thêm khoản ở bước 2
    setBusy(true); setErr(null);
    try { setF(await fetchFund(kitchen)); setStep(3); } catch (e) { setErr(`Chưa tải được số trên app: ${(e as Error).message}`); }
    setBusy(false);
  }
  const diff = countDiff(Number(cash), Number(bank), f.cash, f.bank);
  async function save() {
    if (!diff.match && action === 'adjust' && !reason.trim()) return setErr('Ghi lý do sửa quỹ. Không biết vì sao thì ghi "Không rõ".');
    setBusy(true); setErr(null);
    const e = await writeFund('fn_fund_count', { kitchen_id: kitchen, client_id: cid, cash_vnd: Number(cash), bank_vnd: Number(bank), app_cash_vnd: f.cash, app_bank_vnd: f.bank,
      action: diff.match ? null : action, reason: action === 'adjust' ? reason.trim() : null });
    if (e?.stale) await fetchFund(kitchen).then(setF).catch(() => { /* giữ số cũ, bấm Lưu lại sẽ thử tiếp */ });
    setBusy(false);
    if (e) return setErr(e.msg);
    sessionStorage.removeItem(draftKey(kitchen));
    bump();
    nav('/tien-mat/quy', { replace: true });
  }

  const sub = step === 1 ? 'Bước 1/3 · Ghi số đếm được' : step === 2 ? 'Bước 2/3 · Rà lại trước khi so' : `Bước 3/3 · ${atText(f.now)}`;
  return (
    <div className="screen">
      <Header title="Kiểm đếm quỹ" sub={sub} back={() => (step === 1 ? nav('/tien-mat/quy') : go(step === 3 ? 2 : 1))} />
      <main className="main no-nav with-bar">
        <Steps n={step} />
        {step === 1 && (
          <>
            <section className="card"><div style={col(5)}><span className="small strong">Tiền mặt đang cầm</span><MoneyInput value={cash} onChange={setCash} label="Tiền mặt đang cầm" big /><span className="xs muted">Không tính tiền còn trong két chi nhánh.</span></div></section>
            <section className="card"><div style={col(5)}><span className="small strong">Số dư tài khoản</span><MoneyInput value={bank} onChange={setBank} label="Số dư tài khoản" big /><span className="xs muted">Mở app ngân hàng, chép số dư lúc này.</span></div></section>
            <div className="alert info"><Icon name="scale" size={20} /><span>App hiện số trên sổ ở bước cuối, để lúc đếm không bị số đó dẫn dắt.</span></div>
          </>
        )}
        {step === 2 && <Review f={f} />}
        {step === 3 && <Result f={f} cash={Number(cash)} bank={Number(bank)} />}
        {step === 3 && !diff.match && (
          <section className="card" style={{ gap: 10 }} role="radiogroup" aria-label="Xử lý khoản lệch">
            <strong>{[diffText(diff.cash, 'Tiền mặt'), diffText(diff.bank, diff.cash ? 'tài khoản' : 'Tài khoản')].filter(Boolean).join(', ')}. Làm gì tiếp?</strong>
            <FundOption on={action === 'keep'} title="Để đó, cần xem xét thêm" sub="Số trên app giữ nguyên. Lần kiểm sau vẫn thấy khoản lệch này." onPick={() => setAction('keep')} />
            <FundOption on={action === 'adjust'} title="Sửa quỹ theo số đếm được" sub="Quỹ đổi thành số vừa đếm, kèm lý do. Lần kiểm sau tính từ số này." onPick={() => setAction('adjust')}>
              <TextField label="Lý do" value={reason} onChange={setReason} placeholder="Vd: quên ghi khoản mua đá, hoặc Không rõ" />
            </FundOption>
          </section>
        )}
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        {step === 1 && <button className="btn lg block" onClick={() => (cash === '' || bank === '' ? setErr('Ghi cả tiền mặt và số dư tài khoản. Không có thì ghi 0.') : go(2))}>Tiếp tục</button>}
        {step === 2 && <button className="btn lg block" disabled={busy} onClick={toResult}>{busy ? 'Đang tính…' : 'Xem kết quả'}</button>}
        {step === 3 && <button className="btn lg block" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu lần kiểm'}</button>}
      </div>
    </div>
  );
}

/** Bước 2: ba thứ hay thiếu làm đếm đúng vẫn ra lệch */
function Review({ f }: { f: Fund }) {
  const ids = f.branches.map((b) => b.id).join(',');
  const { data: kets } = useLoad(async () => Promise.all(f.branches.map((b) => fetchKet(b.id, vnToday()).catch(() => null))), [ids]);
  return (
    <>
      <p className="small muted">Ghi thiếu một khoản thì đếm đúng vẫn ra lệch. Xem ba mục này rồi app mới so với sổ.</p>
      <section className="card" style={{ gap: 10 }}>
        <strong>1. Hôm nay đã nhận bàn giao chưa?</strong>
        {f.branches.map((b, i) => {
          const ket = kets?.find((x) => x?.outletId === b.id);
          return (
            <div key={b.id} style={{ ...col(6), ...(i ? ruled : {}) }}>
              <Pair a={<b>{b.name}</b>} b={b.today ? <b style={BRAND}>Đã nhận {timeHM(b.last_at!)}</b> : <b style={WARN}>Hôm nay chưa nhận</b>} />
              <span className="xs muted">{b.last_at ? `Nhận gần nhất ${atText(b.last_at)}, ${money(b.last_vnd || 0)}.` : 'Chưa có lần bàn giao nào.'}{ket ? <><br />Két đang có {money(ket.total)}.</> : null}</span>
            </div>
          );
        })}
        <Link to="/giao-tien-chu" className="btn secondary block sm">Đã cầm tiền rồi, ghi bàn giao</Link>
        <span className="xs muted">Chưa cầm thì bỏ qua. App chưa tính tiền này vào quỹ.</span>
      </section>
      <section className="card" style={{ gap: 6 }}>
        <strong>2. Đơn chưa ghi cách nhận tiền</strong>
        {f.unmarked.length === 0 && <span className="small muted">Không có đơn nào trong 30 ngày gần đây.</span>}
        {f.unmarked.map((u) => (
          <div key={u.outlet_id} style={col(6)}>
            <Pair a={`${u.n} đơn · ${f.branches.find((b) => b.id === u.outlet_id)?.name} ${u.from_day === u.to_day ? ddmm(u.from_day) : `${ddmm(u.from_day)} – ${ddmm(u.to_day)}`}`} b={<b>{money(u.vnd)}</b>} />
            <UnmarkedLink u={u} className="small strong" style={{ ...BRAND, minHeight: 32 }}>Mở đơn để đánh dấu ›</UnmarkedLink>
          </div>
        ))}
      </section>
      <section className="card" style={{ gap: 6 }}>
        <strong>3. Khoản chi chưa ghi</strong>
        <span className="small muted">{f.last_expense ? `Khoản cuối cùng đã ghi: ${f.last_expense.name}, ${money(f.last_expense.vnd)}, ${ddmm(dayOf(f.last_expense.at))}` : 'Chưa ghi khoản chi nào.'}</span>
        <Link to="/chi-phi/moi" className="small strong" style={{ ...BRAND, textDecoration: 'none', minHeight: 32 }}>+ Thêm khoản chi</Link>
      </section>
    </>
  );
}

function Verdict({ n }: { n: number }) {
  if (n === 0) return <b style={BRAND}>KHỚP</b>;
  return <b style={DANGER}>{n < 0 ? 'THIẾU' : 'THỪA'} {money(Math.abs(n))}</b>;
}
/** Dòng tổng bấm vào mới hiện chi tiết, để màn kết quả chỉ còn những số cần cho lần kiểm (Tùng 23/12 14:05) */
function Fold({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderTop: '1px solid var(--border)', ...col(6) }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="row between small"
        style={{ border: 0, background: 'transparent', padding: 0, minHeight: 44, width: '100%', font: 'inherit', fontSize: 14, color: 'inherit', cursor: 'pointer' }}>
        <span className="strong">{label}</span>
        <span className="row strong num" style={{ gap: 4 }}>{value}<Icon name="chev" size={18} style={{ color: 'var(--ink-muted)', transform: open ? 'rotate(-90deg)' : 'rotate(90deg)' }} /></span>
      </button>
      {open && <div style={{ ...col(6), paddingBottom: 10 }}>{children}</div>}
    </div>
  );
}
function Result({ f, cash, bank }: { f: Fund; cash: number; bank: number }) {
  const d = countDiff(cash, bank, f.cash, f.bank), s = fundSums(f.lines), a = f.anchor;
  const rev = f.revenue.cash + f.revenue.bank + f.revenue.none;
  // Tiền mặt thừa đúng bằng tài khoản thiếu (hoặc ngược lại): tổng khớp nhưng ghi nhầm chỗ
  const swapped = !d.match && d.total === 0;
  const row = (l: string, app: number, got: number) => (
    <div style={{ ...ruled, ...col(3) }}>
      <Pair className="" a={<b>{l}</b>} b={<Verdict n={got - app} />} />
      <Pair className="xs" a={<span className="muted">Trên app {money(app)}</span>} b={<span className="muted">Đếm được {money(got)}</span>} />
    </div>
  );
  const plus = (l: string, v: number, sign: '+' | '−') => v !== 0 && <Pair a={`${sign} ${l}`} b={money(v)} />;
  const mute = (l: string) => <span className="muted">{l}</span>;
  return (
    <>
      <section className="card" style={{ gap: 10 }}>
        <div style={{ textAlign: 'center', borderRadius: 10, padding: '7px 8px', fontSize: 17, background: d.match ? 'var(--ok-bg)' : 'var(--danger-bg)' }}>
          {swapped ? <b style={DANGER}>TỔNG KHỚP, LỆCH CHỖ ĐỂ TIỀN</b> : <Verdict n={d.total} />}
        </div>
        {row('Tiền mặt', f.cash, cash)}
        {row('Tài khoản', f.bank, bank)}
        {swapped && <span className="xs muted">Tiền mặt và tài khoản lệch ngược nhau đúng một số. Thường là quên ghi Nộp vào tài khoản hoặc Rút tiền, hoặc khoản chi chọn nhầm nguồn.</span>}
      </section>
      <section className="card" style={{ gap: 6 }}>
        <div className="h2">Từ lần kiểm trước · {atText(a.at)}</div>
        <Pair a="Quỹ lần kiểm trước" b={money(a.cash + a.bank)} />
        {plus('Doanh thu đã vào quỹ', s.revenue, '+')}
        {plus('Nhập từ quỹ chủ đầu tư', s.investor, '+')}
        {plus('Thu khác', s.other, '+')}
        {plus('Chi từ quỹ', s.expense, '−')}
        {plus('Giao tiền lẻ cho chi nhánh', s.give, '−')}
        {s.back > 0 && plus('Trả lại tiền bù dư', s.back, '−')}
        {plus('Lấy ra khỏi quỹ', s.out, '−')}
        <Pair a="Quỹ trên app bây giờ" b={money(f.cash + f.bank)} strong style={ruled} />
        <Fold label="Tổng doanh thu" value={money(rev)}>
        <Pair a={mute('Khách trả tiền mặt')} b={money(f.revenue.cash)} />
        <Pair a={mute('Khách chuyển khoản')} b={money(f.revenue.bank)} />
        {f.revenue.none > 0 && <Pair a={mute('Chưa ghi cách nhận tiền')} b={<span style={WARN}>{money(f.revenue.none)}</span>} />}
        <span className="xs muted">Tiền mặt khách trả chỉ vào quỹ khi chủ nhận bàn giao, nên doanh thu đã vào quỹ thường nhỏ hơn tổng doanh thu.</span>
        </Fold>
        <Fold label="Tổng chi phí" value={money(s.expense + f.till_expense.vnd + f.skipped.vnd)}>
        <Pair a={mute('Từ quỹ')} b={money(s.expense)} />
        <Pair a={mute('Từ két chi nhánh')} b={money(f.till_expense.vnd)} />
        {f.skipped.vnd > 0 && <Pair a={mute('Ghi bù, không trừ quỹ')} b={money(f.skipped.vnd)} />}
        </Fold>
      </section>
    </>
  );
}

/** Xem và sửa một lần kiểm, hoặc số khởi tạo (QY16; Tùng 23/12 11:18). Bản cũ vẫn giữ trong lịch sử. */
export function FundCountEdit() {
  const { id = '' } = useParams();
  const { data: c, error } = useLoad(() => fetchFundCount(id), [id]);
  return (
    <div className="screen">
      <Header title={c?.kind === 'init' ? 'Sửa số khởi tạo quỹ' : 'Sửa lần kiểm quỹ'} sub={c ? `${c.kind === 'init' ? 'Khởi tạo' : 'Kiểm'} ${atText(c.at)}${c.by ? ` · ${c.by}` : ''}` : 'Quỹ chủ cơ sở'} back={true} />
      {c ? <EditForm key={c.id} c={c} /> : <main className="main no-nav">{error ? <div className="alert danger">Chưa mở được lần kiểm này: {error}</div> : <Loading />}</main>}
    </div>
  );
}
function EditForm({ c }: { c: FundCountDetail }) {
  const nav = useNavigate();
  const { bump } = useApp();
  const { data: f } = useLoad(() => fetchFund(c.kitchen_id), [c.kitchen_id]);
  const [cash, setCash] = useState(String(c.cash));
  const [bank, setBank] = useState(String(c.bank));
  const [why, setWhy] = useState('');
  const [action, setAction] = useState<'keep' | 'adjust'>(c.action === 'keep' ? 'keep' : 'adjust');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cid] = useState(uuid);
  const init = c.kind === 'init', dead = c.status !== 'active';
  const nc = Number(cash), nb = Number(bank);
  const was = init ? null : countDiff(c.cash, c.bank, c.app_cash!, c.app_bank!), now = init ? null : countDiff(nc, nb, c.app_cash!, c.app_bank!);
  const newAct = init ? 'init' : now!.match ? 'match' : action;
  const changed = nc !== c.cash || nb !== c.bank || newAct !== c.action;
  // Quỹ bây giờ đổi theo khi lần này đang là mốc và vẫn là mốc; các trường hợp chuyển mốc thì máy chủ tính, hiện sau khi lưu
  const total = f ? f.cash + f.bank : null;
  const effect = total == null ? null : c.has_later ? total : c.is_anchor && newAct !== 'keep' ? total + (nc - c.cash) + (nb - c.bank) : !c.is_anchor && newAct === 'keep' ? total : null;
  const res = (d: { cash: number; bank: number; match: boolean }) => (d.match ? <b style={BRAND}>Khớp</b> : <span style={DANGER}>{[diffText(d.cash, 'Tiền mặt'), diffText(d.bank, d.cash ? 'tài khoản' : 'Tài khoản')].filter(Boolean).join(', ')}</span>);

  async function save() {
    if (cash === '' || bank === '') return setErr('Ghi cả tiền mặt và số dư tài khoản. Không có thì ghi 0.');
    if (!changed) return setErr('Số mới giống số cũ, không có gì để sửa.');
    if (!why.trim()) return setErr('Ghi lý do sửa.');
    setBusy(true); setErr(null);
    const e = await writeFund('fn_fund_edit_count', { id: c.id, client_id: cid, cash_vnd: nc, bank_vnd: nb, action: now && !now.match ? action : null, edit_reason: why.trim() });
    setBusy(false);
    if (e) return setErr(e.msg);
    bump();
    nav('/tien-mat/quy', { replace: true });
  }
  const saved = (v: number, app: number | null) => `Đang lưu ${money(v)}${app != null ? ` · trên app lúc đó ${money(app)}` : ''}`;
  return (
    <>
      <main className="main no-nav with-bar">
        {dead && <div className="alert info">Bản này đã được thay bằng bản sửa sau, chỉ xem.</div>}
        <section className="card">
          <div style={col(5)}><span className="small strong">Tiền mặt đếm được</span><MoneyInput value={cash} onChange={setCash} label="Tiền mặt đếm được" /><span className="xs muted">{saved(c.cash, c.app_cash)}</span></div>
          <div style={col(5)}><span className="small strong">Số dư tài khoản</span><MoneyInput value={bank} onChange={setBank} label="Số dư tài khoản" /><span className="xs muted">{saved(c.bank, c.app_bank)}</span></div>
          {!dead && <TextField label="Lý do sửa" value={why} onChange={setWhy} placeholder="Vd: đếm sót một tờ 20.000" />}
        </section>
        {now && !now.match && !dead && (
          <section className="card" style={{ gap: 10 }} role="radiogroup" aria-label="Xử lý khoản lệch">
            <strong>Vẫn còn lệch, quỹ tính theo số nào?</strong>
            <FundOption on={action === 'adjust'} title="Theo số đếm được" sub="Từ lần kiểm này, quỹ tính tiếp từ số đếm" onPick={() => setAction('adjust')} />
            <FundOption on={action === 'keep'} title="Giữ số trên app" sub="Để đó, cần xem xét thêm. Lần kiểm sau vẫn thấy khoản lệch" onPick={() => setAction('keep')} />
          </section>
        )}
        {changed && !dead && (
          <section className="card" style={{ gap: 8 }}>
            <div className="h2">Sau khi sửa</div>
            {was && now && <><Pair a="Trước khi sửa" b={res(was)} /><Pair a="Sau khi sửa" b={res(now)} /></>}
            {total != null && (
              <Pair a="Quỹ bây giờ" style={was ? ruled : undefined}
                b={effect == null ? <span className="muted">tính lại khi lưu</span> : effect === total ? <b>không đổi</b> : <>{money(total).slice(0, -2)} → <b>{money(effect)}</b></>} />
            )}
            {c.has_later && <span className="xs muted">Đã có lần kiểm sau lần này. Quỹ bây giờ tính từ lần kiểm sau nên không đổi.</span>}
          </section>
        )}
        {(c.reason || c.edit_reason || c.olds.length > 0) && (
          <section className="card" style={{ gap: 6 }}>
            <div className="h2">Đã ghi</div>
            {c.reason && <span className="small">Lý do sửa quỹ: {c.reason}</span>}
            {c.edit_reason && <span className="small">Lý do sửa lần kiểm: {c.edit_reason}</span>}
            {c.olds.map((o) => <span key={o.at} className="xs muted">Bản cũ: tiền mặt {money(o.cash)}, tài khoản {money(o.bank)}{o.by ? ` · ${o.by}` : ''} ghi {atText(o.at)}</span>)}
          </section>
        )}
        <span className="xs muted" style={{ padding: '0 4px' }}>Số cũ vẫn được giữ trong lịch sử.</span>
      </main>
      {!dead && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <button className="btn lg block" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : init ? 'Lưu số khởi tạo đã sửa' : 'Lưu lần kiểm đã sửa'}</button>
        </div>
      )}
    </>
  );
}
