import { vnd } from './format';
import type { AttRow, AttSettings } from './attendance';

/** Thẻ "Hôm nay" ở Trang chủ (thiết kế CN01): các việc trong ngày theo đúng thứ tự và giờ hạn. Việc tới lượt có nút bấm. */
/** none: hôm nay không có việc này (Đối chiếu nguyên liệu khi không có phiếu giao chờ), hiện mờ, không đánh dấu. */
/** Phiếu giao chờ nhận và phiếu đã nhận hôm nay, cho bước Đối chiếu nguyên liệu (Tùng 11/12 15:14, 15:47). */
export type ReceiveInfo = { waiting: { id: string; code: string; from: string }[]; received: { code: string; at: string }[] };
export type TodayStep = { key: string; title: string; sub: string; state: 'done' | 'now' | 'todo' | 'none'; to?: string; action?: string; late?: boolean;
  /** Việc đã xong mà xem lại được: dòng có chevron mở chi tiết, không hiện nút (Tùng 11/12 15:59, Bàn giao tiền) */ detail?: string };

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** Giờ HH:MM theo giờ Việt Nam của một mốc thời gian */
const hm = (ts: string) => new Date(Date.parse(ts) + 7 * 3600000).toISOString().slice(11, 16);

/**
 * me: dòng chấm công hôm nay của người đang dùng; pending: ngày làm gần nhất chưa ghi cuối ngày; nowHM: giờ máy chủ dạng HH:MM.
 * Thứ tự (Tùng 08/12 16:16): ghi cuối ngày hôm trước xong mới chấm công hôm nay.
 */
