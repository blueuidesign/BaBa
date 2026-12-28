# Chuyển trạng thái: gốc → ngâm → nấu → chia ly (bếp và chi nhánh)

Bản 0.1 · 25/12/2026 · **Chờ Tùng duyệt, chưa code.** Thay cho Thiet_ke_bep_dem_ly_v0.2.md.
Màn: CT01–CT10 trên canvas thiết kế phần 2; ảnh ở `thiet-ke/chuyen-trang-thai-25-12/`.

## 1. Yêu cầu (Tùng 25/12 09:21, 09:23)
- Kiểm kho chỉ là kiểm kho, lệch là lệch.
- Có tính năng riêng: gốc → mang đi ngâm bao nhiêu → chuyển sang nấu bao nhiêu → có thể chia theo ly. Dựa trên kế hoạch nấu.
- Không phụ thuộc tỷ lệ trung gian, chỉ dùng tỷ lệ sẵn dùng/gốc. Chi nhánh tự ngâm cũng làm được.
- Lấy thông tin từ luồng thiết kế lại kế hoạch giao, chế biến, chia hàng.

## 2. Nấu xong phải cân, tỷ lệ chỉ để ước lượng (Tùng 25/12 10:18)
**Lời Tùng:** "nhớ là sau khi nấu xong thì lại cần cân lại đó nhé. như thế mới chính xác, còn tỷ lệ chỉ để ước lượng thôi." Thay cách "không cân sau nấu" của bản trước.

- Đang ngâm vẫn ghi bằng số gam lúc còn khô.
- Nấu xong, nhập hai số: gam gốc đem nấu (điền sẵn) và **gam cân được** (để trống, hiện mờ số ước). Kho cộng sẵn dùng đúng số cân được.
- Tỷ lệ chỉ dùng để gợi ý lấy bao nhiêu gốc, và để biết số cân có bất thường không.
- **Tự đề xuất, chờ Tùng:** (a) điều, óc chó, hạnh nhân chỉ ngâm cũng phải cân sau khi vớt, nên có trạng thái đang ngâm như đậu; (b) số cân lệch quá 20% so với ước lượng thì hỏi lại (CT11), vẫn cho lưu. 20% là số tạm.
- Chưa cân thì chưa ghi gì: hàng còn ở đang ngâm hoặc gốc. Quên cân thì lộ ra lúc chia ly, vì món cần loại đó báo chưa đủ hàng.

## 3. Sổ ghi gì
| Bấm | Trừ | Cộng |
|---|---|---|
| Đã ngâm (mọi loại cần ngâm) | gốc X | đang ngâm X |
| Lưu số cân (hàng đang ngâm) | đang ngâm X | sẵn dùng đúng số cân được |
| Đã hấp, rang, tách, gọt (bí, mè, bắp, thanh long) | gốc X | sẵn dùng đúng số cân được |
| Chia N ly | sẵn dùng, theo công thức × N | N ly (sẵn dùng hoặc cấp đông) |
| Hoàn tác | ghi dòng đảo của lần đó, không xóa dòng cũ | |

Đậu phộng và bột mua về dùng ngay, nên lúc chia ly trừ thẳng từ gốc.

## 4. Kế hoạch tính ra số gợi ý
1. Số ly còn phải chia = số ly kế hoạch − số ly đã chia.
2. Cần sẵn dùng = số ly còn phải chia × công thức, cộng mọi món dùng loại đó.
3. Làm thêm = cần − sẵn dùng đang có − đang ngâm × tỷ lệ.
4. Gốc cần lấy = làm thêm ÷ tỷ lệ, làm tròn lên.

Ví dụ hạt điều: Trí Tuệ 10 ly × 20 g + Vàng 8 × 20 g + Gạo Lứt 6 × 13 g = 438 g. Có 100 g, làm thêm 338 g, lấy 338 ÷ 1,3 = 260 g gốc. Số điền sẵn, sửa được, và chuyển được một phần.

- **Bếp:** dùng Kế hoạch giao đang chạy.
- **Chi nhánh:** Kế hoạch nấu (CT07). Số ly gợi ý = bán trung bình 7 ngày × số ngày − ly đang có. Mặc định 2 ngày, vì lịch nhắc thứ 2, 4, 6 đang ghi "lượng ngâm, nấu đủ cho 2 ngày" (0190). Dùng lại bảng `cook_plans` có sẵn.
- Không có kế hoạch vẫn ghi được, chỉ mất số gợi ý.

## 5. Trường hợp ngoại lệ
- **Chia nhiều hơn số app ghi (CT05):** app hỏi có nấu thêm mà quên ghi, hay cân sai lúc nãy, hay vẫn chia. Vẫn chia thì trừ đủ nguyên liệu và để sẵn dùng âm tới lần kiểm kho sau.
- **Kho gốc không đủ:** (đã thay bằng mục 27 từ 28/12: chặn) báo đỏ, vẫn cho ghi, gốc âm. Chặn thì nhân viên bỏ không ghi và hàng không bị trừ.
- **Ghi sai:** hoàn tác từ bước mới nhất ngược lên. Ly đã giao hoặc đã bán thì phải hủy phiếu hoặc đơn trước.
- **Mất mạng, gửi lại:** mỗi lần bấm có `client_id` nên không ghi trùng.
- **Ai ghi:** ai có quyền ở cơ sở đó, như màn Chế biến hiện nay.

## 6. Kiểm kho và Ghi cuối ngày
Kiểm kho (CT10) giữ đúng cách chạy hiện nay: ly và gam lệch bao nhiêu báo bấy nhiêu, không hỏi chia thêm. Quên ghi Chia ly thì ly thừa và gam thiếu, hai số tiền bù nhau khi kiểm cả hai. Chỉ thêm lối tắt "Ghi bù".

**Cần Tùng quyết:** Ghi cuối ngày ở chi nhánh hiện coi ly thừa là chi nhánh tự chia thêm và tự trừ gam (Tùng duyệt 23/12). Đề xuất đổi cho giống Kiểm kho, vì đã có chỗ ghi Chia ly. Nếu giữ thì vẫn chạy, nhưng cùng một số ly thừa có hai cách hiểu ở hai màn.

