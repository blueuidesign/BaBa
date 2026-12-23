# Quỹ chủ cơ sở · v0.8 · 23/12/2026

Trạng thái: TÙNG CHO LÀM 23/12 11:18. Nguồn: việc 21 trên bảng Việc Hà nhắn. Thay v0.7.
Màn: QY01–QY16 ở `/mnt/project-files/thiet-ke/quy-chu-co-so-23-12/` và canvas thiết kế 1.1.

## Tùng chốt
23/12/2026 10:20: "nhầm rồi nhé, Quỹ chủ đầu tư ở đây không phải Hà quản lý. Nên tạm thời bỏ đi nhé. KHi nhập tiền vào quỹ chủ cơ sở thì có chọn nguồn là quỹ chủ đầu tư là được. Sau này thêm chức năng quỹ chủ đầu tư thì tính sau. Tài khoản là tài khoản chung của chủ cơ sở nhé."

23/12/2026 10:35: "với chủ cơ sở thì có 3 tuỳ chọn khi ghi chi phí: từ két, tài khoản (quỹ cơ sở), tiền mặt (quỹ cơ sở) 2. đúng, bếp chính, gò dầu và phan văn hớn cũng dùng quỹ này. Và chức năng quỹ này chỉ hiển thị ở phần tiền mặt của bếp chính. Khi ghi chi phí cho bếp cũng chọn được nguồn chi phí như bên trên. Vì sao ra số này, cần có dòng chuyển từ tiền mặt sang tài khoản và dòng rút ngược lại. ví dụ dòng nộp vào tài khoản, thì trừ tiền mặt đi 1tr, và cộng tài khoản 1tr. Dòng Rút tiền: thì ghi trừ cho tài khoản và cộng vào tiền mặt. Phần nào chi thẳng từ tiền mặt hay chuyển khỏan thì trừ thẳng cho chi phí, không qua lại các nguồn tiền. Tôi chưa phân biệt dược 2 màn hình: Nộp, rút tài khoản và Nhập, rút tiền"

23/12/2026 10:45: "phần ghi tiền vào ra quỹ thì 2 group nên phân biệt rõ ràng. Và phần nộp vào tài khoản hay rút tiền thì ghi rõ hơn việc nộp vào tài khoản (từ tiền mặt) và Rút tiền (từ tài khoản) Tiền vào từ đâu thì bỏ option Chủ cơ sở góp. Đưa nhóm Quỹ nhiều lên hoặc ít đi xuống dưới nhé."

23/12/2026 10:46: "nhớ là với nhân viên thì chỉ chọn được nguồn tiền từ két nhé."

23/12/2026 10:47: "1. Khoản chi của bếp chọn Từ két thì phải chọn thêm két Gò Dầu hay Phan Văn Hớn, vì bếp không có két riêng => đúng 2. Chủ phải tự chọn nguồn tiền mới lưu được, app không chọn sẵn => đúng"

23/12/2026 10:51: "tôi chưa hiểu ý này, các ý khác thì ok. Lần kiểm khớp là mốc: sau đó mới ghi bù khoản chi của ngày trước thì quỹ không trừ nữa, vì tiền đếm được đã thiếu khoản đó rồi."

23/12/2026 11:18: "Khoản này có trước lần kiểm 22/12, quỹ không trừ thêm => cho tuỳ chọn này, mặc định là như vậy nhưng có thể thay đổi. Có chức năng cho sửa kiểm tiền quỹ. Các chức năng trong ghi tiền vào ra quỹ thì có đánh số 1, 2, 3, 4 Kiểm đếm quỹ thì màn hình nhập số tiền mặt và tài khoản trước rồi mới đến màn có hỏi 3 thứ : hôm nay đã nhận bàn giao chưa. Sau đó làm nhé, nhớ update design vào artifact design đó"

Từ đó: app chỉ có **một quỹ chủ cơ sở**; quỹ chủ đầu tư chỉ là một nguồn khi nhập tiền; mọi tiền khách chuyển khoản vào một tài khoản chung; chủ ghi chi phí có ba nguồn; quỹ chung cho Bếp chính 01, Gò Dầu, Phan Văn Hớn và chỉ hiện ở Tiền mặt của Bếp chính 01. (Khi code, chép các lời này vào `docs/Thong_tin_cung_cap.md`.)

