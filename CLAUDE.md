# CLAUDE.md · Kho BaBa

App bán hàng và quản lý kho cho sữa hạt **Sữa lành từ BaBa**: PWA React chạy trên điện thoại, dữ liệu và logic trên Supabase. Người dùng chính là Hà, chủ cơ sở bán ngoài đường, chỉ dùng điện thoại một tay. Người xây app là Tùng (admin).

## Đọc trước khi làm

0. `tasks/README.md` và biên bản mới nhất trong `docs/bien-ban/`: việc đang giao và quyết định mới nhất.
0b. `docs/Quyet_dinh.md`: mọi quyết định còn hiệu lực theo chủ đề. Chốt quyết định mới thì cập nhật file này trong cùng PR.
1. `docs/README.md`: danh mục tài liệu và thứ tự ưu tiên khi chúng mâu thuẫn.
2. `docs/phan-tich/BaBa_User_Stories.md`: bản 1 phải làm gì. Mục "Ngoài phạm vi bản 1" là ranh giới.
3. `docs/phan-tich/Ghi_chu_trien_khai.md`: code đang khác thiết kế ở đâu, màn hình nào ở file nào, việc còn thiếu.
4. `docs/phan-tich/BaBa_Thiet_ke_DB.md`: khi đụng tới DB.
5. `docs/phan-tich/BaBa_Project_Instructions.md`: vai trò, ràng buộc, giọng văn.

## Task

- Việc được giao nằm trong `tasks/`. Mở `tasks/README.md` xem task nào đang mở, chỉ làm task được giao cho phiên `code`.
- Làm xong mục nào thì đánh `[x]` và ghi kết quả (commit, PR) ngay dưới mục đó, trong cùng PR. Điểm chưa rõ ghi vào "Câu hỏi mở" của task, không tự đoán.
- Quyết định mới nhất nằm trong `docs/bien-ban/`. Biên bản mâu thuẫn với User Stories thì làm theo biên bản và sửa luôn User Stories trong cùng PR.
- Claude được tự merge PR khi CI xanh (Tùng, từ 17/11/2026). **Code xong tự lên production** (Tùng 08/12/2026 16:46): migration của việc Tùng đã giao thì chạy lên production khi kiểm thử xanh, không cần hỏi từng cái; chạy xong kiểm lại trên production và báo Tùng đã chạy gì. Vẫn hỏi trước với việc xóa dữ liệu, đổi quyền truy cập, hoặc migration ngoài việc đã giao.

## Danh mục món

- Danh mục (món, giá, công thức, vật tư, menu theo cơ sở) là **dữ liệu trong DB**, không phải hằng số trong code. Không viết cứng tên món, mã món hay số món ở frontend; mọi màn đọc từ `catalog`.
- Đổi danh mục bằng **migration mới**, không sửa migration cũ.
- Món ngừng bán: `products.status = 'retired'` và tắt trong `outlet_menu`. **Không xóa** sản phẩm, giá hay công thức, vì đơn và mẻ nấu cũ còn trỏ tới. Chai tồn của món ngừng bán vẫn phải đếm được ở đối chiếu cho tới khi hết.
- Đổi giá hay công thức: thêm phiên bản mới với `valid_from`, đóng phiên bản cũ bằng `valid_to`. Không sửa số trong phiên bản cũ.
- Món chưa có công thức: vẫn ghi nấu và bán được (ngoại lệ Tùng chốt 07/12: "Đậu đỏ, óc chó, điều" giữ bật, không cần công thức); nấu chỉ trừ bao bì, màn Nấu ghi "Chưa có công thức". Món chưa có giá thì để tắt trong menu.
- Danh sách hiện hành: 9 món trong 4 dòng (xem `tasks/2026-11-11_code_giai-doan-1.md`, mục A; tên 2 món mới và giá theo dòng ở `0014`). Giá theo dòng: Mầm Xanh 15K, Mầm Sáng 20K, Mầm Lành 25K, Mầm Trẻ 30K. Ô số âm do người dùng gõ luôn bị từ chối; tồn kho do hệ thống tính được phép âm.

