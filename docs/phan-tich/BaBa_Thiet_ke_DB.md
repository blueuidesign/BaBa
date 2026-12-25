# Thiết kế cơ sở dữ liệu · Kho BaBa bản 1

Phiên bản 1.5 · 19/11/2026 · PostgreSQL 17 trên Supabase (project `BaBa`, vùng ap-southeast-1) · khớp migration `0001`–`0068`

> **Đọc trước:** các mục 1–8 là thiết kế gốc (bản 1.2, 09/11/2026) và được giữ nguyên để biết lý do ban đầu. Từ đó tới nay đã có 53 migration nữa.
> Những chỗ thiết kế gốc **không còn đúng** được liệt kê ở mục 9.1; mọi bảng, cột, hàm thêm sau nằm ở mục 9.2–9.6.
> Khi mục 9 mâu thuẫn với mục 1–8 thì mục 9 đúng. Chi phí (migration 0013, 0017, 0022) có tài liệu riêng: `BaBa_Chi_phi_DB1.3_US1.2.md`.

Tài liệu này mô tả các bảng cần cho bản 1 theo đúng 28 màn hình đã thiết kế, và cách mỗi bảng được chuẩn bị sẵn cho các tính năng bản sau (phí 1.000 đ/chai, đối tác, nhà sáng lập xem toàn mạng lưới). Phần cuối là thứ tự tạo bảng và dữ liệu nạp sẵn.

---

## 1. Nguyên tắc

| Nguyên tắc | Vì sao | Thể hiện trong lược đồ |
| --- | --- | --- |
| **Đa cơ sở từ ngày đầu** | Mỗi cơ sở kinh doanh riêng, nhà sáng lập xem được tất cả | Mọi bảng nghiệp vụ có `outlet_id`; danh mục chung có `org_id` |
| **Sổ cái nối thêm, không sửa đè** | Đối chiếu cuối ngày chỉ có giá trị khi bản ghi gốc không bị sửa | Đơn sai thì tạo đơn đảo (`reversal_of`), kiểm kê tạo bản ghi điều chỉnh; không có `DELETE` cho người dùng |
| **Danh mục có phiên bản** | Đổi giá hay công thức không được làm sai báo cáo cũ | `product_prices`, `recipes` có `valid_from`; dòng đơn lưu `unit_price` tại thời điểm bán |
| **Tồn kho tính từ biến động** | Một nguồn sự thật, không có cột `stock` phải đồng bộ | `stock_movements` là nguồn, `v_stock_balance` là view; snapshot ngày chỉ để báo cáo nhanh |
| **Chống ghi trùng khi mất mạng** | App PWA gửi lại khi có mạng | Mọi bản ghi do máy tạo có `client_id uuid UNIQUE` |
| **Quyền kiểm tra ở tầng dữ liệu** | Giao diện không phải chỗ chặn | Row Level Security theo `memberships`; admin tổ chức thấy mọi cơ sở |

Quy ước chung cho mọi bảng: khóa chính `id uuid default gen_random_uuid()`, `created_at timestamptz default now()`, `created_by uuid references profiles(id)`, `updated_at timestamptz` (trigger tự cập nhật), và `server_seq bigint generated always as identity` trên các bảng nghiệp vụ để app kéo thay đổi tăng dần khi đồng bộ ("cho tôi mọi thứ có `server_seq` lớn hơn X"). Tiền là `integer` VND. Số lượng là `numeric(12,2)` theo đơn vị chuẩn của vật tư (g, ml, cái). Ngày nghiệp vụ `business_date date` lưu riêng theo múi giờ Asia/Ho_Chi_Minh, vì một ca có thể vắt qua nửa đêm UTC.

---

## 2. Sơ đồ quan hệ

```mermaid
erDiagram
  orgs ||--o{ outlets : "có"
  orgs ||--o{ products : "danh mục"
  orgs ||--o{ ingredients : "danh mục"
  profiles ||--o{ memberships : ""
  outlets ||--o{ memberships : ""
  products ||--o{ product_prices : "giá theo thời gian"
  products ||--o{ recipes : "công thức 1 chai"
  recipes ||--o{ recipe_items : ""
  ingredients ||--o{ recipe_items : ""
  ingredients ||--o{ batch_recipes : "syrup, cốt"
  batch_recipes ||--o{ batch_recipe_items : ""
  outlets ||--o{ outlet_ingredient_settings : "mức tối thiểu, ngày giao"
  outlets ||--o{ suppliers : ""
  outlets ||--o{ orders : ""
  orders ||--o{ order_lines : ""
  outlets ||--o{ cook_runs : "mẻ nấu sữa"
  cook_runs ||--o{ cook_run_lines : "số chai mỗi món"
  outlets ||--o{ production_batches : "mẻ syrup, cốt"
  outlets ||--o{ purchases : ""
  purchases ||--o{ purchase_lines : ""
  outlets ||--o{ stock_counts : "kiểm kê"
  stock_counts ||--o{ stock_count_lines : ""
  outlets ||--o{ stock_movements : "nguồn tồn kho"
  outlets ||--o{ day_closes : "đối chiếu cuối ngày"
  day_closes ||--o{ day_close_lines : "chai còn theo món"
  outlets ||--o{ notifications : ""
```

---

## 3. Bảng theo nhóm

### 3.1 Tổ chức, người dùng, cơ sở (màn A01–A03, G01)

**`orgs`** — tổ chức. Bản 1 có đúng một dòng: BaBa.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id | uuid PK | |
| name | text | "Sữa lành từ BaBa" |
| settings | jsonb | múi giờ, định dạng tiền, cờ tính năng |

**`profiles`** — hồ sơ người dùng, 1–1 với `auth.users` của Supabase (đăng nhập email + mã 6 số dùng Supabase Auth, không tự lưu mật khẩu).

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id | uuid PK, FK auth.users | |
| email | text UNIQUE | |
| full_name | text | hiện trên G01 |
| last_outlet_id | uuid | cơ sở mở lần cuối, để vào thẳng A04 |

**`org_memberships`** — vai trò cấp tổ chức. Bản 1 có hai dòng `admin` cho mr.tungvx@gmail.com và troon.org@gmail.com (gán bằng trigger khi họ đăng nhập lần đầu).

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| user_id, org_id | uuid | UNIQUE cặp |
| role | text | `admin` (toàn quyền) · sẵn `founder`, `ops`, `finance` cho bản sau |
| status | text | `active`, `removed` |

**`outlets`** — cơ sở. A03 liệt kê các cơ sở người dùng là thành viên.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id, org_id | uuid | |
| name | text | "Quầy Hồng Gai" |
| model | text | `M1_cart`, `M2_street`, `M2_shop`, `M3_seat`, `M3_experience`, `GARDEN` |
| address, lat, lng | text, numeric | lat/lng để bản sau kiểm tra bán kính bảo vệ |
| status | text | `preparing`, `active`, `paused`, `closed` (chưa hiện trên UI bản 1) |
| opened_at | date | |
| timezone | text | mặc định `Asia/Ho_Chi_Minh`; để sẵn cho điểm bán ngoài múi giờ |
| settings | jsonb | cài đặt riêng của cơ sở, ví dụ `allow_negative_bottles` (cho bán khi sổ ghi hết chai) |
| price_list_id | uuid | bảng giá áp dụng, mặc định bảng `default` |
| currency | text | mặc định `VND` |

**`memberships`** — ai thuộc cơ sở nào, vai trò gì. Đây là bảng RLS dựa vào.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| user_id, outlet_id | uuid | UNIQUE (user_id, outlet_id) |
| role | text | `owner` (chủ cơ sở), `staff` (nhân viên) |
| status | text | `active`, `invited`, `removed` |
| invited_email | text | khi mời người chưa có tài khoản |

Một người có thể là thành viên nhiều cơ sở với vai trò khác nhau (Hà là `owner` ở quầy, `staff` ở xe của người thân). A03 liệt kê theo bảng này.

### 3.2 Danh mục trung tâm (BaBa quản, cơ sở dùng)

**`ingredients`** — vật tư: nguyên liệu, phụ gia, bán thành phẩm tự làm, bao bì. D01 chia nhóm theo `group`.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id, org_id | uuid | |
| code | text UNIQUE theo org | `dau_do`, `syrup`, `chai_330`, `card_ban_co_biet` |
| name | text | |
| group | text | `main` nguyên liệu chính · `additive` phụ gia · `made` tự làm · `packaging` bao bì |
| unit | text | đơn vị kho và công thức: `g`, `ml`, `cai` |
| purchase_unit, purchase_factor | text, numeric | đơn vị hay mua và hệ số đổi: mua `kg` → ×1000 ra `g`; thùng chai 50 cái → ×50. D03 cho nhập theo đơn vị mua |
| kind | text | `purchased` mua vào · `made` tự làm |
| shelf_days | int | cơm dừa 1, cốt 7, syrup 14; null = không theo dõi hạn |
| default_min_qty | numeric | mức tối thiểu mặc định BaBa đề xuất |
| default_lead_days | int | null = mua ngay được |
| storage_note | text | hiện ở D02 |
| status | text | `active`, `retired` |

**`products`** — 12 món sữa. B01 vẽ lưới từ bảng này.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id, org_id | uuid | |
| code | text | `md`, `mv`, `tcc`… |
| name, short_name | text | "Mầm Đỏ Hồng Hào" / "Đỏ Hồng Hào" |
| line | text | `xanh`, `sang`, `lanh`, `tre` |
| color | text | mã màu nhận diện |
| image_url | text | ảnh chai thật, null thì app vẽ hình mặc định |
| has_caffeine | boolean | |
| kind | text | `milk_bottle` (bản 1). Sẵn giá trị `milk_hot`, `meal_set`, `bakery`, `ticket`, `class`, `goods` |
| yield_per_jar | numeric | chai mỗi cối xay: 6, bắp 5 (C04 dùng) |
| sort_order | int | |
| status | text | |

**`outlet_menu`** — cơ sở bật món nào. B01, C01, D04 chỉ hiện món đã bật. Xe 4 món không phải nhìn 12 ô.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| outlet_id, product_id | uuid | UNIQUE cặp |
| enabled | boolean | |
| sort_order | int | cơ sở tự xếp thứ tự ô |

