import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from './app';

/**
 * Link có ?o=<mã cơ sở> (thông báo gửi bếp, Cần xử lý của cụm) thì đổi sang cơ sở đó trước khi xem,
 * để màn chỉ hiện số của cơ sở đang chọn (Tùng 09/12 16:26). Không có quyền ở cơ sở đó thì giữ nguyên.
 */
export function useOutletParam() {
  const [params] = useSearchParams();
  const { outlet, outlets, selectOutlet } = useApp();
  const o = params.get('o');
  useEffect(() => {
    if (o && o !== outlet?.id && outlets.some((x) => x.id === o)) selectOutlet(o);
  }, [o, outlet?.id, outlets, selectOutlet]);
}
