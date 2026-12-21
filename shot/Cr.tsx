// Thiết kế CR01–CR03, HN05: Chấm công cuối ngày bỏ chụp ảnh (Tùng 21/12/2026 11:13).
// Dữ liệu mẫu: Gò Dầu 21/12, Khánh Hà chấm vào 06:12, chấm ra 11:02 (bản ghi thật).
import type { ReactNode } from 'react';
import { Header, Icon } from '../src/components/ui';

const brand = 'var(--ink-brand)';
const Screen = ({ children, sub }: { children: ReactNode; sub: string }) => (
  <div className="screen"><Header title="Chấm công cuối ngày" sub={sub} back="/" /><main className="main no-nav">{children}</main></div>
);

// CR01: trước khi chấm. Bỏ thanh bước và "bước 1/2" vì chỉ còn một việc.
function CR01() {
  return (
    <Screen sub="Gò Dầu · Thứ Hai 21/12">
      <section className="card" style={{ textAlign: 'center', padding: '22px 16px' }}>
        <div className="small muted">Bây giờ</div>
        <div className="num" style={{ fontSize: 56, fontWeight: 700, lineHeight: '62px' }}>11:02</div>
        <div className="small strong" style={{ color: brand, marginTop: 6 }}>Còn 28 phút tới hạn 11:30</div>
      </section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="row between"><span>Chấm vào</span><span className="strong num">06:12</span></div>
        <div className="row between"><span>Giờ công hôm nay</span><span className="strong">5 giờ</span></div>
        <span className="xs muted">Công tính từ 06:00 tới 11:00. Chấm ra trước 11:00 thì tính tới giờ chấm ra, chờ chủ duyệt (chủ chọn trừ 30.000 đ hay không). Chấm ra sau 11:30 hoặc không chấm ra thì ngày này chờ chủ duyệt mới tính công.</span>
      </section>
      <button className="btn lg block">Chấm ra 11:02</button>
      <span className="xs muted" style={{ textAlign: 'center' }}>Bấm là xong, không cần chụp ảnh.</span>
    </Screen>
  );
}

function Done({ next }: { next: 'report' | 'end' }) {
  return (
    <Screen sub="Gò Dầu · Thứ Hai 21/12">
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className="ico-box" style={{ background: 'var(--brand)', color: '#fff', fontWeight: 700 }}>✓</span>
          <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="strong" style={{ color: brand }}>Đã chấm công cuối ngày</span>
            <span className="small muted">Chấm ra 11:02 · đúng giờ</span>
          </span>
        </div>
        <div className="row between" style={{ marginTop: 4 }}><span>Chấm vào</span><span className="strong num">06:12</span></div>
        <div className="row between"><span>Giờ công hôm nay</span><span className="strong">5 giờ</span></div>
      </section>
      {next === 'report' ? (
        <>
          <section className="card"><span className="strong">Việc tiếp theo: gửi báo cáo cho chủ</span>
            <span className="small muted" style={{ display: 'block', marginTop: 4 }}>Mở báo cáo, bấm Sao chép rồi dán gửi chủ. Sau đó bàn giao tiền.</span></section>
          <button className="btn lg block">Gửi báo cáo</button>
        </>
      ) : (
        <>
          <section className="card"><span className="strong">Việc tiếp theo: ghi cuối ngày</span>
            <span className="small muted" style={{ display: 'block', marginTop: 4 }}>Hôm nay chưa ghi cuối ngày. Nhớ ghi trước 14:00.</span></section>
          <button className="btn lg block">Ghi cuối ngày</button>
        </>
      )}
      <button className="btn secondary block">Về trang chủ</button>
    </Screen>
  );
}
const CR02 = () => <Done next="report" />;
const CR03 = () => <Done next="end" />;

type St = { t: string; sub: string; s: 'done' | 'now' | 'todo'; btn?: string; chev?: boolean };
function HomeCard({ rows }: { rows: St[] }) {
  return (
    <div className="screen"><Header title="Trang chủ" sub="Gò Dầu" /><main className="main no-nav">
      <section className="card tight">
        <div style={{ display: 'flex', alignItems: 'center', padding: '12px 0 2px' }}>
          <div className="h2 grow">Hôm nay</div>
          <span className="small strong" style={{ color: brand, display: 'flex', alignItems: 'center', gap: 2 }}>Xem quy trình<Icon name="chev" size={16} /></span>
        </div>
        {rows.map((x, i) => (
          <div key={x.t} className="list-row" style={{ opacity: x.s === 'todo' ? 0.55 : 1 }}>
            <span className="ico-box" style={{ fontWeight: 700, fontSize: 14, ...(x.s === 'done' ? { background: 'var(--brand)', color: '#fff' } : {}) }}>{x.s === 'done' ? '✓' : i + 1}</span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="strong">{x.t}</span>
              <span className="small muted">{x.sub}</span>
            </span>
            {x.btn && <span className="btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, whiteSpace: 'nowrap' }}>{x.btn}</span>}
            {x.chev && <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />}
          </div>
        ))}
      </section>
    </main></div>
  );
}
const base: St[] = [
  { t: 'Ghi đầu ngày', sub: 'Đã chấm công 06:12 · két 200.000 đ', s: 'done', chev: false },
  { t: 'Chụp ảnh cơ sở', sub: 'Đã có ảnh quầy, bảng hiệu', s: 'done', chev: true },
  { t: 'Ghi cuối ngày', sub: 'Đã ghi lúc 10:41 · bấm để xem lại', s: 'done', chev: true },
];
// HN05a: tới giờ chấm ra, nút "Chấm ra"
const HN05a = () => <HomeCard rows={[...base,
  { t: 'Chấm công cuối ngày', sub: 'Kết thúc ca 11:00, chấm ra sau giờ này. Chấm sớm thì chờ chủ duyệt', s: 'now', btn: 'Chấm ra' },
  { t: 'Gửi báo cáo', sub: 'Có sau khi chấm công cuối ngày', s: 'todo' },
  { t: 'Bàn giao tiền', sub: 'Sau khi gửi báo cáo', s: 'todo' }]} />;
// HN05b: bấm Chấm ra là xong ngay; không còn "Thêm ảnh", "Còn thiếu ảnh"
const HN05b = () => <HomeCard rows={[...base,
  { t: 'Chấm công cuối ngày', sub: 'Đã chấm ra 11:02', s: 'done' },
  { t: 'Gửi báo cáo', sub: 'Mở báo cáo, bấm Sao chép rồi dán gửi chủ', s: 'now', btn: 'Sao chép báo cáo' },
  { t: 'Bàn giao tiền', sub: 'Sau khi gửi báo cáo', s: 'todo' }]} />;

export const SCREENS: Record<string, () => JSX.Element> = { CR01, CR02, CR03, HN05a, HN05b };