export function todaySteps(a: { me: AttRow | null; st: AttSettings; pending: string | null; cashOpen: number | null; ended: boolean; reportCopiedAt?: string | null; reportTo?: string; nowHM: string; photosDone?: boolean; photosCount?: number; handover?: { give: number; keep: number; waiting: boolean } | null; receive?: ReceiveInfo;
  /** Đang nhập dở Ghi cuối ngày trên máy này (LT03): giờ lưu tạm của hôm nay và của ngày ghi bù */ draftAt?: string | null; pendingDraftAt?: string | null;
  /** Giờ lưu bản ghi cuối ngày hôm nay (để dòng phụ ghi "Đã ghi lúc …") */ endedAt?: string | null;
  /** Tùng 10/12 10:59: người đang xem không phải người chấm công hôm nay (mỗi cơ sở một người chấm, 0123); me là dòng của người đã chấm */ other?: boolean }): TodayStep[] {
  const { me, st, pending, cashOpen, ended, nowHM } = a;
  const photosDone = !!a.photosDone;
  const steps: TodayStep[] = [];
  const blocked = !me && !!pending;
  if (blocked) steps.push({ key: 'pending', title: `Ghi cuối ngày ${ddmm(pending!)}`, sub: a.pendingDraftAt ? `Nhập dở lúc ${hm(a.pendingDraftAt)}, chưa gửi` : `Ngày ${ddmm(pending!)} chưa ghi nên hôm nay chưa chấm công được`, state: 'now', to: `/cuoi-ngay?ngay=${pending}`, action: a.pendingDraftAt ? 'Làm tiếp' : 'Ghi bù', late: true });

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

  // Đối chiếu nguyên liệu (Tùng 11/12 15:14, 15:47, 15:53): có phiếu giao chờ thì sáng và bấm được (1 phiếu mở phiếu đó, nhiều phiếu mở danh sách);
  // không có thì mờ, ghi "Không có đơn giao nào chờ", không đánh dấu; đã nhận hôm nay mà không còn phiếu chờ thì xong.
  if (a.receive) {
    const w = a.receive.waiting, r = a.receive.received;
    steps.push(w.length ? {
      key: 'receive', title: 'Đối chiếu nguyên liệu', to: w.length === 1 ? `/giao-hang/${w[0].id}` : '/giao-hang', action: 'Đối chiếu', state: 'now',
      sub: w.length === 1 ? `${w[0].code} từ ${w[0].from} chờ nhận` : `${w.length} phiếu giao chờ nhận`
    } : r.length ? { key: 'receive', title: 'Đối chiếu nguyên liệu', state: 'done', sub: `Đã nhận ${r.map((x) => x.code).join(', ')} lúc ${hm(r[r.length - 1].at)}` }
      : { key: 'receive', title: 'Đối chiếu nguyên liệu', state: 'none', sub: 'Không có đơn giao nào chờ' });
  }

  // Bước Dán tem vào ly, chai đã bỏ (Tùng 17/12/2026 09:41, 09:43). Bảng label_logs và bản ghi cũ giữ nguyên.

  // Chụp ảnh cơ sở (0118): quầy, bảng hiệu, card; từ 07:00 tới 08:00 (0190, Tùng 22/12)
  const from = st.photo_from || '07:00', until = st.photo_until || '08:00';
  steps.push({
    key: 'photo', title: 'Chụp ảnh cơ sở', to: '/chup-anh', action: a.photosCount ? 'Chụp tiếp' : 'Chụp ảnh',
    state: photosDone ? 'done' : startDone ? 'now' : 'todo', detail: photosDone ? '/chup-anh' : undefined,
    late: startDone && !photosDone && nowHM > until,
    // Tùng 10/12 11:17 (0140): quầy, bảng hiệu bắt buộc; card không bắt buộc. photosCount đếm ảnh bắt buộc
    sub: photosDone ? 'Đã có ảnh quầy, bảng hiệu' : `${from}–${until}: quầy, bảng hiệu (card không bắt buộc)${a.photosCount ? ` · đã có ${a.photosCount}/2` : ''}`
  });

  const outDone = !!me?.out_id && me.out_photos.length >= st.photos_per_check;
  // Bỏ bước Bán khỏi thẻ Hôm nay (Tùng 11/12 15:53)

  // Nấu nước đường không nằm trong các bước đánh số: ở nhóm Không bắt buộc, xem optionalSteps (Tùng 22/12 20:48)

  // Thứ tự Ghi cuối ngày → Chấm công cuối ngày → Gửi báo cáo → Bàn giao tiền (Tùng 11/12 15:14, 15:44)
  // Ghi cuối ngày: mốc day_end_target (10:20, 0195), app cho làm từ day_end_open (08:00); ghi sớm hơn mốc thì báo chủ ở Cần xử lý (0167)
  const endOpen = st.day_end_open || '10:40', target = st.day_end_target || '10:20';
  steps.push({
    key: 'end', title: 'Ghi cuối ngày', to: '/cuoi-ngay', action: a.draftAt ? 'Làm tiếp' : 'Ghi cuối ngày',
    // Tùng 11/12 16:39: chỉ cần Ghi đầu ngày và tới giờ mở, không chờ Chụp ảnh (thay quy tắc 10/12 10:52)
    state: ended ? 'done' : startDone && nowHM >= endOpen ? 'now' : 'todo',
    // Đã ghi thì cả dòng bấm được, mở màn tổng hợp để xem lại; chủ và nhân viên đều xem (Tùng 18/12 09:01, 09:07, HN04)
    detail: ended ? '/cuoi-ngay' : undefined,
    late: !!me && !ended && nowHM > st.day_end_deadline,
    sub: ended ? `Đã ghi${a.endedAt ? ` lúc ${hm(a.endedAt)}` : ''} · bấm để xem lại` : a.draftAt ? `Nhập dở lúc ${hm(a.draftAt)}, chưa gửi` : nowHM >= target ? `Đến giờ ghi (${target}): đếm tiền cuối ca, cân nguyên liệu` : `Ghi lúc ${target} (mở từ ${endOpen}, ghi trước ${target} thì báo chủ)`
  });

  // Chấm công cuối ngày (Tùng 11/12 15:14): mở từ checkout_open (08:00) nhưng ghi giờ kết thúc ca work_end (11:00); chấm trước giờ đó thì chờ chủ duyệt.
  // Không khóa trước Ghi cuối ngày (giả định 2, Tùng 15:47)
  steps.push({
    key: 'out', title: 'Chấm công cuối ngày', to: a.other ? undefined : '/cham-ra', action: a.other ? undefined : me?.out_id ? 'Thêm ảnh' : 'Chấm ra',
    state: outDone ? 'done' : a.other ? 'todo' : startDone && (nowHM >= (st.checkout_open || st.work_end) || !!me?.out_id) ? 'now' : 'todo',
    late: startDone && !me?.out_id && nowHM > st.checkout_deadline,
    sub: outDone ? `Đã chấm ra ${me!.out_time}${a.other ? ` · ${me!.name}` : ''}` : me?.out_id ? `Đã chấm ra ${me.out_time}. Còn thiếu ảnh`
      : `Kết thúc ca ${st.work_end}, chấm ra sau giờ này. Chấm sớm thì chờ chủ duyệt${a.other ? ` · ${me!.name} chấm trên máy của mình` : ''}`
  });

  // Gửi báo cáo (tên cũ Báo cáo cuối ngày): sau Chấm công cuối ngày (Tùng 11/12 15:36, 15:44). Bấm Sao chép báo cáo thì xong (Tùng 09/12 16:36)
  const copied = !!a.reportCopiedAt;
  steps.push({
    key: 'report', title: 'Gửi báo cáo', to: a.reportTo || '/bao-cao-cua-toi', action: 'Sao chép báo cáo',
    state: copied ? 'done' : ended && !!me?.out_id ? 'now' : 'todo',
    sub: copied ? `Đã sao chép lúc ${hm(a.reportCopiedAt!)}` : ended && me?.out_id ? 'Mở báo cáo, bấm Sao chép rồi dán gửi chủ' : 'Có sau khi chấm công cuối ngày'
  });
  // Bàn giao tiền (BG01; Tùng 11/12 10:35): bước cuối. Tùng 11/12 15:59: đã bàn giao thì tóm tắt, ô số xanh, thay nút bằng chevron xem chi tiết.
  // Tính mọi lần giao chủ hôm nay (kể cả lần giao không qua màn Bàn giao, handback = false), vì Gò Dầu 11/12 giao kiểu cũ nên thẻ vẫn hiện nút Bàn giao.
  if (a.handover !== undefined) {
    const h = a.handover;
    steps.push(h ? {
      key: 'handover', title: 'Bàn giao tiền', state: 'done', detail: '/tien-mat/lich-su',
      sub: `Đưa chủ ${vnd(h.give)} · để lại két ${vnd(h.keep)} · ${h.waiting ? 'chờ chủ nhận' : 'chủ đã nhận'}`
    } : {
      key: 'handover', title: 'Bàn giao tiền', to: '/giao-tien-chu', action: 'Bàn giao', state: 'now',
      sub: 'Đưa chủ toàn bộ tiền mặt, nhận lại tiền làm két ngày mai'
    });
  }
  return steps;
}

