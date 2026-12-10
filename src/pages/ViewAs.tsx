import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/app';
import { errorText, supabase, VIEW_AS_KEY } from '../lib/supabase';
import { Empty, Header, Loading, Nav } from '../components/ui';

type U = { id: string; email: string; name: string; admin: boolean; outlets: { name: string; role: string }[] };
const ROLE: Record<string, string> = { owner: 'Chủ', staff: 'Nhân viên' };

/** Bắt đầu hoặc thôi xem như người khác: ghi vào phiên của trình duyệt rồi mở lại app từ Trang chủ */
export function startViewAs(u: { id: string; name: string } | null) {
  if (u) sessionStorage.setItem(VIEW_AS_KEY, JSON.stringify(u));
  else sessionStorage.removeItem(VIEW_AS_KEY);
  localStorage.removeItem('kho-baba-chain');
  window.location.href = '/';
}

/** Xem như người khác (0139, Tùng 10/12 11:05): chỉ riêng tài khoản được cho phép; chỉ xem, không lưu được gì. */
export default function ViewAs() {
  const { canViewAs, viewAs } = useApp();
  const [list, setList] = useState<U[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!canViewAs) return;
    supabase.rpc('fn_view_as_users').then(({ data, error }) => (error ? setErr(errorText(error)) : setList((data as U[]) || [])));
  }, [canViewAs]);
  const shown = useMemo(() => (list || []).filter((u) => !q.trim() || `${u.name} ${u.email} ${u.outlets.map((o) => o.name).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase())), [list, q]);

  return (
    <div className="screen">
      <Header title="Xem như người khác" back="/tai-khoan" />
      <main className="main">
        {!canViewAs ? (
          <Empty icon="warn" title="Chức năng này chỉ dành cho Tùng" text="Tài khoản của bạn không mở được màn này." />
        ) : (
          <>
            <p className="small muted" style={{ margin: 0 }}>Chọn một người để xem app đúng như họ thấy: cơ sở, vai trò, thẻ Hôm nay. Chỉ xem, mọi nút lưu đều bị chặn. Bấm Thoát ở băng đỏ để về tài khoản của anh.</p>
            {viewAs && <button className="btn secondary block" onClick={() => startViewAs(null)}>Thoát xem như {viewAs.name}</button>}
            <input className="input" placeholder="Tìm tên, email, cơ sở" value={q} onChange={(e) => setQ(e.target.value)} />
            {err && <div className="alert danger" role="alert">{err}</div>}
            {!list && !err && <Loading />}
            {list && !shown.length && <Empty icon="filter" title="Không có ai khớp" text="Thử tìm bằng tên khác hoặc tên cơ sở." />}
            {!!shown.length && (
              <section className="card tight">
                {shown.map((u) => (
                  <button key={u.id} type="button" className="row between" style={{ width: '100%', padding: '12px 0', border: 0, borderBottom: '1px solid var(--border)', background: 'none', textAlign: 'left', cursor: 'pointer' }}
                    onClick={() => startViewAs({ id: u.id, name: u.name })}>
                    <span className="grow">
                      <span className="strong" style={{ display: 'block' }}>{u.name}{u.admin ? ' · Admin' : ''}</span>
                      <span className="xs muted">{u.outlets.length ? u.outlets.map((o) => `${o.name} (${ROLE[o.role] || o.role})`).join(', ') : u.email}</span>
                    </span>
                    <span className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem</span>
                  </button>
                ))}
              </section>
            )}
          </>
        )}
      </main>
      <Nav />
    </div>
  );
}

/** Băng đỏ trên cùng khi đang xem như người khác */
export function ViewAsBar() {
  const { viewAs } = useApp();
  if (!viewAs) return null;
  return (
    <div role="status" style={{ position: 'sticky', top: 0, zIndex: 50, background: 'var(--danger)', color: '#fff', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
      <span style={{ flex: 1 }}>Đang xem như <strong>{viewAs.name}</strong> · chỉ xem, không lưu được</span>
      <button type="button" onClick={() => startViewAs(null)} style={{ border: '1px solid #fff', background: 'transparent', color: '#fff', borderRadius: 999, padding: '4px 12px', fontWeight: 600, cursor: 'pointer' }}>Thoát</button>
    </div>
  );
}
