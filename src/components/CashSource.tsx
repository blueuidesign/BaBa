import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ddmm, vnd } from '../lib/format';
import { atText, beforeAnchor, money, type FundPlace } from '../lib/fund';
import { FundOption } from './FundBits';

/**
 * Nguồn tiền của khoản chi, phiếu nhập (0177, Tùng 14/12 10:48, thiết kế NT01–NT05).
 * till = Tiền két: trừ vào tiền két, hiện ở Kiểm tiền. outside = Không lấy từ két: không trừ két.
 * Mặc định theo vai trò ở cơ sở đang ghi (máy chủ quyết định, fn_cash_source_default): chủ cơ sở và admin Không lấy từ két, nhân viên Tiền két.
 * Cờ org_cash_settings.expense_cash_source_on tắt thì không hiện ô, máy chủ tính như cũ.
 *
 * Có quỹ chủ cơ sở (0204, cờ fund_on; Tùng 23/12 10:35, 10:46, 10:47; QY11, QY13–QY15):
 * - Chủ có ba nguồn: Từ két · Tài khoản (quỹ cơ sở) · Tiền mặt (quỹ cơ sở). App không chọn sẵn, chủ chọn rồi mới lưu được (Tùng 23/12 10:47, 14:13; bỏ "chọn sẵn Tài khoản" lúc 14:05).
 * - Bếp không có két: chọn Từ két thì phải chọn két chi nhánh đã trả.
 * - Nhân viên chỉ ghi được khoản lấy từ két (máy chủ cũng chặn).
 * - Khoản có trước lần kiểm quỹ gần nhất: mặc định không trừ quỹ thêm, chủ đổi được.
 */
export type CashSource = 'till' | 'outside';
export type CashChoice = 'till' | FundPlace;
export const CASH_SOURCE_NAME: Record<CashSource, string> = { till: 'Tiền két', outside: 'Không lấy từ két' };
export const CHOICE_NAME: Record<CashChoice, string> = { till: 'Từ két', bank: 'Tài khoản (quỹ cơ sở)', cash: 'Tiền mặt (quỹ cơ sở)' };
/** Nguồn đang lưu của khoản chi, phiếu nhập khi mở ra sửa */
export type SavedSource = { cash_source: CashSource; fund_place?: FundPlace | null; till_outlet_id?: string | null; fund_skip?: boolean | null };
const choiceOf = (s: SavedSource): CashChoice | null => (s.cash_source === 'till' ? 'till' : s.fund_place || null);
/** Nhãn nguồn tiền dùng chung ở Lịch sử, Chi phí */
export const sourceLabel = (src: string | null | undefined, place?: string | null) => (src === 'till' ? 'Tiền két' : place === 'bank' || place === 'cash' ? CHOICE_NAME[place] : src === 'outside' ? 'Không lấy từ két' : null);

type Defaults = {
  on: boolean; default: CashSource; staff_till_only?: boolean; fund?: boolean; anchor_at?: string | null;
  balance?: { cash: number; bank: number } | null; tills?: { id: string; name: string }[] | null;
};

