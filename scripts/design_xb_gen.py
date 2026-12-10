"""Sinh artboard vẽ bù 09/12 (XB01–XB13) cho canvas thiết kế Kho BaBa. Mỗi màn 390×844, cùng kiểu với CN, BK."""
import html, json, os, sys

OUT = sys.argv[1]
G = '#296241'
FONT = "font-family: 'Be Vietnam Pro','Segoe UI',sans-serif;"
e = html.escape

def page(code, title, body, nav='Trang chủ', header=None):
    hd = header or ''
    navs = ''.join(f'<span style="color: {G};font-weight: 700;">{n}</span>' if n == nav else f'<span>{n}</span>'
                   for n in ['Trang chủ', 'Bán', 'Báo cáo', 'Chi phí', 'Tài khoản'])
    navbar = '' if nav is None else f'<div style="position: absolute;bottom: 0;left: 0;right: 0;background: #fff;border-top: 1px solid #e6e6e6;display: flex;justify-content: space-around;padding: 14px 0 16px;font-size: 11px;color: #777;">{navs}</div>'
    return f'''<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>{e(code)} · {e(title)}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&amp;display=swap" rel="stylesheet">
<style>
body{{margin:0}}
a{{color:{G}}}a:hover{{color:#1f4a32}}
</style>
</helmet>
<div style="{FONT}color: #1c1c1c;width: 390px;height: 844px;box-sizing: border-box;background: #F7F7F7;font-size: 13.5px;line-height: 19px;position: relative;overflow: hidden;padding-bottom: 84px;">{hd}{body}{navbar}</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":390,"height":844}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''

BACK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1c1c1c" stroke-width="2" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>'
BELL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1c1c1c" stroke-width="1.8" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>'

def header(title, sub='', back=False, right=''):
    b = f'<span style="display: flex;margin-left: -4px;">{BACK}</span>' if back else ''
    s = f'<small style="color: #666;font-size: 12px;display: block;line-height: 16px;">{sub}</small>' if sub else ''
    return f'<div style="background: #fff;padding: 12px 14px;border-bottom: 1px solid #e6e6e6;display: flex;align-items: center;gap: 8px;">{b}<div style="flex: 1;min-width: 0;"><b style="font-size: 17px;display: block;line-height: 22px;">{title}</b>{s}</div>{right}</div>'

def card(inner, h3=None, link=None, mark=False):
    hh = ''
    if h3:
        l = f'<a style="font-size: 12px;color: {G};font-weight: 700;white-space: nowrap;">{link}</a>' if link else ''
        hh = f'<h3 style="margin: 0 0 6px;font-size: 14px;line-height: 19px;display: flex;justify-content: space-between;align-items: baseline;gap: 8px;">{h3}{l}</h3>'
    o = 'outline: 2px dashed #e08a1e;outline-offset: 1px;' if mark else ''
    return f'<div style="background: #fff;margin: 10px 12px 0;border-radius: 16px;padding: 11px 13px;{o}">{hh}{inner}</div>'

def row(k, v, bold=True, color=None, last=False, small=None):
    c = f'color: {color};' if color else ''
    vv = f'<b style="white-space: nowrap;font-variant-numeric: tabular-nums;{c}">{v}</b>' if bold else f'<span style="white-space: nowrap;{c}">{v}</span>'
    sm = f'<small style="display: block;color: #666;font-size: 11.5px;line-height: 15px;">{small}</small>' if small else ''
    bd = '' if last else 'border-bottom: 1px solid #f0f0f0;'
    return f'<div style="display: flex;justify-content: space-between;align-items: flex-start;gap: 8px;padding: 6px 0;{bd}"><span style="min-width: 0;">{k}{sm}</span>{vv}</div>'

def step(n, title, sub, state='todo', btn=None, right=None, last=False):
    if state == 'done':
        dot = f'<span style="width: 24px;height: 24px;border-radius: 12px;flex: none;display: flex;align-items: center;justify-content: center;font-size: 12px;font-weight: 700;color: #fff;background: {G};">✓</span>'
    elif state == 'now':
        dot = f'<span style="width: 24px;height: 24px;border-radius: 12px;border: 2px solid {G};box-sizing: border-box;flex: none;display: flex;align-items: center;justify-content: center;font-size: 12px;font-weight: 700;color: {G};background: #fff;">{n}</span>'
    elif state == 'optional':
        dot = '<span style="width: 24px;height: 24px;border-radius: 12px;border: 2px dashed #bbb;box-sizing: border-box;flex: none;"></span>'
    else:
        dot = f'<span style="width: 24px;height: 24px;border-radius: 12px;border: 2px solid #cfcfcf;box-sizing: border-box;flex: none;display: flex;align-items: center;justify-content: center;font-size: 12px;font-weight: 700;color: #777;background: #fff;">{n}</span>'
    b = f'<span style="background: {G};color: #fff;font-weight: 700;border-radius: 10px;padding: 6px 12px;font-size: 12.5px;flex: none;">{btn}</span>' if btn else ''
    r = f'<span style="font-size: 12px;color: #555;white-space: nowrap;flex: none;">{right} <b style="color: {G};">›</b></span>' if right else ''
    bd = '' if last else 'border-bottom: 1px solid #f0f0f0;'
    op = 'opacity: .55;' if state == 'dim' else ''
    return f'<div style="display: flex;gap: 10px;padding: 7px 0;align-items: center;{bd}{op}">{dot}<div style="flex: 1;min-width: 0;"><b style="display: block;">{title}</b><small style="display: block;color: #666;font-size: 11.5px;line-height: 15px;">{sub}</small></div>{b}{r}</div>'

def chips(items, on=0):
    out = ''.join(f'<span style="flex: none;padding: 6px 12px;border-radius: 999px;font-size: 12.5px;font-weight: 600;{"background: " + G + ";color: #fff;" if i == on else "background: #fff;color: #1c1c1c;border: 1px solid #ddd;"}">{t}</span>' for i, t in enumerate(items))
    return f'<div style="display: flex;gap: 6px;overflow: hidden;padding: 10px 12px 0;">{out}</div>'

def seg(items, on=0):
    out = ''.join(f'<span style="flex: 1;text-align: center;padding: 7px 0;border-radius: 9px;font-size: 12.5px;font-weight: 600;{"background: #fff;box-shadow: 0 1px 2px rgba(0,0,0,.12);" if i == on else "color: #555;"}">{t}</span>' for i, t in enumerate(items))
    return f'<div style="display: flex;gap: 4px;background: #e9e9e9;border-radius: 11px;padding: 3px;margin: 10px 12px 0;">{out}</div>'

def btn(t, secondary=False, margin='10px 12px 0'):
    st = f'background: #fff;color: {G};border: 1.5px solid {G};' if secondary else f'background: {G};color: #fff;'
    return f'<div style="margin: {margin};"><span style="display: block;text-align: center;font-weight: 700;border-radius: 12px;padding: 13px 0;{st}">{t}</span></div>'

def inp(label, value='', ph='', note=None, err=False):
    v = f'<span>{value}</span>' if value else f'<span style="color: #888;">{ph}</span>'
    bc = '#c0392b' if err else '#d6d6d6'
    n = f'<small style="display: block;color: {"#c0392b" if err else "#666"};font-size: 11.5px;line-height: 15px;margin-top: 4px;">{note}</small>' if note else ''
    return f'<div style="margin-top: 8px;"><b style="display: block;font-size: 12.5px;margin-bottom: 4px;">{label}</b><div style="border: 1.5px solid {bc};border-radius: 10px;padding: 11px 12px;background: #fff;">{v}</div>{n}</div>'

def note(t, color='#666'):
    return f'<small style="display: block;color: {color};font-size: 11.5px;line-height: 16px;margin-top: 6px;">{t}</small>'

def photo(label, done, time=''):
    box = (f'<div style="height: 74px;border-radius: 10px;background: #dfe9e2;display: flex;align-items: center;justify-content: center;color: {G};font-size: 12px;font-weight: 600;">Ảnh đã chụp {time}</div>'
           if done else '<div style="height: 74px;border-radius: 10px;border: 1.5px dashed #bbb;display: flex;align-items: center;justify-content: center;color: #777;font-size: 12px;">Chưa chụp</div>')
    b = (f'<div style="display: flex;gap: 8px;margin-top: 6px;"><span style="flex: 1;text-align: center;font-size: 12.5px;font-weight: 700;border-radius: 10px;padding: 6px 0;color: {G};border: 1.5px solid {G};">Chọn ảnh có sẵn</span>'
         f'<span style="flex: 1;text-align: center;font-size: 12.5px;font-weight: 700;border-radius: 10px;padding: 6px 0;{"color: " + G + ";border: 1.5px solid " + G + ";" if done else "background: " + G + ";color: #fff;"}">{"Chụp lại" if done else "Chụp ảnh"}</span></div>')
    return f'<div style="padding: 8px 0;border-bottom: 1px solid #f0f0f0;"><b style="display: block;margin-bottom: 6px;">{label}</b>{box}{b}</div>'

def tag(t, kind='ok'):
    c = {'ok': ('#e3f1e8', G), 'warn': ('#fdf0dc', '#9a5b00'), 'danger': ('#fbe4e1', '#b3261e'), 'info': ('#e4edf8', '#2b5b94'), 'muted': ('#eee', '#555')}[kind]
    return f'<span style="display: inline-block;font-size: 11.5px;font-weight: 700;padding: 2px 8px;border-radius: 999px;background: {c[0]};color: {c[1]};white-space: nowrap;">{t}</span>'

boards = {}

# XB01 Trang chủ nhân viên chi nhánh
boards['XB01'] = ('Trang chủ nhân viên: thẻ Hôm nay theo thứ tự, Đã bán mở Hóa đơn', header('Gò Dầu', 'Thứ Tư 09/12 · Lan', right=BELL) +
 card(step(1, 'Ghi đầu ngày', 'Chấm công 05:52 · tiền đầu ngày đã ghi', 'done') +
      step(2, 'Chụp ảnh cơ sở', 'Đã đủ 3 ảnh', 'done') +
      step(3, 'Bán', 'Đến 11:00', 'now', btn='Ghi đơn') +
      step('', 'Nấu nước đường', 'Không bắt buộc. Lúc vắng khách thì nấu, gõ số ml nấu ra', 'optional', right='còn 850 ml') +
      step(4, 'Chấm công cuối ngày', 'Trước 11:30. Sau đó hoặc không chấm ra thì chờ chủ duyệt mới tính công') +
      step(5, 'Ghi cuối ngày', 'Trước 14:00. Chưa ghi thì ngày mai chưa chấm công được') +
      step(6, 'Báo cáo cuối ngày', 'Có sau khi ghi cuối ngày', last=True), 'Hôm nay', mark=True) +
 card(f'<div style="display: flex;justify-content: space-between;align-items: center;"><span style="font-size: 12px;color: #666;">Đã bán hôm nay<b style="display: block;font-size: 22px;color: #1c1c1c;line-height: 28px;margin-top: 2px;">14 chai · 236.000 đ</b>Bấm để xem Hóa đơn</span><b style="color: {G};font-size: 20px;">›</b></div>', mark=True) +
 card(row('Két lệch hôm qua', tag('Thiếu 20.000', 'danger')) + row('Chấm vào trễ 06:18', tag('Có lý do', 'warn'), last=True), 'Cần xử lý', 'Xem hết ›'),
 'Trang chủ')

# XB02 Chụp ảnh cơ sở
boards['XB02'] = ('Chụp ảnh cơ sở: 3 ảnh, 07:00–07:15', header('Chụp ảnh cơ sở', 'Gò Dầu · Thứ Tư 09/12', back=True) +
 card(f'<div style="display: flex;justify-content: space-between;align-items: center;"><b>Đã chụp 2/3 ảnh</b>{tag("07:00–07:15", "info")}</div>' +
      note('Chụp lúc nào cũng được tính. Sau 07:15 chưa đủ 3 ảnh thì app báo chủ và hiện ở Cần xử lý.')) +
 card(photo('Quầy', True, '07:03') + photo('Bảng hiệu', True, '07:04') +
      photo('Card xanh và card trắng (chung một ảnh)', False)) +
 btn('Xong, về Trang chủ', secondary=True), None)

# XB03 Nấu nước đường
boards['XB03'] = ('Nấu nước đường: gõ ml nấu ra, trừ nguyên liệu theo công thức', header('Nấu nước đường', 'Gò Dầu', back=True) +
 card(row('Đường thốt nốt', '800 g') + row('Hoa nhài', '5 g') + row('Ra', '1.250 ml', last=True), 'Công thức một mẻ') +
 card(inp('Số ml syrup nấu ra', '1000') +
      note('App trừ 640 g đường thốt nốt, 4 g hoa nhài (tỷ lệ theo ml) và cộng 1.000 ml syrup vào kho.') +
      row('Syrup đang có', '850 ml', last=True)) +
 btn('Lưu mẻ nước đường') +
 card(row('08:40 · Lan', '+1.250 ml', small='Trừ 800 g thốt nốt, 5 g hoa nhài') +
      f'<span style="font-size: 12.5px;color: {G};font-weight: 600;">Hoàn tác</span>', 'Mẻ gần đây'), None)

# XB04 Kế hoạch giao bước 2: nước đường
boards['XB04'] = ('Kế hoạch giao bước 2: phần Nước đường, dòng Cách tính', header('Kế hoạch giao', 'Bếp chính 01 · bước 2/2', back=True) +
 card(row('Đậu đen', '1.530 g', small='Gò Dầu 765 · Phan Văn Hớn 765') + row('Hạt điều', '2.106 g', small='Hạt gốc cần lấy 2.106 g (tỷ lệ 1)') +
      row('Mè đen', '1.080 g', last=True), 'Cần nấu') +
 card(f'<div style="display: flex;justify-content: space-between;align-items: center;"><span>Vì sao ra các số này?</span><b style="color: {G};">Cách tính ›</b></div>', mark=True) +
 card(f'<small style="display: block;color: #666;font-size: 11.5px;">Gợi ý = số ly × ml syrup mỗi ly − chi nhánh còn</small>' +
      f'<div style="padding: 8px 0;border-bottom: 1px solid #f0f0f0;"><b>Gò Dầu</b><div style="display: flex;gap: 4px;background: #e9e9e9;border-radius: 10px;padding: 3px;margin-top: 6px;"><span style="flex: 1;text-align: center;padding: 6px 0;font-size: 12px;color: #555;">Giao nguyên liệu</span><span style="flex: 1;text-align: center;padding: 6px 0;font-size: 12px;font-weight: 700;background: #fff;border-radius: 8px;">Giao syrup đã nấu</span></div>' + inp('Ml syrup giao', '3.200', note='Gợi ý 3.200 ml') + '</div>' +
      f'<div style="padding: 8px 0;"><b>Phan Văn Hớn</b><div style="display: flex;gap: 4px;background: #e9e9e9;border-radius: 10px;padding: 3px;margin-top: 6px;"><span style="flex: 1;text-align: center;padding: 6px 0;font-size: 12px;font-weight: 700;background: #fff;border-radius: 8px;">Giao nguyên liệu</span><span style="flex: 1;text-align: center;padding: 6px 0;font-size: 12px;color: #555;">Giao syrup đã nấu</span></div>' + note('Giao 2.048 g đường thốt nốt, 13 g hoa nhài để chi nhánh tự nấu.') + '</div>', 'Nước đường', mark=True) +
 btn('Chốt, bắt đầu nấu · 162 ly'), None)

# XB05 Cách tính
boards['XB05'] = ('Cách tính: dựng lại từng phép tính của bước 2', header('Cách tính', 'Số ly × công thức, trừ phần đã có', back=True) +
 card(note('Mỗi số ở bước 2 tính theo 4 bước. Ví dụ Đậu đen.', '#444') +
      row('1. Số ly', '9 ly Đậu đen × 2 chi nhánh', bold=False) +
      row('2. Công thức một ly', '50 g đậu đen đã nấu', bold=False) +
      row('3. Cần giao', '9 × 50 = 450 g mỗi chi nhánh', small='Gò Dầu còn 0 g trên sổ (sổ âm coi như 0)') +
      row('4. Cần nấu', '900 − bếp có sẵn 0 = 900 g', small='Hạt gốc cần lấy = 900 ÷ tỷ lệ 1 = 900 g', last=True), 'Đậu đen') +
 card(row('Hạt điều', 'Mầm Đen 20 g, Mầm Lành 13 g…', bold=False, small='Cộng mọi món có hạt điều theo số ly từng món') +
      row('Bột Matcha', 'Không nấu, chuyển kho', bold=False, last=True), 'Các loại khác') +
 card(note('Công thức lấy theo phiên bản đang áp dụng hôm nay. Tỷ lệ nấu sửa ở Thiết lập (chỉ admin).', '#444')), None)

# XB06 Thiết lập: bếp của chi nhánh, tỷ lệ nấu
boards['XB06'] = ('Thiết lập: chi nhánh thuộc bếp nào, tỷ lệ nấu từng loại hạt', header('Bếp và chi nhánh', 'Thiết lập', back=True) +
 card(row('Gò Dầu', 'Bếp chính 01 ▾', color=G, small='Dùng bếp') + row('Phan Văn Hớn', 'Bếp chính 01 ▾', color=G, small='Dùng bếp') +
      row('Quầy Hồng Gai', 'Bếp test ▾', color=G, small='Dùng bếp') + row('Test - Hạ Long', 'Bếp test ▾', color=G, small='Dùng bếp', last=True) +
      note('Chỉ admin bật, tắt dùng bếp và chọn bếp cấp hàng.'), 'Chi nhánh dùng bếp', mark=True) +
 card(row('Đậu đen', '1,00') + row('Đậu đỏ', '1,00') + row('Gạo lứt', '1,00') + row('Hạt điều', '1,00', last=True) +
      note('Gam đã nấu ra từ 1 g hạt gốc. Mẻ nấu điền sẵn số theo tỷ lệ này. Chỉ admin sửa.'), 'Tỷ lệ nấu dùng để tính', mark=True) +
 card(row('Ngày bán đồ nấu', '2 ngày') + row('Lương giờ', '30.000 đ') + row('Tiền trừ chấm muộn', '30.000 đ', last=True), 'Số đã chốt'), None)

# XB07 Bảng công: chờ duyệt, tiền trừ, lương
boards['XB07'] = ('Bảng công: ngày chờ duyệt, tiền trừ, lương tạm tính', header('Bảng công', 'Gò Dầu · Tháng 12/2026', back=True) +
 card(row('Giờ công', '41 giờ 30') + row('Tiền trừ', '− 30.000', color='#b3261e') + row('Lương tạm tính', '1.215.000 đ', small='Giờ công × 30.000 − tiền trừ. Chưa có thưởng, tạm ứng, nghỉ.', last=True), 'Lan') +
 card(f'<div style="display: flex;justify-content: space-between;"><b>Thứ Ba 08/12 · Lan</b>{tag("Chờ duyệt", "warn")}</div>' +
      note('Chờ duyệt vì chấm vào sau 07:00 (07:12). Duyệt thì tính 06:00 – 11:00; không duyệt thì không tính công.') +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><span style="flex: 1;text-align: center;font-weight: 700;border-radius: 10px;padding: 9px 0;color: ' + G + ';border: 1.5px solid ' + G + ';">Duyệt, trừ 30.000</span><span style="flex: 1;text-align: center;font-weight: 700;border-radius: 10px;padding: 9px 0;background: ' + G + ';color: #fff;">Duyệt đủ công</span></div>', mark=True) +
 card(row('Thứ Tư 09/12', '5 giờ', small='Vào 05:52 · ra 11:08') + row('Thứ Hai 07/12', '5 giờ', small='Vào 06:18, trễ · trừ 30.000 · lý do: kẹt xe') +
      row('Chủ Nhật 06/12', '4 giờ 20', small='Ra 10:20, về sớm', last=True), 'Từng ngày') +
 btn('Xuất file CSV', secondary=True), None)

# XB08 Ghi đầu ngày 2 bước
boards['XB08'] = ('Ghi đầu ngày còn 2 bước: chấm công, tiền trong két', header('Ghi đầu ngày', 'Gò Dầu · bước 1/2', back=True) +
 seg(['1. Chấm công', '2. Tiền trong két']) +
 card(f'<b style="display: block;font-size: 28px;line-height: 34px;">06:18</b>' + note('Giờ lấy theo máy chủ.') +
      inp('Lý do chấm muộn', ph='Bắt buộc khi chấm sau 06:10', err=True, note='Chấm 06:10–07:00: công vẫn tính từ 06:00, trừ 30.000 và phải ghi lý do.'), 'Chấm công', mark=True) +
 card(row('05:45 – 06:10', 'Công từ 06:00', bold=False) + row('06:10 – 07:00', 'Từ 06:00, trừ 30.000', bold=False) +
      row('Trước 05:45 hoặc sau 07:00', 'Chờ chủ duyệt', bold=False, last=True), 'Cách tính công') +
 btn('Chấm công, sang bước 2') +
 card(note('Ảnh cơ sở nay là bước riêng: Chụp ảnh cơ sở, 07:00–07:15.', '#444')), None)

# XB09 Ghi cuối ngày bước Kiểm tiền
boards['XB09'] = ('Ghi cuối ngày, Kiểm tiền: bắt buộc tiền mặt, Tổng tiền trong hộp đứng trước', header('Ghi cuối ngày', 'Gò Dầu · bước 4/5 Kiểm tiền', back=True) +
 card('<div style="display: flex;gap: 4px;background: #e9e9e9;border-radius: 10px;padding: 3px;"><span style="flex: 1;text-align: center;padding: 7px 0;font-size: 12.5px;font-weight: 700;background: #fff;border-radius: 8px;">Tổng tiền trong hộp</span><span style="flex: 1;text-align: center;padding: 7px 0;font-size: 12.5px;color: #555;">Số tiền thu được</span></div>' +
      inp('Tổng tiền mặt trong hộp', ph='Ví dụ 436.000', err=True, note='Chưa sang bước tiếp: cần ghi số tiền mặt. Đếm tiền trong hộp rồi gõ số.') +
      row('Tiền đầu ngày', '200.000') + row('Doanh thu tiền mặt', '236.000') + row('Chi từ két', '0', last=True), 'Tiền mặt', mark=True) +
 btn('Tiếp theo'), None)

# XB10 Báo cáo cuối ngày: Chi trong ngày, toast
boards['XB10'] = ('Báo cáo cuối ngày: phần Chi trong ngày, toast Đã sao chép nội dung', header('Báo cáo cuối ngày', 'Gò Dầu · 09/12', back=True) +
 card(row('Doanh thu', '236.000') + row('Tiền mặt', '180.000') + row('Chuyển khoản', '56.000', last=True), 'Bán') +
 card(row('Đá', '20.000') + row('Gửi xe', '5.000') + row('Cộng', '25.000', last=True), 'Chi trong ngày', mark=True) +
 card(row('Chai tồn', '1 chai') + row('Chai hủy', '0') + row('Két còn', '411.000', last=True), 'Cuối ngày') +
 '<div style="margin: 14px 12px 0;background: #1c1c1c;color: #fff;border-radius: 12px;padding: 11px 14px;font-size: 13px;font-weight: 600;outline: 2px dashed #e08a1e;outline-offset: 2px;">Đã sao chép nội dung</div>' +
 btn('Sao chép'), None)

# XB11 Trang chủ bếp
boards['XB11'] = ('Trang chủ bếp: Việc của bếp theo thứ tự, Cần xử lý cả cụm', header('Bếp chính 01', 'Thứ Tư 09/12 · Hà', right=BELL) +
 card(step(1, 'Lên kế hoạch giao', 'Đã chốt 162 ly lúc 15:20', 'done') +
      step(2, 'Nấu, ghi mẻ nấu', 'Xong 3/5 loại · 1 đang nấu', 'now', btn='Mẻ nấu') +
      step(3, 'Chia hàng, lập phiếu giao', 'Cho 2 chi nhánh theo kế hoạch') +
      step(4, 'Chi nhánh đã ghi cuối ngày', 'Gò Dầu ✓ · Phan Văn Hớn chưa') +
      step(5, 'Nhận hàng trả về', 'Không có phiếu trả về', 'dim', last=True), 'Việc của bếp', mark=True) +
 card(row('Phan Văn Hớn · két lệch', tag('Thiếu 20.000', 'danger')) + row('Gò Dầu · chấm vào trễ', tag('06:18', 'warn')) +
      row('Cấp đông quá 30 ngày', tag('Đậu đỏ 400 g', 'warn'), last=True), 'Cần xử lý', 'Xem hết ›', mark=True) +
 card(f'<div style="display: flex;justify-content: space-between;align-items: center;"><span>Nấu nước đường<small style="display: block;color: #666;font-size: 11.5px;">Syrup bếp còn 1.250 ml</small></span><b style="color: {G};">›</b></div>'), 'Trang chủ')

# XB12 Cần xử lý của nhân viên
boards['XB12'] = ('Cần xử lý của nhân viên: thấy danh sách, không mở chi tiết, không Cả chuỗi', header('Cần xử lý', 'Gò Dầu', back=True) +
 chips(['Tất cả 3', 'Két lệch 1', 'Chấm trễ 1', 'Ảnh 1']) +
 card(row('Két lệch hôm qua', tag('Thiếu 20.000', 'danger'), small='08/12 · Lan') +
      row('Chấm vào trễ', tag('06:18', 'warn'), small='09/12 · Lan · lý do: kẹt xe') +
      row('Chụp ảnh muộn', tag('07:22', 'warn'), small='09/12', last=True), mark=True) +
 card(note('Nhân viên xem được danh sách của cơ sở mình. Chủ cơ sở mới mở chi tiết và xem Cả chuỗi.', '#444')), 'Trang chủ')

# XB13 Chọn bếp: chọn chi nhánh, Lãi lỗ từng cơ sở, Tài khoản theo cơ sở
boards['XB13'] = ('Chọn bếp: hàng chọn chi nhánh ở báo cáo, Lãi lỗ từng cơ sở, không còn nút chỉ admin', header('Hao hụt', 'Cụm Bếp chính 01 · Tháng 12', back=True) +
 chips(['Cả cụm', 'Gò Dầu', 'Phan Văn Hớn'], 0) +
 card(row('Tặng', '48.000') + row('Hủy', '126.000') + row('Chênh lệch khi cân', '32.000', last=True), 'Hao hụt theo loại', mark=True) +
 card(note('Hàng chọn này có ở Cần xử lý, Đối chiếu kho, Hạn dùng, Hao hụt, Giá trị hàng tồn, Tiền mặt khi đang chọn bếp hoặc Cả chuỗi. Chọn một chi nhánh thì màn chỉ hiện chi nhánh đó, cơ sở đang chọn giữ nguyên.', '#444')) +
 card(row('Gò Dầu', '+ 2,1 tr', color=G, small='Tháng 10 · 11 · 12') + row('Phan Văn Hớn', '+ 0,8 tr', color=G) + row('Cộng các cơ sở', '+ 2,9 tr', last=True) +
      note('Mở từ tab Báo cáo khi chọn bếp hoặc Cả chuỗi. Thay nút Báo cáo tất cả cơ sở chỉ admin thấy.'), 'Lãi lỗ từng cơ sở', 'Mở ›', mark=True), 'Báo cáo')

# XB14 Kiểm kho: đối chiếu chai cuối tháng
boards['XB14'] = ('Kiểm kho cuối tháng: đối chiếu chai bằng ba phần đếm', header('Kiểm kho', 'Gò Dầu · 31/12', back=True) +
 seg(['Vật tư', 'Bột, syrup', 'Tất cả']) +
 card('<div style="display: flex;justify-content: space-between;"><span>Chai 330 ml + nắp</span><small style="color: #666;font-size: 11.5px;">Lẽ ra còn 48 · <b style="color: #9a5b00;">lệch −3</b></small></div>' +
      note('Đối chiếu chai: đếm cả chai rỗng, chai còn sữa nguyên và chai đựng sữa dư, vì sổ chỉ trừ chai khi bán hoặc hủy.') +
      row('Chai rỗng', '40', small=None) + row('Chai còn sữa nguyên', '3') + row('Chai đựng sữa dư', '2') + row('Cộng', '45 cái', last=True), mark=True) +
 card(row('Tem dán ly', '1.120 cái', bold=False, small='Lẽ ra còn 1.130') + row('Dây gai buộc card', 'Số đếm', bold=False, color='#888', last=True)) +
 btn('Xem lệch'), None)

def two(a, b, on=None, danger=False):
    def one(t, i):
        if on == i:
            bg = '#c0392b' if (danger and i == 1) else G
            return f'<span style="flex: 1;text-align: center;font-weight: 700;font-size: 12.5px;border-radius: 10px;padding: 8px 0;background: {bg};color: #fff;">{t}</span>'
        col = '#b3261e' if (danger and i == 1) else G
        return f'<span style="flex: 1;text-align: center;font-weight: 700;font-size: 12.5px;border-radius: 10px;padding: 8px 0;color: {col};border: 1.5px solid {col};">{t}</span>'
    return f'<div style="display: flex;gap: 8px;margin-top: 6px;">{one(a, 0)}{one(b, 1)}</div>'

# XB15 Ghi cuối ngày bước 1: sữa lẻ hôm trước
boards['XB15'] = ('Ghi cuối ngày bước 1: sữa lẻ hôm trước, đổ thêm để bán hoặc hủy', header('CHAI HỦY', 'Ghi cuối ngày · bước 1/5 · 10/12', back=True) +
 card(row('Mầm Đỏ Hồng Hào', 'Hủy 1') + row('Các món khác', '0 chai', last=True), 'Chai hủy') +
 card('<div style="padding: 6px 0;border-bottom: 1px solid #f0f0f0;">' + row('Mầm Đỏ Hồng Hào', '120 ml', last=True) + two('Đã đổ thêm để bán', 'Hủy', on=0, danger=True) + '</div>' +
      '<div style="padding: 6px 0;">' + row('Mầm Sữa Matcha', '80 ml', last=True) + two('Đã đổ thêm để bán', 'Hủy', on=1, danger=True) + '</div>' +
      note('Ghi từng phần sữa lẻ còn từ hôm trước: đã đổ thêm cho đầy chai để bán, hay đã hủy. Hủy thì kho trừ nguyên liệu theo số ml (so với chai 330 ml). Chai đổ đầy bán ra thì app trừ như mọi chai.'), 'Sữa lẻ ngày 09/12', mark=True) +
 note('<span style="color: #b3261e;font-weight: 600;margin: 0 12px;display: block;">Chưa chọn hết thì chưa sang bước sau.</span>') +
 btn('Tiếp theo'), None)

# XB16 Ghi cuối ngày bước 2: sữa lẻ hôm nay
boards['XB16'] = ('Ghi cuối ngày bước 2: sữa lẻ hôm nay theo món, đếm bằng ml', header('CHAI TỒN', 'Ghi cuối ngày · bước 2/5 · 10/12', back=True) +
 card(row('Mầm Đen Khoẻ Mạnh', 'Tồn 1') + row('Các món khác', '0 chai', last=True), 'Chai tồn sang ngày mai') +
 card(note('Sữa đã xay còn lại không đủ một chai, cất tủ lạnh để mai dùng. Chỉ ghi lượng sữa (ml), cái chai đang đựng không cần ghi.') +
      row('Mầm Đỏ Hồng Hào', '150 ml · Bỏ') +
      '<div style="border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;margin-top: 8px;color: #888;">Chọn món có sữa lẻ ▾</div>' +
      '<div style="display: flex;gap: 6px;margin-top: 8px;">' + ''.join(f'<span style="padding: 5px 10px;border-radius: 999px;font-size: 12px;border: 1px solid #ddd;">{q}</span>' for q in [50, 100, 150, 200, 250]) + '</div>' +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;color: #888;">Số ml</div><span style="background: ' + G + ';color: #fff;font-weight: 700;border-radius: 10px;padding: 10px 16px;">Thêm</span></div>', 'Sữa lẻ hôm nay', mark=True) +
 btn('Tiếp theo'), None)

# XB17 Cần xử lý: Đã xem
boards['XB17'] = ('Cần xử lý: chủ bấm Đã xem, việc xuống nhóm Đã xem', header('Cần xử lý', 'Gò Dầu · 10/12', back=True) +
 chips(['Tất cả 2', 'Tiền 1', 'Kho 1']) +
 card('<div style="display: flex;gap: 8px;align-items: center;padding: 6px 0;border-bottom: 1px solid #f0f0f0;"><span style="flex: 1;">' + tag('Tiền', 'warn') + '<b style="display: block;margin-top: 4px;">Gò Dầu: két thiếu 20.000</b><small style="color: #666;font-size: 11.5px;">"thối nhầm 1 khách"</small></span><span style="flex: none;font-weight: 700;font-size: 12.5px;border-radius: 10px;padding: 7px 10px;color: ' + G + ';border: 1.5px solid ' + G + ';">Đã xem</span></div>' +
      '<div style="display: flex;gap: 8px;align-items: center;padding: 6px 0;"><span style="flex: 1;">' + tag('Kho', 'danger') + '<b style="display: block;margin-top: 4px;">Gò Dầu: bán khi chưa nhận hàng</b><small style="color: #666;font-size: 11.5px;">06:40 · Lan</small></span><span style="flex: none;font-weight: 700;font-size: 12.5px;border-radius: 10px;padding: 7px 10px;color: ' + G + ';border: 1.5px solid ' + G + ';">Đã xem</span></div>', mark=True) +
 card(f'<div style="display: flex;justify-content: space-between;"><b>Đã xem 1</b><span style="color: {G};font-weight: 600;">Thu gọn</span></div>' +
      '<div style="display: flex;gap: 8px;align-items: center;padding: 8px 0 0;opacity: .7;"><span style="flex: 1;">' + tag('Công', 'info') + '<b style="display: block;margin-top: 4px;">Gò Dầu: Lan chấm vào trễ 06:18</b><small style="color: #666;font-size: 11.5px;">"kẹt xe" · Hà đã xem</small></span><span style="flex: none;font-weight: 700;font-size: 12.5px;border-radius: 10px;padding: 7px 10px;color: ' + G + ';border: 1.5px solid ' + G + ';">Bỏ đã xem</span></div>', mark=True) +
 card(note('Việc đã xem không còn đếm ở Trang chủ. Nhân viên thấy danh sách nhưng không bấm Đã xem.', '#444')), None)

# XB18 Sổ sữa lẻ
boards['XB18'] = ('Sổ sữa lẻ: dư mới, đổ thêm, hủy theo ngày (ml)', header('Sổ sữa lẻ', 'Gò Dầu · 30 ngày gần nhất', back=True) +
 card(note('Ghi ở bước Chai tồn; hôm sau ghi đã đổ thêm để bán hay hủy ở bước Chai hủy. Phần hủy trừ nguyên liệu theo tỷ lệ với một chai 330 ml.', '#444')) +
 card('<div style="display: grid;grid-template-columns: 1.2fr 1fr 1fr 1fr;gap: 4px;font-size: 12.5px;"><b>Ngày</b><b style="text-align: right;">Dư mới</b><b style="text-align: right;">Đổ thêm</b><b style="text-align: right;">Hủy</b>' +
      ''.join(f'<span>{d}</span><span style="text-align: right;">{a}</span><span style="text-align: right;">{b}</span><span style="text-align: right;color: {"#b3261e" if c != "–" else "#1c1c1c"};">{c}</span>' for d, a, b, c in [('10/12 ▾', '150', '120', '80'), ('09/12', '200', '–', '–'), ('08/12', '–', '–', '–')]) +
      '<b>Cộng</b><b style="text-align: right;">350</b><b style="text-align: right;">120</b><b style="text-align: right;">80</b></div>', mark=True) +
 btn('Xem 90 ngày', secondary=True), None)

# XB19 Giao hàng: Chờ nhận đứng đầu, chọn sẵn
boards['XB19'] = ('Giao hàng: tab Chờ nhận đứng đầu và được chọn sẵn', header('Giao hàng', 'Gò Dầu', back=True) +
 chips(['Chờ nhận 1', 'Chờ chốt', 'Trả về 2', 'Tất cả'], 0) +
 card(row('Bếp chính 01', tag('Chờ nhận', 'info'), small='PG-0912-01 · 11 dòng · gửi 05:35', last=True), mark=True) +
 card(note('Mở màn Giao hàng là thấy ngay phiếu cần nhận. Tab Tất cả chuyển xuống cuối.', '#444')), None)

# XB20 Cần xử lý: lệch khi cân gom một tin
boards['XB20'] = ('Cần xử lý: nguyên liệu lệch quá mức khi cân gom thành một tin', header('Cần xử lý', 'Test - Hạ Long · 09/12', back=True) +
 chips(['Tất cả 3', 'Tiền 1', 'Kho 1', 'Công 1']) +
 card(row('Két thừa 10.000', tag('Tiền', 'warn'), small='mr.tungvx ghi cuối ngày') +
      row('10 nguyên liệu lệch quá mức khi cân', tag('Kho', 'danger'), small='Hạt điều thiếu 477 g, Đậu đỏ khô thiếu 240 g, Bắp Mỹ hạt thiếu 400 g, Đậu phộng thiếu 180 g… · 136.940 đ') +
      row('mr.tungvx chấm vào trễ 15:04', tag('Công', 'info'), small='Hạn chấm vào 06:10', last=True), mark=True) +
 card(note('Trước đây mỗi nguyên liệu lệch là một tin. Nay mỗi chi nhánh mỗi ngày một tin, bấm vào mở Đối chiếu kho ngày đó.', '#444')), None)

# XB21 Phiếu giao mới: Nguyên liệu tươi, Cấp đông
boards['XB21'] = ('Phiếu giao mới ở bếp: tab Nguyên liệu tươi (đồ đã nấu) và Cấp đông', header('Phiếu giao mới', 'Bếp chính 01', back=True) +
 card(row('Giao cho', 'Gò Dầu ▾', color=G, last=True)) +
 '<div style="display: flex;gap: 4px;flex-wrap: wrap;margin: 10px 12px 0;">' + ''.join(f'<span style="padding: 6px 10px;border-radius: 9px;font-size: 12px;font-weight: 600;{"background: #fff;box-shadow: 0 1px 2px rgba(0,0,0,.12);" if i == 1 else "background: #e9e9e9;color: #555;"}">{t}</span>' for i, t in enumerate(['Nguyên liệu tươi', 'Cấp đông · 1', 'Hạt gốc', 'Bột, syrup', 'Vật tư'])) + '</div>' +
 card(row('Đậu đen (cấp đông)', '400 g', small='Bếp còn 900 g') + row('Đậu đỏ khô (cấp đông)', 'Nhập số', bold=False, color='#888', small='Bếp còn 450 g', last=True), mark=True) +
 note('<span style="display: block;margin: 0 12px;">Lấy từ kho cấp đông của bếp. Chi nhánh nhận thì vào đồ đã nấu như thường, hạn bán là ngày nhận; hết hạn thì tự trả về bếp lúc ghi cuối ngày.</span>') +
 btn('Gửi cho chi nhánh'), None)

# XB22 Kho chi nhánh: Cấp đông, Rã đông
boards['XB22'] = ('Kho chi nhánh: mục Cấp đông, chỉ hiện khi chi nhánh còn đồ cấp đông (từ 0129 nhận về là đồ đã nấu)', header('Tồn kho', 'Gò Dầu', back=True) +
 card(note('Bếp giao đồ cấp đông thì chi nhánh giữ cấp đông. Rã đông phần định bán, app chuyển sang đồ đã nấu để màn Bán trừ. Hạn bán trong ngày.') +
      '<div style="display: flex;gap: 8px;align-items: center;padding: 8px 0;"><span style="flex: 1;">Đậu đen (cấp đông)<small style="display: block;color: #666;font-size: 11.5px;">Còn 400 g · hạn bán 10/12</small></span><span style="width: 70px;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 8px;text-align: right;color: #888;">400</span><span style="background: ' + G + ';color: #fff;font-weight: 700;border-radius: 10px;padding: 8px 12px;font-size: 12.5px;">Rã đông</span></div>', 'Cấp đông', mark=True) +
 chips(['Tất cả 52', 'Cần đặt 3', 'Nguyên liệu', 'Bao bì']) +
 card(row('Đậu đen (đã nấu)', '120 g') + row('Hạt điều (đã nấu)', '300 g', last=True)), 'Trang chủ')

# XB23 Nhập hàng: nhập theo gam, nút Phiếu đã nhập
boards['XB23'] = ('Nhập hàng: số lượng nhập theo gam (ml, cái), dòng phụ đổi ra kg và giá mỗi kg; góc phải mở Phiếu đã nhập', header('Nhập hàng', 'Gò Dầu', back=True) +
 card(row('Hạt điều', '▾', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">1.500 <span style="color: #888;">g</span></div><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">450.000 <span style="color: #888;">đ</span></div></div>' +
      '<small style="display: block;color: #666;font-size: 11.5px;margin-top: 6px;">= 1,5 kg · giá 300.000 đ/kg</small>', mark=True) +
 card(note('Trước đây hàng mua theo kg phải gõ kg. Nay mọi dòng gõ đúng đơn vị kho: gam, ml hoặc cái.', '#444')) +
 btn('Thêm vào kho'), None)

# XB24 Phiếu đã nhập: sửa, hủy
boards['XB24'] = ('Phiếu đã nhập theo tháng: chủ cơ sở Sửa phiếu hoặc Hủy phiếu, phải ghi lý do', header('Phiếu đã nhập', 'Gò Dầu', back=True) +
 chips(['‹', 'Tháng 12/2026', '›'], 1) +
 card(row('09/12 · Chợ Bà Chiểu', '450.000 đ', small='Hạt điều 1.500 g · Đậu phộng 2.000 g') +
      f'<div style="display: flex;gap: 14px;margin: 2px 0 8px;font-size: 12.5px;font-weight: 700;color: {G};"><span>Sửa phiếu</span><span>Hủy phiếu</span></div>' +
      row('08/12 · đã sửa', '120.000 đ', small='Bột Matcha 200 g') +
      f'<div style="display: flex;gap: 14px;margin: 2px 0 8px;font-size: 12.5px;font-weight: 700;color: {G};"><span>Sửa phiếu</span><span>Hủy phiếu</span></div>' +
      row('07/12', '80.000 đ', small='Đường phèn 1.000 g · Ghi từ màn Chi phí. Sửa ở đây thì khoản chi đổi theo, giữ loại chi cũ.') +
      f'<div style="display: flex;gap: 14px;margin: 2px 0 8px;font-size: 12.5px;font-weight: 700;color: {G};"><span>Sửa phiếu</span><span>Hủy phiếu</span></div>', mark=True) +
 card(note('Sửa phiếu mở lại màn Nhập hàng với số cũ. Lưu thì phiếu cũ hủy (kho, chi phí trừ lại) và ghi phiếu mới; lịch sử còn nguyên.', '#444')), None)

# XB25 Chi tiết kế hoạch
boards['XB25'] = ('Chi tiết kế hoạch đã chốt: số ly từng món, nấu theo kế hoạch, giao từng chi nhánh, phiếu giao', header('Chi tiết kế hoạch', 'Chốt 09/12 18:22 · Khánh Hà', back=True) +
 card(row('90 ly', tag('Đang chạy', 'info')) + row('Cần nấu', '4.824 g') + row('Đã nấu xong', '0 g', last=True)) +
 card(row('Gò Dầu', '48 ly') + row('Mầm Đỏ Hồng Hào', '9', bold=False) + row('Mầm Lành Gạo Lứt', '6', bold=False) + row('Phan Văn Hớn', '42 ly') + row('Mầm Đen Thanh Mát', '9', bold=False, last=True), 'Số ly từng món', mark=True) +
 card('<small style="display: block;color: #666;font-size: 11.5px;text-align: right;">Giao · Cần nấu · Đã nấu</small>' + row('Đậu đỏ khô', '960 · 960 · 0 g', bold=False) + row('Hạt điều', '720 · 520 · 0 g', bold=False, small='đang nấu', last=True), 'Nấu theo kế hoạch', mark=True) +
 card(row('Gò Dầu', '') + row('Đậu đỏ khô (đã nấu)', '480 g', bold=False) + row('Hạt điều (đã nấu)', '360 g', bold=False, last=True), 'Giao từng chi nhánh', mark=True) +
 card(note('Chưa lập phiếu giao từ kế hoạch này.') , 'Phiếu giao') +
 btn('Chia hàng', secondary=True), None)

# XB26 Chi phí: cộng kho theo gam
boards['XB26'] = ('Ghi chi phí có cộng kho: số lượng theo gam, đơn giá hàng mua theo kg vẫn ghi đ/kg', header('Ghi chi phí', 'Gò Dầu', back=True) +
 chips(['Nguyên liệu chính', 'Phụ liệu', 'Vật tư']) +
 card(row('Hạt điều', '▾', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 0 0 120px;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">1.500 <span style="color: #888;">g</span></div><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">300.000 <span style="color: #888;">đ/kg</span></div></div>' +
      '<div style="margin-top: 8px;background: #e8f0eb;border-radius: 10px;padding: 8px 10px;font-size: 12.5px;">Sẽ cộng vào kho: <b>1.500 g Hạt điều</b> (1,5 kg), giống Nhập hàng.</div>', 'Món', mark=True) +
 card(row('Thành tiền', '450.000 đ', last=True)) +
 btn('Lưu khoản chi'), None)

# XB27 Nhập đồ đã nấu: xác nhận
boards['XB27'] = ('Nhập hàng: nhóm Đồ đã nấu (hiếm dùng), ô Ngày nấu, lưu phải xác nhận một lần', header('Nhập hàng', 'Bếp chính 01', back=True) +
 card(row('Hạt điều (đã nấu)', '▾', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">800 <span style="color: #888;">g</span></div><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;color: #888;">0 đ</div></div>' +
      row('Ngày nấu', '08/12', bold=False) +
      '<small style="display: block;color: #666;font-size: 11.5px;">Đồ đã nấu từ trước, hạn bán 10/12. Giá để trống hoặc 0 cũng được. Đồ nấu hằng ngày ghi ở Mẻ nấu.</small>', mark=True) +
 '<div style="margin: 14px 12px;background: #fff;border-radius: 16px;box-shadow: 0 6px 24px rgba(0,0,0,.18);padding: 16px;border: 2px dashed #e08a2c;">' +
 '<b style="display: block;font-size: 15px;">Chắc chắn nhập đồ đã nấu?</b><p style="font-size: 12.5px;color: #444;margin: 8px 0;">Chỉ dùng để đưa vào kho đồ đã nấu từ trước. Đồ nấu hằng ngày ghi ở Mẻ nấu, không nhập ở đây.</p><p style="font-size: 12.5px;margin: 0 0 12px;">Hạt điều (đã nấu): 800 g, hạn bán 10/12</p>' +
 f'<div style="display: flex;gap: 8px;"><span style="flex: 1;text-align: center;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 9px;font-weight: 600;">Xem lại</span><span style="flex: 1;text-align: center;background: {G};color: #fff;border-radius: 10px;padding: 9px;font-weight: 700;">Đúng, nhập vào kho</span></div></div>', None)

# XB28 Sửa phiếu: chọn loại phiếu Hàng gốc / Đồ đã nấu
boards['XB28'] = ('Nhập hàng, Sửa phiếu: chọn Nhập vào kho Hàng gốc hoặc Đồ đã nấu cho cả phiếu, mọi dòng đổi theo', header('Sửa phiếu nhập', 'Bếp chính 01', back=True) +
 card('<div style="display: flex;background: #e9e9e9;border-radius: 10px;padding: 3px;"><span style="flex: 1;text-align: center;padding: 7px;color: #555;font-weight: 600;">Hàng gốc</span><span style="flex: 1;text-align: center;padding: 7px;background: #fff;border-radius: 8px;font-weight: 700;box-shadow: 0 1px 2px rgba(0,0,0,.12);">Đồ đã nấu</span></div>' +
      '<small style="display: block;color: #666;font-size: 11.5px;margin-top: 6px;">Hiếm dùng: đưa vào kho đồ đã nấu từ trước. Đồ nấu hằng ngày ghi ở Mẻ nấu. Giá để trống hoặc 0 cũng được.</small>', 'Nhập vào kho', mark=True) +
 card(row('Hạt điều (đã nấu)', '▾', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 8px;"><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">558 <span style="color: #888;">g</span></div><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;color: #888;">0 đ</div></div>' +
      row('Ngày nấu', '09/12', bold=False) + '<small style="display: block;color: #666;font-size: 11.5px;">Hạn bán 11/12.</small>') +
 card(note('Đổi loại thì mọi dòng tự đổi sang mặt hàng tương ứng. Dòng không có mặt hàng đã nấu tương ứng báo đỏ, phải sửa hoặc bỏ. Lưu vẫn hỏi xác nhận một lần.', '#444')) +
 btn('Lưu phiếu'), None)

# XB29 Kế hoạch bước 2: nguyên liệu tươi
boards['XB29'] = ('Kế hoạch giao bước 2: Nguyên liệu tươi, không nấu; mỗi chi nhánh chọn giao hoặc tự dùng hàng có sẵn', header('Cần giao và cần nấu', 'Kế hoạch 10–12/12 · 90 ly', back=True) +
 card(row('Thanh long đỏ', 'bếp chuẩn bị 1.200 g') +
      f'<div style="display: flex;justify-content: space-between;font-size: 12.5px;padding: 4px 0;"><span><span style="display: inline-block;width: 14px;height: 14px;border-radius: 3px;background: {G};vertical-align: -2px;margin-right: 6px;"></span>Gò Dầu</span><span style="color: #666;">giao 1.200 g</span></div>' +
      '<div style="display: flex;justify-content: space-between;font-size: 12.5px;padding: 4px 0;"><span><span style="display: inline-block;width: 14px;height: 14px;border-radius: 3px;border: 1.5px solid #bbb;vertical-align: -2px;margin-right: 6px;"></span>Phan Văn Hớn</span><span style="color: #666;">chi nhánh tự dùng hàng có sẵn</span></div>' +
      row('Cà rốt', 'bếp chuẩn bị 300 g', last=True), 'Nguyên liệu tươi, không nấu', mark=True) +
 card(note('Bỏ chọn chi nhánh nào thì bếp không giao loại đó cho chi nhánh ấy; chi nhánh tự dùng hàng có sẵn. Đá không tính.', '#444')) +
 btn('Chốt, bắt đầu nấu'), None)

# XB30 Lịch sử kế hoạch: Sửa, Xóa
boards['XB30'] = ('Lịch sử kế hoạch: Xem chi tiết, Sửa kế hoạch, Xóa (bắt buộc lý do, chặn khi đã có phiếu giao)', header('Lịch sử kế hoạch', 'Bếp chính 01 · 60 ngày gần nhất', back=True) +
 card(row('Chốt ngày 09/12 · 90 ly', tag('Đang chạy', 'info'), small='Khánh Hà chốt 18:22') + row('Cần nấu', '4.824 g', bold=False) + row('Đã nấu xong', '0 g', bold=False) +
      f'<div style="display: flex;gap: 6px;margin-top: 6px;"><span style="border: 1.5px solid {G};color: {G};border-radius: 10px;padding: 6px 10px;font-weight: 700;font-size: 12px;">Xem chi tiết ›</span><span style="border: 1.5px solid {G};color: {G};border-radius: 10px;padding: 6px 10px;font-weight: 700;font-size: 12px;">Sửa kế hoạch</span><span style="padding: 6px 10px;font-weight: 700;font-size: 12px;color: #b3261e;">Xóa</span></div>', mark=True) +
 card(note('Sửa: nạp lại số ly, chốt thì thay bản cũ; mẻ nấu và phiếu giao của bản cũ đi theo. Xóa: ghi lý do; kế hoạch đã có phiếu giao thì phải hủy phiếu trước; mẻ nấu vẫn giữ trong kho.', '#444')), None)

# XB31 Thẻ Hôm nay có bước Dán tem
boards['XB31'] = ('Thẻ Hôm nay: bước Dán tem vào ly, chai (sau Chụp ảnh, trước Bán)', header('Trang chủ', 'Phan Văn Hớn') +
 card(step(1, 'Ghi đầu ngày', 'Chấm công 05:52 · tiền đầu ngày đã ghi', 'done') + step(2, 'Chụp ảnh cơ sở', 'Đã đủ 3 ảnh', 'done') +
      step(3, 'Dán tem vào ly, chai', 'Ghi số ly, số chai đã dán tem để so với số bán', 'now', btn='Ghi số dán') +
      step(4, 'Bán', 'Đến 11:00', 'todo') + step(5, 'Chấm công cuối ngày', 'Trước 11:30', 'todo', last=True), 'Hôm nay', mark=True), 'Trang chủ')

# XB32 Màn Dán tem
boards['XB32'] = ('Dán tem: ghi số ly, chai vừa dán (nhiều lần trong ngày), so với số đã bán, hoàn tác có lý do. Không trừ kho', header('Dán tem', 'Phan Văn Hớn', back=True) +
 card('<div style="display: flex;gap: 8px;">' + '<div style="flex: 1;">' + inp('Ly', '', '0') + '</div><div style="flex: 1;">' + inp('Chai', '20') + '</div></div>' +
      note('Dán thêm lúc nào thì ghi thêm lúc đó, app cộng dồn trong ngày. Chỉ để báo cáo, không trừ kho: tem vẫn trừ lúc bán.'), 'Vừa dán tem', mark=True) +
 card(row('', 'Ly · Chai') + row('Đã dán tem', '10 · 30') + row('Đã bán', '6 · 24') + row('Chênh', '+4 · +6', color=G, last=True) +
      note('Dương là tem đang nằm trên ly, chai chưa bán. Âm là đã bán nhiều hơn số ghi dán.'), 'Hôm nay') +
 card(row('07:20 · Khánh Hà', '10 ly · 30 chai', small='Hoàn tác') + row('06:40 · Khánh Hà', '5 ly · 0 chai', small='Đã hoàn tác: "gõ nhầm số"', color='#999', last=True), 'Các lần ghi hôm nay') +
 btn('Lưu'), None)

# XB33 Cân cuối ngày: nhiều hộp, nhiều lần
boards['XB33'] = ('Cân nguyên liệu: chọn hộp và số hộp cân cùng lúc (trừ bì = hộp × số hộp); một loại cân nhiều lần, app cộng lại', header('CÂN NGUYÊN LIỆU', 'Gò Dầu · 10/12', back=True) +
 card(row('Hạt điều', '= 971 g', color=G) +
      note('Lần cân 1 · còn 701,8 g') + '<div style="display: flex;gap: 8px;margin-top: 4px;"><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">842</div><div style="flex: 1.3;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;font-size: 12px;">Hộp 1290 ml · 79,1 g ▾</div></div>' +
      note('Lần cân 2 · còn 269,2 g · <span style="color: #b3261e;">Bỏ lần cân này</span>') + '<div style="display: flex;gap: 8px;margin-top: 4px;"><div style="flex: 1;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;">345,4</div><div style="flex: 1.3;border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 10px 12px;font-size: 12px;">2 × Hộp 490 ml · 38,1 g ▾</div></div>' +
      f'<div style="margin-top: 8px;color: {G};font-weight: 700;font-size: 12.5px;">+ Cân thêm hộp khác</div>', 'Đồ đã nấu', mark=True) +
 card(f'<b>Hộp đựng Hạt điều</b>' + row('Hộp 490 ml', '38,1 g', color=G) + row('Số hộp cân cùng lúc', '− 2 +', small='Trừ bì = khối lượng hộp × số hộp', last=True) + note('Danh sách hộp của chi nhánh do chủ đặt trong Thiết lập.'), 'Bảng chọn hộp') +
 btn('Đối chiếu'), None)

# XB34 Thiết lập: hộp từng chi nhánh (ở bếp chính)
boards['XB34'] = ('Thiết lập ở bếp chính: danh sách hộp từng chi nhánh của bếp; nhân viên chỉ thấy hộp chi nhánh mình', header('Thiết lập', 'Bếp chính 01', back=True) +
 card(row('<b>Gò Dầu</b>', '+ Thêm hộp', color=G) + row('Hộp 1290 ml', '79,1 g ›') + row('Hộp 780 ml', '61,9 g ›') + row('Hộp 490 ml', '38,1 g ›') + row('Hộp 280 ml', '27,2 g ›') + row('Hộp 150 ml', '16,7 g ›') +
      row('<b>Phan Văn Hớn</b>', '+ Thêm hộp', color=G) + row('Hộp inox', '140,2 g ›') + row('Hộp trắng trung', '37,2 g ›') + row('Hộp trắng nhỏ', '15,4 g ›', last=True) +
      note('Khối lượng hộp rỗng. Nhân viên mỗi chi nhánh chỉ thấy hộp của chi nhánh mình.'), 'Danh sách hộp', mark=True), None)

# XB35 Chia hàng: vật tư gửi kèm
boards['XB35'] = ('Chia hàng, tab Theo chi nhánh: vật tư gửi kèm từng chi nhánh (chai, ly, nắp, tem, card…) nằm chung phiếu giao', header('Chia hàng', 'Đồ nấu 10/12 · giao sáng 11/12', back=True) + seg(['Theo nguyên liệu', 'Theo chi nhánh'], 1) +
 card(row('Gò Dầu', tag('đủ')) + row('Hạt điều', '1.200 g', bold=False) + row('Đồ đã nấu · 4 túi', '3.400 g') +
      row('Vật tư', 'Chai 330 ml + nắp 60, Tem dán ly 100 · <span style="color: ' + G + ';">Sửa</span>', bold=False, last=True), mark=True) +
 card('<b>Vật tư gửi kèm · Gò Dầu</b>' + row('Chai 330 ml + nắp', '60', small='bếp còn 400') + row('Ly giấy 360 ml', '', small='bếp còn 250') + row('Tem dán ly', '100', small='bếp còn 900', last=True) + note('Để trống là không gửi. Kho bếp trừ khi lập phiếu.'), None) +
 btn('Lập phiếu giao'), None)

os.makedirs(OUT, exist_ok=True)
for code, (title, body, *nav) in boards.items():
    n = nav[0] if nav else None
    with open(os.path.join(OUT, f'{code}.dc.html'), 'w', encoding='utf-8') as f:
        f.write(page(code, title, body, nav=n))
json.dump({k: v[0] for k, v in boards.items()}, open(os.path.join(OUT, 'titles.json'), 'w'), ensure_ascii=False)
print(len(boards))