**`price_lists`** và **`product_prices`** — giá niêm yết theo thời gian. Bản 1 có một bảng giá `default` cho mọi cơ sở. Bản sau thêm bảng giá riêng cho ly tại chỗ hoặc theo mô hình (`applies_to_models`), cơ sở trỏ `outlets.price_list_id`.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| product_id, price_list_id | uuid | |
| price_vnd | int | |
| valid_from, valid_to | date | `valid_to` null = đang hiệu lực. Ràng buộc không chồng khoảng (exclusion constraint trên daterange) |

**`recipes`** và **`recipe_items`** — định lượng cho 1 chai 330 ml, có phiên bản.

| recipes | | recipe_items | |
| --- | --- | --- | --- |
| product_id | uuid | recipe_id | uuid |
| version | int | ingredient_id | uuid |
| valid_from, valid_to | date | qty | numeric |
| status | `approved`, `draft`, `retired` | | |

Bao bì (chai, nhãn, card) **không** nằm trong công thức. Mỗi chai dùng 1 bộ bao bì theo bảng `packaging_rules (org_id, product_kind, ingredient_id, qty_per_unit, consume_at)`. `consume_at = 'cook'` cho chai, nắp, nhãn, card (chai được rót và dán ngay lúc nấu, nên trừ lúc ghi nấu); `consume_at = 'sale'` dành cho ly, ống hút, túi của ly xay nóng tại chỗ ở bản sau. Tách riêng để đổi loại chai hay thêm túi không phải sửa 12 công thức.

**`batch_recipes`** và **`batch_recipe_items`** — mẻ bán thành phẩm (C03).

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| output_ingredient_id | uuid | `syrup` hoặc `cot` |
| output_qty | numeric | 1000 ml / 1200 ml |
| items | | thốt nốt 375 g, phèn 250 g, nhài 5 g / cà phê 200 g |
| version, valid_from | | |

**`model_default_menu`** — `(org_id, model, product_id)`: món bật sẵn cho cơ sở mới theo mô hình (xe lưu động: 4 món gợi ý; takeaway: 12 món). Chỉ dùng lúc tạo cơ sở.

**`sweetness_levels`** — 0 / 10 / 20 ml syrup. Bản 1 chưa ghi theo đơn; giữ bảng để bản sau bật mà không đổi lược đồ (`order_lines.sweetness_level_id` để null).

### 3.3 Cài đặt kho theo cơ sở (màn D01, D02, F02)

**`suppliers`** — nhà cung cấp của từng cơ sở.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| outlet_id | uuid | |
| name, phone, note | text | "Hạt Việt", "Chợ Hạ Long" |

**`outlet_ingredient_settings`** — mỗi cơ sở tự chỉnh mức tối thiểu, ngày giao, nhà cung cấp (D02). Không có dòng thì dùng mặc định trong `ingredients`.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| outlet_id, ingredient_id | uuid | UNIQUE cặp |
| min_qty | numeric | |
| lead_days | int | null = mua ngay được |
| supplier_id | uuid | gom nhắc theo nhà cung cấp |
| notify_email | boolean | |
| enabled | boolean | tắt vật tư cơ sở không dùng |
| on_order_until | date | nút "Đã đặt, đang về" ở D02 đặt = hôm nay + lead_days; tới ngày đó cron không nhắc, D01 hiện nhãn "Đang về" |

**`notification_settings`** — theo cơ sở: giờ gửi email nhắc đặt hàng (mặc định 06:00), giờ nhắc đối chiếu (21:00), email người nhận.

### 3.4 Bán hàng (màn B01, B02)

**`orders`**

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id, outlet_id | uuid | |
| client_id | uuid UNIQUE | chống trùng khi gửi lại |
| seq_in_day | int | "Đơn 24" trên B02, tính theo (outlet, business_date) |
| business_date | date | |
| placed_at | timestamptz | |
| channel | text | `counter` bấm tay (bản 1) · `voice` · `aggregate` gộp cuối ngày |
| status | text | `active`, `reversed` |
| reversal_of | uuid | đơn đảo trỏ về đơn gốc; đơn gốc đổi `status = reversed` |
| reversal_reason | text | |
| is_gift | boolean | đánh dấu tặng từ B02 → dòng đơn `unit_price = 0`, vẫn trừ chai |
| total_vnd | int | cộng từ dòng, lưu lại để báo cáo nhanh |
| payment_method | text | null ở bản 1; sẵn `cash`, `transfer` |
| note | text | |

**`order_lines`**

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| order_id, product_id | uuid | |
| qty | int | |
| unit_price_vnd | int | giá tại thời điểm bán |
| recipe_id | uuid | phiên bản công thức đang hiệu lực |
| sweetness_level_id | uuid | null ở bản 1 |
| line_total_vnd | int | |

Ở bản 1, **lưu đơn không trừ vật tư nào**: nguyên liệu và bao bì đều đã trừ lúc ghi nấu (xem 3.5), vì chai bán ra là chai đã nấu và đóng sẵn. Đơn chỉ làm giảm số chai trên quầy (3.7). Hàm `fn_post_order` vẫn gọi `packaging_rules` với `consume_at = 'sale'` để bản sau bán ly tại chỗ trừ ly, ống hút mà không đổi code.

### 3.5 Nấu và sản xuất (màn C01–C04)

**`cook_plans`** và **`cook_plan_lines`** — kế hoạch nấu (C01): `outlet_id, plan_date, kind (next_day|extra_today), status (draft|cooked)`; dòng: `product_id, planned_qty`. Một ngày có thể có nhiều kế hoạch (nấu chính và nấu thêm). Kế hoạch chỉ để tính nguyên liệu; không đụng kho.

**`cook_runs`** và **`cook_run_lines`** — mẻ nấu thật (nút "Ghi đã nấu").

| cook_runs | | cook_run_lines | |
| --- | --- | --- | --- |
| outlet_id, client_id | | cook_run_id | |
| business_date | ngày chai được bán | product_id | |
| cooked_at | | qty | số chai thật ra lò |
| plan_id | null nếu nấu không kế hoạch | recipe_id | phiên bản dùng để trừ kho |
| note | | | |

Hàm `fn_post_cook_run` tạo `stock_movements` âm cho từng nguyên liệu = Σ(qty × recipe_items.qty) và cho bao bì theo `packaging_rules` có `consume_at = 'cook'` (reason `cook_packaging`), rồi cộng chai vào tồn thành phẩm (xem 3.7). Ghi nhầm mẻ nấu: hoàn tác được trong 10 phút sau khi ghi nếu chưa có đơn nào trong ngày nghiệp vụ đó (`fn_reverse_cook_run`); quá đó thì sửa bằng kiểm kê nguyên liệu và đếm chai cuối ngày.

**`production_batches`** — mẻ syrup, cốt (C03).

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| outlet_id, client_id | | |
| batch_recipe_id | uuid | |
| batch_count | numeric | số mẻ, cho phép 0.5 |
| produced_at | timestamptz | |
| expires_at | date | = produced_at + shelf_days |

Hàm `fn_post_batch` tạo movement âm cho nguyên liệu và dương cho vật tư đầu ra, kèm `lot_id = production_batches.id` để cảnh báo hạn.

### 3.6 Kho (màn D01–D05)

**`purchases`** và **`purchase_lines`** — nhập hàng (D03).

| purchases | | purchase_lines | |
| --- | --- | --- | --- |
| outlet_id, client_id | | purchase_id | |
| supplier_id | | ingredient_id | |
| purchased_at | | qty | |
| total_vnd | | unit_cost_vnd | tùy chọn, để tính giá vốn sau |
| receipt_url | ảnh hóa đơn (Storage) | expires_at | tùy chọn |
| note | | | |

**`stock_counts`** và **`stock_count_lines`** — kiểm kê (D05).

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| outlet_id, counted_at, counted_by | | |
| lines: ingredient_id, qty_book, qty_actual, reason | | `reason`: `shrink`, `spoiled`, `purchase_missed`, `cook_wrong`, `other` |

Hàm `fn_post_count` tạo movement `count_adjust` = qty_actual − qty_book. Số sổ không bị sửa, chỉ có bản ghi điều chỉnh.

**`stock_movements`** — bảng nguồn của tồn kho nguyên liệu.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id, outlet_id, ingredient_id | | |
| qty_delta | numeric | dương nhập, âm xuất |
| reason | text | `purchase`, `cook`, `cook_packaging`, `batch_in`, `batch_use`, `sale_packaging`, `count_adjust`, `waste` |
| ref_table, ref_id | text, uuid | trỏ về bản ghi gốc |
| business_date | date | |
| lot_id | uuid | cho vật tư có hạn |
| unit_cost_vnd | int | null nếu không biết |

Chỉ các hàm `fn_post_*` được ghi vào bảng này (policy: không cho client INSERT trực tiếp).

**`v_stock_balance`** (view) — mỗi (outlet, ingredient): `qty_on_hand`, `min_qty`, `lead_days`, `avg_daily_use_14d`, `days_of_cover = qty_on_hand / avg_daily_use_14d`, `needs_order = days_of_cover <= coalesce(lead_days, 0) OR qty_on_hand < min_qty`, `nearest_expiry`. D01 đọc thẳng view này. Khi dữ liệu lớn (bản 2), thêm bảng `stock_balances_daily` do cron tính mỗi đêm và view chỉ cộng movement từ snapshot gần nhất.

### 3.7 Tồn chai thành phẩm (màn D04, A04, ô "còn N" ở B01)

Không lưu cột tồn chai. View **`v_bottles_on_hand`** tính theo (outlet, product, business_date):

```
còn = tồn qua từ ngày trước
    + Σ cook_run_lines.qty (business_date)
    − Σ order_lines.qty của đơn active (business_date)
    − day_close_lines.gift_qty − day_close_lines.waste_qty (nếu ngày đã chốt)
```

"Tồn qua" lấy từ `day_close_lines.counted_left` của ngày chốt gần nhất; ngày chưa chốt thì tồn qua = số tính được của hôm trước. Cách này khớp với quyết định "chai còn chuyển sang hôm sau".

### 3.8 Đối chiếu cuối ngày (màn E01–E03)

**`day_closes`** — một dòng mỗi (outlet, business_date).

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| outlet_id, business_date, shift_no | | UNIQUE bộ ba; bản 1 luôn `shift_no = 1`. Quán lớn bản sau chốt theo ca mà không đổi bảng |
| status | text | `open`, `closed` |
| cash_counted_vnd | int | E02 |
| transfer_counted_vnd | int | E02 |
| revenue_by_orders_vnd | int | tổng đơn active, tính lúc chốt |
| bottles_by_orders | int | Σ qty đơn active, **kể cả đơn tặng**; doanh thu thì không tính đơn tặng |
| bottles_out | int | nấu + tồn qua − còn |
| diff_bottles | int | bottles_out − gift − waste − bottles_by_orders |
| diff_money_vnd | int | (cash + transfer) − revenue_by_orders |
| money_diff_reason | text | |
| supersedes | uuid | trỏ về bản chốt cũ khi chốt lại; bản cũ không sửa |
| closed_at, closed_by | | |

