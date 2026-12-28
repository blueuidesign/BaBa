import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { BranchPick, useApp } from './lib/app';
import { DialogHost, Loading, OfflineGate } from './components/ui';
import { FlowGate } from './components/FlowBits';
import FlowPrep, { FlowStates } from './pages/flow/FlowPrep';
import FlowPlanPage from './pages/flow/FlowPlan';
import PlanDone from './pages/flow/PlanDone';
import PlanSent from './pages/flow/PlanSent';
import FlowTransfer from './pages/flow/FlowTransfer';
import PlanSlip from './pages/flow/PlanSlip';
import PickList from './pages/flow/PickList';
import Sources from './pages/flow/Sources';
import { OutletAsk } from './components/OutletAsk';
import Login from './pages/Login';
import Outlets from './pages/Outlets';
import AdminMenu from './pages/AdminMenu';
import IngredientWaste from './pages/IngredientWaste';
import WasteRecords from './pages/WasteRecords';
import ExpenseDetail from './pages/ExpenseDetail';
import CostDetail from './pages/CostDetail';
import Home from './pages/Home';
import Order from './pages/Order';
import CookPlan from './pages/CookPlan';
import Ingredients from './pages/Ingredients';
import Batches from './pages/Batches';
import Stock from './pages/Stock';
import StockItem from './pages/StockItem';
import { PhotoDays } from './pages/RecallDays';
import StockCard from './pages/StockCard';
import Purchase from './pages/Purchase';
import PurchaseList from './pages/PurchaseList';
import StockCount from './pages/StockCount';
import Bottles from './pages/Bottles';
import MilkBook from './pages/MilkBook';
import DayEnd from './pages/DayEnd';
import CashToOwner from './pages/CashToOwner';
import CashHandover from './pages/CashHandover';
import CashHub from './pages/CashHub';
import CashKet from './pages/CashKet';
import ShiftProcess from './pages/ShiftProcess';
import CashToOwnerOneWay from './pages/CashToOwnerOneWay';
import CashReceiveOther from './pages/CashReceiveOther';
import CashRecordPage from './pages/CashRecord';
import TopupReturn from './pages/TopupReturn';
import StartDay from './pages/StartDay';
import ShopPhotos from './pages/ShopPhotos';
import SoakBatches from './pages/SoakBatches';
import Prep from './pages/Prep'
import CashGivePage from './pages/CashGive';
import KitchenStates from './pages/KitchenStates';
import Syrup from './pages/Syrup';
import SyrupHistory from './pages/SyrupHistory';
import Reminders, { ReminderEdit } from './pages/Reminders';
import Timesheet from './pages/Timesheet';
import StaffMonth from './pages/StaffMonth';
import DayReports from './pages/DayReports';
import MyReports from './pages/MyReports';
import CookBatches from './pages/CookBatches';
import DeliveryPlan from './pages/DeliveryPlan';
import SharePlan from './pages/SharePlan';
import PlanHistory from './pages/PlanHistory';
import PlanDetail from './pages/PlanDetail';
import Settings from './pages/Settings';
import NotifyRules from './pages/NotifyRules';
import { Attention, ExpiryReport, StockCheckReport } from './pages/OwnerReports';
import WeighTrace from './pages/WeighTrace';
import { KitchenReport } from './pages/KitchenReports';
import { ShrinkageReport, StockValueReport } from './pages/ShrinkageReports';
import ChainOverview, { ChainHome } from './pages/ChainOverview';
import FundHome, { FundWhy } from './pages/Fund';
import FundMoves, { FundMoveForm } from './pages/FundMove';
import FundCountPage, { FundCountEdit } from './pages/FundCount';
import FundHistoryPage from './pages/FundHistory';
import { Empty, Header, Nav } from './components/ui';
import { TransferDetail, TransferList } from './pages/Transfers';
import { TransferNew } from './pages/TransferNew';
import { StockDue, StockItemLots, StockTasks } from './pages/StockDue';
import OrderDetail from './pages/OrderDetail';
import DayOrders from './pages/DayOrders';
import DiscountReport from './pages/DiscountReport';
import Assistant from './pages/Assistant';
import OrderEdit from './pages/OrderEdit';
import OrderChanges from './pages/OrderChanges';
import Revenue from './pages/Revenue';
import Notifications from './pages/Notifications';
import HistoryDetail from './pages/HistoryDetail';
import History from './pages/History';
import Account from './pages/Account';
import Expenses from './pages/Expenses';
import Export from './pages/Export';
import Historical from './pages/Historical';
import Suppliers from './pages/Suppliers';
import { CustomerDetailPage, CustomerMerge, CustomerPairs, CustomersPage } from './pages/Customers';
import Members from './pages/Members';
import AdminProducts from './pages/AdminProducts';
import AdminOverview from './pages/AdminOverview';
import ProfitByProduct from './pages/ProfitByProduct';
import HourReport from './pages/HourReport';
import OutletModel from './pages/OutletModel';
import ViewAs, { ViewAsBar } from './pages/ViewAs';

