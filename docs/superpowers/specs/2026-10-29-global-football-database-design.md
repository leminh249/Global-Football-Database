# Global Football Database — Thiết kế giai đoạn 1

- **Ngày:** 2026-10-29
- **Trạng thái:** Chờ duyệt
- **Tên tạm:** Global Football Database
- **Nền tảng:** Web app local-first, không backend, không đăng nhập
- **Mùa dữ liệu giai đoạn 1:** 2025/26
- **Phạm vi:** 5 giải vô địch quốc gia hàng đầu châu Âu + 5 giải hạng 2 + Champions League + Europa League

---

## 1. Mục tiêu

Xây một ứng dụng web mô phỏng thế giới bóng đá nam, trong đó người dùng là **khán giả / người quan sát**, không phải HLV hay chủ CLB:

- Mô phỏng mùa giải theo từng tuần, tổng cộng **34 tuần**.
- Có **chuyển nhượng tự động giữa các CLB AI** trong hai cửa sổ: sau tuần 17 (4 tuần) và sau tuần 34 (8 tuần).
- Xem được **toàn bộ lịch đấu**, kết quả, bảng xếp hạng, thống kê.
- Xem chi tiết từng trận: đội hình, dự bị, bàn thắng, thẻ phạt, chấn thương, thay người, thống kê, HLV, trọng tài.
- Xem profile cầu thủ, HLV, trợ lý, trọng tài; lịch sử CLB, lương, giá trị, hợp đồng, phong độ, lịch sử chuyển nhượng.
- CLB và giải đấu dùng **tên thật, logo thật khi có**; cầu thủ, HLV, trợ lý, trọng tài là **hư cấu**.
- Quốc tịch dùng **flagcdn**, không dùng emoji cờ.
- Lưu dữ liệu bằng **IndexedDB** và **export/import file JSON**, không cần tài khoản.
- Thiết kế dữ liệu để sau này mở rộng lên **211 quốc gia**, nhiều hạng giải, cup châu lục và ĐTQG mà không phải viết lại lõi.

## 2. Ngoài phạm vi giai đoạn 1

Các mục sau không làm trong giai đoạn 1:

- Bóng đá nữ.
- Cầu thủ/HLV/trọng tài thật; toàn bộ nhân sự là hư cấu.
- Người dùng mua bán, quản lý CLB, chọn đội hình, đàm phán hợp đồng.
- Sân 2D/3D, animation trận đấu; chỉ có timeline sự kiện.
- Đăng nhập, tài khoản, backend, multiplayer, đồng bộ đám mây.
- Lịch thi đấu và danh sách tham dự giống chính xác 100% ngoài đời.
- Cúp quốc nội (FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal, Coupe de France).
- Hạng 3 trở xuống và thăng hạng/xuống hạng giữa hạng 2 với hạng 3 (không có trong giai đoạn 1 vì hạng 2 là tầng thấp nhất được mô phỏng).
- ĐTQG, World Cup, Nations League, giao hữu (để giai đoạn 2).
- Mô phỏng tài chính đầy đủ (doanh thu bản quyền, tài trợ, cân đối kế toán).
- Chỉnh sửa dữ liệu trong app.
- Giải thưởng chi tiết ngoài các giải thưởng cơ bản của mùa.

## 3. Cách tiếp cận đã chọn

Ba hướng đã cân nhắc:

1. **Web app local-first** — React + TypeScript + Vite, JSON + logo tải sẵn, Web Worker, IndexedDB, export/import JSON. Không backend, không đăng nhập, deploy static được.
2. **Desktop app** — Tauri + React + SQLite. Lưu dữ liệu lớn tốt hơn nhưng setup nặng, chậm có bản chạy thử.
3. **Web full-stack** — Next.js + database. Cần backend/tài khoản, trái với mục tiêu local-first.

**Đã chọn hướng 1.** Lý do:

- Nhanh nhất để có bản chạy được và dễ chia sẻ.
- Đáp ứng đúng yêu cầu export/import thay vì đăng nhập.
- Với 10 giải quốc nội, khoảng 198 CLB và 5.148 cầu thủ, trình duyệt vẫn xử lý được; file export sẽ lớn hơn mức chỉ 5 giải.
- Phần dữ liệu và engine tách riêng để có thể chuyển sang SQLite/Tauri khi mở rộng 211 quốc gia.

Đánh đổi đã biết: dữ liệu nhiều mùa nằm trong trình duyệt, file export sẽ lớn dần; giai đoạn 1 chấp nhận, giai đoạn mở rộng sẽ tính nén hoặc SQLite.

## 4. Người dùng và luồng chính

### 4.1 Người dùng

Một người chơi đơn, muốn quan sát một thế giới bóng đá tự vận hành:

- Bấm “Mô phỏng tuần” để chạy tất cả trận của tuần.
- Xem kết quả, bảng xếp hạng, tin chuyển nhượng.
- Đi vào CLB, cầu thủ, HLV, trọng tài, trận đấu để xem chi tiết.
- Export file để lưu trữ hoặc chuyển máy; import để tiếp tục.
- Bắt đầu mùa mới sau 8 tuần off-season.

### 4.2 Luồng chính

1. **Bắt đầu:** mở app → tạo career mới (seed ngẫu nhiên hoặc nhập seed) → dữ liệu 10 giải quốc nội (5 giải top + 5 giải hạng 2) được sinh.
2. **Tuần 1–17:** bấm mô phỏng từng tuần; xem kết quả, bảng, trận.
3. **Sau tuần 17:** cửa sổ chuyển nhượng mở 4 tuần (tuần 18–21); các tuần vẫn có trận đấu; AI chuyển nhượng trước/sau mỗi tuần.
4. **Tuần 22–34:** tiếp tục mùa giải; UCL/UEL đi vào knock-out.
5. **Hết tuần 34:** mùa kết thúc; cửa sổ chuyển nhượng 8 tuần; AI gia hạn, mua bán, thay HLV; người dùng xem lịch sử.
6. **Mùa mới:** tuổi tăng, hợp đồng giảm, tài năng trẻ bổ sung, lịch mới, mùa giải mới bắt đầu.
7. **Bất kỳ lúc nào:** export JSON; import lại để tiếp tục.

## 5. Phạm vi dữ liệu giai đoạn 1

### 5.1 Giải đấu

| Giải | Quốc gia | Số CLB | Thể thức |
|---|---|---:|---|
| Premier League | Anh | 20 | 38 vòng, 2 lượt |
| Championship | Anh | 24 | 46 vòng, 2 lượt |
| La Liga | Tây Ban Nha | 20 | 38 vòng, 2 lượt |
| LaLiga Hypermotion | Tây Ban Nha | 22 | 42 vòng, 2 lượt |
| Serie A | Ý | 20 | 38 vòng, 2 lượt |
| Serie B | Ý | 20 | 38 vòng, 2 lượt |
| Bundesliga | Đức | 18 | 34 vòng, 2 lượt |
| 2. Bundesliga | Đức | 18 | 34 vòng, 2 lượt |
| Ligue 1 | Pháp | 18 | 34 vòng, 2 lượt |
| Ligue 2 | Pháp | 18 | 34 vòng, 2 lượt |
| UEFA Champions League | Châu Âu | 36 | League phase 8 trận + knock-out |
| UEFA Europa League | Châu Âu | 36 | League phase 8 trận + knock-out |

