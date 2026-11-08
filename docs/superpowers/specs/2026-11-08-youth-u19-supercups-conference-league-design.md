# Design Specification: U19 Youth System, Domestic & European Super Cups, Conference League, and Youth League

**Date:** 2026-11-08  
**Status:** In Review  
**Author:** Antigravity  

---

## 1. Mục tiêu & Phạm vi (Goals & Scope)

### 1.1. Mục tiêu chính
1. **Logo chính thức thực tế (Real Logos)**:
   - Cung cấp logo vector SVG chính thức, chi tiết, sắc nét cho 13 giải đấu cúp/siêu cúp:
     - 5 Cúp Quốc Gia: FA Cup, Copa del Rey, Coupe de France, DFB-Pokal, Coppa Italia.
     - 5 Siêu Cúp Quốc Gia: Community Shield (Anh), Supercopa de España (TBN), DFL-Supercup (Đức), Trophée des Champions (Pháp), Supercoppa Italiana (Ý).
     - UEFA Conference League (Cúp C3 châu Âu).
     - UEFA Super Cup (Siêu cúp châu Âu).
     - UEFA Youth League (Giải vô địch trẻ châu Âu).
2. **Hệ thống các giải Siêu Cúp & Conference League**:
   - Thêm 5 giải Siêu Cúp Quốc Gia và 1 Siêu Cúp Châu Âu: Thi đấu **1 trận chung kết duy nhất** ở tuần khai màn mùa giải (Tuần 1).
     - Siêu Cúp Quốc Gia: ĐKVĐ Giải VĐQG vs ĐKVĐ Cúp Quốc Gia. (Nếu cú đúp danh hiệu, á quân VĐQG sẽ tham dự).
     - Siêu Cúp Châu Âu: ĐKVĐ Champions League vs ĐKVĐ Europa League.
   - Thêm giải đấu **UEFA Conference League**: Thể thức Continental League Phase và Knockout tương tự Champions League & Europa League.
3. **Hệ thống đội trẻ U19 (Academy System)**:
   - Mỗi CLB có thêm 23 cầu thủ U19 (tuổi 15–19, vị trí cân đối: 3 GK, 7 DEF, 7 MID, 6 FWD; gồm cầu thủ bản địa, ngoại binh và nhập tịch).
   - Trên giao diện chi tiết CLB (`ClubPage.tsx`), hiển thị bộ chuyển đổi Tab giữa **"Đội một (26)"** và **"Đội U19 (23)"**.
4. **Cơ chế đôn U19 lên Đội một khi có chấn thương**:
   - Trong engine xếp đội hình (`lineup.ts`), khi đội 1 có cầu thủ chấn thương ở một vị trí cụ thể (GK, DEF, MID, FWD), engine sẽ có khả năng đôn cầu thủ U19 xuất sắc nhất ở vị trí tương ứng lên danh sách đăng ký thi đấu của đội một.
5. **Giải đấu UEFA Youth League**:
   - Dành riêng cho các đội U19 (chỉ cầu thủ có `squad === 'u19'` mới được đưa vào sân).
   - Danh sách CLB tham dự thay đổi hàng mùa, liên kết theo các đội bóng giành vé dự UEFA Champions League.

---

## 2. Mô hình Dữ liệu (Data Model Changes)

### 2.1. Cập nhật `Player` trong `src/domain/types.ts` & `src/domain/schema.ts`
```typescript
export type SquadType = 'senior' | 'u19';

export interface Player {
  // ... các trường hiện có
  squad?: SquadType; // Mặc định là 'senior' nếu không khai báo để tương thích ngược
}
```
Zod schema trong `src/domain/schema.ts`:
```typescript
squad: z.enum(['senior', 'u19']).default('senior')
```

### 2.2. Danh sách các giải đấu mới (`src/data/seed/competitions.json`)
Bổ sung các giải đấu:
- `competition:uefa-conference-league`: `type: 'continental'`, `format: 'continental_league_phase'`, `teamCount: 36`.
- `competition:uefa-super-cup`: `type: 'continental'`, `format: 'single_match_final'`, `teamCount: 2`.
- `competition:eng-community-shield`: `type: 'domestic_super_cup'`, `countryId: 'country:eng'`, `teamCount: 2`.
- `competition:esp-supercopa`: `type: 'domestic_super_cup'`, `countryId: 'country:esp'`, `teamCount: 2`.
- `competition:ger-supercup`: `type: 'domestic_super_cup'`, `countryId: 'country:ger'`, `teamCount: 2`.
- `competition:ita-supercoppa`: `type: 'domestic_super_cup'`, `countryId: 'country:ita'`, `teamCount: 2`.
- `competition:fra-trophee-des-champions`: `type: 'domestic_super_cup'`, `countryId: 'country:fra'`, `teamCount: 2`.
- `competition:uefa-youth-league`: `type: 'youth'`, `format: 'knockout'`, `teamCount: 32`.

### 2.3. Cập nhật `CompetitionType` & `CompetitionFormat`
Trong `src/domain/types.ts`:
```typescript
export type CompetitionType = 'league' | 'domestic_cup' | 'domestic_super_cup' | 'continental' | 'continental_super_cup' | 'youth';
export type CompetitionFormat = 'round_robin' | 'domestic_knockout' | 'continental_league_phase' | 'single_match_final' | 'youth_knockout';
```

---

