# @metap/platform-ui

Bản kế thừa `packages/platform-react` (repo `metap`), build lại UI bằng `@metap/ui` (repo
`../design-system`, Tailwind + Radix + shadcn-style) thay cho Mantine. Repo riêng, không nằm
trong pnpm workspace của `metap` — `@metap/ui` được link cục bộ qua `link:../design-system`
trong lúc cả hai repo cùng phát triển song song. Link đó nằm ở `overrides` của `pnpm-workspace.yaml` nên chỉ có
tác dụng trong checkout này; gói publish lên npm khai báo `@metap/ui` theo phiên bản.

## Nguyên tắc kiến trúc

Chuẩn đầy đủ (tầng, nơi đặt mã, quy tắc API, i18n, hiệu năng, cách kiểm) ở
`../metap-docs/docs/guides/04-chuan-kien-truc-frontend.md`. Tóm tắt:

- **`platform-ui` không tự viết atom.** Mọi UI atom, kể cả nhỏ (nút dạng liên kết, hàng chọn được, ô tick), thuộc
  `design-system` (`@metap/ui`) rồi import lại. `platform-ui` chỉ **ghép** atom thành màn nghiệp vụ chung (danh sách,
  chi tiết, form, workflow, phân quyền, tài khoản). Không có thẻ `<button>`, `<input>`, `<select>` thô ngoài các
  trường hợp bố cục hiếm.
- **Không biết entity nghiệp vụ.** Tên entity, field và quy tắc của sản phẩm nằm ở app dùng (`waap/m-web`).
- **Chỉ REST/JSON** qua `apiFetch` và các hook `useApiQuery`/`useApiMutation`/`useApiInfiniteQuery`. Kiểu của
  metadata sinh từ `/metadata/openapi.json` (`pnpm generate:types`); kiểu của `/admin/*` và `/auth/*` viết tay cạnh
  hook của chúng vì OpenAPI không phủ các route này.

## Cấu trúc

`admin/` màn quản trị (người dùng, vai trò, chính sách, cron, workspace), `auth/` đăng nhập, MFA, khoá bảo mật,
passkey, phiên, `api/` client và hook REST, `detail/` `form/` `list/` `workflow/` màn sinh từ metadata, `field/`
render và format theo `FieldKind`, `metadata/` kiểu và hook entity, `navigation/` `shell/` khung ứng dụng, `import/` khung nhập
dữ liệu từ file CSV (`useImport`, `ImportPage`: app khai cách đọc, kiểm và lưu một dòng), `i18n/` chuỗi vi/en, `hooks/` hook logic dùng chung, `lib/` hàm thuần (`dates.ts` formatter có cache).

## Nguyên tắc hiệu năng UI (2026-11-21)

Rút ra từ màn Policies bị khựng (ma trận quyền × entity). Chi phí UI nằm ở **lần dựng đầu** nhiều hơn là ở re-render, nên kiểm theo thứ tự này:

1. **Đếm số thứ được mount, không đếm số lần render.** Một thành phần nặng lặp trong mỗi hàng/ô (Radix `Select`, `Popover`, `DatePicker`) nhân lên theo số hàng. Radix `Select` mount toàn bộ option kể cả khi đang đóng. Với bất kỳ `Select` nào nằm trong hàng lặp, ma trận hay bảng sửa tại chỗ: dùng `<Select lazy ...>` (design-system): nút tĩnh giống hệt, thành Select thật ở lần tương tác đầu. Bộ lọc đơn lẻ trên thanh công cụ thì không cần.
2. **Danh sách dài thì ảo hoá hoặc phân trang** (`DataList` dùng `@tanstack/react-virtual`); không render hàng trăm hàng thật.
3. **Hàng/nhóm trong danh sách lớn là `memo` với comparator theo dữ liệu của chính nó** (ví dụ `entityGrantSignature`), và callback truyền xuống phải ổn định (`useCallback`, hoặc functional updater đọc state qua ref). Một thay đổi ở một hàng không được render lại các hàng khác.
4. **Việc lọc/tìm kiếm trên danh sách lớn dùng `useDeferredValue`** để gõ phím không bị chặn.
5. **Không tạo `Intl.*` / `toLocaleString(locale, opts)` trong hàng.** Dùng `formatDateTime`, `shortDate`, `relativeTime` ở `lib/dates.ts` (formatter được cache theo locale), hoặc formatter cấp module như `fieldKindConfig.ts`.
6. **Dữ liệu**: metadata tĩnh dùng `staleTime: Infinity`, danh sách chậm đổi dùng `staleTime` dài; không retry lỗi 4xx; layout route mount một lần (không bọc `RequireAuth` ở từng route).
7. **Key ổn định.** `key={selected.name}` ép remount cả cây khi đổi lựa chọn; chỉ dùng khi thật sự muốn reset state.
8. **Đo bằng đọc mã trước khi tối ưu** (đếm mount, tìm vòng `.map` chứa component nặng); không đoán. Không dùng tự động hoá trình duyệt để kiểm: người dùng tự thử trong trình duyệt thật.

