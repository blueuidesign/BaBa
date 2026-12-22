/**
 * App tự tải lại khi có bản mới. Đang nhập dở một màn dài thì chờ rời màn đó rồi mới tải lại,
 * để không mất số đang gõ (việc 8 Hà nhắn, Tùng 22/12 20:51).
 */
let holds = 0;
let waiting = false;
let reload = () => window.location.reload();

export function onNewVersion() { if (holds > 0) waiting = true; else reload(); }
/** Giữ lại việc tải lại; gọi hàm trả về để thả. */
export function holdReload(): () => void {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    if (holds === 0 && waiting) { waiting = false; reload(); }
  };
}
/** Chỉ dùng trong kiểm thử. */
export function setReloadForTest(fn: () => void) { reload = fn; holds = 0; waiting = false; }
