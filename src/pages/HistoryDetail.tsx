import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText } from '../lib/supabase';
import { ddmm, timeHM, uuid, vnd } from '../lib/format';
import { BUCKET, shrinkPhoto, signedPhotoUrls } from '../lib/attendance';
import { supabase } from '../lib/supabase';
import {
  editLink, fetchPhotoDetail, HistoryRow, isRequiredPhoto, PhotoDetail, REASONS,
  removePhoto, replacePhoto, STATUS_TEXT
} from '../lib/history';
import { Empty, Header, Icon, Loading, useToast } from '../components/ui';
import { PhotoViewer } from '../components/PhotoViewer';
import { OutView, RecordView, StartView } from '../components/HistoryViews';
import { DETAIL_KINDS, fetchDetail, fetchOutDay, fetchStartDay, type DetailKind } from '../lib/historyDetail';

/** Quay lại đúng màn trước (giữ bộ lọc, chỗ cuộn của Lịch sử); mở thẳng bằng link thì về Lịch sử. */
function useBack() {
  const nav = useNavigate();
  const loc = useLocation();
  return () => (loc.key !== 'default' ? nav(-1) : nav('/lich-su'));
}

const PHOTO_NAME: Record<string, string> = { quay: 'Ảnh quầy', bang_hieu: 'Ảnh bảng hiệu', card: 'Ảnh card' };

/** Chọn lý do (LS04): gợi ý sẵn hoặc Khác thì gõ. Trả lý do đã chọn qua onChange. */
export function ReasonPick({ value, onChange, options = REASONS }: { value: string; onChange: (v: string) => void; options?: string[] }) {
  const [other, setOther] = useState(!!value && !options.includes(value));
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <span className="small strong">Lý do (bắt buộc)</span>
      <div className="chips">
        {options.map((o) => (
          <button key={o} type="button" className={`chip ${!other && value === o ? 'on' : ''}`} onClick={() => { setOther(false); onChange(o); }}>{o}</button>
        ))}
        <button type="button" className={`chip ${other ? 'on' : ''}`} onClick={() => { setOther(true); onChange(''); }}>Khác</button>
      </div>
      {other && <input className="input" placeholder="Gõ lý do" value={value} onChange={(e) => onChange(e.target.value)} autoFocus />}
    </div>
  );
}

/**
 * Chi tiết một bản ghi ở Lịch sử (LS02, LS05; Tùng 11/12 11:19, 14:34, 14:40). Chỉ chủ cơ sở, admin.
 * Dán tem: Sửa (mở màn Dán tem chế độ sửa) và Hủy bản ghi. Ảnh quầy, bảng hiệu: Thay ảnh. Ảnh card: Gỡ ảnh.
 * Loại có màn sửa riêng: dẫn sang đó. Loại còn lại: chỉ xem.
 */