## 3. Kiến trúc Mô phỏng & Logic (Simulation & Engine Logic)

### 3.1. Tạo thế giới mới (`src/sim/generation/world.ts` & `players.ts`)
- Hàm `generatePlayersForClub` mở rộng:
  - Sinh 26 cầu thủ Đội một (`squad: 'senior'`, tuổi 19–35).
  - Sinh 23 cầu thủ Đội U19 (`squad: 'u19'`, tuổi 15–19):
    - Cấu trúc: 3 GK, 7 DEF, 7 MID, 6 FWD.
    - Quốc tịch: 70% bản địa, 20% ngoại binh, 10% nhập tịch / song tịch.
    - Tiềm năng phát triển (`potential`) cao hơn chỉ số hiện tại (`overall`).

### 3.2. Bộ lọc cầu thủ theo đội (`src/domain/selectors.ts`)
```typescript
export function getClubPlayers(
  players: Record<PlayerId, Player>,
  clubId: ClubId,
  squad?: SquadType,
): Player[] {
  return Object.values(players).filter(
    (p) => p.clubId === clubId && !p.retired && (squad ? (p.squad ?? 'senior') === squad : (p.squad ?? 'senior') === 'senior')
  );
}

export function getClubYouthPlayers(
  players: Record<PlayerId, Player>,
  clubId: ClubId,
): Player[] {
  return Object.values(players).filter(
    (p) => p.clubId === clubId && !p.retired && p.squad === 'u19'
  );
}
```

### 3.3. Cơ chế đôn U19 khi đội một chấn thương (`src/sim/match/lineup.ts`)
- Khi xếp đội hình cho trận đấu của Đội một:
  - Nếu số cầu thủ khỏe mạnh của Đội một ở một tuyến (GK, DEF, MID, FWD) không đủ biên chế xuất phát hoặc ghế dự bị (do chấn thương / thẻ phạt):
  - Lấy danh sách cầu thủ U19 của CLB (`getClubYouthPlayers`), chọn cầu thủ có chỉ số tốt nhất ở tuyến đó đưa vào danh sách đăng ký thi đấu trận đó.
  - Khi thi đấu ở Đội một, cầu thủ U19 nhận ratings trận đấu, số phút thi đấu và thống kê bình thường.

### 3.4. Mô phỏng Youth League (`src/sim/schedule/youth.ts` & `advance.ts`)
- Các trận đấu thuộc `competition:uefa-youth-league`:
  - Đội hình ra sân **bắt buộc** lấy từ `getClubYouthPlayers(state.players, clubId)`.
  - Không cho phép cầu thủ senior thi đấu giải trẻ.

### 3.5. Mô phỏng Super Cup (`src/sim/schedule/supercup.ts`)
- Diễn ra vào **Tuần 1** của mùa giải:
  - 5 trận Siêu cúp quốc gia.
  - 1 trận Siêu cúp châu Âu (UEFA Super Cup).
  - Nếu hòa sau 90 phút: đá hiệp phụ và sút luân lưu (đã có trong `knockout.ts`).
  - Đội chiến thắng được cộng danh hiệu vào `Honors` của CLB.

---

## 4. Giao diện Người dùng (UI / UX Enhancements)

1. **Trang chi tiết CLB ([`ClubPage.tsx`](file:///d:/global-football-database/src/features/clubs/ClubPage.tsx))**:
   - Thêm Tabs con trong mục Squad: `[Đội một (26) | Học viện U19 (23)]`.
   - Hiển thị đầy đủ số liệu chỉ số, tuổi, tiềm năng, vị trí và cờ quốc tịch cho cầu thủ U19.
2. **Trang Competitions & Thống kê ([`CompetitionsPage.tsx`](file:///d:/global-football-database/src/features/competitions/CompetitionsPage.tsx))**:
   - Phân nhóm rõ ràng:
     - Giải Vô địch Quốc gia (Domestic Leagues)
     - Cúp Quốc Gia (Domestic Cups)
     - Siêu Cúp Quốc Gia (Domestic Super Cups)
     - Cúp Châu Âu (UEFA Champions League, Europa League, Conference League, Super Cup)
     - Giải Trẻ Châu Âu (UEFA Youth League)
3. **Logo SVG chuẩn xác**:
   - Đặt tại `public/assets/competitions/` với chất lượng vector cao, chuẩn màu nhận diện của các giải đấu lớn.

---

## 5. Kế hoạch Kiểm thử & Xác minh (Testing & Verification)
1. **Unit Tests**:
   - Schema test: Kiểm tra `Player` với `squad: 'u19'` và `'senior'`.
   - Generation test: Kiểm tra 198 CLB đều có đúng 26 senior + 23 U19 cầu thủ, tuổi U19 $\le$ 19.
   - Lineup test: Kiểm tra cơ chế đôn U19 khi đội một chấn thương.
   - Supercup schedule & match test: Kiểm tra các trận Super Cup 1 lượt, phân định thắng thua và trao cúp vào honors.
   - Youth League test: Kiểm tra chỉ cầu thủ U19 tham dự giải Youth League.
2. **Regression & Full Career Test**:
   - Đảm bảo toàn bộ test suites hiện tại vẫn chạy thành công (194/194 tests).
   - Kiểm tra tương thích ngược với save game cũ (cầu thủ cũ không có trường `squad` tự động là `'senior'`).