## Cách làm việc

- **Không tự suy đoán (Tùng 07/12/2026).** Mọi con số, tên gọi, quy tắc nghiệp vụ phải có nguồn. Thông tin Tùng hoặc Hà cung cấp ghi ngay vào `docs/Thong_tin_cung_cap.md` (ngày, ai nói, nguyên văn ý) và làm theo file đó, không dựa vào trí nhớ. Chỗ nào không chắc thì hỏi lại ngay, không đoán. Tài liệu hay artifact do Claude viết không phải là nguồn.
- **Không để trường hợp nào không trừ kho (Tùng 07/12/2026).** Áp dụng cho mọi tính năng: cái gì bán, hủy, tặng, dùng đều phải trừ kho, vì không trừ thì báo cáo sai. Thiếu số liệu để trừ (công thức, hệ số quy đổi…) thì hỏi Tùng ngay; chỉ dùng tạm cách Tùng chỉ định (vd hủy nguyên liệu đã nấu: tạm quy đổi 1-1).
- Trả lời và viết UI bằng tiếng Việt. Kết luận trước, rồi mới giải thích.
- Thấy yêu cầu làm hỏng thiết kế thì nói ra trước khi làm.
- Câu hỏi nghiệp vụ chưa rõ: gom vào mục "Câu hỏi cần hỏi Hà" trong `Ghi_chu_trien_khai.md`, không tự đoán.
- Khi một quyết định làm đổi story, DB hay màn hình: chỉ ra tài liệu bị ảnh hưởng và cập nhật luôn trong `docs/`.
- Làm trên nhánh mới, mở PR vào `main`. Không push thẳng `main`.

## Stack và lệnh

- React 19 + Vite 7 + TypeScript ~5.9, react-router 7, `@supabase/supabase-js`, `vite-plugin-pwa`. Không có thư viện UI; style ở `src/styles.css`.
- `npm run dev` · `npm run typecheck` · `npm run build`. Chạy typecheck và build trước mỗi commit.
- Kiểm thử tự động (xem `tests/README.md`): `npm test` (unit test app) và `npm run test:db` (dựng database từ migration rồi chạy `tests/db/t_*.sql`). GitHub Actions chạy cả hai ở mỗi PR. Đổi hành vi một hàm `fn_*` thì thêm hoặc sửa kiểm thử trong cùng PR.
- Biến môi trường: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (xem `.env.example`; key là publishable key, để lộ được).
- Supabase project ref `fsqpajvjjmpyrgllrhgz` (Singapore). Migration ở `supabase/migrations/`, đã chạy tới `0077` (07/12/2026) và `0079`–`0081` (08/12, menu Tân Phú, tên dạng công thức, Buffet sang Mầm Trẻ, công thức Gạo lứt, Mầm Đen), `0082` (08/12, Hủy hàng hỏng, người hủy, người phụ trách), `0083`–`0084` (08/12, Card thẻ Bạn có biết, Tem dán ly; người ghi chi phí, admin sửa tên), `0085`–`0086` (08/12, công thức Đậu đen, Matcha - Hạt điều - Đậu phộng, đường Mè đen - Hạt điều ở Tân Phú; gộp đậu đen), `0087` (08/12, loại cơ sở KITCHEN và cơ sở "Bếp chính 01"); `0088`–`0090` (08/12, bàn giao tiền mặt; tắt nhắc 06:00 và 21:00; chấm công, ghi đầu ngày, kho ảnh `attendance`); `0091` (08/12, báo cáo cuối ngày chỉ sinh một lần, chủ cho sửa); `0092` (08/12, thông báo giữa chủ và nhân viên, việc nền `baba-ops-reminders` 10 phút một lần); `0093`–`0094` (08/12, chủ sửa giờ công; chủ ghi công ngày quên chấm vào); `0095`–`0099` (08/12, phiếu chuyển kho giữa bếp và chi nhánh; mẻ nấu và mặt hàng đã nấu; Tân Phú bán trừ hàng đã nấu; màn Bán báo hết nguyên liệu; cân nguyên liệu và đối chiếu lúc ghi cuối ngày); `0100`–`0102` (08/12, mốc sắp hết còn 1 ly; kế hoạch giao của bếp; mẻ nấu có trạng thái đang nấu); `0078` (cọc nhóm Khác) chờ duyệt.  Edge Function `send-push` đã deploy. Migration mới đánh số từ `0035`. Dữ liệu cũ Excel + Knote của cơ sở Phan Văn Hớn đã nhập ở `0019`, `0020` (sinh bằng `scripts/import/build_import_sql.py`).
- Địa chỉ app chính thức: https://khobaba.vxlab.vn (dùng trong email mời, hướng dẫn). `baba-wine.vercel.app` chỉ là tên miền mặc định của Vercel.