## 7. Khớp với luồng Kế hoạch giao, chế biến, chia hàng
| Bên đó | Sau thiết kế này |
|---|---|
| G1 giao theo gam | Đã bỏ từ 23/12, giao theo ly |
| G2 tỷ lệ nấu | Giữ tỷ lệ đang có ở Thiết lập; đây là tỷ lệ duy nhất app dùng, và chỉ để ước lượng. Bắp giữ 1, vì Tùng và Hà chốt 14/12 tính theo trái, 1 trái ra 150 g hạt; số cân 11/12 không dùng |
| G3 chia phần dư theo số cân sau nấu | Có cân sau nấu (Tùng 25/12 10:18). Phần dư là số ly chia được nhiều hơn kế hoạch, app chia cho chi nhánh theo tỷ lệ kế hoạch (CT06) |
| CB10–CB12 Ngâm, Nấu, Rang | **Thay** bằng CT01, CT02, giữ ý "cần, đã có, làm thêm" và thanh tiến độ của Tùng 11/12 |
| CG02 phần dư | **Thay** bằng CT06 |
| G4–G10, KG01–KG08, CG01, CG03, VM01 | Gom về đây (Tùng 25/12 09:32), xem mục 10 |

## 8. Ảnh hưởng khi code
- Sửa `Prep.tsx`, `lib/prep.ts`, `fn_prep`, `fn_post_soak_batch`, `fn_post_cook_batch`: mở cho chi nhánh, giữ bắt nhập cân sau (ô để trống, không điền sẵn), cho chuyển một phần, thêm trạng thái đang ngâm cho điều, óc chó, hạnh nhân.
- Thêm RPC chia ly và hoàn tác, bảng lần chia ly (có `client_id`, RLS theo cơ sở).
- Chuyển Chia hàng (`SharePlan.tsx`) từ gam sang ly.
- Nếu Tùng chọn: sửa `_post_day_end_cups`.
- Bật bằng cờ tính năng. Chỉ thử ở Bếp test, Test - Hạ Long, Hồng Gai.

## 9. Cách kiểm tra
- Sau mọi chuỗi ngâm, nấu, chia, hoàn tác: tổng các dòng sổ của mỗi loại khớp công thức; hoàn tác hết thì về đúng số đầu.
- Chia ly rồi giao hoặc bán: nguyên liệu trừ đúng một lần.
- Gửi trùng `client_id`: chỉ ghi một lần. Người không thuộc cơ sở: bị từ chối.

## 10. Phần nhận từ luồng kế hoạch giao (Tùng 25/12 09:32: gom thành một luồng)
Nguồn: De_xuat_ke_hoach_giao_che_bien_chia_hang_v0.1.md. Trạng thái từng điểm:

| Điểm | Xử lý | Cơ sở |
|---|---|---|
| G4 trang chốt 6 thẻ, xem hết mới Chốt được | Tự quyết, làm theo | Thuần giao diện, đúng ý Tùng 11/12 "đảm bảo đã xem hết" |
| G5 bột mặc định 0, dưới mức tối thiểu thì gợi ý đủ 7 ngày | **Chờ duyệt** | |
| G6 nước đường mặc định không giao, bật lên thì gợi ý đường thốt nốt, hoa nhài đủ 7 ngày | **Chờ duyệt** | |
| G7 vật tư: 30 ly/ngày, giao đủ 7 ngày, ngưỡng báo | **Chờ duyệt**, đề xuất ngưỡng 3 ngày thay vì 2 | Ngày 19/12 Phan Văn Hớn bán 65 ly, nhiều hơn 2 ngày × 30 = 60 ly |
| G8 thêm ô gam thịt mỗi quả thanh long | Bỏ | Đã có 400 g/quả và tỷ lệ 0,65, tức 260 g thịt/quả (tỷ lệ Tùng duyệt 14/12 là ruột trên cả trái). App ghi gam gốc kèm số quả; bắp cũng kèm số trái, 150 g/trái |
| G9 dấu tick soạn hàng lưu trên điện thoại | Tự quyết, làm theo | Không ghi sổ |
| G10 sổ vật tư âm thì coi như 0, có ghi chú | **Chờ duyệt** cùng G7 | 25/12 chai ở Gò Dầu −31, Phan Văn Hớn −13 |
| "30 ly/ngày" là cả chi nhánh hay mỗi món | Hiểu là cả chi nhánh | Từ 11/12: Gò Dầu trung bình 18 ly/ngày bán, Phan Văn Hớn 14 |
| Loại nào bếp luôn giữ lại | Không cần cài trước | Ở CT06, bếp bớt số ly của món nào thì giữ lại món đó |

## 11. Kế hoạch giao, kế hoạch nấu (Tùng 25/12 09:50, 09:51)
Sơ đồ quy trình có minh họa: https://claude.ai/artifact/TRDKxyYNnZYKRadRwntheo. Màn trên canvas phần 2; ảnh ở `thiet-ke/ke-hoach-giao-nau-25-12/`.

| Màn | Nội dung |
|---|---|
| KG01 | Số ly từng chi nhánh, app điền sẵn |
| KG02 | Bốn mục phải xem hết mới chốt được (gộp từ 6 nhóm cũ) |
| KG03 | Hạt cần nấu: cần, đã có, làm thêm, lấy bao nhiêu gốc; bắp kèm số trái, thanh long kèm số quả |
| KG04 | Bột mặc định 0 và có nút dùng gợi ý; nước đường mặc định không giao; thanh long |
| KG05 | Vật tư sắp hết lên đầu, loại còn đủ gom lại |
| KG06 | Soạn hàng, tick từng dòng (dấu tick lưu trên điện thoại) |
| KG07, KG08, LH01 | Giao gam đã nấu, vừa giao đã nấu vừa giao gốc, đặt nguồn từng loại; xem mục 12 |
| KN01, KN02 | Chi nhánh tự nấu: số ly, rồi nguyên liệu cần và loại thiếu |
| VM01 | Mức vật tư |

**Số ly gợi ý** (cả giao và tự nấu) = bán trung bình 7 ngày × số ngày − ly đang có; âm thì lấy 0. Hai kế hoạch KHÔNG còn trừ lẫn nhau, vì mỗi nguyên liệu ở một chi nhánh chỉ có một nguồn (mục 12).

Khác app hiện nay: kế hoạch giao đang điền sẵn 3 ly/ngày cho mọi món; nước đường đang mặc định giao nguyên liệu; vật tư gõ tay, không có gợi ý.
Màn KG05, VM01 vẽ theo ngưỡng 3 ngày, còn chờ Tùng chọn.


## 12. Từng nguyên liệu: tự nấu hay nhận từ bếp (Tùng 25/12 10:15)
**Lời Tùng:** 10:09 chốt một chi nhánh một loại hình; 10:15 "Hà lại vừa bảo một số tự nấu, một số nhận từ bếp, nên bạn lại chỉnh lại linh hoạt nhé". Bản 10:15 thay bản 10:09. Cách hiểu: trong cùng một chi nhánh, một số nguyên liệu tự nấu, một số nhận từ bếp.

**Quy tắc:** mỗi cặp (chi nhánh, nguyên liệu) có đúng một nguồn: Tự nấu hoặc Từ bếp (LH01). Tự nấu hết và nhận hết chỉ là hai trường hợp đặc biệt.

