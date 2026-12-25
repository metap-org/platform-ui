# Nhật ký thay đổi

Phiên bản theo [SemVer](https://semver.org/lang/vi/).

## [0.2.0] - 2026-12-25

Bản đầu tiên có số phiên bản để nơi khác ghim. Cần `@metap/ui` 0.2.0. So với những gì đang dùng dưới tên 0.1.0:

### Thêm

- Đọc và ghi CSV, `useImport` và `ImportPage`, `useBatch` và `BatchResults`, `errorReason`.
- Form cho các action đã khai báo; `hiddenFields` cho `RecordDetail` và `RecordWorkspace`; xoá và mở lại workspace.
- Ngôn ngữ lấy theo trình duyệt cho tới khi người dùng chọn.

### Đổi

- Danh sách, bản ghi và form xếp theo một bộ quy tắc chung. App đang dùng sẽ thấy khác đi.
- `formatAmount` ghi dấu gạch khi không có số tiền.
- Khi server bận thì đợi rồi thử lại; server mất kết nối không làm người dùng bị đăng xuất.

### Sửa

- Nút đóng, tăng, giảm, chuyển trang và chữ "đang tải" theo ngôn ngữ của người dùng. Trước đây trình đọc màn hình luôn đọc tiếng Việt.
- Kết quả của `BatchResults` là một danh sách với trình đọc màn hình.
