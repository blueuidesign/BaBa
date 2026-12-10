"""Sinh artboard chờ duyệt KH01–KH10 (Tùng 10/12/2026 09:38–09:47): kế hoạch giao mặc định theo chi nhánh, vật tư trong kế hoạch,
kho 4 loại Khô · Đã ngâm · Đã nấu · Cấp đông, mẻ ngâm, mẻ nấu lấy từ đã ngâm, nhập thẳng từng loại, màn Kho theo loại.
Dùng chung các hàm vẽ của design_xb_gen.py (phần trước `boards = {}`)."""
import json, os, sys

src = open(os.path.join(os.path.dirname(__file__), 'design_xb_gen.py'), encoding='utf-8').read()
exec(src[:src.index('boards = {}')])  # page, header, card, row, step, seg, btn, inp, note, tag, G, e…

boards = {}
ORANGE = '#9a5b00'


def box(v, w='flex: 1;', ph=False):
    c = 'color: #888;' if ph else ''
    return f'<div style="{w}border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 9px 11px;background: #fff;{c}">{v}</div>'


def hint(t):
    return f'<small style="display: block;color: #777;font-size: 11px;line-height: 14px;">{t}</small>'


def stepper(v):
    return (f'<span style="display: flex;align-items: center;gap: 6px;flex: none;"><span style="width: 30px;height: 30px;border: 1.5px solid #ccc;border-radius: 9px;display: flex;align-items: center;justify-content: center;">−</span>'
            f'<b style="min-width: 24px;text-align: center;">{v}</b><span style="width: 30px;height: 30px;border: 1.5px solid {G};color: {G};border-radius: 9px;display: flex;align-items: center;justify-content: center;">+</span></span>')


def prod(name, v, h, last=False):
    bd = '' if last else 'border-bottom: 1px solid #f0f0f0;'
    return f'<div style="display: flex;align-items: center;gap: 8px;padding: 7px 0;{bd}"><div style="flex: 1;min-width: 0;"><b style="display: block;">{name}</b>{hint(h)}</div>{stepper(v)}</div>'


def bar3(have, need, more):
    """Thanh có sẵn / cần thêm: phần xanh là kho có sẵn, phần cam là cần thêm."""
    tot = max(need, 1)
    a = min(have, need) / tot * 100
    return (f'<div style="display: flex;height: 8px;border-radius: 4px;overflow: hidden;background: #eee;margin: 6px 0 4px;">'
            f'<span style="width: {a:.0f}%;background: {G};"></span><span style="width: {100 - a:.0f}%;background: #f1c27d;"></span></div>')


# KH01 Kế hoạch bước 1: mặc định theo chi nhánh
boards['KH01'] = ('Kế hoạch giao bước 1: mỗi chi nhánh đặt số ngày và số chai mỗi món mỗi ngày, bấm Áp dụng cho mọi món, rồi sửa từng món; gợi ý nhỏ bán TB/ngày và còn lại',
 header('Kế hoạch giao', 'Bếp chính 01 · nấu 10/12', back=True, right=f'<span style="font-size: 12.5px;font-weight: 700;color: {G};">Lịch sử</span>') +
 '<div style="display: flex;gap: 6px;padding: 10px 12px 0;"><span style="flex: 1;height: 4px;border-radius: 2px;background: ' + G + ';"></span><span style="flex: 1;height: 4px;border-radius: 2px;background: #ddd;"></span></div>' +
 f'<div style="display: flex;gap: 6px;padding: 10px 12px 0;"><span style="padding: 6px 12px;border-radius: 999px;background: {G};color: #fff;font-weight: 600;font-size: 12.5px;">Gò Dầu · 10 món</span><span style="padding: 6px 12px;border-radius: 999px;border: 1px solid #ddd;background: #fff;font-weight: 600;font-size: 12.5px;">Phan Văn Hớn · 13 món</span></div>' +
 f'<div style="margin: 10px 12px 0;background: #fff;border-radius: 12px;padding: 7px 10px;outline: 2px dashed #e08a1e;outline-offset: 1px;">'
 f'<div style="display: flex;align-items: center;gap: 6px;font-size: 12px;"><span style="color: #555;">Mặc định</span>'
 f'<span style="width: 34px;text-align: center;border: 1.5px solid #d6d6d6;border-radius: 8px;padding: 3px 0;">3</span><span style="color: #555;">ngày ×</span>'
 f'<span style="width: 34px;text-align: center;border: 1.5px solid #d6d6d6;border-radius: 8px;padding: 3px 0;">3</span><span style="color: #555;">chai/món</span>'
 f'<span style="margin-left: auto;border: 1.5px solid {G};color: {G};border-radius: 8px;padding: 3px 8px;font-weight: 700;">Áp dụng</span></div>'
 '<small style="display: block;color: #888;font-size: 10.5px;line-height: 13px;margin-top: 3px;">Gò Dầu · = 9 chai mỗi món; áp dụng xong vẫn sửa từng món.</small></div>' +
 card(prod('Mầm Đỏ Hồng Hào', 9, 'TB 7 ngày: 2,4 chai · 0,6 ly/ngày · còn 3 chai') +
      prod('Mầm Đen Thanh Mát', 12, f'TB 7 ngày: 3,9 chai · 1,1 ly/ngày · còn 1 chai · <span style="color: {ORANGE};">đã sửa</span>') +
      prod('Mầm Vàng Thơm Ngon', 9, 'TB 7 ngày: 1,7 chai · 0,3 ly/ngày · còn 0 chai') +
      prod('Mầm Lành Gạo Lứt', 6, f'TB 7 ngày: 0,9 chai · 0 ly/ngày · còn 2 chai · <span style="color: {ORANGE};">đã sửa</span>', last=True) +
      note('Gợi ý nhỏ: trung bình 7 ngày qua mỗi ngày bán bao nhiêu chai, bao nhiêu ly; còn lại là chai tồn ở lần ghi cuối ngày gần nhất.'), 'Số chai từng món', mark=True) +
 btn('Tính lượng cần nấu'), None)

