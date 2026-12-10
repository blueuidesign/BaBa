"""Sinh artboard CD01–CD02 (đã làm 10/12/2026): cân nguyên liệu chọn nhanh hộp có số gam, nước đường đếm chai,
lý do lệch "Do app và đang thử nghiệm". Vẽ đúng như app đang chạy (PR 210, 215). Dùng chung hàm vẽ của design_xb_gen.py."""
import json, os, sys

src = open(os.path.join(os.path.dirname(__file__), 'design_xb_gen.py'), encoding='utf-8').read()
exec(src[:src.index('boards = {}')])

boards = {}


def box(v, w='flex: 1;', ph=False, label=None):
    c = 'color: #888;' if ph else ''
    l = f'<small style="display: block;color: #666;font-size: 11px;line-height: 14px;margin-bottom: 3px;">{label}</small>' if label else ''
    return f'<div style="{w}">{l}<div style="border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 9px 11px;background: #fff;{c}">{v}</div></div>'


def boxchips(items, on=None):
    out = ''.join(f'<span style="flex: none;padding: 5px 10px;border-radius: 999px;font-size: 12px;font-weight: 600;white-space: nowrap;{"border: 2px solid " + G + ";color: " + G + ";background: #f2f8f4;" if t == on else "border: 1px solid #ddd;background: #fff;"}">{t}</span>' for t in items)
    return f'<div style="display: flex;gap: 6px;overflow: hidden;margin-top: 6px;">{out}</div>'


PVH = ['Hộp inox · 140,2 g', 'Hộp trắng trung · 37,2 g', 'Hộp trắng nhỏ · 15,4 g', 'Túi · 0 g']

def drop(v, label=None):
    l = f'<small style="display: block;color: #666;font-size: 11px;line-height: 14px;margin-bottom: 3px;">{label}</small>' if label else ''
    return f'<div style="flex: 1;min-width: 0;">{l}<div style="border: 1.5px solid #d6d6d6;border-radius: 10px;padding: 9px 11px;background: #fff;display: flex;justify-content: space-between;gap: 6px;white-space: nowrap;overflow: hidden;"><span style="overflow: hidden;text-overflow: ellipsis;">{v}</span><span style="color: #777;">▾</span></div></div>'


def menu(items, on):
    out = ''.join(f'<div style="padding: 9px 12px;border-bottom: 1px solid #f0f0f0;{"font-weight: 700;color: " + G + ";background: #f2f8f4;" if t == on else ""}">{t}</div>' for t in items)
    return f'<div style="border: 1.5px solid #d6d6d6;border-radius: 12px;background: #fff;overflow: hidden;margin-top: 6px;box-shadow: 0 6px 18px rgba(0,0,0,.12);outline: 2px dashed #e08a1e;outline-offset: 2px;">{out}</div>'


HET = f'<span style="border: 1.5px solid {G};color: {G};border-radius: 10px;padding: 9px 10px;font-weight: 700;font-size: 12.5px;">Hết</span>'
OPTS = ['140,2g - Hộp inox', '37,2g - Hộp trắng trung', '15,4g - Hộp trắng nhỏ', '0g - Túi nilon', 'Tùy chọn']

