# Thông tin kho ở chi nhánh, số chai và ly, Tồn kho 5 tab · v0.2 · 22/12/2026

**Trạng thái:** chờ Tùng duyệt, chưa code. Việc 16 trên bảng Việc Hà nhắn. Màn TK07, TK09–TK18 (bản 2 theo góp ý Tùng 22/12 14:44; bỏ TK08), thay TK01–TK05 (11/12).

## Nguồn
- Hà: "Với app chưa hiển thị số chai/ số ly giấy. Vì mình cũng cần quản lý kho chai & ly".
- Tùng 22/12 14:20: chi nhánh có mục Thông tin kho cuối Trang chủ như bếp, bấm vào ra Tồn kho, nhập hàng; đủ nguyên liệu các trạng thái, vật tư, loại đã chia theo ly; Tổng quan đầy đủ hết; Tồn kho ở bếp gọn tab lại, gộp Sẵn dùng và Cấp đông thành một tab có hai tab nhỏ, chia theo ly để riêng.

## Thiết kế
- **Trang chủ chi nhánh (TK07):** thẻ Thông tin kho dưới cùng, ngắn như ở bếp chính: loại sắp thiếu, số loại hàng khô và vật tư, tổng sẵn dùng, cấp đông, theo ly. Không có ô chai, ly riêng.
- **Chai, ly giấy** là hai dòng thường trong Vật tư, cùng kiểu với mọi loại khác.
- **Tổng quan (TK10, TK17 khi mở hết):** danh sách trên 6 dòng chỉ hiện 5 dòng đầu, loại sắp thiếu đứng trước; bấm "Hiện thêm N nguyên liệu", "Hiện thêm N loại vật tư" thì mở tại chỗ, có "Thu gọn".
- **Nhập số đang có (TK18 → TK09):** nút nằm ở tab Vật tư khi chưa có số đầu. Đếm một lần; loại chưa đếm để trống, nhập sau.
- **Tồn kho (TK10–TK18):** chi nhánh và bếp dùng chung 5 tab: Tổng quan · Gốc (Chưa chế biến, Sơ chế) · Sẵn dùng (Tươi, Cấp đông) · Theo ly · Vật tư. Trước đây bếp có 6 tab, thêm Theo ly là 7.
- **Bỏ Hủy hàng hỏng, Nhà cung cấp khỏi màn Tồn kho.** Cả hai vẫn ở Tài khoản; Hủy hàng hỏng còn là một bước của Ghi cuối ngày. Sổ sữa lẻ giữ lại vì đây là lối vào duy nhất.
- **Đủ loại (đối chiếu danh mục đang dùng 22/12):** 11 hạt, củ quả; 6 loại bột, đường, syrup; 24 vật tư (10 đồ đựng, tem, túi; 14 card, gồm Card mới). Đá có trong danh mục nhưng chi nhánh và bếp chưa từng ghi số nên không hiện.
- Đang giao và tổng cấp đông trước hiện lặp ở nhiều tab của bếp, nay chỉ nằm ở Tổng quan.

## Dữ kiện đã tra (database 22/12/2026)
- Tồn vật tư các cơ sở được đặt về 0 ngày 09/12, sau đó chi nhánh không nhập số đầu và không ghi phiếu nhập, nên bán bao nhiêu âm bấy nhiêu: chai Gò Dầu −163, Phan Văn Hớn −142; ly Gò Dầu −4, Phan Văn Hớn 0. Tem, dây gai, túi, card cũng vậy.
- Sổ kho không lưu phần chia theo ly. Số ly chỉ có trong lần cân cuối ngày (`day_end_weigh_parts.cups`) và tới nay mới ghi một lần: Phan Văn Hớn 17/12, 3 ly Mầm Sáng Đen Nhánh cấp đông. Phiếu giao theo ly cũng bị tách ra thành gam.
- Ở chi nhánh, sổ gộp Tươi, Cấp đông và Theo ly vào một số "đã nấu". Muốn tách phải dựa vào lần cân gần nhất.
- Mức tối thiểu của chi nhánh đang bằng mức của bếp (hạt điều, đậu đỏ, bắp 3.000 g), nên hạt nào ở chi nhánh cũng bị báo thiếu.
- 7 phiếu trả hàng hết hạn về Bếp chính 01 (10/12–22/12) chưa phiếu nào được nhận.

## Cần Tùng duyệt
- **T1. Số đầu không tính lệch.** Lần đầu nhập số cho một vật tư ghi thành phiếu đặt lại tồn (`stock_counts.kind = 'reset'`, có sẵn từ 0142), không vào Hao hụt. Từ lần sau dùng Kiểm kho như cũ. Chủ và nhân viên của chi nhánh đều nhập được, giống Kiểm kho hiện nay.
- **T2. "Sắp thiếu" ở chi nhánh.** Hạt: tổng mọi trạng thái không đủ bán **hai ngày** (trung bình 14 ngày gần nhất; Tùng chốt 22/12 15:00, trước đó đề xuất một ngày). Bột, đường, vật tư: giữ mức tối thiểu đang đặt.
- **T3. Bán thì trừ phần nào trước.** Chỉ để hiển thị, sổ kho không đổi: trừ ly đã chia sẵn của đúng món đó, hết thì trừ Tươi, rồi Cấp đông. Lần cân cuối ngày sau sẽ chỉnh lại theo số thật.

## Phụ thuộc
- **Việc 17 (Đ3).** Hiện lưu Ghi cuối ngày xong, app tự lập phiếu trả bếp cho hàng tươi quá hạn trên sổ, nên Tươi về gần 0 dù hàng còn ở quầy. Phải xong Đ3 thì số Tươi buổi chiều mới đúng.
- **Việc 1 (bếp nhập tồn theo ly).** Chưa giao. Tab Theo ly ở bếp chừa sẵn, hiện "chưa có".

## Cách làm khi được duyệt
- Migration: hàm đọc `fn_branch_stock` (gốc từ sổ, tách Tươi, Cấp đông, Theo ly từ lần cân gần nhất và số bán sau đó) và hàm ghi số đầu, tự kiểm quyền, có `client_id`.
- Client: thẻ Thông tin kho dùng chung cho `Home.tsx`; `Stock.tsx` và `KitchenStock.tsx` dùng chung khung 5 tab.
- Kiểm tra: nhập 180 chai, bán 1 chai thì thẻ hiện 179; Hao hụt không đổi; tổng Tươi + Cấp đông + Theo ly quy ra gam bằng số trên sổ.

## Số mẫu trong ảnh
Chai 180, ly 140, mọi vật tư khác của chi nhánh và 7 ly chia sẵn là số mẫu. Nguyên liệu Phan Văn Hớn là số cân thật 22/12 lúc 11:04; số của bếp là sổ thật.
