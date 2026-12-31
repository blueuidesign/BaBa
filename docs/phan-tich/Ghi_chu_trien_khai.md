# Ghi chú triển khai · Kho BaBa bản 1

Phiên bản 1.1 · 11/11/2026 (thêm phần mở rộng theo biên bản 11/11)

Tài liệu này ghi lại **code thực tế khác thiết kế ở đâu**, màn hình nằm ở file nào, và còn thiếu những gì. Đọc sau `BaBa_User_Stories.md` và `BaBa_Thiet_ke_DB.md`. Nếu tài liệu này mâu thuẫn với hai tài liệu kia về chuyện **code đang làm gì**, tin tài liệu này. Còn chuyện **code nên làm gì**, tin User Stories.

---

## 1. Trạng thái

| Hạng mục | Trạng thái |
| --- | --- |
| Database (migration 0001–0011) | Đã chạy trên Supabase project `fsqpajvjjmpyrgllrhgz`. Đã kiểm thử luồng nấu → bán → đối chiếu → chuyển tồn trong transaction rollback |
| Migration 0012 (thực đơn 9 món), 0013 (chi phí, tháng cũ, tiền đầu ngày, mở khóa ngày, quyền) | Đã chạy trên Supabase 11/11/2026. Đã thử ghi/hủy chi phí, nhập tháng cũ (chặn tháng hiện tại), tiền đầu ngày, danh sách người, lãi lỗ tháng trong transaction rollback |
| Frontend 18 trang | Đã code, `npm run typecheck` và `npm run build` sạch. Chưa có test tự động |
| Deploy | Repo đã nối Vercel; cần 2 biến môi trường (xem README) |
| Đăng nhập bằng mã 6 số | **Đang chặn.** Supabase gói Free không cho sửa mẫu email khi chưa có custom SMTP, mà mẫu mặc định chỉ có link. Cần cài SMTP Resend rồi thêm `{{ .Token }}` vào mẫu "Magic link or OTP" và "Confirm sign up". Tạm thời bấm link trong email vẫn đăng nhập được (app tự nhận phiên từ URL), điều kiện Site URL trỏ đúng địa chỉ Vercel |
| Email nhắc đặt hàng | Chưa có. Thông báo chỉ hiện trong app (`notifications.emailed_at` luôn null) |
| Migration 0014 (tên 2 món mới, giá theo dòng 15/20/25/30K, bỏ cốt cold brew), 0015 (trigger gửi push qua pg_net) | Đã chạy 11/11/2026 |
| Thông báo đẩy (Web Push) | Code đã có: `src/sw.ts` (service worker nhận push), `src/lib/push.ts`, `src/components/PushCard.tsx` (nút bật ở Tài khoản và Thông báo), Edge Function `supabase/functions/send-push`, migration `0016_push_keys.sql`. Đã chạy `0016` và deploy `send-push` (verify_jwt = false) ngày 11/11/2026. Đã thử: lấy khóa công khai (200), gọi từ DB với khóa hook đúng (qua được bước kiểm khóa). Còn thử trên iPhone thật |

---

## 2. Màn hình ↔ đường dẫn ↔ file

Bản thiết kế gốc là artifact Design `5a78cd59-3e4a-4a15-b6be-f7d2cb82e624` trên claude.ai. Bản xuất HTML của từng màn nằm ở `docs/thiet-ke/man-hinh/<mã>.dc.html` (mở bằng trình duyệt; `Main.dc.html` là A01). `N01.dc.html` là sơ đồ điều hướng.

