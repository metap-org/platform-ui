# Nhật ký thay đổi

Phiên bản theo [SemVer](https://semver.org/lang/vi/).

## Chưa phát hành

Cần metap 1.4.0 (`/admin/sso/connections*`).

### Thêm

- SSO nhiều kết nối: tab SSO của `WorkspaceAdminPage` là danh sách kết nối OIDC/SAML, mỗi kết nối có cấu hình, domain
  (thêm, xác minh TXT, gỡ), nút kiểm tra và "Bắt buộc SSO" riêng. `SsoConnectionsPanel` dùng được ngoài trang workspace:
  `scope` chỉ hiện và tạo kết nối của một bản ghi (trang mà admin của bản ghi đó mở, ví dụ một account).
- `WorkspaceAdminPage` nhận `ssoScopes` (cùng dạng `RoleScope` với `roleScopes`): kết nối có thể thuộc một bản ghi.
- `useSsoConnections`, `useSsoConnectionActions` và kiểu của chúng.
- `CurrentUser.scopedRoles` (metap sau 1.4.0) và `administersScope(user, scopeType, scopeId)`: người này có phải admin
  của phạm vi không. Backend cũ không gửi `scopedRoles` thì trả lời là có, server vẫn quyết định.

### Đổi

- Bỏ hai form một-kết-nối (OIDC và SAML) của tab SSO. `useSsoConfig`/`useSamlConfig` vẫn còn và vẫn đọc kết nối cũ
  nhất của mỗi giao thức.

## Chưa phát hành

Cần `@metap/ui` có bản sửa nút trong `endAdornment`.

### Thêm

- `AuthLayout`, `AuthPanel`: khung chung cho mọi trang trước khi đăng nhập, có chỗ cho logo, phần giới thiệu và các lối ra. `PasswordInput`: ô mật khẩu xem được chữ đang gõ.
- `LoginForm` nhận `hint`, chẳng hạn địa chỉ của workspace.
- `useFieldErrors`: lỗi của ô nhập hiện dưới ô, bằng ngôn ngữ của trang, thay cho bong bóng của trình duyệt. `mayFocusFirst`: có nên đặt sẵn con trỏ vào ô đầu không (không, trên điện thoại).
- `AuthPanel` đặt tên thẻ trình duyệt theo tiêu đề của trang.

### Đổi

- `LoginForm`, các trang quên mật khẩu, đặt lại mật khẩu, nhận lời mời và mở lại workspace dùng chung một bề rộng và cỡ tiêu đề, và tự có lề trên điện thoại. App đang dùng sẽ thấy khác đi; tiêu đề giờ là `h1`.
- Nút "Đăng nhập" và "Tiếp tục bằng SSO" luôn bấm được, thiếu gì thì nói ra. Trước đây nút chỉ xám đi.
- Các form là `<form>` thật, nên trình quản lý mật khẩu nhận ra và phím Enter gửi được ở mọi ô.
- Trang nhận lời mời nói "Tham gia <tên workspace>" thay cho "Tham gia tenant".
- Quên mật khẩu: gửi xong thì có nút sửa email hoặc gửi lại. Đặt lại mật khẩu: xong thì có nút đăng nhập, link hết hạn thì có nút xin link mới.

### Sửa

- Không bắt đầu được việc thiết lập xác minh hai bước thì có nút quay lại. Trước đây trang chỉ còn dòng lỗi.
- Ô mã khôi phục mở bàn phím chữ trên điện thoại. Mã có chữ cái, mà trước đây ô mở bàn phím số.
- Bị giới hạn số lần thử thì báo bằng ngôn ngữ của trang.
- Tên thuộc tính dài ở trang bản ghi tự xuống dòng. Trước đây nó đẩy giá trị ra khỏi khung, mỗi chữ một dòng.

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
