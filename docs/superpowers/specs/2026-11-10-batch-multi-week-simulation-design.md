# Thiết kế: Mô phỏng nhiều tuần tốc độ cao (Batch Multi-Week Simulation)

- **Ngày:** 2026-11-10
- **Trạng thái:** Đã hoàn thiện — Chờ phê duyệt của người dùng
- **Phạm vi:** Worker protocol, Worker simulation loop, SimulationClient progress callbacks, CareerStore batch runner, TopBar UI

---

## 1. Mục tiêu và Lý do (Intent & Why)

### 1.1. Bối cảnh & Lý do
Hiện tại người dùng chỉ có thể bấm mô phỏng từng tuần một (`Simulate week`). Mỗi lần bấm, ứng dụng gửi message sang Web Worker, worker chạy 1 tuần, serialize trả toàn bộ `GameState` khổng lồ (~27.000 cầu thủ, hàng ngàn trận đấu) về main thread, lưu vào IndexedDB và re-render lại toàn bộ UI. 

Nếu người dùng muốn theo dõi nhanh tiến trình mùa giải hoặc mô phỏng cả mùa (34 vòng đấu chính hoặc 42 tuần gồm cả kỳ chuyển nhượng hè off-season), việc bấm 34–42 lần là vô cùng mất thời gian và hệ thống bị nghẽn nặng nề do I/O và structured cloning lặp đi lặp lại.

### 1.2. Mục tiêu (Goals)
1. **Mô phỏng tùy biến số tuần (hoàn toàn linh hoạt):** Người dùng có thể nhập bất kỳ số tuần nguyên dương nào mà họ muốn (ví dụ: gõ số 2 để mô phỏng 2 tuần, gõ số 3 để mô phỏng 3 tuần, gõ 10, 34, 42...). Không bị cố định một số cứng nào, kết hợp các nút chọn nhanh (presets) để điền nhanh các mốc phổ biến.
2. **Quy tắc dừng thông minh:**
   - **Mùa giải chính (Regular season):** Nếu người dùng mô phỏng đến hết 34 vòng (hoặc nhập số tuần lớn nhưng không bật kèm off-season), hệ thống tự động dừng ở cuối tuần 34 (kết thúc mùa giải chính, chuyển sang phase `offseason`, tuần `0/8`). Việc này đảm bảo người chơi có thể dừng lại xem bảng xếp hạng chung cuộc, các danh hiệu và tự tay quản lý chuyển nhượng mùa hè.
   - **Mô phỏng cả mùa (42 tuần / kèm Off-season):** Hệ thống sẽ mô phỏng xuyên suốt 34 vòng đấu chính + 8 tuần off-season (tổng 42 tuần) và **dừng lại ở Tuần thứ 8 của Off-season** (`offseasonWeek === 8`).
     - Người dùng có thể xem lại toàn bộ thị trường chuyển nhượng hè, biến động đội hình, kết quả play-off thăng/xuống hạng.
     - Tại tuần 8, nút "Start next season" sẵn sàng để người dùng bấm chuyển mùa. Khi bấm, hệ thống sẽ tự động hoàn tất thăng hạng/xuống hạng và sắp xếp toàn bộ lịch thi đấu của mùa giải mới (các giải VĐQG domestic, cúp C1/C2/C3 UCL/UEL/UECL, Cúp Quốc gia, Siêu cúp và Youth League).
   - **Khi đang ở Off-season:** Cho phép nhập số tuần off-season còn lại (tối đa `8 - offseasonWeek`) để mô phỏng nhanh qua kỳ nghỉ hè đến tuần 8.
3. **Tốc độ tối đa (High Performance):**
   - Vòng lặp mô phỏng chạy hoàn toàn trong bộ nhớ RAM của Web Worker (`heldState`).
   - Không clone GameState khổng lồ qua lại giữa các luồng ở mỗi tuần trung gian.
   - Không ghi IndexedDB ở các tuần trung gian — chỉ lưu DB đúng **1 lần duy nhất** sau khi kết thúc cả chuỗi mô phỏng.
   - Worker stream các event tiến độ gọn nhẹ (`type: 'progress'`, chỉ chứa số tuần và nhãn hiển thị, không chứa GameState) để UI hiển thị thanh tiến độ mượt mà mà không gây nghẽn render.
4. **Bảo toàn dữ liệu & Tính tất định:**
   - Kết quả mô phỏng, thị trường chuyển nhượng mùa đông (tuần 18–21), cúp quốc gia, cúp châu lục, phát triển cầu thủ và chuyển nhượng hè hoàn toàn giống hệt và nhất quán như khi mô phỏng từng tuần.

### 1.3. Non-Goals & Anti-Goals
- **Non-goals:** Không thay đổi thuật toán tính toán trận đấu (`simulateMatch`), không làm thay đổi thể thức giải đấu.
- **Anti-goals:** Không serialize GameState giữa các tuần; không ghi IndexedDB trung gian; không khóa cứng luồng UI (main thread) khi chạy nhiều tuần.

