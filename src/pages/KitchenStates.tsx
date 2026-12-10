import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { timeHM } from '../lib/format';
import { Header, Loading } from '../components/ui';
import StatesTable from '../components/StatesTable';
import { fetchKitchenStates } from '../lib/kitchenStates';

/** Kho theo loại (thiết kế KH07): mở từ Trang chủ bếp; cùng nội dung với tab Tổng quan của Tồn kho. */
export default function KitchenStates() {
  const { outlet } = useApp();
  const { data, loading } = useLoad((oid) => fetchKitchenStates(oid), []);
  if (!outlet) return null;
  return (
    <div className="screen">
      <Header title="Kho theo loại" sub={`${outlet.name} · lúc ${timeHM(new Date().toISOString())}`} back="/" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : data ? <StatesTable data={data} /> : null}
        <Link to="/kho/nhap" className="btn secondary block" style={{ textDecoration: 'none' }}>+ Nhập hàng</Link>
      </main>
    </div>
  );
}