Tổng: **198 CLB** trong 10 giải quốc nội (96 CLB giải top + 102 CLB giải hạng 2).

Hạng 2 là tầng thấp nhất được mô phỏng trong giai đoạn 1; không có hạng 3 và không có xuống hạng từ hạng 2.

### 5.2 CLB

- Tên thật, tên ngắn, quốc gia, thành phố, sân vận động, sức chứa, năm thành lập, màu áo, logo.
- Chỉ số danh tiếng, ngân sách chuyển nhượng, quỹ lương.
- Logo: tải sẵn vào project; nếu thiếu ảnh, hiển thị badge chữ cái từ tên CLB, không bịa logo.
- Không dùng cầu thủ thật; đội hình do engine sinh.

### 5.3 Cầu thủ

- **26 cầu thủ/CLB**, tổng khoảng **5.148 cầu thủ**.
- Phân bổ vị trí: 3 thủ môn, 8 hậu vệ, 8 tiền vệ, 7 tiền đạo.
- Độ tuổi 18–36, phân bố quanh 24–28.
- Mỗi cầu thủ có:
  - Tên đầy đủ, tên hiển thị ngắn (tối đa khoảng 20 ký tự), tên thường gọi.
  - Ngày sinh, tuổi, quốc tịch, quốc tịch thứ hai (nếu có), quốc gia sinh.
  - Chiều cao, cân nặng, chân thuận.
  - Vị trí chính, vị trí phụ.
  - Chỉ số: tốc độ, dứt điểm, chuyền, rê bóng, phòng ngự, thể lực, thủ môn, tiềm năng.
  - Giá trị, lương, hợp đồng, phong độ, tinh thần, thể trạng, độ nhạy chấn thương, kỷ luật.
  - Lịch sử CLB, lịch sử chuyển nhượng, lịch sử chấn thương, thống kê mùa.
- **Ngoại binh:** khoảng 30–50% đội hình giải top, 15–35% đội hình hạng 2; tỉ lệ thay đổi theo CLB; ưu tiên các nền bóng đá mạnh:
  - Pháp, Tây Ban Nha, Ý, Đức, Anh, Bồ Đào Nha, Hà Lan, Bỉ, Croatia, Na Uy, Đan Mạch, Thụy Điển, Brazil, Argentina, Uruguay, Colombia, Chile, Mexico, Mỹ, Nhật Bản, Hàn Quốc, Senegal, Bờ Biển Ngà, Morocco, Nigeria, Ghana, Cameroon, Ai Cập, Algeria.
  - Cầu thủ còn lại mang quốc tịch nước của CLB.
- **Cầu thủ nhập tịch:** khoảng 5–8% tổng số cầu thủ:
  - Sinh ở quốc gia khác với quốc tịch thi đấu.
  - Có quốc tịch thứ hai.
  - Tên đầy đủ có thể dài; tên hiển thị vẫn ngắn.
  - Profile hiển thị rõ “nhập tịch” và quốc gia sinh.
- Tên cầu thủ sinh theo pool tên của từng quốc gia, tránh trùng lặp quá nhiều; không cố tạo tên cầu thủ thật.

### 5.4 HLV, trợ lý, trọng tài

- Mỗi CLB có **1 HLV trưởng** và **1 trợ lý HLV** hư cấu; tổng khoảng **396 staff**.
- HLV có: quốc tịch, tuổi, sơ đồ ưa thích, phong cách (tấn công/cân bằng/phòng ngự), chỉ số chiến thuật, động viên, đào tạo trẻ, đàm phán; lương, hợp đồng, lịch sử CLB.
- Trợ lý có profile tương tự, vai trò hỗ trợ; có thể kế nhiệm khi HLV rời đi (tùy chọn đơn giản).
- Chỉ số HLV **có ảnh hưởng thực tế**, không chỉ để hiển thị:
  - Chiến thuật: chọn sơ đồ, đội hình, điều chỉnh trong trận, ảnh hưởng sức mạnh đội.
  - Động viên: ảnh hưởng tinh thần và phong độ ngắn hạn.
  - Đào tạo trẻ: ảnh hưởng tốc độ phát triển cầu thủ trẻ.
  - Đàm phán: ảnh hưởng khả năng ký hợp đồng và mức lương.
  - Trợ lý đóng góp một phần nhỏ vào chiến thuật/động viên; nếu HLV rời đi, trợ lý có thể tạm quyền.
- Khoảng **60 trọng tài** hư cấu:
  - Quốc tịch, tuổi, độ nghiêm khắc, độ ổn định.
  - Số trận, thẻ vàng/trận, thẻ đỏ, penalty đã thổi.
  - Được phân công ngẫu nhiên có trọng số cho các trận.

### 5.5 Quốc gia và cờ

- Toàn bộ **211 quốc gia** được khai báo trong dữ liệu nền, kể cả khi giai đoạn 1 chưa mô phỏng giải của họ.
- Mỗi quốc gia có:
  - Tên tiếng Việt, tên tiếng Anh, mã ISO alpha-2, mã flagcdn, châu lục, liên đoàn, nhóm sức mạnh bóng đá.
  - Pool tên riêng và họ cho các nền bóng đá mạnh.
- Cờ dùng `https://flagcdn.com/w80/{code}.png`; các trường hợp đặc biệt dùng mã `gb-eng`, `gb-sct`, `gb-wls`, `gb-nir`.
- Không dùng emoji cờ. Cờ hiển thị dạng ảnh chữ nhật bo góc, có viền mảnh; nền trắng của lá cờ là một phần lá cờ, không dùng emoji hay icon thay thế.
- Nếu ảnh cờ lỗi, hiển thị mã quốc gia dạng chữ.

### 5.6 Logo giải đấu

- Logo thật cho 10 giải quốc nội (5 top + 5 hạng 2), Champions League, Europa League.
- Tải sẵn vào `public/assets/competitions/`.
- Có manifest nguồn ảnh; nếu thiếu ảnh, hiển thị tên giải + badge chữ.
- Trang “Nguồn dữ liệu” ghi nguồn logo và tuyên bố đây là dự án mô phỏng phi thương mại.

## 6. Mô hình dữ liệu

### 6.1 Tách dữ liệu

- **Static world data:** quốc gia, giải đấu, CLB, logo, tên giải, thể thức. Thay đổi khi cập nhật bộ dữ liệu.
- **Generated career data:** cầu thủ, HLV, trợ lý, trọng tài, lịch, kết quả, bảng, chuyển nhượng, lịch sử. Sinh khi bắt đầu career, thay đổi khi mô phỏng.
- **Save state:** toàn bộ career + metadata phiên bản.

### 6.2 Thực thể chính

