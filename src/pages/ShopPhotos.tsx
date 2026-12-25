import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText } from '../lib/supabase';
import { ddmm, uuid, vnToday, weekdayLabel } from '../lib/format';
import { fetchAttSettings, signedPhotoUrls } from '../lib/attendance';
import { fetchOutletPhotos, PHOTO_KINDS, uploadOutletPhoto, type PhotoKind } from '../lib/shopPhotos';
import { Empty, Header, Icon, Loading, useToast } from '../components/ui';
import { dayNav } from '../lib/recall';
import { DayNavBar, RecallLink } from './RecallDays';
import { PhotoViewer } from '../components/PhotoViewer';
import ReceiveFirst, { useWaiting } from '../components/ReceiveFirst';
import { fetchHistory, STATUS_TEXT, type HistoryRow } from '../lib/history';

const localHM = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(11, 16);

/** Chụp ảnh cơ sở (Tùng 09/12/2026 15:25): bước riêng sau Ghi đầu ngày, 3 ảnh (từ 0140 chỉ quầy, bảng hiệu bắt buộc), chụp từ 07:00 tới 08:00 (0190). Chủ mở bằng ?d= để xem ngày cũ. */
export default function ShopPhotos() {
  const { outlet, bump, canManage } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const today = vnToday();
  const date = params.get('d') || today;
  const isToday = date === today;
  const waiting = useWaiting(isToday && outlet?.model !== 'KITCHEN' ? outlet?.id : undefined);
  const [ver, setVer] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<PhotoKind | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [want, setWant] = useState<PhotoKind | null>(null);
  const [open, setOpen] = useState<PhotoKind | null>(null);
  const { data, loading } = useLoad(async (oid) => {
    const [ph, st] = await Promise.all([fetchOutletPhotos(oid, date), fetchAttSettings(oid)]);
    return { ph, st };
  }, [date, ver]);
  const paths = Object.values(data?.ph.photos || {}).map((p) => p!.path);
  const key = paths.join('|');
  useEffect(() => {
    const missing = paths.filter((p) => !urls[p]);
    if (missing.length) signedPhotoUrls(missing).then((u) => setUrls((old) => ({ ...u, ...old })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!outlet) return null;
  if (outlet.model === 'KITCHEN') return (<div className="screen"><Header title="Chụp ảnh cơ sở" sub={outlet.name} back="/" /><main className="main no-nav"><Empty icon="history" title="Bếp không chụp ảnh cơ sở" text="Chọn một chi nhánh để chụp hoặc xem ảnh." /></main></div>);

  async function pick(file: File | undefined) {
    const kind = want;
    if (!file || !kind || !outlet) return;
    setErr(null); setBusy(kind);
    try {
      const r = await uploadOutletPhoto(outlet.id, today, kind, file, uuid());
      setUrls((old) => ({ ...old, [r.path]: URL.createObjectURL(file) }));
      setVer((v) => v + 1); bump();
      if (r.done) toast.show('Đã đủ ảnh quầy và bảng hiệu hôm nay.');
    } catch (e) {
      setErr(`Chưa tải được ảnh: ${errorText(e as any)}. Kiểm tra mạng rồi chụp lại.`);
    }
    setBusy(null);
    if (input.current) input.current.value = '';
    if (gallery.current) gallery.current.value = '';
  }

  const st = data?.st;
  const ph = data?.ph;
  const count = PHOTO_KINDS.filter((k) => !k.optional && ph?.photos[k.kind]).length;
  const need = PHOTO_KINDS.filter((k) => !k.optional).length;
  const late = ph?.done_at ? !!st?.photo_until && localHM(ph.done_at) > st.photo_until : false;
  // Bấm một ảnh để xem toàn màn hình, vuốt sang các ảnh khác cùng ngày (Tùng 21/12/2026).
  const shown = PHOTO_KINDS.flatMap((k) => { const p = ph?.photos[k.kind]; const u = p && urls[p.path]; return p && u ? [{ kind: k.kind, url: u, title: k.title, sub: `${ddmm(date)} · ${localHM(p.at)} · ${p.by}` }] : []; });

  return (
    <div className="screen">
      <Header title={isToday ? 'Chụp ảnh cơ sở' : 'Ảnh cơ sở'} sub={isToday ? `${outlet.name} · Hôm nay, ${weekdayLabel(date)}` : `${outlet.name} · chỉ xem`} back={params.get('from') === 'lich-su' ? true : isToday ? '/' : '/chup-anh/ngay'} />
      {toast.node}
      <main className="main no-nav">
        {/* Ngày cũ chỉ xem, chuyển ngày bằng ‹ › (Tùng 15/12 11:36; AC03) */}
        {!isToday && (() => { const n = dayNav(date); return <DayNavBar base="/chup-anh" date={date} prev={n.prev} next={n.next} />; })()}
        {loading && !data ? <Loading /> : !st || !ph ? null : (
          <>
            {isToday && <ReceiveFirst rows={waiting} />}
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="row between"><span className="strong">{ph.done_at ? 'Đã chụp đủ' : `Đã chụp ${count}/${need} ảnh bắt buộc`}</span>
                {ph.done_at && <span className="small strong" style={{ color: late ? 'var(--danger)' : 'var(--ink-brand)' }}>{localHM(ph.done_at)}{late ? ' · trễ' : ' · đúng giờ'}</span>}</div>
              <span className="small muted">Chụp từ {st.photo_from || '07:00'} đến {st.photo_until || '08:00'}. Chụp sau giờ đó hoặc không chụp thì app báo chủ cơ sở.</span>
            </section>
            {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
            {PHOTO_KINDS.map((k) => {
              const p = ph.photos[k.kind];
              return (
                <section key={k.kind} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="row between"><span className="strong">{k.title}{k.optional ? <span className="xs muted"> · không bắt buộc</span> : null}</span>{p && <span className="xs muted">{localHM(p.at)} · {p.by}</span>}</div>
                  <span className="xs muted">{k.hint}</span>
                  {p ? <button type="button" className="photo-tap" disabled={!urls[p.path]} onClick={() => setOpen(k.kind)} aria-label={`Xem ảnh ${k.title} toàn màn hình`}>
                      <div style={{ height: 180, borderRadius: 14, background: `#dfe5e1 center / cover no-repeat ${urls[p.path] ? `url("${urls[p.path]}")` : ''}` }} />
                      {urls[p.path] && <span className="photo-zoom"><Icon name="expand" size={16} sw={2} /></span>}
                    </button>
                    : !isToday ? <span className="small muted">Ngày {ddmm(date)} không có ảnh này.</span> : null}
                  {isToday && (
                    <div className="row" style={{ gap: 8 }}>
                      <button type="button" className="btn secondary" style={{ flex: 1 }} disabled={!!busy} onClick={() => { setWant(k.kind); gallery.current?.click(); }}>Chọn ảnh có sẵn</button>
                      <button type="button" className={p ? 'btn secondary' : 'btn'} style={{ flex: 1 }} disabled={!!busy} onClick={() => { setWant(k.kind); input.current?.click(); }}>
                        <Icon name="plus" size={18} /> {busy === k.kind ? 'Đang tải ảnh…' : p ? 'Chụp lại' : 'Chụp ảnh'}
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
            {open && shown.length > 0 && <PhotoViewer photos={shown} start={Math.max(0, shown.findIndex((x) => x.kind === open))} onClose={() => setOpen(null)} />}
            <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
            {/* Chọn ảnh có sẵn trong máy (Tùng 09/12 18:01): không có capture nên điện thoại mở thư viện ảnh */}
            <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
            {isToday && <section className="card tight"><RecallLink to="/chup-anh/ngay" /></section>}
            {!isToday && <p className="xs muted" style={{ margin: '0 4px' }}>Ngày cũ chỉ để xem, không chụp thêm được.</p>}
            {canManage && (!isToday || params.get('from') === 'lich-su') && <PhotoRecords outletId={outlet.id} date={date} />}
            {isToday && ph.done_at && <button className="btn lg block" onClick={() => nav('/')}>Xong, về Trang chủ</button>}
          </>
        )}
      </main>
    </div>
  );
}

/**
 * Chủ, admin (Tùng 21/12 11:22): từng ảnh của ngày, kể cả ảnh đã thay, gỡ; bấm mở chi tiết để xem ảnh cũ, Thay ảnh, Gỡ ảnh.
 * Đọc từ fn_history (chỉ chủ, admin) của đúng ngày đó.
 */
function PhotoRecords({ outletId, date }: { outletId: string; date: string }) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  useEffect(() => { fetchHistory(outletId, date, date).then((r) => setRows(r.filter((x) => x.kind === 'photo'))).catch(() => setRows([])); }, [outletId, date]);
  if (!rows?.length) return null;
  return (
    <section className="card tight">
      <div className="h2" style={{ padding: '12px 0 2px' }}>Sửa ảnh, ảnh đã thay, gỡ</div>
      {rows.map((r) => (
        <Link key={r.id} to={`/lich-su/photo/${r.id}`} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="grow">
            <span className="strong">{r.title}</span>
            <span className="xs muted" style={{ display: 'block' }}>{localHM(r.at || '')} · {r.by}{STATUS_TEXT[r.status] ? ` · ${STATUS_TEXT[r.status]}` : ' · đang dùng'}{r.detail ? ` · ${r.detail}` : ''}</span>
          </span>
          <Icon name="chev" size={18} />
        </Link>
      ))}
      <span className="xs muted" style={{ display: 'block', padding: '6px 0 10px' }}>Bấm một ảnh để xem ảnh cũ, Thay ảnh (quầy, bảng hiệu) hoặc Gỡ ảnh (card).</span>
    </section>
  );
}
