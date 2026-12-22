import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { useBack } from '../lib/back';
import { errorText } from '../lib/supabase';
import { uuid, vnToday } from '../lib/format';
import { cancelReminder, DAY_CHIP, dayName, fetchReminders, saveReminder, weekdayOf, type Reminder } from '../lib/reminders';
import { confirmDialog, Empty, Header, Icon, Loading } from '../components/ui';
import { ReminderBody } from '../components/ReminderCard';

const dayStyle = (on: boolean, today: boolean): React.CSSProperties => ({
  height: 40, borderRadius: 10, border: 0, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', font: 'inherit', fontSize: 14, fontWeight: 600,
  background: on ? 'var(--brand)' : 'var(--bg-200)', color: on ? '#fff' : 'var(--ink-muted)', outline: today ? '2px solid var(--brand)' : undefined, outlineOffset: 2
});
const grid7: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 };

/** Chi nhánh người này đặt lịch nhắc được: chi nhánh mình quản lý, không tính bếp */
function useMyBranches() {
  const { outlets, isAdmin } = useApp();
  return outlets.filter((o) => o.model !== 'KITCHEN' && (isAdmin || o.role === 'owner' || o.role === 'admin'));
}

/** Lịch nhắc trong tuần (NL01; Tùng 22/12/2026): ai cũng xem được; chủ cơ sở và admin thêm, sửa, ngừng. */
export default function Reminders() {
  const { outlets, viewIds } = useApp();
  const mine = useMyBranches();
  const back = useBack('/');
  const { data, loading, error, reload } = useLoad(() => fetchReminders(), []);
  const wd = weekdayOf(vnToday());
  const list = (data || []).filter((r) => r.outlet_ids.some((o) => viewIds.includes(o)));
  const canEdit = (r: Reminder) => r.outlet_ids.every((o) => mine.some((m) => m.id === o));
  const none = DAY_CHIP.map((_, i) => i + 2).filter((d) => !list.some((r) => r.weekdays.includes(d)));
  const add = mine.length > 0;
  return (
    <div className="screen">
      <Header title="Lịch nhắc" sub="Chỉ để nhắc, không cần báo cáo" back={back}
        right={add ? <Link to="/lich-nhac/moi" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4, minHeight: 44 }}><Icon name="plus" size={18} />Thêm</Link> : undefined} />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : error ? (
          <Empty icon="warn" title="Chưa tải được lịch nhắc" text={`${error}. Kiểm tra mạng rồi tải lại.`}><button className="btn secondary" onClick={reload}>Tải lại</button></Empty>
        ) : list.length === 0 ? (
          <Empty icon="calendar" title="Chưa có việc nhắc nào" text={add ? 'Thêm việc cần nhớ theo thứ trong tuần, app hiện trên Trang chủ của chi nhánh.' : 'Chủ cơ sở đặt lịch thì việc nhắc hiện ở đây và trên Trang chủ.'}>
            {add ? <Link to="/lich-nhac/moi" className="btn">Thêm nhắc việc</Link> : <Link to="/" className="btn secondary">Về Trang chủ</Link>}
          </Empty>
        ) : (
          <>
            {list.map((r) => (
              <section key={r.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={grid7}>{DAY_CHIP.map((d, i) => <span key={d} style={dayStyle(r.weekdays.includes(i + 2), wd === i + 2)}>{d}</span>)}</div>
                <ReminderBody r={r} />
                <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <span className="small muted">{outlets.filter((o) => r.outlet_ids.includes(o.id)).map((o) => o.name).join(', ')}</span>
                  {canEdit(r) && <Link to={`/lich-nhac/${r.id}`} className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', padding: '6px 0', whiteSpace: 'nowrap' }}>Sửa ›</Link>}
                </div>
              </section>
            ))}
            <span className="small muted" style={{ padding: '0 4px' }}>
              Hôm nay là {dayName(wd)} (ô có viền).{none.length > 0 && ` Chưa có việc nhắc: ${none.map(dayName).join(', ')}.`} Việc có giờ thì app gửi thông báo cho người đã chấm công.
            </span>
          </>
        )}
      </main>
    </div>
  );
}

/** Thêm, sửa nhắc việc (NL02) */
export function ReminderEdit() {
  const { id } = useParams();
  const back = useBack('/lich-nhac');
  const { data, loading, error, reload } = useLoad(() => fetchReminders(), [id]);
  const isNew = !id;
  const r = (data || []).find((x) => x.id === id);
  if (!isNew && !r) {
    return (
      <div className="screen">
        <Header title="Sửa nhắc việc" back={back} />
        <main className="main no-nav">
          {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được nhắc việc" text={`${error}. Kiểm tra mạng rồi tải lại.`}><button className="btn secondary" onClick={reload}>Tải lại</button></Empty>
            : <Empty icon="calendar" title="Không còn nhắc việc này" text="Nhắc việc vừa được sửa hoặc ngừng ở máy khác."><Link to="/lich-nhac" className="btn secondary">Xem Lịch nhắc</Link></Empty>}
        </main>
      </div>
    );
  }
  return <Form key={id || 'new'} r={r} />;
}