**`day_close_lines`** — theo món: `product_id, cooked_qty, carried_qty, sold_qty, counted_left, gift_qty, waste_qty`. `gift_qty` là chai tặng **chưa ghi thành đơn**; chai tặng đã ghi qua B02 (đơn `is_gift`) đã nằm trong `sold_qty` và `bottles_by_orders`, không cộng lại vào đây, nếu không sẽ trừ hai lần. Nếu bản sau cần ghi hủy giữa ngày thì thêm bảng `waste_logs`, không đổi bảng này.

Chốt ngày là bất biến: muốn sửa thì tạo `day_closes` mới với `supersedes = id cũ`.

### 3.9 Báo cáo, thông báo, lịch sử (màn F01–F03)

**Doanh thu (F01)** đọc từ view `v_daily_sales` (outlet, business_date, bottles, revenue, orders_count). Giới hạn "nhân viên chỉ xem hôm nay" ở bản 1 thực hiện ở giao diện; bản sau nếu cần chặt hơn thì chuyển view thành hàm `security definer` có kiểm tra vai trò. Kèm `v_sales_by_product` theo tháng. Khi cần nhanh hơn thì chuyển hai view thành materialized view làm mới theo giờ.

**`notifications`** — mỗi dòng là một thẻ trên F02.

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| outlet_id | uuid | |
| kind | text | `reorder`, `expiry`, `day_close_missing`, `count_diff`, `invite` |
| severity | text | `info`, `warn`, `danger`, `ok` |
| title, body | text | |
| link | text | đường dẫn trong app |
| dedupe_key | text UNIQUE | ví dụ `reorder:dau_do:2026-11-09` để không gửi lặp |
| emailed_at | timestamptz | |

**`notification_reads`** — `(notification_id, user_id, read_at)`. Trạng thái đã đọc theo từng người, vì một cơ sở có nhiều người dùng.

**`push_subscriptions`** — `(user_id, endpoint, p256dh, auth, created_at)`: đăng ký thông báo đẩy của trình duyệt khi người dùng bật ở F02. Bản 1 chỉ lưu; gửi đẩy bật ở bản 1.1.

Tạo bởi `pg_cron` chạy 06:00 mỗi ngày: quét `v_stock_balance` → tạo dòng `reorder`/`expiry` → gọi Edge Function `send-digest-email` gửi một email gom theo nhà cung cấp cho người có `notify_email`.

**Lịch sử (F03)** là view **`v_activity`** hợp nhất `orders`, `cook_runs`, `production_batches`, `purchases`, `stock_counts`, `day_closes` thành (outlet_id, at, kind, title, detail, amount_vnd, actor). Không có bảng riêng, nên không thể lệch với dữ liệu gốc.

**`audit_log`** — bản ghi kỹ thuật ai làm gì (trigger trên các bảng nghiệp vụ): `actor_id, table_name, row_id, action, old_row, new_row, at`. Không hiện trên UI bản 1.

---

## 4. Phân quyền (RLS)

### 4.1 Mô hình ba tầng (bắt buộc có từ bản 1)

Phân quyền là **dữ liệu**, không phải cấu hình trong code. Màn hình để gán quyền làm ở bản sau, nhưng bảng và RLS phải chạy đúng ngay từ bản 1, vì mọi truy vấn đều đi qua chúng.

| Tầng | Ai | Thấy và làm gì | Lưu ở đâu |
| --- | --- | --- | --- |
| **Tổ chức** | Admin BaBa (hai email hiện tại), sau này nhà sáng lập, vận hành, kế toán | Mọi cơ sở trong tổ chức; sửa danh mục chung | `org_memberships (user_id, org_id, role)` |
| **Cơ sở, vai trò chủ** | Người sở hữu **một hoặc nhiều** cơ sở | Toàn quyền trong từng cơ sở mình là `owner`: cài đặt kho, mời nhân viên, xem doanh thu mọi kỳ | `memberships (user_id, outlet_id, role = 'owner')`, một dòng cho mỗi cơ sở sở hữu |
| **Cơ sở, vai trò nhân viên** | Người được gán vào **một** cơ sở cụ thể | Ghi đơn, nấu, nhập, kiểm kê, đối chiếu, xem hôm nay ở đúng cơ sở đó; không sửa cài đặt, không xem cơ sở khác | `memberships (user_id, outlet_id, role = 'staff')` |

Ví dụ dữ liệu: Tùng và Troon có dòng `org_memberships` role `admin` → thấy tất cả. Hà có hai dòng `memberships` role `owner` cho "Quầy Hồng Gai" và "Xe Bãi Cháy" → A03 hiện hai cơ sở, Hà toàn quyền cả hai. Linh có một dòng `staff` cho "Quầy Hồng Gai" → vào thẳng A04 của quầy, không thấy xe.

Một người có thể đồng thời là `owner` ở cơ sở này và `staff` ở cơ sở khác; quyền tính theo từng cơ sở. Khi cần vai trò mới (ví dụ "quản lý ca", "kế toán cơ sở") chỉ thêm giá trị vào cột `role` và policy tương ứng, không đổi bảng.

### 4.2 Hàm trợ giúp và policy

Hàm trợ giúp:

```sql
create function my_outlets() returns setof uuid language sql stable as $$
  select outlet_id from memberships
  where user_id = auth.uid() and status = 'active'
$$;
create function is_org_admin() returns boolean language sql stable as $$
  select exists (select 1 from org_memberships where user_id = auth.uid() and role = 'admin' and status = 'active')
$$;
```

| Bảng | SELECT | INSERT | UPDATE |
| --- | --- | --- | --- |
| Danh mục (`products`, `ingredients`, `recipes`, giá…) | mọi người đã đăng nhập | chỉ `is_org_admin()` | chỉ admin |
| Bảng nghiệp vụ có `outlet_id` | `outlet_id in my_outlets() or is_org_admin()` | như SELECT, role `owner` hoặc `staff` | chỉ các cột trạng thái cho phép (ví dụ `read_at`), còn lại qua hàm |
| `outlet_ingredient_settings`, `suppliers`, `notification_settings` | thành viên | `owner` | `owner` |
| `stock_movements` | thành viên | **không** (chỉ hàm `security definer`) | không |
| `memberships` | chính mình, hoặc `owner` của cơ sở đó, hoặc admin | `owner` của cơ sở đó (chỉ gán `staff`), admin (gán cả `owner`) | như INSERT |
| `org_memberships` | mọi người đã đăng nhập (để G01 hiện danh sách admin) | admin | admin |

Policy mẫu cho một bảng nghiệp vụ:

```sql
create policy orders_select on orders for select
  using (outlet_id in (select my_outlets()) or is_org_admin());
create policy orders_insert on orders for insert
  with check (outlet_id in (select my_outlets()) or is_org_admin());
```

Policy cho cài đặt chỉ chủ cơ sở được sửa:

```sql
create function my_owned_outlets() returns setof uuid language sql stable as $$
  select outlet_id from memberships
  where user_id = auth.uid() and role = 'owner' and status = 'active'
$$;
create policy settings_write on outlet_ingredient_settings for all
  using (outlet_id in (select my_owned_outlets()) or is_org_admin())
  with check (outlet_id in (select my_owned_outlets()) or is_org_admin());
```

Không có policy DELETE cho người dùng. Admin xóa dữ liệu thử nghiệm bằng SQL trực tiếp.

---

## 5. Hàm và tác vụ nền

| Tên | Loại | Việc |
| --- | --- | --- |
| `fn_post_order(payload jsonb)` | RPC | Tạo đơn + dòng + movement bao bì trong một giao dịch; trả về `seq_in_day`, tồn chai sau đơn. Idempotent theo `client_id` |
| `fn_reverse_order(order_id, reason)` | RPC | Tạo đơn đảo, đổi trạng thái đơn gốc, đảo movement |
| `fn_post_cook_run`, `fn_post_batch`, `fn_post_purchase`, `fn_post_count` | RPC | Như trên cho từng loại |
| `fn_close_day(outlet_id, business_date, payload)` | RPC | Tính các cột `diff_*`, khóa ngày. Tùy chọn trong payload: `syrup_measured_ml` → tạo `stock_counts` cho syrup; `create_catchup_order = true` → tạo một đơn `channel = 'aggregate'` cho số chai "chưa rõ" theo giá niêm yết |
| `fn_reverse_cook_run(cook_run_id, reason)` | RPC | Đảo mẻ nấu trong 10 phút nếu chưa có đơn trong ngày đó |
| `fn_create_outlet(name, model)` | RPC | Tạo cơ sở, gán người tạo làm `owner`, bật `outlet_menu` theo `model_default_menu`, tạo `notification_settings` mặc định |
| `fn_ingredients_needed(outlet_id, lines jsonb)` | RPC | C02/C04: trả về nguyên liệu tổng và theo món từ kế hoạch |
| `job_morning_alerts` | pg_cron 06:00 | Quét kho, tạo `notifications`, gọi Edge Function gửi email |
| `job_day_close_reminder` | pg_cron 21:00 | Cơ sở có đơn hôm nay mà chưa chốt → thông báo |
| `send-digest-email` | Edge Function | Gửi email qua Resend |

---

## 6. Dữ liệu nạp sẵn (seed)

1. `orgs`: BaBa.
2. `org_memberships` role `admin` cho mr.tungvx@gmail.com, troon.org@gmail.com (trigger trên `auth.users` tạo khi họ đăng nhập lần đầu).
3. `ingredients` 22 dòng: 14 nguyên liệu chính, 6 phụ gia (thốt nốt, phèn, nhài, cacao, matcha, cà phê, lá dứa), 2 tự làm (syrup, cốt), bao bì (chai 330 + nắp, nhãn, card "Bạn có biết", túi, dây gai).
4. `products` 12 món, `product_prices` theo Phụ lục A đặc tả, `recipes` phiên bản 1, `batch_recipes` syrup và cốt, `packaging_rules`: mỗi chai = 1 chai + 1 nhãn + 1 card, trừ lúc nấu; `model_default_menu`: xe lưu động bật 4 món (Đỏ, Vàng, Cacao, Matcha), các mô hình khác bật đủ 12.
5. `sweetness_levels` 0/10/20 ml (chưa dùng).
6. Một `outlet` mẫu "Quầy Hồng Gai" để chạy thử; hai admin được gán thêm `memberships` role `owner` ở cơ sở này để thử giao diện chủ cơ sở.
7. Bản 1 gán quyền bằng SQL (hoặc một trang admin tối giản); màn hình mời và gán vai trò làm ở bản sau (xem User Story, mục ngoài phạm vi).

