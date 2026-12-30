# Kiểm thử tự động · Kho BaBa

Hai bộ kiểm thử chạy trên GitHub Actions (`.github/workflows/test.yml`) mỗi khi có pull request hoặc code vào `main`. Không bộ nào chạm vào database thật.

## 1. Database (`tests/db`)

Dựng một database trống từ **toàn bộ** file trong `supabase/migrations/`, rồi chạy các file `t_*.sql`. Vì dựng lại từ đầu, bộ này cũng kiểm luôn việc repo có đủ để tạo lại database hay không.

| File | Kiểm gì |
|---|---|
| `t_01_ghi_don.sql` | Tổng tiền, giảm 5%/10% theo phần, đơn tặng, gửi lại không trùng, hoàn tác, sửa đơn |
| `t_02_tru_kho.sql` | Trừ nguyên liệu, syrup, bao bì chai và cốc, túi theo đơn; hoàn tác cộng lại |
| `t_03_ghi_cuoi_ngay.sql` | Chai hủy trừ kho, mỗi ngày một bản, sửa, hoàn tác, nhân viên chỉ trong ngày |
| `t_04_phan_quyen.sql` | RLS: ai thấy gì; không ghi thẳng vào bảng; mọi bảng đều bật RLS |
| `t_05_gia_von_bao_cao.sql` | Giá vốn chuẩn, báo cáo lãi gộp và lãi ròng |
| `t_06_chi_phi_kho.sql` | Chi phí, nhập hàng, kiểm kê, tiền đầu ngày |
| `t_07_viec_tu_dong.sql` | Nhắc 06:00 và 21:00 |
| `t_24_ban_giao_tien_mat.sql` | Bàn giao tiền mặt: chưa ghi cuối ngày thì giao giữa ca nhiều lần, trừ vào lẽ ra trong hộp (0154), ghi bù tính đúng ngày, để lại 200k, chủ nhận đủ hoặc thiếu, đổi thành chưa nhận phải có lý do, phân quyền |
| `t_25_cham_cong.sql` | Chấm công: cách tính giờ công, chấm vào và ra, ảnh, tiền có sẵn trong két, bếp không chấm, phân quyền |
| `t_26_cho_sua_bao_cao.sql` | Báo cáo cuối ngày chỉ sinh một lần: nhân viên không tự sửa, chủ cho sửa trong 3 ngày, dùng một lần, bản cũ còn trong sổ |
| `t_27_thong_bao_van_hanh.sql` | Thông báo chủ và nhân viên: báo ngay theo việc, đúng người nhận; nhắc theo giờ, ngày nghỉ bán chỉ báo chưa chấm công; mỗi việc mỗi ngày báo một lần |
| `t_28_sua_cong.sql` | Chủ sửa giờ công: chỉ chủ sửa, phải có lý do, lần mới nhất có hiệu lực, lịch sử còn nguyên, báo cho nhân viên |
| `t_29_phieu_chuyen_kho.sql` | Phiếu chuyển kho: gửi trừ kho nơi gửi, nhận cộng kho nơi nhận, cân lại khác thì chủ chốt, hủy phiếu chưa nhận, phân quyền |
| `t_30_me_nau.sql` | Mẻ nấu: chỉ ghi ở bếp, tự tạo mặt hàng đã nấu, trừ hàng gốc cộng hàng đã nấu kèm hạn bán, hoàn tác bằng dòng đảo |
| `t_31_ban_tru_do_da_nau.sql` | Chi nhánh dùng bếp: bán và hủy chai trừ mặt hàng đã nấu, sổ âm được; chi nhánh khác giữ như cũ; hủy đơn trả đúng mặt hàng |
| `t_32_ban_khi_so_het.sql` | Màn Bán ở chi nhánh dùng bếp: số ly còn làm được theo sổ, chỉ tính hàng đã từng nhận; ghi lại lần bán khi sổ hết, khi chưa nhận hàng |
| `t_33_can_cuoi_ngay.sql` | Cân nguyên liệu đã nấu lúc ghi cuối ngày: bắt buộc cân, lẽ ra còn đã trừ chai tồn, vượt mức phải có lý do, sổ chỉnh theo số cân, hoàn tác thì chỉnh ngược |
| `t_34_ke_hoach_giao.sql` | Kế hoạch giao của bếp: chỉ mở ở bếp, chi nhánh dùng bếp, công thức phần do bếp nấu, tồn đã nấu, mức mặc định 3 ly × 3 ngày |
| `t_35_ke_hoach_chot.sql` | Chốt kế hoạch giao: cần giao và cần nấu, mẻ nấu tự gắn kế hoạch, đang nấu rồi xong, chia hàng lập phiếu giao và trừ kho bếp, không lập hai phiếu cho một chi nhánh, chốt mới thay kế hoạch cũ |
| `t_36_tra_ve_bep.sql` | Loại phiếu và mã PG/TV, nhắc nhận hàng, ghi cuối ngày tự lập phiếu trả đồ hết hạn, hoàn tác thì hủy phiếu trả chưa nhận, bếp nhận thì vào hàng cấp đông (cả phần chốt cân lại), chi nhánh tự gửi về là trả về lý do khác, phiếu gắn kế hoạch |
| `t_37_kho_bep_theo_lo.sql` | Kho bếp theo lô: số còn thuộc lô mới nhất, hạn bán theo lô, hàng đang giao, chi nhánh đã ghi cuối ngày, lịch sử kế hoạch, người lạ không xem được |
| `t_38_thiet_lap.sql` | Thiết lập: đọc đủ nhóm số, nhân viên chỉ xem, chủ sửa trong khoảng và ghi lịch sử, khóa lạ và giá trị sai bị từ chối, chỉ admin bật dùng bếp, danh sách hộp sửa bằng dòng mới |
| `t_39_doi_chieu_can_xu_ly.sql` | Đối chiếu kho có tiền lệch theo giá hàng gốc, nhân viên không xem được; Cần xử lý gom két lệch, nguyên liệu vượt mức, bán khi sổ hết, phiếu trả về chờ nhận, chấm vào trễ; Hạn dùng báo chi nhánh phải trả đồ nấu |
| `t_40_bao_cao_bep.sql` | Báo cáo ngày của bếp đếm đúng mẻ nấu, phiếu giao, kho bếp cuối ngày; báo cáo bếp theo kỳ đếm phần nấu ra, phần đã bán ở chi nhánh, tỷ lệ nấu thật; nhân viên bếp và người lạ bị chặn đúng chỗ |
| `t_41_hao_hut_gia_tri_ton.sql` | Kiểm kho thiếu thành hao hụt đúng tiền và đúng nơi chịu; giá trị hàng tồn giảm theo số đếm; nhân viên không xem được |
| `t_42_bao_cao_nhan_vien.sql` | Báo cáo nhân viên đếm ca theo ngày chấm vào, chỉ đếm lần chính người đó bấm khi sổ hết; nhân viên chỉ xem của mình |
| `t_43_tong_quan_chuoi.sql` | Tổng quan chuỗi đếm ly và doanh thu cùng nguồn với màn Doanh thu; nhân viên không thấy cơ sở nào |
| `t_44_the_kho.sql` | Thẻ kho: đầu ngày, phát sinh, cuối ngày đúng sổ; nhân viên không thấy giá; người lạ bị chặn |
| `t_75_cham_muon_theo_phut.sql` | 0169: chấm vào 06:10:56 không trễ, không trừ; 06:11:00 trễ, trừ 30.000; chấm trong phút của hạn không đòi lý do |
| `t_76_gio_may_chu.sql` | 0170: mốc giờ chấm công trả thêm `server_ms` để màn chấm công hiện đồng hồ theo máy chủ |
| `t_100_kiem_tien_len_dau.sql` | 0210: két đổi giữa lúc đếm và lúc lưu thì không lưu, bắt đếm lại (cả khi sửa); đơn chưa thu tiền không chặn; app cũ không gửi số đã thấy thì chạy như trước |
| `t_215_sua_loi_dot_2.sql` | 0215: kế hoạch giao lưu hàng tươi theo gam gốc; thẻ kho ngày kiểm theo nguyên liệu |
| `t_216_huy_ban_giao_co_bu.sql` | 0216: hủy lần bàn giao có tiền bù: đã lấy lại, vẫn trong két, chưa từng bù; số lẽ ra lần sau, tiền bù còn tính, Cần xử lý, lịch sử, chọn lại, quyền |
| `t_220_bo_qua_sua_le_nhan_hang.sql` | 0220: Bỏ qua lúc cân giữ số đã trừ phần bán, không lệch; sữa lẻ để sang mai và đổ đi không gây lệch; phiếu chưa nhận ở màn Bán |
| `t_221_moc_cham_cong_het_phut.sql` | 0221: vào 07:00:30, ra 11:30:30 không chờ duyệt, vẫn trừ 30.000; vào 07:01 chờ duyệt; ra 11:31 chủ xem lại |
| `t_218_so_khoi_dau.sql` | 0218: lần cân đầu sau khi đặt kho về 0 là số khởi đầu, thiếu vẫn tính lệch, lần sau so bình thường; ly thiếu ở báo cáo ngày, Tổng quan chuỗi, báo cáo nhân viên |
| `t_217_khach_hang.sql` | 0217: gắn khách vào đơn, khách chung, quyền xem, số điện thoại, gộp và tách không đổi đơn, tách khách test |
| `t_229_ten_nguyen_lieu.sql` | 0229: tên nguyên liệu Buffet và nguyên liệu qua bếp không kèm trạng thái; đậu đỏ là "Đậu đỏ", hàng đã nấu tạo sau cũng theo tên mới |
| `t_90_lich_nhac.sql` | 0190: lịch nhắc chỉ chủ (mọi chi nhánh được nhắc) và admin đặt, sửa, ngừng; nhắc đúng thứ, đúng giờ, đúng người đã chấm công, một lần mỗi ngày; hạn chụp ảnh 08:00 |
| `t_91_chuyen_chi_phi.sql` | 0191: chuyển khoản chi sang bếp, sang chi nhánh khác; két đã trả giữ nguyên hoặc đổi theo lựa chọn; hàng đi cùng tiền, thiếu thì tồn âm; nhân viên và chủ một nơi bị chặn; gửi lại không trùng; sửa, hủy khoản đã chuyển đúng két |
| `t_92_tat_lnb_phieu_huy.sql` | 0192: Mầm Lành Nhẹ Bụng ngừng bán, tắt mọi menu; phiếu hủy có cột giữ số cũ |
| `t_87_cham_ra_khong_anh.sql` | 0187: "Ảnh khi chấm công cuối ngày" chỉ admin đổi được (0 là không chụp); chủ cơ sở, nhân viên bị chặn; chủ vẫn sửa mốc giờ khác |
| `t_86_gop_mon_dong_gia.sql` | 0185: Mầm Sáng Trí Tuệ gộp vào Mầm Lành Trí Tuệ, món không gộp vào chính nó; giá, công thức đã đóng vẫn dùng được ở ngày bán cuối; Lãi gộp theo món vẫn có chi phí một chai cho món đã đóng (hook `after_0185.sql` mở lại cho kiểm thử cũ) |
| `t_89_dau_ngay_chi_tiet_uoc_luong.sql` | 0186: Ghi đầu ngày lưu các dòng tạo ra số ước lượng két (`cash_opens.expected_detail`); không gửi hoặc sai dạng thì để trống |
| `t_82_xem_lai_tem_anh.sql` | 0178: xem lại Dán tem, Chụp ảnh theo ngày: mới nhất trên, bỏ lần đã hoàn tác, ảnh đã gỡ không tính, có ca hay không, từ 10/12, nhân viên không xem cơ sở khác, bếp rỗng |
| `t_79_ty_le_gia_von.sql` | 0174: giá vốn món = gam sẵn dùng × giá gốc ÷ tỷ lệ; đồ đã nấu trong kho giá khô ÷ tỷ lệ; bán thanh long trừ gam ÷ 0,65, đồ đã nấu trừ đúng gam công thức; admin sửa tỷ lệ hàng tươi |
| `t_80_me_den_17k.sql` | 0176: Mè đen 17.000 đ, 30 g mè đen từ 14/12; ngày trước giữ 15.000 đ, 28 g |
| `t_77_kiem_tien_luc_dem.sql` | 0171: kết quả két theo lúc đếm; bán mới, đánh dấu tiền mặt, hủy đơn sau khi đếm liệt kê riêng; bàn giao tính cả phần đó; Cần xử lý có việc tiền sau khi đếm chưa đếm tới khi bàn giao |
| `t_78_sua_lich_su_tien_mat.sql` | 0173: chủ, admin sửa, hủy lần giao tiền (kể cả đã nhận), chủ giao, két đầu ngày; bản mới giữ giờ gốc, người gốc; số đã sửa thay vào kết quả lúc đếm, không hiện ở sau khi đếm; Cần xử lý "két lệch đổi sau khi sửa" tới khi chủ ghi lý do; nhân viên, người ngoài bị chặn; báo người ghi gốc |
| `t_54_sua_phieu_nhap.sql` | Sửa phiếu nhập: chỉ chủ cơ sở, phải có lý do, phiếu cũ thành đã hủy, kho và chi phí theo số mới, không sửa phiếu đã hủy |
| `t_73_lich_su_sua_ban_ghi.sql` | Lịch sử bản ghi (0164): chỉ chủ xem; sửa dán tem = bản đảo + bản mới cùng ngày, báo người ghi; ảnh quầy, bảng hiệu không gỡ, chỉ thay bằng ảnh mới (việc chụp vẫn xong); ảnh card gỡ được; danh sách đủ loại, đúng trạng thái |
| `t_67_buffet_nhom.sql` | Nhóm Buffet: 4 loại phổ thông mới hiện trong Buffet; chỉ admin gắn, bỏ nhóm ở Thiết lập; giá trị lạ, vật tư bị từ chối; ghi lịch sử; Buffet trả cờ hạt để xếp hạt trước (0152) |
| `t_70_sua_le_ton.sql` | Sữa lẻ tồn sang ngày mai: không trừ kho, phải ghi lại ở Sữa lẻ hôm nay, giữ ngày xay; tồn tối đa 2 ngày, ngày thứ ba chỉ đổ thêm hoặc hủy (0156) |
| `t_71_can_xu_ly_tien.sql` | 0157: Cần xử lý có tiền chờ chủ nhận (chỉ chủ), tiền chủ giao chờ xác nhận (trừ người lập), hết khi đã nhận |
| `t_72_hoi_dung_co_so.sql` | 0160, 0161: hỏi chủ "Bạn đang làm cho <cơ sở>?" khi chi nhánh có nhân viên; nhân viên, người ngoài, chi nhánh không có nhân viên, cờ tắt thì không hỏi; trả nơi đang chấm công |
| `t_73_bao_cao_khong_chot.sql` | 0162: đơn đánh dấu tiền mặt sau lúc ghi cuối ngày thì lệch két tính lại; số chụp giữ nguyên; Cần xử lý ghi "két lệch đổi sau lúc đếm"; Tổng quan chuỗi dùng lệch tính lại; người ngoài không xem được; 0163: khoản chi của chủ (không chấm công) vẫn tính vào chi trong ca; 0165 (t_62): ngày trước 10/12 giữ cách cũ |
| `t_69_ban_giao_tien.sql` | Bàn giao tiền: chủ giữ = đưa − đưa lại; giữa ca trừ khi kiểm tiền; đưa nhiều hơn két vẫn ghi, hiện ở Cần xử lý của chủ và nhân viên, hủy thì hết; bật lại bước cân (0155) |
| `t_68_nhan_vien_sua_cua_minh.sql` | Nhân viên hủy hàng hỏng ở màn riêng; hoàn tác phiếu hủy, sửa, hủy chi phí của mình trong 7 ngày; khoản chi mua nguyên liệu hủy luôn phiếu nhập kèm; khoản, phiếu của người khác vẫn bị chặn (0153) |
| `t_55_sua_phieu_tu_chi_phi.sql` | Phiếu ghi từ Chi phí sửa được, đổi sang đồ đã nấu: kho đúng, còn một khoản chi, giữ loại chi, theo số tiền mới; đồ đã nấu có giá vào Nguyên liệu chính |
| `t_64_che_bien.sql` | Chế biến 4 bước: bước cuối từng loại, bắp luộc ra sơ chế rồi tách hạt, mẻ ngâm gắn kế hoạch, sửa một mẻ trong một lần, chốt thì khóa, mở lại khi chưa có phiếu giao |
| `t_65_kiem_tien_mat.sql` | Kiểm tiền chỉ tiền mặt: lệch quá 1.000 đ mà không có lý do thì chặn; lệch 500 đ bỏ qua, thông báo ok, không vào Cần xử lý; chuyển khoản không tính vào két |
| `t_66_chu_giao_tien.sql` | Chủ giao tiền mặt: nhân viên không lập phiếu; nhận đủ, nhận thiếu phải có lý do, không nhận hai lần; hủy phiếu chờ; tách phần trong két đầu ca và trong ca; két khớp khi cộng chủ giao trong ca; Cần xử lý báo nhận thiếu |
| `t_56_ke_hoach_tuoi_sua_xoa.sql` | Kế hoạch có nguyên liệu tươi (mặc định giao, bỏ chọn thì không), không tính Đá; sửa kế hoạch giữ mẻ nấu; xóa phải có lý do, chặn khi còn phiếu giao, lịch sử bỏ kế hoạch đã xóa; chốt kế hoạch mới thì mẻ nấu của kế hoạch đã xóa gắn sang (0133) |
| `t_57_dan_tem_hop_chi_nhanh.sql` | Dán tem: chặn số âm và số 0, gửi lại không trùng, không trừ kho, so với số ly, chai đã bán, hoàn tác có lý do và một lần; hộp theo chi nhánh: chủ bếp đặt hộp cho chi nhánh của bếp, nhân viên chi nhánh khác không thấy, nhân viên không sửa, sửa hộp giữ chi nhánh (0135) |
| `t_58_ngam_kho_4_loai.sql` | Kho 4 loại: mặt hàng đã ngâm, đã nấu, cấp đông theo loại khô; mẻ ngâm hai lần, chỉ loại cần ngâm, chỉ ở bếp, hoàn tác có lý do; mẻ nấu loại cần ngâm lấy từ đã ngâm, loại khác từ khô, hoàn tác trả đúng kho; nhập thẳng đã ngâm hiện riêng ở kho theo loại; hủy đã ngâm trừ đúng kho, tiền theo giá khô; kế hoạch có gợi ý bán, vật tư, chốt có vật tư (0136) |
| `t_59_gio_mo_cham_ra_cuoi_ngay.sql` | Chấm ra chưa tới giờ mở thì bị chặn; ghi cuối ngày hôm nay chưa tới giờ mở thì bị chặn; app nhận giờ mở (0137). `after_0137.sql` đặt giờ mở 00:00 cho kiểm thử khác không phụ thuộc giờ chạy |
| `t_60_nuoc_duong_dem_chai.sql` | Bước cân cuối ngày không còn nước đường; app cũ vẫn gửi thì bỏ qua (0138, 0193) |
| `t_93_nau_kiem_nuoc_duong.sql` | Nấu nước đường: kế hoạch không đụng kho, lần đầu lấy mốc, lệch trên 10% không chặn mà vào Cần xử lý và Hao hụt, sổ không đủ thì không tính lệch, hoàn tác từ lần mới nhất, bếp tính theo lượng đã giao, bước cân bỏ 4 loại (0193) |
| `t_95_khong_tu_tra_bep.sql` | 0195: ghi cuối ngày không tự lập phiếu trả hàng quá hạn, hàng ở lại chi nhánh đúng số cân; vẫn lập phiếu gửi về bếp bằng tay được |
| `t_96_gio_dong.sql` | 0196: đơn bán sau giờ đong không tính vào lệch, trừ khỏi số vừa đong; đơn trước giờ đong ghi hoặc hủy muộn chỉ sửa lệch ngày đó; sửa báo cáo ra cùng một tồn; app cũ không gửi giờ thì tính như trước |
| `t_202_an_phieu_tra_cu.sql` | 0202: phiếu chuyển kho ẩn không hiện ở danh sách, lịch sử; mở thẳng vẫn xem được; kho không đổi |
| `t_204_quy_chu_co_so.sql` | 0204: quỹ chủ cơ sở: ba nguồn tiền, bàn giao, chuyển khoản, nộp rút, kiểm lệch, ghi bù, sửa khoản cũ sau lần kiểm không trừ hai lần, sửa lần kiểm, phân quyền, cờ tắt thì như cũ |
| `t_203_vi_sao_lech.sql` | 0203: vì sao lệch, các dòng cộng lại ra đúng Lẽ ra còn, đơn sau giờ cân ở phần mang sang, nhân viên không xem |
| `t_101_bu_tien_thieu.sql` | 0201: nhân viên bù tiền thiếu: số đếm giữ nguyên, tiền bù ghi riêng; bù đủ không bắt lý do, không vào Cần xử lý; bù một phần thì phần còn thiếu phải có lý do; chặn bù quá số thiếu; bàn giao tính cả tiền bù |
| `t_205_bu_tien_ban_giao.sql` | 0205: bù tiền lúc bàn giao, trước và sau khi ghi cuối ngày: chặn bù quá số thiếu; thiếu thêm mà không bù phải có lý do và vào Cần xử lý; bù nhiều lần; hủy lần giao thì khoản bù hủy theo; ghi lại cuối ngày không đòi bù lần nữa; app cũ gửi `give_vnd` như trước |
| `t_206_chi_sau_khi_dem.sql` | 0206: khoản chi, nhập hàng từ két ghi sau khi đếm: chủ phải chọn Trước hay Sau, nhân viên luôn là Sau (0212); Trước thì vào kết quả lúc đếm, không trừ két lần nữa; thành thừa chỉ cảnh báo; bù dư thì tự lấy lại hoặc chủ trả từ quỹ; cờ tắt thì như cũ |
| `t_212_chu_doi_truoc_khi_kiem.sql` | 0212: chủ đổi đơn, sửa đơn, hủy đơn, lần giao chủ, lần chủ giao ghi sau lúc kiểm thành trước khi kiểm và đổi lại; nhân viên bị chặn, quá 7 ngày bị chặn; bù dư tự lấy lại; dấu đi theo khi sửa đơn |
| `t_61_xem_nhu_nguoi_khac.sql` | Chỉ tài khoản trong `view_as_admins` xem như người khác được, admin khác và nhân viên bị chặn, mỗi lần xem ghi `view_as_logs` (0139) |
| `t_62_chi_trong_ca.sql` | Chi trong ca chỉ tính khoản chi người chấm công ghi hôm đó, chụp vào `day_ends.shift_expense_vnd`, két khớp khi đã trừ (0141); 0168: khoản ghi sau lúc chấm ra không tính |
| `t_63_phieu_dat_lai_ton.sql` | Phiếu đặt lại tồn (`stock_counts.kind = reset`) vẫn chỉnh sổ nhưng không vào lệch kho, hao hụt; kiểm kho thật vẫn vào (0142) |
| `t_64_doi_chieu_ghi_lai.sql` | Ghi lại báo cáo cuối ngày đã lưu: màn Đối chiếu không trừ chai hủy hai lần (0148) |
| `t_81_nguon_tien_chi_phi.sql` | 0177: cờ tắt thì như cũ; chủ mặc định Không lấy từ két, nhân viên Tiền két; chỉ khoản Tiền két trừ két, không xét giờ chấm ra; khoản cũ theo cách cũ; sửa không gửi nguồn thì giữ nguồn cũ; phiếu nhập mang nguồn sang khoản chi |
| `t_235_tui_theo_don.sql` | 0235: số túi 1 ly, 2 ly, giữ nhiệt của đơn: tự tính, tự chọn, chặn, sửa, đổi ngày, đánh dấu Tặng, hủy, giá vốn khớp ở các báo cáo, đơn trước 0235, nhân viên không thấy tiền túi |