23/12/2026 14:05: "nhưng mặc định khi chủ cơ sở ghi chi phí thì đã chọn sẵn là từ tài khoản rồi. Phần ghi Từ lần kiểm trước trong lúc kiểm đếm quỹ, phần nào không quan trọng nhất cho lần kiểm đếm này thì hãy để mặc định collapse và có thể expand được (vd: Tổng doanh thu thì phần chi tiết hãy mặc định collapse). Kiểm thiếu thì mặc định chọn Để đó, cần xem xét thêm nhé (sửa lại câu từ như vậy) Sau đó hãy code đi"

23/12/2026 14:13: "vậy không chọn sẵn nhé, để chủ cơ sở chọn. Sau đó code luôn"

## Ý gốc
Tiền nằm ở két chi nhánh hoặc ở quỹ chủ cơ sở. Mỗi khoản thu, chi chỉ làm đổi một chỗ, đúng lúc tiền thật đổi chỗ. Nhờ vậy số trên app đem so được với tiền đếm thật.

Quỹ tách **tiền mặt** và **tài khoản**. Nếu chỉ có một tổng, tiền mặt thiếu 20.000 và tài khoản thừa 20.000 sẽ ra "khớp".

| Việc | Quỹ chủ cơ sở đổi thế nào |
| --- | --- |
| Bán tiền mặt | Chưa đổi, tiền còn trong két |
| Chủ xác nhận đã nhận bàn giao | + tiền mặt, theo số thực nhận, trừ phần đưa lại làm két |
| Đơn được đánh dấu chuyển khoản | + tài khoản |
| Nhập tiền từ quỹ chủ đầu tư, thu khác | + tiền mặt hoặc tài khoản, không tính doanh thu |
| Lấy tiền ra khỏi quỹ | − , không tính chi phí |
| Nộp vào tài khoản (từ tiền mặt) | − tiền mặt, + tài khoản, tổng không đổi |
| Rút tiền (từ tài khoản) | − tài khoản, + tiền mặt, tổng không đổi |
| Chủ giao tiền lẻ cho chi nhánh | − tiền mặt |
| Khoản chi chọn Từ két | Không đổi (đã làm tiền bàn giao ít đi) |
| Khoản chi chọn Tài khoản (quỹ cơ sở) | − tài khoản |
| Khoản chi chọn Tiền mặt (quỹ cơ sở) | − tiền mặt |

Đơn chưa đánh dấu cách nhận tiền chưa vào quỹ, app hiện riêng.

## Đã duyệt
- **Q1 (duyệt 10:47). Khoản chi của bếp chọn Từ két.** Bếp không có két riêng, nên phải chọn thêm két Gò Dầu hay Phan Văn Hớn đã trả. Két đó bị trừ, chi phí vẫn tính cho bếp (cột `till_outlet_id` từ 0191 đã có sẵn).
- **Q2 (duyệt 10:47, chốt lại 14:13). Chưa chọn nguồn thì chưa lưu được.** Áp dụng cho chủ và admin, thay quyết định 14/12 chọn sẵn "Không lấy từ két". Chọn sẵn một nguồn thì dễ bấm Lưu nhầm, khi kiểm sẽ ra tiền mặt thiếu, tài khoản thừa; vì vậy Tùng bỏ việc chọn sẵn Tài khoản đã nêu lúc 14:05. Phiếu nhập hàng dùng cùng quy tắc. Sửa khoản cũ thì theo nguồn đang lưu.
- **Nhân viên chỉ chi từ két (Tùng chốt 10:46, thay N1–N2 ngày 14/12).** Khoản chi và phiếu nhập do nhân viên ghi luôn trừ két chi nhánh, không có ô chọn. Bỏ lựa chọn "Không lấy từ két" của nhân viên; khoản trả bằng tiền khác thì chủ ghi. Từ 14/12 tới 23/12 nhân viên chưa dùng lựa chọn đó lần nào (4 khoản chi, 2 phiếu nhập đều từ két). Bếp chính 01 không có nhân viên.

