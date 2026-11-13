# Thiết kế: Tăng tốc mô phỏng tuần/mùa (giữ nguyên kết quả)

- **Ngày:** 2026-11-12
- **Trạng thái:** Chờ duyệt
- **Phạm vi:** Engine mô phỏng trận, chọn đội hình, vòng lặp tuần và các lượt quét state trong worker.

---

## 1. Mục tiêu và lý do

### 1.1. Hiện trạng đo được

World hiện tại có **922 CLB, 45.178 cầu thủ, ~15.000 trận/mùa**. Trên máy benchmark:

- Một tuần mô phỏng: **~1,5–2,5 giây** (530–768 trận/tuần).
- Cả mùa 34 tuần: **~38 giây**.
- Mỗi lần bấm simulate còn phải clone state và lưu IndexedDB; riêng `structuredClone(state)` đo trong Node ~3,5 giây.

Profiling một tuần cho thấy chi phí lớn nhất:

| Phần | Tỷ lệ |
|---|---:|
| Chọn đội hình (`selectLineup`) | ~40% |
| Vòng lặp 90 phút trong `simulateMatch` | ~30% |
| Clone cầu thủ cho trận | ~12% |
| Quét toàn bộ cầu thủ để dựng roster/hồi phục | ~10% |
| Còn lại (rating, strength, standings, cups…) | ~8% |

### 1.2. Mục tiêu

1. Tăng tốc **3–5 lần** cho `advanceWeek` / `simulateWeeks` mà **không đổi kết quả mô phỏng**.
2. Giữ nguyên 100%:
   - tỉ số, timeline sự kiện, đội hình, thay người, thẻ, chấn thương, rating;
   - thứ tự gọi RNG và tính xác định theo seed;
   - schema dữ liệu, UI, worker protocol, cách lưu IndexedDB.
3. Có benchmark và test khoá kết quả trước khi thay đổi.

### 1.3. Không làm (Non-goals)

- Không đổi công thức mô phỏng, xác suất, hay chất lượng trận đấu.
- Không thay đổi định dạng save/export.
- Không thêm worker pool ở giai đoạn này (phương án B, chỉ cân nhắc nếu A chưa đủ nhanh).
- Không đổi UI hay luồng người dùng.

### 1.4. Anti-goals

- Không biến trận AI thành mô phỏng thống kê rút gọn.
- Không bỏ qua trận, không gộp tuần, không đổi lịch.
- Không làm mất chi tiết timeline của bất kỳ trận nào.

---

## 2. Phương án

### Phương án A: Tối ưu in-place trong worker hiện tại (ĐÃ CHỌN)

Chỉ thay cách tính bên trong, không đổi kiến trúc:

- Cache điểm tổng/rating trong một lần chọn đội hình.
- Giữ sẵn danh sách cầu thủ đang thi đấu/dự bị thay vì map/filter mỗi phút.
- Bỏ các mảng tạm khi chọn cầu thủ sút/phạm lỗi/chấn thương.
- Clone cầu thủ nhẹ hơn: chỉ copy `seasonStats`; các trường bất biến trong trận dùng chung.
- Giảm các lượt quét toàn bộ 45.000 cầu thủ mỗi tuần (dùng vòng lặp `for...in`, gộp lượt quét, index fixture super cup).

**Ưu điểm:** giữ nguyên kết quả, rủi ro thấp, không đổi protocol/UI, dự kiến nhanh 3–5 lần.
**Nhược điểm:** không tận dụng nhiều CPU core; nếu world tăng rất mạnh vẫn có thể cần phương án B.

### Phương án B: A + worker pool (HOÃN)

Chia các trận không dùng chung CLB cho nhiều worker. Nhanh thêm khoảng 2–3 lần trên máy nhiều nhân nhưng phức tạp: đồng bộ cập nhật trọng tài, thứ tự áp kết quả, xử lý lỗi worker, giảm lợi ích vì mỗi tuần thường chỉ có 2–3 "làn" trận. Chỉ làm nếu benchmark sau A chưa đạt mục tiêu.

### Phương án C: Fast-sim thống kê cho trận AI (LOẠI)

Nhanh hơn nhiều nhưng làm mất timeline chi tiết và thay đổi kết quả — trái với lựa chọn "giữ nguyên kết quả" của người dùng.

---

## 3. Thiết kế chi tiết

### 3.1. `src/domain/ratings.ts`

- Cho `getPositionRating(player, position, overall?)` nhận điểm tổng đã tính sẵn.
- Thêm helper nội bộ để `lineup.ts` và engine dùng lại cùng một điểm tổng trong một lượt tính.
- Không đổi công thức, không đổi làm tròn.

### 3.2. `src/sim/match/lineup.ts`