boards['CD01'] = ('Cân nguyên liệu: ô Tổng cân hẹp, ô Hộp là dropdown "37,2g - Hộp trắng trung", có "0g - Túi nilon", cuối là Tùy chọn để gõ số gam; nước đường đếm chai',
 header('CÂN NGUYÊN LIỆU', 'Phan Văn Hớn · 10/12', back=True) +
 card(row('Hạt điều', f'<span style="border: 1.5px solid {G};color: {G};border-radius: 9px;padding: 3px 10px;font-size: 12px;margin-right: 8px;">Hết</span>= 701,8 g', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 4px;align-items: flex-end;">' + box('842', 'width: 76px;', label='Tổng cân (g)') + drop('140,2g - Hộp inox', 'Hộp') + box('1', 'width: 44px;', label='Số hộp') + '</div>' +
      note('Lần cân 2 · còn 270,6 g · <span style="color: #b3261e;">Bỏ lần cân này</span>') +
      '<div style="display: flex;gap: 8px;margin-top: 4px;">' + box('345', 'width: 76px;') + drop('37,2g - Hộp trắng trung') + box('2', 'width: 44px;') + '</div>' +
      menu(OPTS, '37,2g - Hộp trắng trung') +
      note('Lần cân 3 · chọn Tùy chọn') +
      '<div style="display: flex;gap: 8px;margin-top: 4px;">' + box('120', 'width: 76px;') + drop('Tùy chọn') + box('1', 'width: 44px;') + '</div>' +
      box('52,5', 'width: auto;margin-top: 6px;', label='Khối lượng hộp tự nhập (g)') +
      f'<div style="margin-top: 8px;color: {G};font-weight: 700;font-size: 12.5px;">+ Cân thêm hộp khác</div>', 'Đồ đã nấu', mark=True) +
 card(row('Syrup ngọt lành', '= 430,1 ml', color=G) +
      '<div style="display: flex;gap: 8px;margin-top: 4px;align-items: flex-end;">' + box('1', label='Chai nguyên (330 ml)') + HET + '</div>' +
      note('Chai dở · 100,1 ml') + '<div style="display: flex;gap: 8px;margin-top: 4px;">' + box('130', label='Cân cả vỏ (g)') + box('1', 'width: 70px;', label='Số chai') + '</div>' +
      note('Trừ vỏ 19,9 g × 1 chai. Quy đổi 110 g = 100 ml (tạm, sửa ở Thiết lập).'), 'Nước đường') +
 btn('Đối chiếu'), None)

REASONS = ['Đổ, rơi', 'Múc tay nhiều hơn công thức', 'Chưa ghi hủy', 'Chưa ghi đơn', 'Do app và đang thử nghiệm', 'Khác']
rc = ''.join(f'<span style="padding: 5px 10px;border-radius: 999px;font-size: 12px;font-weight: 600;{"border: 2px solid " + G + ";color: " + G + ";background: #f2f8f4;" if r == "Do app và đang thử nghiệm" else "border: 1px solid #ddd;background: #fff;"}{"outline: 2px dashed #e08a1e;outline-offset: 1px;" if r == "Do app và đang thử nghiệm" else ""}">{r}</span>' for r in REASONS)
boards['CD02'] = ('Đối chiếu: dòng lệch vượt mức phải chọn lý do; có thêm lý do "Do app và đang thử nghiệm"',
 header('ĐỐI CHIẾU', 'Phan Văn Hớn · 10/12', back=True) +
 card(row('Cân được', '701,8 g') + row('Lẽ ra còn', '742 g') + row('Lệch', '<span style="color: #b3261e;">−40,2 g</span>', last=True) +
      f'<b style="display: block;margin-top: 8px;font-size: 12.5px;">Lý do lệch</b><div style="display: flex;flex-wrap: wrap;gap: 6px;margin-top: 6px;">{rc}</div>' +
      inp('Ghi chú', '', 'Ghi thêm nếu cần'), 'Hạt điều · vượt mức', mark=True) +
 card(row('Cân được', '430,1 ml') + row('Lẽ ra còn', '511 ml') + row('Lệch', '−80,9 ml', last=True) + note('Nước đường: sổ chỉnh về số đếm, phần lệch vào Hao hụt.'), 'Syrup ngọt lành') +
 btn('Lưu'), None)

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
for code, (title, body, *nav) in boards.items():
    n = nav[0] if nav else None
    with open(os.path.join(OUT, f'{code}.dc.html'), 'w', encoding='utf-8') as f:
        f.write(page(code, title, body, nav=n))
print(len(boards))
