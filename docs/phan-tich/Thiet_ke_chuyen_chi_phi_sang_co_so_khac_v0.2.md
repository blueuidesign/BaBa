# Thiết kế: chuyển khoản chi sang cơ sở khác

Phiên bản 0.2 · 22/12/2026 · Trạng thái: **Tùng duyệt C1–C6 lúc 14:04 ngày 22/12, đã code (`0191`, PR 274)** · Việc 9 trong danh sách Hà nhắn

Đổi so với 0.1 (Tùng 22/12 10:28 "ngoài chuyển cho bếp còn có thể chuyển cho cơ sở khác"): chuyển được cả giữa hai chi nhánh (C1, C6), thêm câu hỏi tiền lấy từ két nào (C3), thêm màn CX08, CX09.

## 1. Kết luận

Hiện app **chưa có** cách chuyển khoản chi sang cơ sở khác, phải hủy rồi ghi lại. Thiết kế này thêm nút **Chuyển cơ sở** trong màn Sửa khoản chi: chọn cơ sở nhận, chọn lý do, là khoản chi rời cơ sở cũ và nằm ở cơ sở mới, giữ nguyên ngày chi, số tiền, loại chi.

Chuyển sang bếp thì tiền két của chi nhánh **không đổi**, vì tiền thật đã rời két đó. Chuyển sang chi nhánh khác thì app hỏi tiền đã lấy từ két nào, vì nơi nhận cũng có két. "Chi phí của ai" và "tiền lấy từ két nào" là hai chuyện khác nhau, nên DB lưu bằng hai cột khác nhau.

## 2. Vì sao phải tách két khỏi chi phí

Số thật ngày 21/12 ở Phan Văn Hớn: két đầu ca 327.000, bán tiền mặt 50.300, đếm được 317.000.

| Cách tính | Lẽ ra trong hộp | Kết quả |
|---|---|---|
| Khoản 60.000 vẫn trừ két Phan Văn Hớn | 317.300 đ | Khớp, lệch 300 đ |
| Chuyển khoản chi mà két đi theo | 377.300 đ | Thiếu 60.300 đ, dù không ai làm mất tiền |

Hủy khoản cũ rồi ghi lại ở bếp, cách duy nhất hiện nay, rơi đúng vào dòng thứ hai.

## 3. Điều cần Tùng duyệt

| Mã | Quy tắc đề xuất | Vì sao |
|---|---|---|
| C1 | Cho chuyển khoản chi giữa mọi cơ sở cùng một cụm bếp (bếp và các chi nhánh có `outlets.kitchen_id` là bếp đó): Phan Văn Hớn, Gò Dầu, Bếp chính 01. Chiều nào cũng được, chuyển nhầm thì chuyển về. **Thay một phần quyết định 11/12 14:34 "không chuyển cơ sở".** Các loại bản ghi khác vẫn không chuyển cơ sở. | Mua hộ nhau là việc có thật. Giới hạn trong cụm để không chuyển nhầm sang cơ sở test |
| C2 | Chỉ người là chủ ở cả hai nơi, và admin, chuyển được. Loan không thấy nút. | Khoản chi rời sổ nơi này sang sổ nơi khác, người chuyển phải có quyền ở cả hai |
| C3 | Chuyển sang bếp: két chi nhánh giữ nguyên. Chuyển giữa hai chi nhánh, khoản Tiền két: bắt buộc chọn tiền đã lấy từ két nào. Chọn két cũ thì két hai nơi không đổi; chọn két nơi nhận thì ngày đó két nơi nhận trừ, két cũ thôi trừ. App không ghi nợ giữa các cơ sở. | Mua hộ thì tiền ra từ két cũ. Ghi nhầm cơ sở thì tiền có thể ra từ két kia. App không biết được, chọn thay thì sẽ có một két báo lệch sai |
| C4 | Khoản đã cộng kho thì hàng đi cùng tiền. Kho nơi chuyển đi không đủ hàng thì **vẫn chuyển, tồn thành âm**, app báo trước số âm. **Tùng chốt 22/12 14:04.** | Hàng thật nằm ở nơi nhận thì sổ nơi nhận phải có; phần âm ở nơi chuyển đi chỉnh lại khi kiểm kho |
| C5 | Giữ ngày chi, số tiền, loại, ghi chú, người ghi gốc. Lưu thêm người chuyển, giờ chuyển, lý do (bắt buộc). | Giống cách sửa lịch sử tiền mặt đã duyệt 13/12 |
| C6 | Chỉ khoản ghi tay. Chuyển vào bếp thì ngày chi phải từ 08/12/2026 (ngày mở Bếp chính 01); giữa hai chi nhánh không giới hạn ngày. Khoản tự sinh từ phiếu nhập và khoản từ file cũ không có nút. | Trước 08/12 chưa có bếp, chuyển vào là báo cáo bếp có chi phí trước ngày mở |