| | Loại Tự nấu | Loại Từ bếp |
|---|---|---|
| Bếp giao | gam gốc | gam đã nấu, hoặc nằm trong ly |
| Tính vào hạt bếp phải nấu | không, chỉ trừ kho gốc của bếp | có |
| Kế hoạch nấu của chi nhánh | phải ngâm, nấu | chỉ hiện để biết đang chờ hàng |

- **Giao theo ly:** chỉ với món mà mọi nguyên liệu cần nấu đều đặt Từ bếp. Món lẫn hai nguồn thì giao gam, chi nhánh chia ly khi đủ các loại.
- **Không nấu trùng:** một loại chỉ nằm ở một bên, nên hai kế hoạch không phải trừ lẫn nhau.
- **Gam gốc cần giao** = (bán trung bình × số ngày − ly đang có) × công thức ÷ tỷ lệ − gốc − đang ngâm − sẵn dùng ÷ tỷ lệ.
- **Đổi cài đặt** áp dụng từ kế hoạch sau; kế hoạch đang chạy và hàng đang có giữ nguyên. Từng kế hoạch sửa riêng được.
- **Chờ Tùng, Hà:** danh sách loại nhận từ bếp ở Phan Văn Hớn, Gò Dầu; hạt khô giao gốc đủ 7 ngày, đồ tươi đủ 2 ngày; ai được đổi cài đặt (đề xuất chủ cơ sở và admin).
- **Dữ kiện 25/12:** cả hai chi nhánh có lịch nhắc tự ngâm điều, óc chó, tự hấp bí, bắp (0190); từ 11/12 không có phiếu giao nào; ~~từ 19/12 bán chỉ trừ hàng gốc~~ (sai, sửa 25/12 13:20: bán trừ sổ sẵn dùng, xem mục 19). Mặc định khi bật: Tự nấu hết, tới khi có danh sách.
- **Khi code:** thêm bảng nguồn theo chi nhánh và nguyên liệu, không đổi nghĩa `outlets.sells_cooked`. RPC lập phiếu không chặn hàng khác nguồn, chỉ báo, để giao đột xuất vẫn ghi được.

## 13. Bảy góp ý của Tùng 25/12 11:07 (mới nhất, thắng các mục trên nếu khác)
Nguyên văn: "cài đặt tự nấu hay không là chủ cơ sở thiết lập ở bếp chính. Có thể thay đổi cài đặt và có hiệu lực từ ngày cài đặt mới. Kế hoạch giao không cần giao gốc, giao gốc thường giao nhiều lần, nó có ở màn hình phiếu giao là ok. Bếp giao đã nấu, không phải nấu: cái này là lượng bếp đã nấu sẵn từ trước và đã có trong kho bếp phải không? Kế hoạc giao: có 2 loại giao là giao ly đã đong sẵn và gram đã nấu, dù gram đã nấu vẫn phải xem được kiểu xem theo ly và cách quy đổi ra gram từng loại. Cacao và matcha sẽ không nằm trong kế hoạch giao tính theo lượng, chỉ cảnh báo là chi nhánh còn bao nhiêu và còn đủ cho bao nhiêu ly nữa, có cần nhập thêm hay không. Nhớ ngâm là phải ngâm 8 tiếng, nên thường ngâm từ hôm trước rồi. Nên không phải quy trình là liên tiếp đâu nhé, phần này phải tính."

- **LH01 (từ 28/12 là LH03, xem mục 24):** chủ cơ sở của bếp chính đặt, ở bếp chính. Lưu theo phiên bản `valid_from`/`valid_to`, hiệu lực từ ngày lưu; kế hoạch đã chốt giữ cài đặt lúc chốt.
- **Bỏ giao gốc khỏi Kế hoạch giao** (KG08 vẽ lại). Gốc đi bằng Phiếu giao. Công thức gam gốc và mức 7 ngày, 2 ngày ở mục 12 không dùng nữa. Thốt nốt, hoa nhài và thanh long nguyên quả cũng là gốc nên đi Phiếu giao; mục nước đường, thanh long ở KG04 bỏ (suy ra từ quy tắc, đã báo Tùng). Thay G5, G6.
- **Hàng bếp sẽ giao (KN02):** là số trong kế hoạch giao, có thể chưa nấu. Mỗi loại ghi rõ "Đã có sẵn trong kho bếp" hay "Bếp chưa nấu".
- **Hai dạng giao:** ly đong sẵn, gam đã nấu. Dạng gam có hai cách xem: theo ly kèm gam từng loại (KG07), từng loại kèm phép nhân từ các món (KG09). Số nhập gốc là số ly.
- **Cacao, matcha (KG04):** chỉ xem. Số ly còn đủ = gam còn ÷ gam mỗi ly (cacao 5 g, matcha 3 g theo công thức hiện hành), làm tròn xuống. "Cần nhập thêm" khi còn không quá 3 ngày bán trung bình (tạm, dùng chung ngưỡng với vật tư, chờ Tùng).
- **Ngâm 8 tiếng:** kế hoạch có ngày giao. Hạn ngâm = giờ bắt đầu nấu − 8 tiếng; giờ bắt đầu nấu là một thiết lập, tạm 05:00, cần hỏi Hà. Giờ ngâm đủ = giờ bấm Đã ngâm + 8 tiếng, tính từng loại.
  - Mỗi ngày có **hai kế hoạch cùng mở**: hôm nay nấu, chia, giao; ngày mai lập kế hoạch và ngâm (CT12). Hiện `delivery_plans` chỉ cho một kế hoạch đang chạy mỗi bếp, khi code phải cho một kế hoạch mỗi ngày giao.
  - Màn Chế biến: tab "Ngâm cho mai" thuộc kế hoạch ngày mai; tab Nấu, Chia ly thuộc kế hoạch hôm nay.
  - Số ly đang có dùng để gợi ý lấy sau Ghi cuối ngày của chi nhánh; chi nhánh chưa ghi thì báo là số còn đổi.
  - Sửa tăng kế hoạch khi đã qua hạn ngâm: app tính số ly tối đa theo phần đã ngâm, đang có sẵn; phần thiếu chuyển kế hoạch sau (KG10). Nấu khi chưa đủ 8 tiếng: báo còn bao lâu, vẫn lưu được.
  - Áp dụng y như vậy cho Kế hoạch nấu của chi nhánh. Lịch nhắc hiện ghi chi nhánh ngâm 06:10 thứ 2, 4, 6, nên app không ép phải ngâm buổi tối, chỉ tính đủ 8 tiếng.

