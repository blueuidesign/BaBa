# Ma trận phân quyền · Kho BaBa

Phiên bản 1.1 · 11/12/2026 · Tùng yêu cầu 09/12 16:36 ("Cần tạo ra ma trận phân quyền để check lại"). 1.1: nhân viên tự hủy hàng hỏng, sửa và hủy chi phí của mình (Tùng 11/12 10:04, 10:06; 0153).

Bảng này ghi **app đang làm gì** (đọc từ hàm `fn_*` bản mới nhất trong `supabase/migrations/` và màn hình), để Tùng soát. Chỗ nào Tùng muốn khác thì ghi vào cột Ghi chú, em sửa theo.

**Ba vai trò** (CLAUDE.md, phần Phân quyền):

- **Admin** (`org_memberships`): thấy và làm được ở mọi cơ sở trong chuỗi.
- **Chủ cơ sở** (`memberships.role = 'owner'`): chủ một hoặc nhiều cơ sở. Chủ của cơ sở bếp gọi là chủ bếp.
- **Nhân viên** (`memberships.role = 'staff'`): nhân viên một cơ sở.

**Cách đọc:** ✓ làm được; – không làm được; "mình" là chỉ của chính người đó. Mọi quyền chỉ áp dụng ở cơ sở người đó có tên. Từ 09/12 (Tùng 16:26, 16:38), màn nào cũng chỉ hiện số của **cơ sở đang chọn**: chọn chi nhánh thì thấy chi nhánh đó; chọn bếp thì thấy cả cụm (bếp và các chi nhánh của bếp); chọn "Cả chuỗi" (thiết kế BK19) thì thấy mọi cơ sở mình có quyền.

## Bán hàng và đơn

| Việc | Admin | Chủ cơ sở | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Ghi đơn | ✓ | ✓ | ✓ | `fn_post_order` | Bếp không ghi đơn (Tùng 08/12) |
| Ghi đơn cho ngày cũ (7 ngày) | ✓ | ✓ | — | `fn_post_order`, `fn_sale_days` | Tùng 24/12 17:09 |
| Sửa thông tin đơn, đánh dấu tặng | ✓ | ✓ | ✓ | `fn_set_order_info`, `fn_set_order_gift` | |
| Hủy đơn (bản ghi đảo) | ✓ | ✓ | ✓ đơn trong 7 ngày | `fn_reverse_order` | 0064 |
| Xem doanh thu | ✓ | ✓ | ✓ | | |
| Xem giá vốn, lãi, chi tiết giá vốn | ✓ | ✓ | – | | Tùng 09/12 14:39, 14:42 |
| Xem như người khác (chỉ xem) | Chỉ mr.tungvx@gmail.com | – | – | `fn_view_as_context` | 0139, Tùng 10/12 11:05; app chặn mọi lệnh ghi khi đang xem |

## Khách hàng (0217, Tùng 24/12 15:56)

| Việc | Admin | Chủ cơ sở | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Xem danh sách, chi tiết khách | ✓ | ✓ mọi chi nhánh mình quản lý | ✓ khách của chi nhánh mình, chỉ thấy đơn ở chi nhánh mình | `fn_customers`, `fn_customer` | Không đọc thẳng được bảng `customers` |
| Tra khách bằng đủ số điện thoại | ✓ | ✓ | ✓ | `fn_customer_by_phone` | Khách chi nhánh khác chỉ hiện tên và chi nhánh |
| Thêm, sửa khách | ✓ | ✓ | ✓ khách của chi nhánh mình | `fn_save_customer` | |
| Gộp, tách, bỏ qua gợi ý trùng | ✓ | ✓ khi quản lý mọi chi nhánh của cả hai khách | – | `fn_save_customer_merge`, `fn_save_customer_split`, `fn_mark_customers_not_same` | |

## Đầu ngày, cuối ngày, tiền

| Việc | Admin | Chủ cơ sở | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Chấm công, chụp ảnh chấm công | ✓ | ✓ | ✓ | `fn_check_attendance` | Mỗi cơ sở mỗi ngày một người (0123) |
| Ghi tiền đầu ngày | ✓ | ✓ | ✓ | `fn_set_cash_open` | |
| Chụp ảnh cơ sở | ✓ | ✓ | ✓ | `fn_add_outlet_photo` | |
| Ghi cuối ngày | ✓ | ✓ | ✓ một lần | `fn_post_day_end` | Nhân viên ghi lại phải được chủ cho |
| Cho sửa báo cáo cuối ngày | ✓ | ✓ | – | `fn_grant_day_end_edit` | |
| Hoàn tác bản ghi cuối ngày | ✓ | ✓ | ✓ khi được cho sửa | `fn_reverse_day_end` | |
| Báo giao tiền | ✓ | ✓ | ✓ | `fn_declare_cash_handover` | |
| Chủ nhận tiền, đổi thành chưa nhận | ✓ | ✓ | – | `fn_confirm_cash_handover`, `fn_unreceive_cash_handover` | |
| Ghi chi phí | ✓ | ✓ | ✓ | `fn_post_expense_v2` | 0055 |
| Sửa, hủy chi phí | ✓ | ✓ | ✓ khoản mình ghi, ngày chi trong 7 ngày | `fn_edit_expense`, `fn_reverse_expense` | 0153, Tùng 11/12 10:06. Khoản mua nguyên liệu: hủy luôn phiếu nhập kèm |
| Chuyển khoản chi sang cơ sở khác | ✓ | ✓ khi là chủ cả hai nơi | – | `fn_move_expense`, `fn_expense_move_info` | 0191, Tùng 22/12 14:04. Khoản lấy từ két cơ sở khác: phải là chủ cả nơi đó mới sửa, hủy được |

