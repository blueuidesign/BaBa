import { useEffect, useRef, useState } from 'react';
import { errorText } from '../lib/supabase';
import { signedPhotoUrls, uploadAttendancePhoto } from '../lib/attendance';
import { uuid } from '../lib/format';
import { Icon } from './ui';

/** Ảnh của một lần chấm công: chụp bằng máy ảnh (không chọn ảnh có sẵn), thu nhỏ rồi tải lên. */
export function AttendancePhotos({ outletId, date, eventId, paths, need, onAdded }:
  { outletId: string; date: string; eventId: string; paths: string[]; need: number; onAdded: (path: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = paths.join('|');
  useEffect(() => {
    let live = true;
    const missing = paths.filter((p) => !urls[p]);
    if (missing.length) signedPhotoUrls(missing).then((u) => { if (live) setUrls((old) => ({ ...u, ...old })); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setErr(null); setBusy(true);
    try {
      const path = await uploadAttendancePhoto(outletId, date, eventId, file, uuid());
      setUrls((old) => ({ ...old, [path]: URL.createObjectURL(file) }));
      onAdded(path);
    } catch (e) {
      setErr(`Chưa tải được ảnh: ${errorText(e as any)}. Kiểm tra mạng rồi chụp lại.`);
    }
    setBusy(false);
    if (input.current) input.current.value = '';
    if (gallery.current) gallery.current.value = '';
  }
  const slots = Math.max(need, paths.length + (paths.length < 6 ? 1 : 0));
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
        {Array.from({ length: slots }).map((_, i) => {
          const p = paths[i];
          return p ? (
            <div key={p} style={{ height: 124, borderRadius: 14, background: `#dfe5e1 center / cover no-repeat ${urls[p] ? `url("${urls[p]}")` : ''}` }} role="img" aria-label={`Ảnh ${i + 1}`} />
          ) : (
            <button key={i} type="button" disabled={busy || i > paths.length} onClick={() => input.current?.click()}
              style={{ height: 124, borderRadius: 14, border: '1.5px dashed var(--border-strong, #b8beba)', background: 'var(--bg-100, #eceeed)', color: 'var(--ink-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, cursor: 'pointer' }}>
              <Icon name="plus" size={22} />
              <span className="small">{busy && i === paths.length ? 'Đang tải ảnh…' : `Chụp ảnh ${i + 1}`}</span>
            </button>
          );
        })}
      </div>
      {paths.length < 6 && <button type="button" className="btn secondary block" style={{ marginTop: 8 }} disabled={busy} onClick={() => gallery.current?.click()}>Chọn ảnh có sẵn</button>}
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {/* Chọn ảnh có sẵn trong máy (Tùng 09/12 18:01) */}
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {err && <span className="err">{err}</span>}
    </>
  );
}