export function useCashSource(outletId: string | undefined, preset?: SavedSource | null) {
  const [def, setDef] = useState<Defaults>({ on: false, default: 'till' });
  const [value, setValue] = useState<CashSource | null>(preset?.cash_source ?? null);
  const [was, setWas] = useState<SavedSource | null>(preset ?? null);
  const [choice, setChoice] = useState<CashChoice | null>(preset ? choiceOf(preset) : null);
  const [till, setTill] = useState<string | null>(preset?.till_outlet_id ?? null);
  const [skip, setSkip] = useState(preset?.fund_skip ?? true);
  useEffect(() => {
    if (!outletId) return;
    let live = true;
    supabase.rpc('fn_cash_source_default', { p_outlet: outletId }).then(({ data }) => { if (live && data) setDef(data as Defaults); });
    return () => { live = false; };
  }, [outletId]);
  /** Điền nguồn đang lưu của phiếu tải về sau */
  const load = (s: SavedSource) => { setWas(s); setValue(s.cash_source); setChoice(choiceOf(s)); setTill(s.till_outlet_id ?? null); setSkip(s.fund_skip ?? true); };

  const v: CashSource = value ?? def.default;
  const fund = def.on && !!def.fund;
  const staff = !!def.staff_till_only;
  // Khoản cũ ghi trước khi có quỹ, chưa chọn lại nguồn: không gửi gì, máy chủ giữ nguyên
  const keepOld = !!was && was.cash_source === 'outside' && !was.fund_place && choice === null;
  const needTill = fund && !staff && choice === 'till' && !!def.tills;
  const payload: Record<string, unknown> = !def.on ? {}
    : staff ? (was ? {} : { cash_source: 'till' })
    : !fund ? { cash_source: v }
    : keepOld || !choice ? {}
    : choice === 'till' ? { cash_source: 'till', ...(needTill ? { till_outlet_id: till } : {}) }
    : { cash_source: 'outside', fund_place: choice, fund_skip: skip };
  /** Câu báo khi chưa chọn đủ, null là lưu được */
  const problem = !fund || staff || keepOld ? null
    : !choice ? 'Chọn nguồn tiền: Từ két, Tài khoản hay Tiền mặt của quỹ cơ sở.'
    : needTill && !till ? 'Chọn két chi nhánh đã trả khoản này.' : null;
  const changed = !!was && (fund && !staff ? choice !== choiceOf(was) || (choice === 'till' && !!def.tills && till !== (was.till_outlet_id ?? null)) || (!!was.fund_place && skip !== !!was.fund_skip && choice === was.fund_place) : v !== was.cash_source);
  const label = !def.on ? '' : staff ? 'Từ két' : fund ? (choice ? CHOICE_NAME[choice] : '') : CASH_SOURCE_NAME[v];
  return { on: def.on, fund, staff, def, value: v, setValue, owner: def.default === 'outside', was, load, choice, setChoice, till, setTill, skip, setSkip, keepOld, needTill, payload, problem, changed, label };
}
export type CashSourceState = ReturnType<typeof useCashSource>;
/** Két bị trừ theo nguồn đang chọn; null là không lấy từ két. Khoản đã chuyển sang cơ sở khác vẫn trừ két cũ (0191). */
export function tillOf(src: CashSourceState, outletId: string | undefined): string | null {
  if (!src.on || !outletId) return null;
  const kept = src.was?.cash_source === 'till' ? src.was.till_outlet_id : null;
  if (src.staff) return !src.was || src.was.cash_source === 'till' ? kept || outletId : null;
  if (src.fund ? src.choice !== 'till' : src.value !== 'till') return null;
  return src.needTill ? src.till : kept || outletId;
}