function Form({ r }: { r?: Reminder }) {
  const { viewIds, bump } = useApp();
  const mine = useMyBranches();
  const back = useBack('/lich-nhac');
  const [days, setDays] = useState<number[]>(r?.weekdays || []);
  const [timed, setTimed] = useState(r ? !!r.at : true);
  const [at, setAt] = useState(r?.at || '');
  const [label, setLabel] = useState(r?.at_label || '');
  const [items, setItems] = useState<string[]>(r?.items || ['']);
  const [note, setNote] = useState(r?.note || '');
  const [oids, setOids] = useState<string[]>(r?.outlet_ids || mine.filter((o) => viewIds.includes(o.id)).map((o) => o.id));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [clientId, setClientId] = useState(uuid);
  // Đổi nội dung sau một lần lưu lỗi thì là lần lưu khác, cần mã mới để máy chủ không coi là gửi lại
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setErr(null); setClientId(uuid()); };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const denied = mine.length === 0 || (!!r && !r.outlet_ids.every((o) => mine.some((m) => m.id === o)));
  const title = r ? 'Sửa nhắc việc' : 'Thêm nhắc việc';

  if (denied) return (
    <div className="screen"><Header title={title} back={back} /><main className="main no-nav">
      <Empty icon="warn" title="Bạn chỉ xem được nhắc việc này" text="Chủ của mọi chi nhánh đang được nhắc hoặc admin mới sửa được."><Link to="/lich-nhac" className="btn secondary">Xem Lịch nhắc</Link></Empty>
    </main></div>
  );

  async function save() {
    const clean = items.map((x) => x.trim()).filter(Boolean);
    const miss = !days.length ? 'Chưa chọn ngày nhắc. Bấm vào thứ cần nhắc ở trên.' : timed && !at ? 'Chưa chọn giờ nhắc. Chọn giờ, hoặc chuyển sang Lúc vắng khách.'
      : !clean.length ? 'Chưa ghi việc cần nhắc. Ghi ít nhất một việc.' : !oids.length ? 'Chưa chọn chi nhánh. Chọn ít nhất một chi nhánh để nhắc.' : null;
    if (miss) return setErr(miss);
    setBusy(true); setErr(null);
    try {
      await saveReminder({ id: r?.id, client_id: clientId, weekdays: [...days].sort((a, b) => a - b), at: timed ? at : null, at_label: timed ? label.trim() || null : null, items: clean, note: note.trim() || null, outlet_ids: oids });
      bump(); back();
    } catch (e) { setErr(errorText(e)); setBusy(false); }
  }
  async function stop() {
    if (!(await confirmDialog({ title: 'Ngừng nhắc việc này?', text: 'Việc này không hiện trên Trang chủ và không gửi thông báo nữa, ở mọi chi nhánh đang được nhắc.', ok: 'Ngừng nhắc', danger: true }))) return;
    setBusy(true); setErr(null);
    try { await cancelReminder(r!.id); bump(); back(); } catch (e) { setErr(errorText(e)); setBusy(false); }
  }

  return (
    <div className="screen">
      <Header title={title} sub="Lịch nhắc" back={back} />
      <main className="main no-nav with-bar">
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="field"><span className="label">Ngày nhắc</span>
            <div style={grid7}>{DAY_CHIP.map((d, i) => <button key={d} type="button" aria-pressed={days.includes(i + 2)} aria-label={dayName(i + 2)} style={{ ...dayStyle(days.includes(i + 2), false), height: 44, cursor: 'pointer' }} onClick={() => edit(setDays)(toggle(days, i + 2))}>{d}</button>)}</div>
          </div>
          <div className="field"><span className="label">Lúc nào</span>
            <div className="seg"><button type="button" className={timed ? 'on' : ''} onClick={() => edit(setTimed)(true)}>Theo giờ</button><button type="button" className={timed ? '' : 'on'} onClick={() => edit(setTimed)(false)}>Lúc vắng khách</button></div>
            {timed && <>
              <input className="input sm num" type="time" aria-label="Giờ nhắc" style={{ width: 160 }} value={at} onChange={(e) => edit(setAt)(e.target.value)} />
              <input className="input sm" aria-label="Ghi thêm về lúc làm" placeholder="Ví dụ: sau khi dọn hàng" maxLength={60} value={label} onChange={(e) => edit(setLabel)(e.target.value)} />
            </>}
            <span className="xs muted">{timed ? 'Tới giờ, app gửi thông báo cho người đã chấm công ở chi nhánh.' : 'Chỉ hiện trên Trang chủ, không gửi thông báo.'}</span>
          </div>
          <div className="field"><span className="label">Việc cần nhắc</span>
            {items.map((x, i) => (
              <div key={i} className="row" style={{ gap: 4 }}>
                <input className="input sm" aria-label={`Việc ${i + 1}`} placeholder="Ví dụ: Ngâm hạt điều" maxLength={120} style={{ flex: 1, minWidth: 0 }} value={x} onChange={(e) => edit(setItems)(items.map((y, k) => (k === i ? e.target.value : y)))} />
                {items.length > 1 && <button type="button" className="icon-btn" aria-label={`Bỏ việc ${i + 1}`} onClick={() => edit(setItems)(items.filter((_, k) => k !== i))}><Icon name="x" size={18} /></button>}
              </div>
            ))}
            {items.length < 10 && <button type="button" className="btn quiet" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => edit(setItems)([...items, ''])}>+ Thêm việc</button>}
          </div>
          <label className="field"><span className="label">Ghi chú (không bắt buộc)</span>
            <input className="input sm" maxLength={200} value={note} onChange={(e) => edit(setNote)(e.target.value)} />
          </label>
          <div className="field"><span className="label">Nhắc ở chi nhánh</span>
            <div className="chips wrap">{mine.map((o) => <button key={o.id} type="button" aria-pressed={oids.includes(o.id)} className={`chip ${oids.includes(o.id) ? 'on' : ''}`} onClick={() => edit(setOids)(toggle(oids, o.id))}>{o.name}</button>)}</div>
          </div>
        </section>
        {r && <button className="btn quiet" style={{ color: 'var(--danger)' }} disabled={busy} onClick={stop}>Ngừng nhắc việc này</button>}
      </main>
      <div className="bar no-nav">
        {err && <div className="err" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
        <button className="btn lg block" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
      </div>
    </div>
  );
}