---

## 7. Sẵn sàng cho bản sau

| Tính năng sau | Cần thêm | Không cần đổi |
| --- | --- | --- |
| Phí 1.000 đ/chai | `fee_rules`, `fee_ledger` (sinh từ `order_lines`), `fee_statements`, `payments` | `orders`, `order_lines` đã có `outlet_id`, `qty`, `business_date` |
| Nhà sáng lập xem toàn mạng | Thêm role `founder` vào `org_memberships`, các view gộp theo org | bảng đã có |
| Đối tác, thỏa thuận | `partners`, `agreements`, `partner_documents` | `outlets.model`, `lat/lng` đã có |
| Mức ngọt theo đơn, giọng nói | bật `sweetness_level_id`, `channel = 'voice'` | cột đã có |
| Tiền mặt / chuyển khoản theo đơn | bật `payment_method` | cột đã có |
| Chi phí, lợi nhuận | `expenses`; giá vốn từ `purchase_lines.unit_cost_vnd` | |
| Chấm công, lương | `staff_shifts`, `timesheets` | |
| Phát hành công thức xuống cơ sở | `catalog_releases`, `release_acks` | `recipes.version` đã có |

Mọi thay đổi lược đồ đi theo quy tắc **chỉ thêm**: cột mới có giá trị mặc định, bảng mới, không đổi nghĩa cột cũ. Mỗi migration kèm script backfill nếu cần.

---

## 7b. Rà soát khả năng mở rộng (đã sửa vào thiết kế)

Kịch bản kiểm tra: 50 cơ sở, mỗi cơ sở 80 đơn/ngày, 3 năm. Tức khoảng 4,4 triệu đơn, 9 triệu dòng đơn, 15 triệu `stock_movements`. Postgres xử lý tốt ở mức này nếu có chỉ mục đúng; các điểm dưới đây là những chỗ thiết kế ban đầu sẽ gãy trước khi tới đó, và cách đã xử lý.

| Chỗ gãy nếu không sửa | Đã xử lý | Khi nào cần làm thêm |
| --- | --- | --- |
| Cờ `is_org_admin` trên profile không mở được vai trò nhà sáng lập, vận hành, kế toán | Thay bằng `org_memberships` ngay từ bản 1 | Bản 2 thêm role, không đổi bảng |
| Xe 4 món vẫn thấy 12 ô; không biết cơ sở bán món nào để tính cam kết | `outlet_menu` | Bản 2 kiểm tra số món tối thiểu theo thỏa thuận |
| Một giá cho mọi nơi; ly tại chỗ ở quán cần giá khác | `price_lists` + `outlets.price_list_id` | Thêm bảng giá, không đổi đơn cũ |
| Mua kg, công thức dùng g; nhập tay dễ sai 1000 lần | `purchase_unit`, `purchase_factor` | |
| `day_closes` UNIQUE (outlet, ngày) chặn quán có 2 ca | Thêm `shift_no` | Bản 3 thêm bảng `shifts` |
| Đã đọc thông báo là của cơ sở, không phải của người | `notification_reads` | |
| App ngoại tuyến không biết kéo gì khi có mạng lại | `server_seq` tăng dần + `client_id` chống trùng | |
| `seq_in_day` trùng khi hai máy lưu cùng lúc | `fn_post_order` dùng `pg_advisory_xact_lock(hash(outlet_id, date))` | |
| View tồn kho duyệt toàn bộ movement | Ổn tới ~1 triệu dòng. Thiết kế đã để chỗ cho `stock_balances_daily` | Bật khi một cơ sở vượt 200 nghìn movement, hoặc tổng vượt 2 triệu |
| Bảng lớn chậm dần | Chỉ mục bắt buộc: `(outlet_id, business_date)` trên orders, stock_movements, cook_runs; `(outlet_id, ingredient_id, business_date)` trên movements | Partition theo tháng cho `stock_movements`, `orders`, `audit_log` khi vượt 10 triệu dòng; Postgres hỗ trợ gắn partition không ngừng dịch vụ |
| `audit_log` phình vô hạn | Chính sách giữ 12 tháng, cron xóa | |
| Đối tác rời mạng lưới cần lấy dữ liệu | Mọi bảng có `outlet_id` nên xuất được bằng một truy vấn; `outlets.status = closed` thay vì xóa | |
| Ảnh hóa đơn, ảnh chai | Supabase Storage, bucket theo org, đường dẫn `outlet_id/…`, policy theo membership | |
| Nhiều người cùng cơ sở sửa cài đặt | `updated_at` + kiểm tra phiên bản khi ghi (optimistic lock) ở `outlet_ingredient_settings` | |
| Supabase gói miễn phí tạm dừng project sau 7 ngày không dùng | Lên gói Pro khi chạy thật; bật PITR (khôi phục theo thời điểm) | |

Những thứ **cố ý chưa làm** vì chưa có nhu cầu và thêm sau không đau: multi-currency, nhiều tổ chức trong một DB (bảng đã có `org_id` nên nếu cần vẫn mở được), phân quyền theo từng cột, lịch sử giá vốn FIFO.

---

## 7c. Kết quả đối chiếu với thiết kế màn hình và user story (bản 1.2)

| Chỗ lệch phát hiện | Sửa ở đâu |
| --- | --- |
| Bao bì được ghi trừ lúc bán, nhưng chai thực tế được rót và dán lúc nấu; C02 lại tính bao bì theo kế hoạch nấu | DB: `packaging_rules.consume_at`, trừ lúc `fn_post_cook_run`; B02 bỏ dòng "kho đã trừ bao bì" |
| Chai tặng có thể bị trừ hai lần: một lần qua đơn `is_gift` (B02), một lần qua ô "Tặng" ở E01 | DB và story: ô E01 chỉ ghi tặng **chưa ghi đơn**; `bottles_by_orders` gồm cả đơn tặng |
| Nút "Đã đặt, đang về" (D02) và nhãn "Đang về" (D01) không có chỗ lưu | DB: `outlet_ingredient_settings.on_order_until` |
| D01 không có lối vào Kiểm kê dù N01 ghi D01 → D05 | Design: thêm nút Kiểm kê trên D01 |
| D03 vẽ nhập theo g, story nói nhập theo đơn vị mua (kg) | Design: D03 nhập kg, hiện quy đổi |
| G01 liệt kê admin nhưng policy `org_memberships` không cho người thường đọc | DB: cho mọi người đã đăng nhập đọc bảng này |
| Story cho "hoàn tác mẻ nấu trong Lịch sử" nhưng Lịch sử đã bỏ nút hoàn tác | Story và DB: hoàn tác trong 10 phút ngay sau khi ghi; sau đó sửa bằng kiểm kê |
| Story nói "cơ sở mới bật sẵn menu theo mô hình" nhưng không có dữ liệu nào định nghĩa | DB: `model_default_menu`, `fn_create_outlet` |
| Story cho "bật bán âm" nhưng không có chỗ cài | DB: `outlets.settings.allow_negative_bottles` |
| Story D-5 hứa nhãn "quá hạn bán" theo tuổi từng chai, DB không theo dõi tuổi chai | Story: bỏ; mọi chai tồn qua chỉ có nhãn "Bán trong hôm nay" |
| Story nhắc thông báo đẩy nhưng không có bảng lưu đăng ký | DB: `push_subscriptions` |
| Story A-5 có sửa tên tại chỗ, G01 không vẽ | Story: sửa tên để bản sau |

---

## 8. Thứ tự tạo (migration)

1. `0001_core`: orgs, profiles, org_memberships, outlets, memberships, hàm RLS, trigger updated_at.
2. `0002_catalog`: ingredients, products, price_lists, product_prices, outlet_menu, model_default_menu, recipes, recipe_items, batch_recipes, batch_recipe_items, packaging_rules, sweetness_levels.
3. `0003_outlet_settings`: suppliers, outlet_ingredient_settings, notification_settings, push_subscriptions.
4. `0004_ledger` (kèm chỉ mục và partition sẵn theo tháng cho stock_movements): stock_movements, orders, order_lines, cook_plans, cook_runs, production_batches, purchases, stock_counts, day_closes (+ lines).
5. `0005_views`: v_stock_balance, v_bottles_on_hand, v_daily_sales, v_sales_by_product, v_activity.
6. `0006_functions`: các `fn_post_*`, `fn_reverse_*`, `fn_close_day`, `fn_ingredients_needed`, `fn_create_outlet`.
7. `0007_policies`: RLS cho toàn bộ bảng.
8. `0008_jobs`: pg_cron, audit trigger.
9. `0009_seed`: dữ liệu danh mục và cơ sở mẫu.

---

## 9. Thay đổi sau bản 1.2 (migration 0010–0063)

Cấu trúc mô tả ở mục này đã được đối chiếu tự động với database production ngày 17/11/2026: dựng database trống từ 62 migration rồi so cột, ràng buộc, index, policy, trigger và nội dung hàm. Kết quả khớp (xem `tests/README.md`).

### 9.1 Những chỗ thiết kế gốc không còn đúng

