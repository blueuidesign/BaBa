# Thiết kế: chuyển khoản chi giữa chi nhánh và bếp

Phiên bản 0.1 · 22/12/2026 · Trạng thái: **chờ Tùng duyệt, chưa code** · Việc 9 trong danh sách Hà nhắn

## 1. Kết luận

Trong màn Sửa khoản chi có thêm nút **Chuyển sang bếp**. Bấm nút, chọn lý do, là khoản chi rời chi nhánh và nằm ở Bếp chính 01, giữ nguyên ngày chi, số tiền, loại chi.

Tiền két của chi nhánh **không đổi**, vì tiền thật đã rời két đó. "Chi phí của ai" và "tiền lấy từ két nào" là hai chuyện khác nhau, nên DB lưu bằng hai cột khác nhau.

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
| C1 | Cho chuyển khoản chi giữa chi nhánh và bếp cấp hàng cho nó (`outlets.kitchen_id`), hai chiều để chuyển nhầm thì chuyển về được. **Thay một phần quyết định 11/12 14:34 "không chuyển cơ sở".** Mọi loại bản ghi khác và chuyển giữa hai chi nhánh vẫn không cho. | Mua hộ bếp là việc có thật, không chỉ là ghi nhầm |
| C2 | Chỉ người là chủ ở cả hai nơi, và admin, chuyển được. Loan không thấy nút. | Khoản chi rời sổ chi nhánh, sang sổ nơi Loan không có quyền |
| C3 | Két chi nhánh giữ nguyên. App không ghi "bếp nợ chi nhánh 60.000". | Hà là chủ cả hai nơi, bếp không có két riêng |
| C4 | Khoản đã cộng kho thì hàng đi cùng tiền. Kho chi nhánh không đủ hàng thì chặn. | Cho qua thì kho chi nhánh âm, báo cáo sai |
| C5 | Giữ ngày chi, số tiền, loại, ghi chú, người ghi gốc. Lưu thêm người chuyển, giờ chuyển, lý do (bắt buộc). | Giống cách sửa lịch sử tiền mặt đã duyệt 13/12 |
| C6 | Chỉ khoản ghi tay, có ngày chi từ 08/12/2026 (ngày mở Bếp chính 01). Khoản tự sinh từ phiếu nhập và khoản từ file cũ không có nút. | Trước 08/12 chưa có bếp, chuyển vào là báo cáo bếp có chi phí trước ngày mở |

## 4. Ảnh hưởng tới báo cáo

- **Chi phí theo nhóm**: chi nhánh giảm, bếp tăng đúng số tiền. Cộng cả chuỗi không đổi.
- **Lãi ròng**: khoản Nguyên liệu và Vật tư không làm đổi lãi ròng, vì lãi ròng trừ giá vốn theo công thức chứ không trừ tiền mua (`fn_net_report`). Khoản Vận hành và Đầu tư thì lãi ròng chi nhánh tăng, bếp giảm.
- **Kiểm tiền, bàn giao tiền, báo cáo cuối ngày của chi nhánh**: không đổi số nào.

## 5. Màn hình

| Mã | Màn |
|---|---|
| CX01 | Sửa khoản chi: dòng "Tính vào chi phí của Phan Văn Hớn" và nút Chuyển sang bếp. Khoản đang ở bếp thì nút là "Chuyển về Phan Văn Hớn". |
| CX02 | Xác nhận: chi phí hai nơi trước và sau, két không đổi, lý do. Khoản Không lấy từ két thì ẩn khung nói về két. |
| CX03 | Chi phí Phan Văn Hớn sau khi chuyển: khoản cũ gạch ngang, nhãn "Đã chuyển sang Bếp chính 01". |
| CX04 | Chi phí Bếp chính 01: khoản mới có nhãn "Từ Phan Văn Hớn" và "Tiền két Phan Văn Hớn". |
| CX05 | Khoản có cộng kho: hiện thêm tồn kho hai nơi trước và sau. Số tồn 1.500 g là ví dụ. |
| CX06 | Kho chi nhánh không đủ hàng: chưa cho chuyển, nói lý do và việc cần làm. |
| CX07 | Kiểm tiền Phan Văn Hớn: khoản chi cho bếp vẫn nằm trong Chi từ két. Minh họa trường hợp khoản chi ghi trước lúc đếm. |

## 6. Cách làm (sau khi duyệt)

**Migration** (số trống tiếp theo lúc code, chỉ thêm cột):