# KH02 Kế hoạch bước 2: vật tư gửi kèm
boards['KH02'] = ('Kế hoạch giao bước 2: Vật tư gửi kèm từng chi nhánh, bếp gõ tay; mỗi dòng ghi chi nhánh còn bao nhiêu, bếp còn bao nhiêu. Chốt thì vào phiếu giao ở Chia hàng',
 header('Cần giao và cần nấu', 'Kế hoạch 11–13/12 · 210 chai', back=True) +
 seg(['Gò Dầu', 'Phan Văn Hớn'], 0) +
 card(row('Chai 330 ml + nắp', box('60', 'width: 70px;text-align: right;'), small='Gò Dầu còn 24 · bếp còn 400') +
      row('Ly giấy 360 ml', box('20', 'width: 70px;text-align: right;'), small='Gò Dầu còn 35 · bếp còn 250') +
      row('Nắp ly', box('0', 'width: 70px;text-align: right;', ph=True), small='Gò Dầu còn 40 · bếp còn 300') +
      row('Tem dán ly', box('100', 'width: 70px;text-align: right;'), small='Gò Dầu còn 12 · bếp còn 900') +
      row('Card xanh – Mầm Đỏ', box('0', 'width: 70px;text-align: right;', ph=True), small='Gò Dầu còn 80 · bếp còn 500') +
      f'<div style="margin-top: 6px;color: {G};font-weight: 700;font-size: 12.5px;">Xem thêm 14 loại vật tư ›</div>', 'Vật tư gửi kèm · Gò Dầu', mark=True) +
 card(note('Để trống là không gửi. Số vật tư nằm trong kế hoạch, sang Chia hàng thì điền sẵn vào phiếu giao, bếp sửa được trước khi gửi. Kho bếp trừ lúc lập phiếu, không trừ lúc chốt kế hoạch.', '#444')) +
 '<div style="display: flex;gap: 8px;margin: 10px 12px 0;"><span style="flex: 1;text-align: center;border: 1.5px solid ' + G + ';color: ' + G + ';border-radius: 12px;padding: 12px 0;font-weight: 700;">Sửa số chai</span><span style="flex: 1;text-align: center;background: ' + G + ';color: #fff;border-radius: 12px;padding: 12px 0;font-weight: 700;">Chốt, bắt đầu nấu</span></div>', None)

