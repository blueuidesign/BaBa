import type { AttRow, AttSettings } from './attendance';

/** Thẻ "Hôm nay" ở Trang chủ (thiết kế CN01): các việc trong ngày theo đúng thứ tự và giờ hạn. Việc tới lượt có nút bấm. */
export type TodayStep = { key: string; title: string; sub: string; state: 'done' | 'now' | 'todo'; to?: string; action?: string; late?: boolean };

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/**
 * me: dòng chấm công hôm nay của người đang dùng; pending: ngày làm gần nhất chưa ghi cuối ngày; nowHM: giờ máy chủ dạng HH:MM.
 * Thứ tự (Tùng 08/12 16:16): ghi cuối ngày hôm trước xong mới chấm công hôm nay.
 */
export function todaySteps(a: { me: AttRow | null; st: AttSettings; pending: string | null; cashOpen: number | null; ended: boolean; nowHM: string }): TodayStep[] {
  const { me, st, pending, cashOpen, ended, nowHM } = a;
  const steps: TodayStep[] = [];
  const blocked = !me && !!pending;
  if (blocked) steps.push({ key: 'pending', title: `Ghi cuối ngày ${ddmm(pending!)}`, sub: `Ngày ${ddmm(pending!)} chưa ghi nên hôm nay chưa chấm công được`, state: 'now', to: `/cuoi-ngay?ngay=${pending}`, action: 'Ghi bù', late: true });

  const startDone = !!me && me.in_photos.length >= st.photos_per_check && cashOpen != null;
  steps.push({
    key: 'start', title: 'Ghi đầu ngày', to: '/dau-ngay', action: me ? 'Làm tiếp' : 'Chấm công',
    state: startDone ? 'done' : blocked ? 'todo' : 'now',
    late: !me && !blocked && nowHM > st.checkin_deadline,
    sub: startDone ? `Chấm công ${me!.in_time}${me!.in_late ? ' (trễ)' : ''} · tiền đầu ngày đã ghi`
      : !me ? `Chấm công trước ${st.checkin_deadline}, ${st.photos_per_check} ảnh, tiền có sẵn trong két`
      : `Đã chấm công ${me.in_time}. Còn ${me.in_photos.length < st.photos_per_check ? 'ảnh cơ sở' : 'tiền có sẵn trong két'}`
  });

  const outDone = !!me?.out_id && me.out_photos.length >= st.photos_per_check;
  const selling = startDone && !outDone && !me?.out_id;
  steps.push({ key: 'sell', title: 'Bán', sub: `Đến ${st.work_end}`, to: '/ban', action: 'Ghi đơn', state: !startDone ? 'todo' : selling && nowHM < st.work_end ? 'now' : 'done' });

  steps.push({
    key: 'out', title: 'Chấm công cuối ngày', to: '/cham-ra', action: me?.out_id ? 'Thêm ảnh' : 'Chấm ra',
    state: outDone ? 'done' : startDone && (nowHM >= st.work_end || !!me?.out_id) ? 'now' : 'todo',
    late: startDone && !me?.out_id && nowHM > st.checkout_deadline,
    sub: outDone ? `Đã chấm ra ${me!.out_time}` : me?.out_id ? `Đã chấm ra ${me.out_time}. Còn thiếu ảnh` : `Trước ${st.checkout_deadline}. Quá ${st.checkout_last} chưa chấm thì hôm nay không tính công`
  });

  steps.push({
    key: 'end', title: 'Ghi cuối ngày', to: '/cuoi-ngay', action: 'Ghi cuối ngày',
    state: ended ? 'done' : outDone ? 'now' : 'todo',
    late: !!me && !ended && nowHM > st.day_end_deadline,
    sub: ended ? 'Đã ghi' : `Trước ${st.day_end_deadline}. Chưa ghi thì ngày mai chưa chấm công được`
  });
  return steps;
}