## Quy tắc quỹ (đã duyệt)
- **Q3 (duyệt 10:51). Lệch khi kiểm.** Chủ chọn để đó tìm thêm, hoặc sửa quỹ theo số đếm kèm lý do. App không tự sửa. Chọn sẵn "Để đó, cần xem xét thêm" (Tùng 14:05). Ở kết quả kiểm đếm, chi tiết của Tổng doanh thu và Tổng chi phí thu gọn sẵn, bấm mới mở.
- **Q4 (duyệt 11:18). Lần kiểm là mốc.** Sau khi khởi tạo, sau lần kiểm khớp, hoặc sau khi sửa quỹ theo số đếm, khoản ghi bù có ngày trước ngày mốc không đổi quỹ nữa, vì tiền đếm được đã phản ánh khoản đó. Khoản cùng ngày mà ghi sau lúc kiểm thì vẫn trừ, nên bước 1 nhắc ghi hết khoản chi trước khi đếm. Khoản ghi bù vẫn vào chi phí của ngày đó; lúc ghi app hỏi "Khoản này có trước lần kiểm quỹ", chọn sẵn Không trừ quỹ thêm, chủ đổi được sang Vẫn trừ quỹ (QY15). Chọn "Để đó, cần xem xét thêm" thì không tạo mốc, ghi bù vẫn trừ quỹ.
- **Sửa lần kiểm (Tùng 11:18, QY16).** Chủ, admin sửa số đếm của một lần kiểm hoặc lúc khởi tạo, bắt buộc lý do. Bản cũ giữ trong lịch sử, bản mới giữ giờ kiểm gốc; quỹ tính lại từ số đã sửa.
- **Q5 (duyệt 10:51). Ai xem được.** Chủ của Bếp chính 01 và admin. Nhân viên không thấy quỹ.
- **Q6 (duyệt 10:51). Không tính ngược.** Chỉ tính từ lúc khởi tạo.

Quyết định giao diện (Claude tự chọn): bốn việc nhập, lấy ra, nộp, rút gộp vào một lối vào "Ghi tiền vào, ra quỹ", chia hai nhóm khác màu: Chuyển chỗ trong quỹ (ở trên), Quỹ nhiều lên hoặc ít đi (ở dưới, theo Tùng 10:45); kiểm đếm ba bước: ghi số đếm, rà ba mục, so với app (thứ tự theo Tùng 11:18); bốn việc đánh số 1–4; số trên app chỉ hiện sau khi ghi số đếm; quỹ âm hiện đỏ, không chặn ghi.

## Số trong bản vẽ
Số thật, tra lúc 10:12 ngày 23/12: doanh thu, bàn giao, chuyển khoản, khoản chi từ 21/12, tiền trong két.
Số mẫu: số bắt đầu 5.500.000, lần nhập và lần nộp 1.000.000, lần rút 200.000, khoản nào trả tiền mặt hay tài khoản, số đếm thiếu 20.000.

## Khi code
- Migration chỉ thêm: `funds` (cụm bếp, loại quỹ; chừa chỗ cho quỹ chủ đầu tư sau này), `fund_moves` (sổ nối thêm: quỹ, nơi giữ, số tiền có dấu, nguồn, bản ghi gốc, `client_id`), `fund_counts`. Khoản chi và phiếu nhập thêm cột trả bằng tiền mặt hay tài khoản, chỉ dùng khi `cash_source` = `outside`; `cash_source` không đổi nghĩa.
- `_cash_source_pick`: nhân viên gửi nguồn khác `till` thì máy chủ từ chối, không chỉ ẩn trên giao diện. Nhân viên sửa bản ghi cũ thì giữ nguồn đang lưu.
- Dòng sổ sinh ở máy chủ từ bàn giao đã nhận, chủ giao tiền, đơn chuyển khoản, khoản chi. Sửa hoặc hủy bản ghi gốc thì sinh dòng đảo.
- Phiếu nhập hàng đã sinh khoản chi, chỉ trừ quỹ qua khoản chi đó. Chuyển khoản chi sang cơ sở khác (0191) không đổi quỹ.
- Bù tiền thiếu (việc 22) vào két, tới quỹ qua bàn giao, không cộng riêng.
- RLS theo Q5, cờ tính năng bật riêng.
- Kiểm: tổng `fund_moves` theo nơi giữ bằng số hiện; sửa, hủy, ghi lại một khoản không làm quỹ đổi hai lần; số két từng ngày trước và sau migration giống hệt.
- Tài liệu phải cập nhật: User Stories, Thiết kế DB, Quyet_dinh, Thong_tin_cung_cap.