const Title = () => (
  <span className="row" style={{ gap: 6, fontSize: 15, fontWeight: 800 }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 14.5h2" /></svg>
    Nguồn tiền
  </span>
);

/** Ô chọn Nguồn tiền, tiêu đề in đậm (Tùng 14/12 10:48). `amount`: số tiền đang gõ, để báo trước két hoặc quỹ còn bao nhiêu. */
export function CashSourceField({ src, note, amount, date, outletName }: { src: CashSourceState; note?: string; amount?: number; date: string; outletName: string }) {
  if (src.staff) {
    return (
      <div className="field">
        <div className="row between"><Title /><strong>{src.was && src.was.cash_source !== 'till' ? 'Không lấy từ két' : 'Từ két'}</strong></div>
        <span className="xs muted">Trừ tiền trong két {outletName}. Khoản trả bằng tiền khác thì báo chủ ghi.</span>
      </div>
    );
  }
  if (src.fund) return <FundSourceField src={src} note={note} amount={amount} date={date} outletName={outletName} />;
  const was = src.was?.cash_source;
  const hint = src.value === 'till'
    ? 'Trừ vào tiền két. Hiện ở Kiểm tiền cuối ngày.'
    : src.owner ? 'Không trừ két. Ví dụ chủ trả bằng tiền riêng hoặc chuyển khoản.' : 'Không trừ két. Bạn tự bỏ tiền ra thì tự tính với chủ.';
  return (
    <label className="field">
      <Title />
      <span className="input-wrap" style={{ borderColor: 'var(--ink-brand)' }}>
        <select value={src.value} onChange={(e) => src.setValue(e.target.value as CashSource)} aria-label="Nguồn tiền"
          style={{ width: '100%', border: 0, background: 'transparent', fontSize: 16, fontWeight: 600, padding: '10px 0', font: 'inherit', color: 'inherit' }}>
          <option value="till">Tiền két</option>
          <option value="outside">Không lấy từ két</option>
        </select>
      </span>
      {was && was !== src.value
        ? <span className="alert warn small">Đang lưu là <strong>{CASH_SOURCE_NAME[was]}</strong>. Đổi sang {CASH_SOURCE_NAME[src.value]} thì lẽ ra trong két ngày {ddmm(date)} {src.value === 'till' ? 'giảm' : 'tăng'}{amount ? ` ${vnd(amount)}` : ''}. Ngày đã đếm tiền thì thay đổi này hiện ở phần Sau khi đếm của Kiểm tiền.</span>
        : <span className="xs muted">{note || hint}</span>}
    </label>
  );
}

function FundSourceField({ src, note, amount, date, outletName }: { src: CashSourceState; note?: string; amount?: number; date: string; outletName: string }) {
  const { choice, def } = src;
  const late = (choice === 'cash' || choice === 'bank') && beforeAnchor(date, def.anchor_at);
  const bal = def.balance;
  // Số dư sau khoản này chỉ đúng khi ghi mới; sửa thì khoản cũ đã nằm trong số dư
  const left = (p: FundPlace, idle: string) => (choice === p && bal && !src.was && !late ? `Còn ${money(bal[p] - (amount || 0))} sau khoản này` : idle);
  const tillGone = !!src.was && src.was.cash_source === 'till' && choice !== 'till';
  const tillNew = !!src.was && src.was.cash_source === 'outside' && choice === 'till';
  return (
    <>
      <div className="field" role="radiogroup" aria-label="Nguồn tiền" style={{ gap: 8 }}>
        <Title />
        <FundOption on={choice === 'till'} title={CHOICE_NAME.till} sub={def.tills ? 'Bếp không có két, chọn két chi nhánh đã trả' : `Trừ tiền trong két ${outletName}`} onPick={() => src.setChoice('till')} />
        {src.needTill && (
          <div className="chips wrap" style={{ padding: '0 0 4px 30px' }}>
            {def.tills!.map((t) => <button key={t.id} type="button" className={`chip ${src.till === t.id ? 'on' : ''}`} aria-pressed={src.till === t.id} onClick={() => src.setTill(t.id)}>{t.name}</button>)}
          </div>
        )}
        <FundOption on={choice === 'bank'} title={CHOICE_NAME.bank} sub={left('bank', 'Trừ tài khoản chung của chủ cơ sở')} onPick={() => src.setChoice('bank')} />
        <FundOption on={choice === 'cash'} title={CHOICE_NAME.cash} sub={left('cash', 'Trừ tiền mặt chủ đang cầm')} onPick={() => src.setChoice('cash')} />
        {src.keepOld && <span className="xs muted">Khoản này ghi trước khi có quỹ, đang lưu là Không lấy từ két. Không chọn gì thì giữ nguyên.</span>}
        {(tillGone || tillNew) && <span className="alert warn small">Lẽ ra trong két ngày {ddmm(date)} sẽ {tillNew ? 'giảm' : 'tăng'}{amount ? ` ${vnd(amount)}` : ''}. Ngày đã đếm tiền thì thay đổi này hiện ở phần Sau khi đếm của Kiểm tiền.</span>}
        {note && <span className="xs muted">{note}</span>}
      </div>
      {late && (
        <div className="field" role="radiogroup" aria-label="Có trừ quỹ thêm không" style={{ gap: 8, background: 'var(--info-bg)', borderRadius: 'var(--radius-md)', padding: 12 }}>
          <strong className="small">Khoản này có trước lần kiểm quỹ {atText(def.anchor_at!)}</strong>
          <span className="xs">Lúc kiểm, tiền đếm được đã thiếu khoản này rồi.</span>
          <FundOption on={src.skip} title="Không trừ quỹ thêm" sub={`Chỉ ghi vào chi phí ngày ${ddmm(date)}`} onPick={() => src.setSkip(true)} />
          <FundOption on={!src.skip} title="Vẫn trừ quỹ" sub="Dùng khi tiền trả sau lần kiểm" onPick={() => src.setSkip(false)} />
        </div>
      )}
    </>
  );
}