## 14. Vật tư và Phiếu giao (Tùng 25/12 11:12)
Nguyên văn: "vật tư cũng thường giao nhiều chứ không giao kèm kế hoạch giao đâu, nên vẫn có thì tốt nhưng phải cho tuy chỉnh số lượng nhiều. Các màn hình này cần hoạt động với màn hình phiếu giao hàng, tuy nhiên nếu không dùng các màn hình kế hoạch giao và chế biến thì vẫn có thể phiếu giao hàng bình thường nhé"

- **Vật tư (KG05):** tùy chọn, không bắt buộc xem, mặc định 0. Gõ số bất kỳ, hoặc bấm gợi ý đủ 7 ngày, 30 ngày. Hiện kèm số bếp còn. Kế hoạch còn ba mục bắt buộc xem.
- **Phiếu giao là màn đang có** (`TransferNew.tsx`, `fn_send_transfer`, 0207), không làm màn giao thứ hai. Thêm một dòng dưới ô Giao cho: có kế hoạch mở cho chi nhánh đó thì cho Điền sẵn (KG12), từ kế hoạch bấm sang thì đã điền (KG11). Sửa được hết, thêm gốc, bột, vật tư được.
- **Chạy độc lập:** không có kế hoạch, không ghi chế biến thì Phiếu giao y như hiện nay, kho trừ sẵn dùng → đang ngâm → gốc. Cờ tính năng mới tắt thì không thấy gì khác.
- **Không giao trùng:** phiếu lập riêng có ly hoặc gam đã nấu cho chi nhánh đang có kế hoạch mở thì tự tính vào phần đã giao của kế hoạch. Gốc, bột, vật tư không tính.
- **Không trừ hai lần (KG13):** phiếu đã trừ thẳng gốc hoặc đang ngâm (`stock_transfer_draws`) mà sau đó mới ghi nấu cùng loại trong ngày thì app hỏi có phải cùng một nồi không. Cùng nồi thì không trừ gốc nữa.
- **Kiểm khi code:** phiếu không theo kế hoạch cho kết quả sổ giống hệt trước và sau; hủy phiếu trả lại đúng kho và trả lại phần còn phải giao của kế hoạch.

## 15. Màn Nấu nhập hai lần (Tùng 25/12 11:13)
Nguyên văn: "màn hình nấu thì mang đi nấu nhập trước, lúc sau khi nấu xong lại cân tiếp nhé. Đem đi nấu thì không phải loại nào cũng mang gốc đi nấu, có những loại mang đã ngâm đi nấu mà"

| Lúc | Nhập | Trừ | Cộng |
|---|---|---|---|
| Mang đi nấu (CT02) | gam mang đi, điền sẵn | đang ngâm (đậu đỏ, đậu đen, gạo lứt) hoặc gốc (bí, bắp, mè, thanh long) | đang nấu |
| Nấu xong (CT13) | gam cân được, để trống | đang nấu | sẵn dùng đúng số cân |

- Thay bảng mục 3 và phần "nhập hai số cùng lúc" ở mục 2. Mỗi ô ghi rõ "Lấy từ đã ngâm" hay "Lấy từ kho gốc".
- Gam lấy từ đã ngâm tính theo lúc còn khô, điền sẵn toàn bộ phần đã ngâm (Tùng 10/12 15:18: lấy hết mang đi nấu).
- Điều, óc chó, hạnh nhân không nấu: chỉ một lần cân lúc vớt, đang ngâm sang sẵn dùng.
- "Đang nấu" giữ ở lần nấu chưa cân (mẻ nấu đã có trạng thái Đang nấu từ 0102), không tạo mặt hàng mới; Tồn kho và Kiểm kho phải hiện phần này để không tưởng là thiếu.
- Hoàn tác "Mang đi nấu" trả về đúng kho nguồn.
- Kiểm tra trừ hai lần (KG13) đặt ở lúc Mang đi nấu.


## 16. Đổi tên và giao hết đồ đã nấu sẵn (Tùng 25/12 11:18, mới nhất)
Nguyên văn: "không gọi là kế hoạch giao nữa mà gọi là kế hoạch nấu-giao, vì sợ lẫn với màn hình giao hàng. Ngoài ra nếu trong bếp có sẵn rồi thì không phải chỉ giao 220g trong tổng số 300g đã nấu, mà nên cân nhắc giao hết 300g, nhưng điều chỉnh lại kế hoạch nấu-giao cho phù hợp". Và: "màn hình KG07 có nhiều element cùng loại quá, nên chỉnh lại style"

- **Tên:** "Kế hoạch giao" ở các mục trên đọc là **Kế hoạch nấu-giao**. Khi code đổi mọi nhãn trong app (Account, DeliveryPlan, PlanHistory, PlanDetail, Prep, SharePlan, CookBatches, SoakBatches, HistoryViews, OwnerReports, Settings), không đổi tên bảng, đường dẫn. Kế hoạch của chi nhánh vẫn là "Kế hoạch nấu" vì chi nhánh không giao.
- **Giao hết (KG14, KG15):** loại nào sẵn dùng ở bếp nhiều hơn tổng cần của các chi nhánh nhận từ bếp thì mặc định giao hết, bếp đổi lại được từng loại.
  1. Chia đủ phần cần của mọi chi nhánh trước.
  2. Phần thừa chia theo sức bán từng chi nhánh, ra thêm ly nguyên. Số ly = làm tròn xuống (gam giao + gam chi nhánh đang có) ÷ gam mỗi ly.
  3. Món tăng ly cần loại khác thì cộng loại đó vào phần phải ngâm, nấu (loại từ bếp vào kế hoạch của bếp, loại tự nấu vào Kế hoạch nấu của chi nhánh). Loại đó không kịp ngâm hoặc không đủ gốc thì theo quy tắc KG10.
  4. Dạng gam: giao cả phần lẻ chưa đủ một ly. Dạng ly: phần lẻ ở lại bếp.
  5. Kế hoạch sau tự giảm vì chi nhánh đã có nhiều hơn.
- **Mức dừng (đề xuất, chờ Tùng):** không vượt số bán kịp trước hạn bán của phần đã nấu = bán trung bình × số ngày còn hạn − số đang có. Vượt thì bếp giữ phần còn lại, vẫn chọn giao hết được.
- Loại dùng chung nhiều món (điều): phần thừa chia vào các món theo sức bán, không ép tăng món thiếu loại khác quá phần kịp làm.
- Ly đã chia còn ở bếp áp dụng cùng quy tắc.
- **Giao diện KG01, KG07–KG10:** bỏ ba thanh chọn chồng nhau. Chi nhánh là tab gạch chân kèm số ly; dạng giao và số ngày gom vào một dòng, bấm Đổi mở KG16; xem ly hay gam là nút chữ ở đầu thẻ.


