import { useEffect, type ReactNode } from 'react';
import { ddmm, timeHM } from '../lib/format';
import { Header, Icon } from './ui';
import { PART_NAME, type DayEndStep } from '../lib/dayDraft';

/** Dòng "Đã lưu tạm" ở đầu mỗi bước (LT02); bấm để xem các phần. */
export function DraftLine({ at, failed, text, onParts }: { at: string | null; failed: boolean; /** Lời thay thế (Kiểm tiền không lưu tạm) */ text?: string; onParts: () => void }) {
  return (
    <div className="row between xs" style={{ gap: 8 }}>
      <span className="row" style={{ gap: 5, color: failed ? 'var(--danger)' : 'var(--ink-muted)', minWidth: 0 }} role={failed ? 'alert' : undefined}>
        {!text && <Icon name={failed ? 'warn' : 'phone'} size={15} />}
        <span>{text || (failed ? 'Máy này không cho lưu tạm. Nhập và lưu trong một lần, đừng đóng app.' : at ? `Đã lưu tạm trên máy này lúc ${timeHM(at)}` : 'Nhập tới đâu, máy giữ tới đó')}</span>
      </span>
      <button type="button" className="xs strong" style={{ border: 0, background: 'none', padding: '6px 0', color: 'var(--ink-brand)', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={onParts}>Các phần ›</button>
    </div>
  );
}

/** Danh sách các phần của Ghi cuối ngày (LT01): mở lại khi đang nhập dở, chạm phần nào mở phần đó. */
export function DayEndParts({ outletName, back, date, at, editing, note, ready, rows, recount, changes, since, onOpen, onContinue, onRestart }: {
  outletName: string; /** Đang có số tiền chưa lưu thì hỏi trước khi thoát */ back: string | (() => void); date: string; at: string | null; editing: boolean; /** Lời nhắc giờ đếm cũ (SB02) */ note?: ReactNode; /** Không còn phần nào thiếu */ ready?: boolean;
  rows: { step: DayEndStep; state: 'done' | 'now' | 'todo'; text: string; review?: boolean }[];
  /** Vừa thoát ra hoặc két đã đổi: phải đếm lại tiền (KF03) */ recount?: boolean;
  /** Những gì đổi từ lúc nhập dở (LT05, Tùng 22/12 21:43); since: giờ nhập dở */ changes: string[]; since: string | null;
  onOpen: (s: DayEndStep) => void; onContinue: () => void; onRestart: () => void;
}) {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const warn = changes.length > 0;
  const dot = (s: 'done' | 'now' | 'todo'): ReactNode => (
    <span style={{ width: 26, height: 26, borderRadius: 13, flexShrink: 0, display: 'grid', placeItems: 'center',
      ...(s === 'done' ? { background: 'var(--brand)', color: '#fff' } : { border: s === 'now' ? '2px solid var(--brand)' : '1.5px solid var(--border)' }) }}>
      {s === 'done' ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        : s === 'now' ? <span style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--brand)' }} /> : null}
    </span>
  );
  return (
    <div className="screen fit">
      <Header title={editing ? 'Sửa ghi cuối ngày' : 'Ghi cuối ngày'} sub={`${outletName} · ${ddmm(date)}`} back={back} />
      <main className="main with-bar">
        {note}
        {at && (
          <div className="alert warn small" role="status"><Icon name="phone" size={20} />
            <span><b>{recount ? 'Phải đếm lại tiền, số cũ không giữ.' : editing ? 'Bạn đang sửa dở.' : 'Bạn đang nhập dở.'}</b> {recount ? 'Các phần khác nhập' : 'Số nhập'} tới {timeHM(warn && since ? since : at)} vẫn còn trên máy này, chưa gửi đi. Hết hôm nay sẽ tự xóa.</span></div>
        )}
        {warn && (
          <section className="card" role="alert" style={{ borderColor: 'var(--danger)' }}>
            <div className="row" style={{ gap: 8, color: 'var(--danger)' }}><Icon name="warn" size={20} sw={2} /><span className="strong">Có thay đổi từ lúc bạn nhập dở{since ? ` (${timeHM(since)})` : ''}</span></div>
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>{changes.map((c) => <li key={c} className="small">{c}</li>)}</ul>
            <span className="small muted">Số bạn đã nhập vẫn giữ nguyên. Xem lại phần có chữ “Cần xem lại” trước khi lưu.</span>
          </section>
        )}
        <section className="card tight">
          {rows.map((r, i) => (
            <button type="button" key={r.step} className="row" onClick={() => onOpen(r.step)}
              style={{ width: '100%', gap: 12, minHeight: 60, padding: '8px 0', border: 0, borderTop: i ? '1px solid var(--border)' : 0, background: 'none', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
              {dot(r.state)}
              <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span className="strong">{PART_NAME[r.step]}</span><span className="small" style={{ color: recount && r.step === 4 ? 'var(--danger)' : 'var(--ink-muted)' }}>{r.text}</span></span>
              {r.review && <span className="small strong" style={{ color: 'var(--danger)', whiteSpace: 'nowrap', flex: 'none' }}>Cần xem lại</span>}
              <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} />
            </button>
          ))}
        </section>
        <span className="small muted">Chạm phần nào thì mở thẳng phần đó. Các phần khác giữ nguyên.</span>
      </main>
      <div className="bar">
        <div className="row" style={{ gap: 8 }}>
          {at && <button type="button" className="btn secondary lg" style={{ flex: 1, whiteSpace: 'nowrap', padding: '0 8px' }} onClick={onRestart}>{editing ? 'Bỏ sửa' : 'Nhập lại từ đầu'}</button>}
          <button type="button" className="btn lg" style={{ flex: 1 }} onClick={onContinue}>{warn ? 'Đã xem, làm tiếp' : recount ? 'Đếm lại tiền' : editing && ready ? 'Xem lại và lưu' : 'Làm tiếp'}</button>
        </div>
      </div>
    </div>
  );
}
