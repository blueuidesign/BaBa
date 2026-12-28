import { useFlowOn } from '../components/FlowBits';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MODELS, kitchenOf, useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { readQueue } from '../lib/queue';
import { Header, Icon, Nav } from '../components/ui';
import PushCard from '../components/PushCard';

function Item({ icon, title, sub, to, right }: { icon: string; title: string; sub?: string; to: string; right?: React.ReactNode }) {
  return (
    <Link to={to} className="list-row">
      <span className="ico-box">
        <Icon name={icon} size={20} />
      </span>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
        <span className="strong">{title}</span>
        {sub && <span className="small muted">{sub}</span>}
      </span>
      {right ?? <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />}
    </Link>
  );
}

const ROLE: Record<string, string> = { owner: 'Chủ cơ sở', staff: 'Nhân viên', admin: 'Admin BaBa' };
/** Vai trò ở cơ sở đang chọn (Tùng 09/12 17:31: theo cơ sở đang chọn, không theo quyền admin) */
const roleAt = (o: { role: string; model: string }) => (o.model === 'KITCHEN' ? (o.role === 'staff' ? 'Nhân viên bếp' : o.role === 'owner' ? 'Chủ bếp' : ROLE[o.role]) : ROLE[o.role]);

export default function Account() {
  const flowOn = useFlowOn();
  const { profile, outlet, outlets, isAdmin, canManage, canViewAs, viewAs } = useApp();
  // Nguồn nguyên liệu cài theo bếp: đang ở chi nhánh thì xét bếp cấp hàng cho chi nhánh đó
  const kid = kitchenOf(outlet), kitFlow = useFlowOn(kid), managesKit = outlets.some((o) => o.id === kid && (isAdmin || o.role === 'owner' || o.role === 'admin'));
  const nav = useNavigate();
  const [admins, setAdmins] = useState<string[]>([]);
  const [members, setMembers] = useState<number>(0);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    supabase
      .from('org_memberships')
      .select('role,profiles(email)')
      .eq('role', 'admin')
      .eq('status', 'active')
      .then(({ data }) => setAdmins((data || []).map((r: any) => r.profiles?.email).filter(Boolean)));
    if (outlet)
      supabase
        .from('memberships')
        .select('id', { count: 'exact', head: true })
        .eq('outlet_id', outlet.id)
        .eq('status', 'active')
        .then(({ count }) => setMembers(count || 0));
  }, [outlet]);

  const pending = readQueue().filter((q) => !q.rejected).length;
  const stuck = readQueue().filter((q) => q.rejected && q.outletId === outlet?.id).length;
  async function logout() {
    if (pending > 0 && !confirm) return setConfirm(true);
    localStorage.removeItem('kho-baba-queue');
    localStorage.removeItem('kho-baba-outlet');
    await supabase.auth.signOut();
    nav('/');
  }

  const initial = (profile?.full_name || profile?.email || '?').trim()[0]?.toUpperCase();
  return (
    <div className="screen">
      <Header title="Tài khoản" />
      <main className="main">
        <section className="card" style={{ padding: 20 }}>
          <div className="row" style={{ gap: 14 }}>
            <span className="avatar" style={{ width: 56, height: 56, fontSize: 22, margin: 0 }}>{initial}</span>
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>{profile?.full_name || profile?.email}</span>
              <span className="small muted">{profile?.email}</span>
              <span className="xs muted">{outlet ? roleAt(outlet) : isAdmin ? 'Admin BaBa' : ''}</span>
            </span>
          </div>
        </section>

        {outlet && (
          <section className="card tight">
            <div className="h2" style={{ padding: '12px 0 2px' }}>Cơ sở đang làm việc</div>
            <Item icon={outlet.model === 'M1_cart' ? 'bike' : outlet.model === 'KITCHEN' ? 'blender' : 'cart'} title={outlet.name} sub={`${MODELS[outlet.model] || ''} · ${members} người dùng`} to="/co-so" right={<span className="small strong" style={{ color: 'var(--ink-brand)' }}>Đổi cơ sở</span>} />
          </section>
        )}

        {/* Quản lý: việc làm hằng ngày với hàng hóa và sổ sách. Thiết lập: cài một lần, thỉnh thoảng mới đổi. Chi phí đã có ở thanh dưới. */}
        {outlet && (
          <section className="card tight">
            <div className="h2" style={{ padding: '12px 0 2px' }}>Quản lý</div>
            {outlet.model !== 'KITCHEN' && <Item icon="history" title={canManage ? 'Bảng công' : 'Công của tôi'} sub={canManage ? 'Ngày công, giờ công, các lần trễ; ảnh chấm công' : 'Ngày công và giờ công của bạn'} to="/bang-cong" />}
            <Item icon="chart" title="Báo cáo cuối ngày" sub={canManage ? 'Từng chi nhánh, từng ngày; danh sách theo ngày' : 'Báo cáo các ngày của cơ sở bạn'} to="/bao-cao-ngay" />
            {!canManage && <Item icon="history" title="Báo cáo của tôi" sub="Các ngày bạn đã ghi cuối ngày, theo tháng" to="/bao-cao-cua-toi" />}
            {(outlet.model !== 'KITCHEN' || canManage) && <Item icon="user" title="Khách hàng" sub={canManage ? 'Số điện thoại, ngày sinh; khách chung, gộp khách trùng' : 'Số điện thoại, ngày sinh khách của chi nhánh'} to="/khach-hang" />}
            {/* Tiền mặt một lối vào chung (TM22–TM27, Tùng 11/12 11:13) */}
            {(outlet.model !== 'KITCHEN' || canManage) && <Item icon="coin" title="Tiền mặt" sub={canManage ? 'Két còn, nhận tiền, bàn giao, giao tiền cho chi nhánh, lịch sử' : 'Két còn, giao tiền cho chủ, bàn giao, lịch sử'} to="/tien-mat" />}
            {(outlet.model === 'KITCHEN' || flowOn) && <Item icon="scale" title={outlet.model === 'KITCHEN' ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu'} sub={outlet.model === 'KITCHEN' ? 'Số ly cho từng chi nhánh, ra gam cần giao và cần nấu' : 'Số ly cần có, ra phần phải ngâm và nấu'} to="/bep/ke-hoach" />}
            {(outlet.model === 'KITCHEN' || flowOn) && <Item icon="blender" title="Chế biến" sub={flowOn ? 'Ngâm, chế biến rồi cân, chia ly' : 'Ngâm, nấu, rang, tách theo kế hoạch nấu-giao; rà soát rồi chốt'} to="/bep/che-bien" />}
            {outlet.model === 'KITCHEN' && <Item icon="blender" title="Lịch sử mẻ nấu" sub="Mẻ ngoài kế hoạch, hoàn tác mẻ cũ" to="/bep/me-nau" />}
            <Item icon="truck" title="Giao hàng" sub={outlet.model === 'KITCHEN' ? 'Lập phiếu giao cho chi nhánh, nhận hàng trả về' : 'Nhận hàng bếp gửi, phiếu chuyển kho'} to="/giao-hang" />
            <Item icon="box" title="Tồn kho và nhập hàng" sub="Nguyên liệu, bao bì, nhắc đặt hàng" to="/kho" />
            {outlet.model !== 'KITCHEN' && <Item icon="blender" title="Nấu nước đường" sub="Kế hoạch nấu, ghi số ml nấu được, kiểm phần còn dư" to="/nuoc-duong" />}
            <Item icon="trash" title="Hủy hàng hỏng" sub="Ghi bù trong 7 ngày, ghi nhiều lần; nguyên liệu và vật tư" to="/kho/huy" />
            <Item icon="truck" title="Nhà cung cấp" sub="Ai cung cấp vật tư nào" to="/nha-cung-cap" />
            {outlet.model !== 'KITCHEN' && <Item icon="bottle" title="Chai đang có" sub="Tồn thành phẩm theo món" to="/kho/chai" />}
            {canManage && outlet.model !== 'KITCHEN' && <Item icon="history" title="Số liệu tháng cũ" sub="Nhập doanh thu, chi phí trước khi dùng app" to="/thang-cu" />}
            {canManage && <Item icon="user" title="Nhân viên" sub="Thêm người bằng email, chọn cơ sở" to="/nhan-vien" />}
            {!canManage && stuck > 0 && <Item icon="warn" title="Bản ghi chưa gửi được" sub={`${stuck} bản ghi trên máy này bị máy chủ từ chối`} to="/lich-su" />}
            {canManage && <Item icon="history" title="Lịch sử bản ghi" sub="Mọi bản ghi của cơ sở; xem chi tiết, sửa, hủy" to="/lich-su" />}
          </section>
        )}

        {outlet && (
          <section className="card tight">
            <div className="h2" style={{ padding: '12px 0 2px' }}>Thiết lập</div>
            <Item icon="calendar" title="Lịch nhắc" sub="Việc nhắc theo thứ trong tuần" to="/lich-nhac" />
            <Item icon="bell" title="Thông báo và nhắc nhở" sub="Đặt hàng, hết hạn, chốt ngày" to="/thong-bao" />
            {kitFlow && managesKit && <Item icon="blender" title="Tự nấu hay nhận từ bếp" sub="Từng chi nhánh nhận loại nào từ bếp, loại nào tự nấu" to="/thiet-lap/nguon" />}
            {canManage && <Item icon="scale" title="Bếp và chi nhánh" sub="Số đã chốt: ngày bán đồ nấu, ngưỡng lệch, giờ chấm công, tiền để lại két, danh sách hộp" to="/thiet-lap" />}
          </section>
        )}

        <PushCard />

        {/* Nhân viên không thấy mục này (Tùng 17/11). Chỉ còn việc quản lý danh mục chung; xem số liệu nhiều cơ sở thì chọn bếp hoặc Cả chuỗi (Tùng 09/12 17:31) */}
        {canManage && <section className="card tight">
          <div className="h2" style={{ padding: '12px 0 2px' }}>Danh mục chung</div>
          {isAdmin && <Item icon="bottle" title="Quản lý món" sub="Món, giá, công thức dùng cho cả chuỗi" to="/quan-tri/mon" />}
          {isAdmin && <Item icon="bottle" title="Thực đơn từng cơ sở" sub="Chọn món bán ở mỗi cơ sở" to="/quan-tri/thuc-don" />}
          {!isAdmin && <p className="small muted" style={{ padding: '8px 0' }}>Admin BaBa tạo cơ sở mới, gán chủ cơ sở, quản lý công thức và giá chung.</p>}
          {admins.map((e) => (
            <div key={e} className="row small" style={{ padding: '8px 0' }}>
              <Icon name="check" size={18} sw={2} style={{ color: 'var(--ink-brand)' }} />
              <span className="grow strong">{e}</span>
              <span className="badge ok">Admin</span>
            </div>
          ))}
        </section>}

        {canViewAs && <section className="card tight">
          <Item icon="user" title="Xem như người khác" sub={viewAs ? `Đang xem như ${viewAs.name}. Chỉ xem, không lưu được.` : 'Chọn nhân viên, chủ cơ sở để xem app đúng như họ thấy. Chỉ xem.'} to="/tai-khoan/xem-nhu" />
        </section>}

        <section className="card tight">
          <div className="h2" style={{ padding: '12px 0 2px' }}>Tiện ích</div>
          <Item icon="blender" title="Tính nguyên liệu để nấu" sub="Chọn số chai, xem cần cân bao nhiêu. Không trừ kho." to="/nau" />
          {outlet?.model !== 'KITCHEN' && <Item icon="scale" title="Ghi cuối ngày" sub="Chai hủy, chai tồn, kiểm tiền. Không bắt buộc." to="/cuoi-ngay" />}
        </section>

        {confirm && (
          <div className="alert danger" role="alert">
            <Icon name="warn" size={20} sw={2} />
            <span>Còn {pending} đơn chưa gửi lên máy chủ. Đăng xuất bây giờ sẽ mất các đơn này. Bấm Đăng xuất lần nữa nếu chắc chắn.</span>
          </div>
        )}
        <button className="btn secondary block" onClick={logout}>
          Đăng xuất
        </button>
        <p className="xs muted" style={{ textAlign: 'center' }}>Kho BaBa · bản 1.0</p>
      </main>
      <Nav />
    </div>
  );
}
