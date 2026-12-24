import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { birthText, fetchCustomerList, phoneText, searchCustomers, suggestPairs, type Customer, type CustomerDetail, type CustomerList, type Pair } from '../lib/customers';
import { ddmm, timeHM, vnd, vnDay } from '../lib/format';
import CustomerSheet from '../components/CustomerSheet';
import { Empty, Header, Icon, Loading, Nav, confirmDialog, useToast } from '../components/ui';

const muted = { color: 'var(--ink-muted)' };
const Shared = () => <span className="badge ok">Khách chung</span>;
const Col = ({ children }: { children: ReactNode }) => <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>{children}</span>;
const branchNames = (c: Customer, l: CustomerList) => c.outlets.map((o) => l.outlets.find((x) => x.id === o.id)?.name).filter(Boolean).join(', ');
/** Chủ xem mọi chi nhánh mình quản lý, nhân viên xem chi nhánh đang chọn (K3). */
const useList = () => { const { canManage } = useApp(); return useLoad((oid) => fetchCustomerList(oid, canManage), [canManage]); };

function Off() {
  return <Empty icon="user" title="Chưa bật trang Khách hàng" text="Tính năng đang tắt. Đơn vẫn ghi tên khách như cũ."><Link to="/" className="btn secondary">Về Trang chủ</Link></Empty>;
}
function Fail({ text, retry }: { text: string; retry: () => void }) {
  return <section className="card"><strong>Chưa tải được khách hàng</strong><span className="small muted">{text}</span><button className="btn secondary" onClick={retry}>Tải lại</button></section>;
}

/** Trang Khách hàng (0216, thiết kế KQ05, KQ06). */
export function CustomersPage() {
  const { outlet, canManage, chain, bump } = useApp();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { data, error, reload } = useList();
  const [sheet, setSheet] = useState(false);
  const [max, setMax] = useState(60);
  if (!outlet) return null;
  const q = sp.get('q') || '', f = sp.get('loc') || '';
  const put = (k: string, v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const own = canManage ? data?.outlets || [] : [];
  const chips = [['', 'Tất cả'], ['chung', 'Khách chung'], ...own.map((o) => [o.id, o.name]), ['thieu', 'Chưa có số']];
  const rows = searchCustomers(data?.rows || [], q).filter((c) => !f || (f === 'chung' ? c.shared : f === 'thieu' ? !c.phone : !c.shared && c.outlets.some((o) => o.id === f)));
  const pairs = canManage && data ? suggestPairs(data.rows, data.not_same).length : 0;
  const canAdd = data?.on && outlet.model !== 'KITCHEN' && !chain;
  return (
    <div className="screen">
      <Header title="Khách hàng" sub={canManage ? 'Các chi nhánh bạn quản lý' : outlet.name} back="/tai-khoan"
        right={canAdd ? <button type="button" className="icon-btn" aria-label="Thêm khách mới" onClick={() => setSheet(true)}><Icon name="plus" size={24} sw={2} /></button> : undefined} />
      <main className="main">
        {!data ? (error ? <Fail text={error} retry={reload} /> : <Loading />) : !data.on ? <Off /> : (
          <>
            <label className="input-wrap"><Icon name="user" size={20} style={muted} />
              <input value={q} onChange={(e) => put('q', e.target.value)} placeholder="Tìm tên hoặc số điện thoại" aria-label="Tìm khách" autoComplete="off" style={{ textAlign: 'left' }} />
              {q && <button type="button" className="icon-btn" style={{ width: 32, height: 32 }} aria-label="Xóa chữ đang tìm" onClick={() => put('q', '')}><Icon name="x" size={18} sw={2} /></button>}
            </label>
            <div className="chips" style={{ flexShrink: 0 }}>
              {chips.map(([k, l]) => <button key={k} type="button" className={`chip sm ${f === k ? 'on' : ''}`} style={{ whiteSpace: 'nowrap' }} aria-pressed={f === k} onClick={() => put('loc', k)}>{l}</button>)}
            </div>
            {pairs > 0 && !q && (
              <Link to="/khach-hang/trung" className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'inherit' }}>
                <span className="ico-box warn"><Icon name="user" size={20} /></span>
                <Col><span className="strong">{pairs} cặp có thể là một người</span><span className="small muted">Xem rồi gộp, hoặc bỏ qua</span></Col>
                <Icon name="chev" size={20} style={muted} />
              </Link>
            )}
            {rows.length === 0 ? (
              <Empty icon="user" title={q || f ? 'Không có khách nào khớp' : 'Chưa có khách nào'} text={q || f ? 'Thử gõ tên khác hoặc bỏ lọc.' : 'Ghi tên khách lúc lưu đơn, hoặc thêm khách ở đây.'}>
                {q || f ? <button className="btn secondary" onClick={() => setSp({}, { replace: true })}>Bỏ lọc</button> : canAdd ? <button className="btn secondary" onClick={() => setSheet(true)}>Thêm khách mới</button> : null}
              </Empty>
            ) : (
              <section className="card tight">
                {rows.slice(0, max).map((c) => (
                  <Link key={c.id} to={`/khach-hang/${c.id}`} className="list-row" style={{ gap: 10 }}>
                    <Col>
                      <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}><span className="strong">{c.name}</span>{c.shared ? <Shared /> : canManage && <span className="badge muted">{branchNames(c, data)}</span>}</span>
                      <span className="small muted">{phoneText(c.phone) || 'Chưa có số điện thoại'}{birthText(c) ? ` · sinh ${birthText(c)}` : ''}</span>
                    </Col>
                    <strong className="num" style={{ whiteSpace: 'nowrap' }}>{c.orders} đơn</strong>
                    <Icon name="chev" size={18} style={muted} />
                  </Link>
                ))}
              </section>
            )}
            {rows.length > max && <button className="btn secondary block" onClick={() => setMax((n) => n + 60)}>Xem thêm ({rows.length - max} khách)</button>}
            <p className="xs muted">{rows.length} khách. {canManage ? 'Số đơn cộng các chi nhánh bạn quản lý' : `Số đơn là số lần khách mua ở ${outlet.name}`}, không tính đơn tặng.</p>
          </>
        )}
      </main>
      <Nav />
      {sheet && <CustomerSheet outletId={outlet.id} name={q} saveLabel="Lưu khách" useLabel={(n) => `Mở khách ${n}`} onClose={() => setSheet(false)}
        onUse={(x) => { if (x.here || canManage) nav(`/khach-hang/${x.id}`); else { setSheet(false); put('q', x.name); } }}
        onSaved={(c) => { bump(); nav(`/khach-hang/${c.id}`); }} />}
    </div>
  );
}

