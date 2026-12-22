import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/** Chương trình trừ tiền khi khách đưa card (0189): bật hay tắt, trừ bao nhiêu mỗi card. Đọc từ Thiết lập, không viết cứng. */
export type CardOff = { enabled: boolean; vnd: number };

/** null = chưa đọc được: ẩn ô Số card, các cách giảm khác vẫn dùng như thường. */
export function useCardOff(outletId?: string): CardOff | null {
  const [v, setV] = useState<CardOff | null>(null);
  useEffect(() => {
    let live = true;
    setV(null);
    if (outletId) supabase.rpc('fn_card_off', { p_outlet: outletId }).then(({ data }) => { if (live) setV((data as CardOff) || null); });
    return () => { live = false; };
  }, [outletId]);
  return v;
}
