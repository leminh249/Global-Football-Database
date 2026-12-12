# Global Football Database Phân tích nghiệp vụ và thiết kế hệ thống

Ngày lập: 07/12/2026. Trạng thái: Bản phân tích dựa trên repo, chưa phải baseline yêu cầu đã được chủ sản phẩm phê duyệt.

Global Football Database là ứng dụng mô phỏng và khám phá thế giới bóng đá qua nhiều mùa giải. Tài liệu trình bày mục đích sản phẩm, người dùng, yêu cầu BA, use case, user story, acceptance criteria, business rule và kiến trúc hiện tại.

Các mô tả hiện trạng dựa trên README, technical guide, mã nguồn và các test liên quan. Mục tiêu nghiệp vụ, phân nhóm người dùng chi tiết, mức ưu tiên và tiêu chí bổ sung được trình bày như đề xuất cần xác nhận. Việc đọc test không đồng nghĩa với xác nhận test đang pass; tài liệu này không bao gồm kết quả chạy ứng dụng, benchmark hay phỏng vấn người dùng.

## 1 Giới thiệu sản phẩm và vấn đề cần giải quyết

### 1.1 Giới thiệu chung

Global Football Database cho phép người dùng tạo một thế giới bóng đá riêng, tiến hành các mùa giải và theo dõi sự phát triển của CLB, đội tuyển, cầu thủ và giải đấu theo thời gian. Người dùng có thể khám phá thống kê và lịch sử, đồng thời tạo và lưu nhiều world độc lập.

Theo [README](../README.md), người dùng lựa chọn đối tượng muốn theo dõi, trong khi CLB tự xử lý chuyển nhượng và thay đổi đội hình. Giá trị cốt lõi là một thế giới bóng đá có lịch sử liên tục để khám phá và trải nghiệm những câu chuyện do mô phỏng tạo ra.

Tên CLB và giải đấu có thể là tên thật. Cầu thủ, HLV, nhân viên và trọng tài được tạo hư cấu; kết quả thuộc về thế giới mô phỏng. Dữ liệu thi đấu không được lấy từ API trực tiếp trong lúc sử dụng, theo [technical guide](technical-guide.md).

### 1.2 Phát biểu vấn đề nghiệp vụ

> Người yêu bóng đá muốn theo dõi một thế giới bóng đá vận động qua nhiều mùa giải, có kết quả, chuyển nhượng và sự nghiệp cầu thủ liên kết với nhau, trong khi không phải trực tiếp điều hành từng CLB hay quyết định mọi hoạt động.

| Nhu cầu | Cách sản phẩm đáp ứng |
| --- | --- |
| Theo dõi một CLB hoặc cầu thủ qua nhiều mùa | Mô phỏng mùa giải, phát triển, chuyển nhượng và giải nghệ |
| Theo dõi nhiều giải trong một thế giới | Liên kết giải quốc nội, châu lục và bóng đá đội tuyển |
| Xem thống kê cùng bối cảnh lịch sử | Hồ sơ, kết quả, bảng xếp hạng và dữ liệu mùa giải |
| Tạo kịch bản bóng đá riêng | Seed, nhiều world và World Editor |
| Tiếp tục trải nghiệm lâu dài | Lưu cục bộ, export/import và cloud sync tùy chọn |

## 2 Người dùng và stakeholder

README xác nhận đối tượng chung là người hâm mộ bóng đá thích mô phỏng, thống kê và các câu chuyện qua thời gian. Các phân nhóm sau là giả thuyết từ chức năng sản phẩm, cần xác thực bằng nghiên cứu người dùng.

| Nhóm người dùng | Mục tiêu | Chức năng phù hợp |
| --- | --- | --- |
| Người hâm mộ thích mô phỏng | Quan sát diễn biến qua nhiều mùa | Tạo world, mô phỏng tuần, tiếp tục mùa giải |
| Người thích thống kê | Khám phá phong độ, thành tích và kết quả | Bảng xếp hạng, hồ sơ, thống kê trận và mùa |
| Người thích theo dõi sự nghiệp | Theo dõi hành trình cầu thủ hoặc CLB | Lịch sử CLB, chuyển nhượng, phát triển, danh hiệu |
| Người thích tùy biến | Tạo cấu trúc hoặc kịch bản riêng | World Editor và template |
| Người sử dụng nhiều thiết bị | Tiếp tục world trên thiết bị khác | Export/import và cloud sync |

Các stakeholder của dự án gồm chủ sản phẩm, người bảo trì dữ liệu, đội phát triển, QA và người vận hành backend cloud. Đây là các bên liên quan đến dự án, không mặc nhiên là vai trò phân quyền của ứng dụng.

## 3 Các khái niệm BA sử dụng trong tài liệu

