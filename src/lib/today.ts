import { vnd } from './format';
import type { AttRow, AttSettings } from './attendance';

/** Thẻ "Hôm nay" ở Trang chủ (thiết kế CN01): các việc trong ngày theo đúng thứ tự và giờ hạn. Việc tới lượt có nút bấm. */
/** optional: việc không bắt buộc (Nấu nước đường), luôn bấm được, không tính vào việc phải làm; right: chữ bên phải dòng. */
export type TodayStep = { key: string; title: string; sub: string; state: 'done' | 'now' | 'todo' | 'optional'; to?: string; action?: string; late?: boolean; right?: string };

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** Giờ HH:MM theo giờ Việt Nam của một mốc thời gian */
const hm = (ts: string) => new Date(Date.parse(ts) + 7 * 3600000).toISOString().slice(11, 16);

/**
 * me: dòng chấm công hôm nay của người đang dùng; pending: ngày làm gần nhất chưa ghi cuối ngày; nowHM: giờ máy chủ dạng HH:MM.
 * Thứ tự (Tùng 08/12 16:16): ghi cuối ngày hôm trước xong mới chấm công hôm nay.
 */
export function todaySteps(a: { me: AttRow | null; st: AttSettings; pending: string | null; cashOpen: number | null; ended: boolean; reportCopiedAt?: string | null; reportTo?: string; nowHM: string; photosDone?: boolean; photosCount?: number ; syrupMl?: number | null; handover?: { give: number; keep: number; waiting: boolean } | null; labels?: { cups: number; bottles: number } | null;
  /** Tùng 10/12 10:59: người đang xem không phải người chấm công hôm nay (mỗi cơ sở một người chấm, 0123); me là dòng của người đã chấm */ other?: boolean }): TodayStep[] {
  const { me, st, pending, cashOpen, ended, nowHM } = a;
  const photosDone = !!a.photosDone;
  const steps: TodayStep[] = [];
  const blocked = !me && !!pending;
  if (blocked) steps.push({ key: 'pending', title: `Ghi cuối ngày ${ddmm(pending!)}`, sub: `Ngày ${ddmm(pending!)} chưa ghi nên hôm nay chưa chấm công được`, state: 'now', to: `/cuoi-ngay?ngay=${pending}`, action: 'Ghi bù', late: true });

  // Ghi đầu ngày chỉ còn chấm công và tiền két (Tùng 09/12 15:25); ảnh cơ sở là bước riêng
  const startDone = !!me && cashOpen != null;
  steps.push({
    key: 'start', title: 'Ghi đầu ngày', to: '/dau-ngay', action: me ? 'Làm tiếp' : 'Chấm công',
    state: startDone ? 'done' : blocked ? 'todo' : 'now',
    late: !me && !blocked && nowHM > st.checkin_deadline,
    sub: startDone ? `Chấm công ${me!.in_time}${me!.in_late ? ' (trễ)' : ''} · tiền đầu ngày đã ghi`
      : !me ? `Chấm công trước ${st.checkin_deadline}, tiền có sẵn trong két`
      : `Đã chấm công ${me.in_time}. Còn tiền có sẵn trong két`
  });

  // Chụp ảnh cơ sở (0118): quầy, bảng hiệu, card xanh và card trắng; từ 07:00 tới 07:15
  const from = st.photo_from || '07:00', until = st.photo_until || '07:15';
  steps.push({
    key: 'photo', title: 'Chụp ảnh cơ sở', to: '/chup-anh', action: a.photosCount ? 'Chụp tiếp' : 'Chụp ảnh',
    state: photosDone ? 'done' : startDone ? 'now' : 'todo',
    late: startDone && !photosDone && nowHM > until,
    // Tùng 10/12 11:17 (0140): quầy, bảng hiệu bắt buộc; card không bắt buộc. photosCount đếm ảnh bắt buộc
    sub: photosDone ? 'Đã có ảnh quầy, bảng hiệu' : `${from}–${until}: quầy, bảng hiệu (card không bắt buộc)${a.photosCount ? ` · đã có ${a.photosCount}/2` : ''}`
  });

  // Dán tem vào ly, chai (Tùng 10/12 08:56, 0135): sau Chụp ảnh, trước Bán. Ghi nhiều lần trong ngày; chỉ để báo cáo, so với số đã bán.
  if (a.labels !== undefined) {
    const lb = a.labels, any = !!lb && lb.cups + lb.bottles > 0;
    steps.push({ key: 'label', title: 'Dán tem vào ly, chai', to: '/dan-tem', action: any ? 'Ghi thêm' : 'Ghi số dán',
      state: any ? 'done' : startDone ? 'now' : 'todo',
      sub: any ? `Đã dán ${lb!.cups} ly, ${lb!.bottles} chai · dán thêm thì ghi thêm` : 'Ghi số ly, số chai đã dán tem để so với số bán' });
  }

  const outDone = !!me?.out_id && me.out_photos.length >= st.photos_per_check;
  const selling = startDone && !outDone && !me?.out_id;
  steps.push({ key: 'sell', title: 'Bán', sub: `Đến ${st.work_end}`, to: '/ban', action: 'Ghi đơn', state: !startDone ? 'todo' : selling && nowHM < st.work_end ? 'now' : 'done' });

  // Nấu nước đường (Tùng 09/12 16:56): dưới Bán, không bắt buộc, bên phải ghi syrup còn bao nhiêu ml
  if (a.syrupMl != null) steps.push({ key: 'syrup', title: 'Nấu nước đường', sub: 'Không bắt buộc. Lúc vắng khách thì nấu, gõ số ml nấu ra', to: '/nuoc-duong', state: 'optional',
    right: `còn ${Math.round(a.syrupMl).toLocaleString('vi-VN')} ml` });

  steps.push({
    key: 'out', title: 'Chấm công cuối ngày', to: a.other ? undefined : '/cham-ra', action: a.other ? undefined : me?.out_id ? 'Thêm ảnh' : 'Chấm ra',
    // 0137 (Tùng 10/12 10:36): mở từ checkout_open (10:00), chấm sớm thì công tính tới giờ chấm ra
    state: outDone ? 'done' : a.other ? 'todo' : startDone && (nowHM >= (st.checkout_open || st.work_end) || !!me?.out_id) ? 'now' : 'todo',
    late: startDone && !me?.out_id && nowHM > st.checkout_deadline,
    sub: outDone ? `Đã chấm ra ${me!.out_time}${a.other ? ` · ${me!.name}` : ''}` : a.other ? `${me!.name} chấm ra trên máy của mình, mở từ ${st.checkout_open || st.work_end}` : me?.out_id ? `Đã chấm ra ${me.out_time}. Còn thiếu ảnh` : `Mở từ ${st.checkout_open || st.work_end}, trước ${st.checkout_deadline}. Chấm sớm thì tính công tới giờ chấm ra`
  });

  steps.push({
    key: 'end', title: 'Ghi cuối ngày', to: '/cuoi-ngay', action: 'Ghi cuối ngày',
    // 0137: ghi cuối ngày hôm nay mở từ day_end_open (10:40)
    // Tùng 10/12 10:52: không cần xong bước 3–6 (Dán tem, Bán, Nấu nước đường, Chấm ra); chỉ cần Ghi đầu ngày, Chụp ảnh và tới giờ
    state: ended ? 'done' : startDone && photosDone && nowHM >= (st.day_end_open || '10:40') ? 'now' : 'todo',
    late: !!me && !ended && nowHM > st.day_end_deadline,
    sub: ended ? 'Đã ghi' : `Mở từ ${st.day_end_open || '10:40'}, trước ${st.day_end_deadline}. Chưa ghi thì ngày mai chưa chấm công được`
  });

  // Báo cáo cuối ngày là bước cuối, sau Ghi cuối ngày (Tùng 09/12 15:44)
  // Bấm Sao chép báo cáo thì bước này xong (Tùng 09/12 16:36)
  const copied = !!a.reportCopiedAt;
  steps.push({
    key: 'report', title: 'Báo cáo cuối ngày', to: a.reportTo || '/bao-cao-cua-toi', action: 'Sao chép báo cáo',
    state: copied ? 'done' : ended ? 'now' : 'todo',
    sub: copied ? `Đã sao chép lúc ${hm(a.reportCopiedAt!)}` : ended ? 'Mở báo cáo, bấm Sao chép rồi dán gửi chủ' : 'Có sau khi ghi cuối ngày'
  });
  // Bàn giao tiền (BG01; Tùng 11/12 10:35): bước cuối, luôn bấm được; bàn giao xong vẫn bấm lại được để bàn giao thêm
  if (a.handover !== undefined) {
    const h = a.handover;
    steps.push({
      key: 'handover', title: 'Bàn giao tiền', to: '/giao-tien-chu', action: h ? 'Bàn giao thêm' : 'Bàn giao',
      state: h ? 'done' : 'now',
      sub: h ? `Đưa chủ ${vnd(h.give)} · nhận lại ${vnd(h.keep)}${h.waiting ? ' · chờ chủ nhận' : ''}` : `Đưa chủ toàn bộ tiền mặt, nhận lại tiền làm két ngày mai`
    });
  }
  return steps;
}