| Thực thể | Khóa | Trường chính |
|---|---|---|
| Country | `countryId` | tên, mã ISO, flagcdn, châu lục, liên đoàn, strength, namePools |
| Competition | `competitionId` | tên, tên ngắn, loại, quốc gia, hạng, logo, thể thức, số đội |
| Club | `clubId` | tên, tên ngắn, quốc gia, thành phố, sân, sức chứa, năm thành lập, màu, logo, danh tiếng, ngân sách, hạng đấu, lịch sử thăng/xuống hạng |
| Person | `personId` | họ tên, tên hiển thị, ngày sinh, quốc tịch, quốc tịch 2, nơi sinh, nhập tịch |
| Player | `playerId` | person + vị trí, chỉ số, giá trị, lương, hợp đồng, phong độ, chấn thương, lịch sử |
| Staff | `staffId` | person + vai trò, chỉ số HLV, sơ đồ, lương, hợp đồng, lịch sử |
| Referee | `refereeId` | person + độ nghiêm khắc, thống kê |
| Season | `seasonId` | năm, tuần hiện tại, giai đoạn, giải đấu, lịch, bảng, chuyển nhượng |
| Fixture | `fixtureId` | giải, tuần, ngày, CLB nhà/khách, trạng thái, tỉ số, matchId |
| Match | `matchId` | đội hình, dự bị, HLV, trọng tài, sự kiện, thống kê, thẻ, chấn thương |
| MatchEvent | `eventId` | phút, loại, cầu thủ, cầu thủ liên quan, đội, chi tiết |
| Standing | `standingId` | giải, CLB, trận, thắng, hòa, thua, bàn thắng, bàn thua, điểm, form |
| Transfer | `transferId` | cửa sổ, ngày/tuần, loại, cầu thủ/HLV, từ CLB, đến CLB, phí, lương, trạng thái |
| Career | `careerId` | seed, mùa hiện tại, tuần, giai đoạn, world, history, settings |

### 6.3 Quan hệ chính

- Country 1—n Competition, Club, Player (quốc tịch), Staff, Referee.
- Competition 1—n Fixture, Standing.
- Club 1—n Player, Staff, Fixture (nhà/khách), Transfer.
- Fixture 1—1 Match.
- Match 1—n MatchEvent.
- Player 1—n Transfer, ClubHistory, Injury, SeasonStats.
- Season 1—n Fixture, Standing, Transfer, Match.

### 6.4 Quy ước ID

Dùng ID chuỗi ổn định, có tiền tố:

- `country:eng`, `country:bra`
- `competition:eng-premier-league`
- `club:eng-arsenal`
- `player:<uuid>` hoặc `player:<slug>-<number>`
- `staff:<uuid>`, `referee:<uuid>`
- `season:2025-26`
- `fixture:<season>-<competition>-<round>-<home>-<away>`

ID không phụ thuộc vào thứ tự hiển thị.

### 6.5 Phiên bản schema

- Mọi file export có `schemaVersion`.
- Có hàm migrate từ phiên bản cũ sang phiên bản hiện tại.
- Import sai schema hoặc thiếu trường bắt buộc → báo lỗi rõ ràng, không ghi đè dữ liệu đang có.

## 7. Lịch mùa giải và thể thức

### 7.1 Mùa 34 tuần

- Mùa giải gồm **34 tuần thi đấu** (tuần 1–34).
- Mỗi tuần có slot giữa tuần (thứ 3–5) và cuối tuần (thứ 7–CN).
- Giải 20 đội cần 38 vòng: 34 vòng cuối tuần + 4 vòng giữa tuần.
- Giải 18 đội cần 34 vòng: mỗi tuần một vòng cuối tuần.
- Championship 24 đội cần 46 vòng: 34 vòng cuối tuần + 12 vòng giữa tuần.
- LaLiga Hypermotion 22 đội cần 42 vòng: 34 vòng cuối tuần + 8 vòng giữa tuần.
- Serie B 20 đội cần 38 vòng: 34 vòng cuối tuần + 4 vòng giữa tuần.
- 2. Bundesliga và Ligue 2 18 đội cần 34 vòng: mỗi tuần một vòng cuối tuần.
- Nhiều giải có thể đá giữa tuần trong cùng một tuần; bộ sinh lịch phân bổ slot để không trùng CLB.
- Champions League/Europa League đá giữa tuần.
- Không có trận quốc tế trong giai đoạn 1.

### 7.2 Lịch gợi ý

- Tuần 1–2: khởi động 10 giải quốc nội.
- Tuần 3–17: vòng loại UCL/UEL league phase xen kẽ các tuần lẻ; các vòng quốc nội giữa tuần được xếp vào tuần không có cúp châu Âu cho CLB tham dự; các giải hạng 2 đá giữa tuần theo nhu cầu.
- Tuần 17: mở cửa sổ chuyển nhượng giữa mùa.
- Tuần 18–21: cửa sổ mở; vẫn đá giải quốc nội và vòng knock-out châu Âu.
- Tuần 22–29: knock-out UCL/UEL; giải quốc nội tiếp tục.
- Tuần 30–33: về đích giải quốc nội; bán kết/chung kết châu Âu.
- Tuần 34: vòng cuối giải quốc nội; mùa kết thúc.
- Sau tuần 34: 8 tuần off-season (chuyển nhượng, gia hạn, nghỉ).

Lịch chính xác do bộ sinh lịch quyết định, miễn đảm bảo:

- Mỗi CLB không đá 2 trận trong cùng một ngày.
- Giữa hai trận của một CLB có tối thiểu 2 ngày nghỉ.
- Không trùng slot giữa trận quốc nội và cúp châu Âu của cùng CLB.
- Tổng số vòng mỗi giải đúng thể thức.

### 7.3 Champions League / Europa League

- 36 đội mỗi giải, league phase 8 trận (4 nhà, 4 khách).
- Top 8 vào thẳng vòng 16 đội.
- Hạng 9–24 đá play-off 2 lượt.
- Hạng 25–36 bị loại.
- Knock-out: play-off, vòng 16, tứ kết, bán kết (2 lượt), chung kết 1 trận.
- **Cách phân định thắng thua:** không dùng luật bàn thắng sân khách. Hai lượt hòa tổng tỉ số → hiệp phụ 30 phút → sút luân lưu. Chung kết hòa sau 90 phút → hiệp phụ → sút luân lưu. Timeline và thống kê phải hiển thị được hiệp phụ và loạt luân lưu.
- Giai đoạn 1 dùng các CLB thuộc **5 giải top**; CLB hạng 2 không tham dự cúp châu Âu. Không thêm CLB “khách” từ giải khác. Đây là mô phỏng có kiểm soát, không phải danh sách tham dự thật 100%.
- Suất tham dự mùa đầu chia theo danh tiếng/thứ hạng seed; các mùa sau lấy theo thứ hạng mùa trước. Chi tiết phân bổ nằm trong seed data; một CLB chỉ tham dự một trong hai cúp châu Âu.

### 7.4 Cửa sổ chuyển nhượng

- **Giữa mùa:** mở sau tuần 17, kéo dài 4 tuần (tuần 18–21). Các trận vẫn diễn ra.
- **Hết mùa:** mở sau tuần 34, kéo dài 8 tuần off-season. Không có trận trong 8 tuần này.
- Trong cửa sổ, AI của cả 10 giải có thể mua, bán, gia hạn, ký hợp đồng với HLV.
- Sau 8 tuần off-season, bấm “Bắt đầu mùa mới” để xử lý chuyển mùa và về tuần 1.

### 7.5 Thăng hạng / xuống hạng

- Giữa mỗi giải top và giải hạng 2 cùng quốc gia: **3 CLB xuống hạng** từ giải top, **3 CLB lên hạng** từ giải hạng 2.
- Giải hạng 2:
  - Top 2 lên hạng trực tiếp.
  - Đội xếp 3–6 đá play-off thăng hạng (bán kết + chung kết 1 trận hoặc 2 lượt; builder chọn thể thức đơn giản, cố định).
  - Đội thắng play-off là đội thứ 3 lên hạng.