## 17. Phiếu giao đối chiếu kho, xem lại mọi chi nhánh (Tùng 25/12 11:22, mới nhất)
Nguyên văn: "phiếu giao thì trong kho phải có (do đã nấu và chia theo ly) thì mới có thể giao, nên phải đối chiếu với kho và cảnh báo nếu giao thừa. Ngoài ra phiếu giao cần có màn hình xem tổng hợp giao cho tất cả các chi nhánh thì như thế nào." và "kiểu. màn hình review lại ấy"

- **Hiện trạng (TransferNew.tsx, 0207):** đã báo khi vật tư, gốc nhiều hơn bếp có, vẫn gửi được và sổ âm. Ly, gam đã nấu không báo khi thiếu hàng sẵn, kho tự trừ lùi sẵn dùng → sơ chế → gốc. Mỗi lần chỉ lập, xem lại một chi nhánh; SharePlan lập nhiều phiếu nhưng theo gam.
- **Đối chiếu (KG11, KG17):** kho còn cho phiếu này = ly hoặc gam đã nấu ở bếp − phần trên các phiếu đang lập khác. Nhập vượt thì báo ngay dưới món, chưa chặn nhập.
- **Xem lại (KG18 theo món, KG19 theo chi nhánh):** mọi phiếu đang lập, cột từng chi nhánh, tổng, kho. Quá ba chi nhánh thì các cột chi nhánh cuộn ngang, giữ cột tên, tổng, kho. Chỉ một phiếu cũng qua màn này. Còn món thừa thì nút là Xử lý món thừa; đủ kho mới có Gửi. Sửa mở lại phiếu của chi nhánh đó.
- **Xử lý thừa (KG20), ly và gam đã nấu:** bớt số giao cho vừa kho, hoặc ghi bù phần đã nấu, đã chia mà chưa ghi. Ghi bù trừ sẵn dùng → đang ngâm → gốc như 0207 nhưng ghi thành lần chuyển đổi riêng, kho có đủ rồi phiếu mới trừ.
- **Bếp không dùng Chế biến (mục 14):** mọi ly đều "chưa ghi", nên KG20 hiện một lần cho cả phiếu với nút Ghi bù tất cả. Kết quả kho giống hiện nay, thêm một lần bấm. Thay câu "Phiếu giao y như hiện nay" ở mục 14.
- **Gốc, bột, syrup, vật tư:** giữ như hiện nay, báo và vẫn gửi được, chờ Tùng nếu muốn chặt hơn.
- **Khi code:** phiếu nháp chưa trừ kho; Gửi nhiều phiếu trong một giao dịch, máy chủ khóa kho bếp và so lại lúc gửi (hai người cùng lập thì người sau nhận số mới), một `client_id` cho mỗi phiếu; lỗi một phiếu thì không gửi phiếu nào.


## 18. Giao thừa thì bắt buộc bớt (Tùng 25/12 13:16, mới nhất)
Nguyên văn: "người dùng phải bớt số giao cho vừa kho". Thay phần "Xử lý thừa" và "Ghi bù tất cả" ở mục 17.

- Ly và gam đã nấu: tổng mọi phiếu đang lập phải không quá kho bếp thì mới gửi được. KG20 cho bớt ở từng chi nhánh, app không tự bớt. Không có ghi bù trong Phiếu giao; quên ghi nấu, chia ly thì vào Chế biến ghi trước. Máy chủ cũng từ chối phiếu vượt kho.
- **Chờ Tùng (đề xuất):** chỉ áp cho bếp đã bật màn Chế biến. Bếp chưa bật thì kho không có ly nào được ghi, chặn là không giao được ly nào, trái với lời 11:12 ("vẫn có thể phiếu giao hàng bình thường"); bếp đó giữ cách trừ của 0207.
- Gốc, bột, syrup, vật tư: chưa đổi, báo và vẫn gửi được; hỏi Tùng có chặn luôn không.


## 19. Rà ảnh hưởng tới app đang chạy (Tùng 25/12 13:17, mới nhất)
Nguyên văn: "đánh giá lại 1 lượt xem có ảnh hưởng đến tính năng nào khác, có gây ra lỗi gì không nhé, nếu không nấu mà dùng màn giao thẳng thì có được không (kho có gì giao đấy)"

**Giao thẳng:** được. Hiểu "kho có gì giao đấy": mọi loại (ly, đã nấu, đang ngâm, gốc, bột, vật tư) giao tối đa bằng kho đang có; phiếu trừ đúng loại ghi trên phiếu, không tự lùi sang loại khác. Áp cho mọi bếp, nên bỏ đề xuất "chỉ áp cho bếp đã bật Chế biến" ở mục 18 và phần "gốc, vật tư chưa đổi". KG13 không còn cần. KG12 vẽ lại.

Đã chạy thử `fn_transfer_preview` ở Bếp test (hàm tự hủy, không ghi gì), kết quả hiện nay: gốc 500 g gửi được; gốc 9.000 g khi kho có 8.100 g vẫn gửi được; đậu đỏ đã nấu 240 g khi có 20 g thì trừ 20 g + 137,5 g gốc; 5 ly khi có 0 ly thì trừ 20 g + 175 g gốc.

Lỗi sẽ có nếu code theo thiết kế mà không xử lý, xếp theo mức nguy hiểm:

| # | Chỗ | Chuyện gì xảy ra | Cách xử lý |
|---|---|---|---|
| 1 | Kiểm kho, Ghi cuối ngày khi còn nồi chưa cân | Đếm đưa sổ về số thật (gồm nồi vừa chín), sau đó cân lại cộng lần nữa | CT14; tương tự khi ghi bù lần ngâm, nấu, chia xảy ra trước lần đếm gần nhất: báo và không cộng |
| 2 | Bật chặn khi sổ kho bếp chưa đúng | Bếp chính 01 trên sổ chỉ có bắp 900 g, óc chó 500 g gốc: mọi phiếu khác bị chặn | Nhập hàng hoặc Kiểm kho một lượt Bếp chính trước khi bật cờ |
| 3 | `fn_lock_delivery_plan`, `trg_soak_batch_plan`, `trg_cook_batch_plan`, `fn_prep` | Chốt kế hoạch ngày mai thì kế hoạch hôm nay thành `replaced`; lần nấu hôm nay gắn nhầm kế hoạch ngày mai | Thêm ngày giao, một kế hoạch mỗi ngày; app gửi `plan_id` rõ ràng |
| 4 | `fn_share_plan` | Có phiếu lập riêng sau lúc chốt kế hoạch thì báo lỗi "đã có phiếu giao của kế hoạch này", cả lần gửi bị hủy | Thay bằng gửi nhiều phiếu mới; cộng dồn phần đã giao |
| 5 | Màn Bán (`fn_sale_availability`) | Chỉ hiện "còn mấy ly" khi ly đến từ phiếu giao (`transfer_in`); chi nhánh tự chia ly sẽ không thấy | Tính cả ly chi nhánh tự chia |
| 6 | Hạn bán (`_stock_lots`) | Chỉ nhận lô `batch_in`, `transfer_in`, `purchase`, `freeze_in` | Ghi chia ly bằng `batch_in` kèm hạn lấy từ hạt đã nấu sớm hết hạn nhất, không đặt lý do mới |
| 7 | `fn_post_cook_batch`, `fn_post_soak_batch` | Chỉ cho bếp, chi nhánh ghi sẽ báo lỗi | Mở cho chi nhánh có loại tự nấu |
| 8 | 10 nồi "đang nấu" của Bếp chính từ 09/12 chưa từng cân | Bật lên sẽ hiện 10 nồi cũ, CT14 hỏi mãi | Chỉ tính nồi từ ngày bật cờ |
| 9 | Mức dùng trung bình của bếp (`fn_stock_overview`) | Một hạt đi qua ngâm, nấu, chia, giao bị cộng nhiều lần | Chỉ tính lượng rời kho gốc |
| 10 | `fn_lock_delivery_plan` tự thêm bột, thanh long nguyên quả, nước đường | Trái mục 13, 14 | Bỏ khi cờ bật |

