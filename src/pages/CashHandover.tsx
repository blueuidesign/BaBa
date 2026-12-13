import { useApp } from '../lib/app';
import CashToOwner from './CashToOwner';
import OwnerCashHistory from '../components/OwnerCashHistory';
import { Header } from '../components/ui';

/**
 * Lịch sử tiền mặt của chủ (TM26, Tùng 11/12 11:23; trước đây màn Tiền mặt TM10, TM12; Tùng 11/12 08:54, 08:58, 08:59): chỉ để nhận tiền nhân viên giao (Chờ nhận, Lịch sử).
 * Không có hàng chip chi nhánh: theo cơ sở đang chọn ở đầu app (bếp thì gồm các chi nhánh của bếp).
 * Bỏ Lấy tiền khỏi két (Tùng 11/12 09:51, 10:08): chủ đứng bán thì dùng Giao tiền cho chủ, không cần xác nhận.
 * Nhân viên mở /tien-mat (link cũ, thông báo) thì chuyển sang màn Giao tiền cho chủ.
 */
export default function CashHandover() {
  const { outlet, canManage, viewIds, chain } = useApp();
  if (!outlet) return null;
  if (!canManage) return <CashToOwner history />;
  // 0173 (Tùng 13/12 20:35, ST01): đổi thành chưa nhận, sửa, hủy nằm ở chi tiết từng dòng (/tien-mat/ban-ghi/...)
  return (
    <div className="screen">
      <Header title="Lịch sử tiền mặt" sub={chain ? 'Cả chuỗi' : outlet.name} back="/tien-mat" />
      <main className="main no-nav">
        <OwnerCashHistory outletIds={viewIds} ver={0} />
      </main>
    </div>
  );
}