- Đội xuống hạng từ giải top vào giải hạng 2 tương ứng; đội lên hạng vào giải top tương ứng.
- Giải hạng 2 là tầng thấp nhất được mô phỏng, nên **không có xuống hạng từ hạng 2** trong giai đoạn 1.
- Thăng/xuống hạng xử lý ở cuối off-season, trước khi sinh lịch mùa mới.
- Lịch sử thăng/xuống hạng được lưu và hiển thị trong profile CLB và trang tổng kết mùa.
- Danh tiếng, ngân sách, quỹ lương của CLB thay đổi nhẹ theo hạng đấu.

## 8. Mô phỏng trận đấu

### 8.1 Trước trận

- HLV chọn đội hình theo sơ đồ ưa thích, thể trạng, phong độ, chỉ số, đối thủ.
- Đội hình 11 người, dự bị 7 người, đội trưởng.
- Cầu thủ chấn thương/treo giò không được chọn.
- Trọng tài được phân công.

### 8.2 Trong trận

Mô phỏng 90 phút + bù giờ, theo từng phút hoặc cụm sự kiện. Các sự kiện:

- Bàn thắng, bàn phản lưới, bàn penalty, sút penalty hỏng.
- Thẻ vàng, thẻ vàng thứ hai, thẻ đỏ.
- Chấn thương (nhẹ 1–2 tuần, vừa 3–5 tuần, nặng 6–12 tuần, có thể hết mùa).
- Thay người (tối đa 5; AI thay theo thể trạng, chấn thương, tỉ số).
- Hết hiệp 1, hết trận.
- Hiệp phụ 30 phút và loạt sút luân lưu trong trận knock-out nếu cần.
- Có thể có VAR/penalty check ở mức đơn giản nếu không làm phức tạp engine.

Thống kê trận:

- Kiểm soát bóng, sút, sút trúng đích, phạt góc, lỗi, việt vị, thẻ vàng/đỏ, xG (tùy chọn).
- Tỉ số, đội hình, dự bị, HLV, trọng tài.

### 8.3 Công thức và cân bằng

- Sức mạnh đội hình = tổng có trọng số chỉ số của 11 người + sơ đồ + phong độ + tinh thần + lợi thế sân nhà + đóng góp của HLV/trợ lý.
- Xác suất tấn công/cơ hội dựa trên chênh lệch sức mạnh, lối chơi, thể lực.
- Trọng tài có độ nghiêm khắc ảnh hưởng xác suất thẻ.
- Chấn thương dựa trên thể trạng, độ nhạy chấn thương, phút thi đấu, pha va chạm.
- Kết quả phải hợp lý: đội mạnh thắng nhiều hơn, nhưng vẫn có bất ngờ; không có tỉ số vô lý thường xuyên.
- Engine có bộ test thống kê nhỏ (ví dụ 10.000 trận) để kiểm tra phân bố bàn thắng, thẻ, chấn thương.

### 8.4 Treo giò

- 5 thẻ vàng trong mùa → treo 1 trận.
- Thẻ đỏ trực tiếp → treo 1–2 trận tùy mức độ.
- Treo giò áp dụng cho trận kế tiếp cùng giải; có thể mở rộng sang cúp châu Âu sau.
- Hiển thị rõ trong profile cầu thủ.

### 8.5 Tính xác định

- Mọi trận dùng seed riêng sinh từ: seed career + season + fixture ID.
- Cùng seed và cùng dữ liệu → cùng kết quả.
- Người dùng có thể nhập seed khi tạo career để tái lập thế giới.

### 8.6 Lưu trữ trận

- Lưu sự kiện quan trọng, đội hình, thống kê, thẻ, chấn thương, thay người.
- Không cần lưu từng phút không có sự kiện.
- Timeline hiển thị đầy đủ các sự kiện đã lưu.
- MatchEvent tham chiếu playerId/clubId, không nhân bản dữ liệu cầu thủ.

## 9. Chuyển nhượng

### 9.1 Nguyên tắc

- Chỉ AI chuyển nhượng; người dùng quan sát.
- Chuyển nhượng cầu thủ và HLV.
- Không có CLB nào bị âm quỹ lương hoặc mất quá nhiều cầu thủ ở một vị trí.
- Đội hình luôn duy trì tối thiểu 22 cầu thủ; mục tiêu 26.
- Cầu thủ trẻ có thể được đôn lên từ học viện giả lập khi thiếu người.

### 9.2 Nhu cầu của CLB

AI đánh giá:

- Số lượng và chất lượng theo vị trí.
- Tuổi, tiềm năng, phong độ.
- Hợp đồng sắp hết.
- Ngân sách chuyển nhượng và quỹ lương.
- Danh tiếng CLB, giải đấu, vị trí dự kiến trong đội.
- Nhu cầu thay HLV nếu thành tích kém hoặc hợp đồng hết.

### 9.3 Định giá và đàm phán

- Giá trị cầu thủ dựa trên chỉ số, tuổi, tiềm năng, phong độ, hợp đồng còn lại, danh tiếng.
- Phí chuyển nhượng = giá trị × hệ số (tuổi, hợp đồng, nhu cầu, danh tiếng CLB bán).
- AI có ngân sách; không vượt quá ngân sách chuyển nhượng + quỹ lương.
- Đàm phán đơn giản 1–2 vòng; có thể thất bại.
- Cầu thủ chấp nhận dựa trên danh tiếng CLB, lương, cơ hội ra sân, giải đấu, quốc gia.
- HLV chấp nhận dựa trên danh tiếng, lương, tham vọng CLB, hợp đồng.

### 9.4 Cửa sổ và lịch sử

- Mỗi cửa sổ có danh sách chuyển nhượng hoàn tất, tin tức, chuyển nhượng tiêu biểu (phí cao, CLB lớn, cầu thủ nổi bật).
- Lưu lịch sử chuyển nhượng của cầu thủ/HLV và của CLB.
- Có bộ lọc theo cửa sổ, giải, CLB, loại (cầu thủ/HLV), phí.
- Không có “tin đồn” bắt buộc; có thể thêm news feed đơn giản nếu không làm chậm tiến độ.

### 9.5 Cầu thủ/HLV tự do

- Khi hợp đồng hết hạn và không được gia hạn, người đó vào **danh sách tự do** (free agent pool), không biến mất ngay.
- AI có thể ký cầu thủ/HLV tự do trong cửa sổ chuyển nhượng; chuyển nhượng tự do có phí 0 và vẫn xuất hiện trong lịch sử.
- Cầu thủ tự do trên 33 tuổi, không tìm được CLB sau một mùa, có thể nghỉ hưu.
- Cầu thủ trẻ tự do vẫn ở lại pool để AI ký khi thiếu người.
- Đội hình CLB luôn tối thiểu 22 người; nếu thiếu, AI ưu tiên ký free agent hoặc đôn cầu thủ trẻ lên.

## 10. Nhiều mùa giải

Giai đoạn 1 hỗ trợ nhiều mùa để lịch sử cầu thủ có ý nghĩa.

### 10.1 Lịch sử trước khi bắt đầu career

