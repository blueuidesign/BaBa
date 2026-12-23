import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { Empty, Header, Loading } from '../components/ui';
import { fetchOrgSettings } from '../lib/settings';

const hm = (t: string) => (t || '').slice(0, 5);
type Rule = { at: string; what: string; staff: boolean; owner: boolean };

/**
 * Bảng thông báo: ai nhận gì, lúc nào (thiết kế BK18). Chỉ để xem. Luật nằm ở database (migration 0092, 0115, 0095, 0098, 0099, 0104);
 * giờ nhắc lấy từ Thiết lập (org_attendance_settings) nên đổi giờ ở Thiết lập thì bảng đổi theo.
 */
export default function NotifyRules() {
  const { outlet } = useApp();
  const { data, loading, error } = useLoad((oid) => fetchOrgSettings(oid), []);
  if (!outlet) return null;
  const a = data?.attendance;
  const rules: Rule[] = a ? [
    { at: hm(a.checkin_deadline), what: 'Chưa ai chấm công đầu ngày', staff: true, owner: true },
    { at: 'Ngay', what: 'Chấm vào trễ', staff: false, owner: true },
    { at: a.photo_until ? hm(a.photo_until) : '08:00', what: 'Chưa chụp ảnh cơ sở, hoặc chụp trễ', staff: false, owner: true },
    { at: 'Ngay', what: 'Chấm vào quá sớm, quá muộn, chấm ra sau hạn (chờ duyệt)', staff: false, owner: true },
    { at: 'Ngay', what: 'Két đầu ngày không đủ', staff: false, owner: true },
    { at: 'Ngay', what: 'Bếp gửi phiếu giao', staff: true, owner: true },
    { at: 'Ngay', what: 'Chi nhánh cân lại khác bếp', staff: false, owner: true },
    { at: hm(a.checkout_deadline), what: 'Chưa chấm công cuối ngày', staff: true, owner: false },
    { at: hm(a.day_end_deadline), what: 'Chưa ghi cuối ngày', staff: true, owner: false },
    { at: hm(a.owner_alert_time), what: 'Vẫn chưa ghi cuối ngày', staff: true, owner: true },
    { at: 'Ngay', what: 'Đã ghi cuối ngày, kèm tóm tắt', staff: false, owner: true },
    { at: 'Ngay', what: 'Nhân viên báo giao tiền', staff: false, owner: true },
    { at: 'Ngay', what: 'Nhân viên ghi bù khoản chi trước khi đếm két, hoặc cần trả lại tiền bù dư', staff: false, owner: true },
    { at: 'Ngay', what: 'Chủ đã nhận đủ, hoặc ghi thiếu', staff: true, owner: false },
    { at: 'Ngay', what: 'Đổi đã nhận thành chưa nhận', staff: true, owner: true },
    { at: 'Ngay', what: 'Chủ cho ghi lại cuối ngày', staff: true, owner: false },
    { at: 'Ngay', what: 'Chi nhánh trả hàng về bếp', staff: false, owner: true }
  ] : [];
  const extra: Rule[] = [
    { at: 'Ngay', what: 'Bán khi sổ báo hết, hoặc bán trước khi nhận hàng', staff: false, owner: true },
    { at: 'Ngay', what: 'Nguyên liệu lệch vượt mức lúc cân cuối ngày', staff: false, owner: true },
    { at: 'Ngay', what: 'Bếp nhắc nhận hàng, bếp hủy phiếu', staff: true, owner: true },
    { at: 'Ngay', what: 'Chủ sửa giờ công (chỉ người được sửa)', staff: true, owner: false },
    { at: 'Ngay', what: 'Chi nhánh đã nhận phiếu (báo bếp)', staff: true, owner: true },
    { at: 'Hẹn', what: 'Lịch nhắc theo thứ (việc có giờ), gửi người đã chấm công', staff: true, owner: false }
  ];
  const dot = (on: boolean) => <span style={{ color: on ? 'var(--ink-brand)' : 'transparent', fontSize: 14 }}>●</span>;
  const table = (rows: Rule[]) => (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
      <thead><tr className="muted"><th style={{ textAlign: 'left', fontWeight: 600, width: 52 }}>Lúc</th><th style={{ textAlign: 'left', fontWeight: 600 }}>Việc</th><th style={{ fontWeight: 600, width: 36 }}>NV</th><th style={{ fontWeight: 600, width: 36 }}>Chủ</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.what} style={{ borderTop: '1px solid var(--border)' }}>
          <td className="num" style={{ padding: '7px 0', fontWeight: r.at === 'Ngay' ? 400 : 700 }}>{r.at}</td><td>{r.what}</td>
          <td style={{ textAlign: 'center' }}>{dot(r.staff)}</td><td style={{ textAlign: 'center' }}>{dot(r.owner)}</td>
        </tr>
      ))}</tbody>
    </table>
  );
  return (
    <div className="screen">
      <Header title="Thông báo" sub="Thiết lập · ai nhận gì, lúc nào" back="/thiet-lap" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được thiết lập" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : (
          <>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Giữa chủ và nhân viên</div>
              {table(rules)}
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>NV là nhân viên đang trong ca của cơ sở đó. Ngày không ai chấm công đầu ngày là ngày nghỉ bán: chỉ có dòng {hm(a?.checkin_deadline || '')}, các dòng sau không gửi. Giờ nhắc đổi ở Thiết lập, mục Chấm công.</span>
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Thông báo khác app đang gửi</div>
              {table(extra)}
            </section>
            <section className="card tight">
              <div className="strong" style={{ padding: '10px 0 2px' }}>Đã tắt</div>
              <div className="list-row"><span className="grow small">Nhắc đặt hàng 06:00</span><span className="xs muted">tắt · đưa vào sau</span></div>
              <div className="list-row"><span className="grow small">Nhắc đối chiếu 21:00</span><span className="xs muted">tắt · thay bằng {hm(a?.day_end_deadline || '')} và {hm(a?.owner_alert_time || '')}</span></div>
              <div className="list-row"><span className="grow small">Nhắc chủ khi chưa bấm nhận tiền</span><span className="xs muted">chưa cần</span></div>
              <span className="xs muted" style={{ display: 'block', padding: '4px 0 10px' }}>Tùng chốt 08/12 15:56: tắt luôn hai nhắc việc cũ.</span>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
