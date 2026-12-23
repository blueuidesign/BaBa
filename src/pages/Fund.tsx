import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday, weekdayLabel } from '../lib/format';
import { fetchKet } from '../lib/ket';
import { offOf } from '../lib/invoicePeriod';
import { atText, fetchFund, money, signed, whyRows, writeFund, type Fund } from '../lib/fund';
import { Empty, Header, Icon, Loading, MoneyInput } from '../components/ui';
import { BRAND, Pair, col, ruled } from '../components/FundBits';

/**
 * Quỹ chủ cơ sở (0204, việc 21; Tùng 23/12 09:58–11:18; QY02–QY04). Vào từ Tiền mặt của bếp chính.
 * Chỉ chủ của bếp và admin xem được, máy chủ kiểm quyền (fn_fund).
 */
/** Bếp giữ quỹ của cơ sở đang chọn. Đang ở chi nhánh (vd vừa đánh dấu đơn xong quay lại) thì đổi về đúng bếp của chi nhánh đó. */
export function useFundKitchen() {
  const { outlet, outlets, selectOutlet } = useApp();
  const id = !outlet ? null : outlet.model === 'KITCHEN' ? outlet.id : outlet.kitchen_id || null;
  useEffect(() => {
    if (id && outlet!.id !== id && outlets.some((o) => o.id === id)) selectOutlet(id);
    // Chỉ khi mở màn: bấm sang đơn của chi nhánh cũng đổi cơ sở, lúc đó không được đổi ngược lại
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const nameOf = (x: string) => outlets.find((o) => o.id === x)?.name || 'Chi nhánh khác';
  const branches = outlets.filter((o) => o.model !== 'KITCHEN' && o.kitchen_id === id);
  return { id, name: id ? nameOf(id) : '', branches, nameOf };
}
export function useFund(ver = 0) {
  const k = useFundKitchen();
  const q = useLoad(async () => (k.id ? fetchFund(k.id) : ({ on: false } as Fund)), [k.id, ver]);
  return { k, ...q };
}
/** Phần chung khi chưa có số để hiện: đang tải, lỗi, không có quyền, chưa khởi tạo. Trả null khi quỹ dùng được. */
export function fundGate(data: Fund | null, error: string | null) {
  if (error && !data) return <div className="alert danger"><Icon name="warn" size={20} /><span>Chưa tải được quỹ: {error}. Kiểm tra mạng rồi mở lại màn này.</span></div>;
  if (!data) return <Loading />;
  if (!data.on) return <Empty icon="coin" title="Chưa xem được quỹ" text="Quỹ chủ cơ sở nằm ở Tiền mặt của bếp chính, chỉ chủ của bếp xem được."><Link className="btn secondary" to="/tien-mat">Về Tiền mặt</Link></Empty>;
  if (!data.started) return <Empty icon="coin" title="Quỹ chưa khởi tạo" text="Ghi số tiền mặt đang cầm và số dư tài khoản để bắt đầu."><Link className="btn" to="/tien-mat/quy">Khởi tạo quỹ</Link></Empty>;
  return null;
}

/** Mở Hóa đơn của chi nhánh, lọc đơn chưa ghi cách nhận tiền, đúng khoảng ngày có đơn. Bếp không có Hóa đơn nên phải đổi sang chi nhánh. */
export function UnmarkedLink({ u, children, className, style }: { u: Fund['unmarked'][number]; children: ReactNode; className?: string; style?: CSSProperties }) {
  const { selectOutlet } = useApp();
  const to = u.from_day.slice(0, 7) === u.to_day.slice(0, 7) ? `/hoa-don?ky=month&off=${offOf('month', u.from_day)}&chua-nhan=1` : '/hoa-don?ky=all&chua-nhan=1';
  return <Link to={to} className={className} style={{ textDecoration: 'none', color: 'inherit', ...style }} onClick={() => selectOutlet(u.outlet_id)}>{children}</Link>;
}

export default function FundHome() {
  const { data, error, k, reload } = useFund();
  const { data: kets } = useLoad(async () => Promise.all(k.branches.map((b) => fetchKet(b.id, vnToday()).catch(() => null))), [k.branches.map((b) => b.id).join(',')]);
  if (data?.on && !data.started) return <FundInit kitchen={k.id!} sub={[k.name, ...k.branches.map((b) => b.name)].join(', ')} onDone={reload} />;
  const gate = fundGate(data, error);
  return (
    <div className="screen">
      <Header title="Quỹ chủ cơ sở" back="/tien-mat" sub={data?.started ? `Cập nhật ${timeHM(data.now)} · ${weekdayLabel(vnToday())}` : k.name}
        right={data?.started ? <Link to="/tien-mat/quy/lich-su" className="btn quiet"><Icon name="history" size={18} />Lịch sử</Link> : undefined} />
      <main className="main no-nav with-bar">
        {gate || <FundBody f={data!} kets={kets} />}
      </main>
      {!gate && <div className="bar no-nav"><Link to="/tien-mat/quy/kiem" className="btn lg block">Kiểm đếm quỹ</Link></div>}
    </div>
  );
}

function FundBody({ f, kets }: { f: Fund; kets: ({ outletId: string; total: number } | null)[] | null }) {
  const a = f.anchor;
  return (
    <>
      <section className="card" style={{ gap: 10 }}>
        <div className="stat"><div className="l">Quỹ đang có</div><div className="v">{money(f.cash + f.bank)}</div></div>
        <div className="grid2">
          {([['Tiền mặt', f.cash], ['Tài khoản', f.bank]] as const).map(([l, v]) => (
            <div key={l} style={{ ...col(1), background: 'var(--bg-000)', borderRadius: 12, padding: '8px 12px' }}>
              <span className="xs muted">{l}</span><span className="num strong" style={v < 0 ? { color: 'var(--danger)' } : undefined}>{money(v)}</span>
            </div>
          ))}
        </div>
        {(f.cash < 0 || f.bank < 0) && <div className="alert warn small"><Icon name="warn" size={18} /><span>Số âm nghĩa là có tiền vào chưa ghi, hoặc khoản chi chọn nhầm nguồn. Xem Vì sao ra số này, rồi kiểm đếm quỹ.</span></div>}
        <Link to={`/tien-mat/quy/kiem/${a.id}`} className="row between xs" style={{ textDecoration: 'none', color: 'inherit', minHeight: 32 }}>
          <span className="muted">Kiểm lần trước: {a.kind === 'init' ? 'lúc khởi tạo, ' : ''}{atText(a.at)}</span><b style={BRAND}>Sửa ›</b>
        </Link>
        {f.last.id !== a.id && (
          <Link to={`/tien-mat/quy/kiem/${f.last.id}`} className="row between xs" style={{ textDecoration: 'none', color: 'var(--warn)', minHeight: 32 }}>
            <span>Lần kiểm {atText(f.last.at)} còn lệch, cần xem xét thêm</span><b style={{ whiteSpace: 'nowrap' }}>Xem ›</b>
          </Link>
        )}
        <Link to="/tien-mat/quy/vi-sao" className="small strong" style={{ ...BRAND, textDecoration: 'none' }}>Vì sao ra số này ›</Link>
      </section>
      <Link to="/tien-mat/quy/ghi" className="btn secondary block">Ghi tiền vào, ra quỹ</Link>
      <section className="card" style={{ gap: 10 }}>
        <div className="h2">Chưa vào quỹ</div>
        {f.branches.map((b, i) => {
          const ket = kets?.find((x) => x?.outletId === b.id);
          return (
            <Link key={b.id} to={`/tien-mat/ket?cn=${b.id}`} style={{ textDecoration: 'none', color: 'inherit', ...(i ? ruled : {}) }}>
              <Pair className="" a={<>Két {b.name}<LastHandover b={b} /></>} b={<b>{ket ? money(ket.total) : '…'} ›</b>} />
            </Link>
          );
        })}
        {f.unmarked.map((u) => (
          <UnmarkedLink key={u.outlet_id} u={u} style={ruled}>
            <Pair className="" b={<b>{money(u.vnd)} ›</b>}
              a={<>Đơn chưa ghi cách nhận tiền<span className="xs muted" style={{ display: 'block' }}>{u.n} đơn · {f.branches.find((b) => b.id === u.outlet_id)?.name} {u.from_day === u.to_day ? ddmm(u.from_day) : `${ddmm(u.from_day)} – ${ddmm(u.to_day)}`}</span></>} />
          </UnmarkedLink>
        ))}
      </section>
    </>
  );
}
function LastHandover({ b }: { b: Fund['branches'][number] }) {
  return <span className={`xs ${b.today || !b.last_at ? 'muted' : ''}`} style={{ display: 'block', ...(b.today || !b.last_at ? {} : { color: 'var(--warn)' }) }}>
    {!b.last_at ? 'Chưa có lần bàn giao nào' : b.today ? `Đã nhận bàn giao lúc ${timeHM(b.last_at)}` : `Lần bàn giao gần nhất: ${atText(b.last_at)}`}</span>;
}

/** QY02: ghi số thật đang có để bắt đầu. Không tính ngược các ngày trước (Tùng 10:51). */
function FundInit({ kitchen, sub, onDone }: { kitchen: string; sub: string; onDone: () => void }) {
  const [cash, setCash] = useState('');
  const [bank, setBank] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cid] = useState(uuid);
  const ready = cash !== '' && bank !== '';
  async function save() {
    if (!ready) return setErr('Ghi cả tiền mặt và số dư tài khoản. Không có thì ghi 0.');
    setBusy(true); setErr(null);
    const e = await writeFund('fn_fund_init', { kitchen_id: kitchen, client_id: cid, cash_vnd: Number(cash), bank_vnd: Number(bank) });
    setBusy(false);
    if (e) return setErr(e.msg);
    onDone();
  }
  return (
    <div className="screen">
      <Header title="Khởi tạo quỹ" sub={`Quỹ chủ cơ sở · ${sub}`} back="/tien-mat" />
      <main className="main no-nav with-bar">
        <p className="small muted">Đếm tiền mặt đang cầm và mở app ngân hàng xem số dư, rồi ghi vào đây. Từ lúc bấm nút, app tự cộng tiền thu và trừ tiền chi.</p>
        <section className="card">
          <div style={col(5)}><span className="small strong">Tiền mặt chủ đang cầm</span><MoneyInput value={cash} onChange={setCash} label="Tiền mặt chủ đang cầm" /></div>
          <div style={col(5)}><span className="small strong">Số dư tài khoản</span><MoneyInput value={bank} onChange={setBank} label="Số dư tài khoản" /><span className="xs muted">Tài khoản chung của chủ cơ sở, nơi khách chuyển khoản vào.</span></div>
        </section>
        <div className="alert info"><Icon name="coin" size={20} /><span>Đừng cộng tiền trong két chi nhánh. Tiền đó vào quỹ khi chủ nhận bàn giao.</span></div>
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        <Pair a="Quỹ lúc bắt đầu" b={money(Number(cash || 0) + Number(bank || 0))} strong className="" />
        <button className="btn lg block" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Bắt đầu dùng quỹ'}</button>
      </div>
    </div>
  );
}

/** QY04: từng dòng cộng trừ từ lần kiểm trước tới nay, hai cột tiền mặt và tài khoản */
export function FundWhy() {
  const { data: f, error, k } = useFund();
  const nav = useNavigate();
  const gate = fundGate(f, error);
  const grid = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 84px 92px', gap: 6 } as const;
  const Row = ({ title, sub, cash, bank, bold }: { title: string; sub?: string; cash: number | null; bank: number | null; bold?: boolean }) => (
    <div className={`small ${bold ? 'strong' : ''}`} style={{ ...grid, padding: '9px 0', borderTop: '1px solid var(--border)', alignItems: 'start' }}>
      <span>{title}{sub && <span className="xs muted" style={{ display: 'block' }}>{sub}</span>}</span>
      {[cash, bank].map((v, i) => <span key={i} className="num" style={{ textAlign: 'right' }}>{v == null ? '' : bold ? money(v).slice(0, -2) : signed(v)}</span>)}
    </div>
  );
  return (
    <div className="screen">
      <Header title="Vì sao ra số này" sub={f?.started ? `Từ lần kiểm trước ${atText(f.anchor.at)} tới nay` : k.name} back={() => nav('/tien-mat/quy')}
        right={f?.started ? <Link to="/tien-mat/quy/lich-su" className="btn quiet"><Icon name="history" size={18} />Lịch sử</Link> : undefined} />
      <main className="main no-nav">
        {gate || (
          <>
            <section className="card" style={{ gap: 0 }}>
              <div className="xs muted" style={{ ...grid, padding: '4px 0', textAlign: 'right' }}><span /><span>Tiền mặt</span><span>Tài khoản</span></div>
              <Row bold title={f!.anchor.kind === 'init' ? 'Số bắt đầu' : 'Số lần kiểm trước'} cash={f!.anchor.cash} bank={f!.anchor.bank} />
              {whyRows(f!.lines, k.nameOf).map((r) => <Row key={r.key} title={r.title} sub={r.sub} cash={r.cash} bank={r.bank} />)}
              {!f!.lines.length && <p className="small muted" style={{ ...ruled, paddingBottom: 10 }}>Từ lần kiểm trước chưa có khoản nào vào hoặc ra quỹ.</p>}
              <Row bold title="Đang có" cash={f!.cash} bank={f!.bank} />
            </section>
            {(f!.till_expense.n > 0 || f!.skipped.n > 0) && (
              <section className="card" style={{ gap: 6 }}>
                <div className="h2">Không trừ vào quỹ</div>
                {f!.till_expense.n > 0 && <><Pair a={`Chi từ két chi nhánh · ${f!.till_expense.n} khoản`} b={money(f!.till_expense.vnd)} />
                  <span className="xs muted">Khoản chi từ két đã làm tiền bàn giao ít đi, trừ quỹ nữa là trừ hai lần.</span></>}
                {f!.skipped.n > 0 && <><Pair a={`Ghi bù khoản có trước lần kiểm · ${f!.skipped.n} khoản`} b={money(f!.skipped.vnd)} />
                  <span className="xs muted">Lúc kiểm, tiền đếm được đã thiếu các khoản này rồi.</span></>}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