- Khi tạo career, cầu thủ từ 24 tuổi trở lên có thể có **0–3 mùa giải trước** trong lịch sử cá nhân.
- CLB cũ được chọn từ 198 CLB đang mô phỏng, không cần thêm CLB ngoài dữ liệu.
- Thống kê trước career gồm: mùa, CLB, số trận, bàn thắng, kiến tạo; được sinh có kiểm soát để phù hợp tuổi/vị trí.
- Lịch sử chuyển nhượng trước career có thể có 0–2 lần, nhưng không ảnh hưởng đến ngân sách hiện tại.
- Danh hiệu CLB chỉ tính từ các mùa đã mô phỏng trong career; không cố mô phỏng toàn bộ lịch sử thật của CLB.
- Mục đích: profile cầu thủ 28–32 tuổi không bị trống, nhưng không phải thu thập dữ liệu lịch sử thật.

### 10.2 Kết thúc mùa

- Chốt bảng, vô địch, top scorer, kiến tạo, thủ môn xuất sắc, cầu thủ trẻ xuất sắc (cơ bản).
- Chốt thăng hạng/xuống hạng giữa 5 cặp giải top – hạng 2.
- Lưu ảnh chụp bảng cuối mùa, danh sách vô địch, top scorer, chuyển nhượng, lịch sử CLB/cầu thủ.
- **Giữ đầy đủ timeline của mọi trận trong mọi mùa** để người dùng mở lại trận cũ. Dữ liệu lưu ở dạng gọn (ID + sự kiện), không nhân bản hồ sơ cầu thủ.
- File export sẽ lớn dần theo số mùa; app hiển thị dung lượng ước tính và cảnh báo khi file quá lớn.

### 10.3 Off-season 8 tuần

Sau tuần 34, mùa chuyển sang trạng thái `offseason` với **8 bước tuần rõ ràng**, không gộp thành một nút:

1. Mùa kết thúc, trao giải, chốt lịch sử.
2. Mở cửa sổ chuyển nhượng 8 tuần.
3. Mỗi tuần off-season: AI gia hạn, mua bán cầu thủ/HLV, ký tự do; người dùng xem feed chuyển nhượng và bấm “Tuần tiếp theo”.
4. Hết 8 tuần: xử lý tuổi +1, hợp đồng, nghỉ hưu, bổ sung cầu thủ trẻ, thăng hạng/xuống hạng, ngân sách mới, lịch mùa mới, phân bổ UCL/UEL.
5. Chuyển sang mùa mới, tuần 1.

Quy ước hợp đồng:

- Dùng `contractUntilSeason` (ví dụ 2029) làm nguồn logic chính; ngày cụ thể chỉ để hiển thị.
- Hết hợp đồng được xử lý ở bước 4 của off-season, sau khi cửa sổ chuyển nhượng đóng.
- Cầu thủ/HLV không được gia hạn vào danh sách tự do (mục 9.5).

### 10.4 Phát triển và duy trì đội hình

- Tuổi +1; cầu thủ phát triển hoặc suy giảm theo tuổi/tiềm năng/chỉ số HLV.
- Nghỉ hưu ở độ tuổi 33–38 tùy thể trạng/vị trí.
- Bổ sung cầu thủ trẻ để giữ đội hình 26; nếu CLB thiếu người, ưu tiên free agent trước.
- AI gia hạn, mua bán, thay HLV trong off-season.
- Lịch mùa mới, bảng mới, UCL/UEL mới.
- Có thăng hạng/xuống hạng giữa 5 cặp giải top – hạng 2; tổng số CLB vẫn là 198.
- Hạng 2 là tầng thấp nhất; không có xuống hạng từ hạng 2 và không có hạng 3 trong giai đoạn 1.
- Lịch sử mùa cũ vẫn xem được: bảng chung kết, vô địch, top scorer, chuyển nhượng, lịch sử CLB/cầu thủ, và timeline trận cũ.

## 11. Lưu trữ, export/import

### 11.1 IndexedDB

- Database `gfd`.
- Store `career`: một career đang hoạt động.
- Store `meta`: phiên bản app, lần lưu cuối, seed.
- Autosave sau mỗi hành động lớn: mô phỏng tuần, đóng cửa sổ chuyển nhượng, bắt đầu mùa mới, import.
- Giữ thêm một bản backup gần nhất để phòng lỗi ghi.
- Không dùng localStorage cho dữ liệu lớn.

### 11.2 Export

- Nút “Xuất dữ liệu” tạo file JSON:
  - `schemaVersion`, `appVersion`, `exportedAt`, `seed`, `career`.
- Tên file: `gfd-career-<seed>-<YYYYMMDD>.json`.
- JSON hợp lệ, có thể import lại đầy đủ.
- Có thể export bất cứ lúc nào, kể cả giữa tuần.

### 11.3 Import

- Chọn file JSON hoặc kéo thả.
- Kiểm tra:
  - JSON hợp lệ.
  - Đúng schema, đủ trường bắt buộc.
  - Phiên bản schema được hỗ trợ hoặc migrate được.
  - ID tham chiếu không bị thiếu.
- Hiển thị tóm tắt trước khi ghi đè: seed, mùa, tuần, số CLB/cầu thủ.
- Xác nhận mới ghi đè career hiện tại.
- Lỗi hiển thị rõ, không làm hỏng dữ liệu đang có.

### 11.4 Kích thước

- Dữ liệu giai đoạn 1 ước tính 15–30 MB JSON cho mùa đầu (198 CLB, 5.148 cầu thủ, ~4.100 trận).
- Mỗi mùa mới cộng thêm dữ liệu trận, sự kiện, lịch sử; timeline các mùa cũ được giữ đầy đủ.
- Nhiều mùa có thể tăng lên vài chục MB; hiển thị cảnh báo nếu file quá lớn.
- Không nén ở giai đoạn 1; để ngỏ khả năng JSON nén hoặc SQLite sau.

## 12. Kiến trúc kỹ thuật

### 12.1 Stack

- **React 19 + TypeScript + Vite.**
- **React Router** cho route.
- **Zustand** cho state toàn cục (career, UI).
- **Tailwind CSS** + design tokens cho giao diện.
- **Zod** cho validate seed data và file import.
- **idb** cho IndexedDB.
- **Lucide React** cho icon.
- **Vitest** + React Testing Library cho unit/component test.
- **Playwright** (smoke test) nếu thời gian cho phép.
- Font: bundle font sans-serif (Inter hoặc Geist) để không phụ thuộc mạng.

### 12.2 Web Worker

- Engine mô phỏng là module TypeScript thuần, không phụ thuộc DOM.
- Worker nhận danh sách trận của tuần + dữ liệu CLB/cầu thủ/trọng tài cần thiết.
- Worker trả kết quả trận, sự kiện, thống kê, chấn thương, thẻ, thay đổi thể lực/phong độ.
- Main thread áp kết quả vào state, cập nhật bảng, lưu IndexedDB.
- Không đưa toàn bộ career state qua lại mỗi lần nếu không cần; chỉ gửi dữ liệu tối thiểu cho tuần.
- Nếu engine cần state lớn hơn, có thể chuyển sang worker giữ state; nhưng giai đoạn 1 ưu tiên đơn giản.

### 12.3 Cấu trúc thư mục dự kiến