# KH03 Kế hoạch bước 2: đã ngâm và khô cần lấy
boards['KH03'] = ('Kế hoạch giao bước 2: loại cần ngâm tính đã ngâm cần lấy (kho có sẵn bao nhiêu, cần ngâm thêm bao nhiêu); loại không ngâm tính khô cần lấy',
 header('Cần giao và cần nấu', 'Kế hoạch 11–13/12 · 210 chai', back=True) +
 card(row('Đậu đỏ', '<span style="font-weight: 400;">cần nấu</span> 1.800 g', small='Đã ngâm cần lấy 1.500 g · kho đã ngâm có 900 g') +
      bar3(900, 1500, 600) + hint(f'<b style="color: {ORANGE};">Cần ngâm thêm 600 g đã ngâm</b> ≈ 300 g khô (tỷ lệ ngâm 2,0) · kho khô có 4.200 g') +
      row('Hạt điều', '<span style="font-weight: 400;">cần nấu</span> 1.100 g', small='Đã ngâm cần lấy 1.000 g · kho đã ngâm có 1.250 g') +
      bar3(1250, 1000, 0) + hint(f'<b style="color: {G};">Đủ, không cần ngâm thêm</b> · dư 250 g') +
      row('Bắp Mỹ hạt', '<span style="font-weight: 400;">cần nấu</span> 700 g', small='Không ngâm · khô cần lấy 700 g · kho khô có 2.000 g', last=True),
      'Hạt cần lấy', mark=True) +
 card(note('Cần nấu = cần giao − đồ đã nấu bếp có. Loại cần ngâm: đã ngâm cần lấy = cần nấu ÷ tỷ lệ nấu; trừ phần đã ngâm kho có sẵn ra cần ngâm thêm; khô cần ngâm = cần ngâm thêm ÷ tỷ lệ ngâm. Tỷ lệ sửa ở Thiết lập.', '#444')), None)

# KH04 Mẻ ngâm
boards['KH04'] = ('Mẻ ngâm (mới): mỗi loại cần ngâm thấy kho có sẵn, cần thêm bao nhiêu; app điền sẵn số khô cần ngâm, sửa được, ngâm dư được. Ghi hai lần: cân khô trước, cân đã ngâm sau',
 header('Mẻ ngâm', 'Bếp chính 01 · Thứ Năm 10/12', back=True, right=f'<span style="font-size: 12.5px;font-weight: 700;color: {G};">Lịch sử</span>') +
 card(f'<div style="display: flex;justify-content: space-between;align-items: baseline;"><b>Đậu đỏ</b>{tag("Chưa ngâm", "muted")}</div>' +
      bar3(900, 1500, 600) +
      row('Kế hoạch cần đã ngâm', '1.500 g') + row('Kho đã ngâm có sẵn', '900 g', color=G) + row('Cần ngâm thêm', '600 g', color=ORANGE, small='≈ 300 g khô theo tỷ lệ ngâm 2,0 · kho khô có 4.200 g') +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 1;"><b style="display: block;font-size: 12px;margin-bottom: 4px;">Khô lấy ra (g)</b>' + box('400') + '</div>'
      '<div style="flex: 1;"><b style="display: block;font-size: 12px;margin-bottom: 4px;">Ngâm xong cân (g)</b>' + box('Cân sau', ph=True) + '</div></div>' +
      hint(f'<span style="color: {ORANGE};">Ngâm dư 100 g khô so với cần</span> · để trống ô ngâm xong thì lưu là đang ngâm'), mark=True) +
 card(f'<div style="display: flex;justify-content: space-between;align-items: baseline;"><b>Hạt điều</b>{tag("Đủ", "ok")}</div>' +
      bar3(1250, 1000, 0) + row('Kế hoạch cần đã ngâm', '1.000 g') + row('Kho đã ngâm có sẵn', '1.250 g', color=G, last=True) +
      hint('Không cần ngâm thêm. Muốn ngâm dư thì bấm Ngâm thêm.') + f'<div style="margin-top: 6px;color: {G};font-weight: 700;font-size: 12.5px;">+ Ngâm thêm</div>') +
 card(f'<div style="display: flex;justify-content: space-between;align-items: baseline;"><b>Hạnh nhân</b>{tag("Đang ngâm", "info")}</div>' +
      row('Khô lấy ra lúc 07:10', '500 g') + '<div style="margin-top: 6px;"><b style="display: block;font-size: 12px;margin-bottom: 4px;">Ngâm xong cân (g)</b>' + box('Nhập số cân', ph=True) + '</div>') +
 btn('Lưu'), None)