**Đã đọc, không ảnh hưởng:** bán, két, báo cáo tiền; nhận hàng, hủy phiếu (đảo đúng `stock_movements` của phiếu); trả hàng về bếp (đang chặn theo số còn sẵn). Bán trừ ly trước rồi trừ sổ sẵn dùng, nên chi nhánh ghi nấu (gốc → sẵn dùng) khớp với cách bán đang trừ, không trừ hai lần. Lệch cuối ngày so theo tổng quy về gốc (`_weigh_map`), ghi nấu bằng số cân thật vẫn khớp.

Chưa kiểm: chưa có code mới nên chưa chạy test; bảng trên là đọc code, không phải kết quả chạy. Khi code, mỗi dòng thành một ca test trên bản sao.


## 20. Sửa sau khi Tùng dùng thử (25/12 16:05, 16:06, mới nhất, thay các mục trên)

- **Bỏ hạn ngâm** (thay mục 13, KG10): không tính, không nhắc giờ ngâm muộn nhất, không hỏi bớt ly khi ngâm trễ, bỏ ô Bếp bắt đầu nấu lúc. App chỉ ghi giờ ngâm và mẻ đã ngâm bao lâu: ở Ngâm, Nấu khi còn trong chậu; ở Lịch sử từng loại khi đã lấy đi nấu.
- **Màn đầu chỉ tính số ly bán** (thay KG07, KG16): bỏ dòng Ly đong sẵn, đủ bán 2 ngày và xem ra gam. Chọn Ly đong sẵn hay Gam đã nấu cho từng chi nhánh ở bước Phiếu từng chi nhánh; cách quy ra gam cũng nằm ở đó.
- **Mọi chi nhánh của bếp đều có tab.** Nơi tự nấu mọi loại thì hiện lý do và nút Chọn loại nhận từ bếp, lưu xong quay lại kế hoạch.
- **Chốt xong có màn Tạo kế hoạch thành công** (KG24, Tùng 16:14): loại phải ngâm kèm nút Đi ngâm, loại chế biến được ngay kèm nút Đi chế biến.
- **Bước Nấu đổi tên thành Chế biến** (CT16, 16:24). Đầu bước có thẻ cam liệt kê loại chưa ngâm của mọi kế hoạch đang mở; chỉ nhắc, phần đã ngâm và loại không cần ngâm vẫn làm được.
- **Chia ly theo từng chi nhánh** (CT17–CT19, 16:21): `cup_batches.shares` (0226) ghi số ly để dành cho từng nơi. Kho bếp vẫn chung một số ly cho mỗi món; phiếu giao điền sẵn theo phần để dành trước, bếp vẫn đổi được. Tab Để ở bếp là ly chưa dành cho ai. Chọn quá hàng sẵn dùng (tính tổng mọi chi nhánh) thì báo đỏ và hỏi lại trước khi ghi.
- **Chia ly không bắt buộc** (CT20, 16:26): kế hoạch toàn giao gam thì màn chỉ sang Lập phiếu giao.
- **Giữ số đang nhập** trên máy theo người, bếp, ngày giao; bỏ khi đã chốt, đã xóa, hoặc máy khác chốt kế hoạch ngày đó.

## 21. Một kế hoạch mỗi lúc (Tùng 25/12 17:58, 18:02, mới nhất, thay các mục trên; migration 0227)

- **Bỏ hôm nay, ngày mai** (thay mục 13, KG10, CT12): mỗi bếp hoặc chi nhánh chỉ có một kế hoạch đang chạy. `for_date` do máy chủ đặt là ngày lập, chỉ để gọi tên. Qua ngày kế hoạch vẫn chạy.
- **Kết thúc bằng Hoàn thành** (`fn_finish_flow_plan`, trạng thái `done`, `done_at`, `done_by`): bấm ở màn sau khi gửi phiếu, ở màn kế hoạch hoặc ở Trang chủ bếp. Chưa giao đủ hay chưa chế biến xong thì hỏi lại, không chặn. Hoàn thành không đụng kho: hàng đang ngâm, đang nấu, đã chia vẫn còn. Chưa hoàn thành thì không lập được bản mới.
- **Chế biến có bảng Tổng hợp nguyên liệu**: cần, có (đúng số trong kho cộng phần đã chia, giao), thiếu; gồm cả loại dùng ngay như thanh long, đậu phộng, matcha.
- **Chia ly** điền sẵn đúng số ly kế hoạch, luôn vào Sẵn dùng. Quá gam sẵn dùng thì báo đỏ và không cho ghi; giảm tay hoặc bấm Giảm cho vừa hàng đang có (chia đều theo tỷ lệ). Bỏ ghi bù "làm từ trước mà quên ghi" trên màn; máy chủ vẫn nhận.
- **Phiếu giao có hai cách.** Theo kế hoạch: đối chiếu phiếu với kế hoạch, và xem nguyên liệu kế hoạch không giao (matcha, cacao, hàng dùng ngay) chi nhánh còn đủ không. Chỉ nhắc, không chặn. Giao độc lập (`solo`): không đối chiếu, phiếu không gắn kế hoạch nên không tính là đã giao.
- **Tạm giả định, chờ Tùng, Hà:** ly matcha, cacao đong sẵn ở bếp đã có bột. Nếu bột cho lúc bán thì phải sửa chỗ trừ kho.

## 22. Bốn bước Chế biến, một màn Phiếu giao (Tùng 28/12 11:17–11:23, mới nhất, thay các mục trên; migration 0231; CT25–CT30, PG27–PG31)

