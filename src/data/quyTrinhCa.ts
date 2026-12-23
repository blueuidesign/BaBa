/**
 * Quy trình ca 6:00–11:00, một bản chung cho mọi chi nhánh (Tùng 11/12/2026 15:06).
 * Nguồn nguyên văn: docs/van-hanh/Quy_trinh_ca_Go_Dau.md (Tùng gửi 11/12 15:03). Đổi quy trình thì sửa file này rồi deploy.
 * Việc theo thứ (ngâm, hấp; dán tem, cột card) nằm ở Lịch nhắc trong DB (0190, Tùng duyệt 22/12), màn Quy trình ca tự ghép vào.
 * Thiết kế QT01. mark: khóa bước của thẻ Hôm nay (src/lib/today.ts) để đánh dấu đã làm / chưa làm;
 * chỉ việc bắt buộc làm trên app mới có mark. app: việc làm trên app nhưng không bắt buộc (nhãn APP, không đánh dấu).
 */
export type QtMark = 'checkin' | 'cash' | 'receive' | 'photo' | 'end' | 'out' | 'report' | 'handover';
export type QtItem = { text: string; mark?: QtMark; app?: boolean; to?: string; note?: boolean };
/** at: giờ bắt đầu HH:MM; không có at là khung "Khi vắng khách", nằm trong giờ bán */
/** tag, remind, off: khung ghép từ Lịch nhắc (src/lib/reminders.ts), không khai trong file này. off = nhắc của thứ khác. */
export type QtBlock = { at?: string; title: string; items: QtItem[]; tag?: string; remind?: boolean; off?: boolean };
/** Chữ {photo_until} trong một dòng được thay bằng hạn chụp ảnh ở Thiết lập */

export const QUY_TRINH_CA: { title: string; blocks: QtBlock[] } = {
  title: 'Quy trình ca 6:00–11:00',
  blocks: [
    { at: '06:00', title: 'Mở quầy', items: [
      { text: 'Mua đá 5–10k (ghi vào Chi phí)', app: true, to: '/chi-phi' },
      { text: 'Chấm công', mark: 'checkin' },
      { text: 'Kéo xe ra điểm bán' },
      { text: 'Dọn quầy, bảng hiệu, bàn inox, chuẩn bị dù' },
      { text: 'Không bê cối và máy cùng một lúc, rất dễ bể.', note: true },
      { text: 'Nấu nước sôi xay sữa' },
      { text: 'Đếm tiền đầu ca 200k', mark: 'cash' },
    ] },
    { at: '06:15', title: 'Rửa nguyên liệu đầu ngày', items: [
      { text: 'Rửa sơ hạt điều, hạnh nhân' },
      { text: 'Đậu đỏ, đậu đen, bắp hơi nhớt: rửa lại, thử. Bình thường thì xay; chua, hư thì báo tổng kho để được cấp hạt kịp.', note: true },
    ] },
    { at: '06:30', title: 'Xay 3 ly sữa sẵn cấp lạnh', items: [
      { text: 'Ưu tiên bí đỏ, mè đen - đậu đen, cộng 1 vị khách hay gọi' },
    ] },
    { at: '07:00', title: 'Đối chiếu nguyên liệu', items: [
      { text: 'Nhận hàng từ kho tổng, cân lại, xác nhận phiếu giao', mark: 'receive' },
      { text: '2–3 ngày được cấp một lần. Hôm không có phiếu giao thì bỏ qua bước này.', note: true },
    ] },
    { at: '07:00', title: 'Chụp ảnh báo cáo', items: [
      { text: 'Quầy, bảng hiệu', mark: 'photo' },
      { text: 'Card chai (tối thiểu 2 mỗi vị), card ly trắng (tối thiểu 6)' },
      { text: 'Chụp trước {photo_until}', note: true },
    ] },
    { at: '07:15', title: 'Bán hàng', items: [
      { text: 'Ghi đơn trên app', app: true, to: '/ban' },
      { text: 'Xay sữa đúng công thức' },
      { text: 'Sữa dư đóng chai, ghi giờ, ngày, tháng đóng chai' },
      { text: 'Bí đỏ, mè đen - đậu đen, thanh long, gạo lứt: xay thêm cho đầy chai, cấp đông bán trong ca' },
      { text: 'Vị khác: dựa trên ml sữa dư để xay đủ 1 ly' },
      { text: 'Chụp, đặt góc quay hỗ trợ marketing' },
    ] },
    { title: 'Khi vắng khách', items: [
      { text: 'Phân hạt theo hộp 1 ly' },
      { text: 'Nấu nước đường khi cần: lên kế hoạch, nấu xong ghi số ml và kiểm phần còn dư', app: true, to: '/nuoc-duong' },
    ] },
    { at: '10:00', title: 'Ngưng xay thêm sữa đóng chai', items: [
      { text: 'Điểm bán tới 11:00 thì 10:00 ngưng xay thêm' },
    ] },
    { at: '10:20', title: 'Ghi cuối ngày', items: [
      { text: 'Cân nguyên liệu tươi tồn, đếm tiền cuối ca', mark: 'end' },
      { text: 'Ống hút, túi 1 ly, túi 2 ly, giấy chống tràn, chai thừng cột card, muối hồng: gần hết thì báo trước 5 ngày để kịp đặt.', note: true },
    ] },
    { at: '10:40', title: 'Dọn quầy', items: [
      { text: 'Dọn quầy, vệ sinh dụng cụ, chai nhựa' },
    ] },
    { at: '11:00', title: 'Kết thúc ca', items: [
      { text: 'Chấm công cuối ngày', mark: 'out' },
      { text: 'Gửi báo cáo cho chủ', mark: 'report' },
      { text: 'Bàn giao tiền', mark: 'handover' },
    ] },
  ],
};

/**
 * Khung đang diễn ra: khung có giờ gần nhất không sau bây giờ (khung "Khi vắng khách" thuộc giờ bán). -1 là chưa tới ca.
 * Nhắc việc không tính, vì làm xen trong khung đang có.
 */
export function currentBlock(blocks: QtBlock[], nowHM: string): number {
  let cur = -1;
  blocks.forEach((b, i) => { if (b.at && !b.remind && b.at <= nowHM) cur = i; });
  return cur;
}
/** Giờ kết thúc của một khung: giờ của khung kế tiếp bắt đầu muộn hơn (hai khung có thể cùng giờ); khung cuối không có. */
export function blockEnd(blocks: QtBlock[], i: number): string | null {
  for (let j = i + 1; j < blocks.length; j++) if (blocks[j].at && !blocks[j].remind && blocks[j].at! > (blocks[i].at || '')) return blocks[j].at!;
  return null;
}
/** Vạch Bây giờ nằm sau khung này: khung đang diễn ra và các khung lúc vắng khách, nhắc việc đã tới giờ theo sau nó. -1 là trước mọi khung. */
export function nowLineAfter(blocks: QtBlock[], nowHM: string): number {
  let k = currentBlock(blocks, nowHM);
  while (k >= 0 && k + 1 < blocks.length && (!blocks[k + 1].at || blocks[k + 1].at! <= nowHM)) k++;
  return k;
}