/**
 * Không có mạng thì không cho dùng (Tùng 18/11): màn Mất mạng phủ lên trên, màn đang mở vẫn nằm bên dưới,
 * để đơn đang chọn dở hay số đang nhập không mất khi mạng chập chờn.
 */
export default function App() {
  const { online } = useApp();
  return (
    <>
      <div className="app-live" inert={!online}><AppScreens /></div>
      {!online && <div className="offline-cover"><OfflineGate /></div>}
    </>
  );
}

function AppScreens() {
  const { session, loading, outlet, outlets, chain } = useApp();
  const loc = useLocation();

  if (loading) return <Loading text="Đang mở Kho BaBa…" />;
  if (!session) return <Login />;
  // Chưa chọn cơ sở (hoặc thuộc nhiều cơ sở): vào màn chọn cơ sở trước
  if (!outlet && loc.pathname !== '/co-so' && !loc.pathname.startsWith('/tai-khoan')) return <Navigate to="/co-so" replace />;

  // Bếp chính không bán: không ghi đơn, không có danh sách đơn (Tùng 08/12 21:59). Mở các đường dẫn đơn ở bếp thì về Trang chủ.
  const kitchenNoOrders = outlet?.model === 'KITCHEN' && /^\/(ban|hoa-don|lich-su-don|bao-cao\/don)(\/|$)/.test(loc.pathname);
  if (kitchenNoOrders) return <Navigate to="/" replace />;

  // Cả chuỗi (BK19): chỉ Trang chủ, Báo cáo, Tài khoản, Thiết lập, Tiền mặt, Khách hàng. Màn của một cơ sở (bán, kho, giao hàng…) thì chọn cơ sở trước.
  const chainOk = /^\/($|bao-cao|tong-quan|tai-khoan|co-so|thiet-lap|tien-mat|khach-hang)/.test(loc.pathname);
  if (chain && !chainOk)
    return (
      <div className="screen">
        <Header title="Cả chuỗi" back="/" />
        <main className="main">
          <Empty icon="sprout" title="Màn này dùng cho một cơ sở" text="Bạn đang xem cả chuỗi. Chọn chi nhánh hoặc bếp rồi mở lại màn này.">
            <Link to="/co-so" className="btn secondary">Chọn cơ sở</Link>
          </Empty>
        </main>
        <Nav />
      </div>
    );

  return (
    <>
    <DialogHost />
    <ViewAsBar />
    <Routes>
      <Route path="/tai-khoan/xem-nhu" element={<ViewAs />} />
      <Route path="/co-so" element={<Outlets />} />
      <Route path="/" element={chain ? <ChainHome /> : <Home />} />
      <Route path="/ban" element={<OutletAsk fn="/ban"><Order /></OutletAsk>} />
      <Route path="/ban/da-luu" element={<Navigate to="/ban" replace />} />
      <Route path="/hoa-don" element={<OutletAsk fn="/hoa-don"><DayOrders /></OutletAsk>} />
      <Route path="/nau" element={<CookPlan />} />
      <Route path="/nau/nguyen-lieu" element={<Ingredients />} />
      <Route path="/nau/me" element={<Batches />} />
      <Route path="/kho" element={<Stock />} />
      <Route path="/kho/nhap" element={<Purchase key={loc.search} />} />
      <Route path="/kho/nhap/phieu" element={<PurchaseList />} />
      <Route path="/kho/kiem-ke" element={<StockCount />} />
      <Route path="/kho/huy" element={<IngredientWaste />} />
      <Route path="/kho/huy/phieu" element={<WasteRecords />} />
      <Route path="/kho/chai" element={<Bottles />} />
      <Route path="/kho/sua-le" element={<MilkBook />} />
      <Route path="/kho/het-han" element={<StockDue />} />
      <Route path="/kho/viec-nho" element={<StockTasks />} />
      <Route path="/kho/con/:id" element={<StockItemLots />} />
      <Route path="/kho/:id" element={<StockItem />} />
      <Route path="/kho/:id/the" element={<StockCard />} />
      <Route path="/cuoi-ngay" element={<OutletAsk fn="/cuoi-ngay"><DayEnd /></OutletAsk>} />
      <Route path="/doi-chieu" element={<DayEnd />} />
      <Route path="/tien-mat" element={<CashHub />} />
      <Route path="/tien-mat/ket" element={<CashKet />} />
      <Route path="/tien-mat/quy" element={<FundHome />} />
      <Route path="/tien-mat/quy/vi-sao" element={<FundWhy />} />
      <Route path="/tien-mat/quy/ghi" element={<FundMoves />} />
      <Route path="/tien-mat/quy/ghi/:kind" element={<FundMoveForm />} />
      <Route path="/tien-mat/quy/kiem" element={<FundCountPage />} />
      <Route path="/tien-mat/quy/kiem/:id" element={<FundCountEdit />} />
      <Route path="/tien-mat/quy/lich-su" element={<FundHistoryPage />} />
      <Route path="/quy-trinh" element={<ShiftProcess />} />
      <Route path="/tien-mat/giao-chu" element={<OutletAsk fn="/tien-mat/giao-chu"><CashToOwnerOneWay /></OutletAsk>} />
      <Route path="/tien-mat/nhan/:kind/:id" element={<NhanTien />} />
      <Route path="/tien-mat/lich-su" element={<CashHandover />} />
      <Route path="/tien-mat/tra-bu" element={<TopupReturn />} />
      <Route path="/tien-mat/ban-ghi/:kind/:id" element={<CashRecordPage />} />
      <Route path="/tien-mat/ban-ghi/:kind/:id/sua" element={<CashRecordPage edit />} />
      <Route path="/tien-mat/lay" element={<Navigate to="/giao-tien-chu" replace />} />
      <Route path="/giao-tien-chu" element={<OutletAsk fn="/giao-tien-chu"><CashToOwner /></OutletAsk>} />
      <Route path="/giao-tien-chu/lich-su" element={<Navigate to="/tien-mat/lich-su" replace />} />
      <Route path="/dau-ngay" element={<OutletAsk fn="/dau-ngay"><StartDay /></OutletAsk>} />
      <Route path="/cham-ra" element={<OutletAsk fn="/cham-ra"><StartDay kind="out" /></OutletAsk>} />
      <Route path="/chup-anh" element={<OutletAsk fn="/chup-anh"><ShopPhotos /></OutletAsk>} />
      <Route path="/chup-anh/ngay" element={<PhotoDays />} />
      <Route path="/bep/me-ngam" element={<SoakBatches />} />
      <Route path="/bep/che-bien" element={<FlowGate title="Chế biến" old={<Prep />}>{(f, r) => <FlowPrep f={f} reload={r} />}</FlowGate>} />
      <Route path="/bep/che-bien/kho" element={<FlowGate title="Chế biến" old={<Navigate to="/bep/che-bien" replace />}>{(f) => <FlowStates f={f} />}</FlowGate>} />
      <Route path="/bep/nguon" element={<Navigate to="/thiet-lap/nguon" replace />} />
      <Route path="/thiet-lap/nguon" element={<Sources />} />
      <Route path="/giao-tien" element={<CashGivePage />} />
      <Route path="/bep/kho-theo-loai" element={<KitchenStates />} />
      <Route path="/nuoc-duong" element={<OutletAsk fn="/nuoc-duong"><Syrup /></OutletAsk>} />
      <Route path="/nuoc-duong/lich-su" element={<SyrupHistory />} />
      <Route path="/bang-cong" element={<Timesheet />} />
      <Route path="/bang-cong/nguoi/:id" element={<StaffMonth />} />
      <Route path="/bao-cao-ngay" element={<DayReports />} />
      <Route path="/bao-cao-cua-toi" element={<MyReports />} />
      <Route path="/bep/me-nau" element={<CookBatches />} />
      <Route path="/bep/ke-hoach" element={<FlowGate title="Kế hoạch nấu-giao" old={<DeliveryPlan />}>{(f, r) => <FlowPlanPage f={f} reload={r} />}</FlowGate>} />
      <Route path="/bep/ke-hoach/hoan-thanh" element={<FlowGate title="Kế hoạch nấu-giao" old={<Navigate to="/bep/ke-hoach" replace />}>{(f, r) => <PlanSent f={f} reload={r} />}</FlowGate>} />
      <Route path="/bep/ke-hoach/xong" element={<FlowGate title="Kế hoạch nấu-giao" old={<Navigate to="/bep/ke-hoach" replace />}>{(f) => <PlanDone f={f} />}</FlowGate>} />
      <Route path="/bep/ke-hoach/lich-su" element={<PlanHistory />} />
      <Route path="/bep/ke-hoach/lich-su/:id" element={<PlanDetail />} />
      <Route path="/bep/chia-hang" element={<FlowGate title="Giao theo kế hoạch" old={<SharePlan />}>{(f, r) => (f.kitchen ? <PlanSlip f={f} reload={r} /> : <Navigate to="/" replace />)}</FlowGate>} />
      <Route path="/giao-hang" element={<TransferList />} />
      <Route path="/giao-hang/moi" element={<FlowGate title="Phiếu giao mới" old={<TransferNew />}>{(f, r) => (f.kitchen ? <FlowTransfer f={f} reload={r} /> : <TransferNew />)}</FlowGate>} />
      <Route path="/giao-hang/:id/soan" element={<PickList />} />
      <Route path="/giao-hang/:id" element={<OutletAsk fn="/giao-hang/:id"><TransferDetail /></OutletAsk>} />
      <Route path="/bao-cao" element={<Revenue />} />
      <Route path="/thong-bao" element={<Notifications />} />
      <Route path="/lich-nhac" element={<Reminders />} />
      <Route path="/lich-nhac/moi" element={<ReminderEdit />} />
      <Route path="/lich-nhac/:id" element={<ReminderEdit />} />
      <Route path="/thiet-lap" element={<Settings />} />
      <Route path="/thiet-lap/thong-bao" element={<NotifyRules />} />
      <Route path="/lich-su" element={<History />} />
      <Route path="/lich-su/:kind/:id" element={<HistoryDetail />} />
      <Route path="/tai-khoan" element={<Account />} />
      <Route path="/bao-cao/xuat" element={<Export />} />
      <Route path="/bao-cao/can-xu-ly" element={<BranchPick><Attention /></BranchPick>} />
      <Route path="/bao-cao/doi-chieu-kho/:id" element={<WeighTrace />} />
      <Route path="/bao-cao/doi-chieu-kho" element={<BranchPick><StockCheckReport /></BranchPick>} />
      <Route path="/bao-cao/han-dung" element={<BranchPick><ExpiryReport /></BranchPick>} />
      <Route path="/bao-cao/bep" element={<KitchenReport />} />
      <Route path="/bao-cao/hao-hut" element={<BranchPick><ShrinkageReport /></BranchPick>} />
      <Route path="/tong-quan" element={<ChainOverview />} />
      <Route path="/bao-cao/gia-tri-ton" element={<BranchPick><StockValueReport /></BranchPick>} />
      <Route path="/bao-cao/don" element={<DayOrders />} />
      <Route path="/bao-cao/giam-gia" element={<DiscountReport />} />
      <Route path="/bao-cao/hoi" element={<Assistant />} />
      <Route path="/bao-cao/lai-gop" element={<ProfitByProduct />} />
      <Route path="/bao-cao/gia-von" element={<CostDetail />} />
      <Route path="/bao-cao/theo-gio" element={<HourReport />} />
      <Route path="/bao-cao/mo-hinh" element={<OutletModel />} />
      <Route path="/bao-cao/don/:id" element={<OrderDetail />} />
      <Route path="/bao-cao/don/:id/sua" element={<OrderEdit />} />
      <Route path="/lich-su-don" element={<OrderChanges />} />
      <Route path="/chi-phi" element={<OutletAsk fn="/chi-phi"><Expenses /></OutletAsk>} />
      <Route path="/chi-phi/moi" element={<Expenses openNew />} />
      <Route path="/chi-phi/chi-tiet" element={<ExpenseDetail />} />
      <Route path="/thang-cu" element={<Historical />} />
      <Route path="/khach-hang" element={<CustomersPage />} />
      <Route path="/khach-hang/trung" element={<CustomerPairs />} />
      <Route path="/khach-hang/gop" element={<CustomerMerge />} />
      <Route path="/khach-hang/:id" element={<CustomerDetailPage />} />
      <Route path="/nha-cung-cap" element={<Suppliers />} />
      <Route path="/nhan-vien" element={<Members />} />
      <Route path="/bao-cao/lai-lo-co-so" element={<AdminOverview />} />
      <Route path="/quan-tri" element={<Navigate to="/bao-cao/lai-lo-co-so" replace />} />
      <Route path="/quan-tri/mon" element={<AdminProducts />} />
      <Route path="/quan-tri/thuc-don" element={<AdminMenu />} />
      <Route path="*" element={<Navigate to={outlets.length ? '/' : '/co-so'} replace />} />
    </Routes>
    </>
  );
}

/** Nhân viên nhận tiền chủ giao (cg) là việc tại quầy nên hỏi đúng cơ sở; chủ nhận tiền nhân viên giao (bg) thì không. */
function NhanTien() {
  const { kind } = useParams();
  return kind === 'cg' ? <OutletAsk fn="/tien-mat/nhan/cg"><CashReceiveOther /></OutletAsk> : <CashReceiveOther />;
}
