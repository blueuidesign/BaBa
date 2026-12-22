import { useLocation, useNavigate } from 'react-router-dom';

/** Quay lại màn vừa đi từ đó; mở thẳng (từ thông báo, tải lại trang) thì về màn dự phòng. */
export function useBack(fallback: string) {
  const nav = useNavigate();
  const loc = useLocation();
  return () => (loc.key !== 'default' ? nav(-1) : nav(fallback, { replace: true }));
}