## 4. Ảnh hưởng tới báo cáo

- **Chi phí theo nhóm**: nơi chuyển đi giảm, nơi nhận tăng đúng số tiền. Cộng cả chuỗi không đổi.
- **Lãi ròng**: khoản Nguyên liệu và Vật tư không làm đổi lãi ròng, vì lãi ròng trừ giá vốn theo công thức chứ không trừ tiền mua (`fn_net_report`). Khoản Vận hành và Đầu tư thì lãi ròng nơi chuyển đi tăng, nơi nhận giảm.
- **Kiểm tiền, bàn giao tiền, báo cáo cuối ngày**: không đổi số nào, trừ khi chọn két nơi nhận ở C3. Lúc đó, nếu ngày ấy đã đếm tiền, phần thay đổi hiện ở mục "Sau khi đếm" của cả hai chi nhánh, giống sửa khoản chi hiện nay.

## 5. Màn hình

| Mã | Màn |
|---|---|
| CX01 | Sửa khoản chi: dòng "Tính vào chi phí của Phan Văn Hớn" và nút Chuyển cơ sở. |
| CX08 | Chọn cơ sở nhận: Bếp chính 01 hoặc Gò Dầu. |
| CX02 | Xác nhận chuyển sang bếp: chi phí hai nơi trước và sau, két không đổi, lý do. Khoản Không lấy từ két thì ẩn khung nói về két. |
| CX09 | Xác nhận chuyển sang chi nhánh khác: thêm câu hỏi tiền đã lấy từ két nào. Khoản Không lấy từ két thì không hỏi. |
| CX03 | Chi phí Phan Văn Hớn sau khi chuyển: khoản cũ gạch ngang, nhãn "Đã chuyển sang Bếp chính 01". |
| CX04 | Chi phí Bếp chính 01: khoản mới có nhãn "Từ Phan Văn Hớn" và "Tiền két Phan Văn Hớn". |
| CX05 | Khoản có cộng kho: hiện thêm tồn kho hai nơi trước và sau. Số tồn 1.500 g là ví dụ. |
| CX06 | Kho nơi chuyển đi không đủ hàng: hiện tồn sẽ âm bao nhiêu, nút "Vẫn chuyển". |
| CX07 | Kiểm tiền Phan Văn Hớn: khoản chi cho bếp vẫn nằm trong Chi từ két. Minh họa trường hợp khoản chi ghi trước lúc đếm. |

## 6. Cách làm

**Migration** (`0191_chuyen_chi_phi_co_so.sql`, chỉ thêm cột):

```sql
alter table expenses
  add column till_outlet_id uuid references outlets(id), -- két nào trả; null = két của chính outlet_id
  add column moved_from_id  uuid references expenses(id), -- khoản gốc trước khi chuyển
  add column moved_by       uuid references auth.users(id),
  add column moved_at       timestamptz,
  add column moved_to_outlet_id uuid references outlets(id); -- ghi ở khoản cũ: đã chuyển đi đâu
```

**RPC**
- `fn_move_expense(p_id, p_to, p_till, p_reason, p_client_id)` mới: khóa dòng, kiểm quyền hai nơi bằng `can_manage_outlet`, kiểm C1, C6 (không chặn khi tồn âm, C4); hủy khoản cũ bằng bản đảo (`fn_reverse_expense`), ghi khoản mới ở nơi nhận với `till_outlet_id` = két đã trả (`p_till`; bắt buộc khi hai nơi đều là chi nhánh và khoản lấy từ két), ghi rõ `cash_source`, vì khoản cũ để trống cột này thì `in_till` lại suy từ giờ chấm ra của cơ sở mới. Có hàng thì ghi phiếu nhập mới ở nơi nhận. Chép cả `period_from`, `period_to`. Gửi lại cùng `client_id` không tạo khoản trùng.
- `_shift_expense`: lọc theo `coalesce(till_outlet_id, outlet_id)` thay cho `outlet_id`. Giữ két cũ thì tổng két trước và sau khi chuyển bằng nhau, nên `_cash_live`, `_cash_after_count` tự đúng.
- `fn_edit_expense`: giữ `till_outlet_id` khi sửa khoản đã chuyển. Sửa số tiền hoặc hủy khoản đó thì két chi nhánh đổi theo, màn Sửa phải báo trước.
- `fn_till_expenses(p_outlet, p_date)` mới, chỉ đọc: tên và số tiền các khoản chi từ két của chi nhánh, gồm khoản đã chuyển. Cần hàm này vì RLS không cho Loan đọc khoản chi của cơ sở khác; thiếu nó thì tổng Chi từ két và danh sách tên không khớp nhau.