## Ràng buộc kỹ thuật bắt buộc

- **Sổ cái chỉ thêm:** không UPDATE nội dung, không DELETE bản ghi nghiệp vụ. Sai thì tạo bản ghi đảo hoặc điều chỉnh kèm lý do. Không có policy DELETE cho người dùng.
- **Mọi thao tác ghi đi qua hàm `fn_*`** (`SECURITY DEFINER`, `search_path` cố định), hàm tự kiểm quyền bằng `can_access_outlet` / `can_manage_outlet` / `is_org_admin`. Client không INSERT thẳng vào `stock_movements`.
- **Bản ghi tạo từ máy có `client_id` uuid** để gửi lại không bị trùng.
- **App chỉ dùng khi có mạng** (Tùng 18/11/2026): mất mạng thì hiện màn "Mất mạng" chặn toàn bộ app (`OfflineGate`), có mạng lại tự mở. Hàng đợi `src/lib/queue.ts` chỉ còn giữ đơn đang gửi dở đúng lúc rớt mạng. Không làm tính năng dùng ngoại tuyến.
- **Danh mục có phiên bản** (`valid_from`/`valid_to`); dòng đơn lưu giá và `recipe_id` lúc bán.
- Tiền là số nguyên VND. `business_date` theo Asia/Ho_Chi_Minh (dùng `vn_today()` ở DB, `vnToday()` ở client).
- **Phân quyền bằng RLS**; giao diện chỉ ẩn hoặc làm mờ. Ba tầng: `org_memberships` (admin thấy mọi cơ sở), `memberships.role = 'owner'` (chủ một hoặc nhiều cơ sở), `memberships.role = 'staff'` (nhân viên một cơ sở).
- Migration chỉ thêm, không đổi nghĩa cột cũ. View dùng `security_invoker = true`.
- Từ 17/11/2026 (migration 0057): nguyên liệu, syrup và bao bì bị trừ **lúc bán** (theo công thức của từng dòng đơn), không còn ghi nấu. Màn Nấu chỉ là tiện ích "Tính nguyên liệu để nấu" (Tài khoản → Tiện ích), không trừ kho. "Ghi cuối ngày" (`/cuoi-ngay`, bảng `day_ends`) không bắt buộc, không khóa ngày: chai hủy trừ kho, chai tồn chỉ để thống kê. Từ 0091 (Tùng 08/12): báo cáo cuối ngày chỉ sinh một lần; nhân viên muốn sửa, hoàn tác thì chủ phải bấm "Cho sửa báo cáo" (bảng `day_end_edit_grants`, cho được trong 3 ngày, dùng một lần); chủ cơ sở tự sửa như trước. Thứ tự bước: Chai hủy → Chai tồn → Hủy hàng hỏng → Kiểm tiền → Xác nhận. Màn "Hủy hàng hỏng" riêng (`/kho/huy`) chỉ chủ cơ sở, ghi bù trong 7 ngày.
- **Thông báo chủ và nhân viên** (Tùng 08/12/2026; migration 0092): mỗi thông báo có người nhận `audience` (`all` cả cơ sở, `managers` chỉ chủ, `user` một người). Báo ngay: chấm vào trễ, đã ghi cuối ngày, báo giao tiền, két đầu ngày lệch (cho chủ); chủ nhận tiền hoặc đổi thành chưa nhận (cho người giao); chủ cho ghi lại (cả cơ sở). Nhắc theo giờ lấy mốc ở `org_attendance_settings`: quá 06:10 chưa ai chấm công, quá 11:30 chưa chấm ra, 14:00 nhắc nhân viên chưa ghi cuối ngày, 15:00 báo chủ. Ngày không ai chấm công là ngày nghỉ bán: chỉ báo chưa chấm công. Chỉ nhắc chi nhánh có chấm công trong 14 ngày gần đây; bếp không nhắc. Chưa nhắc nhập hàng, chưa nhắc chủ nhận tiền. Tạo thông báo qua `_notify`, không INSERT thẳng.
- **Phiếu chuyển kho** (đợt 1 của Bếp chính; biên bản 08/12; `/giao-hang`, migration 0095): một phiếu chuyển được mọi loại hàng giữa hai cơ sở cùng chuỗi (bếp giao chi nhánh, chi nhánh trả về bếp). Gửi thì kho nơi gửi trừ ngay (`transfer_out`); nơi nhận xác nhận thì kho nơi nhận cộng theo số trên phiếu (`transfer_in`); dòng cân lại khác số phiếu thì chờ chủ cơ sở chốt, lấy số nơi nhận thì kho nơi nhận chỉnh phần lệch (`transfer_adjust`); hủy được khi chưa nhận, phải có lý do. Dòng có ngày nấu thì hạn bán = ngày nấu + `org_kitchen_settings.cooked_sell_days` (tạm 2, Tùng 08/12 16:41). Mỗi bước là một dòng trong `stock_transfer_events`, trạng thái phiếu suy ra từ đó. 
- **Mẻ nấu** (biên bản 08/12; `/bep/me-nau`, migration 0096): chỉ ghi ở cơ sở `KITCHEN`, chỉ nguyên liệu có `cooked_at_kitchen` (từ 0102; trước đó là cả nhóm `main` nên lẫn đá, thanh long đỏ). Mỗi nguyên liệu cần nấu có một mặt hàng "đã nấu" nối bằng `ingredients.cooked_of`, app tự tạo ở mẻ đầu tiên (Tùng 08/12 18:19), không lập danh sách trước. Ghi mẻ theo hai lần (0102, thiết kế BC04): cân hạt gốc trước khi nấu rồi lưu thì mẻ "đang nấu", kho bếp trừ hàng gốc ngay (`batch_use`); nấu xong ghi số cân sau (`fn_finish_cook_batch`) thì kho cộng hàng đã nấu (`batch_in`) kèm hạn bán. Nhập cả hai số một lần cũng được. Tỷ lệ nấu thật tính từ số cân các mẻ, chỉ để xem; giá vốn vẫn tạm 1:1. Hoàn tác bằng dòng đảo, phải có lý do. 
- **Chi nhánh dùng bếp trừ hàng đã nấu** (Tùng 08/12 18:21; migration 0097): cơ sở có `outlets.sells_cooked = true` (hiện chỉ Tân Phú) khi bán và khi hủy chai cuối ngày thì trừ mặt hàng đã nấu của những nguyên liệu có `ingredients.cooked_at_kitchen = true` (các nguyên liệu chính trong công thức Tân Phú, trừ thanh long đỏ), kể cả khi bếp chưa nấu, sổ được phép âm. Việc đổi mặt hàng nằm ở hàm `_stock_item(cơ sở, nguyên liệu)`; mọi chỗ trừ kho theo công thức phải đi qua hàm này. Giá vốn không đổi vì tính từ công thức và giá chuẩn hàng gốc (tỷ lệ tạm 1:1). Màn Hủy hàng hỏng: người ghi tự chọn mặt hàng gốc hay đã nấu. 
- **Màn Bán ở chi nhánh dùng bếp** (biên bản 08/12 mục 5, 6; thiết kế CN04–CN06; migration 0098; `src/lib/saleStock.ts`): ô món hiện "Còn ~N ly" khi còn không quá `org_kitchen_settings.low_cups` ly (1 ly, Tùng 08/12 19:41; migration 0100) và "Hết <nguyên liệu>" khi sổ đồ đã nấu không đủ một ly. Không chặn bán: bán món đã hết thì hỏi lý do, mỗi nguyên liệu một lần trong ngày; còn phiếu giao chưa nhận thì hỏi một lần trong ngày và hiện băng nhắc, lúc đó không hỏi lý do từng món. Mỗi lần ghi vào `stock_out_sales` và báo chủ. Chỉ tính mặt hàng đã nấu mà chi nhánh đã từng nhận qua phiếu giao; bếp chưa giao lần nào thì không gắn nhãn, không hỏi. 
- **Cân nguyên liệu và đối chiếu lúc ghi cuối ngày** (biên bản 08/12 mục 7, 11; thiết kế CN09, CN11; migration 0099; `src/components/WeighStep.tsx`): ở chi nhánh dùng bếp, sau bước Hủy hàng hỏng có bước cân các mặt hàng đã nấu (những mặt hàng đã từng nhận qua phiếu giao và đang có số trên sổ hoặc có phát sinh trong ngày); bắt buộc cân đủ, không điền sẵn, cân xong mới thấy số lẽ ra còn. Lẽ ra còn = sổ − phần nằm trong chai tồn. Vượt mức khi |lệch| > max(`diff_pct`% lượng dùng trong ngày, `diff_min_g` g) (mặc định 5% và 3 g, số 3 g tạm, chờ Hà; nằm ở `org_kitchen_settings`); dòng vượt mức phải có lý do. Lưu thì sổ kho chỉnh về số cân (`count_adjust` gắn với `day_ends`), chi tiết ở `day_end_weighs`; hoàn tác bản ghi cuối ngày thì đảo cả phần chỉnh. Khối lượng hộp nhân viên tự gõ, app nhớ trên máy (danh sách hộp Tùng cung cấp sau). 
- **Kế hoạch giao của bếp** (biên bản 08/12 mục 2, 18; thiết kế BC02, BC03; `/bep/ke-hoach`; migration 0101; `src/lib/deliveryPlan.ts`): bếp nhập số ly từng món cho từng chi nhánh dùng bếp, mặc định `plan_cups_per_day` × `plan_days` (3 × 3 = 9 ly, ở `org_kitchen_settings`); app tính gam từng mặt hàng đã nấu cần giao (trừ phần chi nhánh còn trên sổ, sổ âm coi như 0) và cần nấu (trừ đồ đã nấu bếp có sẵn; hạt gốc tạm 1:1). Kế hoạch không lưu, không đụng sổ kho; bấm "Lập phiếu giao" thì mở màn phiếu giao đã điền sẵn. Chưa làm: sữa lẻ, phiếu trả về bếp tự lập, kho bếp theo lô, báo cáo kho.
- **Bàn giao tiền mặt** (Hà, Tùng 08/12/2026; `/tien-mat`, migration 0088): cuối ngày nhân viên báo giao tiền, mặc định để lại 200.000 trong két (số nằm ở `org_cash_settings`, không viết cứng); không bắt giao mỗi ngày; chủ bấm đã nhận đủ hoặc ghi số thực nhận kèm ghi chú; đổi đã nhận thành chưa nhận phải có lý do. Mỗi lần bấm là một dòng trong `cash_handover_events`, không sửa, không xóa.
- **Chấm công và Ghi đầu ngày** (Tùng 08/12/2026; `/dau-ngay`, `/cham-ra`, `/bang-cong`, migration 0090): Ghi đầu ngày chia 3 bước (chấm công, 2 ảnh cơ sở, tiền có sẵn trong két). Chấm trước 06:10 thì công tính từ 06:00, sau đó thì từ giờ chấm; giờ công kết thúc 11:00. Về sớm thì tính tới giờ chấm ra; chấm ra sau 11:30 vẫn tính tới 11:00; quá 15:00 chưa chấm ra thì ngày đó không tính công. Hôm trước chưa ghi cuối ngày thì chưa chấm công hôm nay được (nhân viên ghi bù đúng ngày đó). Chủ đứng bán làm như nhân viên. Mốc giờ nằm ở `org_attendance_settings`, dùng chung mọi cơ sở, không viết cứng. Giờ chấm lấy theo máy chủ. Bếp (`KITCHEN`) chưa chấm công. Ảnh ở kho ảnh `attendance`, giữ 45 ngày (việc xóa ảnh cũ để sau, Tùng 08/12 17:31). Chủ sửa giờ công ở Bảng công (0093): bắt buộc lý do, mỗi lần sửa là một dòng mới trong `attendance_adjustments`, lần mới nhất có hiệu lực, số app tự tính vẫn giữ. Ngày nhân viên quên chấm vào hẳn thì chủ ghi công bằng nút "Ghi công cho ngày quên chấm" (0094, Tùng 08/12 17:31), dòng đó có `manual = true`. Bảng công xuất được file CSV. Trang chủ có thẻ "Hôm nay" (thiết kế CN01, `src/lib/today.ts`): các việc trong ngày theo thứ tự, việc tới lượt có nút bấm.