---

## 2. Các phương án kiến trúc & Đánh đổi (Approaches)

### Phương án A: In-Worker Batch Simulation + Progress Streaming + Single Commit (ĐÃ CHỌN)
- **Cơ chế:** Thêm lệnh `simulate-weeks` vào Web Worker. Worker chạy vòng lặp tuần tự trực tiếp trên `heldState` trong RAM, định kỳ postMessage progress nhẹ (`{ type: 'progress', currentStep, totalSteps, label }`), sau đó mới trả về `GameState` hoàn chỉnh và lưu DB 1 lần.
- **Ưu điểm:** Tốc độ nhanh nhất (giảm hơn 90% thời gian so với chạy rời rạc), UI mượt mà có progress bar, dữ liệu lưu an toàn nguyên vẹn.
- **Đánh đổi:** Cần mở rộng `SimulationClient` để hỗ trợ nhận progress callback trước khi promise của request kết thúc.

### Phương án B: Main-Thread Async Loop (LOẠI)
- **Cơ chế:** Luồng chính dùng vòng lặp `for` gọi `advanceWeek()` nhiều lần, chỉ hoãn lưu DB.
- **Lý do loại:** Vẫn phải structured clone toàn bộ GameState qua IPC worker 34–42 lần, gây tốn CPU và chậm gấp 3–4 lần so với Phương án A.

### Phương án C: Headless Fast-Sim rút gọn dữ liệu trận (LOẠI)
- **Lý do loại:** Làm mất chi tiết sự kiện trận đấu và làm lệch tính toán engine so với chế độ thường.

---

## 3. Thiết kế chi tiết (Detailed Design)

### 3.1. Worker Protocol (`src/sim/workerProtocol.ts`)
Mở rộng giao thức giao tiếp với Worker:

```ts
export type SimulationCommand =
  | { type: 'new-game'; seed: string }
  | { type: 'advance-week'; state?: GameState }
  | { type: 'advance-offseason'; state?: GameState }
  | { type: 'start-season'; state?: GameState }
  | {
      type: 'simulate-weeks';
      weeks: number;
      includeOffseason?: boolean; // true nếu muốn chạy tiếp qua 8 tuần off-season (dừng ở tuần 8)
      state?: GameState;
    };

export type SimulationProgressMessage = {
  id: number;
  type: 'progress';
  currentStep: number;
  totalSteps: number;
  currentWeek: number;
  phase: 'regular' | 'offseason';
  label: string;
};
```

### 3.2. Xử lý trong Web Worker (`src/sim/worker.ts`)
Bổ sung hàm điều phối `simulateWeeksBatch`:
- Nhận `request.weeks` và `includeOffseason`.
- Vòng lặp chạy tối đa `weeks` bước:
  - Nếu `season.phase === 'regular'`:
    - Gọi `advanceWeek(heldState)`.
    - Phát progress: `Tuần ${season.currentWeek}/34` (hoặc `Đã hoàn thành vòng 34`).
    - Nếu vừa kết thúc tuần 34, `season.phase` sẽ chuyển thành `'offseason'` (với `offseasonWeek = 0`):
      - Nếu `!includeOffseason`: Dừng ngay vòng lặp tại đây để người chơi quản lý mùa hè!
  - Nếu `season.phase === 'offseason'`:
    - Nếu `season.offseasonWeek < 8`:
      - Gọi `advanceOffseasonWeek(heldState)`.
      - Phát progress: `Tuần nghỉ hè ${season.offseasonWeek}/8 (Chuyển nhượng)`.
    - Nếu `season.offseasonWeek >= 8`:
      - Đã hoàn thành toàn bộ 8 tuần off-season! Dừng vòng lặp tại đây (không tự động gọi `startNextSeason`) để người chơi kiểm tra toàn bộ dữ liệu chuyển nhượng, biến động đội hình và thăng/xuống hạng trước khi bấm "Start next season".
- Kết thúc vòng lặp: Gửi response chuẩn `{ id, ok: true, state: heldState }`.

### 3.3. Simulation Client (`src/lib/simulationClient.ts`)
- Mở rộng method `request`:
  `request(command: SimulationCommand, onProgress?: (progress: SimulationProgressMessage) => void): Promise<SimulationResponse>`
- Khi worker gửi message:
  - Nếu `data.type === 'progress'`: tìm pending request theo `id` và gọi callback `onProgress(data)`. Không resolve/xóa pending request.
  - Nếu response thông thường (`ok: true | false`): resolve/reject và xóa pending request như cũ.

### 3.4. Career Store (`src/store/careerStore.ts`)
- Thêm trường vào store:
  ```ts
  simulationProgress: {
    current: number;
    total: number;
    label: string;
  } | null;
  ```
- Thêm action:
  ```ts
  simulateWeeks(weeks: number, includeOffseason?: boolean): Promise<void>;
  ```
