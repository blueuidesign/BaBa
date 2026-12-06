import { useState } from 'react';
import { useApp, LINES } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { vnd } from '../lib/format';
import { Bottle, Empty, Header, Loading, Nav, confirmDialog, useToast } from '../components/ui';

/**
 * Thực đơn từng cơ sở (Tùng 06/12): admin chọn món bán ở mỗi cơ sở từ danh sách đầy đủ mọi món.
 * Bật, tắt từng món (fn_admin_set_menu) hoặc chép thực đơn từ cơ sở khác (fn_admin_copy_menu). Mỗi lần đổi ghi lịch sử.
 * Món đã ngừng bán hiện ở cuối, không bật được (bán lại ở Quản lý món trước).
 */
export default function AdminMenu() {
  const { isAdmin, outlets, outlet, catalog, reloadCatalog } = useApp();
  const toast = useToast();
  const [sel, setSel] = useState<string | null>(outlet?.id || null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const oid = sel || outlets[0]?.id;

  const { data: menu, reload } = useLoad(async () => {
    if (!oid) return {} as Record<string, boolean>;
    const { data, error } = await supabase.from('outlet_menu').select('product_id,enabled').eq('outlet_id', oid);
    if (error) throw error;
    return Object.fromEntries(((data || []) as any[]).map((x) => [x.product_id, !!x.enabled])) as Record<string, boolean>;
  }, [oid]);

  if (!outlet) return null;
  const all = catalog?.allProducts || [];
  const active = all.filter((p) => p.status !== 'retired');
  const retired = all.filter((p) => p.status === 'retired');
  const on = active.filter((p) => menu?.[p.id]).length;
  const name = (id: string) => outlets.find((o) => o.id === id)?.name || '';

  async function toggle(pid: string, v: boolean) {
    if (!oid || busy) return;
    setErr(null);
    setBusy(pid);
    const { error } = await supabase.rpc('fn_admin_set_menu', { p_outlet: oid, p_product: pid, p_enabled: v });
    setBusy(null);
    if (error) return setErr(errorText(error));
    reload();
    if (oid === outlet!.id) reloadCatalog();
  }
  async function copyFrom(src: string) {
    if (!oid) return;
    if (!(await confirmDialog({ title: `Chép thực đơn ${name(src)} sang ${name(oid)}?`, text: `Món nào ${name(src)} đang bán thì ${name(oid)} bật, món nào ${name(src)} không bán thì ${name(oid)} tắt. Giá giữ nguyên.`, ok: 'Chép thực đơn', cancel: 'Thôi' }))) return;
    setErr(null);
    setBusy('copy');
    const { data, error } = await supabase.rpc('fn_admin_copy_menu', { p_to: oid, p_from: src });
    setBusy(null);
    if (error) return setErr(errorText(error));
    toast.show(`Đã chép, đổi ${(data as any)?.changed ?? 0} món`);
    reload();
    if (oid === outlet!.id) reloadCatalog();
  }

  const row = (p: (typeof all)[number], disabled = false) => {
    const v = !!menu?.[p.id];
    return (
      <div key={p.id} className="list-row" style={{ opacity: disabled ? 0.5 : 1 }}>
        <Bottle color={p.color} size={26} />
        <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span className="strong">{p.name}</span>
          <span className="xs muted">{disabled ? 'Đã ngừng bán' : `${vnd(p.price)}${p.recipe.length || p.is_custom ? '' : ' · chưa có công thức'}`}</span>
        </span>
        <button type="button" role="switch" aria-checked={v} aria-label={`${v ? 'Tắt' : 'Bật'} ${p.name} ở ${name(oid!)}`}
          className={`switch ${v ? 'on' : ''}`} disabled={disabled || busy !== null} onClick={() => toggle(p.id, !v)} />
      </div>
    );
  };

  return (
    <div className="screen">
      <Header title="Thực đơn từng cơ sở" sub="Chọn món bán ở mỗi cơ sở" back="/tai-khoan" />
      <main className="main">
        {!isAdmin ? (
          <Empty icon="user" title="Chỉ admin xem được màn này" text="Chọn món cho từng cơ sở là việc quản lý chung của admin BaBa." />
        ) : !catalog || !menu ? (
          <Loading />
        ) : (
          <>
            <div className="chips" role="tablist" aria-label="Cơ sở">
              {outlets.map((o) => (
                <button key={o.id} type="button" className={`chip ${o.id === oid ? 'on' : ''}`} aria-pressed={o.id === oid} onClick={() => { setErr(null); setSel(o.id); }}>{o.name}</button>
              ))}
            </div>
            <section className="card" style={{ gap: 8 }}>
              <div className="row between"><span className="strong">{name(oid!)}</span><span className="small muted">Đang bán {on}/{active.length} món</span></div>
              {outlets.length > 1 && (
                <div className="chips wrap" style={{ gap: 6 }}>
                  <span className="xs muted" style={{ alignSelf: 'center' }}>Chép thực đơn từ:</span>
                  {outlets.filter((o) => o.id !== oid).map((o) => (
                    <button key={o.id} type="button" className="chip action" style={{ minHeight: 32, fontSize: 13 }} disabled={busy !== null} onClick={() => copyFrom(o.id)}>{o.name}</button>
                  ))}
                </div>
              )}
              {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
            </section>
            {LINES.map((l) => {
              const ps = active.filter((p) => p.line === l.id);
              if (!ps.length) return null;
              return (
                <section key={l.id} className="card tight">
                  <div className="row between" style={{ padding: '12px 0 4px' }}><span className="h2">{l.name}</span><span className="xs muted">{ps.filter((p) => menu[p.id]).length}/{ps.length}</span></div>
                  {ps.map((p) => row(p))}
                </section>
              );
            })}
            {retired.length > 0 && (
              <section className="card tight">
                <div style={{ padding: '12px 0 4px' }}><span className="h2">Đã ngừng bán</span></div>
                {retired.map((p) => row(p, true))}
              </section>
            )}
            <p className="xs muted">Bật, tắt có hiệu lực ngay ở màn Bán của cơ sở đó (mở lại app nếu đang mở). Giá và công thức dùng chung, sửa ở Quản lý món. Mỗi lần đổi được ghi vào lịch sử.</p>
          </>
        )}
      </main>
      <Nav />
      {toast.node}
    </div>
  );
}