```text
src/
  app/
    router.tsx
    layout/
  components/
    ui/
    domain/          # Flag, ClubLogo, CompetitionLogo, PlayerRow...
  features/
    dashboard/
    competitions/
    clubs/
    players/
    staff/
    referees/
    matches/
    transfers/
    simulate/
    data/
  domain/
    types.ts
    schema.ts
    constants.ts
    names.ts
  data/
    seed/
      countries.json
      competitions.json
      clubs/
        eng-premier-league.json
        esp-la-liga.json
        ita-serie-a.json
        ger-bundesliga.json
        fra-ligue-1.json
      name-pools/
    assets-manifest.json
  sim/
    engine/
      match.ts
      lineup.ts
      events.ts
      injuries.ts
      standings.ts
      transfers.ts
      season.ts
      schedule.ts
      rng.ts
    worker.ts
  store/
  lib/
  styles/
public/
  assets/
    clubs/
    competitions/
scripts/
  fetch-assets.*
  validate-seed.*
docs/
```

### 12.4 Dữ liệu seed và asset

- Bộ seed 10 giải là dữ liệu tĩnh, có version.
- Logo CLB/giải tải sẵn vào `public/assets`; manifest ghi nguồn.
- Nếu logo lỗi/thiếu, component `ClubLogo`/`CompetitionLogo` fallback sang badge chữ.
- Flag dùng flagcdn runtime; fallback chữ.
- Có script kiểm tra seed: đủ 198 CLB, đúng 26 cầu thủ/CLB sau sinh, không trùng ID, đủ logo fallback.

### 12.5 Không backend

- Không API server, không auth.
- Deploy static (Vercel/Netlify/GitHub Pages/Cloudflare Pages) hoặc chạy `npm run dev` local.
- Dữ liệu người dùng chỉ nằm trên máy họ.

## 13. Giao diện và trải nghiệm

### 13.1 Ngôn ngữ

- UI tiếng Anh.
- Tất cả label, nút, thông báo, empty state và lỗi trong app dùng tiếng Anh; tài liệu này chỉ mô tả bằng tiếng Việt.
- Tên giải/CLB giữ tên gốc tiếng Anh/bản địa.
- Thuật ngữ bóng đá dùng tiếng Anh: “League Table”, “Fixtures”, “Transfers”, “Lineups”, “Bench”, “Yellow Card”.
- Tên quốc gia hiển thị tiếng Anh; dữ liệu có thể lưu thêm tên tiếng Việt nhưng UI dùng tiếng Anh.

### 13.2 Phong cách

- Hướng “bảng dữ liệu thể thao hiện đại”: nền tối xanh navy, chữ trắng ngà, accent xanh lá/emerald, màu CLB làm điểm nhấn.
- Bảng gọn, số tabular, logo nhỏ, cờ nhỏ, khoảng trắng rõ.
- Không dùng gradient rẻ tiền, không icon emoji, không animation thừa.
-Ưu tiên khả năng đọc dữ liệu hơn trang trí.
- Responsive: desktop là chính; tablet/mobile cuộn bảng ngang, không vỡ layout.
- Có light/dark? Giai đoạn 1 chỉ dark theme để giảm phạm vi; có thể thêm light sau.

### 13.3 Điều hướng

Sidebar:

- Tổng quan
- Giải đấu
- CLB
- Cầu thủ
- HLV & trợ lý
- Trọng tài
- Chuyển nhượng
- Lịch đấu
- Dữ liệu

Top bar:

- Mùa + tuần hiện tại
- Nút “Mô phỏng tuần”
- Ô tìm kiếm toàn cục
- Trạng thái cửa sổ chuyển nhượng

### 13.4 Các trang

1. **Tổng quan**
   - Mùa, tuần, giai đoạn.
   - Trận nổi bật tuần này.
   - Bảng xếp hạng thu gọn 10 giải quốc nội.
   - Top scorer.
   - Tin chuyển nhượng tiêu biểu.
   - Nút mô phỏng tuần.

2. **Giải đấu**
   - Danh sách 12 giải (10 giải quốc nội + UCL/UEL).
   - Chi tiết giải: bảng xếp hạng, lịch/kết quả theo vòng, thống kê, danh sách CLB.
   - Giải hạng 2 có bảng thăng hạng và play-off.
   - UCL/UEL: league phase, bảng, nhánh knock-out.

3. **CLB**
   - Danh sách/lọc theo giải.
   - Chi tiết: logo, thông tin, đội hình 26 người, HLV/trợ lý, lịch, lịch sử, danh hiệu mô phỏng từ các mùa đã chơi, lịch sử thăng/xuống hạng.
   - Click cầu thủ → profile.

4. **Cầu thủ**
   - Danh sách 5.148 người, lọc theo giải/CLB/quốc tịch/vị trí/tuổi/giá trị.
   - Tìm kiếm.
   - Profile:
     - Header: tên, cờ, CLB, vị trí, tuổi, giá trị, lương, hợp đồng.
     - Thông tin cá nhân: ngày sinh, nơi sinh, quốc tịch, nhập tịch.
     - Chỉ số.
     - Phong độ 5 trận gần nhất.
     - Thống kê mùa: trận, bàn, kiến tạo, thẻ, chấn thương.
     - Lịch sử CLB: mùa, CLB, trận, bàn, kiến tạo.
     - Lịch sử chuyển nhượng.
     - Lịch sử chấn thương.
     - (Giai đoạn 2) caps/bàn cho ĐTQG.

5. **HLV & trợ lý**
   - Danh sách, profile, CLB hiện tại, lịch sử, chỉ số, hợp đồng.

6. **Trọng tài**
   - Danh sách, profile, số trận, thẻ/trận, thẻ đỏ, penalty.

7. **Trận đấu**
   - Lịch theo tuần/giải.
   - Chi tiết:
     - Header: giải, vòng, ngày, tỉ số, logo CLB.
     - Tab “Diễn biến”: timeline phút, bàn, thẻ, chấn thương, thay người, HLV, trọng tài.
     - Tab “Đội hình”: 11 xuất phát, 7 dự bị, sơ đồ, HLV.
     - Tab “Thống kê”: kiểm soát bóng, sút, trúng đích, phạt góc, lỗi, việt vị, thẻ.
   - Không có sân 2D.

8. **Chuyển nhượng**
   - Trạng thái cửa sổ.
   - Chuyển nhượng tiêu biểu.
   - Tất cả chuyển nhượng, lọc theo CLB/cầu thủ/HLV/giải.
   - Lịch sử theo mùa.

9. **Dữ liệu**
   - Export, import, tạo career mới, seed.
   - Thông tin phiên bản, dung lượng ước tính.
   - Nguồn logo/dữ liệu.

### 13.5 Trạng thái tuần

- Trước khi mô phỏng: hiển thị tuần, số trận, cảnh báo nếu có cửa sổ chuyển nhượng.
- Đang mô phỏng: progress bar, không chặn toàn bộ UI nếu có thể.
- Sau khi mô phỏng: modal/tóm tắt kết quả, cập nhật bảng, nút “Xem kết quả”.
- Nếu tuần 17/34: thông báo mở cửa sổ chuyển nhượng.
- Nếu hết tuần 34: màn hình tổng kết mùa; chuyển sang 8 bước off-season, mỗi bước có feed chuyển nhượng; hết 8 bước thì bắt đầu mùa mới.

### 13.6 Khả năng truy cập

- Bảng có header rõ, scope đúng.
- Ảnh logo có alt text = tên CLB/giải.
- Cờ có alt text = tên quốc gia.
- Không chỉ dùng màu để phân biệt thắng/thua; có ký hiệu/form.
- Focus ring rõ, keyboard dùng được.
- Độ tương phản đủ.
- Số liệu có đơn vị, định dạng số quốc tế (1,234,567).

## 14. Hiệu năng

Mục tiêu giai đoạn 1:

- Mở app lần đầu < 3 giây (không tính tải logo).
- Mô phỏng một tuần 10 giải < 3 giây trên máy laptop trung bình.
- Mô phỏng cả mùa 34 tuần < 90 giây nếu chạy liên tục (không tính thời gian xem).
- Import/export < 8 giây với file 15–30 MB.
- Không giật khi cuộn bảng 5.148 cầu thủ; dùng phân trang hoặc virtual list nếu cần.
- Tìm kiếm có debounce.

Biện pháp:

- Web Worker cho mô phỏng.
- Không lưu dữ liệu trùng lặp trong match events.
- Chỉ lưu sự kiện, không lưu từng phút.
- Memo hóa selector, tránh re-render toàn bộ khi mô phỏng.
- IndexedDB thay vì localStorage.
- Logo dùng kích thước nhỏ, lazy load.

## 15. Kiểm thử và tiêu chí nghiệm thu

### 15.1 Unit test bắt buộc

- Sinh lịch:
  - 20 đội → 38 vòng, mỗi cặp gặp 2 lần, không trùng.
  - 18 đội → 34 vòng.
  - 24 đội → 46 vòng (Championship).
  - 22 đội → 42 vòng (LaLiga Hypermotion).
  - Không có CLB đá 2 trận/ngày.
  - Số trận sân nhà/sân khách cân bằng.
  - Lịch 10 giải không trùng slot của cùng CLB.
- Mô phỏng trận:
  - Luôn có 11 xuất phát, 7 dự bị.
  - Tối đa 5 thay người.
  - Thẻ, chấn thương, bàn thắng có phút hợp lệ.
  - Cùng seed → cùng kết quả.
  - Điểm số, thống kê không âm.
  - Không có cầu thủ chấn thương/treo giò vào sân.
  - Knock-out hòa sau 2 lượt → hiệp phụ → luân lưu; chung kết cũng vậy.
- Bảng xếp hạng:
  - 3 điểm thắng, 1 điểm hòa.
  - Sắp xếp đúng: điểm → hiệu số → bàn thắng → đối đầu (nếu dùng).
- Chuyển nhượng:
  - Chỉ xảy ra trong cửa sổ.
  - Không âm ngân sách.
  - Đội hình tối thiểu 22.
  - Cầu thủ/HLV không thuộc 2 CLB cùng lúc.
  - Free agent vào pool, ký được với phí 0, nghỉ hưu đúng quy tắc.
- Off-season:
  - Đúng 8 bước.
  - Hợp đồng hết hạn, tuổi tăng, nghỉ hưu, bổ sung trẻ, lịch mới, UCL/UEL mới.
  - Timeline trận mùa cũ vẫn mở được sau khi sang mùa mới.
- Thăng hạng/xuống hạng:
  - Đúng 3 xuống/3 lên mỗi cặp giải.
  - Play-off hạng 2 chọn đúng đội thứ 3.
  - Kích thước giải giữ nguyên sau chuyển mùa.
  - CLB lên hạng vào đúng giải top; CLB xuống hạng vào đúng giải hạng 2.
  - Không có CLB nào nằm ở 2 giải.
- Dữ liệu:
  - Đủ 198 CLB, 26 cầu thủ/CLB, 2 staff/CLB.
  - Tên hiển thị <= 20 ký tự.
  - Có cờ flagcdn cho mọi quốc tịch dùng trong game.
- Export/import:
  - Round-trip giữ nguyên state.
  - File sai schema bị từ chối.
  - Migrate phiên bản cũ (nếu có).

### 15.2 Integration test

- Tạo career mới → mô phỏng đủ 34 tuần → tất cả fixture completed, bảng đúng, UCL/UEL có vô địch.
- Mở cửa sổ chuyển nhượng tuần 17 → có chuyển nhượng → đóng sau 4 tuần.
- Hết mùa → 8 tuần off-season → mùa mới → tuổi tăng, lịch mới, thăng hạng/xuống hạng.
- Export → reset → import → state tương đương.

### 15.3 UI smoke test

- Dashboard render.
- Bảng giải đấu render.
- Label/nút chính hiển thị tiếng Anh.
- Club detail → click cầu thủ → player detail.
- Match detail có 3 tab.
- Transfer page có dữ liệu.
- Import file lỗi hiển thị thông báo.

### 15.4 Tiêu chí nghiệm thu giai đoạn 1

1. Chạy được bằng `npm run dev`, không cần backend.
2. Có 10 giải quốc nội (5 top + 5 hạng 2), 198 CLB thật, logo thật hoặc fallback, 26 cầu thủ/CLB.
3. Mô phỏng đủ 34 tuần; bảng xếp hạng và lịch đúng; có thăng hạng/xuống hạng.
4. Có UCL/UEL với 36 đội, league phase + knock-out, có hiệp phụ/luân lưu khi hòa.
5. Có chuyển nhượng cầu thủ/HLV sau tuần 17 và tuần 34; có free agent pool.
6. Xem được match detail đầy đủ timeline, đội hình, dự bị, thẻ, chấn thương, thay người, thống kê, trọng tài; xem lại được trận mùa cũ.
7. Xem được profile cầu thủ với lịch sử CLB, lương, giá trị, hợp đồng, phong độ, chuyển nhượng, chấn thương.
8. Xem được profile CLB, HLV, trợ lý, trọng tài.
9. Export/import JSON hoạt động; autosave IndexedDB; off-season 8 bước và mùa mới hoạt động.
10. UI tiếng Anh, cờ flagcdn, không emoji, responsive cơ bản.
11. Có test cho engine, lịch, chuyển nhượng, off-season, thăng hạng/xuống hạng, import/export.

## 16. Rủi ro và cách giảm

| Rủi ro | Ảnh hưởng | Cách giảm |
|---|---|---|
| Thiếu logo CLB/giải | Giao diện thiếu thẩm mỹ | Fallback badge chữ; manifest logo; chỉ dùng ảnh tải được |
| Bản quyền logo | Pháp lý nếu phân phối | Dự án phi thương mại; ghi nguồn; có thể thay bằng badge nếu cần |
| Dữ liệu 10 giải 2025/26 thay đổi | Sai tên CLB | Ghi rõ mùa dữ liệu; cập nhật seed sau |
| Khối lượng dữ liệu 198 CLB/5.148 cầu thủ | Chậm, file lớn | Đo hiệu năng sớm; phân trang/virtual list; nén/SQLite nếu cần |
| Lịch dày, nhiều vòng giữa tuần | Trùng lịch, quá tải | Bộ sinh lịch có test; giới hạn 1 trận/ngày, 2 ngày nghỉ |
| Sim không cân bằng | Kết quả vô lý | Test thống kê, tinh chỉnh tham số, review 10 mùa |
| File export lớn | Chậm, khó chia sẻ | Cảnh báo dung lượng; nén/SQLite ở giai đoạn sau |
| Trình duyệt hết dung lượng | Mất dữ liệu | Cảnh báo, backup, export định kỳ |
| Scope creep | Trễ | Khóa phạm vi giai đoạn 1; ĐTQG/211 để sau |
| UCL/UEL không đúng danh sách thật | Người dùng thấy thiếu thực tế | Ghi rõ là mô phỏng có kiểm soát; mở rộng giải sau |
| Tên cầu thủ trùng người thật | Hiểu nhầm | Tuyên bố hư cấu; pool tên ngẫu nhiên; không dùng tên cầu thủ thật |
| Web Worker lỗi/treo | Không mô phỏng được | Engine thuần, test, timeout, fallback main thread nếu cần |