- Trong `simulateWeeks`:
  - Set `status = 'simulating'`, khởi tạo `simulationProgress`.
  - Gọi `simulationClient.request({ type: 'simulate-weeks', weeks, includeOffseason }, (progress) => { set({ simulationProgress: { current: progress.currentStep, total: progress.totalSteps, label: progress.label } }); })`.
  - Khi hoàn thành:
    - `set({ career: next, simulationProgress: null, status: 'ready' })`.
    - Lưu World vào IndexedDB đúng 1 lần (`saveWorld` / `saveCareer`).

### 3.5. Giao diện Người dùng (`src/app/layout/TopBar.tsx`)
Tại khu vực nút hành động mô phỏng:
1. **Khi ở mùa giải chính (`regular season`):**
   - Ô nhập số tuần `[ 1 ]` (min 1, max 42).
   - Nút chọn nhanh (quick preset chips):
     - `+1 tuần`
     - `Hết vòng 34` (tự động tính số tuần còn lại: `34 - season.currentWeek + 1`)
     - `Hết cả mùa (kèm Off-season)` (tự động tính: `(34 - season.currentWeek + 1) + 8`, tự động tích checkbox kèm Off-season)
   - Checkbox nhỏ: `Kèm Off-season` (mặc định tắt; tự động bật khi bấm preset hết mùa hoặc khi nhập số tuần > số tuần regular còn lại).
   - Nút bấm chính:
     - Khi sẵn sàng: Icon Play + `Simulate {weeks} week{s}`.
     - Khi đang mô phỏng: Icon loading xoay tròn + `Simulating… ({current}/{total})` kèm thanh ProgressBar mỏng màu thương hiệu chạy ngang dưới TopBar.
2. **Khi ở giai đoạn Off-season (tuần 0 đến 7):**
   - Ô nhập số tuần off-season còn lại (1 đến `8 - season.offseasonWeek`).
   - Preset chips: `+1 tuần`, `Hết off-season` (`8 - season.offseasonWeek` tuần).
   - Nút bấm: `Simulate {weeks} off-season week{s}`.
3. **Khi Off-season đã hoàn thành (tuần 8/8):**
   - Ẩn ô input mô phỏng.
   - Hiển thị nút bấm nổi bật: `Start next season` (với icon `CalendarPlus`).
   - Khi bấm, gọi `startNextSeason()`: thực hiện chuyển mùa, rollover hợp đồng/giải nghệ/cầu thủ trẻ, phân hạng thăng/xuống hạng, và tự động sắp xếp toàn bộ lịch thi đấu mới cho mọi giải đấu (domestic, UCL, UEL, UECL, cups, supercups, youth leagues).

---

## 4. Kế hoạch Kiểm thử (Test Plan)

1. **Worker & Protocol Unit Tests (`src/sim/worker.test.ts` & `src/lib/simulationClient.test.ts`):**
   - Test `simulate-weeks` chạy 1 tuần cho kết quả trùng khớp với `advance-week`.
   - Test `simulate-weeks` chạy 5 tuần: `season.currentWeek` tăng 5 tuần, các trận đấu được hoàn thành.
   - Test dừng ở tuần 34 khi `includeOffseason: false`: chạy từ tuần 30 với `weeks = 10`, dừng chính xác tại tuần 34 (`phase === 'offseason'`, `offseasonWeek === 0`).
   - Test mô phỏng trọn vẹn 42 tuần (`includeOffseason: true`): chạy từ tuần 1 qua 34 vòng giải chính và 8 tuần off-season, dừng chính xác tại `offseasonWeek === 8`.
   - Test progress streaming: callback nhận đúng chuỗi event tăng dần từ 1 đến `totalSteps`.
2. **Store Tests (`src/store/careerStore.test.ts`):**
   - Test gọi `simulateWeeks`: `simulationProgress` được cập nhật liên tục.
   - Xác nhận `saveWorld` chỉ được gọi **đúng 1 lần** sau khi batch hoàn tất.
3. **Component Tests (`src/app/layout/TopBar.test.tsx`):**
   - Test render ô nhập, các nút preset chip điền đúng số tuần còn lại.
   - Test bấm `Simulate`: trigger action `simulateWeeks`, hiển thị trạng thái loading và tiến độ.
   - Test khi `offseasonWeek === 8`: hiển thị nút `Start next season`.
4. **Hệ thống hiện có:**
   - Chạy toàn bộ test suite (`npm test -- --run`) đảm bảo 245/245 tests tiếp tục pass 100%.

---

## 5. Quyết định Kỹ thuật (Builder Calls)
- Cấu hình layout TopBar: Các nút preset và ô input được nhóm gọn gàng trong một form inline với flex-wrap thân thiện trên mọi kích thước màn hình.
- Progress bar sử dụng component `ProgressBar` hiện có của hệ thống (`src/components/ui/ProgressBar.tsx`) hoặc đường viền tiến độ thanh mảnh màu accent.