/** Chi tiết một khách (KQ07, KQ08, KQ11). */
export function CustomerDetailPage() {
  const { id } = useParams();
  const { outlet, canManage, bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [sheet, setSheet] = useState(false);
  const { data: c, error, reload } = useLoad(async (oid) => {
    const { data, error: e } = await supabase.rpc('fn_customer', { p_id: id, p_outlet: oid, p_all: canManage });
    if (e) throw new Error(errorText(e));
    return data as CustomerDetail;
  }, [id, canManage]);
  if (!outlet) return null;
  const total = (c?.outlets || []).reduce((s, o) => s + o.orders, 0);
  async function split(m: CustomerDetail['merged'][number]) {
    if (!(await confirmDialog({ title: `Tách ${m.name} ra?`, text: `${m.orders} đơn cũ về lại ${m.name}. Đơn ghi sau lúc gộp vẫn ở ${c!.name}.`, ok: 'Tách ra', cancel: 'Thôi' }))) return;
    const { error: e } = await supabase.rpc('fn_save_customer_split', { p: { id: m.id } });
    if (e) return toast.show(errorText(e));
    toast.show(`Đã tách ${m.name}`);
    bump();
  }
  const Info = ({ l, v, last }: { l: string; v: string; last?: boolean }) => <div className="row between small" style={{ minHeight: 44, borderBottom: last ? undefined : '1px solid var(--border)' }}><span className="muted">{l}</span><strong>{v}</strong></div>;
  return (
    <div className="screen">
      <Header title={c?.name || 'Khách hàng'} sub={c ? `${c.shared ? 'Khách chung · ' : ''}${c.outlets.map((o) => o.name).join(', ')}` : outlet.name} back={true}
        right={c ? <button type="button" className="btn quiet sm" onClick={() => setSheet(true)}>Sửa</button> : undefined} />
      {toast.node}
      <main className="main">
        {!c ? (error ? <Fail text={error} retry={reload} /> : <Loading />) : (
          <>
            <section className="card tight">
              <Info l="Số điện thoại" v={phoneText(c.phone) || 'Chưa có'} />
              <Info l="Ngày sinh" v={birthText(c) || 'Chưa có'} last={!c.consent_at} />
              {c.consent_at && <Info l="Khách đồng ý cho lưu" v={`${c.consent_name || ''} ghi ${ddmm(vnDay(c.consent_at))}`} last />}
            </section>
            <section className="card">
              <div className="row between"><span className="h2">Đã mua</span><strong className="num" style={{ fontSize: 20 }}>{total} đơn</strong></div>
              {c.outlets.length > 1 && <div className="grid2">{c.outlets.map((o) => <div key={o.id} className="kpi"><span className="l">{o.name}</span><span className="v">{o.orders} đơn</span></div>)}</div>}
              {!canManage && c.shared && <span className="xs muted">Khách này còn mua ở chi nhánh khác. Ở đây chỉ đếm đơn của {outlet.name}.</span>}
            </section>
            {c.merged.length > 0 && (
              <section className="card"><div className="h2">Đã gộp từ</div>
                {c.merged.map((m) => (
                  <div key={m.id} className="row between" style={{ gap: 8 }}>
                    <Col><span className="strong">{m.name}</span><span className="small muted">{m.orders} đơn ở {m.outlets.join(', ')}{m.at ? ` · ${m.by || ''} gộp ${ddmm(vnDay(m.at))}, ${timeHM(m.at)}` : ''}</span></Col>
                    <button className="btn secondary sm" onClick={() => split(m)}>Tách ra</button>
                  </div>
                ))}
                <span className="xs muted">Tách ra thì các đơn cũ về lại khách đó. Đơn ghi sau lúc gộp vẫn ở {c.name}.</span>
              </section>
            )}
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Đơn gần đây</div>
              {c.recent.length === 0 && <p className="small muted" style={{ padding: '8px 0' }}>Khách chưa có đơn nào.</p>}
              {c.recent.map((o) => {
                const body = (
                  <>
                    <Col><span className="small strong">{ddmm(o.business_date)} · {o.outlet}</span>
                      <span className="xs muted">{o.customer_name && o.customer_name !== c.name ? `Ghi tên “${o.customer_name}” · ` : ''}{o.items || ''}{o.is_gift ? ' · đơn tặng' : ''}</span></Col>
                    <span className="num small strong">{vnd(o.total_vnd)}</span>
                  </>
                );
                // Đơn của chi nhánh khác: phải chuyển sang chi nhánh đó mới mở được đơn
                return o.outlet_id === outlet.id
                  ? <Link key={o.id} to={`/bao-cao/don/${o.id}`} className="list-row" style={{ gap: 8 }}>{body}<Icon name="chev" size={18} style={muted} /></Link>
                  : <div key={o.id} className="list-row" style={{ gap: 8 }}>{body}</div>;
              })}
            </section>
            {c.can_merge && <Link to={`/khach-hang/gop?a=${c.id}`} className="btn secondary block">Gộp với khách khác</Link>}
          </>
        )}
      </main>
      <Nav />
      {sheet && c && <CustomerSheet outletId={outlet.id} cur={c} consented={!!c.consent_at} useLabel={(n) => `Mở khách ${n}`}
        note={c.shared ? 'Khách chung: sửa ở đây thì các chi nhánh đều thấy.' : undefined}
        onUse={(f) => { setSheet(false); if (f.here || canManage) nav(`/khach-hang/${f.id}`); else toast.show(`${f.name} là khách của ${f.outlets.join(', ')}`); }} onClose={() => setSheet(false)}
        onSaved={() => { setSheet(false); toast.show('Đã lưu thông tin khách'); bump(); }} />}
    </div>
  );
}

const whyOf = (p: Pair) => (p.rank === 0 && !p.a.outlets.some((o) => p.b.outlets.some((x) => x.id === o.id)) ? 'Trùng tên, khác chi nhánh' : p.why);

/** Các cặp có thể là một người (KQ09). App chỉ gợi ý, chủ quyết định. */
export function CustomerPairs() {
  const { canManage, bump } = useApp();
  const { data, error, reload } = useList();
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const pairs = data ? suggestPairs(data.rows, data.not_same) : [];
  async function no(p: Pair) {
    setBusy(true);
    const { error: e } = await supabase.rpc('fn_mark_customers_not_same', { p: { a: p.a.id, b: p.b.id } });
    setBusy(false);
    if (e) return toast.show(errorText(e));
    bump();
  }
  return (
    <div className="screen">
      <Header title="Có thể là một người" sub={data ? `${pairs.length} cặp chưa quyết định` : undefined} back="/khach-hang" />
      {toast.node}
      <main className="main">
        {!canManage ? <Empty icon="user" title="Chỉ chủ cơ sở gộp được khách" text="Thấy khách bị trùng thì báo chủ cơ sở."><Link to="/khach-hang" className="btn secondary">Về Khách hàng</Link></Empty>
          : !data ? (error ? <Fail text={error} retry={reload} /> : <Loading />) : pairs.length === 0 ? (
            <Empty icon="check" title="Không còn cặp nào" text="Khách mới có tên giống nhau sẽ hiện ở đây."><Link to="/khach-hang" className="btn secondary">Về Khách hàng</Link></Empty>
          ) : (
            <>
              <p className="small muted">App chỉ gợi ý vì tên giống nhau. Hai người khác nhau vẫn có thể trùng tên, nên bạn là người quyết định.</p>
              {pairs.map((p) => (
                <section key={p.a.id + p.b.id} className="card">
                  <span className="badge warn" style={{ alignSelf: 'flex-start' }}>{whyOf(p)}</span>
                  <div className="grid2">{[p.a, p.b].map((c) => (
                    <Link key={c.id} to={`/khach-hang/${c.id}`} className="kpi" style={{ textDecoration: 'none', color: 'inherit' }}>
                      <span className="strong">{c.name}</span><span className="xs muted">{branchNames(c, data)} · {c.orders} đơn</span>{c.phone && <span className="xs muted">{phoneText(c.phone)}</span>}
                    </Link>
                  ))}</div>
                  <div className="grid2">
                    <button className="btn secondary sm" disabled={busy} onClick={() => no(p)}>Không phải</button>
                    <Link to={`/khach-hang/gop?a=${p.a.id}&b=${p.b.id}`} className="btn sm">Xem để gộp</Link>
                  </div>
                </section>
              ))}
            </>
          )}
      </main>
      <Nav />
    </div>
  );
}

function Pick({ on, t, s, onClick }: { on: boolean; t: string; s: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className="row"
      style={{ gap: 10, minHeight: 52, padding: '6px 12px', borderRadius: 14, background: 'transparent', color: 'var(--ink)', textAlign: 'left', cursor: 'pointer', border: on ? '2px solid var(--brand)' : '1.5px solid var(--border)' }}>
      <span style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, border: on ? '6px solid var(--brand)' : '1.5px solid var(--border-strong)' }} />
      <Col><span className="strong">{t}</span><span className="xs muted">{s}</span></Col>
    </button>
  );
}

