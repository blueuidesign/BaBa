import { useState } from 'react';
import { ddmm, vnToday, weekdayLabel } from '../lib/format';
import { GIFT_STATE_LABEL, giftDays, giftRangeValue, giftState } from '../lib/giftPack';
import { setOrgSetting } from '../lib/settings';
import { GiftThumb } from './GiftPack';

const full = (d: string) => `${ddmm(d)}/${d.slice(0, 4)}`;

/** Thiết lập › Tặng quà mỗi đơn (thiết kế TQ05, TQ06): ngày bắt đầu, ngày kết thúc của chương trình. */
export default function GiftSetup({ outletId, from, to, canEdit, onSaved }: { outletId: string; from: string | null; to: string | null; canEdit: boolean; onSaved: (msg: string) => void }) {
  const [edit, setEdit] = useState<{ from: string; to: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const state = giftState({ from, to }, vnToday());
  const open = () => { setErr(null); setEdit({ from: from || vnToday(), to: to || '' }); };
  const bad = !edit ? null : !edit.from ? 'Chọn ngày bắt đầu.' : edit.to && edit.to < edit.from ? 'Ngày kết thúc phải từ ngày bắt đầu trở đi.' : null;

  async function save() {
    if (!edit || bad) return;
    setBusy(true); setErr(null);
    try {
      await setOrgSetting(outletId, 'cash.gift_range', giftRangeValue(edit.from, edit.to));
      setEdit(null);
      onSaved(edit.to ? `Tặng quà từ ${ddmm(edit.from)} tới hết ${ddmm(edit.to)}.` : `Tặng quà từ ${ddmm(edit.from)}, chưa có ngày kết thúc.`);
    } catch (e) { setErr(`Chưa lưu: ${(e as Error).message || 'lỗi không rõ'}.`); }
    finally { setBusy(false); }
  }

  const row = (label: string, value: string, sub: string | undefined, last?: boolean) => (
    <button type="button" disabled={!canEdit} onClick={open}
      style={{ all: 'unset', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%', minHeight: 48, padding: '6px 0', boxSizing: 'border-box', borderBottom: last ? undefined : '1px solid var(--border)', cursor: canEdit ? 'pointer' : 'default' }}>
      <span><span className="small" style={{ display: 'block' }}>{label}</span>{sub && <span className="xs muted">{sub}</span>}</span>
      <strong className="small num" style={{ whiteSpace: 'nowrap' }}>{value}{canEdit ? ' ›' : ''}</strong>
    </button>
  );

  return (
    <>
      <section className="card tight">
        <div className="row" style={{ gap: 12, padding: '12px 0 10px', borderBottom: '1px solid var(--border)' }}>
          <GiftThumb />
          <span className="grow"><span className="strong" style={{ display: 'block' }}>Tặng quà mỗi đơn</span><span className="xs muted">Mỗi đơn một phần quà</span></span>
          <span className="xs strong" style={{ padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap', background: state === 'on' ? 'var(--ok-bg)' : 'var(--bg-200)', color: state === 'on' ? 'var(--ink-brand)' : 'var(--ink-muted)' }}>{GIFT_STATE_LABEL[state]}</span>
        </div>
        {row('Ngày bắt đầu', from ? full(from) : 'Chưa đặt', undefined)}
        {row('Ngày kết thúc', to ? full(to) : 'Chưa đặt', to ? 'Tính cả ngày này' : 'Chạy tới khi đặt ngày kết thúc', true)}
        <span className="xs muted" style={{ display: 'block', padding: '4px 0 12px' }}>Áp dụng cho mọi chi nhánh. Ngoài khoảng ngày này, màn Rà soát đơn không hiện ô quà. Số quà đã tặng vẫn giữ trong báo cáo.</span>
      </section>
      {edit && (
        <>
          <div className="sheet-back" onClick={() => setEdit(null)} />
          <div className="sheet" role="dialog" aria-labelledby="gift-t">
            <h2 id="gift-t" style={{ fontSize: 18 }}>Thời gian tặng quà</h2>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="small strong">Ngày bắt đầu</span>
              <input className="input" type="date" value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} />
              <span className="xs muted">Tính cả ngày này</span>
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="row between"><label htmlFor="gift-to" className="small strong">Ngày kết thúc</label>
                {edit.to && <button type="button" className="small strong" style={{ border: 0, background: 'none', padding: '4px 0 4px 12px', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => setEdit({ ...edit, to: '' })}>Bỏ ngày kết thúc</button>}</span>
              <input id="gift-to" className="input" type="date" min={edit.from || undefined} value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} />
              <span className="xs muted">Tính cả ngày này. Để trống nếu chưa biết</span>
            </div>
            {bad ? <span className="err">{bad}</span> : (
              <div className="small" style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--bg-200)' }}>
                {edit.to ? <>Tặng trong <span className="strong">{giftDays(edit.from, edit.to)} ngày</span>, từ {weekdayLabel(edit.from)} tới hết {weekdayLabel(edit.to)}.</>
                  : <>Tặng từ {weekdayLabel(edit.from)}, chạy tới khi đặt ngày kết thúc.</>} Đơn đã ghi giữ nguyên.
              </div>
            )}
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 10 }}>
              <button type="button" className="btn secondary lg grow" onClick={() => setEdit(null)}>Đóng</button>
              <button type="button" className="btn lg grow" disabled={busy || !!bad} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