- **Ngâm/Sơ chế** gồm ngâm hạt và luộc bắp (`soak_batches.method = 'luoc'`). Bắp gõ theo trái (`piece_g` 150 g), kho vẫn giữ gam. Dưới ô số chỉ một câu "Kho còn … gốc, thiếu …". (Từ mục 27: thiếu thì không ghi được.) Thiếu vẫn ghi được, sổ âm.
- **Chế biến** chỉ ghi lúc mang đi. Hàng đã sơ chế điền sẵn mang hết; thanh màu tách phần có sẵn từ trước, vừa sơ chế, chưa sơ chế (`prepSplit`). Loại không cần sơ chế (mè, bí đỏ) lấy thẳng kho gốc theo kế hoạch.
- **Chế biến được** là chỗ cân và tổng quan mọi loại: có sẵn, vừa được, đang làm, còn thiếu. Điều, óc chó, hạnh nhân chỉ ngâm nên vớt ra cân ở đây.
- **Chia ly** không còn Để ở bếp. Bấm tiếp ra màn **Tổng hợp chế biến** (`wrapRows`): ly từng món và từng nguyên liệu (có, chia ly, còn lại, thừa thiếu so kế hoạch). Xác nhận xong mới ghi. Xác nhận không khóa, vẫn quay lại làm thêm được.
- **Phiếu giao chỉ một màn** (`/giao-hang/moi`; `/bep/chia-hang` chuyển về đây). Thẻ "<chi nhánh> làm được" (`cupCheck`): ly đong sẵn cộng số ly làm được từ nguyên liệu chi nhánh đang có, đang trên đường và trên phiếu. Nguyên liệu dùng chung thì chia dần từng ly cho món đang thiệt nhất. Nút Thêm hết đưa nguyên liệu còn thiếu vào phiếu (`gramFill`).
- **Giao nguyên liệu thay cho ly** thì đổi ra số ly đã giao (`gramCups`), kế hoạch không đòi chế biến, chia, giao lại phần đó.

## 23. Phiếu theo kế hoạch tự chia, thứ tự Ngâm/Sơ chế (Tùng 28/12 11:49–11:50, thay phần Phiếu giao của mục 22; PG27–PG31, CT25)

- **Thứ tự** (`prepRank`, xếp một lần lúc đọc dữ liệu nên mọi màn giống nhau): ngâm rồi hấp, ngâm rồi rang, ngâm vớt ra là cân, luộc, rồi loại không sơ chế. Lý do: ngâm lâu nhất nên làm trước, luộc xong ngay nên làm sau.
- **Tab Theo kế hoạch / Giao độc lập** nằm trên cùng, trước phần chọn chi nhánh.
- **Theo kế hoạch** (`PlanSlip.tsx`): bảng số ly mỗi chi nhánh có được so với kế hoạch, thẻ từng chi nhánh (giao gì, kho thiếu loại nào), bảng hàng lấy từ kho bếp. Một nút gửi mọi phiếu. Chi nhánh nào chưa giao thì bấm Để giao sau.
- **App chia kho** (`planSlips`): ly đã đong trước, rồi gam của nơi nhận theo gam, rồi vật tư. Ly kế hoạch chưa đong thì giao bằng nguyên liệu, chỉ khi đủ mọi loại cho cả ly. Kho thiếu thì chia bớt theo tỷ lệ, không quá kho.
- **Chỉnh phiếu** theo số ly từng món, gam tự tính. Chỉ vật tư và bột có ô gõ số. Cacao, matcha không tự giao kèm; chi nhánh hết thì hiện nút Giao kèm.
- **Giao độc lập** giữ cách cũ: chọn chi nhánh, gõ số tùy ý, không tính vào kế hoạch.
- `fn_flow.sent` trả mọi hàng trên phiếu theo kế hoạch, kể cả bột giao kèm, để lần sau không đòi giao lại.

## 24. Chọn loại nhận từ bếp chỉ nằm trong Thiết lập (Tùng 28/12 14:08)

- Màn: `/thiet-lap/nguon` (`Sources.tsx`), mở từ Tài khoản → Thiết lập → Tự nấu hay nhận từ bếp, hoặc từ màn Bếp và chi nhánh. Đường cũ `/bep/nguon` tự chuyển sang.
- Đứng ở bếp hay ở chi nhánh đều mở được; ở chi nhánh thì app cài cho bếp cấp hàng của chi nhánh đó. Chỉ chủ của bếp và admin thấy mục này.
- Màn Kế hoạch nấu-giao không còn nút chọn, chỉ ghi món nào chi nhánh tự nấu và đổi ở đâu (KG29, KG30).

## 25. Giao kèm bột, phiếu từng chi nhánh, giao thêm ngoài kế hoạch (Tùng 28/12 14:16–14:22)

- **Cacao, matcha (KG31, 0232):** bật Giao kèm cho từng chi nhánh thì bột vào `delivery_plan_lines`; không còn lập phiếu giao riêng trong màn kế hoạch. Số điền sẵn (`powderSuggest`): số lớn hơn giữa đủ cho kế hoạch và 7 ngày bán, trừ phần chi nhánh còn, không quá kho bếp. Đây là số Claude chọn, sửa được.
- **Phiếu từng chi nhánh (KG33, KG34):** đổi cách xem (theo ly, theo nguyên liệu) không đổi số giao; cách giao (ly đong sẵn hay từng nguyên liệu) là dòng "Bếp giao" riêng của từng nơi.
- **Giao thêm ngoài kế hoạch (PG32–PG34):** nằm trong phiếu theo kế hoạch, có mục riêng, gõ số được. Phần này giữ khỏi kho trước và cộng riêng, ly của kế hoạch không dùng nó (`planSlips`, `beyond`). Giao độc lập giữ như cũ.
- **Chế biến (CT36, CT37):** tên loại kèm cách làm (`withHow`: hấp, rang, tách hạt); nút ghi Nấu, Rang, Tách hạt (`cookBtn`).
- **Loại không phải chế biến** (đậu phộng, cacao, matcha, thanh long; `f.others`): không hiện ở Chế biến được và Tổng hợp (`wrapRows`). Phiếu theo kế hoạch hỏi có giao không bằng công tắc ở từng chi nhánh (`dryNeeds`), không tự thêm.
- **Chia ly** chỉ bắt giảm khi thiếu loại phải chế biến (`splitUse`, `fitCups`, `fn_flow_split` 0232). Kho bếp vẫn trừ đủ mọi loại theo công thức, sổ được phép âm.
- **Chế biến được**: ly đã chia, đã giao là một phần riêng của thanh màu, tách khỏi "Có sẵn" (bếp có ly chia từ trước thì được tính vào kế hoạch).

## 26. Phiếu theo kế hoạch giao cả ly và nguyên liệu, đổi được lượng (Tùng 28/12 14:36, 14:37; thay phần Phiếu giao của mục 22, 23, 25; PG36–PG40, CT39–CT40)