| Mã | Tên | Route | File |
| --- | --- | --- | --- |
| A01, A02, S01 | Đăng nhập, nhập mã, lỗi mã | (khi chưa đăng nhập) | `src/pages/Login.tsx` |
| TM03–TM09 | Tiền mặt: nhân viên giao tiền, chủ nhận, lịch sử (08/12; chưa làm TM01, TM02 xác nhận tiền đầu ngày, tab Đang ở các két, thông báo) | `/tien-mat` | `src/pages/CashHandover.tsx`, `src/lib/cash.ts` |
| CC01, CC01b, CC01c, TM01, TM02 | Ghi đầu ngày 3 bước: chấm công, ảnh, tiền có sẵn trong két | `/dau-ngay` | `src/pages/StartDay.tsx`, `src/components/AttendancePhotos.tsx`, `src/lib/attendance.ts` |
| CC03 | Chấm công cuối ngày | `/cham-ra` | `src/pages/StartDay.tsx` (kind="out") |
| CC04–CC07 | Bảng công tháng, ảnh từng ngày (đã có chặn chấm công khi hôm trước chưa ghi cuối ngày, CC02; chưa làm: sửa công, xuất file, xóa ảnh quá 45 ngày) | `/bang-cong` | `src/pages/Timesheet.tsx` |
| BK13, BK14, BK15, CN15 | Báo cáo cuối ngày: chủ đổi chi nhánh, đổi ngày, sao chép; ngày chưa có báo cáo; danh sách theo ngày; nhân viên xem lại (có chủ cho sửa trong 3 ngày, danh sách bản cũ BK17, CN16; chưa làm: thông báo BK16; báo cáo ngày của bếp BK20) | `/bao-cao-ngay` | `src/pages/DayReports.tsx`, `src/lib/dayReport.ts` |
| X01–X05 | Giảm giá: 5% · 10% · Theo tiền (19/11) | sheet trong Ghi đơn, thẻ trong Sửa đơn | `src/components/DiscountPicker.tsx`, `src/lib/discount.ts` |
| TC01–TC05, TC08 | Khách đưa card: Số card ở màn Giảm giá, Rà soát, Sửa đơn, Chi tiết đơn, Hóa đơn (22/12, 0189) | sheet trong Ghi đơn, thẻ trong Sửa đơn | `src/components/DiscountPicker.tsx`, `src/lib/discount.ts`, `src/lib/cardOff.ts` |
| TC06 | Giảm giá trong kỳ (mở từ tab Báo cáo) | `/bao-cao/giam-gia?tu=&den=` | `src/pages/DiscountReport.tsx`, `src/lib/discountReport.ts` |
| TC09–TC13 | Card cộng lại vào kho, bớt card rách hỏng; Chi tiết đơn có phần Card thu lại, Sửa số cộng kho (23/12, 0200) | sheet Giảm giá, Rà soát, Sửa đơn, `/bao-cao/don/:id` | `src/components/DiscountPicker.tsx`, `src/components/CardReturned.tsx`, `src/lib/cardReturned.ts` |
| TC14, TC15 | Card thu lại trong Giảm giá trong kỳ; dòng Khách trả card ở Thẻ kho (23/12, 0200) | `/bao-cao/giam-gia`, `/kho/:id/the` | `src/pages/DiscountReport.tsx`, `src/pages/StockCard.tsx` |
| TC07 | Thiết lập: Chương trình card | `/thiet-lap` | `src/pages/Settings.tsx` |
| CX01–CX09 | Chuyển khoản chi sang cơ sở khác (22/12, 0191) | nút trong Sửa khoản chi ở `/chi-phi` | `src/components/MoveExpense.tsx`, `src/lib/moveExpense.ts`, `src/components/ExpenseSheet.tsx`, `src/pages/Expenses.tsx`, `src/pages/DayEnd.tsx` |
| QY01–QY10, QY12, QY16 | Quỹ chủ cơ sở (23/12, 0204) | `/tien-mat/quy`, `/vi-sao`, `/ghi`, `/ghi/:kind`, `/kiem`, `/kiem/:id`, `/lich-su` | `src/pages/Fund.tsx`, `FundMove.tsx`, `FundCount.tsx`, `FundHistory.tsx`, `src/lib/fund.ts`, `src/components/FundBits.tsx` |
| QY11, QY13–QY15 | Nguồn tiền khi có quỹ (23/12, 0204) | ô Nguồn tiền ở `/chi-phi`, `/kho/nhap` | `src/components/CashSource.tsx` |
| PG03–PG11, PG17, PG18 | Phiếu giao theo ly, nhận, chốt số, phiếu trả về bếp (23/12, 0207) | `/giao-hang`, `src/pages/TransferNew.tsx`, `src/pages/Transfers.tsx`, `src/components/TransferBody.tsx` | |
| PG12–PG16, PG19 | Tồn kho có hạn dưới tên, hàng sắp hết hạn, việc chủ nhờ (0207) | `/kho`, `/kho/het-han`, `/kho/viec-nho`, `/kho/con/:id`, `src/pages/StockDue.tsx` | |
| PG20–PG22 | Thẻ phiếu trên cùng Trang chủ (0207) | `src/components/NoticeCard.tsx` | |
| TQ01–TQ06, TQ14–TQ15 | Tặng quà mỗi đơn (23/12, 0208) | `src/components/GiftPack.tsx`, `src/components/GiftSetup.tsx`, `src/lib/giftPack.ts` | Còn thiếu số phần quà mỗi chi nhánh (chờ Tùng). Một phần 5.000 đ, chọn số phần 0–99 mỗi đơn (0234, 29/12), mục Quà tặng riêng trong báo cáo lãi (0228, TQ11–TQ13) |
| NB01–NB08 | Chọn ngày bán khi ghi đơn, khách trả lúc nào, thu tiền đơn ngày trước | `/ban`, `/hoa-don`, `/cuoi-ngay`, `/bao-cao-ngay` | `src/pages/Order.tsx`, `src/components/PaidWhen.tsx`, `src/components/OldCash.tsx`, `src/lib/backdate.ts` |
| X06–X08 | Sửa đơn: Ngày bán, Đổi ngày | `/bao-cao/don/:id/sua` | `src/pages/OrderEdit.tsx`, `src/components/MoveDateSheet.tsx` |
| BT01–BT02 | Báo cáo tháng: thẻ Đơn chưa thanh toán (22/12) | `/bao-cao?ky=month` | `src/components/UnpaidOrders.tsx`, `src/pages/Revenue.tsx` |
| HD01–HD04 | Hóa đơn theo Ngày, Tuần, Tháng, Tất cả (22/12) | `/hoa-don?ky=&off=&chua-nhan=1` | `src/pages/DayOrders.tsx`, `src/lib/invoicePeriod.ts`, `src/components/PeriodStep.tsx` |
| X09–X10 | Hóa đơn: Chọn nhiều đơn, đổi ngày | `/hoa-don` | `src/pages/DayOrders.tsx`, `src/components/MoveDateSheet.tsx` |
| A03 | Chọn / tạo cơ sở | `/co-so` | `src/pages/Outlets.tsx` |
| A04, S02 | Trang chủ, trang chủ trống đầu ngày | `/` | `src/pages/Home.tsx` |
| B01, S03, S04 | Ghi đơn, mất mạng / món hết, lỗi lưu | `/ban` | `src/pages/Order.tsx` |
| B02 | Đã lưu đơn | `/ban/da-luu` | `src/pages/OrderSaved.tsx` |
| C01 | Kế hoạch nấu | `/nau` | `src/pages/CookPlan.tsx` |
| C02, C04 | Nguyên liệu tổng / theo món, ghi đã nấu | `/nau/nguyen-lieu?plan=&xem=mon` | `src/pages/Ingredients.tsx` |
| C03 | Mẻ syrup, cốt | `/nau/me` | `src/pages/Batches.tsx` |
| TK07, TK10–TK19 (thay D01, S05) | Tồn kho 5 tab, dùng chung chi nhánh và bếp | `/kho` | `src/pages/Stock.tsx` |
| D02 | Chi tiết vật tư | `/kho/:id` | `src/pages/StockItem.tsx` |
| D03 | Nhập hàng | `/kho/nhap?vt=` | `src/pages/Purchase.tsx` |
| D04 | Chai đang có | `/kho/chai` | `src/pages/Bottles.tsx` |
| KO01–KO06 (thay D05, BK21, BK22) | Kiểm kho | `/kho/kiem-ke` | `src/pages/StockCount.tsx` |
| E01–E03 | Đối chiếu cuối ngày (3 bước trong một trang) | `/doi-chieu?ngay=` | `src/pages/DayClose.tsx` |
| F01, F05, F06, F07 | Báo cáo Ngày · Tuần · Tháng · Toàn bộ, lãi lỗ theo nhóm, hoàn vốn | `/bao-cao` | `src/pages/Revenue.tsx` |
| F04 | Xuất file Excel (CSV) | `/bao-cao/xuat` | `src/pages/Export.tsx` (CSV ở `src/lib/reports.ts`) |
| DS01–DS04 | Xem khoản chi đã sửa, đã hủy (31/12) | bấm khoản gạch ngang ở `/chi-phi` | `src/components/ExpenseHistory.tsx`, `src/lib/expenseHistory.ts` |
| H01, H05, H06 | Chi phí theo 4 nhóm, theo loại, trống (ô trên thanh dưới) | `/chi-phi` | `src/pages/Expenses.tsx` |
| — | Chi tiết chi phí: từng nhóm, từng loại, số tiền đầy đủ (nút Chi tiết ở card biểu đồ tròn, Tùng 06/12) | `/chi-phi/chi-tiet?tu=&den=&nhan=&nhom=` | `src/pages/ExpenseDetail.tsx` |
| GV01–GV04 | Chi tiết giá vốn: theo món, theo nguyên liệu, túi đựng, đối chiếu (bấm dòng Giá vốn hàng đã bán ở Báo cáo) | `/bao-cao/gia-von?tu=&den=&nhan=&xem=` | `src/pages/CostDetail.tsx` |
| — | Thực đơn từng cơ sở (admin bật, tắt món, chép thực đơn) | `/quan-tri/thuc-don` | `src/pages/AdminMenu.tsx` |
| — | Hủy nguyên liệu (hạt, tươi, phụ liệu; lý do bắt buộc; hoàn tác) | `/kho/huy` | `src/pages/IngredientWaste.tsx` |
| H02, H04, H07, H08, H09, W03, W04 | Thêm, sửa, hủy khoản chi (bottom sheet) | `/chi-phi/moi` | `src/components/ExpenseSheet.tsx` |
| B03, B04 | Giảm giá khi ghi đơn | `/ban` | `src/pages/Order.tsx`, `OrderSaved.tsx` |
| H03 | Số liệu tháng cũ | `/thang-cu` | `src/pages/Historical.tsx` |
| P01 | Nhà cung cấp | `/nha-cung-cap?id=` | `src/pages/Suppliers.tsx` |
| Q01 | Nhân viên (chủ cơ sở; admin gán chủ cơ sở) | `/nhan-vien` | `src/pages/Members.tsx` |
| K01, K02 | Quản trị (admin) | `/quan-tri` | `src/pages/AdminOverview.tsx` |
| W01, W02 | Popup xác nhận, ô số âm | (dùng chung) | `confirmDialog`, `reasonDialog`, `DialogHost`, `NumberField`, `MoneyInput` trong `src/components/ui.tsx` |
| E04 | Ngày đã chốt, mở khóa | `/doi-chieu?ngay=` | `src/pages/DayClose.tsx` |
| F02 | Thông báo | `/thong-bao` | `src/pages/Notifications.tsx` |
| F03 | Lịch sử | `/lich-su` | `src/pages/History.tsx` |
| G01 | Tài khoản | `/tai-khoan` | `src/pages/Account.tsx` |
| KQ01–KQ04 | Chọn khách, thêm khách khi ghi đơn, sửa đơn | `/ban`, `/bao-cao/don/:id/sua` | `src/components/CustomerPicker.tsx`, `CustomerSheet.tsx` |
| KQ05–KQ11 | Khách hàng: danh sách, chi tiết, cặp có thể trùng, gộp, tách | `/khach-hang`, `/khach-hang/:id`, `/khach-hang/trung`, `/khach-hang/gop` | `src/pages/Customers.tsx` |
| KQ12 | Khách mua nhiều đơn nhất | `/bao-cao` | `src/pages/TopCustomers.tsx` |