# KH05 Mẻ nấu lấy từ đã ngâm
boards['KH05'] = ('Mẻ nấu (sửa): loại cần ngâm lấy từ kho đã ngâm; thấy kho có bao nhiêu, cần lấy bao nhiêu; lấy dư được. Loại không ngâm lấy từ khô như cũ',
 header('Mẻ nấu', 'Bếp chính 01 · Thứ Năm 10/12', back=True, right=f'<span style="font-size: 12.5px;font-weight: 700;color: {G};">Lịch sử</span>') +
 card(f'<div style="display: flex;justify-content: space-between;align-items: baseline;"><b>Đậu đỏ</b>{tag("Chưa nấu", "muted")}</div>' +
      row('Cần đã nấu', '1.800 g') + row('Đã ngâm cần lấy', '1.500 g', small='÷ tỷ lệ nấu 1,2') + row('Kho đã ngâm có', '1.520 g', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 1;"><b style="display: block;font-size: 12px;margin-bottom: 4px;">Đã ngâm lấy ra (g)</b>' + box('1.520') + '</div>'
      '<div style="flex: 1;"><b style="display: block;font-size: 12px;margin-bottom: 4px;">Nấu xong cân (g)</b>' + box('Cân sau', ph=True) + '</div></div>' +
      hint(f'<span style="color: {ORANGE};">Lấy dư 20 g so với cần</span> · lấy hơn kho đã ngâm có thì sổ đã ngâm âm, app nhắc ghi mẻ ngâm'), mark=True) +
 card(f'<div style="display: flex;justify-content: space-between;align-items: baseline;"><b>Bắp Mỹ hạt</b>{tag("Chưa nấu", "muted")}</div>' +
      row('Cần đã nấu', '700 g') + row('Kho khô có', '2.000 g', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 1;"><b style="display: block;font-size: 12px;margin-bottom: 4px;">Khô lấy ra (g)</b>' + box('700') + '</div>'
      '<div style="flex: 1;"><b style="display: block;font-size: 12px;margin-bottom: 4px;">Nấu xong cân (g)</b>' + box('Cân sau', ph=True) + '</div></div>' + hint('Không cần ngâm: lấy từ kho khô.')) +
 btn('Lưu'), None)

# KH06 Nhập hàng 4 loại
boards['KH06'] = ('Nhập hàng: bắt buộc chọn nhập vào kho Khô · Đã ngâm · Đã nấu · Cấp đông, mặc định Khô, in đỏ cho chú ý. Mở từ tab nào của Kho thì chọn sẵn loại đó',
 header('Nhập hàng', 'Bếp chính 01', back=True, right=f'<span style="font-size: 12.5px;font-weight: 700;color: {G};">Phiếu đã nhập ›</span>') +
 card('<div style="display: flex;gap: 3px;background: #fbe4e1;border-radius: 11px;padding: 3px;border: 1.5px solid #b3261e;">' +
      ''.join(f'<span style="flex: 1;text-align: center;padding: 7px 0;border-radius: 9px;font-size: 12px;font-weight: 700;{"background: #b3261e;color: #fff;" if i == 0 else "color: #b3261e;"}">{t}</span>' for i, t in enumerate(['Khô', 'Đã ngâm', 'Đã nấu', 'Cấp đông'])) + '</div>' +
      note('<b style="color: #b3261e;">Đang nhập vào kho KHÔ.</b> Bắt buộc chọn loại; mặc định Khô. Đã ngâm, Đã nấu, Cấp đông hiếm dùng (đưa hàng có sẵn vào kho), lưu phải xác nhận và hiện riêng ở Tổng quan.', '#b3261e'),
      '<span style="color: #b3261e;">Nhập vào kho loại nào?</span>', mark=True) +
 card(row('Đậu đỏ', '▾', color=G) + '<div style="display: flex;gap: 8px;margin-top: 6px;">' + box('1.200 <span style="color: #888;">g</span>') + box('0 đ', ph=True) + '</div>' +
      row('Hạt điều', '▾', color=G) + '<div style="display: flex;gap: 8px;margin-top: 6px;">' + box('800 <span style="color: #888;">g</span>') + box('0 đ', ph=True) + '</div>' +
      note('Danh sách là các loại hạt, đậu. Chọn Đã nấu thì có thêm ô Ngày nấu (hạn bán = ngày nấu + số ngày bán ở Thiết lập).')) +
 btn('Thêm vào kho'), None)

# KH07 Kho theo loại
boards['KH07'] = ('Kho theo loại (mở từ Trang chủ bếp; cùng nội dung với tab Tổng quan ở Tồn kho, KH10): mỗi nguyên liệu một dòng, 4 cột Khô · Đã ngâm · Đã nấu · Cấp đông; dưới là phần nhập thẳng hàng trung gian 30 ngày',
 header('Kho theo loại', 'Bếp chính 01 · lúc 09:50', back=True) +
 card('<table style="width: 100%;border-collapse: collapse;font-size: 12px;">'
      '<thead><tr style="color: #666;"><th style="text-align: left;font-weight: 600;padding: 4px 0;">Gam</th><th style="text-align: right;font-weight: 600;">Khô</th><th style="text-align: right;font-weight: 600;">Đã ngâm</th><th style="text-align: right;font-weight: 600;">Đã nấu</th><th style="text-align: right;font-weight: 600;">Cấp đông</th></tr></thead><tbody>' +
      ''.join(f'<tr style="border-top: 1px solid #f0f0f0;"><td style="padding: 7px 0;">{n}</td>' + ''.join(f'<td style="text-align: right;font-variant-numeric: tabular-nums;{"color: #aaa;" if v == "–" else ""}">{v}</td>' for v in vals) + '</tr>'
              for n, vals in [('Đậu đỏ', ['4.200', '900', '1.300', '450']), ('Hạt điều', ['2.800', '1.250', '600', '–']), ('Hạnh nhân', ['1.500', '500', '380', '200']),
                              ('Đậu đen', ['3.100', '0', '720', '–']), ('Gạo lứt', ['5.000', '–', '300', '–']), ('Óc chó', ['900', '120', '0', '–']),
                              ('Bắp Mỹ hạt', ['2.000', '<small>không ngâm</small>', '450', '–'])]) +
      '</tbody></table>' + note('Bấm một dòng để mở Thẻ kho của loại đó. Số âm tô đỏ: lấy nhiều hơn sổ đang có.'), mark=True) +
 card(row('Đã ngâm', '2.000 g', small='Đậu đỏ 1.200 · Hạt điều 800') + row('Đã nấu', '550 g', small='Hạnh nhân 550') + row('Cấp đông', '0 g', last=True) +
      note('Bình thường chỉ nhập hàng khô rồi ngâm, nấu. Số ở đây là hàng trung gian nhập thẳng, để chú ý.', ORANGE), 'Nhập thẳng hàng trung gian · 30 ngày', mark=True), None)

# KH08 Trang chủ bếp
boards['KH08'] = ('Trang chủ bếp: Việc của bếp có bước Ngâm hạt trước Nấu; thẻ Kho theo loại mở màn KH07',
 header('Bếp chính 01', 'Thứ Năm 10/12', right=BELL) +
 card(step(1, 'Lên kế hoạch giao', 'Đã chốt 08:40 · 210 chai', 'done') + step(2, 'Ngâm hạt', 'Đậu đỏ cần ngâm thêm 600 g · 4 loại đủ', 'now', btn='Ghi mẻ ngâm') +
      step(3, 'Nấu, ghi mẻ nấu', '0/7 loại xong', 'todo') + step(4, 'Chia hàng, lập phiếu giao', 'Sau khi nấu xong', 'todo') + step(5, 'Nhận hàng trả về', 'Không có phiếu trả về', 'dim', last=True), 'Việc của bếp', mark=True) +
 card(row('Đậu đỏ', '4.200 · 900 · 1.300 · 450', bold=False) + row('Hạt điều', '2.800 · 1.250 · 600 · –', bold=False) + row('Hạnh nhân', '1.500 · 500 · 380 · 200', bold=False, last=True) +
      note('Khô · Đã ngâm · Đã nấu · Cấp đông (gam).'), 'Kho theo loại', link='Xem tất cả ›', mark=True), 'Trang chủ')

# KH09 Thiết lập: cần ngâm, tỷ lệ ngâm
boards['KH09'] = ('Thiết lập (admin): loại nào cần ngâm, tỷ lệ ngâm (gam đã ngâm từ 1 g khô); loại cần ngâm thì tỷ lệ nấu tính từ đã ngâm, loại khác tính từ khô',
 header('Thiết lập', 'Bếp chính 01', back=True) +
 card(row('Đậu đỏ', 'Cần ngâm ›', small='Ngâm 1,0 · nấu 1,0 (từ đã ngâm)') + row('Hạt điều', 'Cần ngâm ›', small='Ngâm 1,0 · nấu 1,0 (từ đã ngâm)') +
      row('Hạnh nhân', 'Cần ngâm ›', small='Ngâm 1,0 · nấu 1,0 (từ đã ngâm)') + row('Đậu đen', 'Cần ngâm ›', small='Ngâm 1,0 · nấu 1,0 (từ đã ngâm)') +
      row('Gạo lứt', 'Cần ngâm ›', small='Ngâm 1,0 · nấu 1,0 (từ đã ngâm)') + row('Óc chó', 'Cần ngâm ›', small='Ngâm 1,0 · nấu 1,0 (từ đã ngâm)') +
      row('Bắp Mỹ hạt', 'Không ngâm ›', small='Nấu 1,0 (từ khô)', last=True) +
      note('Tỷ lệ ngâm và tỷ lệ nấu tạm 1,0, Tùng báo số thật sau. Mẻ ngâm, Mẻ nấu hiện tỷ lệ thật từ số cân. Chỉ admin sửa.'), 'Ngâm và nấu từng loại hạt', mark=True), None)

# KH10 Kho bếp: tab Tổng quan, Khô, Đã ngâm…; nút Nhập hàng ở mỗi tab
def kho_tabs(on):
    return ('<div style="display: flex;gap: 2px;background: #e9e9e9;border-radius: 11px;padding: 3px;margin: 10px 12px 0;">' +
            ''.join(f'<span style="flex: 1;text-align: center;padding: 7px 0;border-radius: 9px;font-size: 10.5px;font-weight: 600;{"background: #fff;box-shadow: 0 1px 2px rgba(0,0,0,.12);" if i == on else "color: #555;"}">{t}</span>'
                    for i, t in enumerate(['Tổng quan', 'Khô', 'Đã ngâm', 'Đã nấu', 'Cấp đông', 'Vật tư'])) + '</div>')

def nhap_btn(t):
    return f'<div style="margin: 10px 12px 0;display: flex;gap: 8px;"><span style="flex: 1;text-align: center;font-weight: 700;border-radius: 12px;padding: 11px 0;border: 1.5px solid {G};color: {G};">+ {t}</span></div>'

boards['KH10'] = ('Tồn kho bếp, tab Tổng quan (mặc định): bảng 4 loại Khô · Đã ngâm · Đã nấu · Cấp đông, nhập thẳng hàng trung gian 30 ngày, nút Nhập hàng',
 header('Tồn kho', 'Bếp chính 01', back=False) + kho_tabs(0) + nhap_btn('Nhập hàng') +
 card('<table style="width: 100%;border-collapse: collapse;font-size: 12px;">'
      '<thead><tr style="color: #666;"><th style="text-align: left;font-weight: 600;padding: 4px 0;">Gam</th><th style="text-align: right;font-weight: 600;">Khô</th><th style="text-align: right;font-weight: 600;">Đã ngâm</th><th style="text-align: right;font-weight: 600;">Đã nấu</th><th style="text-align: right;font-weight: 600;">Cấp đông</th></tr></thead><tbody>' +
      ''.join(f'<tr style="border-top: 1px solid #f0f0f0;"><td style="padding: 7px 0;">{n}</td>' + ''.join(f'<td style="text-align: right;font-variant-numeric: tabular-nums;{"color: #aaa;" if v == "–" else ""}">{v}</td>' for v in vals) + '</tr>'
              for n, vals in [('Đậu đỏ', ['4.200', '900', '1.300', '450']), ('Hạt điều', ['2.800', '1.250', '600', '–']), ('Hạnh nhân', ['1.500', '500', '380', '200']),
                              ('Đậu đen', ['3.100', '0', '720', '–']), ('Gạo lứt', ['5.000', '–', '300', '–'])]) + '</tbody></table>', mark=True) +
 card(row('Đã ngâm', '2.000 g', small='Đậu đỏ 1.200 · Hạt điều 800') + row('Đã nấu', '550 g', last=True) + note('Hàng trung gian nhập thẳng, để chú ý.', ORANGE), 'Nhập thẳng · 30 ngày'), 'Tài khoản')

boards['KH12'] = ('Tồn kho bếp, tab Đã ngâm: danh sách từng mặt hàng, nút Nhập hàng mở màn Nhập hàng chọn sẵn loại Đã ngâm. Tab Khô, Đã nấu, Cấp đông giống vậy',
 header('Tồn kho', 'Bếp chính 01', back=False) + kho_tabs(2) + nhap_btn('Nhập hàng đã ngâm') +
 card(row('Đậu đỏ (đã ngâm)', '900 g', small='Mẻ ngâm 10/12 · nhập thẳng 09/12 100 g') + row('Hạt điều (đã ngâm)', '1.250 g', small='Mẻ ngâm 09/12') +
      row('Hạnh nhân (đã ngâm)', '500 g', small='Đang ngâm 500 g khô', last=True), mark=True) +
 card(note('Đổi tên chữ "Gốc" thành "Khô" ở mọi màn: Tồn kho, Nhập hàng, Mẻ nấu, Kế hoạch, Hủy hàng hỏng, Kiểm kho, Báo cáo bếp.', '#444')), 'Tài khoản')

# KH11 Hủy hàng ở bếp
def dmg(name, have, qty, reason=None, last=False):
    bd = '' if last else 'border-bottom: 1px solid #f0f0f0;'
    chips = ''.join(f'<span style="padding: 4px 9px;border-radius: 999px;font-size: 11.5px;font-weight: 600;{"background: " + G + ";color: #fff;" if r == reason else "border: 1px solid #ddd;background: #fff;"}">{r}</span>' for r in ['Quá hạn', 'Hỏng', 'Đổ, rơi'])
    return (f'<div style="padding: 8px 0;{bd}"><div style="display: flex;align-items: center;gap: 8px;"><div style="flex: 1;min-width: 0;"><b style="display: block;">{name}</b>{hint("Bếp còn " + have)}</div>'
            + box(qty or 'Số g hủy', 'width: 96px;text-align: right;', ph=not qty) + '</div>'
            + (f'<div style="display: flex;gap: 6px;margin-top: 6px;">{chips}</div>' if qty else '') + '</div>')

boards['KH11'] = ('Hủy hàng ở bếp: tab Khô · Đã ngâm · Đã nấu · Cấp đông · Vật tư; lý do từng dòng, người hủy, người phụ trách, ngày hủy trong 7 ngày; trừ kho bếp, tiền theo giá chuẩn vào Hao hụt',
 header('Hủy hàng hỏng', 'Bếp chính 01', back=True, right=f'<span style="font-size: 12.5px;font-weight: 700;color: {G};">Phiếu đã hủy</span>') +
 '<div style="display: flex;gap: 3px;background: #e9e9e9;border-radius: 11px;padding: 3px;margin: 10px 12px 0;">' +
 ''.join(f'<span style="flex: 1;text-align: center;padding: 7px 0;border-radius: 9px;font-size: 11.5px;font-weight: 600;{"background: #fff;box-shadow: 0 1px 2px rgba(0,0,0,.12);" if i == 1 else "color: #555;"}">{t}</span>' for i, t in enumerate(['Khô', 'Đã ngâm · 1', 'Đã nấu', 'Cấp đông', 'Vật tư'])) + '</div>' +
 card(dmg('Đậu đỏ (đã ngâm)', '900 g', '150', 'Hỏng') + dmg('Hạt điều (đã ngâm)', '1.250 g', '') + dmg('Hạnh nhân (đã ngâm)', '500 g', '', last=True), mark=True) +
 card(row('Ngày hủy', '10/12 ▾', bold=False) + row('Người hủy', 'Khánh Hà ▾', bold=False) + row('Người phụ trách', 'Khánh Hà ▾', bold=False) + row('Tiền ước tính', '6.300 đ', last=True) +
      note('Đã ngâm, đã nấu, cấp đông tính tiền theo giá chuẩn hàng khô, tạm 1:1. Giống màn Hủy hàng hỏng của chi nhánh, thêm tab Đã ngâm và Cấp đông.')) +
 btn('Ghi phiếu hủy'), None)

os.makedirs(OUT, exist_ok=True)
for code, (title, body, *nav) in boards.items():
    n = nav[0] if nav else None
    with open(os.path.join(OUT, f'{code}.dc.html'), 'w', encoding='utf-8') as f:
        f.write(page(code, title, body, nav=n))
json.dump({k: v[0] for k, v in boards.items()}, open(os.path.join(OUT, 'titles.json'), 'w'), ensure_ascii=False)
print(len(boards))