## Màn tài khoản và workspace (roadmap 115, 2026-11-20)

Giao diện cho phần user/tenant của,
dùng ở portal WAAP:

- `auth/LoginForm.tsx`: bước nhập mã xác minh hai bước (TOTP hoặc mã khôi phục), bước bắt buộc
  thiết lập MFA khi tenant đặt `auth.requireMfa`, lỗi `sso_required` kèm nút SSO, nút "Tiếp tục bằng
  SSO" tìm tenant theo tên miền email (`/auth/sso/discover`).
- `auth/AccountSecurityPage.tsx`: bật/tắt MFA (QR, mã khôi phục), khoá bảo mật và passkey (`SecurityKeysSection.tsx`), phiên đăng nhập của chính mình (kèm phương thức đăng nhập).
  Shell trỏ tới qua `AppShellLayout`'s `accountSecurityPath` (mặc định `/account/security`).
- `admin/WorkspaceAdminPage.tsx` (chỉ admin), menu tab dọc: Bảo mật (`auth.*` của tenant),
  Tài khoản dịch vụ + API key, SSO (danh sách kết nối OIDC/SAML, `ssoScopes`), Truy cập hỗ trợ, Nhật ký (lọc, xuất CSV/JSON, kiểm tra
  chuỗi hash), Chủ sở hữu.
- `admin/UsersAdminPage.tsx`: panel chi tiết dựng lại (đầu panel, tab Thông tin / Lịch sử, hàng
  setting); vai trò và tên chỉ lưu khi bấm Lưu; tài khoản của chính mình chỉ trỏ sang trang bảo mật.
  App truyền `roleScopes` (loại scope, entity, nhãn, các vai trò được chọn) thì panel có thêm mục gán vai trò trong từng
  bản ghi, ví dụ từng store. `platform-ui` không biết tên entity nên không truyền thì không hiện.
- `admin/CronJobsAdminPage.tsx`: danh sách trên `DataList`, form tạo trong dialog, chi tiết và lịch
  sử chạy trong panel bên phải.
- `admin/PoliciesAdminPage.tsx`: không có `?role=` thì chọn sẵn vai trò đầu tiên không phải
  `admin`/`platform_admin`.

Bố cục các màn này dùng atom của `@metap/ui`: `SettingsSection`/`SettingsRow` (hàng setting nhãn
trái, control phải), `StickyActionBar` (Lưu/Bỏ khi có thay đổi), `Tabs` dọc, `QrCode`. Không đặt
padding hay `max-w-*` riêng ở trang: shell đã có padding.

## Lệnh

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm lint
pnpm format:check
pnpm generate:types   # sinh src/metadata/generated-types.ts từ backend đang chạy ở :3000
```

Publish: `pnpm publish` ở `design-system` trước (tự build), rồi ở đây. Gói chứa nguyên `src/`, nên `content` của Tailwind
trong app phải có `node_modules/@metap/platform-ui/src`.

Không có bước build: app tiêu thụ (Vite) đọc thẳng `src/`. `@metap/ui` là `link:` tới `../design-system/dist`, nên sau
khi sửa `design-system` phải build lại nó (`pnpm build` ở đó) trước khi typecheck ở đây.