Các file phụ:

- `00_shim.sql`: giả lập phần Supabase có sẵn mà Postgres trần không có (vai trò `anon`/`authenticated`, `auth.uid()`, `cron`, `net`, `vault`).
- `01_helpers.sql`: hàm trợ giúp trong schema `t` (`t.login`, `t.eq`, `t.throws`, `t.fixture`…).
- `after_0018.sql`: tạo tài khoản admin và cơ sở Phan Văn Hớn, là hai thứ ở production được tạo qua app trước khi các migration nhập dữ liệu chạy. File `after_<số>.sql` được chạy ngay sau migration có số đó.

### Chạy trên máy

Cần `psql` và một máy chủ Postgres (bản 16 trở lên) mà tài khoản có quyền tạo database:

```bash
PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=... npm run test:db
```

Script tạo database `baba_test` (xóa nếu đã có), không đụng database nào khác.

### Thêm một kiểm thử

1. Tạo `tests/db/t_NN_ten.sql`, bọc trong `begin; … rollback;` để không để lại dữ liệu.
2. Gọi `t.fixture()` để có 2 cơ sở, 1 chủ, 1 nhân viên, 1 người ngoài.
3. Đóng vai bằng `perform t.login(<uid>)`. Muốn kiểm RLS khi đọc bảng thì thêm `set local role authenticated;`.
4. Khẳng định bằng `t.eq(thực tế, mong đợi, 'mô tả')`, `t.ok(điều kiện, 'mô tả')`, `t.throws('câu SQL', 'mô tả', 'chữ phải có trong lỗi')`.

Quy ước: mỗi migration đổi hành vi một hàm `fn_*` thì thêm hoặc sửa kiểm thử tương ứng trong cùng PR.

## 2. App (`src/lib/__tests__`)

Unit test bằng Vitest cho các hàm tính toán thuần (giảm giá, kỳ báo cáo, bàn giao tiền, giờ công, báo cáo cuối ngày). Chạy: `npm test`.

Con số trong `discount.test.ts` trùng với `t_01_ghi_don.sql` để phép tính ở app và ở máy chủ không lệch nhau.

## Giới hạn

- Không kiểm giao diện (bấm nút, bố cục màn hình).
- Không kiểm Edge Function (`send-push`, `tro-ly`).
- Database kiểm thử là Postgres trần có giả lập, không phải Supabase thật. Cấu trúc đã được đối chiếu khớp với production ngày 17/11/2026 (cột, ràng buộc, index, policy, trigger, hàm).
- Dữ liệu danh mục trong database kiểm thử là dữ liệu do migration tạo; những gì sửa qua màn Quản trị trên production thì không có ở đây.
