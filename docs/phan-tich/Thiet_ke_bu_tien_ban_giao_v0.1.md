# Bù tiền ở màn Bàn giao · v0.1 · 23/12/2026 · ĐÃ DUYỆT 23/12 14:11, đã code (0205)

Yêu cầu (Tùng 23/12 11:28): "liệu có thể cho nhân viên bù tiền ở màn bàn giao nữa được không? Nếu đã ghi bù tiền ở màn kiểm tiền thì màn bàn giao hiện ra bù tiền, còn nếu không thì có thể bù tiền ở màn bàn giao."

Màn: BU08–BU13. Nối tiếp B1–B6 (`Thiet_ke_bu_tien_thieu_v0.1.md`).

Dữ kiện: Gò Dầu 23/12 bàn giao 10:55 (đưa 472.000, giữ lại 272.000), ghi cuối ngày 11:02, đếm 200.000, thiếu 34.000. Lúc bàn giao màn không so với sổ nên không ai thấy thiếu.

## Quy tắc đã duyệt
- G1. Số thiếu = lẽ ra trong két − số đếm được khi bàn giao, sau khi trừ phần đã bù. Hết thiếu thì không hỏi. Mức bỏ qua vẫn 1.000 đ.
- G2. Đã bù ở Kiểm tiền: chỉ hiện số thiếu, số bù, giờ, lý do. Bù một phần thì hỏi phần còn lại.
- G3. Chưa ghi cuối ngày vẫn bù được. Gõ số đếm xong app mới hiện lẽ ra bao nhiêu.
- G4. Không bù vẫn bàn giao được. Chưa ghi cuối ngày thì khoản thiếu hiện lại ở Kiểm tiền. Đã ghi cuối ngày thì giữ lý do cũ; nếu thiếu thêm so với lúc kiểm tiền thì bắt buộc lý do và vào Cần xử lý.
- G5. Tiền bù lưu cùng lần bàn giao, cộng vào tiền đưa chủ. Hủy lần bàn giao thì khoản bù hủy theo.
- G6. Bù đủ thì việc két lệch ra khỏi Cần xử lý. Chủ thấy số bù ở phiếu nhận tiền và báo cáo, ghi rõ bù lúc nào.

## Ảnh hưởng khi code
- DB: cột mới ở `cash_handovers` (tiền bù, số đếm được, số thiếu, lý do); `fn_declare_cash_handover`, `_handover_avail`, `_cash_after_count`, `_cash_taken` (chỉ kiểm, không đếm bù hai lần), `fn_attention`, `fn_shrinkage`, `fn_chain_overview`, `fn_staff_month`, thông báo.
- App: `CashGiveForm`, `CashToOwner`, `ket.ts`, `DayEnd` (Kiểm tiền), `dayReport.ts`, phiếu nhận tiền của chủ, lịch sử tiền mặt.
- Kiểm tra: đủ, bù đủ, bù một phần, không bù, giao trước khi ghi cuối ngày, hủy lần giao, bán thêm sau lúc đếm.