| Mục gốc | Thiết kế gốc nói | Hiện nay | Từ migration |
| --- | --- | --- | --- |
| 3.4, 3.5 | Lưu đơn không trừ vật tư; nguyên liệu và bao bì trừ lúc ghi nấu | **Trừ lúc bán.** Mỗi đơn (kể cả đơn tặng) trừ nguyên liệu theo công thức, syrup và bao bì ngay khi lưu. Không còn ghi nấu; màn Nấu chỉ là tiện ích tính nguyên liệu, không trừ kho | 0057 |
| 3.2 | Bao bì theo `packaging_rules`, `consume_at = 'cook'` | Bao bì trừ lúc bán do hàm `_parts_stock_need` và `_apply_sale_stock` quyết định (xem 9.4). `packaging_rules` còn trong database nhưng không còn dòng nào có hiệu lực với luồng bán | 0057, 0060, 0061 |
| 3.7 | Tồn chai thành phẩm tính từ mẻ nấu trừ đơn | Không còn theo dõi tồn chai trên quầy. `fn_bottles_on_hand` còn đó nhưng app không dùng để chặn bán | 0057 |
| 3.8 | Đối chiếu cuối ngày (`day_closes`): đếm chai, tính chai "chưa rõ", **khóa ngày** | Thay bằng **Ghi cuối ngày** (`day_ends`): chỉ ghi chai hủy, chai tồn, kiểm tiền (tùy chọn). Không bắt buộc, **không khóa ngày**, sửa và hoàn tác được. Bảng `day_closes` giữ lại cho dữ liệu trước 17/11 | 0057, 0058 |
| 3.4 | `payment_method` null ở bản 1 | Đã dùng: `cash`, `transfer` hoặc null (chưa ghi). Thêm `customer_name` | 0031, 0041 |
| 3.2 | `sweetness_levels` 0/10/20 ml, chưa dùng | Vẫn chưa dùng. Ghi chú đường nằm ở `order_lines.sugar`: null = đường thường (`products.cost_syrup_ml`, 30 hoặc 40 ml), `'less'` = ít đường 20 ml | 0056 |
| 5 | `job_day_close_reminder` nhắc cơ sở chưa chốt ngày | Nhắc cơ sở có đơn hôm nay mà chưa ghi cuối ngày; tiêu đề "Chưa ghi cuối ngày", mở `/cuoi-ngay` | 0058 |
| 4.2 | Policy mẫu dùng `outlet_id in (select my_outlets())` | Policy thực tế gọi `can_access_outlet(outlet_id)` cho từng dòng. Đúng về quyền nhưng chậm khi bảng lớn (xem 9.7) | 0007 |
| 3.9 | `push_subscriptions` chỉ lưu, chưa gửi | Đã gửi thông báo đẩy qua Edge Function `send-push` | 0015, 0016 |
| 8 | 9 migration | 62 migration; danh sách ở 9.6 | |

### 9.2 Bảng mới

**`day_ends`** — ghi cuối ngày. Mỗi (cơ sở, ngày) chỉ có một bản `active` (unique index riêng phần).

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| id, outlet_id | uuid | |
| client_id | uuid UNIQUE | chống trùng khi gửi lại |
| business_date | date | nhân viên chỉ ghi được hôm nay; chủ cơ sở ghi được ngày đã qua |
| status | text | `active`, `reversed` (đã hoàn tác hoặc đã bị bản sửa thay thế) |
| left_total, waste_total | int | tổng chai tồn, tổng chai hủy (cộng từ dòng) |
| cash_counted_vnd | int | **tổng tiền mặt trong hộp** lúc đếm, gồm cả tiền đầu ngày. null = không kiểm |
| transfer_counted_vnd | int | chuyển khoản nhận được. null = không kiểm |
| cash_open_vnd | int | tiền đầu ngày của hôm đó, chụp lúc lưu |
| expected_cash_vnd, expected_transfer_vnd | int | tổng đơn không tặng theo cách nhận tiền, chụp lúc lưu |
| money_note | text | ghi chú khi lệch |
| created_by, created_at, reversed_by, reversed_at | | |

Tiền lệch = `cash_counted − cash_open + transfer_counted − expected_cash − expected_transfer`. Hôm sau app điền sẵn `cash_counted_vnd` vào ô Tiền đầu ngày, người dùng phải bấm Lưu mới ghi.

**`day_end_lines`** — `(day_end_id, product_id, left_qty, waste_qty)`. Chai hủy trừ kho như một chai đã bán (nguyên liệu, syrup, bao bì chai; không trừ túi), `stock_movements.reason = 'waste'`, `ref_table = 'day_ends'`. Chai tồn không trừ kho, chỉ để thống kê.

**`ingredient_std_costs`** — đơn giá chuẩn của nguyên liệu để tính giá vốn: `(org_id, ingredient_id, cost_per_unit, valid_from, note)`. Có phiên bản theo `valid_from`; lấy dòng mới nhất có `valid_from ≤ ngày bán`.

**`container_std_costs`** — giá bao bì cho một phần: `(org_id, container, cost_vnd, breakdown jsonb, valid_from, note)`, `container` là `chai` hoặc `coc`. Hiện tại: chai 3.527 đ (từ 17/11, gồm túi 350 đ; trước đó 3.177 đ), cốc 2.299 đ.

**`cash_opens`** — tiền đầu ngày: `(outlet_id, client_id, business_date, amount_vnd)`. Nối thêm; dòng mới nhất trong ngày là số hiệu lực.

**`day_close_wastes`** — `(day_close_id, product_id, qty)`: chai hủy theo món của kiểu đối chiếu cũ (0032).

**`day_unlocks`** — mở khóa một ngày đã chốt theo kiểu cũ (0013).

**`expense_categories`, `expenses`, `historical_entries`** — chi phí và số liệu tháng cũ. Xem `BaBa_Chi_phi_DB1.3_US1.2.md`. Thêm sau tài liệu đó: `expenses.period_from`, `period_to` (khoản vận hành chia đều nhiều tháng, 0053).

**`backup_tokens`** — mã băm của token cho hàm `fn_backup_export` (0025). Cách sao lưu này đã được thay bằng `pg_dump` chạy trên GitHub Actions (`.github/workflows/backup.yml`); bảng và hàm còn đó nhưng không dùng.

### 9.3 Cột mới trên bảng cũ

| Bảng | Cột | Ý nghĩa | Từ |
| --- | --- | --- | --- |
| `orders` | `customer_name` | tên khách gõ tay, tối đa 80 ký tự; "Khách lẻ" hoặc trống = khách vãng lai | 0031 |
| `orders` | `discount_vnd`, `discount_reason` | tổng tiền giảm của đơn và lý do | 0017, 0021 |
| `orders` | `source`, `import_ref` | `import` cho đơn nhập từ Knote | 0017 |
| `orders` | `status` có thêm giá trị `reversal` | bản ghi đảo của một đơn đã hủy hoặc đã sửa (mục 3.4 gốc chỉ ghi `active`, `reversed`) | 0004 |
| `order_lines` | `container` | `chai` (mặc định) hoặc `coc` | 0035 |
| `order_lines` | `sugar` | null hoặc `'less'` (ít đường, 20 ml syrup) | 0056 |
| `order_lines` | `discount_qty`, `discount_unit_vnd` | số phần của dòng được giảm và tiền giảm mỗi phần. `line_total_vnd` vẫn là tiền trước giảm | 0054 |
| `orders` | `discount_kind`, `discount_value` | kiểu giảm: `pct` (giá trị 5 hoặc 10), `per_part` (số đồng mỗi phần), `order` (số đồng cho cả đơn). Null = không giảm, đơn chỉ có card, hoặc đơn trước 0063 (app suy 5%/10% từ dòng) | 0063 |
| `orders` | `card_count`, `card_unit_vnd` | số card khách đưa và tiền trừ mỗi card lúc bán. `discount_vnd` là tổng giảm, đã gồm tiền card | 0189 |
| `orders` | `card_returned` | số card cộng lại vào kho (0 đến `card_count`); phần còn lại là card rách, hỏng. Sổ kho ghi `stock_movements.reason = 'card_return'`, mặt hàng `card_moi`, `ref_table = 'orders'` | 0200 |
| `order_lines` | `card_vnd` | phần tiền card chia cho dòng theo giá trị, để lãi theo món đúng | 0189 |
| `org_cash_settings` | `card_off_vnd`, `card_off_enabled` | tiền trừ mỗi card (2.000) và cờ bật tắt; app đọc bằng `fn_card_off(outlet)` | 0189 |
| `expenses` | `till_outlet_id` | két đã trả tiền; null = két của chính `outlet_id`. `outlet_id` là chi phí của ai. `_shift_expense` lọc theo `coalesce(till_outlet_id, outlet_id)` | 0191 |
| `expenses` | `moved_from_id`, `moved_by`, `moved_at`, `moved_to_outlet_id` | khoản mới trỏ về khoản gốc, người và giờ chuyển; khoản cũ (đã hủy) ghi nơi chuyển đến. Đọc tên cơ sở bằng cột tính sẵn `expense_move` | 0191 |
| `order_lines` | `unit_cost_vnd` | giá vốn chuẩn một phần, trigger `trg_order_line_cost` chụp lúc ghi đơn | 0051 |
| `products` | `cost_syrup_ml` | số ml syrup của một phần đường thường (30; Matcha, Cacao 40) | 0051 |
| `ingredients` | `piece_g` | số gam một quả, để nhập hoa quả theo quả | 0031 |
| `outlets.settings` | `deduct_on_sale` | cờ tính năng trừ kho lúc bán, mặc định `true` | 0057 |
| `outlets.settings` | `depr_start`, `depr_months` | tháng bắt đầu và số tháng khấu hao thiết bị | 0053 |
| `stock_movements` | `reason` có thêm `reversal` | dòng đảo khi hủy đơn, hoàn tác ghi cuối ngày (mục 3.6 gốc chưa liệt kê) | 0004 |

Một ngoại lệ có chủ ý của nguyên tắc sổ cái nối thêm: `fn_set_order_gift` và `fn_set_order_info` **sửa thẳng** đơn cũ (đánh dấu tặng, ghi cách nhận tiền, tên khách) để số thứ tự đơn không đổi; thay đổi được ghi vào `audit_log` (0041).

### 9.3a Giảm giá và đổi ngày bán (0063)

**Giảm giá.** `fn_post_order(p)` nhận `discount_kind` và `discount_amount` (app cũ gửi `discount_pct`, vẫn chạy).

| Kiểu | Cách tính | Chặn |
| --- | --- | --- |
| `pct` | 5% hoặc 10% giá mỗi phần, làm tròn tới đồng; cả đơn hoặc N phần giá cao nhất | chỉ 5 hoặc 10 |
| `per_part` | bớt `discount_amount` đồng mỗi phần; cả đơn hoặc N phần giá cao nhất | không quá giá của món được giảm |
| `order` | một khoản cho cả đơn. Mỗi phần chịu `floor(khoản × giá / tạm tính)`; phần lẻ vài đồng tính ở `orders.discount_vnd` | không quá tạm tính |

