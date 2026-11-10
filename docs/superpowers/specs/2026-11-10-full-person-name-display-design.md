# Thiết kế: Tên hiển thị đầy đủ 2–3 phần

- **Ngày:** 2026-11-10
- **Trạng thái:** Đã triển khai
- **Phạm vi:** tên hiển thị của cầu thủ, HLV, trợ lý HLV và trọng tài

## 1. Mục tiêu

- Mọi nơi hiển thị tên người phải dùng tên đầy đủ 2–3 thành phần, không viết tắt kiểu `A. Moreno`.
- Áp dụng cho world tạo mới, world đã lưu trong IndexedDB và file export/import cũ.
- Không đổi ID, chỉ số, thành tích, `fullName`, cấu trúc schema hay định dạng export.

## 2. Hiện trạng

- `generatePersonName` (`src/sim/generation/names.ts`) tạo `displayName` = chữ cái đầu + họ với tên given-first, hoặc cắt còn tối đa 20 ký tự.
- Hầu hết UI (danh sách, bảng, đội hình, top scorer, tìm kiếm) dùng `displayName`; trang chi tiết dùng `fullName` và hiện thêm dòng “Known as …” khi khác nhau.
- World cũ trong IndexedDB và file export cũ vẫn giữ `displayName` viết tắt.

## 3. Quy tắc tên hiển thị

- **Given-first:** `firstName lastName` — 2 phần.
- **Family-first** (hiện là tên Việt Nam): `lastName [middleName] firstName` — 2–3 phần.
- **Nhập tịch có họ thứ hai** trong `fullName`: bỏ họ thứ hai khi hiển thị, giữ 2–3 phần.
- Không cắt ký tự. Tên riêng/họ có khoảng trắng (ví dụ `Van der Meulen`) được giữ nguyên.
- `fullName` vẫn là tên đầy đủ dùng cho tìm kiếm, export và dữ liệu gốc.
- Hậu tố chống trùng tên khi cạn pool tên vẫn giữ, nhưng bỏ giới hạn 20 ký tự.

## 4. Phương án

### A. Chuẩn hóa dữ liệu — đã chọn

- Tập trung quy tắc tên vào một helper dùng chung cho sinh tên mới và chuẩn hóa dữ liệu cũ.
- Khi load world hoặc import file cũ, tự cập nhật `displayName` cho toàn bộ người trong dữ liệu.
- Toàn bộ UI hiện có dùng `displayName` nên được sửa một lần, không sót màn hình.
- Đánh đổi: có thay đổi `displayName` trong save cũ; ID, `fullName`, chỉ số và thành tích không đổi.

### B. Chỉ tính tên lúc hiển thị — loại

- Không sửa save cũ, mỗi màn hình tự tính tên từ `fullName`/`firstName`/`lastName`.
- Loại vì phải sửa nhiều điểm UI, dễ sót; dữ liệu export vẫn chứa tên viết tắt cũ và có hai nguồn logic tên.

## 5. Thay đổi dự kiến

### 5.1. Domain helper

- Thêm `src/domain/personName.ts` với `buildDisplayName(person, nameOrder)`.
- `NamePool.nameOrder` dùng chung type `NameOrder` (`'given-first' | 'family-first'`).

### 5.2. Sinh tên mới

- `generatePersonName` dùng `buildDisplayName`; xóa logic viết tắt và cắt 20 ký tự.
- `players.ts` và `staff.ts`: bỏ `MAX_DISPLAY_NAME_LENGTH`; fallback chống trùng tên không cắt tên.

### 5.3. Chuẩn hóa world cũ và import

- Thêm `normalizeCareerDisplayNames(state)` trong `src/lib/personNames.ts`:
  - Cầu thủ: tra name order theo `birthCountryId` (nguồn của tên).
  - HLV/trợ lý/trọng tài: tra theo `nationalityId`.
- Gọi khi load career/world (`validateCareer`) và khi import (`replaceCareer`).
- Hàm idempotent; không tăng `SCHEMA_VERSION` vì cấu trúc dữ liệu không đổi.

### 5.4. UI

- `PlayerPage`, `StaffMemberPage`, `RefereePage`: tiêu đề dùng `displayName`; bỏ dòng “Known as …”.
- Các danh sách, bảng, đội hình, top scorer, tìm kiếm tiếp tục dùng `displayName`.
- Nơi bố cục quá hẹp được phép xuống dòng thay vì cắt tên; không đổi cấu trúc trang.

## 6. Kiểm thử

- `names.test.ts`: given-first ra 2 phần; tên Việt Nam ra 3 phần; nhập tịch bỏ họ thứ hai; không còn `/^[A-Z]\./`.
- Test sinh đội: mọi `displayName` khớp helper và không chứa tên viết tắt.
- Test migration: state cũ có `S. Green`, `A. Morgan`, `M. Cole` được đổi thành tên đầy đủ; tên Việt Nam nhập tịch còn 3 phần.
- Test UI trang chi tiết: tiêu đề là tên 2–3 phần và không còn “Known as”.
- Chạy `npm test`, `npm run typecheck`, `npm run lint`.

## 7. Rủi ro và rollback

- Việc chuẩn hóa ghi đè `displayName` cũ; app không hỗ trợ nickname nhập tay nên chấp nhận.
- `fullName`, ID, chỉ số và thành tích giữ nguyên; nếu rollback code, dữ liệu tên đã chuẩn hóa vẫn hợp lệ.