- `fn_expense_move_info(p_id)` mới, chỉ đọc: nơi nhận được phép, chi phí và tồn kho hai nơi trước và sau khi chuyển.
- `expense_move(expenses)`: cột tính sẵn trả tên cơ sở chuyển đi, chuyển đến, két đã trả, để màn Chi phí ghi nhãn mà không cần quyền đọc cơ sở kia.
- `fn_reverse_expense_inner`: khoản lấy từ két cơ sở khác thì phải là chủ của cả nơi đó mới sửa, hủy được. `fn_edit_purchase` giữ két đã trả. `fn_history_detail` thêm phần chuyển cơ sở.

**Client**: `src/lib/moveExpense.ts`, `src/components/MoveExpense.tsx` (hai bước), `ExpenseSheet.tsx`, `Expenses.tsx`, `DayEnd.tsx`, `dayReport.ts`, `HistoryViews.tsx` (chi tiết khoản chi ở Lịch sử bản ghi ghi thêm nơi chuyển đi, chuyển đến).

## 7. Cách kiểm tra

1. Chuyển khoản Tiền két sang bếp, và sang chi nhánh khác mà chọn két cũ: `_cash_live` của chi nhánh trước và sau giống hệt; chi phí nơi chuyển đi giảm, nơi nhận tăng đúng số. Chọn két nơi nhận: két cũ tăng, két nhận giảm đúng số tiền. Không gửi két khi chuyển giữa hai chi nhánh: bị từ chối.
2. Giữ két cũ, chuyển sau khi đã đếm tiền và sau khi đã bàn giao: phần "Sau khi đếm" không có dòng mới.
3. Chuyển rồi chuyển về: chi phí hai nơi và két về như đầu.
4. Khoản có cộng kho: tồn hai nơi đổi đúng; thiếu hàng vẫn chuyển, tồn nơi chuyển đi âm đúng phần thiếu.
5. Loan gọi thẳng RPC: bị từ chối. Loan mở Kiểm tiền: vẫn thấy tên khoản đã chuyển.
6. Phan Văn Hớn sang Gò Dầu: được. Sang Bếp test, Quầy Hồng Gai: bị từ chối. Khoản trước 08/12 vào bếp: bị từ chối.
7. Gửi lại cùng `client_id`: một khoản.

## 8. Khoản 60.000 đ trong ảnh của Hà

Khoản này hiện **không còn để chuyển**. Diễn biến trong dữ liệu:

- 18/12 10:14: Hà ghi "Dây gai buộc card" 60.000 đ ở Phan Văn Hớn, Không lấy từ két. Khoản này còn hiệu lực.
- 21/12 12:37: Loan đếm được 317.000 đ, ghi chú "Nhập phần chi 60k sau".
- 21/12 12:38: Loan ghi khoản 60.000 đ, Tiền két. Đây là khoản trong ảnh.
- 21/12 16:46: Hà hủy khoản đó, lý do "Trùng".

Sau khi hủy, sổ ghi két Phan Văn Hớn ngày 21/12 thiếu 60.300 đ. Dữ liệu không cho biết 60.000 đ lấy từ két ngày 21/12 có phải để trả cho lần mua 18/12 hay không, vì không bản ghi nào nối hai khoản. Cần hỏi Hà. Chưa sửa dữ liệu.

## 9. Đề xuất (ngoài yêu cầu, chưa duyệt)

Lúc ghi khoản chi mới, cho chọn luôn "Mua hộ" cơ sở nào để khỏi phải chuyển sau. Nhân viên cũng dùng được, vì két vẫn là két chi nhánh.

## 10. Tài liệu cần cập nhật khi duyệt

`docs/Quyet_dinh.md` (dòng 11/12 "không chuyển cơ sở"), `BaBa_Thiet_ke_DB.md` (cột mới ở `expenses`), `Ma_tran_phan_quyen.md` (C2).