- Tính `getOverallRating` một lần cho mỗi cầu thủ trong một lần chọn đội hình.
- Thay `map().sort()[0]` bằng quét tuyến tính chọn phần tử điểm cao nhất.
- Giữ nguyên thứ tự ưu tiên khi điểm bằng nhau (phần tử đứng trước thắng), tương đương stable sort hiện tại.
- Giữ nguyên số lần gọi RNG: chỉ `pickFormation` và các nhánh gọi youth hiện có.

### 3.3. `src/sim/match/engine.ts`

- `SideState` giữ thêm mảng object cầu thủ đang thi đấu và dự bị; cập nhật đồng bộ khi thay người/chấn thương.
- Các hàm `activePlayers`, `keeperOf`, `takeShot`, `commitFoul`, `injurePlayer` dùng mảng có sẵn thay vì map/filter mỗi phút.
- Thay `rng.weighted(array.map(...))` bằng helper chọn theo trọng số không cấp phát mảng, giữ đúng:
  - thứ tự duyệt;
  - một lần gọi `rng.next()` mỗi lần chọn;
  - bỏ qua weight ≤ 0 như hiện tại.
- Chọn nạn nhân chấn thương bằng đếm + một lần `rng.next()`, tương đương `rng.pick(candidates)`.
- `clonePlayer` chỉ copy `seasonStats` và `injury` (nếu cần); các mảng lịch sử và attributes dùng chung vì engine chỉ đọc trong trận.
- Không đổi thứ tự gọi RNG, không đổi công thức.

### 3.4. `src/sim/season/advance.ts`

- `buildClubRosterBuckets` và `recoverPlayers`: dùng `for...in` trên record để tránh tạo mảng 45.000 phần tử mỗi lượt; giữ nguyên điều kiện và thứ tự xử lý.
- Gộp việc xác định CLB có trận vào lượt lọc fixture sẵn có.
- Chỉ cập nhật `state.updatedAt` một lần cuối tuần thay vì mỗi trận.
- Không đổi logic hồi phục, chấn thương, chuyển nhượng, cup.

### 3.5. `src/sim/schedule/supercup.ts`

- Với tuần 1, dựng map fixture super cup một lần thay vì `season.fixtures.find(...)` cho từng cup.

### 3.6. Các điểm không đổi

- `advanceWeek` vẫn gọi đúng thứ tự: simulate từng trận theo ngày/id → apply → recover → transfer/cup/continental/youth.
- Mọi trận vẫn dùng `createRng(`${state.seed}:${fixture.id}`)`.
- Không đổi `Match`, `MatchEvent`, `Lineup`, `Standing`, `GameState`.

---

## 4. Kiểm thử và đo hiệu năng

### 4.1. Golden-master test (bắt buộc)

Trước khi sửa engine, thêm test khoá kết quả hiện tại:

- Tạo world với seed cố định.
- Mô phỏng 3 tuần đầu.
- Hash canonical (SHA-256) của:
  - tất cả fixture đã đấu: tỉ số, trạng thái, matchId;
  - tất cả match: score, duration, lineup, events, stats, playerRatings;
  - player updates: fitness, form, morale, injury, suspension, seasonStats;
  - referee updates;
  - standings.
- Test phải pass với code hiện tại trước khi tối ưu, và tiếp tục pass sau tối ưu.

### 4.2. Benchmark

- Mở rộng `src/test/performance.test.ts` hoặc thêm benchmark riêng:
  - đo 1 tuần và 34 tuần;
  - log thời gian trước/sau;
  - ngưỡng test đủ rộng để không flaky trên CI, nhưng chặt hơn hiện tại.
- Ghi lại số đo thực tế vào báo cáo cuối.

### 4.3. Hồi quy

- Chạy toàn bộ test suite, `typecheck`, `lint`.
- Kiểm tra các test hiện có về engine, lineup, standings, full career, batch simulation.

---

## 5. Rủi ro và cách giảm

| Rủi ro | Cách giảm |
|---|---|
| Vô tình đổi thứ tự RNG → kết quả khác | Golden hash + review từng chỗ gọi RNG |
| Cache rating bị stale do attributes đổi | Cache chỉ trong phạm vi một lần chọn đội hình |
| Chia sẻ mảng lịch sử gây mutate chéo | Chỉ chia sẻ trường engine không mutate; test hồi quy |
| Tối ưu không đủ 3–5 lần | Đo sau từng nhóm thay đổi; nếu thiếu mới cân nhắc phương án B |
| Flaky performance test trên CI | Ngưỡng rộng, log số đo, không assert quá sát |

---

## 6. Việc để builder quyết

- Có thêm helper chọn max chung hay viết cục bộ trong `lineup.ts`.
- Có giữ `applyResultToStandings` trả mảng mới hay tối ưu in-place (chỉ khi đo thấy đáng kể).
- Có tách benchmark thành script riêng hay giữ trong Vitest.