Dùng chung: `src/lib/app.tsx` (phiên, cơ sở, danh mục, hàng đợi, `bump()` để làm mới dữ liệu), `src/lib/data.ts` (`useLoad`, truy vấn hay dùng), `src/lib/queue.ts` (hàng đợi ngoại tuyến), `src/lib/format.ts` (tiền, ngày VN), `src/components/ui.tsx` (Header, Nav, Stepper, Icon…), `src/styles.css` (theme).

---

## 3. Khác với `BaBa_Thiet_ke_DB.md`

| Thiết kế ghi | Code thực tế | Lý do / ảnh hưởng |
| --- | --- | --- |
| View `v_bottles_on_hand` | Hàm `fn_bottles_on_hand(p_outlet, p_date)` trả `product_id, carried, cooked, sold, left_qty, closed` | Cần tham số ngày và đệ quy tồn qua; view không làm gọn được |
| Cột `ingredients.group` | Cột `grp` | `group` là từ khóa SQL |
| Thứ tự migration ở mục 8 | Thực tế: 0001 core · 0002 catalog · 0003 outlet_settings · 0004 ledger · 0005 views · 0006 functions · 0007 policies · 0008 seed · 0009 jobs · 0010 display_fix (`fmt_qty`, viết lại `v_activity`) · 0011 security_hardening | Mọi migration mới đánh số tiếp từ 0012 |
| RPC `fn_ingredients_needed` | Không có; C02/C04 tính ở client từ `catalog.allProducts[].recipe` và `catalog.packaging` | Danh mục đã tải sẵn ở client, đỡ một lượt gọi |
| Partition sẵn cho `stock_movements` | Chưa partition; chưa có `stock_balances_daily` | Làm khi vượt ngưỡng ở mục 7b |
| Edge Function `send-digest-email` | Chưa có | Chờ SMTP/Resend |
| Bảng `expenses`, `historical_entries`, `cash_opens`, `day_unlocks` (0013) | Chưa có trong thiết kế DB 1.2 | Theo biên bản 11/11. Tiền nhập hàng tự sinh dòng `expenses` (trigger `purchases_expense`). Chi phí, tháng cũ chỉ chủ cơ sở và admin đọc |
| View `v_daily_pnl`, `v_monthly_pnl`, `v_monthly_expenses`, `v_daily_expenses` (0013) | Chưa có trong thiết kế | Doanh thu tháng = đơn trong app + doanh thu nhập tay tháng cũ |
| `fn_reverse_cook_run` (0013) | Bỏ điều kiện "ngày chưa có đơn"; thay bằng: mọi món của mẻ còn tồn qua + mẻ khác − đã bán ≥ 0. Thêm `fn_cook_run_reversible` để ẩn nút | Biên bản C5 |
| `fn_close_day(outlet_id, business_date, payload)` | `fn_close_day(p jsonb, p_commit boolean)`; `p_commit = false` trả bản xem trước, `true` thì ghi | Màn E03 cần xem trước khi chốt |
| Đánh dấu tặng | `fn_mark_gift(p_order)`: đảo đơn gốc rồi tạo đơn `is_gift` giá 0 | Đúng story B-2 |
| Giờ cron | `pg_cron` chạy theo UTC: `0 23 * * *` (06:00 VN), `0 14 * * *` (21:00 VN) | |

