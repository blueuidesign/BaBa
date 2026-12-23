import { useState, type ReactNode } from 'react';
import { vnd } from '../lib/format';
import {
  AMOUNT_STEP, ORDER_QUICK, PCTS, PER_PART_QUICK, allocate, cardBack, cardOff, discError, discTotal, grossOf, maxPerPart, partsOf, totalDiscError, unitsOf,
  type CardDisc, type Disc, type DiscLine
} from '../lib/discount';
import { Icon } from './ui';

export type DiscRow = DiscLine & { key: string; name: string; icon?: ReactNode };

/** Bộ chọn giảm giá dùng chung cho màn Ghi đơn (sheet) và Sửa đơn (thiết kế X01–X04).
 *  Trên cùng: Số card khách đưa (thiết kế TC01–TC08), cộng với Giảm giá khác bên dưới; card = null thì ẩn.
 *  Dưới Số card: số card cộng lại vào kho, bớt được khi card rách, hỏng (thiết kế TC09, TC10).
 *  Hàng đầu (tô kín): 10% · 5% · Theo tiền, bấm lại lần nữa để bỏ chọn. Hai hàng phụ kiểu viền. Theo tiền: Mỗi phần (bước 1.000 đ) hoặc Tổng đơn (gõ số). */
export default function DiscountPicker({ rows, disc, setDisc, card, setCards, setBroken }: { rows: DiscRow[]; disc: Disc; setDisc: (d: Disc) => void; card: CardDisc | null; setCards: (n: number) => void; setBroken: (n: number) => void }) {
  const [showRows, setShowRows] = useState(false);
  const gross = grossOf(rows);
  const parts = partsOf(rows);
  const kind = disc?.kind ?? null;
  const ks = allocate(rows, disc);
  const us = unitsOf(rows, disc);
  const err = discError(rows, disc);
  const scopeParts = disc && disc.kind !== 'order' ? disc.parts : null;
  const someN = scopeParts != null ? Math.max(1, Math.min(scopeParts, parts)) : null;
  const withParts = (p: number | null): Disc =>
    !disc || disc.kind === 'order' ? disc : { ...disc, parts: p };
  const allPreview = disc && disc.kind !== 'order' ? discTotal(rows, { ...disc, parts: null }) : 0;
  const max = disc?.kind === 'per_part' ? maxPerPart(rows, disc) : 0;
  const pctSel = disc?.kind === 'pct' ? disc.pct : null;
  const cardErr = !err && card ? totalDiscError(rows, disc, card) : null;
  const cardFull = !!card && (err ? 0 : discTotal(rows, disc)) + cardOff(card) + card.unit > gross;
  const broken = card ? card.count - cardBack(card) : 0;
  const listOpen = someN != null || showRows;

  return (
    <>
      {card && (
        <>
          <span className="h2" style={{ margin: 0 }}>Khách đưa card</span>
          <div className={`card-off ${card.count ? 'on' : ''}`}>
            <div className="row" style={{ gap: 10 }}>
              <span className="card-ico" aria-hidden>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="7" width="12" height="14" rx="2" /><path d="M12 10.2V7c0-2 1-4 3-4M9.5 14h5M9.5 17h3" /></svg>
              </span>
              <span className="grow">
                <span className="strong" style={{ display: 'block' }}>Số card</span>
                {card.count ? <span className="small strong num" style={{ color: 'var(--ink-brand)' }}>− {vnd(cardOff(card))}</span> : <span className="xs muted">{vnd(card.unit)} mỗi card</span>}
              </span>
              <span className="stepper">
                <button type="button" aria-label="Bớt một card" disabled={!card.count} onClick={() => setCards(card.count - 1)}><Icon name="minus" size={20} sw={2.4} /></button>
                <span className="val" aria-live="polite">{card.count}</span>
                <button type="button" className="plus" aria-label="Thêm một card" disabled={cardFull} onClick={() => setCards(card.count + 1)}><Icon name="plus" size={20} sw={2.4} /></button>
              </span>
            </div>
            {card.count > 0 && (broken === 0 ? (
              <div className="row between card-back">
                <span className="small">Cộng lại vào kho <span className="strong num">{card.count} card</span></span>
                <button type="button" onClick={() => setBroken(1)}>Có card hỏng?</button>
              </div>
            ) : (
              <div className="row card-back" style={{ gap: 10 }}>
                <span className="grow">
                  <span className="small strong" style={{ display: 'block' }}>Cộng lại vào kho</span>
                  <span className="xs strong" style={{ color: 'var(--warn)' }}>{broken} card rách, hỏng</span>
                </span>
                <span className="stepper">
                  <button type="button" aria-label="Bớt một card cộng vào kho" disabled={broken >= card.count} onClick={() => setBroken(broken + 1)}><Icon name="minus" size={20} sw={2.4} /></button>
                  <span className="val" aria-live="polite">{cardBack(card)}</span>
                  <button type="button" className="plus" aria-label="Thêm một card cộng vào kho" onClick={() => setBroken(broken - 1)}><Icon name="plus" size={20} sw={2.4} /></button>
                </span>
              </div>
            ))}
          </div>
          {broken > 0 && <p className="xs muted" style={{ margin: 0 }}>Khách vẫn được giảm đủ {vnd(cardOff(card))}. Card rách, hỏng chỉ không cộng vào kho.</p>}
          {cardErr && (
            <p role="alert" className="small strong" style={{ margin: 0, display: 'flex', gap: 6, color: 'var(--danger)' }}>
              <Icon name="warn" size={18} /> <span>{cardErr}</span>
            </p>
          )}
        </>
      )}

      <span className="h2" style={{ margin: 0 }}>{card ? 'Giảm giá khác' : 'Cách giảm'}</span>
      <div className="seg3" role="group" aria-label="Cách giảm">
        {PCTS.map((v) => (
          <button key={v} type="button" aria-pressed={pctSel === v} className={pctSel === v ? 'on' : ''} style={{ minHeight: 44, fontSize: 16 }}
            onClick={() => setDisc(pctSel === v ? null : { kind: 'pct', pct: v, parts: scopeParts })}>
            {v}%
          </button>
        ))}
        <button type="button" aria-pressed={kind === 'per_part' || kind === 'order'} className={kind === 'per_part' || kind === 'order' ? 'on' : ''}
          style={{ minHeight: 44, fontSize: 16 }}
          onClick={() => setDisc(kind === 'per_part' || kind === 'order' ? null : { kind: 'per_part', amount: 5000, parts: scopeParts })}>
          Theo tiền
        </button>
      </div>

      {(kind === 'per_part' || kind === 'order') && (
        <div className="seg3 outline" role="radiogroup" aria-label="Giảm theo">
          <button type="button" role="radio" aria-checked={kind === 'per_part'} className={kind === 'per_part' ? 'on' : ''}
            style={{ flexDirection: 'column', gap: 2, minHeight: 60 }}
            onClick={() => kind !== 'per_part' && setDisc({ kind: 'per_part', amount: 5000, parts: null })}>
            <span>Mỗi phần</span>
            <span className="xs" style={{ fontWeight: 500, opacity: 0.85 }}>số tiền × số phần</span>
          </button>
          <button type="button" role="radio" aria-checked={kind === 'order'} className={kind === 'order' ? 'on' : ''}
            style={{ flexDirection: 'column', gap: 2, minHeight: 60 }}
            onClick={() => kind !== 'order' && setDisc({ kind: 'order', amount: Math.min(10000, gross) })}>
            <span>Tổng đơn</span>
            <span className="xs" style={{ fontWeight: 500, opacity: 0.85 }}>một khoản cho cả đơn</span>
          </button>
        </div>
      )}

      {disc?.kind === 'per_part' && (
        <>
          <div className="row" style={{ gap: 10 }}>
            <span className="grow">
              <span className="strong" style={{ display: 'block' }}>Giảm mỗi phần</span>
              <span className="xs muted">bước {vnd(AMOUNT_STEP)} · tối đa {vnd(max)}</span>
            </span>
            <span className="stepper">
              <button type="button" aria-label="Bớt 1.000 đ" disabled={disc.amount <= AMOUNT_STEP}
                onClick={() => setDisc({ ...disc, amount: Math.max(AMOUNT_STEP, disc.amount - AMOUNT_STEP) })}><Icon name="minus" size={20} sw={2.4} /></button>
              <span className="val" aria-live="polite" style={{ minWidth: 92, whiteSpace: 'nowrap', fontSize: 18 }}>{vnd(disc.amount)}</span>
              <button type="button" className="plus" aria-label="Thêm 1.000 đ" disabled={disc.amount + AMOUNT_STEP > max}
                onClick={() => setDisc({ ...disc, amount: disc.amount + AMOUNT_STEP })}><Icon name="plus" size={20} sw={2.4} /></button>
            </span>
          </div>
          <QuickRow values={PER_PART_QUICK} value={disc.amount} max={max} onPick={(a) => setDisc({ ...disc, amount: a })} />
        </>
      )}

      {disc?.kind === 'order' && (
        <>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="strong">Số tiền giảm cho cả đơn</span>
            <span className="input-wrap" style={{ borderColor: err ? 'var(--danger)' : undefined }}>
              <input inputMode="numeric" aria-label="Số tiền giảm cho cả đơn" value={disc.amount ? disc.amount.toLocaleString('vi-VN') : ''}
                onChange={(e) => setDisc({ kind: 'order', amount: Math.min(99_999_999, Number(e.target.value.replace(/\D/g, '')) || 0) })}
                style={{ fontSize: 20, fontWeight: 600 }} />
              <span className="muted strong">đ</span>
            </span>
            {!err && <span className="xs muted">Tối đa {vnd(gross)} (bằng tạm tính)</span>}
          </label>
          <QuickRow values={ORDER_QUICK} value={disc.amount} max={gross} onPick={(a) => setDisc({ kind: 'order', amount: a })} />
        </>
      )}

      {err && (
        <p role="alert" className="small strong" style={{ margin: 0, display: 'flex', gap: 6, color: 'var(--danger)' }}>
          <Icon name="warn" size={18} /> <span>{err}</span>
        </p>
      )}

      {disc && disc.kind !== 'order' && (
        <>
          <span className="h2" style={{ margin: 0 }}>Giảm cho</span>
          <div className="seg3 outline" role="radiogroup" aria-label="Giảm cho">
            <button type="button" role="radio" aria-checked={someN == null} className={someN == null ? 'on' : ''}
              style={{ flexDirection: 'column', gap: 2, minHeight: 60 }} onClick={() => setDisc(withParts(null))}>
              <span>Tất cả phần</span>
              <span className="xs num" style={{ fontWeight: 500, opacity: 0.85 }}>{parts} phần · − {vnd(allPreview)}</span>
            </button>
            <button type="button" role="radio" aria-checked={someN != null} className={someN != null ? 'on' : ''}
              style={{ flexDirection: 'column', gap: 2, minHeight: 60 }} onClick={() => setDisc(withParts(someN ?? 1))}>
              <span>Một số phần</span>
              <span className="xs" style={{ fontWeight: 500, opacity: 0.85 }}>chọn số phần</span>
            </button>
          </div>
          {someN != null && (
            <div className="row" style={{ gap: 12 }}>
              <span className="grow">
                <span className="strong" style={{ display: 'block' }}>Số phần được giảm</span>
                <span className="xs muted">Đơn có {parts} phần · giá cao trước</span>
              </span>
              <span className="stepper">
                <button type="button" aria-label="Bớt một phần" disabled={someN <= 1} onClick={() => setDisc(withParts(someN - 1))}><Icon name="minus" size={20} sw={2.4} /></button>
                <span className="val" aria-live="polite">{someN}</span>
                <button type="button" className="plus" aria-label="Thêm một phần" disabled={someN >= parts} onClick={() => setDisc(withParts(someN + 1))}><Icon name="plus" size={20} sw={2.4} /></button>
              </span>
            </div>
          )}
        </>
      )}

      {/* Tùng 22/12 10:38: giảm cho tất cả phần thì ẩn danh sách, bấm nút mới hiện */}
      {disc && listOpen && <div className="disc-list">
        {rows.filter((r) => r.qty > 0).map((r) => {
          const i = rows.indexOf(r);
          const k = ks[i];
          const pctShare = disc?.kind === 'order' && gross > 0 ? Math.round((r.qty * r.price * 100) / gross) : 0;
          return (
            <div key={r.key} className="row" style={{ gap: 10, opacity: !disc || k ? 1 : 0.6 }}>
              {r.icon}
              <span className="grow">
                <span className="small strong" style={{ display: 'block' }}>{r.qty} × {r.name}</span>
                <span className="xs muted">
                  {vnd(r.price)} mỗi phần
                  {!disc ? '' : disc.kind === 'order' ? ' · theo giá trị' : !k ? ' · giữ giá gốc' : k < r.qty ? ` · ${k} trong ${r.qty} phần được giảm` : ' · được giảm'}
                </span>
              </span>
              {k > 0 && us[i] > 0 ? (
                <span className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <span className="small strong" style={{ display: 'block', color: 'var(--ink-brand)' }}>− {vnd(k * us[i])}</span>
                  <span className="xs muted">{disc?.kind === 'order' ? `${pctShare}% khoản giảm` : `${k} phần × ${vnd(us[i])}`}</span>
                </span>
              ) : disc ? <span className="xs muted" style={{ whiteSpace: 'nowrap' }}>không giảm</span> : <span className="small strong num">{vnd(r.qty * r.price)}</span>}
            </div>
          );
        })}
      </div>}
      {disc && someN == null && (
        <button type="button" className="disc-more" aria-expanded={showRows} onClick={() => setShowRows((v) => !v)}>
          {showRows ? 'Thu gọn' : 'Xem từng phần'}
          <span aria-hidden style={{ display: 'inline-flex', transform: showRows ? 'rotate(-90deg)' : 'rotate(90deg)' }}><Icon name="chev" size={16} sw={2.2} /></span>
        </button>
      )}
      {disc?.kind === 'order' && listOpen && (
        <p className="xs muted" style={{ margin: 0 }}>App tự chia khoản giảm theo giá trị từng món, để báo cáo lãi từng món vẫn đúng. Người bán không cần làm gì thêm.</p>
      )}
    </>
  );
}

function QuickRow({ values, value, max, onPick }: { values: number[]; value: number; max: number; onPick: (v: number) => void }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      {values.map((x) => (
        <button key={x} type="button" className={`chip grow ${value === x ? 'on' : ''}`} aria-pressed={value === x} disabled={x > max}
          style={{ minHeight: 36, justifyContent: 'center', fontSize: 13 }} onClick={() => onPick(x)}>
          {x.toLocaleString('vi-VN')}
        </button>
      ))}
    </div>
  );
}