## Giao diện

- Nền xám trung tính `#F7F7F7`; màn đăng nhập nền kem `#F7F3EB`. Màu nhấn `#296241`. Nút "+" dạng viền, không tô nền.
- Chữ Be Vietnam Pro; Quicksand chỉ cho tiêu đề lớn. Cỡ chữ nhỏ vừa phải. Ẩn thanh cuộn.
- Ưu tiên điện thoại, thao tác một tay trong vài giây.
- Popup, bottom sheet có 2 nút: đủ chỗ thì để cùng hàng, chia đôi chiều rộng; nút đậm bên phải, nút nhạt bên trái (Tùng 08/12/2026).
- Lỗi luôn nói: chuyện gì, vì sao, làm gì tiếp. Trạng thái trống luôn có hành động đi tiếp.
- Bản thiết kế chính là artifact Design "Kho BaBa – Thiết kế app bản 1.1" (https://claude.ai/artifact/QDSx5rJbUM9aM1qw8muHot); `docs/thiet-ke/man-hinh/` là bản sao của thư mục `project/` trong đó (`<mã>.dc.html`, `canvas.json`).
- Mọi màn thiết kế mới, kể cả đề xuất chờ duyệt, phải có artboard đầy đủ trong artifact chung và bản sao trong repo, cập nhật cùng lúc khi gửi duyệt. Ghi trạng thái ở tiêu đề hàng (chờ duyệt / đã làm / cũ). Ảnh PNG gửi trong chat chỉ để xem nhanh, không thay cho artboard (Tùng 07/12/2026).

## Thương hiệu

Giọng ấm, giản dị, không khẳng định công dụng chữa bệnh. Chỉ 3 mức ngọt 0 / 10 / 20 ml syrup. Danh sách món hiện hành theo biên bản 11/11 (9 món); giá và định lượng các món cũ theo Phụ lục A của `docs/nguon/BaBa_Dac_ta_phan_mem.md` (đã nạp ở `0008_seed.sql`).