IIBA phân loại yêu cầu thành business, stakeholder, solution và transition requirements. Solution requirements bao gồm yêu cầu chức năng và phi chức năng. Cách phân loại này giúp liên kết mục đích sản phẩm với hành vi hệ thống. [Nguồn IIBA](https://www.iiba.org/globalassets/business-analysis-resources/the-business-analysis-standard/files/the-business-analysis-standard.pdf).

| Thành phần | Câu hỏi cần trả lời | Ví dụ |
| --- | --- | --- |
| Business requirement | Sản phẩm cần tạo giá trị gì? | Theo dõi thế giới bóng đá lâu dài |
| Stakeholder requirement | Người dùng cần gì để nhận giá trị đó? | Tiếp tục world đang chơi |
| Functional requirement | Hệ thống phải làm gì? | Lưu và tải world theo ID |
| Non-functional requirement | Hệ thống cần đáp ứng chất lượng nào? | Lỗi lưu phải được thông báo rõ |
| Transition requirement | Cần gì để chuyển sang phiên bản hoặc trạng thái mới? | Chuyển đổi save cũ khi thay schema |
| Use case | Các bước tương tác để hoàn thành mục tiêu là gì? | Tạo world mới |
| User story | Ai cần điều gì và để làm gì? | Người chơi cần nhập backup để tiếp tục tiến trình |
| Acceptance criteria | Điều kiện nào dùng để nghiệm thu? | File lỗi không được thay world hiện tại |
| Business rule | Quy tắc nào chi phối dữ liệu và quyết định? | Không có hai giải cùng hạng trong một quốc gia ở editor |

User story và use case bổ sung cho nhau, không có quan hệ tương đương một đối một. User story cần thể hiện mục tiêu và giá trị cho người dùng thay vì chỉ là tên màn hình hoặc nút bấm. [Nguồn Agile Alliance](https://agilealliance.org/glossary/user-stories/).

## 4 Mục tiêu nghiệp vụ đề xuất

Các mục tiêu dưới đây được diễn đạt từ định hướng sản phẩm, cần được chủ sản phẩm xác nhận trước khi làm baseline chính thức.

| Mã | Mục tiêu | Giá trị mong muốn |
| --- | --- | --- |
| OBJ-01 | Tạo và trải nghiệm thế giới bóng đá cá nhân | Chủ động bắt đầu một hành trình mô phỏng |
| OBJ-02 | Liên kết thi đấu, chuyển nhượng và sự nghiệp qua nhiều mùa | Trải nghiệm có chiều sâu và lịch sử |
| OBJ-03 | Giúp tìm và hiểu thông tin trong world | Khám phá đội bóng, cầu thủ và giải đấu |
| OBJ-04 | Bảo toàn và khôi phục tiến trình | Giảm tác động của lỗi thiết bị hoặc thao tác dữ liệu |
| OBJ-05 | Cho phép tùy biến thế giới bóng đá | Thử nghiệm kịch bản riêng |
| OBJ-06 | Hỗ trợ tiếp tục trên nhiều thiết bị | Thuận tiện qua đồng bộ tùy chọn |

## 5 Phạm vi và yêu cầu chức năng

### 5.1 Chức năng hiện tại

| Mã | Yêu cầu chức năng | Bằng chứng chính |
| --- | --- | --- |
| FR-01 | Tạo world bằng tên và seed | Career store |
| FR-02 | Liệt kê, mở, chuyển và xóa nhiều world độc lập | Career store và storage |
| FR-03 | Mô phỏng một tuần hoặc nhiều tuần, có tiến độ | Store, worker và simulation protocol |
| FR-04 | Xử lý mùa giải, giữa mùa, ngoài mùa và mùa mới | Các module season |
| FR-05 | Tra cứu CLB, cầu thủ, đội tuyển, nhân viên, trọng tài, giải và trận | Router và features |
| FR-06 | Theo dõi chuyển nhượng, lịch sử và thành tích | Domain model và simulation |
| FR-07 | Chỉnh sửa template và world đang sử dụng | World Editor |
| FR-08 | Lưu cục bộ và khôi phục world đã lưu | IndexedDB |
| FR-09 | Xuất backup và nhập dữ liệu có kiểm tra | Import/export, schema và Data page |
| FR-10 | Đăng ký, đăng nhập và quản lý phiên cho cloud | Backend auth |
| FR-11 | Đồng bộ snapshot, xử lý conflict và phục hồi snapshot trước | Cloud store và backend worlds |

Bằng chứng: [router](../src/app/router.tsx), [career store](../src/store/careerStore.ts), [storage](../src/lib/storage.ts) và [domain types](../src/domain/types.ts).

### 5.2 Giới hạn phạm vi

Phân tích này không giả định có dữ liệu thi đấu trực tiếp, cơ sở dữ liệu cầu thủ thật đầy đủ, multiplayer cùng điều khiển một world hoặc công cụ scouting chuyên nghiệp. Repo được xem xét không cung cấp đủ bằng chứng để mô tả những khả năng này là chức năng hiện có.

## 6 Hành trình sử dụng chính

```mermaid
flowchart LR
    A[Mở ứng dụng] --> B[Tạo hoặc mở world]
    B --> C[Khám phá thông tin]
    C --> D[Mô phỏng một hoặc nhiều tuần]
    D --> E[Cập nhật kết quả và lịch sử]
    E --> F[Lưu cục bộ]
    F --> C
    F --> G[Đồng bộ cloud khi được cấu hình]
    E --> H[Hoàn tất các giai đoạn mùa giải]
    H --> I[Kiểm tra điều kiện mùa mới]
    I --> D
```

Lưu cục bộ và đồng bộ cloud có kết quả riêng. Mô phỏng cũng có thể cập nhật thành công trong bộ nhớ nhưng lưu thất bại; implementation có thông báo yêu cầu export ngay trong tình huống này. Batch simulation lưu kết quả khi batch hoàn tất, không nên mô tả mọi tuần trong batch là một checkpoint lưu độc lập.

## 7 Đặc tả use case

### 7.1 UC-01 Tạo thế giới mới

| Thuộc tính | Nội dung |
| --- | --- |
| Actor chính | Người dùng |
| Mục tiêu | Có world mới để bắt đầu mô phỏng |
| Kích hoạt | Chọn tạo world |
| Tiền điều kiện | Ứng dụng đã tải được dữ liệu nền cần thiết |
| Dữ liệu vào | Tên, seed và template tùy chỉnh nếu có |
| Kết quả thành công | World được sinh, lưu và trở thành world hiện tại |

Luồng chính:

1. Người dùng nhập tên và seed.
2. Hệ thống loại khoảng trắng thừa và kiểm tra seed.
3. Hệ thống đọc template đã lưu nếu có.
4. Worker sinh thế giới.
5. Hệ thống cập nhật world hiện tại và lưu IndexedDB.
6. Người dùng bắt đầu khám phá và mô phỏng.

Ngoại lệ:

- Seed trống: từ chối và thông báo.
- Sinh world thất bại: báo lỗi, không thay world trước bằng kết quả lỗi.
- Sinh thành công nhưng lưu thất bại: giữ dữ liệu trong bộ nhớ và cảnh báo export.
- Tên trống: dùng tên mặc định `New World` theo implementation hiện tại.

Bằng chứng: [career store](../src/store/careerStore.ts).

### 7.2 UC-02 Mô phỏng nhiều tuần

| Thuộc tính | Nội dung |
| --- | --- |
| Actor chính | Người dùng |
| Mục tiêu | Đưa world tiến lên nhanh hơn thao tác từng tuần |
| Tiền điều kiện | Đã có world và ứng dụng cho phép mô phỏng |
| Dữ liệu vào | Số tuần và tùy chọn tiếp tục vào offseason |
| Kết quả thành công | Tiến đến điểm dừng hợp lệ, cập nhật và lưu kết quả |

Luồng chính:

1. Người dùng chọn số tuần.
2. Giao diện chuyển sang trạng thái đang mô phỏng.
3. Worker xác định số bước hợp lệ theo giai đoạn hiện tại.
4. Worker xử lý các tuần và gửi tiến độ.
5. Store nhận kết quả, ghép mùa hiện tại với lịch sử.
6. Hệ thống lưu kết quả batch và cập nhật giao diện.

Số bước thực tế có thể bị giới hạn bởi điểm dừng của giai đoạn. Không mặc định yêu cầu N tuần luôn tiến đủ N tuần bất kể trạng thái mùa giải.

Nếu worker báo lỗi, hệ thống không áp dụng kết quả lỗi vào world phía ứng dụng. Nếu lưu thất bại sau mô phỏng thành công, cần phân biệt trạng thái đã mô phỏng và đã lưu.

Bằng chứng: [worker](../src/sim/worker.ts), [simulation client](../src/lib/simulationClient.ts) và [career store](../src/store/careerStore.ts).

### 7.3 UC-03 Nhập backup

| Biến thể hiện tại | Hành vi |
| --- | --- |
| `importWorld` | Nhập thành world mới |
| Import ở Data page qua `replaceCareer` | Thay dữ liệu world hiện tại; nếu chưa có world thì tạo ID mới |

Luồng chung:

1. Chọn file.
2. Đọc và giải nén nếu cần.
3. Kiểm tra schema và tham chiếu.
4. Hiển thị preview.
5. Người dùng xác nhận.
6. Lưu theo hành vi của từng biến thể.

Các ngoại lệ gồm JSON hoặc gzip hỏng, schema không được hỗ trợ, tham chiếu không hợp lệ và lỗi lưu sau xác nhận. Lỗi đọc hoặc validation phải được phát hiện trước khi áp dụng dữ liệu.

Đề xuất BA: tên thao tác và bước xác nhận cần nói rõ tạo world mới hay thay dữ liệu world hiện tại.

Bằng chứng: [Data page](../src/features/data/DataPage.tsx), [career store](../src/store/careerStore.ts), [export/import](../src/lib/exportImport.ts) và [schema](../src/domain/schema.ts).

### 7.4 UC-04 Giải quyết xung đột đồng bộ

| Thuộc tính | Nội dung |
| --- | --- |
| Actor chính | Người dùng đã đăng nhập cloud |
| Mục tiêu | Giữ tiến trình khi local và cloud khác phiên bản |
| Tiền điều kiện | World liên quan đến cloud phát sinh revision conflict |
| Kích hoạt | Backend trả HTTP 409 |

Ví dụ: A và B cùng biết revision 5. A upload trước, tạo revision 6. B upload với base revision 5 nên bị từ chối.

Hệ thống hiển thị conflict để người dùng chọn ghi đè cloud theo revision đã biết, tải cloud về hoặc tải thành bản sao riêng. Nếu revision tiếp tục thay đổi trước khi overwrite, hệ thống báo conflict mới.

Khi tải cloud, trạng thái local quyết định có thể thay trực tiếp hay cần tạo fork. Local có thay đổi chưa đồng bộ được bảo toàn bằng cách tạo fork cho bản tải về theo luồng tương ứng.

Bằng chứng: [cloud store](../src/store/cloudStore.ts) và [worlds API](../server/src/worlds.ts).

## 8 User story và acceptance criteria

Các tiêu chí sau là bản diễn đạt nghiệm thu từ hành vi được phân tích; chúng cần được QA kiểm chứng trước khi dùng làm kết luận đạt yêu cầu. Tiêu chí bổ sung được đánh dấu đề xuất.

Given–When–Then diễn đạt trạng thái ban đầu, hành động và kết quả quan sát được theo Gherkin. Việc dùng cấu trúc này không có nghĩa repo đã dùng Cucumber để chạy các kịch bản. [Nguồn Cucumber](https://cucumber.io/docs/gherkin/reference/).

### 8.1 US-01 Bắt đầu world riêng

> Là người yêu bóng đá, tôi muốn tạo world bằng seed để bắt đầu một hành trình mô phỏng riêng.

- AC-01.1: Given seed hợp lệ, When tạo world, Then tạo world có ID riêng và hiển thị được dữ liệu.
- AC-01.2: Given seed chỉ có khoảng trắng, When gửi yêu cầu, Then từ chối và giải thích cần nhập seed.
- AC-01.3: Given cùng seed, template, dữ liệu nền và phiên bản thuật toán, When tạo world, Then dữ liệu mô phỏng khởi tạo tương đương, ngoại trừ metadata như ID world và thời gian tạo.

### 8.2 US-02 Tiếp tục world đã lưu

> Là người dùng quay lại ứng dụng, tôi muốn mở world đã lưu để tiếp tục tiến trình trước đó.

- AC-02.1: Given world lưu hợp lệ, When mở, Then tải đúng seed, mùa và tiến trình đã lưu.
- AC-02.2: Given nhiều world, When chuyển từ A sang B, Then dữ liệu A và B được giữ độc lập.
- AC-02.3: Given world không tải được, When mở, Then hiển thị lỗi mà không báo tải thành công.

### 8.3 US-03 Mô phỏng nhiều tuần

> Là người theo dõi mùa giải, tôi muốn mô phỏng nhiều tuần trong một thao tác để nhanh chóng xem diễn biến tiếp theo.

- AC-03.1: Given world sẵn sàng, When bắt đầu batch, Then hiển thị trạng thái và tiến độ.
- AC-03.2: Given chạm điểm dừng giai đoạn, When không được phép tiếp tục, Then dừng đúng quy tắc và hiển thị trạng thái thực tế.
- AC-03.3: Given batch hoàn tất, When cập nhật world, Then giữ lịch sử các mùa trước.
- AC-03.4: Given mô phỏng thành công nhưng lưu thất bại, Then cảnh báo chưa lưu và hướng dẫn export.

### 8.4 US-04 Theo dõi sự nghiệp cầu thủ

> Là người quan tâm đến một cầu thủ, tôi muốn xem hồ sơ và lịch sử thi đấu để hiểu sự nghiệp của họ trong world.

- AC-04.1: Given cầu thủ tồn tại, When mở hồ sơ, Then hiển thị đúng thông tin của cầu thủ được chọn.
- AC-04.2: Given có lịch sử CLB hoặc chuyển nhượng, Then có thể tra cứu dữ liệu đó.
- AC-04.3: Given chọn dữ liệu mùa khác, Then thông tin hiển thị gắn với mùa được chọn, tránh trộn hiện tại và lịch sử.

### 8.5 US-05 Tùy chỉnh giải đấu

> Là người thích tạo kịch bản riêng, tôi muốn chỉnh sửa giải và CLB để world phản ánh ý tưởng của mình.

- AC-05.1: Given quốc gia có giải hạng 1, When tạo thêm giải cùng hạng, Then từ chối.
- AC-05.2: Given số đội mục tiêu, When tạo giải, Then chỉ chấp nhận 0 hoặc số nguyên 3–24.
- AC-05.3: Given thay đổi được thiết kế có hiệu lực mùa sau, Then không áp dụng sớm vào lịch hiện tại.
- AC-05.4: Given đang mô phỏng hoặc tải world, When yêu cầu sửa world, Then từ chối.

### 8.6 US-06 Sao lưu và phục hồi

> Là người có world chơi lâu dài, tôi muốn xuất và nhập backup để phục hồi hoặc chuyển tiến trình.

- AC-06.1: Given world hợp lệ, When export, Then file xuất có thể đọc lại qua import.
- AC-06.2: Given file hỏng hoặc tham chiếu sai, When import, Then từ chối trước khi áp dụng.
- AC-06.3: Given file hợp lệ, When đọc xong, Then hiển thị preview trước xác nhận.
- AC-06.4 — đề xuất: bước xác nhận ghi rõ tạo world mới hay thay world hiện tại.

### 8.7 US-07 Tiếp tục trên thiết bị khác

> Là người sử dụng nhiều thiết bị, tôi muốn đồng bộ world qua tài khoản để tiếp tục trải nghiệm.

- AC-07.1: Given phiên hợp lệ và world đủ điều kiện đồng bộ, When upload thành công, Then cập nhật revision cloud.
- AC-07.2: Given mất mạng, When đồng bộ thất bại, Then giữ local và phản ánh trạng thái offline.
- AC-07.3: Given snapshot tải về sai hash hoặc không hợp lệ, Then không áp dụng vào local.

### 8.8 US-08 Bảo toàn dữ liệu khi xung đột

> Là người dùng đồng bộ, tôi muốn lựa chọn cách xử lý conflict để tránh mất tiến trình.

- AC-08.1: Given base revision cũ, When upload, Then nhận conflict thay vì ghi đè im lặng.
- AC-08.2: Given conflict chưa xử lý, Then không tự lặp lại upload có thể ghi đè.
- AC-08.3: Given local còn thay đổi chưa đồng bộ, When tải cloud theo luồng bảo toàn, Then giữ local và tạo fork phù hợp.
- AC-08.4: Given revision thay đổi trước overwrite, Then tiếp tục báo conflict.

Các test liên quan: [career store tests](../src/store/careerStore.test.ts), [editor tests](../src/sim/editor.test.ts), [cloud store tests](../src/store/cloudStore.test.ts) và [export/import tests](../src/lib/exportImport.test.ts).

## 9 Business rule

Quy tắc mô phỏng của sản phẩm không đồng nghĩa với toàn bộ điều lệ thực tế của FIFA hoặc từng giải đấu.

| Mã | Quy tắc hiện tại | Phạm vi |
| --- | --- | --- |
| RULE-01 | Seed sau trim không được rỗng | Tạo world |
| RULE-02 | Sinh dữ liệu dùng bộ số ngẫu nhiên có seed | Tái tạo world trong cùng điều kiện |
| RULE-03 | Mỗi world lưu có ID riêng | Multi-world |
| RULE-04 | Sửa global template không tự sửa world đã có | Template |
| RULE-05 | Hạng giải editor chỉ nhận 1, 2 hoặc 3 | Domestic league editor |
| RULE-06 | Một quốc gia không có hai giải cùng hạng | Tạo và sửa giải |
| RULE-07 | Số đội mục tiêu là 0 hoặc số nguyên 3–24 | 0 là dormant |
| RULE-08 | Một số thay đổi cấu trúc được lưu để áp dụng mùa sau | nextTeamCount và nextCompetitionId |
| RULE-09 | Không sửa world khi loading hoặc simulating | World Editor |
| RULE-10 | Mùa mới cần hoàn tất offseason và vượt readiness | Season rollover |
| RULE-11 | Hàm bảng xếp hạng chung cộng thắng 3, hòa 1, thua 0 | Standings chung |
| RULE-12 | Hàm xếp hạng chung ưu tiên điểm, hiệu số, bàn thắng, rồi clubId | Tie-break chung trong code |
| RULE-13 | Import kiểm tra cấu trúc và toàn vẹn tham chiếu | Import |
| RULE-14 | Truy cập world cloud theo người dùng trong session | Backend |
| RULE-15 | Cập nhật cloud phải đáp ứng điều kiện revision | Chống ghi đè |
| RULE-16 | Xóa cloud cần expected revision và không xóa local | Cloud deletion |
| RULE-17 | Backend giữ một snapshot trước để phục hồi chủ động | Cloud recovery |

Bằng chứng: [editor](../src/sim/editor.ts), [standings](../src/sim/season/standings.ts), [offseason](../src/sim/season/offseason.ts), [schema](../src/domain/schema.ts) và [worlds API](../server/src/worlds.ts).

### 9.1 Bảng quyết định đồng bộ

| Tình huống | Hành vi theo luồng hiện tại |
| --- | --- |
| Upload với revision hợp lệ | Lưu snapshot và tăng revision |
| Upload với revision cũ | Trả 409 và thông tin conflict |
| Tải cloud, chưa có local | Lưu bản tải về |
| Tải cloud, local sạch | Có thể thay local tại cùng ID |
| Tải cloud, local còn thay đổi | Bảo toàn local và tạo fork |
| Snapshot không hợp lệ | Không ghi local |
| Xóa cloud thành công | Giữ local và cập nhật liên kết cloud |

## 10 Kiến trúc hệ thống hiện tại

C4 Model phân tách góc nhìn context, container, component và code. Trong C4, container có thể là ứng dụng hoặc kho dữ liệu, không chỉ Docker container. [Nguồn C4 Model](https://c4model.com/diagrams) và [container diagram](https://c4model.com/diagrams/container).

### 10.1 Các thành phần và luồng chính

```mermaid
flowchart TB
    U[Người dùng] --> UI[React UI]
    subgraph DEVICE[Thiết bị người dùng]
        UI --> STORE[Zustand Store]
        STORE <-->|Lệnh, tiến độ, kết quả| SIM[Simulation Web Worker]
        SEED[Seed JSON và template] --> SIM
        STORE <-->|Lưu và tải| IDB[(IndexedDB)]
        UI <-->|Backup| FILE[File JSON hoặc JSON.GZ]
        IDB --> SYNC[Cloud Sync và Encoding Worker]
    end
    SYNC <-->|HTTP API và session| API[Express API]
    API <-->|Snapshot, revision, hashes| PG[(PostgreSQL)]
```

| Thành phần | Trách nhiệm |
| --- | --- |
| React UI | Hiển thị, nhận thao tác, phản ánh tiến độ và lỗi |
| Zustand stores | Điều phối world hiện tại, auth và đồng bộ |
| Simulation worker | Sinh world, mô phỏng và xử lý vòng đời |
| Domain model và schema | Định nghĩa dữ liệu và kiểm tra tính hợp lệ |
| IndexedDB | Lưu world, metadata, chunks và delta |
| Import/export | Đọc, ghi và kiểm tra backup |
| Cloud encoding worker | Chuẩn bị snapshot nén và hash |
| Express API | Auth, ownership, revision và lưu snapshot |
| PostgreSQL | Tài khoản, session và snapshot cloud |

Web Worker xử lý ở luồng nền và trao đổi bằng message, phù hợp với tác vụ tính toán nặng. Vẫn cần đo render, serialize và truyền dữ liệu để đánh giá độ phản hồi UI. [Nguồn MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers).

### 10.2 Quyết định kiến trúc và đánh đổi

| Quyết định | Lợi ích | Đánh đổi |
| --- | --- | --- |
| Mô phỏng phía client | Không cần backend cho trải nghiệm local | Phụ thuộc CPU và RAM thiết bị |
| Worker giữ trạng thái mô phỏng | Giảm truyền toàn bộ world lặp lại | Cần đồng bộ lại sau load, import hoặc lỗi |
| Chỉ truyền mùa hiện tại ở luồng phù hợp | Giảm dữ liệu qua worker boundary | Phải ghép đúng lịch sử |
| Lưu bằng chunks và delta | Giảm chi phí ghi dữ liệu lớn | Tăng độ phức tạp khôi phục |
| Cloud lưu snapshot | Tách cloud khỏi logic bóng đá | Không truy vấn cầu thủ trực tiếp bằng SQL |
| Kiểm tra revision | Ngăn ghi đè từ bản cũ | Người dùng phải xử lý conflict |

Backend giải nén, kiểm tra hash và kích thước; nó không đóng vai trò engine mô phỏng hoặc xác thực mọi business rule bóng đá. Kiến trúc phù hợp với world cá nhân và snapshot sync.

Bằng chứng: [technical guide](technical-guide.md), [simulation client](../src/lib/simulationClient.ts), [storage](../src/lib/storage.ts), [world chunks](../src/lib/worldChunks.ts) và [worlds API](../server/src/worlds.ts).

## 11 Mô hình dữ liệu

### 11.1 Thực thể nghiệp vụ

| Thực thể | Vai trò và quan hệ chính |
| --- | --- |
| Country | Quốc gia của CLB, đội tuyển và nhân vật |
| Competition | Loại giải, thể thức và hạng |
| Club | Đội bóng tham gia thi đấu và sở hữu đội hình |
| Player | Hồ sơ, thuộc tính, hợp đồng, lịch sử và thống kê |
| NationalTeam | Đội senior hoặc U20 và danh sách triệu tập |
| Staff và Referee | Nhân sự và trọng tài |
| Season | Bối cảnh thời gian chứa lịch, kết quả và chuyển nhượng |
| Fixture | Trận được lên lịch và trạng thái |
| Match | Kết quả, sự kiện và thống kê trận |
| Standing | Thành tích đội trong bảng xếp hạng |
| Transfer | Sự kiện chuyển nhượng |
| Awards | Danh hiệu mùa giải và giải đấu |

Competition mô tả giải; dữ liệu thi đấu từng mùa nằm trong bối cảnh Season. Fixture mô tả trận được lên lịch; Match chứa kết quả và diễn biến sau mô phỏng. Chi tiết trường và kiểu dữ liệu nằm trong [domain types](../src/domain/types.ts).

### 11.2 Lưu trữ cloud

| Bảng PostgreSQL | Nội dung |
| --- | --- |
| users | Tài khoản |
| sessions | Hash token phiên, người sở hữu và thời hạn |
| worlds | Metadata, snapshot nén, revision, hashes và snapshot trước |

Khóa chính của worlds là `(user_id, id)`. Players, clubs và matches là các thực thể trong game state được lưu bên trong snapshot, không phải các bảng PostgreSQL hiện tại. Bằng chứng: [migration SQL](../server/migrations/001_init.sql).

## 12 API cloud

| API | Mục đích |
| --- | --- |
| POST /api/auth/register | Đăng ký |
| POST /api/auth/login | Đăng nhập |
| POST /api/auth/logout | Đăng xuất |
| GET /api/auth/me | Người dùng hiện tại |
| GET /api/worlds | Danh sách world của tài khoản |
| PUT /api/worlds/:id | Tạo hoặc cập nhật snapshot |
| GET /api/worlds/:id | Tải snapshot |
| GET /api/worlds/:id?version=previous | Tải snapshot trước |
| DELETE /api/worlds/:id | Xóa với điều kiện revision |

Các header quan trọng gồm `X-Base-Revision`, `X-Overwrite-Revision`, `X-Expected-Revision`, `X-Content-SHA256` và `X-State-SHA256`. Hai hash kiểm tra toàn vẹn dữ liệu, không phải cơ chế mã hóa snapshot.

Bằng chứng: [auth API](../server/src/auth.ts), [worlds API](../server/src/worlds.ts) và [cloud API client](../src/lib/cloudApi.ts).

## 13 Yêu cầu phi chức năng

| Mã | Thuộc tính | Cơ sở hiện tại | Tiêu chí đề xuất |
| --- | --- | --- | --- |
| NFR-01 | Toàn vẹn | Schema, tham chiếu và hashes | File lỗi không được thay world hiện tại |
| NFR-02 | Phản hồi UI | Worker và progress message | Đo riêng độ trễ tương tác khi mô phỏng |
| NFR-03 | Tin cậy khi lưu | Lưu local và báo lỗi | Phân biệt hoàn tất mô phỏng với lưu thành công |
| NFR-04 | Hoạt động local | Mô phỏng không cần API | Tạo, mở, mô phỏng và backup dùng được khi API mất kết nối |
| NFR-05 | Riêng tư | Cloud tùy chọn | Giải thích dữ liệu đồng bộ khi dùng tài khoản |
| NFR-06 | Kiểm soát truy cập | Session và ownership | Không truy cập world của tài khoản khác |
| NFR-07 | Phục hồi | Backup và snapshot trước | Có kịch bản phục hồi thử nghiệm với kết quả rõ |
| NFR-08 | Tương thích | Web, Windows và Android | Chốt danh sách thiết bị và trình duyệt hỗ trợ |
| NFR-09 | Dữ liệu lớn | Chunks, delta và export từng phần | Benchmark bằng world nhiều mùa |

Với bản web, có thể tiếp tục mô phỏng khi ứng dụng đã tải và API không truy cập được. Repo chưa có service worker shell để cam kết mọi lần mở lại đều offline.

IndexedDB chịu quota và cơ chế thu hồi dữ liệu của trình duyệt, vì vậy autosave không thay thế backup độc lập. [Nguồn MDN Storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

Ngưỡng hiệu năng đề xuất ban đầu: phản hồi trạng thái sau thao tác trong 300 ms ở ít nhất 95% lượt trên thiết bị chuẩn đã thống nhất. Đây là ngưỡng cần đo và hiệu chỉnh; thời gian hoàn thành mô phỏng phải phân theo cấu hình máy và kích thước world.

## 14 Ưu tiên yêu cầu đề xuất

MoSCoW phân nhóm Must, Should, Could và Won't Have this time; ưu tiên cần gắn với phiên bản cụ thể. [Nguồn Agile Business Consortium](https://www.agilebusiness.org/resource/what-is-moscow-prioritization/).

Với bản phát hành tập trung vào mô phỏng cá nhân ổn định:

| Mức | Phạm vi |
| --- | --- |
| Must | Tạo và mở world, mô phỏng, xem kết quả, lưu và khôi phục, kiểm tra import, báo lỗi dữ liệu |
| Should | Multi-world thuận tiện, tìm kiếm và lọc, batch simulation, lịch sử dễ tra cứu |
| Could | Tùy biến sâu hơn hoặc bổ sung cách trình bày thống kê |
| Won't trong phạm vi này | Multiplayer dùng chung world, dữ liệu trực tiếp, điều hành mô phỏng từ server |

Cloud có thể là Should với phiên bản tập trung local; nếu cam kết chính là tiếp tục trên nhiều thiết bị thì cloud trở thành Must. Bảng này là đề xuất ưu tiên, không thể hiện trạng thái đã xây dựng.

## 15 Ma trận truy vết yêu cầu

Truy vết duy trì quan hệ giữa yêu cầu, thiết kế và các sản phẩm công việc, hỗ trợ phát hiện thiếu sót và phân tích tác động thay đổi. [Nguồn IIBA](https://www.iiba.org/globalassets/business-analysis-resources/the-business-analysis-standard/files/the-business-analysis-standard.pdf).

| Mục tiêu | Yêu cầu | Story và use case | Quy tắc liên quan | Nhóm kiểm thử để xem xét |
| --- | --- | --- | --- | --- |
| OBJ-01 | FR-01 | US-01, UC-01 | RULE-01–02 | World generation, career store |
| OBJ-02 | FR-03–04 | US-03, UC-02 | RULE-10–12 | Worker, season, standings |
| OBJ-03 | FR-05–06 | US-04 | Quy tắc dữ liệu hồ sơ và mùa cần chi tiết hóa | Feature và selector tests |
| OBJ-04 | FR-08–09 | US-02, US-06, UC-03 | RULE-03, RULE-13 | Storage, schema, import/export |
| OBJ-05 | FR-07 | US-05 | RULE-04–09 | Editor và template tests |
| OBJ-06 | FR-10–11 | US-07–08, UC-04 | RULE-14–17 | Auth, worlds, cloud store |

Khi thay đổi một yêu cầu, cần rà lại use case, story, quy tắc, dữ liệu và kiểm thử tương ứng. Đây là ma trận ở mức nhóm chức năng, chưa phải bản bao phủ từng acceptance criterion.

## 16 Các quyết định BA cần xác nhận

| Câu hỏi | Tác động |
| --- | --- |
| Ưu tiên người thích thống kê hay người thích theo dõi câu chuyện? | Dashboard và hành trình chính |
| Import mặc định tạo world mới hay thay world hiện tại? | An toàn dữ liệu và nội dung xác nhận |
| Người dùng hiểu thế nào về đồng bộ world mới khi đăng nhập? | Kỳ vọng riêng tư và onboarding |
| Mức độ bám sát điều lệ thực tế đến đâu? | Phạm vi business rule và cam kết sản phẩm |
| Thiết bị yếu nhất cần hỗ trợ là gì? | Ngưỡng hiệu năng |
| Hỗ trợ save cũ qua bao nhiêu phiên bản? | Migration và regression |
| Có cần đưa thống kê ra ngoài ứng dụng? | Phân biệt backup world và xuất báo cáo |

Các kỹ thuật phù hợp gồm phỏng vấn người dùng mục tiêu, quan sát tạo world và theo dõi CLB, kiểm thử tác vụ backup/restore và workshop business rule. Phân tích repo cung cấp hiện trạng giải pháp; nhu cầu và mức ưu tiên cần được xác thực với stakeholder.

Các yêu cầu chuyển đổi cần đặc tả khi phát hành phiên bản có thay đổi dữ liệu: nhận diện phiên bản save, chuyển đổi schema, giữ backup trước chuyển đổi và xử lý khi chuyển đổi thất bại. Đây là đầu việc đề xuất, không phải cam kết đã có đầy đủ.

## 17 Chỉ số đánh giá đề xuất

| Chỉ số | Cách định nghĩa |
| --- | --- |
| Bắt đầu trải nghiệm thành công | Tạo world và hoàn tất tuần mô phỏng đầu |
| Tiếp tục world | Mở lại world trong khoảng thời gian thống nhất |
| Lưu thành công | Số lần lưu thành công trên tổng số lần thử |
| Phục hồi thành công | Import hoặc recovery hoàn tất với dữ liệu hợp lệ |
| Đồng bộ thành công | Tách lỗi mạng, auth, conflict và validation |
| Hiệu năng mô phỏng | Phân theo thiết bị và số mùa đã lưu |

Đây là đề xuất đo lường, chưa phải analytics hiện có. Nếu thu thập tập trung, cần xác định dữ liệu tối thiểu và cơ chế đồng ý phù hợp với định hướng local-first.

## 18 Tài liệu tham khảo

### 18.1 Nguồn trong repo

- [README](../README.md): định hướng sản phẩm, đối tượng và chức năng.
- [Technical guide](technical-guide.md): kiến trúc, lưu trữ, cloud và đóng gói.
- [Router](../src/app/router.tsx): màn hình và đường dẫn.
- [Domain types](../src/domain/types.ts): mô hình dữ liệu.
- [Schema](../src/domain/schema.ts): kiểm tra cấu trúc và tham chiếu.
- [Career store](../src/store/careerStore.ts): tạo, mở, nhập, sửa và mô phỏng world.
- [Simulation worker](../src/sim/worker.ts): xử lý lệnh và batch.
- [Simulation client](../src/lib/simulationClient.ts): giao tiếp worker và phục hồi trạng thái.
- [Storage](../src/lib/storage.ts): lưu local.
- [Export/import](../src/lib/exportImport.ts): backup và đọc file.
- [World Editor](../src/sim/editor.ts): quy tắc chỉnh sửa.
- [Standings](../src/sim/season/standings.ts): tính điểm và xếp hạng chung.
- [Offseason](../src/sim/season/offseason.ts): chuyển mùa và điều kiện readiness.
- [Cloud store](../src/store/cloudStore.ts): hàng đợi đồng bộ, conflict và fork.
- [Auth API](../server/src/auth.ts): tài khoản và session.
- [Worlds API](../server/src/worlds.ts): snapshot và revision.
- [Migration SQL](../server/migrations/001_init.sql): schema PostgreSQL.

### 18.2 Nguồn phương pháp và nền tảng

- [IIBA Business Analysis Standard](https://www.iiba.org/globalassets/business-analysis-resources/the-business-analysis-standard/files/the-business-analysis-standard.pdf): phân loại, mô hình hóa và truy vết yêu cầu.
- [Agile Alliance User Stories](https://agilealliance.org/glossary/user-stories/): user story và giá trị người dùng.
- [Cucumber Gherkin Reference](https://cucumber.io/docs/gherkin/reference/): Given–When–Then.
- [C4 Model Diagrams](https://c4model.com/diagrams): các góc nhìn kiến trúc.
- [C4 Container Diagram](https://c4model.com/diagrams/container): ứng dụng, kho dữ liệu và giao tiếp.
- [MDN Using Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers): xử lý luồng nền.
- [MDN Storage Quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria): quota và thu hồi dữ liệu trình duyệt.
- [Agile Business Consortium MoSCoW](https://www.agilebusiness.org/resource/what-is-moscow-prioritization/): ưu tiên theo phiên bản.
