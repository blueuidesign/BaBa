// Thiết kế LX00–LX10: xem đầy đủ từng loại bản ghi ở Lịch sử bản ghi (Tùng 21/12/2026 10:43).
// Dữ liệu mẫu lấy từ bản ghi thật của Phan Văn Hớn 16–19/12 (chỉ đổi khi cần minh họa trường hợp hiếm, có ghi chú).
import type { ReactNode } from 'react';
import { Bottle, Header, Icon } from '../src/components/ui';

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
const brand = 'var(--ink-brand)';

function Row({ l, v, strong, color, sub }: { l: ReactNode; v: ReactNode; strong?: boolean; color?: string; sub?: ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <div className="row between" style={{ gap: 12, alignItems: 'baseline' }}>
        <span className={strong ? 'strong' : 'small'} style={{ color: strong ? undefined : 'var(--ink-muted)' }}>{l}</span>
        <span className={`num ${strong ? 'strong' : 'small strong'}`} style={{ color, textAlign: 'right' }}>{v}</span>
      </div>
      {sub && <span className="xs muted">{sub}</span>}
    </div>
  );
}
function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card" style={{ gap: 10 }}>
      {title && <div className="row between"><span className="h2">{title}</span>{right}</div>}
      {children}
    </section>
  );
}
function Pill({ t, k = 'ok' }: { t: string; k?: 'ok' | 'warn' | 'danger' | 'muted' }) {
  const c = { ok: ['var(--ok-bg)', 'var(--ok)'], warn: ['var(--warn-bg)', 'var(--warn)'], danger: ['var(--danger-bg)', 'var(--danger)'], muted: ['var(--bg-200)', 'var(--ink-muted)'] }[k];
  return <span className="xs strong" style={{ background: c[0], color: c[1], padding: '3px 8px', borderRadius: 99, whiteSpace: 'nowrap' }}>{t}</span>;
}
function Who({ by, at, date, extra }: { by: string; at: string; date: string; extra?: ReactNode }) {
  return (
    <Card title="Ghi chép">
      <Row l="Người ghi" v={by} />
      <Row l="Ghi lúc" v={at} />
      <Row l="Tính vào ngày" v={date} />
      {extra}
    </Card>
  );
}
function Changes({ items }: { items: { at: string; by: string; text: string; reason?: string; link?: string }[] }) {
  return (
    <Card title="Lịch sử thay đổi">
      {items.map((x, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '14px 1fr', gap: 10 }}>
          <span style={{ width: 10, height: 10, borderRadius: 99, marginTop: 5, background: i === items.length - 1 ? 'var(--brand)' : 'var(--border-strong)' }} />
          <span style={{ display: 'grid', gap: 2 }}>
            <span className="small"><b>{x.at}</b> · {x.by} · {x.text}</span>
            {x.reason && <span className="xs muted">Lý do: "{x.reason}"</span>}
            {x.link && <span className="xs strong" style={{ color: brand }}>{x.link} ›</span>}
          </span>
        </div>
      ))}
    </Card>
  );
}
function Bar({ children }: { children: ReactNode }) {
  return <div className="bar no-nav"><div className="row" style={{ gap: 8 }}>{children}</div></div>;
}
const Btn = ({ t, kind = '', flex = 1 }: { t: string; kind?: string; flex?: number }) => <button className={`btn ${kind}`} style={{ flex }}>{t}</button>;
function Photo({ label, h = 96 }: { label: string; h?: number }) {
  return (
    <div style={{ position: 'relative', height: h, borderRadius: 12, background: 'linear-gradient(135deg,#d9d4c7,#b9b2a3)', display: 'flex', alignItems: 'flex-end', padding: 8, boxSizing: 'border-box' }}>
      <span className="xs strong" style={{ color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.4)' }}>{label}</span>
      <span style={{ position: 'absolute', right: 6, top: 6, width: 26, height: 26, borderRadius: 8, background: 'rgba(0,0,0,.35)', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="expand" size={14} sw={2} /></span>
    </div>
  );
}
const Screen = ({ title, sub, children, bar }: { title: string; sub: string; children: ReactNode; bar?: ReactNode }) => (
  <div className="screen">
    <Header title={title} sub={sub} back="/lich-su" />
    <main className={`main no-nav ${bar ? 'with-bar' : ''}`}>{children}</main>
    {bar}
  </div>
);

/* ===== LX00 · Danh sách: Ghi đầu ngày, Chụp ảnh cơ sở gộp theo ngày như thẻ Hôm nay ===== */
function ListRow({ icon, title, detail, meta, amount, warn, dim }: { icon: string; title: string; detail?: string; meta: string; amount?: string; warn?: string; dim?: boolean }) {
  return (
    <div className="list-row" style={{ alignItems: 'flex-start', opacity: dim ? 0.6 : 1 }}>
      <span className="ico-box"><Icon name={icon} size={20} sw={2} /></span>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span className="row between" style={{ gap: 8 }}><span className="strong">{title}</span>{amount && <strong className="num small">{amount}</strong>}</span>
        {detail && <span className="small muted">{detail}</span>}
        <span className="xs muted">{meta}{warn && <strong style={{ color: 'var(--warn)' }}> · {warn}</strong>}</span>
      </span>
      <Icon name="chev" size={18} />
    </div>
  );
}
function LX00() {
  const chips = ['Tất cả', 'Đơn', 'Sửa, hủy đơn', 'Chi phí', 'Nhập hàng', 'Hủy hàng', 'Kiểm kho', 'Đầu ngày', 'Ảnh', 'Nước đường', 'Cuối ngày', 'Giao tiền', 'Chuyển kho', 'Bếp', 'Đã sửa, hủy'];
  return (
    <div className="screen">
      <Header title="Lịch sử" back="/tai-khoan" sub="Mọi bản ghi của Phan Văn Hớn" />
      <main className="main no-nav">
        <div className="chips" style={{ flexWrap: 'nowrap', overflow: 'hidden' }}>{chips.map((c, i) => <button key={c} className={`chip ${i === 0 ? 'on' : ''}`}>{c}</button>)}</div>
        <section className="card tight">
          <div className="h2" style={{ padding: '12px 0 2px' }}>Thứ Sáu 19/12</div>
          <ListRow icon="check" title="Ghi cuối ngày" detail="Đếm tiền mặt 327.000 đ · ghi bù" meta="21/12 05:56 · Loan" />
          <ListRow icon="cart" title="Đơn số 8 · A Kiệt" detail="10 chai · giảm 50.000 đ" amount="168.000 đ" meta="09:05 · Loan" />
          <ListRow icon="spark" title="Chụp ảnh cơ sở" detail="Quầy (1 ảnh) · thiếu bảng hiệu" meta="09:06 · Loan" warn="chưa đủ" />
          <ListRow icon="user" title="Ghi đầu ngày" detail="Chấm công 09:02 (trễ) · két đầu ca 200.000 đ" meta="09:02 · Loan" warn="chờ chủ duyệt công" />
        </section>
        <section className="card tight">
          <div className="h2" style={{ padding: '12px 0 2px' }}>Thứ Năm 18/12</div>
          <ListRow icon="check" title="Ghi cuối ngày" detail="Đếm tiền mặt 196.000 đ" meta="22:02 · Loan" />
          <ListRow icon="coin" title="Bàn giao tiền" detail="Đưa chủ 244.000 đ · chủ đưa lại 200.000 đ" amount="44.000 đ" meta="19:24 · Loan" />
          <ListRow icon="user" title="Chấm công cuối ngày" detail="Chấm ra 11:51 · 2 ảnh dọn quầy" meta="11:51 · Loan" />
          <ListRow icon="coin" title="Chi phí · Dây gai buộc card" detail="Không lấy từ két" amount="60.000 đ" meta="10:14 · Khánh Hà" />
          <ListRow icon="blender" title="Nước đường · Syrup ngọt lành" detail="700 ml nấu ra" meta="09:33 · Loan" />
          <ListRow icon="spark" title="Chụp ảnh cơ sở" detail="Quầy · bảng hiệu (2 ảnh)" meta="07:17 · Loan" warn="trễ" />
          <ListRow icon="user" title="Ghi đầu ngày" detail="Chấm công 06:16 (trễ) · két đầu ca 200.000 đ" meta="06:16 · Loan" />
        </section>
        <p className="xs muted" style={{ textAlign: 'center' }}>Ghi đầu ngày, Chụp ảnh cơ sở, Chấm công cuối ngày gom thành một dòng mỗi ngày, như thẻ Hôm nay.</p>
      </main>
    </div>
  );
}

/* ===== LX01 · Ghi đầu ngày (Loan 19/12: chấm 09:02, có lý do; két 200.000, ước lượng 196.000) ===== */
function LX01() {
  return (
    <Screen title="Ghi đầu ngày" sub="Phan Văn Hớn · Thứ Sáu 19/12 · Loan">
      <Card title="1 · Chấm công vào" right={<Pill t="Trễ 52 phút" k="danger" />}>
        <div className="row between" style={{ alignItems: 'baseline' }}>
          <span className="num" style={{ fontSize: 34, fontWeight: 700, lineHeight: '40px', color: 'var(--danger)' }}>09:02</span>
          <span className="small muted">hạn 06:10</span>
        </div>
        <Row l="Lý do chấm muộn" v="" sub={<span className="small" style={{ color: 'var(--ink)' }}>"Làm đơn chị Yến 5h30 xong quên chấm công"</span>} />
        <Row l="Cách tính theo luật" v="Chờ chủ duyệt" color="var(--warn)" sub="Chấm sau 07:00 nên app chưa tính công, chờ chủ duyệt ở Bảng công." />
        <Row l="Công đang tính" v="0 giờ · chưa duyệt" />
        <span className="small strong" style={{ color: brand }}>Mở Bảng công để duyệt ›</span>
      </Card>
      <Card title="2 · Tiền có sẵn trong két" right={<Pill t="Thừa 4.000 đ" k="warn" />}>
        <Row l="Số đếm được" v={vnd(200000)} strong />
        <Row l="Ước lượng lúc ghi" v={vnd(196000)} sub="Số app gợi ý trên màn lúc Loan đếm két." />
        <Row l="Chênh" v="+ 4.000 đ" color="var(--warn)" />
        <Row l="Ghi lúc" v="09:02 · Loan" />
        <span className="small strong" style={{ color: brand }}>Mở chi tiết tiền đầu ngày để sửa ›</span>
      </Card>
      <Card title="Cùng ngày">
        <div className="list-row" style={{ minHeight: 0 }}><span className="grow small">Chụp ảnh cơ sở · 1 ảnh, thiếu bảng hiệu</span><Icon name="chev" size={18} /></div>
                <div className="list-row" style={{ minHeight: 0 }}><span className="grow small">Ghi cuối ngày · ghi bù 21/12 05:56</span><Icon name="chev" size={18} /></div>
      </Card>
    </Screen>
  );
}

/* ===== LX02 · Chấm công cuối ngày (Loan 18/12: chấm ra 11:51, 2 ảnh) ===== */
function LX02() {
  return (
    <Screen title="Chấm công cuối ngày" sub="Phan Văn Hớn · Thứ Năm 18/12 · Loan">
      <Card title="Chấm ra" right={<Pill t="Sau 11:30 · chủ xem lại" k="warn" />}>
        <div className="row between" style={{ alignItems: 'baseline' }}>
          <span className="num" style={{ fontSize: 34, fontWeight: 700, lineHeight: '40px' }}>11:51</span>
          <span className="small muted">kết thúc ca 11:00</span>
        </div>
        <Row l="Chấm vào" v="06:16 · trễ" color="var(--danger)" />
        <Row l="Công tính" v="06:00 – 11:00 · 5 giờ" />
        <Row l="Tiền trừ chấm muộn" v={vnd(30000)} color="var(--danger)" />
        <Row l="Lương tạm tính" v={vnd(120000)} sub="5 giờ × 30.000 đ − 30.000 đ trừ" />
      </Card>
      <Card title="Ảnh dọn quầy · 2 ảnh">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Photo label="11:51 · Loan" h={130} /><Photo label="11:51 · Loan" h={130} />
        </div>
        <span className="xs muted">Bấm ảnh để xem toàn màn hình. Ảnh giữ 45 ngày.</span>
      </Card>
      <Changes items={[
        { at: '18/12 06:16', by: 'Loan', text: 'chấm vào, trễ', reason: 'Quên chấm công app' },
        { at: '18/12 11:51', by: 'Loan', text: 'chấm ra, 2 ảnh' }
      ]} />
      <section className="card tight"><div className="list-row" style={{ color: brand }}><span className="grow strong">Mở Bảng công để sửa giờ công</span><Icon name="chev" size={18} /></div></section>
    </Screen>
  );
}

/* ===== LX03 · Đơn (đơn số 8, 19/12, A Kiệt) ===== */
const ORDER = [
  { p: 'Mầm Sáng Hồng Hào', c: '#d4707a', u: 20000, cost: 9781 },
  { p: 'Mầm Vàng Thơm Ngon', c: '#e2b23c', u: 17000, cost: 8998 },
  { p: 'Mầm Lành Trí Tuệ', c: '#a5835a', u: 25000, cost: 10165 },
  { p: 'Mầm Sữa Cacao', c: '#6b4a3a', u: 30000, cost: 7484 },
  { p: 'Mầm Đen Khoẻ Mạnh', c: '#3d3a38', u: 17000, cost: 7450 }
];
function LX03() {
  const sub = ORDER.reduce((s, x) => s + x.u * 2, 0);
  const cost = ORDER.reduce((s, x) => s + x.cost * 2, 0);
  return (
    <Screen title="Đơn số 8" sub="Phan Văn Hớn · Thứ Sáu 19/12 · 09:05" bar={<Bar><Btn t="Hủy đơn" kind="secondary" /><Btn t="Sửa đơn" /></Bar>}>
      <Card right={<Pill t="Còn hiệu lực" />} title="Tóm tắt">
        <Row l="Tổng tiền" v={vnd(168000)} strong />
        <Row l="Nhận tiền" v="Chưa đánh dấu" color="var(--warn)" sub="Chưa chọn tiền mặt hay chuyển khoản. Đơn này chưa tính vào tiền mặt trong két." />
        <Row l="Khách" v="A Kiệt" />
        <Row l="Ghi chú" v="—" />
      </Card>
      <Card title="Món · 10 chai">
        {ORDER.map((x) => (
          <div key={x.p} className="row" style={{ gap: 10 }}>
            <Bottle color={x.c} size={28} />
            <span className="grow" style={{ display: 'grid' }}>
              <span className="small strong">{x.p}</span>
              <span className="xs muted">2 chai × {vnd(x.u)} · đường thường</span>
            </span>
            <span className="small strong num">{vnd(x.u * 2)}</span>
          </div>
        ))}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, display: 'grid', gap: 6 }}>
          <Row l="Cộng tiền món" v={vnd(sub)} />
          <Row l="Giảm giá đơn" v={`− ${vnd(50000)}`} sub="Không ghi lý do giảm." />
          <Row l="Khách trả" v={vnd(168000)} strong />
        </div>
      </Card>
      <Card title="Giá vốn, lãi gộp (chủ xem)">
        <Row l="Giá vốn lúc bán" v={vnd(cost)} sub="Theo công thức và giá nguyên liệu của từng dòng lúc bán." />
        <Row l="Lãi gộp" v={vnd(168000 - cost)} color={brand} />
      </Card>
      <Who by="Loan" at="19/12 09:05 · sửa lúc 09:38" date="Thứ Sáu 19/12" />
      <Changes items={[
        { at: '19/12 09:05', by: 'Loan', text: 'ghi đơn (số 6)' },
        { at: '19/12 09:38', by: 'Loan', text: 'sửa đơn: hủy bản cũ (đơn số 6), ghi bản mới là đơn này', reason: 'Sửa đơn', link: 'Xem bản trước khi sửa' }
      ]} />
    </Screen>
  );
}

/* ===== LX04 · Chi phí (Dây gai buộc card 18/12, Không lấy từ két) ===== */
function LX04() {
  return (
    <Screen title="Chi phí" sub="Phan Văn Hớn · Thứ Năm 18/12 · 10:14" bar={<Bar><Btn t="Hủy khoản chi" kind="secondary" /><Btn t="Sửa" /></Bar>}>
      <Card title="Khoản chi" right={<Pill t="Còn hiệu lực" />}>
        <Row l="Tên khoản" v="Dây gai buộc card" strong />
        <Row l="Số tiền" v={vnd(60000)} strong />
        <Row l="Loại chi" v="Nhập hàng" />
        <Row l="Số lượng, đơn giá" v="—" sub="Khoản này không cộng kho." />
        <Row l="Kỳ áp dụng" v="18/12" />
        <Row l="Ghi chú" v="—" />
      </Card>
      <Card title="Tiền">
        <Row l="Nguồn tiền" v="Không lấy từ két" />
        <Row l="Tính vào két ca" v="Không" sub="Ghi lúc 10:14, trước giờ chấm ra 11:51, nhưng không lấy từ két nên không trừ két." />
      </Card>
      <Who by="Khánh Hà" at="18/12 10:14" date="Thứ Năm 18/12" />
    </Screen>
  );
}

/* ===== LX05 · Nhập hàng (Loan 12/12, Bắp Mỹ hạt 1.100 g) ===== */
function LX05() {
  return (
    <Screen title="Phiếu nhập hàng" sub="Phan Văn Hớn · Thứ Sáu 12/12 · 09:36" bar={<Bar><Btn t="Hủy phiếu" kind="secondary" /><Btn t="Sửa phiếu" /></Bar>}>
      <Card title="Tóm tắt" right={<Pill t="Còn hiệu lực" />}>
        <Row l="Tổng tiền" v={vnd(40000)} strong />
        <Row l="Nhà cung cấp" v="—" />
        <Row l="Nhập vào kho" v="Khô (hàng gốc)" />
        <Row l="Nguồn tiền" v="Như trước 14/12" sub="Phiếu ghi trước khi có ô Nguồn tiền, tính như cách cũ." />
      </Card>
      <Card title="Hàng nhập · 1 dòng">
        <div style={{ display: 'grid', gap: 2 }}>
          <div className="row between"><span className="small strong">Bắp Mỹ hạt</span><span className="small strong num">{vnd(40000)}</span></div>
          <span className="xs muted">1.100 g · 36.364 đ/kg</span>
        </div>
      </Card>
      <Card title="Kho">
        <Row l="Bắp Mỹ hạt" v="+ 1.100 g" color={brand} sub="Sổ kho cộng lúc lưu phiếu." />
        <Row l="Khoản chi đi kèm" v="Nhập hàng · 40.000 đ" />
      </Card>
      <Who by="Loan" at="12/12 09:36" date="Thứ Sáu 12/12" />
    </Screen>
  );
}

/* ===== LX06 · Hủy hàng hỏng (PVH 05/12 ghi lại, 84 g) ===== */
function LX06() {
  return (
    <Screen title="Hủy hàng hỏng" sub="Phan Văn Hớn · Thứ Sáu 05/12" bar={<Bar><Btn t="Hoàn tác phiếu" kind="secondary" /></Bar>}>
      <Card title="Tóm tắt" right={<Pill t="Còn hiệu lực" />}>
        <Row l="Tiền hàng hủy" v={vnd(15120)} strong />
        <Row l="Lý do" v="Khác" />
        <Row l="Ghi chú" v="" sub={<span className="small" style={{ color: 'var(--ink)' }}>"Ghi lại phiếu 05/12 (84.000 g gõ nhầm), Tùng chốt 84 g"</span>} />
      </Card>
      <Card title="Hàng hủy · 1 dòng">
        <div style={{ display: 'grid', gap: 2 }}>
          <div className="row between"><span className="small strong">Hạt điều (khô)</span><span className="small strong num">{vnd(15120)}</span></div>
          <span className="xs muted">84 g · 180.000 đ/kg · trừ kho Khô</span>
        </div>
      </Card>
      <Card title="Người liên quan">
        <Row l="Người hủy" v="mr.tungvx" />
        <Row l="Người phụ trách" v="Nhân viên" />
      </Card>
      <Who by="mr.tungvx" at="10/12 08:38" date="Thứ Sáu 05/12" extra={<span className="xs muted">Ghi bù cho ngày 05/12.</span>} />
      <p className="xs muted" style={{ textAlign: 'center' }}>Tên mặt hàng và đơn giá trong mẫu là minh họa; app đọc dòng thật của phiếu.</p>
    </Screen>
  );
}

/* ===== LX07 · Kiểm kho ===== */
function LX07() {
  const L = [
    { n: 'Ly giấy 360 ml', u: 'cái', book: 182, act: 170, why: 'Hư hỏng' },
    { n: 'Nắp chai', u: 'cái', book: 64, act: 64 },
    { n: 'Card trắng', u: 'cái', book: 120, act: 131, why: 'Đếm sai lần trước' },
    { n: 'Chai 330 ml', u: 'cái', book: 45, act: 41, why: 'Không rõ' }
  ];
  return (
    <Screen title="Phiếu kiểm kho" sub="Gò Dầu · Thứ Hai 15/12 · 15:20">
      <Card title="Tóm tắt" right={<Pill t="Kiểm thường" k="muted" />}>
        <Row l="Số mặt hàng đếm" v="4" />
        <Row l="Lệch" v="3 mặt hàng" color="var(--warn)" />
        <Row l="Tiền lệch (theo giá chuẩn)" v="− 18.400 đ" color="var(--danger)" />
        <Row l="Lý do chung" v="Kiểm vật tư cuối tháng" />
      </Card>
      <Card title="Từng mặt hàng">
        <div className="row xs muted" style={{ gap: 8 }}><span className="grow">Mặt hàng</span><span style={{ width: 46, textAlign: 'right' }}>Sổ</span><span style={{ width: 46, textAlign: 'right' }}>Đếm</span><span style={{ width: 46, textAlign: 'right' }}>Lệch</span></div>
        {L.map((x) => {
          const d = x.act - x.book;
          return (
            <div key={x.n} style={{ display: 'grid', gap: 2, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <div className="row small" style={{ gap: 8 }}>
                <span className="grow strong">{x.n}</span>
                <span className="num" style={{ width: 46, textAlign: 'right' }}>{x.book}</span>
                <span className="num" style={{ width: 46, textAlign: 'right' }}>{x.act}</span>
                <span className="num strong" style={{ width: 46, textAlign: 'right', color: d < 0 ? 'var(--danger)' : d > 0 ? 'var(--info)' : 'var(--ink-muted)' }}>{d > 0 ? `+${d}` : d || '0'}</span>
              </div>
              {x.why && <span className="xs muted">Lý do: {x.why}</span>}
            </div>
          );
        })}
      </Card>
      <Who by="Khánh Hà" at="15/12 15:20" date="Thứ Hai 15/12" />
      <p className="xs muted" style={{ textAlign: 'center' }}>Số trong mẫu là minh họa (phiếu thật gần nhất của PVH là phiếu đặt lại tồn). Phiếu đặt lại tồn ghi nhãn "Đặt lại tồn", không tính lệch.</p>
    </Screen>
  );
}

/* ===== LX08 · Nước đường (Loan 18/12, 700 ml, 0,56 mẻ) ===== */
function LX08() {
  return (
    <Screen title="Nấu nước đường" sub="Phan Văn Hớn · Thứ Năm 18/12 · 09:33" bar={<Bar><Btn t="Hoàn tác" kind="secondary" /></Bar>}>
      <Card title="Tóm tắt" right={<Pill t="Còn hiệu lực" />}>
        <Row l="Nấu ra" v="700 ml" strong />
        <Row l="Công thức" v="Syrup ngọt lành" sub="1 mẻ: 800 g đường thốt nốt + 5 g hoa nhài → 1.250 ml. Lần này = 0,56 mẻ." />
      </Card>
      <Card title="Kho">
        <Row l="Đường thốt nốt" v="− 448 g" color="var(--danger)" />
        <Row l="Hoa nhài" v="− 2,8 g" color="var(--danger)" />
        <Row l="Nước đường" v="+ 700 ml" color={brand} />
      </Card>
      <Who by="Loan" at="18/12 09:33" date="Thứ Năm 18/12" />
    </Screen>
  );
}

/* ===== LX09 · Bếp: mẻ nấu ===== */
function LX09() {
  return (
    <Screen title="Mẻ nấu · Đậu đỏ" sub="Bếp chính 01 · Thứ Ba 16/12 · 14:05" bar={<Bar><Btn t="Hoàn tác mẻ" kind="secondary" /></Bar>}>
      <Card title="Tóm tắt" right={<Pill t="Xong" />}>
        <Row l="Lấy từ" v="Đậu đỏ (đã ngâm) · 1.000 g" />
        <Row l="Cân sau khi nấu" v="1.600 g" strong />
        <Row l="Tỷ lệ thật" v="1,60" sub="Tỷ lệ đang dùng để tính: 1,6" />
        <Row l="Hạn bán" v="18/12" />
        <Row l="Kế hoạch" v="Kế hoạch giao 16/12 ›" color={brand} />
      </Card>
      <Card title="Kho bếp">
        <Row l="Đậu đỏ (đã ngâm)" v="− 1.000 g" color="var(--danger)" sub="Trừ lúc bắt đầu nấu, 13:20" />
        <Row l="Đậu đỏ (đã nấu)" v="+ 1.600 g" color={brand} sub="Cộng lúc ghi xong, 14:05" />
      </Card>
      <Who by="Khánh Hà" at="16/12 13:20 · xong 14:05" date="Thứ Ba 16/12" />
      <p className="xs muted" style={{ textAlign: 'center' }}>Số trong mẫu là minh họa. Mẻ ngâm, luộc, rã đông dùng cùng khung.</p>
    </Screen>
  );
}

/* ===== LX10 · Bản đã hủy (ví dụ đơn số 6) ===== */
function LX10() {
  return (
    <Screen title="Đơn số 6" sub="Phan Văn Hớn · Thứ Sáu 19/12 · 09:05">
      <section className="card" style={{ background: 'var(--warn-bg)', gap: 4 }}>
        <span className="strong" style={{ color: 'var(--warn)' }}>Đơn này đã hủy</span>
        <span className="small">19/12 09:38 · Loan · sửa đơn · "Sửa đơn"</span>
        <span className="small strong" style={{ color: brand }}>Xem bản sau khi sửa: đơn số 8 ›</span>
      </section>
      <Card title="Tóm tắt" right={<Pill t="Đã hủy" k="muted" />}>
        <Row l="Tổng tiền" v={<s>{vnd(168000)}</s>} strong />
        <span className="xs muted">Không tính vào doanh thu. Kho đã cộng lại khi hủy.</span>
      </Card>
      <Card title="Món · 10 chai">
        {ORDER.slice(0, 3).map((x) => (
          <div key={x.p} className="row" style={{ gap: 10, opacity: 0.6 }}>
            <Bottle color={x.c} size={28} />
            <span className="grow small strong">{x.p}</span>
            <span className="small num">2 × {vnd(x.u)}</span>
          </div>
        ))}
        <span className="xs muted">… và 2 món nữa, đủ như đơn còn hiệu lực</span>
      </Card>
      <p className="xs muted" style={{ textAlign: 'center' }}>Bản đã hủy, đã sửa chỉ xem, không có nút sửa, hủy.</p>
    </Screen>
  );
}

export const SCREENS: Record<string, () => ReactNode> = { LX00, LX01, LX02, LX03, LX04, LX05, LX06, LX07, LX08, LX09, LX10 };