**Card (0189).** `fn_post_order(p)` nhận thêm `card_count`; tiền card = `card_count` × `card_off_vnd`, cộng vào khoản giảm ở bảng trên. Tổng giảm lớn hơn tạm tính thì từ chối. Sửa đơn giữ mức tiền card của đơn cũ. Từ 0200 nhận thêm `card_returned` (không gửi = cộng đủ `card_count`). `fn_set_card_returned(p_order, p_returned)` sửa số cộng kho sau khi lưu: ghi thêm một dòng `card_return` chênh lệch và một dòng `audit_log` hành động `card`, không đổi tiền.

Đơn tặng bỏ qua giảm giá. Đơn mà mọi dòng có số lượng ≤ 0 bị từ chối.

**Đổi ngày bán.** `fn_move_orders(p_orders uuid[], p_date date)`: chủ cơ sở, quản trị. Ngày mới và ngày cũ đều phải trong 7 ngày gần nhất, ngày mới không sau hôm nay, không vào ngày đã chốt kiểu cũ (`day_closes`). Với mỗi đơn theo thứ tự giờ bán: `_reverse_order_core` (ngày cũ cộng lại kho), ghi đơn mới ở ngày mới với số thứ tự tiếp theo, chép nguyên dòng đơn (giá, giảm, giá vốn) và các dòng trừ kho, giữ giờ bán, ghi `audit_log` `action = 'move'` (`new_row.moved_from`). Một đơn lỗi thì cả lô hoàn lại.

### 9.3b Món Buffet (0065)

- `products.is_custom = true`: giá lấy từ `lines[].price` của đơn, nguyên liệu từ `lines[].custom` (`[{ingredient_id, qty}]`, lượng cho một phần), `recipe_id` để trống.
- `order_line_items (order_line_id, ingredient_id, qty)`: đọc theo quyền cơ sở, chỉ ghi qua `fn_post_order`.
- `_apply_sale_stock` trừ thêm `order_line_items.qty × order_lines.qty`; `_custom_unit_cost` = nguyên liệu × giá chuẩn + syrup + bao bì.
- `fn_move_orders` chép cả `order_line_items`. `fn_buffet_ingredients(outlet)`: nguyên liệu nhóm main, additive, xếp theo số lần chọn trong Buffet rồi lượng đã dùng 30 ngày.

- 0066: `ingredients.buffet_tier` ('premium' cao cấp, 'regular' phổ thông, null = không có trong Buffet). `buffet_combos (org_id, name, n_premium, n_regular, price_vnd, sort_order, valid_from, valid_to)`: đổi giá thì thêm dòng mới, đóng dòng cũ. `order_lines.buffet_combo_id`: null = Khác. `fn_post_order` nhận `lines[].combo`: kiểm đúng số hạt mỗi nhóm, giá lấy từ combo. `fn_buffet_options(outlet)` trả `{ingredients[{ingredient_id,name,unit,tier}], combos[{id,name,n_premium,n_regular,price}]}`; `fn_buffet_ingredients` giữ cho app cũ.
- 0151: Thiết lập sửa `buffet_tier` qua `fn_set_org_setting` khóa `buffet_tier:<id>` (chỉ admin); `fn_org_settings` trả `buffet_items`. 0152: `ingredients.is_seed` (hạt, đậu, ngũ cốc); `fn_buffet_options` trả thêm `seed`, app xếp hạt trước rồi ABC.

### 9.4 Trừ kho lúc bán

`fn_post_order` gọi `_apply_sale_stock(order_id)` khi `outlet_deduct_on_sale(outlet)` là true. Mọi dòng trừ có `reason = 'sale_packaging'`, `ref_table = 'orders'`, nên `_reverse_order_core` đảo được hết khi hủy hoặc sửa đơn.

| Thành phần | Quy tắc | Hàm |
| --- | --- | --- |
| Nguyên liệu | `recipe_items.qty × số phần`, theo `order_lines.recipe_id` | `_parts_stock_need` |
| Syrup | `products.cost_syrup_ml × số phần`; ít đường thì tối đa 20 ml mỗi phần | `_parts_stock_need` |
| Bao bì chai | mỗi phần: 1 `chai_330`, 1 `nhan`, 1 `card`, 1 `day_gai` | `_parts_stock_need` |
| Bao bì cốc | mỗi phần: 1 `ly_giay` (nắp đi kèm), 1 `ong_hut`, 1 `nhan`, 1 `giay_chong_tran` (lót ly) | `_parts_stock_need` |
| Túi | theo tổng số phần n của cả đơn, chai lẫn cốc: `n / 2` túi 2 ly (`tui_2`, phần nguyên) và thêm 1 túi 1 ly (`tui`) nếu n lẻ | `_apply_sale_stock` |

Tồn kho được phép âm: số âm nghĩa là thiếu số nhập hoặc số kiểm kê, không chặn bán.

### 9.5 Hàm hiện có (bổ sung cho mục 5)

| Hàm | Ai gọi được | Việc |
| --- | --- | --- |
| `fn_post_order(p)` | thành viên cơ sở | Ghi đơn. Nhận thêm: `customer_name`, `payment_method`, `discount_pct` (5 hoặc 10), `discount_parts` (null = cả đơn; N = N phần giá cao nhất, cùng giá thì dòng trước được trước), `discount_reason`, `is_gift`; mỗi dòng nhận `container`, `sugar`. Dòng có số lượng ≤ 0 bị bỏ qua |
| `fn_move_orders(orders[], date)` | chủ cơ sở, admin | Đổi ngày bán một hoặc nhiều đơn trong 7 ngày gần nhất, nguyên khối (0063) |
| `fn_edit_order(order, p, reason)` | chủ cơ sở, admin | Sửa đơn = đảo đơn cũ + ghi đơn mới, giữ giờ bán |
| `fn_reverse_order(order, reason)` | chủ cơ sở, admin mọi lúc; nhân viên chỉ đơn do mình ghi trong 10 phút | Hủy đơn, đảo kho |
| `fn_set_order_info`, `fn_set_order_gift` | thành viên cơ sở; đổi cách nhận tiền đã ghi và một số trường hợp đánh dấu tặng thì chỉ chủ cơ sở (chi tiết trong 0041) | Ghi cách nhận tiền, tên khách, đánh dấu tặng (sửa thẳng, có audit) |
| `fn_post_day_end(p)` | thành viên; nhân viên chỉ hôm nay | Ghi cuối ngày, trừ kho chai hủy |
| `fn_edit_day_end(id, p)` | như trên | Đảo bản cũ và ghi bản mới trong một giao dịch |
| `fn_reverse_day_end(id)` | như trên | Hoàn tác, cộng lại kho |
| `fn_set_cash_open(p)` | thành viên | Ghi tiền đầu ngày |
| `fn_post_expense_v2`, `fn_find_duplicate_expense`, `fn_set_expense_period` | thành viên (nhân viên thêm được, 0055) | Ghi khoản chi |
| `fn_edit_expense`, `fn_reverse_expense`, `fn_create_ingredient` | chủ cơ sở, admin | Sửa, hủy khoản chi; thêm vật tư mới |
| `fn_unit_cost_sugar(product, container, date, sugar)`, `fn_unit_cost`, `fn_unit_cost_detail` | không mở cho app gọi trực tiếp | Giá vốn chuẩn một phần = nguyên liệu + syrup + bao bì |
| `fn_profit_report(outlet, from, to)`, `fn_net_report(outlet, from, to)` | chủ cơ sở, admin | Lãi gộp và lãi ròng; chai hủy lấy từ cả `day_closes` lẫn `day_ends` |
| `fn_admin_save_product(p)` | admin | Thêm, sửa món; giá có phiên bản |
| `fn_post_cook_run`, `fn_reverse_cook_run`, `fn_close_day`, `fn_unlock_day`, `fn_set_close_wastes` | còn trong database | Luồng Nấu và Đối chiếu cũ. Từ 17/11 các màn gọi chúng không còn đường vào (`/doi-chieu` trỏ sang Ghi cuối ngày, nút "Ghi đã nấu" đã bỏ); code gọi còn sót trong `DayClose.tsx`, `Ingredients.tsx`, `CookPlan.tsx`. Ứng viên dọn bỏ |
| `fn_post_batch` | thành viên | Ghi mẻ syrup (màn Mẻ syrup vẫn dùng): trừ nguyên liệu mẻ, cộng syrup |
| `fn_job_morning_alerts`, `fn_job_day_close_reminder` | chỉ pg_cron | Nhắc 06:00 và 21:00 (lịch lưu theo giờ UTC: `0 23 * * *` và `0 14 * * *`) |

View hiện có: `v_activity` (thêm bản ghi cuối ngày và dòng hoàn tác, 0059), `v_daily_sales`, `v_sales_by_product`, `v_daily_payments`, `v_stock_balance`, `v_stock_status`, `v_order_changes`, `v_daily_expenses`, `v_daily_expenses_by_group`, `v_monthly_expenses`, `v_daily_pnl`, `v_daily_pnl_groups`, `v_monthly_pnl`. Tất cả dùng `security_invoker = true`.

Edge Function: `send-push` (thông báo đẩy), `tro-ly` (trợ lý hỏi đáp trong Báo cáo).

### 9.6 Danh sách migration 0010–0063

