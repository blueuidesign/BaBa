import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';

export type ViewerPhoto = { url: string; title: string; sub?: string };

/**
 * Xem ảnh toàn màn hình (Tùng 21/12/2026): bấm một ảnh để mở, vuốt trái/phải sang ảnh khác,
 * chụm hai ngón hoặc chạm hai lần để phóng to, kéo để xem chỗ khác khi đang phóng to.
 * Đóng bằng nút X, nút Quay lại của điện thoại, hoặc phím Esc. App khóa phóng to của trình duyệt
 * (`user-scalable=no` trong index.html) nên phóng to làm ở đây.
 */
export function PhotoViewer({ photos, start, onClose }: { photos: ViewerPhoto[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(Math.min(Math.max(start, 0), photos.length - 1));
  const [t, setT] = useState({ s: 1, x: 0, y: 0 });
  const [dragX, setDragX] = useState(0);
  const [anim, setAnim] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const imgEl = useRef<HTMLImageElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef<{ mode: 'none' | 'swipe' | 'pan' | 'pinch'; sx: number; sy: number; t0: typeof t; d0: number; mx: number; my: number; moved: boolean }>({ mode: 'none', sx: 0, sy: 0, t0: t, d0: 1, mx: 0, my: 0, moved: false });
  const lastTap = useRef(0);
  const closing = useRef(false);
  const many = photos.length > 1;

  // Nút Quay lại của điện thoại đóng ảnh, không rời màn đang xem.
  useEffect(() => {
    window.history.pushState({ ...(window.history.state || {}), photoViewer: true }, '');
    const onPop = () => { closing.current = true; onClose(); };
    window.addEventListener('popstate', onPop);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function close() {
    if (closing.current) return;
    closing.current = true;
    if (window.history.state?.photoViewer) window.history.back(); else onClose();
  }

  function go(n: number) {
    if (n < 0 || n >= photos.length) return;
    setAnim(true); setI(n); setT({ s: 1, x: 0, y: 0 }); setDragX(0);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === 'ArrowRight') go(i + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** Giữ ảnh không trôi ra ngoài khung khi đang phóng to. */
  function clamp(n: { s: number; x: number; y: number }) {
    const r = box.current?.getBoundingClientRect();
    const s = Math.min(Math.max(n.s, 1), 5);
    if (!r || s === 1) return { s: 1, x: 0, y: 0 };
    // Tính theo khung ảnh đang hiện (ảnh ngang thì thấp hơn khung) để không kéo lộ nền đen.
    const iw = imgEl.current?.offsetWidth || r.width, ih = imgEl.current?.offsetHeight || r.height;
    const mx = Math.max(0, (iw * s - r.width) / 2), my = Math.max(0, (ih * s - r.height) / 2);
    return { s, x: Math.min(Math.max(n.x, -mx), mx), y: Math.min(Math.max(n.y, -my), my) };
  }
  /** Phóng to quanh một điểm (tọa độ màn hình) để chỗ đang chạm đứng yên. */
  function zoomAt(cur: typeof t, s: number, px: number, py: number) {
    const r = box.current!.getBoundingClientRect();
    const cx = px - (r.left + r.width / 2), cy = py - (r.top + r.height / 2);
    const k = s / cur.s;
    return clamp({ s, x: cx - (cx - cur.x) * k, y: cy - (cy - cur.y) * k });
  }

  function down(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setAnim(false);
    const p = [...pts.current.values()];
    if (p.length === 2) {
      const d0 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1;
      g.current = { mode: 'pinch', sx: 0, sy: 0, t0: t, d0, mx: (p[0].x + p[1].x) / 2, my: (p[0].y + p[1].y) / 2, moved: true };
      setDragX(0);
    } else if (p.length === 1) {
      g.current = { mode: t.s > 1 ? 'pan' : 'swipe', sx: e.clientX, sy: e.clientY, t0: t, d0: 1, mx: 0, my: 0, moved: false };
    }
  }
  function move(e: React.PointerEvent) {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const st = g.current;
    if (st.mode === 'pinch') {
      const p = [...pts.current.values()];
      if (p.length < 2) return;
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2;
      const z = zoomAt(st.t0, Math.min(Math.max(st.t0.s * (d / st.d0), 1), 5), st.mx, st.my);
      setT(clamp({ s: z.s, x: z.x + (mx - st.mx), y: z.y + (my - st.my) }));
      return;
    }
    const dx = e.clientX - st.sx, dy = e.clientY - st.sy;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) st.moved = true;
    if (st.mode === 'pan') setT(clamp({ s: st.t0.s, x: st.t0.x + dx, y: st.t0.y + dy }));
    else if (st.mode === 'swipe' && many) {
      // Ảnh đầu, ảnh cuối kéo nặng tay để biết là hết ảnh.
      const edge = (i === 0 && dx > 0) || (i === photos.length - 1 && dx < 0);
      setDragX(edge ? dx / 3 : dx);
    }
  }
  function up(e: React.PointerEvent) {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.delete(e.pointerId);
    const st = g.current;
    if (st.mode === 'pinch') {
      // Nhấc một ngón: ngón còn lại tiếp tục kéo ảnh.
      const rest = [...pts.current.values()][0];
      g.current = rest ? { mode: t.s > 1 ? 'pan' : 'none', sx: rest.x, sy: rest.y, t0: t, d0: 1, mx: 0, my: 0, moved: true } : { ...st, mode: 'none' };
      if (t.s < 1.05) setT({ s: 1, x: 0, y: 0 });
      return;
    }
    if (pts.current.size) return;
    const dx = e.clientX - st.sx;
    g.current = { ...st, mode: 'none' };
    if (st.mode === 'swipe') {
      setAnim(true);
      const w = box.current?.clientWidth || 360;
      if (many && Math.abs(dx) > Math.min(80, w * 0.2)) {
        if (dx < 0 && i < photos.length - 1) return go(i + 1);
        if (dx > 0 && i > 0) return go(i - 1);
      }
      setDragX(0);
    }
    if (!st.moved) {
      // Chạm hai lần: phóng to 2,5 lần ở chỗ chạm, chạm hai lần nữa thì trả về.
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        setAnim(true);
        setT(t.s > 1 ? { s: 1, x: 0, y: 0 } : zoomAt(t, 2.5, e.clientX, e.clientY));
      } else lastTap.current = now;
    }
  }
  function cancel(e: React.PointerEvent) {
    pts.current.delete(e.pointerId);
    if (!pts.current.size) { g.current = { ...g.current, mode: 'none' }; setAnim(true); setDragX(0); }
  }
  function wheel(e: React.WheelEvent) {
    setAnim(false);
    setT(zoomAt(t, Math.min(Math.max(t.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1), 5), e.clientX, e.clientY));
  }

  const p = photos[i];
  if (!p) return null;
  return (
    <div className="pv" role="dialog" aria-modal="true" aria-label={`Ảnh ${p.title}`}>
      <div className="pv-top">
        <button type="button" className="pv-btn" onClick={close} aria-label="Đóng ảnh"><Icon name="x" size={22} sw={2} /></button>
        <div className="pv-cap">
          <span className="pv-title">{p.title}</span>
          {p.sub && <span className="pv-sub">{p.sub}</span>}
        </div>
        {many ? <span className="pv-count">{i + 1}/{photos.length}</span> : <span style={{ width: 40 }} />}
      </div>
      <div ref={box} className="pv-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onWheel={wheel}>
        <img ref={imgEl} key={p.url} src={p.url} alt={p.title} draggable={false} className="pv-img"
          style={{ transform: `translate(${t.x + dragX}px, ${t.y}px) scale(${t.s})`, transition: anim ? 'transform .2s ease' : 'none' }} />
      </div>
      {many && (
        <>
          <button type="button" className="pv-btn pv-nav pv-prev" disabled={i === 0} onClick={() => go(i - 1)} aria-label="Ảnh trước"><Icon name="back" size={24} sw={2} /></button>
          <button type="button" className="pv-btn pv-nav pv-next" disabled={i === photos.length - 1} onClick={() => go(i + 1)} aria-label="Ảnh sau"><Icon name="chev" size={24} sw={2} /></button>
        </>
      )}
      <div className="pv-foot">
        {many && <div className="pv-dots">{photos.map((_, k) => <button key={k} type="button" className={k === i ? 'on' : ''} onClick={() => go(k)} aria-label={`Ảnh ${k + 1}`} />)}</div>}
        <span className="pv-hint">{t.s > 1 ? 'Kéo để xem chỗ khác · chạm hai lần để thu nhỏ' : many ? 'Vuốt để xem ảnh khác · chụm hai ngón để phóng to' : 'Chụm hai ngón hoặc chạm hai lần để phóng to'}</span>
      </div>
    </div>
  );
}