export default function HistoryDetail() {
  const { kind = '', id = '' } = useParams();
  const { outlet, canManage, bump } = useApp();
  const loc = useLocation();
  const row = (loc.state as any)?.row as HistoryRow | undefined;
  const back = useBack();
  if (!outlet) return null;
  if (!canManage)
    return (
      <div className="screen">
        <Header title="Chi tiết bản ghi" back="/tai-khoan" />
        <main className="main no-nav"><Empty icon="history" title="Chỉ chủ cơ sở xem được" text="Lịch sử bản ghi và việc sửa, hủy chỉ chủ cơ sở làm." /></main>
      </div>
    );
  if (kind === 'photo') return <PhotoView id={id} onChanged={bump} />;
  if (kind === 'start' || kind === 'out') return <DayView kind={kind} date={id} />;
  if ((DETAIL_KINDS as string[]).includes(kind)) return <FullView kind={kind as DetailKind} id={id} />;
  const link = row ? editLink(row) : null;
  return (
    <div className="screen">
      <Header title="Chi tiết bản ghi" sub={outlet.name} back={back} />
      <main className="main no-nav">
        {!row ? (
          <Empty icon="history" title="Mở lại từ danh sách" text="Màn này mở từ một dòng trong Lịch sử bản ghi.">
            <Link to="/lich-su" className="btn secondary">Về Lịch sử</Link>
          </Empty>
        ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 6 }}>
              <span className="strong">{row.title}</span>
              {row.detail && <span className="small">{row.detail}</span>}
              {row.amount != null && <span className="row between small"><span>Số tiền</span><strong className="num">{vnd(row.amount)}</strong></span>}
              <span className="xs muted">{ddmm(row.date)}{row.at ? ` · ${timeHM(row.at)}` : ''} · {row.by || '—'}{STATUS_TEXT[row.status] ? ` · ${STATUS_TEXT[row.status]}` : ''}</span>
            </section>
            {link ? (
              <section className="card" style={{ display: 'grid', gap: 8 }}>
                <span className="small muted">Loại này sửa, hủy ở màn riêng đang dùng, luật giữ như cũ.</span>
                <Link to={link.to} className="btn secondary block">{link.text}</Link>
              </section>
            ) : (
              <p className="xs muted" style={{ textAlign: 'center' }}>Loại này hiện chỉ xem ở Lịch sử, chưa sửa, hủy ở đây.</p>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function PhotoView({ id, onChanged }: { id: string; onChanged?: () => void }) {
  const { outlet } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const back = useBack();
  const [d, setD] = useState<PhotoDetail | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'replace' | 'remove'>('view');
  const [full, setFull] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [clientId] = useState(() => uuid());
  const cam = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setD(null); setMode('view');
    fetchPhotoDetail(id).then((x) => { setD(x); signedPhotoUrls([x.path]).then((u) => setUrl(u[x.path] || null)); }).catch((e) => setErr(`Chưa tải được: ${errorText(e)}.`));
  }, [id]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const active = d && !d.removed;
  const required = d ? isRequiredPhoto(d.kind) : false;
  function pick(f?: File) { if (!f) return; setFile(f); setPreview(URL.createObjectURL(f)); setErr(null); }
  async function save() {
    if (!d) return;
    if (!reason.trim()) return setErr('Chưa lưu: cần lý do.');
    setBusy(true); setErr(null);
    try {
      if (mode === 'replace') {
        if (!file) { setBusy(false); return setErr('Chưa lưu: chụp hoặc chọn ảnh mới trước.'); }
        const blob = await shrinkPhoto(file);
        const path = `${d.outlet_id}/co-so/${d.date}/${d.kind}-${clientId}.jpg`;
        const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error) throw up.error;
        const nid = await replacePhoto(d.id, path, reason.trim(), clientId);
        onChanged?.();
        nav(`/lich-su/photo/${nid}`, { replace: true });
        toast.show('Đã thay ảnh.');
      } else {
        await removePhoto(d.id, reason.trim());
        onChanged?.();
        toast.show('Đã gỡ ảnh.');
        setD(await fetchPhotoDetail(d.id));
        setMode('view');
      }
    } catch (e) { setErr(`Chưa lưu được: ${errorText(e as any)}. Kiểm tra mạng rồi bấm lại.`); }
    finally { setBusy(false); }
  }
  return (
    <div className="screen">
      <Header title="Ảnh cơ sở" sub={d ? `${outlet?.name} · ${ddmm(d.date)} · ${d.by}` : outlet?.name} back={back} />
      {toast.node}
      <main className="main no-nav with-bar">
        {!d ? (err ? <p className="err">{err}</p> : <Loading />) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 8 }}>
              <span className="row between"><span className="strong">{PHOTO_NAME[d.kind]}</span>
                {d.removed && <strong className="small" style={{ color: 'var(--warn)' }}>{d.removed.replaced_by ? 'Đã thay' : 'Đã gỡ'}</strong>}</span>
              {url ? <button type="button" className="photo-tap" onClick={() => setFull(true)} aria-label={`Xem ảnh ${PHOTO_NAME[d.kind]} toàn màn hình`}><img src={url} alt={PHOTO_NAME[d.kind]} style={{ width: '100%', borderRadius: 12, opacity: d.removed ? 0.5 : 1, display: 'block' }} /><span className="photo-zoom"><Icon name="expand" size={16} sw={2} /></span></button> : <Loading text="Đang tải ảnh…" />}
              {full && url && <PhotoViewer photos={[{ url, title: PHOTO_NAME[d.kind], sub: `${ddmm(d.date)} · ${timeHM(d.at)} · ${d.by}` }]} start={0} onClose={() => setFull(false)} />}
              <span className="xs muted">Chụp lúc {timeHM(d.at)} · {d.by}{required ? ' · ảnh bắt buộc' : ' · ảnh không bắt buộc'}</span>
              {d.removed && <span className="small">{timeHM(d.removed.at)} · {d.removed.by} {d.removed.replaced_by ? 'thay' : 'gỡ'} · "{d.removed.reason}"</span>}
              {d.removed?.replaced_by && <Link to={`/lich-su/photo/${d.removed.replaced_by}`} className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem ảnh mới ›</Link>}
              {d.replaces && <Link to={`/lich-su/photo/${d.replaces.id}`} className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem ảnh cũ đã thay ›</Link>}
            </section>
            {active && mode === 'replace' && (
              <section className="card" style={{ display: 'grid', gap: 10 }}>
                <span className="strong">Ảnh mới</span>
                {preview ? <img src={preview} alt="Ảnh mới" style={{ width: '100%', borderRadius: 12 }} /> : <span className="small muted">Chụp hoặc chọn ảnh mới. Chưa có ảnh mới thì chưa lưu được.</span>}
                <div className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => cam.current?.click()}>Chụp ảnh</button>
                  <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => gallery.current?.click()}>Chọn ảnh có sẵn</button>
                </div>
                <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
                <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
                <ReasonPick value={reason} onChange={setReason} options={['Chụp nhầm cơ sở', 'Ảnh mờ, thiếu']} />
                <span className="xs muted">Ảnh cũ vẫn giữ trong lịch sử. Việc Chụp ảnh của ngày {ddmm(d.date)} vẫn tính là đã xong.</span>
              </section>
            )}
            {active && mode === 'remove' && (
              <section className="card" style={{ display: 'grid', gap: 10 }}>
                <span className="strong">Gỡ ảnh này</span>
                <ReasonPick value={reason} onChange={setReason} options={['Chụp nhầm cơ sở', 'Ảnh mờ, thiếu']} />
                <span className="xs muted">Ảnh vẫn giữ trong lịch sử, không còn hiện ở màn Chụp ảnh.</span>
              </section>
            )}
          </>
        )}
      </main>
      {d && active && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          {mode === 'view' ? (
            required
              ? <button className="btn lg block" onClick={() => { setMode('replace'); setReason(''); }}>Thay ảnh</button>
              : <button className="btn lg block secondary" style={{ color: 'var(--danger)' }} onClick={() => { setMode('remove'); setReason(''); }}>Gỡ ảnh</button>
          ) : (
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={() => { setMode('view'); setFile(null); setPreview(null); setErr(null); }}>Thôi</button>
              <button className={`btn ${mode === 'remove' ? 'danger' : ''}`} style={{ flex: 1 }} disabled={busy || !reason.trim() || (mode === 'replace' && !file)} onClick={save}>
                {mode === 'replace' ? 'Lưu ảnh mới' : 'Gỡ ảnh'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Ghi đầu ngày, Chấm công cuối ngày của một ngày (id = ngày), như lúc nhân viên thao tác (Tùng 21/12 11:05, L1, L3) */
function DayView({ kind, date }: { kind: 'start' | 'out'; date: string }) {
  const { outlet } = useApp();
  const back = useBack();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!outlet) return;
    setData(null); setErr(null);
    (kind === 'start' ? fetchStartDay(outlet.id, date) : fetchOutDay(outlet.id, date)).then(setData).catch((e) => setErr(`Chưa tải được: ${errorText(e)}. Kiểm tra mạng rồi mở lại.`));
  }, [outlet?.id, kind, date]);
  return (
    <div className="screen">
      <Header title={kind === 'start' ? 'Ghi đầu ngày' : 'Chấm công cuối ngày'} sub={`${outlet?.name} · ${ddmm(date)}`} back={back} />
      <main className="main no-nav" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        {!data ? (err ? <p className="err">{err}</p> : <Loading />) : kind === 'start' ? <StartView data={data} date={date} /> : <OutView data={data} date={date} />}
        <p className="xs muted" style={{ textAlign: 'center' }}>Chỉ xem. Số như lúc ghi.</p>
      </main>
    </div>
  );
}

const FULL_TITLE: Record<DetailKind, string> = {
  expense: 'Chi phí', purchase: 'Phiếu nhập hàng', waste: 'Phiếu hủy hàng', count: 'Phiếu kiểm kho', batch: 'Nấu nước đường',
  cook: 'Nấu (cách cũ)', soak: 'Mẻ ngâm, luộc', cook_batch: 'Mẻ nấu', thaw: 'Rã đông', freeze: 'Cất đông'
};
/** Các loại còn lại: đủ thông tin, dòng hàng, sổ kho, người ghi, lịch sử sửa, hủy (Tùng 21/12 10:43, 11:08) */
function FullView({ kind, id }: { kind: DetailKind; id: string }) {
  const { outlet } = useApp();
  const back = useBack();
  const [d, setD] = useState<Awaited<ReturnType<typeof fetchDetail>> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setD(null); setErr(null);
    fetchDetail(kind, id).then(setD).catch((e) => setErr(`Chưa tải được: ${e.message || e}. Kiểm tra mạng rồi mở lại.`));
  }, [kind, id]);
  return (
    <div className="screen">
      <Header title={FULL_TITLE[kind]} sub={outlet?.name} back={back} />
      <main className="main no-nav" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        {!d ? (err ? <p className="err">{err}</p> : <Loading />) : <RecordView d={d} />}
      </main>
    </div>
  );
}