## Chấm công và lương

| Việc | Admin | Chủ cơ sở | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Xem Bảng công | ✓ mọi người | ✓ mọi người | ✓ mình | `fn_attendance` | |
| Duyệt công, sửa giờ công, ghi công ngày quên chấm | ✓ | ✓ | – | `fn_adjust_attendance` | |
| Xem lương tạm tính | ✓ | ✓ | ✓ mình | | 30.000 đ/giờ (0123) |
| Báo cáo nhân viên trong tháng | ✓ | ✓ | – | `fn_staff_month` | |

## Kho

| Việc | Admin | Chủ cơ sở | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Nhập hàng, kiểm kho | ✓ | ✓ | ✓ | `fn_post_purchase`, `fn_post_count` | |
| Sửa, hủy phiếu nhập | ✓ | ✓ | – (trừ phiếu đi kèm khoản chi của mình, hủy qua màn Chi phí) | `fn_edit_purchase`, `fn_reverse_purchase` | 0153 |
| Hủy hàng hỏng (màn riêng), ghi bù 7 ngày | ✓ | ✓ | ✓ | `fn_post_ingredient_waste` | 0153, Tùng 11/12 10:04 |
| Hoàn tác phiếu hủy hàng | ✓ | ✓ | ✓ phiếu mình ghi, trong 7 ngày | `fn_reverse_ingredient_waste` | 0153: trước đây nhân viên hoàn tác được phiếu của bất kỳ ai |
| Thẻ kho | ✓ | ✓ | – | `fn_stock_card` | |
| Nấu nước đường: lên, bỏ kế hoạch, ghi Đã nấu | ✓ | ✓ | ✓ | `fn_save_syrup_plan`, `fn_cancel_syrup_plan`, `fn_finish_syrup_cook` | |
| Hoàn tác mẻ nước đường | ✓ | ✓ | – | `fn_reverse_syrup` | |
| Xem lịch nhắc theo thứ | ✓ | ✓ | ✓ chi nhánh mình | `outlet_reminders` (RLS) | 0190 |
| Thêm, sửa, ngừng nhắc việc | ✓ | ✓ khi quản lý mọi chi nhánh được nhắc | – | `fn_save_reminder`, `fn_cancel_reminder` | 0190, Tùng 22/12 |

## Bếp và giao hàng

| Việc | Admin | Chủ bếp | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Lên kế hoạch giao, chốt | ✓ | ✓ | ✓ người ở bếp | `fn_lock_delivery_plan` | Hiện bếp chỉ có chủ (Tùng 09/12) |
| Ghi mẻ nấu, nấu xong | ✓ | ✓ | ✓ người ở bếp | `fn_post_cook_batch`, `fn_finish_cook_batch` | |
| Hoàn tác mẻ nấu | ✓ | ✓ | – | `fn_reverse_cook_batch` | |
| Chia hàng, gửi phiếu | ✓ | ✓ | ✓ người ở nơi gửi | `fn_share_plan`, `fn_send_transfer` | |
| Nhận phiếu | ✓ | ✓ | ✓ người ở nơi nhận | `fn_receive_transfer` | |
| Chốt dòng cân lệch | ✓ | ✓ chủ nơi gửi hoặc nơi nhận | – | `fn_resolve_transfer_line` | |
| Hủy phiếu chưa nhận | ✓ | ✓ | – | `fn_cancel_transfer` | |

## Báo cáo

| Việc | Admin | Chủ cơ sở | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Cần xử lý: xem danh sách | ✓ | ✓ | ✓ cơ sở mình | `fn_attention` | Nhân viên không mở chi tiết (0121) |
| Báo cáo cuối ngày | ✓ | ✓ | ✓ các ngày mình ghi | | |
| Đối chiếu kho, Hạn dùng, Hao hụt, Giá trị hàng tồn | ✓ | ✓ | – | `fn_expiry_board`, `fn_shrinkage`, `fn_stock_value` | |
| Báo cáo bếp | ✓ | ✓ chủ bếp | – | `fn_kitchen_report` | |
| Tổng quan cụm, cả chuỗi | ✓ | ✓ | – | `fn_chain_overview` | |
| Xuất file tất cả cơ sở | ✓ | – | – | | |

## Thiết lập và người dùng

| Việc | Admin | Chủ cơ sở | Nhân viên | Hàm | Ghi chú |
|---|---|---|---|---|---|
| Sửa các số ở Thiết lập (giờ, ngưỡng, tiền để lại, lương giờ…) | ✓ | ✓ | – | `fn_set_org_setting` | Tùng 09/12 16:36 giữ |
| Tỷ lệ nấu từng loại hạt | ✓ | – | – | `fn_set_org_setting` | Tùng 09/12 16:36 |
| Bật chi nhánh dùng bếp, gắn chi nhánh với bếp | ✓ | – | – | `fn_set_org_setting` | |
| Danh sách hộp | ✓ | ✓ | – | `fn_save_box` | |
| Tạo cơ sở | ✓ | – | – | `fn_create_outlet` | |
| Mời, bỏ người trong cơ sở | ✓ | ✓ cơ sở mình | – | `fn_invite_member`, `fn_remove_member` | |

## Lưu ý

- Mọi quyền trên được kiểm ở database (RLS và các hàm `fn_*`); giao diện chỉ ẩn hoặc làm mờ.
- Thiết lập dùng chung cả chuỗi: chủ của một cơ sở sửa số thì mọi cơ sở đổi theo. Đây là chỗ Tùng nên soát lại.
