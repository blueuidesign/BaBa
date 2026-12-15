import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText } from '../lib/supabase';
import { vnToday, weekdayLabel } from '../lib/format';
import { signedPhotoUrls } from '../lib/attendance';
import { fetchLabelDays, fetchPhotoDays, labelDayLines, LabelDaySum, photoDayLines, PhotoDaySum, recallFrom, RECALL_FIRST } from '../lib/recall';
import { Empty, Header, Icon, Loading } from '../components/ui';

const TONE: Record<string, string> = { ok: 'var(--ink-muted)', warn: 'var(--warn)', late: 'var(--danger)', off: 'var(--ink-muted)' };

/** Một dòng một ngày (DT02, AC02): bấm mở màn ngày đó. */
function DayRow({ to, date, l1, l2, tone, thumbs }: { to: string; date: string; l1: string; l2: string; tone: string; thumbs?: (string | undefined)[] }) {
  const today = vnToday();
  return (
    <Link to={to} className="list-row" style={{ textDecoration: 'none', color: 'inherit', alignItems: 'center', opacity: tone === 'off' ? 0.6 : 1 }}>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span className="strong">{date === today ? `Hôm nay · ${weekdayLabel(date)}` : weekdayLabel(date)}</span>
        <span className="small">{l1}</span>
        {l2 && <span className="xs" style={{ color: TONE[tone] }}>{l2}</span>}
      </span>
      {thumbs?.map((u, i) => <span key={i} aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 8, flex: 'none', background: `#dfe5e1 center / cover no-repeat ${u ? `url("${u}")` : ''}` }} />)}
      <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} />
    </Link>
  );
}

/** Danh sách các ngày, tải thêm 14 ngày mỗi lần; chỉ cơ sở đang chọn (X3 b). */
function useDays<T>(load: (oid: string, from: string, to: string) => Promise<T>) {
  const { outlet, dataVersion } = useApp();
  const [pages, setPages] = useState(1);
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setPages(1); setData(null); }, [outlet?.id]);
  useEffect(() => {
    if (!outlet || outlet.model === 'KITCHEN') return;
    let live = true;
    setErr(null);
    load(outlet.id, recallFrom(pages), vnToday())
      .then((d) => live && setData(d))
      .catch((e) => live && setErr(`Chưa tải được: ${errorText(e)}. Kiểm tra mạng rồi mở lại.`));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet?.id, pages, dataVersion]);
  return { data, err, more: recallFrom(pages) > RECALL_FIRST ? () => setPages((p) => p + 1) : null };
}

function Shell({ title, back, children }: { title: string; back: string; children: React.ReactNode }) {
  const { outlet } = useApp();
  if (!outlet) return null;
  return (
    <div className="screen">
      <Header title={title} sub={outlet.name} back={back} />
      <main className="main no-nav">
        {outlet.model === 'KITCHEN'
          ? <Empty icon="history" title="Bếp không có bước này" text="Chọn một chi nhánh để xem."><Link to="/co-so" className="btn secondary">Đổi cơ sở</Link></Empty>
          : children}
      </main>
    </div>
  );
}

function Foot({ what, more }: { what: string; more: (() => void) | null }) {
  const { canManage } = useApp();
  return (
    <>
      {more && <button type="button" className="btn secondary block" onClick={more}>Xem thêm 14 ngày</button>}
      <p className="xs muted" style={{ margin: '4px 4px 0' }}>
        Bước {what} có từ 10/12 nên danh sách dừng ở 10/12.{canManage ? ' Chỉ hiện cơ sở đang chọn; muốn xem chi nhánh khác thì đổi cơ sở.' : ''}
      </p>
    </>
  );
}

/** DT02 · Dán tem các ngày */
export function LabelDays() {
  const { data, err, more } = useDays(fetchLabelDays);
  const today = vnToday();
  return (
    <Shell title="Dán tem · các ngày" back="/dan-tem">
      {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
      {!data && !err ? <Loading /> : data && (
        <>
          <section className="card tight">
            {data.map((d: LabelDaySum) => {
              const x = labelDayLines(d, d.date === today);
              return <DayRow key={d.date} to={d.date === today ? '/dan-tem' : `/dan-tem?d=${d.date}`} date={d.date} {...x} />;
            })}
          </section>
          <Foot what="Dán tem" more={more} />
        </>
      )}
    </Shell>
  );
}

/** AC02 · Ảnh cơ sở các ngày: kèm ảnh nhỏ quầy, bảng hiệu */
export function PhotoDays() {
  const { data, err, more } = useDays(fetchPhotoDays);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const today = vnToday();
  const paths = (data?.days || []).flatMap((d) => [d.quay, d.bang_hieu]).filter((p): p is string => !!p);
  const key = paths.join('|');
  useEffect(() => {
    const missing = paths.filter((p) => !urls[p]);
    if (missing.length) signedPhotoUrls(missing).then((u) => setUrls((old) => ({ ...u, ...old }))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <Shell title="Ảnh cơ sở · các ngày" back="/chup-anh">
      {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
      {!data && !err ? <Loading /> : data && (
        <>
          <section className="card tight">
            {data.days.map((d: PhotoDaySum) => {
              const x = photoDayLines(d, data.until, d.date === today);
              const thumbs = d.quay || d.bang_hieu ? [d.quay ? urls[d.quay] : undefined, d.bang_hieu ? urls[d.bang_hieu] : undefined] : undefined;
              return <DayRow key={d.date} to={d.date === today ? '/chup-anh' : `/chup-anh?d=${d.date}`} date={d.date} {...x} thumbs={thumbs} />;
            })}
          </section>
          <Foot what="Chụp ảnh" more={more} />
        </>
      )}
    </Shell>
  );
}

/** Thanh ‹ ngày › ở màn một ngày cũ (DT03, AC03) */
export function DayNavBar({ base, date, prev, next }: { base: string; date: string; prev: string | null; next: string | null }) {
  const today = vnToday();
  const href = (d: string) => (d === today ? base : `${base}?d=${d}`);
  const btn = (to: string | null, label: string, icon: string) => to
    ? <Link to={href(to)} replace aria-label={label} className="btn secondary" style={{ width: 44, minHeight: 40, padding: 0 }}><Icon name={icon} size={18} /></Link>
    : <span aria-hidden="true" className="btn secondary" style={{ width: 44, minHeight: 40, padding: 0, opacity: 0.35 }}><Icon name={icon} size={18} /></span>;
  return (
    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
      {btn(prev, 'Ngày trước', 'back')}
      <span className="strong" style={{ flex: 1, textAlign: 'center' }}>{weekdayLabel(date)}</span>
      {btn(next, 'Ngày sau', 'chev')}
    </div>
  );
}

/** Dòng "Xem các ngày trước ›" (DT01, AC01) */
export function RecallLink({ to }: { to: string }) {
  return (
    <Link to={to} className="list-row" style={{ textDecoration: 'none', color: 'var(--ink-brand)', fontWeight: 600, borderBottom: 0 }}>
      <span className="grow">Xem các ngày trước</span><Icon name="chev" size={18} />
    </Link>
  );
}