/** Gộp hai khách (KQ10): chọn tên giữ lại, xem trước kết quả. Chưa có khách thứ hai thì tìm để chọn. */
export function CustomerMerge() {
  const { canManage, bump } = useApp();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { data, error, reload } = useList();
  const [q, setQ] = useState('');
  const [keepB, setKeepB] = useState(false);
  const [phoneId, setPhoneId] = useState('');
  const [birthId, setBirthId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const by = (id: string | null) => data?.rows.find((c) => !!id && c.ids.includes(id));
  const a = by(sp.get('a')), b = by(sp.get('b'));
  const two = a && b && a.id !== b.id;
  const keep = keepB ? b : a, drop = keepB ? a : b;
  const phones = two && a.phone && b.phone && a.phone !== b.phone;
  const births = two && a.birth_day && b.birth_day && birthText(a) !== birthText(b);
  const outs = two ? new Set([...a.outlets, ...b.outlets].filter((o) => o.orders > 0).map((o) => o.id)).size : 0;
  const line = (c: Customer) => `${branchNames(c, data!)} · ${c.orders} đơn`;
  async function merge() {
    if (!two || !keep || !drop) return;
    if (phones && !phoneId) return setErr('Chọn số điện thoại giữ lại.');
    if (births && !birthId) return setErr('Chọn ngày sinh giữ lại.');
    setBusy(true);
    const from = (id: string) => (id ? (id === keep.id ? 'keep' : 'drop') : null);
    const { error: e } = await supabase.rpc('fn_save_customer_merge', { p: { keep: keep.id, drop: drop.id, phone_from: from(phoneId), birth_from: from(birthId) } });
    setBusy(false);
    if (e) return setErr(errorText(e));
    bump();
    nav(`/khach-hang/${keep.id}`, { replace: true });
  }
  return (
    <div className="screen">
      <Header title="Gộp hai khách" sub={two ? `${a.name} và ${b.name}` : a ? `Chọn khách trùng với ${a.name}` : undefined} back={true} />
      <main className="main with-bar" style={{ paddingBottom: 130 }}>
        {!canManage ? <Empty icon="user" title="Chỉ chủ cơ sở gộp được khách" text="Thấy khách bị trùng thì báo chủ cơ sở."><Link to="/khach-hang" className="btn secondary">Về Khách hàng</Link></Empty>
          : !data ? (error ? <Fail text={error} retry={reload} /> : <Loading />) : !a ? (
            <Empty icon="user" title="Không tìm thấy khách" text="Khách có thể đã được gộp. Mở lại danh sách để chọn."><Link to="/khach-hang" className="btn secondary">Về Khách hàng</Link></Empty>
          ) : !two ? (
            <>
              <label className="input-wrap"><Icon name="user" size={20} style={muted} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc số điện thoại" aria-label="Tìm khách để gộp" autoComplete="off" style={{ textAlign: 'left' }} /></label>
              <section className="card tight">
                {searchCustomers(data.rows.filter((c) => c.id !== a.id), q).slice(0, 30).map((c) => (
                  <button key={c.id} type="button" className="list-row" style={{ width: '100%', border: 0, background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                    onClick={() => setSp({ a: a.id, b: c.id }, { replace: true })}>
                    <Col><span className="strong">{c.name}</span><span className="small muted">{line(c)}{c.phone ? ` · ${phoneText(c.phone)}` : ''}</span></Col><Icon name="chev" size={18} style={muted} />
                  </button>
                ))}
              </section>
            </>
          ) : (
            <>
              <section className="card" role="radiogroup" aria-label="Tên giữ lại"><div className="h2">Giữ tên nào?</div>
                <Pick on={!keepB} t={a.name} s={line(a)} onClick={() => setKeepB(false)} /><Pick on={keepB} t={b.name} s={line(b)} onClick={() => setKeepB(true)} /></section>
              {phones && <section className="card" role="radiogroup" aria-label="Số điện thoại giữ lại"><div className="h2">Giữ số điện thoại nào?</div>
                {[a, b].map((c) => <Pick key={c.id} on={phoneId === c.id} t={phoneText(c.phone)} s={`Của ${c.name}`} onClick={() => { setErr(null); setPhoneId(c.id); }} />)}</section>}
              {births && <section className="card" role="radiogroup" aria-label="Ngày sinh giữ lại"><div className="h2">Giữ ngày sinh nào?</div>
                {[a, b].map((c) => <Pick key={c.id} on={birthId === c.id} t={birthText(c)} s={`Của ${c.name}`} onClick={() => { setErr(null); setBirthId(c.id); }} />)}</section>}
              <section className="card"><div className="h2">Sau khi gộp</div>
                <div className="row" style={{ justifyContent: 'space-between', gap: 6, alignItems: 'flex-start' }}>
                  {[[a.orders, a.name], ['+'], [b.orders, b.name], ['='], [a.orders + b.orders, keep!.name]].map(([n, l], i) => (
                    <span key={i} style={{ textAlign: 'center' }}><strong className="num" style={{ fontSize: l ? 24 : 20, display: 'block' }}>{n}</strong>{l && <span className="xs muted">{l}</span>}</span>
                  ))}
                </div>
                <div className="row between small" style={{ minHeight: 40 }}><span className="muted">Loại khách</span><strong>{a.shared || b.shared || outs >= 2 ? 'Khách chung' : 'Khách riêng một chi nhánh'}</strong></div>
              </section>
              <div className="alert info"><Icon name="chart" size={20} /><span>Doanh thu, số đơn của từng chi nhánh giữ nguyên. Đơn cũ vẫn ghi đúng tên lúc bán. Gộp nhầm thì tách ra được.</span></div>
            </>
          )}
      </main>
      {two && canManage && (
        <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
          {err && <span className="err">{err}</span>}
          <button className="btn lg block" disabled={busy} onClick={merge}>{busy ? 'Đang gộp…' : `Gộp thành ${keep!.name}`}</button>
        </div>
      )}
    </div>
  );
}
