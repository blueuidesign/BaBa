import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { MODELS, useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { Empty, Icon } from '../components/ui';
import { confirmSwitch } from '../components/OutletAsk';

const ROLE: Record<string, string> = { owner: 'Chủ cơ sở', staff: 'Nhân viên', admin: 'Admin BaBa' };

export default function Outlets() {
  const { outlets, outlet, selectOutlet, selectChain, chain, profile, isAdmin, reloadOutlets, session } = useApp();
  // Cả chuỗi (thiết kế BK19): khi quản lý từ 2 cơ sở trở lên
  const managed = outlets.filter((o) => o.role === 'owner' || o.role === 'admin' || isAdmin);
  const nShop = managed.filter((o) => o.model !== 'KITCHEN').length;
  const nKitchen = managed.length - nShop;
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [model, setModel] = useState('M1_cart');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Chỉ admin tạo cơ sở mới (biên bản 11/11, CD9). DB cũng chặn ở fn_create_outlet.
  const canCreate = isAdmin;

  async function create() {
    setErr(null);
    if (!name.trim()) return setErr('Nhập tên cơ sở.');
    setBusy(true);
    const { data, error } = await supabase.rpc('fn_create_outlet', { p_name: name.trim(), p_model: model });
    setBusy(false);
    if (error) return setErr(errorText(error));
    await reloadOutlets();
    selectOutlet(data as string);
    nav('/');
  }

  return (
    <div className="screen">
      <header className="header">
        <div className="titles">
          <h1>Chọn cơ sở</h1>
          <span className="sub">{profile?.email}</span>
        </div>
        <Link to="/tai-khoan" className="icon-btn" aria-label="Tài khoản">
          <Icon name="user" size={24} />
        </Link>
      </header>
      <main className="main no-nav">
        {outlets.length === 0 ? (
          <Empty icon="sprout" title="Bạn chưa thuộc cơ sở nào" text={`Nhờ chủ cơ sở mời email ${profile?.email || ''} vào cơ sở, rồi mở lại app.`}>
            <button className="btn secondary" onClick={() => reloadOutlets()}>
              Tải lại
            </button>
          </Empty>
        ) : (
          <>
            <p className="small muted">Bấm vào cơ sở bạn đang đứng bán. Mỗi cơ sở có kho, đơn và báo cáo riêng.</p>
            {managed.length > 1 && (
              <button className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 64, textAlign: 'left', cursor: 'pointer', border: chain ? '2px solid var(--brand)' : '1px solid var(--border)' }}
                onClick={() => { if (!outlet) selectOutlet(managed[0].id); selectChain(); nav('/'); }}>
                <span className="ico-box" style={{ width: 40, height: 40 }}><Icon name="chart" size={22} /></span>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 17, fontWeight: 700 }}>Cả chuỗi</span>
                  <span className="small muted">{nShop} chi nhánh{nKitchen ? ` + ${nKitchen > 1 ? `${nKitchen} bếp` : 'bếp'}` : ''} · chỉ xem Trang chủ và Báo cáo</span>
                </span>
                {chain ? <Icon name="check" size={24} sw={2} style={{ color: 'var(--ink-brand)' }} /> : <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />}
              </button>
            )}
            {outlets.map((o) => (
              <button
                key={o.id}
                className="card"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 64, textAlign: 'left', cursor: 'pointer', border: !chain && outlet?.id === o.id ? '2px solid var(--brand)' : '1px solid var(--border)' }}
                onClick={async () => {
                  if ((chain || outlet?.id !== o.id) && !(await confirmSwitch(o, session?.user.id))) return;
                  selectOutlet(o.id);
                  nav('/');
                }}
              >
                <span className="ico-box" style={{ width: 40, height: 40 }}>
                  <Icon name={o.model === 'M1_cart' ? 'bike' : o.model === 'KITCHEN' ? 'blender' : 'cart'} size={22} />
                </span>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 17, fontWeight: 700 }}>{o.name}</span>
                  <span className="small muted">
                    {MODELS[o.model] || o.model} · {ROLE[o.role]}
                  </span>
                </span>
                {!chain && outlet?.id === o.id ? <Icon name="check" size={24} sw={2} style={{ color: 'var(--ink-brand)' }} /> : <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />}
              </button>
            ))}
          </>
        )}

        {canCreate && (
          <section className="card">
            <h2 style={{ fontSize: 16, fontWeight: 700 }}>Mở thêm cơ sở</h2>
            <p className="small muted">Một xe mới, một quầy mới. Cơ sở mới dùng công thức và giá chung của BaBa, kho trống.</p>
            <label className="field">
              <span className="label">Tên cơ sở</span>
              <input className="input" placeholder="Ví dụ: Xe Bãi Cháy" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="field">
              <span className="label">Mô hình</span>
              <div className="chips wrap" role="group">
                {['M1_cart', 'M2_street', 'M2_shop'].map((m) => (
                  <button key={m} type="button" className={`chip ${model === m ? 'on' : ''}`} aria-pressed={model === m} onClick={() => setModel(m)}>
                    {MODELS[m]}
                  </button>
                ))}
              </div>
            </div>
            {err && <span className="err">{err}</span>}
            <button className="btn secondary block" disabled={busy} onClick={create}>
              {busy ? 'Đang tạo…' : 'Tạo cơ sở'}
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