---

## 4. Khác với User Stories (chưa làm hoặc làm khác)

| Story | Chưa đạt | Ghi chú |
| --- | --- | --- |
| A-1 | Mã hết hạn sau 10 phút; khóa 5 lần sai | Đang theo mặc định Supabase Auth (mã sống 1 giờ). Chỉnh ở Authentication → Sign In / Providers → Email |
| S-1 | Ghi nấu, nhập hàng, kiểm kê **chưa** chạy ngoại tuyến | Chỉ ghi đơn đi qua hàng đợi `callOrQueue`. Các màn khác gọi RPC trực tiếp, mất mạng thì báo lỗi |
| F-2 | Email nhắc, thông báo đẩy | Chưa có; `push_subscriptions` mới có bảng |
| F-1 | Xuất file nền khi > 20.000 dòng | CSV xuất thẳng ở client |
| D-3 | Ảnh hóa đơn | Chưa có ô tải ảnh; cột `receipt_url` đã có |
| A-5 | Xóa dữ liệu tạm khi đăng xuất | Cần kiểm tra lại |

### Việc để làm sau

| Việc | Ai yêu cầu | Đang có | Cần làm |
| --- | --- | --- | --- |
| **Tính lương** | Tùng 09/12/2026 15:11: "trừ 30 vào lương của ngày. Cần thêm chức năng tính lương, ghi vào phần mềm để làm sau" | Bảng công có giờ công và cột Tiền trừ từng ngày (0115): chấm vào 06:10–07:00 trừ 30.000; ngày chủ duyệt thì chủ chọn trừ hay đủ công. File xuất có cùng số | Lương từng ngày = lương ngày − tiền trừ của ngày đó; cộng theo tháng. Chưa có: mức lương ngày hoặc giờ của từng người, ngày nghỉ, thưởng, tạm ứng, trả lương. Hỏi Tùng các số này trước khi làm |