/**
 * Nhóm "Không bắt buộc" cuối thẻ Hôm nay (Tùng 22/12 14:31, 20:48, 20:58; thiết kế HN08–HN09): nấu nước đường khi nào cần.
 * Dòng phụ ghi đúng số ml trên sổ kho, kể cả 0 và số âm (Tùng 28/12 11:27, 20:33).
 */
/** syrupMl: số trên sổ; 'dang-tai', 'loi' khi chưa có số thật, đừng hiện 0 thay. */
export function optionalSteps(a: { syrupPlan: { ml: number } | null; syrupMl: number | null | 'dang-tai' | 'loi' }): { key: string; icon: string; title: string; sub: string; to: string; action: string }[] {
  const p = a.syrupPlan, ml = (n: number) => `${n.toLocaleString('vi-VN')} ml`;
  const wait = a.syrupMl === 'dang-tai' ? 'đang xem kho còn bao nhiêu' : a.syrupMl === 'loi' ? 'chưa xem được kho còn bao nhiêu' : null;
  const left = typeof a.syrupMl === 'number' ? Math.round(a.syrupMl) || 0 : 0; // || 0: bỏ -0
  return [{ key: 'syrup', icon: 'blender', title: 'Nấu nước đường', to: p ? '/nuoc-duong?buoc=2' : '/nuoc-duong', action: p ? 'Đã nấu' : 'Lên kế hoạch',
    sub: p ? `Đang nấu, dự tính ${ml(p.ml)} · ${wait ?? `còn ${ml(left)}`}` : wait ? wait[0].toUpperCase() + wait.slice(1) : `Còn ${ml(left)}` }];
}