- **Hai lối vào tách hẳn:** Tạo phiếu giao mới ở màn Giao hàng (`/giao-hang/moi`, `FlowTransfer.tsx`) luôn là giao độc lập. Phiếu theo kế hoạch (`/bep/chia-hang`, `PlanSlip.tsx`) mở từ việc Soạn hàng, giao, từ màn Xong chế biến và màn Hoàn thành kế hoạch. Bỏ hai tab Theo kế hoạch, Giao độc lập.
- **App điền sẵn** (`planSlips`): ly đã đong ở Chế biến cho nơi nào thì giao ly cho nơi đó, kể cả nơi kế hoạch định giao nguyên liệu (gam bớt đi tương ứng). Ly đong không ghi nơi nhận thì bù cho nơi nhận theo ly còn thiếu, không giao quá kế hoạch. Phần ly chưa đong giao bằng nguyên liệu, trừ phần chi nhánh đang có.
- **Từng nguyên liệu tính riêng:** kho thiếu một loại thì vẫn giao các loại kia. Kho thiếu thì chia theo tỷ lệ giữa các chi nhánh.
- **Dòng nào cũng đổi được** (`SlipEdit.qty`): số người dùng gõ giữ khỏi kho trước, phần còn lại mới chia cho dòng app tự điền. Bớt ly thì gam nguyên liệu tự tăng tương ứng. Giao quá kho thì báo đỏ và không gửi được.
- **Thêm hàng:** vật tư, bột và hàng tươi (cacao, matcha, thanh long, đậu phộng), nguyên liệu, ly. Kho hết thì vẫn hiện tên, ghi "kho hết".
- **Số ly chi nhánh có được** chỉ tính theo loại phải chế biến. Thanh long, bột thiếu thì kể ở dòng riêng, kèm nút giao đúng số thiếu.
- **Các lần ngâm, cân, chia ly** nằm ở màn riêng (`?ds=ngam|can|chia`); màn Chế biến chỉ còn dòng "4 lần cân".

## 27. Sửa lượng đã mang đi, và không mang đi quá lượng đang có (Tùng 28/12 14:10, 14:57, 14:58; CT31–CT35, CT41; 0233)

- **Sửa lượng** (`fn_flow_edit`, `EditTaken.tsx`): nút Sửa ở các lần ngâm, đang chế biến, đã cân. Giữ nguyên lần ghi (giờ, người, kế hoạch), sổ kho chỉ thêm đúng phần chênh (`batch_use`, `batch_in`), số cũ và mới ghi ở `batch_edits`. Hoàn tác nằm trong khung Sửa.
- **Số cân được, ly đã chia, phiếu giao không đổi.** Cân nhầm thì hoàn tác lần cân rồi cân lại.
- **Giới hạn:** lần ngâm không xuống dưới phần đã mang đi nấu; không lần nào vượt phần đang có ở kho nguồn; đã kiểm kho sau lần ghi thì không sửa; máy khác vừa sửa thì phải xem số mới (`seen`). Người sửa: người ghi và chủ cơ sở.
- **Không quá lượng đang có** (thay mục 5 và mục 22): mang đi ngâm, luộc, hoặc nấu thẳng từ gốc không quá kho gốc (hint `OVER_RAW`); nấu không quá phần đã sơ chế; chia ly không quá phần sẵn dùng. Hàng về mà chưa ghi thì Nhập hàng trước, sổ sai thì Kiểm kho; màn có sẵn hai nút này và nút lấy đúng số đang có. Nấu thẳng từ gốc (bí đỏ, mè đen) là phần Claude áp dụng thêm theo cùng ý.

## 28. Đong ly tách khỏi số ly kế hoạch; tô màu bếp dư, thiếu ở phiếu (Tùng 28/12 16:14, 16:18; thay phần Chia ly của mục 21, 22; KG35–KG36, CT42–CT44, PG41–PG42)

- **Hai việc khác nhau:** số ly trong kế hoạch chỉ để tính nguyên liệu phải chế biến. Chia ly là đong sẵn vào lọ nhỏ, đong bao nhiêu tùy bếp.
- **Chia ly** mặc định 0 cho mọi món, mọi chi nhánh. Dưới tên món ghi phần sẵn dùng đủ đong mấy ly. Không so với kế hoạch, không bắt buộc, không giữ kế hoạch lại lúc bấm Hoàn thành. Quá phần sẵn dùng thì vẫn chặn.
- **Tổng hợp chế biến:** đủ hay thiếu so với kế hoạch chỉ tính theo gam từng nguyên liệu; ly đong sẵn chỉ ghi số ly.
- **Ly đong sẵn ngoài số ly kế hoạch** lấy bớt nguyên liệu nhưng app không đòi chế biến bù (`allocate`).
- **Phiếu từng chi nhánh trong kế hoạch** bỏ chữ và nút chọn "ly đong sẵn" hay "từng nguyên liệu". Cột `form` trong DB giữ nguyên, app gửi như cũ.
- **Phiếu giao theo kế hoạch** (`kitchenGap`, `atBranch`): mỗi dòng ly và nguyên liệu so kho bếp với số cần giao cho mọi chi nhánh của kế hoạch. Bếp thiếu tô đỏ, bếp dư tô vàng đậm. Vật tư, bột không so vì kho luôn để dùng lâu dài.
- **Bảng số ly:** số trước dấu / là số ly chi nhánh bán được sau phiếu này; "đã có N" là phần pha được từ hàng chi nhánh đang có hoặc đã giao. Loại không phải giao vì chi nhánh đang có đủ vẫn hiện trong phiếu, kèm số đang có và số cần.
- **Chưa chốt:** kế hoạch tính đủ nguyên liệu cho mọi ly, chưa trừ hàng chi nhánh đang có, còn phiếu giao thì trừ. Vì vậy bếp dư đúng phần chi nhánh có sẵn. Chờ Tùng chọn.
- **Dư tính sau khi giao (Tùng 28/12 17:03; thay cách tính dư ở trên; PG43):** dư = kho bếp − số trên mọi phiếu − phần để dành cho chi nhánh để giao sau. Đổi số giao thì số dư đổi theo. Nút "Giao luôn" cộng phần dư vào phiếu đang mở, kể cả số lẻ 0,1 g, để bếp khỏi còn sót. App không tự giao phần dư.
- **Tạm ẩn "đã có N" ở bảng số ly** (Tùng 28/12 17:10). Theo Tùng, 5/5 là đủ 5 ly trên 5 ly giao theo kế hoạch, hàng còn ở quầy là chuyện riêng. Hiện số trước dấu / vẫn tính cả hàng ở quầy; chờ Tùng chọn có giao đủ theo kế hoạch không.
