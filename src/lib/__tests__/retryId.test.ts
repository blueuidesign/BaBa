import { describe, expect, it } from 'vitest';
import { isNetworkError, noteResult, withRetryId } from '../retryId';

const net = { message: 'TypeError: Failed to fetch', code: '' };
const call = (id: string, amount: number) => ({ p: { client_id: id, outlet_id: 'o', amount_vnd: amount } });

describe('Gửi lại sau khi rớt mạng', () => {
  it('cùng nội dung thì dùng lại mã cũ, nội dung khác thì mã mới', () => {
    noteResult('fn_a', call('1', 5000), net);
    expect(withRetryId('fn_a', call('2', 5000)).p.client_id).toBe('1');
    expect(withRetryId('fn_a', call('3', 6000)).p.client_id).toBe('3');
    expect(withRetryId('fn_b', call('4', 5000)).p.client_id).toBe('4');
  });
  it('máy chủ đã trả lời thì lần ghi giống hệt sau đó là lần mới', () => {
    noteResult('fn_c', call('1', 5000), net);
    const again = withRetryId('fn_c', call('2', 5000));
    noteResult('fn_c', again, null);
    expect(withRetryId('fn_c', call('3', 5000)).p.client_id).toBe('3');
    noteResult('fn_c', call('4', 7000), { message: 'Két không còn thiếu', code: 'P0001' });
    expect(withRetryId('fn_c', call('5', 7000)).p.client_id).toBe('5');
  });
  it('rớt mạng hai lần liền vẫn giữ mã đầu tiên; quá 15 phút thì thôi', () => {
    noteResult('fn_d', call('1', 1), net, 0);
    const again = withRetryId('fn_d', call('2', 1), 1000);
    noteResult('fn_d', again, net, 1000);
    expect(withRetryId('fn_d', call('3', 1), 2000).p.client_id).toBe('1');
    expect(withRetryId('fn_d', call('4', 1), 1000 + 16 * 60_000).p.client_id).toBe('4');
  });
  it('giờ bấm khác nhau không làm khác nội dung; hàm nhận p_client_id cũng giữ mã', () => {
    const o = (id: string, t: string) => ({ p: { client_id: id, placed_at: t, lines: [{ q: 1 }] } });
    noteResult('fn_e', o('1', '10:00'), net);
    expect(withRetryId('fn_e', o('2', '10:01')).p.client_id).toBe('1');
    noteResult('fn_f', { p_id: 'x', p_client_id: '1' }, net);
    expect(withRetryId('fn_f', { p_id: 'x', p_client_id: '2' })).toEqual({ p_id: 'x', p_client_id: '1' });
    expect(withRetryId('fn_g', { p_id: 'x' })).toEqual({ p_id: 'x' });
  });
  it('lỗi do máy chủ từ chối không phải lỗi mạng', () => {
    expect(isNetworkError({ message: 'TypeError: Load failed' })).toBe(true);
    expect(isNetworkError({ message: 'x network', code: 'P0001' })).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });
});
