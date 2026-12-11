import { describe, expect, it } from 'vitest';
import { seedFirst } from '../../components/BuffetSheet';

// Tùng 11/12 09:18, 09:24 (0152): hạt trước, nguyên liệu khác sau; mỗi nhóm theo ABC tiếng Việt
describe('seedFirst', () => {
  it('hạt trước, rồi theo ABC, Đ đứng sau D', () => {
    const list = [
      { name: 'Thanh long đỏ', seed: false }, { name: 'Mè đen', seed: true }, { name: 'Bột cacao', seed: false },
      { name: 'Gạo lứt', seed: true }, { name: 'Đậu đỏ khô', seed: true }, { name: 'Bắp Mỹ hạt', seed: true },
      { name: 'Bí đỏ', seed: false }, { name: 'Đậu đen', seed: true },
    ];
    expect(list.sort(seedFirst).map((x) => x.name)).toEqual([
      'Bắp Mỹ hạt', 'Đậu đen', 'Đậu đỏ khô', 'Gạo lứt', 'Mè đen', 'Bí đỏ', 'Bột cacao', 'Thanh long đỏ',
    ]);
  });
});
