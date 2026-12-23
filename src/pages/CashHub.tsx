import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { vnd, vnToday, weekdayLabel } from '../lib/format';
import { fetchCashHandovers, isWaiting } from '../lib/cash';
import { fetchKet } from '../lib/ket';
import { fetchFund, money } from '../lib/fund';
import CashWaiting from '../components/CashWaiting';
import CashGiveInbox from '../components/CashGiveInbox';
import { Header, Icon, Loading } from '../components/ui';

/**
 * Tiền mặt: một lối vào chung cho chủ và nhân viên (thiết kế TM22–TM24, TM27; Tùng 11/12 11:13–11:37).
 * Trên cùng là Trong két còn (bấm xem cách tính, TM29). Có tiền chờ thì hiện ngay dưới: chủ thấy tiền nhân viên giao,
 * nhân viên thấy tiền chủ giao. Bên dưới là menu: một chiều (nhân viên: Giao tiền cho chủ; chủ: Giao tiền cho chi nhánh),
 * hai chiều (Bàn giao tiền, giống bước ở thẻ Hôm nay), và Lịch sử. Chủ cũng là nhân viên nên có Bàn giao tiền.
 * Ở bếp, chủ thấy thêm Quỹ chủ cơ sở trên cùng (0204, Tùng 23/12 10:35, QY01); cờ fund_on tắt thì không hiện.
 * Ở bếp: két từng chi nhánh của bếp, Bàn giao tiền chọn chi nhánh trước.
 */
export default function CashHub() {
  const { outlet, outlets, canManage, viewIds, bump } = useApp();
  const today = vnToday();
  const [ver, setVer] = useState(0);
  const kitchen = outlet?.model === 'KITCHEN';
  const branchIds = !outlet ? [] : kitchen ? outlets.filter((o) => o.model !== 'KITCHEN' && o.kitchen_id === outlet.id && viewIds.includes(o.id)).map((o) => o.id) : [outlet.id];
  const { data, loading } = useLoad(async () => {
    const [kets, hands, fund] = await Promise.all([
      Promise.all(branchIds.map((id) => fetchKet(id, today).catch(() => null))),
      canManage ? fetchCashHandovers(null, vnToday(-60)).catch(() => []) : Promise.resolve([]),
      kitchen && canManage ? fetchFund(outlet!.id).catch(() => null) : Promise.resolve(null)
    ]);
    const scope = kitchen ? branchIds : branchIds;
    return { fund, kets: kets.filter(Boolean) as NonNullable<(typeof kets)[number]>[], waiting: hands.filter((h) => scope.includes(h.outlet_id) && isWaiting(h)) };
  }, [ver, branchIds.join(',')]);
  if (!outlet) return null;
  const reload = () => { setVer((v) => v + 1); bump(); };
  const nameOf = (id: string) => outlets.find((o) => o.id === id)?.name || '';

  const menu: { icon: string; title: string; sub: string; to: string }[] = [
    ...(!kitchen && !canManage ? [{ icon: 'coin', title: 'Giao tiền cho chủ', sub: 'Một chiều: đưa chủ một phần tiền giữa ca, chủ xác nhận trên app', to: '/tien-mat/giao-chu' }] : []),
    { icon: 'undo', title: 'Bàn giao tiền', sub: kitchen ? 'Hai chiều: nhân viên đưa chủ, chủ đưa lại làm két. Chọn chi nhánh trước' : canManage ? 'Hai chiều: nhân viên đưa chủ, chủ đưa lại làm két. Bạn đứng bán thì tự bàn giao, ghi đã nhận ngay' : 'Hai chiều: đưa chủ toàn bộ, chủ đưa lại làm két (như ở thẻ Hôm nay)', to: '/giao-tien-chu' },
    ...(canManage ? [{ icon: 'coin', title: 'Giao tiền cho chi nhánh', sub: 'Một chiều: chủ đưa thêm tiền lẻ, nhân viên xác nhận trên app', to: '/giao-tien' }] : []),
    { icon: 'history', title: 'Lịch sử', sub: canManage ? 'Các lần bàn giao, chủ đã nhận, chủ đưa cho chi nhánh' : 'Các lần bạn giao, bàn giao, chủ giao tiền cho bạn', to: '/tien-mat/lich-su' }
  ];
  const sec = (t: string) => <div className="xs strong muted" style={{ letterSpacing: 0.3 }}>{t}</div>;

  return (
    <div className="screen">
      <Header title="Tiền mặt" sub={`${kitchen ? `${outlet.name} · ${branchIds.map(nameOf).join(', ')}` : outlet.name} · ${weekdayLabel(today)}`} back="/" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data ? null : (
          <>
            {data.fund?.on && (
              <Link to="/tien-mat/quy" className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, textDecoration: 'none', color: 'inherit' }}>
                <div className="row between">{sec('QUỸ CHỦ CƠ SỞ')}<span className="small strong" style={{ color: 'var(--ink-brand)' }}>{data.fund.started ? 'Xem quỹ ›' : 'Khởi tạo quỹ ›'}</span></div>
                {data.fund.started ? (
                  <>
                    <span className="num" style={{ fontSize: 24, lineHeight: '32px', fontWeight: 700 }}>{money(data.fund.cash + data.fund.bank)}</span>
                    <div className="row between small"><span>Tiền mặt</span><span className="num">{money(data.fund.cash)}</span></div>
                    <div className="row between small"><span>Tài khoản</span><span className="num">{money(data.fund.bank)}</span></div>
                  </>
                ) : <span className="small muted">Ghi số tiền mặt đang cầm và số dư tài khoản, app sẽ tự theo dõi tiền vào ra từ đó.</span>}
              </Link>
            )}
            {kitchen ? (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {sec('KÉT CÁC CHI NHÁNH')}
                {data.kets.length === 0 && <span className="small muted">Bếp chưa có chi nhánh nào.</span>}
                {data.kets.map((k) => (
                  <Link key={k.outletId} to={`/tien-mat/ket?cn=${k.outletId}`} className="row between" style={{ padding: '6px 0', textDecoration: 'none', color: 'inherit' }}>
                    <span>{nameOf(k.outletId)}</span><span className="num strong">{vnd(k.total)} ›</span>
                  </Link>
                ))}
              </section>
            ) : data.kets[0] && (
              <Link to="/tien-mat/ket" className="card row" style={{ gap: 10, alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  {sec('TRONG KÉT CÒN')}
                  <span className="num" style={{ fontSize: 22, fontWeight: 700, lineHeight: '30px' }}>{vnd(data.kets[0].total)}</span>
                  <span className="xs muted">{data.kets[0].ended ? 'Tính từ số đếm lúc ghi cuối ngày' : 'Chưa ghi cuối ngày, app tạm tính'}</span>
                </span>
                <span className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem cách tính ›</span>
              </Link>
            )}

            {canManage && data.waiting.length > 0 && <CashWaiting rows={data.waiting} variant="page" onDone={reload} />}
            {!kitchen && <CashGiveInbox key={ver} onDone={reload} />}

            <section className="card tight" style={{ padding: '2px 14px' }}>
              {menu.map((m, i) => (
                <Link key={m.to} to={m.to} className="row" style={{ gap: 10, alignItems: 'center', padding: '11px 0', borderTop: i ? '1px solid var(--border)' : 0, textDecoration: 'none', color: 'inherit' }}>
                  <span className="ico-box"><Icon name={m.icon} size={20} /></span>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{m.title}</span>
                    <span className="xs muted">{m.sub}</span>
                  </span>
                  <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
                </Link>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