| Số | Nội dung |
| --- | --- |
| 0010 | Định dạng số kiểu Việt Nam trong lịch sử |
| 0011 | Siết bảo mật theo cảnh báo của Supabase advisor |
| 0012 | Thực đơn 9 món theo biên bản 11/11 |
| 0013 | Chi phí, số liệu tháng cũ, tiền đầu ngày, mở khóa ngày |
| 0014 | Hai món mới, giá theo dòng, bỏ cốt cold brew |
| 0015–0016 | Thông báo đẩy và khóa tự sinh |
| 0017 | Chi phí theo 4 nhóm, cột cho dữ liệu nhập |
| 0018 | 8 vật tư mới |
| 0019–0020 | Nhập chi phí cũ (Excel, Knote) và doanh thu cũ (Knote) cho Phan Văn Hớn |
| 0021 | Giảm giá khi ghi đơn |
| 0022–0023 | RPC chi phí; thêm vật tư mới ngay khi ghi chi phí |
| 0024 | Thêm admin thứ ba |
| 0025 | Xuất dữ liệu ra JSON để sao lưu (đã thay bằng GitHub Actions) |
| 0026 | Dọn dữ liệu demo 13/11 |
| 0027–0028 | Bán lại 5 món cũ; sửa tên "Hồng Hào" |
| 0029–0030, 0036 | Nhập đơn Knote 13/11 và 14/11 |
| 0031 | Cách nhận tiền, tên khách; hoa quả nhập theo quả |
| 0032 | Chai hủy theo món khi đối chiếu |
| 0033 | Admin quản lý món trong app |
| 0034 | Sửa công thức 7 món theo bảng 13/11 |
| 0035 | Bán bằng cốc giấy (`order_lines.container`) |
| 0037, 0039 | Món "Đậu đỏ, óc chó, điều" 30.000 đ (chưa có công thức) |
| 0038, 0040 | Sửa đơn; quyền hủy đơn; lịch sử sửa, hủy |
| 0041 | Ghi đơn hai bước, màn Hóa đơn |
| 0042–0050 | Kiểm kê kho 15–16/11, mốc tồn, công thức syrup mới |
| 0051–0052 | Giá vốn chuẩn và nhập đơn giá |
| 0053 | Báo cáo lãi gộp, lãi ròng, khấu hao |
| 0054 | Giảm giá 10% theo phần |
| 0055 | Nhân viên xem và thêm chi phí |
| 0056 | Ít đường; giảm 5% hoặc 10% |
| 0057 | Trừ kho lúc bán; Ghi cuối ngày |
| 0058 | Sửa ghi cuối ngày; quyền theo ngày; đổi nhắc 21:00 |
| 0059 | Ghi cuối ngày vào Lịch sử bản ghi |
| 0060–0061 | Bao bì cốc (lót ly), túi 1 ly và 2 ly dùng chung cho chai và cốc, giá túi |
| 0062 | Đưa bản `fn_job_morning_alerts` đang chạy trên production vào repo |
| 0063 | Giảm theo số tiền (mỗi phần, tổng đơn); chặn đơn rỗng; `fn_move_orders` đổi ngày bán |
| 0064 | Nhân viên sửa, hủy đơn trong 7 ngày gần nhất |
| 0065 | Món Buffet: `products.is_custom`, bảng `order_line_items`, `_custom_unit_cost`, `fn_buffet_ingredients` |
| 0066 | Buffet theo combo: `ingredients.buffet_tier`, bảng `buffet_combos`, `order_lines.buffet_combo_id`, `fn_buffet_options` |
| 0067 | Giá vốn chuẩn từ 06/12: đậu đen, gạo lứt, đậu phộng; thêm nguyên liệu Đậu phộng |
| 0068 | Túi tính theo đơn từ 17/11: bao bì chai, cốc không còn túi; tính lại giá vốn đã chụp từ 17/11 (−350 đ/phần, ghi `audit_log` action `cost_fix`); `_order_bag_cost`; `fn_profit_report`, `fn_net_report` cộng tiền túi (`bag_cost`); `fn_cogs_detail` |
| 0069 | `fn_admin_set_menu`, `fn_admin_copy_menu`: admin chọn món cho từng cơ sở, ghi `audit_log` (`menu_on`, `menu_off`) |
| 0070 | Loại chi vận hành: `dien_nuoc` đổi tên "Điện nước"; thêm `internet`, `ai` (từ 01/11); khoản từ 01/11 có tên AI, internet chuyển loại bằng đảo + ghi mới |
| 0071 | Hủy nguyên liệu: bảng `waste_records`, `waste_record_lines` (đơn giá chuẩn chụp lúc ghi); `fn_post_ingredient_waste` (mọi thành viên, lý do bắt buộc, trừ kho `reason='waste'`, `ref_table='waste_records'`), `fn_reverse_ingredient_waste`, `fn_ingredient_waste_report` |
| 0074 | Hàng hỏng trong Ghi cuối ngày: `waste_records.day_end_id`, `waste_record_lines.reason_code` (thêm lý do vật tư `vo_nut`, `mop_meo`, `ban`, `uot`, `nap_hong`); `_waste_unit_cost` (giá chuẩn, chưa có thì theo tên trong bao bì chuẩn); `_post_day_end_damage`; `fn_post_day_end` nhận khóa `damage`; `fn_reverse_day_end` hoàn tác cả phiếu hàng hỏng |
| 0082 | Hủy hàng hỏng: `waste_records.destroyed_by`, `responsible_id` (người hủy, người phụ trách, phải thuộc cơ sở); `fn_outlet_people` (nhân viên, chủ cơ sở), `fn_waste_unit_costs` (giá chuẩn để hiện tiền); `fn_post_ingredient_waste` chỉ chủ cơ sở/admin, nhận vật tư, lý do theo dòng bắt buộc; `fn_post_day_end` nhận `damage_by`, `damage_resp` |
| 0083 | Đổi tên `ingredients` card → "Card thẻ Bạn có biết", nhan → "Tem dán ly"; thêm `ingredient_std_costs` từ 08/12: card 242,31 đ, nhan 325 đ |
| 0084 | Chi phí người ghi: `fn_expense_people(p_outlet)` (tên mọi người đã ghi khoản chi ở cơ sở, kể cả admin; ai vào được cơ sở thì gọi được); `fn_set_profile_name(p_user, p_name)` chỉ admin, tên 1–60 ký tự |
| 0085 | Công thức Tân Phú: Đậu đen (đậu đen 50 g, đường 50 ml), Matcha - Hạt điều - Đậu phộng (đậu phộng 20, điều 12, matcha 3 g, đường 50 ml); đường Mè đen - Hạt điều 30 ml |
| 0086 | Gộp đậu đen: `ingredients` dau_den (Đậu đen xanh lòng, chưa phát sinh) chuyển `retired`; dùng u_f07d2f0a "Đậu đen" |
| 0087 | Loại cơ sở `KITCHEN` (thêm vào check `outlets.model`); tạo cơ sở "Bếp chính 01", menu trống, chưa gán thành viên |
| 0088 | Bàn giao tiền mặt: `org_cash_settings` (số để lại trong két, mặc định 200.000), `cash_handovers` (mỗi lần báo giao: tiền trong két, để lại, giao), `cash_handover_events` (sổ chỉ thêm: received, short, over, unreceived, cancelled). Hàm `fn_declare_cash_handover`, `fn_confirm_cash_handover`, `fn_unreceive_cash_handover`, `fn_cancel_cash_handover`, `fn_cash_handovers`, `fn_set_cash_keep`, `cash_keep_default`. Không đụng kho, không đổi lãi lỗ. Đã chạy production 08/12 |
| 0089 | Gỡ lịch `baba-morning-alerts` (06:00 nhắc đặt hàng) và `baba-close-reminder` (21:00 nhắc đối chiếu) theo Tùng 08/12. Hàm và bảng `notification_settings` giữ nguyên. Đã chạy production 08/12 |
| 0090 | Chấm công: `org_attendance_settings` (mốc giờ dùng chung), `attendance_events` (mỗi lần chấm vào, ra một dòng, giờ máy chủ), `attendance_photos`; `cash_opens` thêm `expected_vnd`, `note`. Hàm `fn_check_attendance`, `fn_add_attendance_photo`, `fn_confirm_cash_open`, `fn_attendance`, `fn_attendance_settings`, `att_work_from`, `att_work_minutes`. Kho ảnh Storage `attendance` (riêng tư). Đã chạy production 08/12 |
| 0091 | `day_end_edit_grants` (chủ cho sửa báo cáo cuối ngày: cơ sở, ngày, lý do, đã dùng lúc nào cho bản nào); hàm `fn_grant_day_end_edit`; `fn_reverse_day_end` bắt nhân viên phải có quyền cho sửa chưa dùng; `fn_post_day_end` cho nhân viên ghi lại đúng ngày vừa được cho sửa. Đã chạy production 08/12 |
| 0092 | `notifications` thêm `audience` (all, managers, user) và `target_user`, thêm 8 loại thông báo vận hành; policy `notifications_read` lọc theo người nhận; hàm `_notify`; trigger báo ngay trên `attendance_events`, `day_ends`, `cash_handovers`, `cash_handover_events`, `cash_opens`, `day_end_edit_grants`; việc nền `fn_job_ops_reminders` chạy 10 phút một lần (`baba-ops-reminders`). Edge Function `send-push` gửi theo `audience` |
| 0093 | `attendance_adjustments` (chủ sửa giờ công: người, ngày, tính từ, tới, số phút, lý do; chỉ thêm); hàm `fn_adjust_attendance`; `fn_attendance` trả thêm `orig_minutes`, `adjusted`, `adjustments`, `work_minutes` lấy lần sửa mới nhất |
| 0094 | `fn_adjust_attendance` cho ghi công ngày chưa có chấm vào (người được ghi phải đang ở cơ sở); `fn_attendance` trả thêm các ngày chỉ có dòng chủ ghi (`manual`) |
| 0095 | Phiếu chuyển kho: `stock_transfers`, `stock_transfer_lines`, `stock_transfer_events` (chỉ thêm), `org_kitchen_settings.cooked_sell_days`; `stock_movements.reason` thêm `transfer_out`, `transfer_in`, `transfer_adjust`; hàm `fn_send_transfer`, `fn_receive_transfer`, `fn_resolve_transfer_line`, `fn_cancel_transfer`, `fn_stock_transfers`, `fn_transfer_targets` |
| 0096 | `ingredients.cooked_of` (mặt hàng đã nấu nối với hàng gốc, tự tạo); `cook_batches` (mẻ nấu: cân trước, cân sau, ngày nấu, trạng thái); hàm `fn_post_cook_batch`, `fn_reverse_cook_batch`, `fn_cook_batches` |
| 0097 | `outlets.sells_cooked` (bật cho Tân Phú), `ingredients.cooked_at_kitchen`; hàm `_stock_item`; `_apply_sale_stock` và phần chai hủy của `fn_post_day_end` trừ mặt hàng đã nấu ở chi nhánh dùng bếp |
| 0098 | `org_kitchen_settings.low_cups`; `stock_out_sales` (lần bán khi sổ hết nguyên liệu hoặc khi chưa nhận hàng, chỉ thêm); hàm `fn_sale_availability`, `fn_log_stock_out_sale` |
| 0099 | `org_kitchen_settings.diff_pct`, `diff_min_g`; `day_end_weighs` (số cân, lẽ ra còn, lệch, lý do); hàm `fn_day_end_weigh_items`, `fn_day_end_weigh_check`, `_weigh_calc`, `_post_day_end_weighs`; `fn_post_day_end` lưu số cân và chỉnh sổ (`count_adjust`), `fn_reverse_day_end` đảo cả phần chỉnh |
| 0100 | `org_kitchen_settings.low_cups` mặc định 1 (còn 1 ly mới gọi là sắp hết); mỗi tổ chức có sẵn một dòng thiết lập |
| 0101 | `org_kitchen_settings.plan_cups_per_day`, `plan_days`; hàm `fn_delivery_plan` (dữ liệu cho màn Kế hoạch giao: chi nhánh dùng bếp, món, công thức phần do bếp nấu, tồn đã nấu, số đã bán) |
| 0102 | `cook_batches.cooked_qty` cho phép rỗng (mẻ đang nấu), thêm `finished_by`, `finished_at`; hàm `fn_finish_cook_batch`; `fn_post_cook_batch`, `fn_cook_batches` chỉ nhận nguyên liệu có `cooked_at_kitchen` |
| 0103 | Bảng `delivery_plans` (kế hoạch đã chốt của bếp; `status` active/replaced), `delivery_plan_cups` (số ly từng món từng chi nhánh), `delivery_plan_lines` (gam từng mặt hàng cần giao cho từng chi nhánh, gồm đồ đã nấu và bột), `delivery_plan_cook` (gam cần nấu từng loại); `cook_batches.plan_id` tự gắn bằng trigger; hàm `fn_lock_delivery_plan`, `fn_share_plan` (lập phiếu giao cho mọi chi nhánh theo số cân), `_active_plan_json`; `fn_cook_batches` trả thêm `plan`; `fn_delivery_plan` trả thêm `extras`, `active_plan`. Kế hoạch không đụng sổ kho; chỉ phiếu giao và mẻ nấu mới ghi sổ |
| 0104 | `stock_transfers.kind` (deliver, return_expired, return_other), `plan_id`, `day_end_id`; sự kiện phiếu thêm `reminded`; `ingredients.frozen_of` và `_frozen_item` (mặt hàng cấp đông); `_transfer_in_item` (bếp nhận đồ trả về vì hết hạn thì cộng vào hàng cấp đông); `_cooked_last_lot`; hàm `fn_remind_transfer`; viết lại `fn_send_transfer` (mã TV- cho phiếu trả), `fn_receive_transfer`, `fn_resolve_transfer_line`, `fn_stock_transfers`, `fn_share_plan`, `fn_day_end_weigh_items` (thêm ngày nấu, ngày bán cuối, cờ trả về), `_post_day_end_weighs` (lập phiếu trả về bếp), `fn_reverse_day_end` (hủy phiếu trả chưa nhận) |
| 0105 | Chỉ đọc: `_stock_lots` (chia số trên sổ thành lô theo ngày vào kho, hàng ra lấy lô cũ trước), `fn_kitchen_stock` (đồ đã nấu và cấp đông theo lô, hàng đang giao, chi nhánh đã ghi cuối ngày hôm nay), `fn_delivery_plans` (lịch sử kế hoạch 60 ngày) |
| 0106 | Bảng `org_settings_log` (lịch sử đổi thiết lập), `org_boxes` (danh sách hộp, bỏ thì `status = retired`); hàm `fn_org_settings`, `fn_set_org_setting`, `fn_save_box`, `_can_edit_org_settings` |
| 0107 | Đổi tên cơ sở Tân Phú thành Gò Dầu (chỉ tên) |
| 0108 | Chỉ đọc: `_std_unit_cost` (giá chuẩn một đơn vị, đồ đã nấu và cấp đông lấy giá hàng gốc), `fn_stock_check` (đối chiếu kho theo khoảng ngày), `fn_attention` (Cần xử lý của các cơ sở người xem quản lý), `fn_expiry_board` (Hạn dùng) |
| 0109 | Chỉ đọc: `fn_kitchen_day_report(bếp, ngày)` (nhận trả về, nấu, giao, kho bếp cuối ngày, mua, hủy; ai vào được bếp đều xem), `fn_kitchen_report(bếp, từ, đến)` (đồ nấu ra đã đi đâu, việc của bếp, chi của bếp, tỷ lệ nấu thật; chỉ chủ bếp và admin) |
| 0110 | Chỉ đọc: `_diff_rows` (nội bộ: từng dòng chỉnh sổ kèm loại và nơi chịu), `fn_shrinkage(từ, đến, cơ sở?)` (Hao hụt), `fn_stock_value(ngày)` (Giá trị hàng tồn) |
| 0111 | Chỉ đọc: `fn_staff_month(cơ sở, người, từ, đến)` (Báo cáo nhân viên CC05) |
| 0112 | Chỉ đọc: `fn_chain_overview(từ, đến)` (Tổng quan chuỗi: số từng chi nhánh, bếp, doanh thu kỳ trước) |
| 0113 | Chỉ đọc: `fn_stock_card(cơ sở, mặt hàng, ngày)` (Thẻ kho BK06: đầu ngày, phát sinh theo loại, bản ghi cân kèm sổ lúc cân, từ lần nhận gần nhất, lịch sử; giá chỉ trả cho chủ) |
| 0114 | Sửa chậm: `v_stock_balance` đánh dấu hai CTE `materialized` để phần tính tổng sổ kho chỉ chạy một lần (trước đó chạy lại theo từng mặt hàng, quá 8 giây ở Phan Văn Hớn). Không đổi cột |
| 0204 | Quỹ chủ cơ sở: bảng `fund_counts` (khởi tạo, kiểm đếm; sửa = bản mới trỏ `edit_of`, giữ `at` gốc) và `fund_moves` (nộp, rút, nhập, lấy ra; hủy có lý do). Số dư không lưu: `_fund_balance` = số ở mốc gần nhất (`_fund_anchor`, bỏ lần kiểm `keep`) + các khoản sau mốc (`_fund_items`). Cột mới `expenses.fund_place`, `fund_skip`, `fund_at`; `purchases.fund_place`, `fund_skip`, `till_outlet_id`; `orders.transfer_at`; `cash_handover_events.fund_at`; `org_cash_settings.fund_on`. Các cột `*_at` giữ giờ gốc khi sửa, để khoản đã nằm trong mốc không bị trừ lần nữa |
| 0077 | Hàng hỏng Đã nấu · Gốc · Vật tư: lý do mới `hong`; `waste_record_lines.cooked` (gam đã nấu, trừ kho 1-1) và `note` (ghi chú dòng); `_waste_lines_error`, `_insert_waste_lines` dùng chung; `_post_day_end_damage` và `fn_post_ingredient_waste` nhận lý do, `cooked`, `note` theo dòng (cách cũ lý do chung vẫn nhận) |
| 0075 | Gộp nguyên liệu trùng: `matcha` đổi tên "Bột Matcha", "Bột Macha" (`u_2f9ad74a`) và "Tem" (`u_1fa70969`) chuyển tồn sang mục giữ lại (`count_adjust`, `ref_table='ingredient_merge'`) rồi `retired` |
| 0076 | Cọc mặt bằng: `expense_categories.depreciable`; loại `dt_coc_mat_bang` (đầu tư, không khấu hao); `fn_net_report` khấu hao chỉ loại depreciable, thêm `invest_depr_total`, `deposit_total`; chuyển 3 khoản cọc từ loại Mặt bằng (đảo + ghi mới) |