## 17. Mở rộng giai đoạn 2 và 3

### 17.1 Giai đoạn 2 — ĐTQG

- 211 ĐTQG, HLV hư cấu, quốc tịch flagcdn.
- Danh sách triệu tập theo phong độ, quốc tịch, độ tuổi.
- Lịch thi đấu quốc tế xen kẽ mùa CLB (international breaks).
- World Cup, giải vô địch châu lục, Nations League, giao hữu.
- Caps/goals, lịch sử ĐTQG trong profile cầu thủ.
- Cầu thủ nhập tịch đủ điều kiện theo quốc tịch thứ hai.
- Cần mở rộng lịch 34 tuần hoặc thêm tuần quốc tế; thiết kế lịch phải tính từ đầu.

### 17.2 Giai đoạn 3 — 211 quốc gia, nhiều hạng giải

- Mở rộng seed data theo quốc gia; giải thật, CLB thật khi có logo/dữ liệu.
- Hạng 3 trở lên cho các nước có đủ dữ liệu; mở rộng thăng hạng/xuống hạng xuống hạng 3 (giai đoạn 1 đã có hạng 2).
- Cúp châu lục: Champions League, Europa League, Conference League, Copa Libertadores, AFC Champions League, CAF Champions League, CONCACAF Champions Cup, OFC Champions League.
- Cup quốc nội nếu có dữ liệu.
- Cơ chế xếp lịch cho hàng chục nghìn trận/năm; có thể cần SQLite/Tauri hoặc nén dữ liệu.
- Data pipeline cho logo/dữ liệu; fallback tên khi thiếu ảnh.

## 18. Quyết định đã chốt và việc để builder

### 18.1 Đã chốt với người dùng

- Web app local-first, React + TypeScript + Vite, không backend, không đăng nhập.
- 5 giải top + 5 giải hạng 2 trong giai đoạn 1.
- 26 cầu thủ/CLB; có ngoại binh từ nền bóng đá mạnh; có cầu thủ nhập tịch tên dài.
- Trận đấu chỉ có timeline chi tiết, không sân 2D.
- CLB thật, logo thật khi có; thiếu ảnh thì chỉ hiện tên/badge.
- Cờ flagcdn, không emoji.
- Export/import JSON thay cho đăng nhập.
- Mùa 34 tuần; chuyển nhượng sau tuần 17 (4 tuần) và sau tuần 34 (8 tuần).
- Có thăng hạng/xuống hạng giữa giải top và giải hạng 2.
- UI tiếng Anh.
- Mục tiêu là mô phỏng/khán giả, không quản lý CLB.

### 18.2 Đề xuất của người viết, người dùng có thể sửa

- Mùa dữ liệu 2025/26.
- UCL/UEL 36 đội lấy từ 5 giải top; không dùng danh sách tham dự thật 100%.
- Dark theme.
- Hỗ trợ nhiều mùa, có thăng hạng/xuống hạng; hạng 2 là tầng thấp nhất, không có hạng 3.
- 3 CLB xuống hạng từ giải top, 3 CLB lên hạng từ giải hạng 2 mỗi mùa; hạng 2 có play-off thăng hạng.
- Chỉ có 1 HLV trưởng + 1 trợ lý/CLB.
- 60 trọng tài.
- Không có cúp quốc nội giai đoạn 1.
- Không có ĐTQG giai đoạn 1.
- Không có light theme giai đoạn 1.
- Không có tin đồn chuyển nhượng bắt buộc; có thể thêm nếu đơn giản.
- Chỉ số HLV/trợ lý có ảnh hưởng thực tế đến đội hình, kết quả, phát triển cầu thủ và chuyển nhượng.
- Giữ timeline đầy đủ của mọi trận trong mọi mùa; file export tăng theo số mùa.
- Knock-out hòa: hiệp phụ + luân lưu, không dùng bàn thắng sân khách.
- Có free agent pool; cầu thủ/HLV hết hợp đồng không biến mất ngay.
- Off-season gồm 8 bước tuần rõ ràng; xử lý tuổi/hợp đồng/nghỉ hưu/youth intake ở cuối 8 bước.
- Cầu thủ 24+ có 0–3 mùa lịch sử trước career, dùng CLB trong 198 CLB hiện có.

### 18.3 Builder tự quyết

- Thư viện UI cụ thể, cấu trúc component, design token.
- Cách tải logo (script hay thủ công), nguồn ảnh cụ thể.
- Bộ tham số engine (tỉ lệ bàn thắng, thẻ, chấn thương) sau khi test.
- Cách chia module, tên hàm, chi tiết schema.
- Cách phân bổ suất UCL/UEL cụ thể trong seed.
- Cách xếp các vòng giữa tuần cho 10 giải.
- Thể thức play-off thăng hạng cụ thể (1 trận hay 2 lượt).
- Có dùng virtual list hay phân trang.
- Có thêm news feed đơn giản hay không.

## 19. Câu hỏi mở

Không còn câu hỏi nào chặn việc lập kế hoạch. Các điểm chưa chốt đã được đưa vào mục 18.2 (người dùng có thể sửa khi duyệt) hoặc 18.3 (builder tự quyết).

---

## Phụ lục A — Ví dụ dữ liệu CLB

```json
{
  "id": "club:eng-arsenal",
  "name": "Arsenal",
  "shortName": "Arsenal",
  "countryId": "country:eng",
  "city": "London",
  "stadium": "Emirates Stadium",
  "capacity": 60704,
  "founded": 1886,
  "colors": { "primary": "#EF0107", "secondary": "#FFFFFF" },
  "logo": "/assets/clubs/eng-arsenal.png",
  "reputation": 88,
  "transferBudget": 120000000,
  "wageBudget": 2200000
}
```

## Phụ lục B — Ví dụ cầu thủ

```json
{
  "id": "player:ng-001",
  "firstName": "Mateo",
  "lastName": "Ferreira da Silva",
  "displayName": "M. Ferreira",
  "fullName": "Mateo Ferreira da Silva",
  "birthDate": "2001-04-18",
  "nationalityId": "country:por",
  "secondNationalityId": "country:bra",
  "birthCountryId": "country:bra",
  "naturalized": true,
  "position": "CM",
  "secondaryPositions": ["AM"],
  "foot": "right",
  "heightCm": 181,
  "weightKg": 74,
  "attributes": {
    "pace": 78,
    "shooting": 72,
    "passing": 84,
    "dribbling": 80,
    "defending": 65,
    "physical": 74,
    "goalkeeping": 10,
    "potential": 86
  },
  "value": 42000000,
  "salary": 90000,
  "contractUntilSeason": 2029,
  "form": 7.4,
  "morale": 78,
  "fitness": 92,
  "injuryProneness": 32,
  "discipline": 61
}
```

## Phụ lục C — Ví dụ sự kiện trận

```json
{
  "id": "event:match-001-67",
  "matchId": "match:2025-26-ucl-r1-ars-che",
  "minute": 67,
  "type": "goal",
  "clubId": "club:eng-arsenal",
  "playerId": "player:eng-014",
  "relatedPlayerId": "player:eng-008",
  "detail": "Right-footed shot from inside the box",
  "scoreAfter": { "home": 2, "away": 1 }
}
```
