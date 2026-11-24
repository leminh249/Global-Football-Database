# Thiết kế cân chỉnh trọng số ghi bàn & kiến tạo theo vị trí

## Mục tiêu
Khắc phục tình trạng thủ môn (GK) kiến tạo quá nhiều (do `pickAssister` chưa có trọng số vị trí) và phân tách rõ đóng góp ghi bàn/kiến tạo giữa từng vị trí trên sân cho sát bóng đá thực tế.

- **Mục tiêu**:
  - GK vẫn có thể kiến tạo/ghi bàn nhưng ở mức cực hiếm (~1–2 kiến tạo/mùa trên cả giải 380 trận; ghi bàn bóng sống gần như bằng 0).
  - Tách biệt rõ trọng số ghi bàn và kiến tạo cho từng vị trí: `CB` vs `LB/RB`, `DM` vs `CM` vs `AM`, `LW/RW` vs `ST`.
  - Bổ sung tỷ lệ bàn thắng bóng sống không có kiến tạo (~20%: solo, sút bồi, đá phạt trực tiếp).
  - Chọn người đá phạt đền riêng (`pickPenaltyTaker`) thay vì dùng chung `pickShooter`.
  - Đồng bộ xác suất kiến tạo của GK trong lịch sử sự nghiệp (`history.ts`).
- **Không nằm trong phạm vi**: Đổi schema dữ liệu, thay đổi UI, hoặc thêm hệ thống thiết lập người đá phạt đền thủ công.
- **Ràng buộc**: Giữ hiệu năng mô phỏng trận đấu (không cấp phát thừa), giữ tính tất định theo `rng`, tối thiểu hóa thay đổi (nguyên tắc Ponytail).

## Các hướng tiếp cận đã cân nhắc
1. **Hướng A — Bảng trọng số tách biệt + chọn người đá pen gọn nhẹ (Đã chọn)**
   - Chỉnh trực tiếp trong `src/sim/match/engine.ts` và `src/sim/generation/history.ts`.
   - *Đánh đổi*: Diff nhỏ nhất, không ảnh hưởng tốc độ mô phỏng hàng trăm trận/tuần, dễ kiểm chứng bằng test thống kê. Không mô phỏng tình huống đặc biệt kiểu GK lên đánh đầu phạt góc phút 90.
2. **Hướng B — Bảng trọng số + điều kiện ngữ cảnh trận đấu**
   - Thêm nhánh xử lý GK chỉ ghi bàn khi bị dẫn 1 bàn sau phút 88, và chỉnh trọng số kiến tạo theo phong cách HLV.
   - *Đánh đổi*: Thêm chi tiết tình huống nhưng tăng nhánh logic và tham số cần cân chỉnh.

**Lý do chọn Hướng A**: Giải quyết triệt để vấn đề với độ phức tạp thấp nhất, phù hợp codebase hiện tại.

## Chi tiết thiết kế

### 1. Trọng số dứt điểm (`POSITION_SHOT_WEIGHT` trong `src/sim/match/engine.ts`)
Giữ công thức `POSITION_SHOT_WEIGHT[pos] * (0.6 + shooting / 125)`:

| Vị trí | Trọng số cũ | Trọng số mới | Ghi chú |
|---|---:|---:|---|
| `GK` | 0.02 | 0.002 | Cực hiếm (gần như 0 trong bóng sống) |
| `LB`, `RB` | 0.40 | 0.35 | Hậu vệ cánh dâng cao thỉnh thoảng dứt điểm |
| `CB` | 0.40 | 0.45 | Trung vệ lên tham gia phạt góc/cố định |
| `DM` | 0.40 | 0.55 | Sút xa / tuyến hai |
| `CM` | 1.00 | 1.15 | Tiền vệ trung tâm |
| `AM` | 2.00 | 2.40 | Hộ công |
| `LW`, `RW` | 3.00 | 3.20 | Tiền đạo cánh |
| `ST` | 5.00 | 5.50 | Trung phong chủ lực |

### 2. Trọng số kiến tạo (`POSITION_ASSIST_WEIGHT` & bàn không kiến tạo trong `engine.ts`)
- Tỷ lệ bàn bóng sống không kiến tạo: `UNASSISTED_GOAL_CHANCE = 0.20` (trả `null`).
- Khi có kiến tạo, chọn từ các cầu thủ đang trên sân (trừ người ghi bàn) với trọng số:
  `POSITION_ASSIST_WEIGHT[pos] * (0.5 + (passing + dribbling) / 160)`

| Vị trí | Trọng số mới | Ghi chú |
|---|---:|---|
| `GK` | 0.05 | ~0.19% số bàn có kiến tạo ≈ 1–2 lần/mùa giải 380 trận |
| `CB` | 0.25 | Hiếm (phất bóng dài / đánh đầu nhả bóng) |
| `DM` | 0.90 | Kiến thiết lùi sâu |
| `LB`, `RB` | 1.60 | Tạt cánh / chồng biên |
| `ST` | 1.80 | Làm tường / nhả bóng |
| `CM` | 2.20 | Chuyền chọc khe / điều tiết |
| `LW`, `RW` | 3.20 | Đột phá & căng ngang |
| `AM` | 3.80 | Hộ công kiến tạo chủ lực |

### 3. Chọn người đá phạt đền (`pickPenaltyTaker` trong `engine.ts`)
- Loại `GK` khỏi ứng viên (chỉ fallback sang toàn bộ `side.active` nếu trên sân không còn cầu thủ tuyến trên).
- Chấm điểm mỗi cầu thủ: `shooting + (group === 'FWD' ? 12 : group === 'MID' ? 6 : 0)`.
- Chọn cầu thủ có điểm cao nhất đang trên sân (đúng thực tế mỗi đội có 1 người đá pen chính).

### 4. Lịch sử sự nghiệp (`statLine` trong `src/sim/generation/history.ts`)
- Đổi nhánh `GK` từ `assists: rng.int(0, Math.min(2, appearances))` sang `assists: appearances > 0 && rng.chance(0.05) ? 1 : 0` (~1 kiến tạo / 20 mùa thủ môn, đồng bộ với engine trận đấu).

## Kiểm chứng
- Viết/bổ sung unit test trong `src/sim/match/engine.test.ts` chạy nhiều trận mô phỏng để kiểm chứng:
  - Phân phối kiến tạo: `AM/LW/RW/CM/LB/RB` vượt trội `CB` và `GK`; `GK` cực hiếm (< 1% tổng kiến tạo).
  - Có bàn thắng bóng sống không có kiến tạo (~10–30%).
  - Người đá phạt đền là cầu thủ tuyến trên có `shooting` cao, không phải `GK`.
- Chạy toàn bộ test suite (`vitest`) và `tsc`/build để đảm bảo không vỡ test cũ.