Các migration 0019, 0020, 0026, 0029, 0030, 0036, 0042–0050 là **dữ liệu của riêng cơ sở Phan Văn Hớn**, trỏ thẳng tới mã cơ sở và mã tài khoản admin. Muốn dựng lại database từ đầu thì hai bản ghi đó phải có trước migration 0019 (xem `tests/db/after_0018.sql`).

### 9.7 Điểm cần xử lý, theo mức ảnh hưởng

| Vấn đề | Số đo ngày 17/11 | Hướng xử lý |
| --- | --- | --- |
| Policy RLS gọi `can_access_outlet()` cho từng dòng, và hàm này không được Postgres gộp vào câu truy vấn | Với 153 đơn, 430 biến động kho: `v_daily_sales` một ngày 48 ms (không RLS 0,8 ms); `v_stock_status` 60 ms (9 ms); `v_activity` 152 ms (9 ms). Thời gian tăng theo số dòng | Đổi policy sang dạng `outlet_id in (select my_outlets())` hoặc tương đương để quyền được tính một lần mỗi truy vấn. Cần bộ kiểm thử `t_04_phan_quyen.sql` đạt trước và sau |
| ~~Giá vốn túi tính 1 túi cho mỗi phần chai~~ | Đã xử lý ở 0068 (06/12) | Túi tính theo số túi thật mỗi đơn |
| Hàm và code của luồng Nấu, Đối chiếu cũ còn sót | 5 hàm trong database và 3 file giao diện còn code gọi; bảng `cook_runs`, `day_closes` cùng bảng con chỉ còn dữ liệu trước 17/11. `cook_plans` vẫn dùng cho tiện ích Tính nguyên liệu | Dọn code giao diện trước; hàm và bảng giữ lại vì báo cáo còn đọc dữ liệu cũ |
| 63 khóa ngoại chưa có index (advisor) | Chưa ảnh hưởng ở quy mô hiện tại | Thêm index cho các cột hay lọc khi bảng lớn |

### 9.8 Khách hàng (0217)

- `customers`: hồ sơ khách (tên, số điện thoại chuẩn hóa `0…`, ngày, tháng, năm sinh, `consent_at`, `consent_by`, `outlet_id` là chi nhánh tạo, `is_test`, `merged_into`, `client_id`). Một số điện thoại một khách chưa gộp (`customers_phone_uq`).
- `customer_events`: nhật ký tạo, sửa, gộp, tách, chỉ thêm. `customer_not_same`: cặp đã bấm "Không phải".
- Ba bảng này bật RLS, không có policy: chỉ đọc, ghi qua hàm.
- `orders.customer_id`: khách lúc ghi đơn; null = khách lẻ. Đơn cũ được gắn theo tên trong từng chi nhánh.
- Khách hiện hành của một đơn = đi hết chuỗi `merged_into` (`_customer_root`).

### Ngày bán và ngày trả tiền của đơn (0219)

- `orders.paid_on`: ngày tiền mặt vào két khi khác ngày bán (`business_date`); null = cùng ngày bán. Chỉ đơn tiền mặt. `orders.backdated`: đơn ghi bù, `placed_at` không phải giờ bán thật.
- `day_ends.cash_old_vnd`: tiền mặt thu trong ngày của đơn ngày trước, chụp lúc đếm két.
- `org_cash_settings.backdate_on`: cờ, tắt thì mọi thứ như trước.
- Tính két luôn qua `_till_date`, `_cash_sales`, `_cash_old`. Đọc cho màn hình: `fn_sale_days`, `fn_backdate_timing`.