```sql
alter table expenses
  add column till_outlet_id uuid references outlets(id), -- két nào trả; null = két của chính outlet_id
  add column moved_from_id  uuid references expenses(id), -- khoản gốc trước khi chuyển
  add column moved_by       uuid references auth.users(id);
```

**RPC**
- `fn_move_expense(p_id, p_to, p_reason, p_client_id)` mới: khóa dòng, kiểm quyền hai nơi bằng `can_manage_outlet`, kiểm C1, C4, C6; hủy khoản cũ bằng bản đảo (`fn_reverse_expense`), ghi khoản mới ở nơi nhận với `till_outlet_id` = két đã trả. Có hàng thì ghi phiếu nhập mới ở nơi nhận. Chép cả `period_from`, `period_to`. Gửi lại cùng `client_id` không tạo khoản trùng.
- `_shift_expense`: lọc theo `coalesce(till_outlet_id, outlet_id)` thay cho `outlet_id`. Tổng két của chi nhánh trước và sau khi chuyển bằng nhau, nên `_cash_live`, `_cash_after_count` tự đúng.
- `fn_edit_expense`: giữ `till_outlet_id` khi sửa khoản đã chuyển. Sửa số tiền hoặc hủy khoản đó thì két chi nhánh đổi theo, màn Sửa phải báo trước.
- `fn_till_expenses(p_outlet, p_date)` mới, chỉ đọc: tên và số tiền các khoản chi từ két của chi nhánh, gồm khoản đã chuyển. Cần hàm này vì RLS không cho Loan đọc khoản chi của bếp; thiếu nó thì tổng Chi từ két và danh sách tên không khớp nhau.

**Client**: `ExpenseSheet.tsx`, `Expenses.tsx`, `DayEnd.tsx`, `dayReport.ts`, `HistoryViews.tsx` (chi tiết khoản chi ở Lịch sử bản ghi ghi thêm nơi chuyển đi, chuyển đến).

## 7. Cách kiểm tra

1. Chuyển khoản Tiền két: `_cash_live` của chi nhánh trước và sau giống hệt; chi phí chi nhánh giảm, bếp tăng đúng số.
2. Chuyển sau khi đã đếm tiền và sau khi đã bàn giao: phần "Sau khi đếm" không có dòng mới.
3. Chuyển rồi chuyển về: chi phí hai nơi và két về như đầu.
4. Khoản có cộng kho: tồn hai nơi đổi đúng; thiếu hàng thì bị chặn, không ghi dòng nào.
5. Loan gọi thẳng RPC: bị từ chối. Loan mở Kiểm tiền: vẫn thấy tên khoản đã chuyển.
6. Chuyển Gò Dầu sang Bếp test, hoặc sang chi nhánh khác: bị từ chối.
7. Gửi lại cùng `client_id`: một khoản.

## 8. Khoản 60.000 đ trong ảnh của Hà

Khoản này hiện **không còn để chuyển**. Diễn biến trong dữ liệu:

- 18/12 10:14: Hà ghi "Dây gai buộc card" 60.000 đ ở Phan Văn Hớn, Không lấy từ két. Khoản này còn hiệu lực.
- 21/12 12:37: Loan đếm được 317.000 đ, ghi chú "Nhập phần chi 60k sau".
- 21/12 12:38: Loan ghi khoản 60.000 đ, Tiền két. Đây là khoản trong ảnh.
- 21/12 16:46: Hà hủy khoản đó, lý do "Trùng".

Sau khi hủy, sổ ghi két Phan Văn Hớn ngày 21/12 thiếu 60.300 đ. Dữ liệu không cho biết 60.000 đ lấy từ két ngày 21/12 có phải để trả cho lần mua 18/12 hay không, vì không bản ghi nào nối hai khoản. Cần hỏi Hà. Chưa sửa dữ liệu.

## 9. Đề xuất (ngoài yêu cầu, chưa duyệt)

Lúc ghi khoản chi mới, cho chọn luôn "Mua cho bếp" để khỏi phải chuyển sau. Nhân viên cũng dùng được, vì két vẫn là két chi nhánh.

## 10. Tài liệu cần cập nhật khi duyệt

`docs/Quyet_dinh.md` (dòng 11/12 "không chuyển cơ sở"), `BaBa_Thiet_ke_DB.md` (cột mới ở `expenses`), `BaBa_User_Stories.md` (story chi phí), `Ma_tran_phan_quyen.md` (C2).