---

## 5. Việc vận hành cần làm tay

1. Cài custom SMTP (Resend) cho Supabase, sửa 2 mẫu email có `{{ .Token }}`, đặt Email OTP Length = 6.
2. Supabase → Authentication → URL Configuration: Site URL và Redirect URLs = địa chỉ Vercel.
3. Mời người vào cơ sở: màn Q01 `/nhan-vien` (sau khi chạy 0013). Email của Hà thêm vào `bootstrap_admins` khi có.
4. Bật thông báo đẩy: chạy `supabase/migrations/0016_push_keys.sql` trong SQL Editor (sinh khóa hook trong Vault), rồi deploy Edge Function: `supabase functions deploy send-push --no-verify-jwt`. Lần gọi đầu, function tự sinh cặp khóa VAPID và cất vào Vault. Kiểm tra: iPhone đã "Thêm vào MH chính" → Tài khoản → Bật thông báo → Gửi thử.
6. Khi chạy thật: nâng Supabase lên gói Pro để không bị tạm dừng sau 7 ngày không dùng, bật PITR.

---

## 6. Câu hỏi cần hỏi Hà

- **Dây gai buộc card 60.000 đ, Phan Văn Hớn (việc 9, 22/12).** Loan ghi 21/12 là Tiền két, Hà hủy 16:46 với lý do "Trùng"; còn khoản cùng tên ngày 18/12 Hà ghi, Không lấy từ két. Loan có lấy 60.000 đ từ két ngày 21/12 không, và để trả cho lần mua nào? Hiện sổ két ngày 21/12 thiếu 60.300 đ. Chưa sửa dữ liệu.
- **Card trừ 2.000 đ (việc 12, 22/12).** Tùng chốt: giảm cho cả đơn, ghi số card, dùng được cùng lúc với giảm giá khác. Tùng 23/12 10:06: có, card cộng lại vào kho, sửa được số cộng khi card rách hỏng; đã làm ở 0200 (Tùng duyệt 10:11). Không còn câu hỏi.
- **Lần chủ tự giao Gò Dầu 12/12 10:50 (0173).** Ghi đưa chủ 387.000, để lại két 0; lúc đó app tính trong hộp 339.000 (két đầu 200.000 − chi 40.000 + bán tiền mặt 179.000). Số thật Hà cầm về là bao nhiêu? Có số thì chủ sửa ở Tiền mặt → Lịch sử → bấm dòng đó → Sửa. Claude không tự sửa.
- **Bàn giao Phan Văn Hớn 12/12 18:31 (0171).** Loan đưa 385.600, Hà đưa lại 200.000. Lẽ ra trong két là 316.000 (296.000 đếm lúc 11:23 + 20.000 đơn #10 ghi lúc 16:31), tức Loan đưa nhiều hơn 69.600, gần bằng 70.000 chi trong ca. Hà gõ số chưa trừ khoản chi, hay 70.000 đó không chi từ két?
- Ngoài đơn, Hà có cần ghi nấu và nhập hàng khi mất mạng không, hay lúc đó thường đang ở nhà có wifi?
- Cuối ngày Hà có nhận chuyển khoản không, và xem tổng chuyển khoản trong ngày ở app ngân hàng nào?
- Nhân viên có được xem doanh thu tháng không (hiện chỉ xem hôm nay)?
- Nhân viên có được ghi chi phí không? Hiện chỉ chủ cơ sở ghi và xem chi phí, lợi nhuận (nhân viên nhập kho thì tiền nhập hàng vẫn tự ghi).
- Tháng cũ đã có đơn ghi trong app (đợt test) mà Hà lại nhập tổng doanh thu tháng đó thì sẽ bị cộng trùng. Có cần chặn không?
- Giá món 5 (Mè đen · Đậu đen · Điều) và món 7 (Gạo lứt · Hạnh nhân · Điều); công thức món 5, 7 và công thức mới của Matcha, Cacao.
- Tên món 1 và 4: "Hồng Đào" hay "Hồng Hào"? Code đang theo "Hồng Đào".
- **Bếp chính (08/12).** Tùng đã trả lời phần lớn lúc 13:49 (xem `docs/bien-ban/2026-12-08_bep-chinh-chi-nhanh-cham-cong.md`). Còn hỏi Hà:
  - Bếp nấu lúc nào: chiều hôm trước hay sáng ngày giao? Đồ nấu 08/12 bán đến hết ngày 10/12 hay 11/12? (Tùng đang hỏi)
  - Bắp, bí đỏ, thanh long đỏ, cà rốt, khoai có qua bếp không? (Tùng mới chốt các loại hạt đều nấu)
  - Cân ở chi nhánh chia độ mấy gam? (để đặt mức gam tối thiểu đi kèm ngưỡng 5%)
  - Danh sách hộp đựng và khối lượng từng loại.
  - Có giữ mức 9 ly mỗi món mỗi 3 ngày không? Số bán trong app: Tân Phú 8 và 9 ly một ngày (07–08/12), Phan Văn Hớn 6–19 ly một ngày (03–08/12).
- **Khách hàng (24/12).** Ngày sinh khách lưu để làm gì: chúc mừng, tặng món hay giảm giá? Trả lời xong mới quyết định có nhắc sinh nhật trên Trang chủ không.
