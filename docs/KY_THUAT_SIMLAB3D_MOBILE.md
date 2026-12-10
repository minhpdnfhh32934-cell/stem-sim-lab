# Kỹ thuật: SimLab 3D và bản điện thoại (Android)

Tài liệu cho đội FPT Nova-Simlab trả lời ban giám khảo (viết ngày 10/12/2026). Mọi điều bên dưới
đã đối chiếu với mã trên `main` ở commit `dd300e73`, tức là đã gồm PR #411 (đợt 1 của kế hoạch
#402 cho điện thoại, gộp ngày 10/12/2026).

- Các con số chính có nguồn ở mục C; số khác ghi nguồn ngay tại chỗ.
- Số nào chưa đo thì ghi **chưa đo**; việc nào chưa thử thật thì ghi **chưa thử**; số nào là ước tính
  thì ghi rõ chữ "ước tính".

Đọc kèm:

- [KIEN_TRUC_SO_SANH.md](KIEN_TRUC_SO_SANH.md): cấu trúc chung của SimLab, luật "AI không tính số",
  các câu hỏi giám khảo về AI. Tài liệu này theo đúng các ý ở đó.
- `docs/HOC_QUA_TRO_CHOI.md` (đang viết, chưa có trên `main`): lý thuyết học qua trò chơi, tức phần
  sư phạm. Ở đây chỉ nói phần kỹ thuật.
- [GAME.md](GAME.md), [ANDROID.md](ANDROID.md), [PERFORMANCE.md](PERFORMANCE.md): chi tiết gốc.

### Từ khó

- **Tất định:** cùng đầu vào thì luôn ra cùng kết quả.
- **PR:** đề nghị gộp một thay đổi vào nhánh chính `main`.
- **CI:** máy của GitHub tự chạy test khi có PR và khi gộp vào `main`.
- **E2E:** test mở app thật trong trình duyệt và bấm như người học.
- **Smoke test:** thử nhanh xem app mở được và không lỗi.
- **Zod:** thư viện kiểm dữ liệu có đúng dạng không.
- **IndexedDB:** kho lưu dữ liệu có sẵn trong trình duyệt.
- **Worker:** luồng chạy riêng để tính toán, không làm đứng giao diện.
- **IPC:** kênh nói chuyện giữa trang và phần Rust của app.
- **CSP:** danh sách địa chỉ mà trang trong app được phép kết nối; địa chỉ ngoài danh sách bị chặn.
- **Loopback (`127.0.0.1`):** địa chỉ chỉ trỏ về chính máy này; máy khác không gọi tới được.
- **Địa chỉ mạng riêng:** địa chỉ trong mạng LAN của trường hay nhà (ví dụ `192.168.x.x`), không
  phải địa chỉ trên Internet.
- **SSE (Server-Sent Events):** máy chủ đẩy tin xuống trang qua một kết nối HTTP mở sẵn.
- **WebAssembly (WASM):** mã đã biên dịch, chạy nhanh trong trình duyệt.
- **ONNX Runtime:** bộ chạy mô hình AI ngay trên máy (Gemma, giọng đọc MMS).
- **User agent:** chuỗi chữ trình duyệt dùng để tự giới thiệu mình.
- **fps:** số khung hình mỗi giây. **1 % chậm nhất:** tốc độ của 1 % khung hình chậm nhất, cho biết
  hình có bị giật không. **Trung vị:** giá trị nằm giữa khi xếp các số từ nhỏ đến lớn.
- **MB và MiB:** 1 MB = 1.000.000 byte; 1 MiB = 1.048.576 byte. Windows ghi "MB" nhưng thật ra tính
  bằng MiB.
- **minSdk 24:** APK cài được từ Android 7.0 trở lên.
- **versionCode:** số thứ tự của bản APK; bản sau phải lớn hơn bản trước.
- **APK debug / release:** bản debug để thử, ký bằng khóa thử; bản release để phát hành, ký bằng
  khóa riêng của chủ dự án.

## A. SimLab 3D

### A1. Để làm gì

SimLab 3D là trò chơi phòng thí nghiệm 3D, góc nhìn thứ nhất, mở ngay trong SimLab: Virtual Lab →
cột Thư viện → nút **SimLab 3D** (dưới nút Science Studio). Người học:

- chuẩn bị ở phòng chuẩn bị (đọc nội quy, mặc đồ bảo hộ, rửa tay), đi qua sảnh rồi vào phòng Vật
  lý, Hóa học hoặc Sinh học;
- tự tay làm thí nghiệm: chỉnh thông số, cho chạy, đọc số; **kết quả mô phỏng đặt cạnh kết quả lý
  thuyết**;
- làm bài kiểm tra theo dạng đề THPT: trắc nghiệm nhiều lựa chọn và đúng / sai (chưa có phần trả
  lời ngắn);
- tra sách ở laptop trong sảnh;
- chơi chung với bạn trong cùng mạng LAN (mục A5; **chưa thử** giữa hai máy thật).

Game có 13 phòng: 3 phòng thí nghiệm chính, cộng sảnh, phòng chuẩn bị, phòng giáo viên và các phòng
phụ. Có 79 thí nghiệm (Vật lý 37, Hóa học 21, Sinh học 21), 35 chủ đề, 79 bộ câu hỏi với 1.580 câu
(1.048 câu nhiều lựa chọn, 532 câu đúng / sai). Có tiếng Việt và tiếng Anh. Nguồn ở mục C.

Vai trò trong SimLab:

- Virtual Lab cho người học xem một mô hình và đổi thông số của nó (đồ thị, Thẻ Khoa học).
- SimLab 3D cho người học **tự làm thí nghiệm trong một phòng thí nghiệm giản lược**: thao tác, quy
  trình an toàn, dụng cụ có độ phân giải. Phòng, đồ vật, nhân vật và chuyển động là minh họa.
- Cả hai giữ cùng một luật: con số của thí nghiệm do mã tất định tính, không do AI.

### A2. Kiến trúc

Công nghệ: TypeScript; three.js 0.186 (vẽ 3D bằng WebGL); Rapier 0.21 (vật lý chuyển động, chạy bằng
WebAssembly); Zod 4 (kiểm dữ liệu); Vite (đóng gói); Vitest và Playwright (kiểm thử). Mã nằm trong
`game/`. Luật riêng của game ở `game/CLAUDE.md`, kiến trúc ở `game/docs/architecture.md`.

Các lớp trong `game/src/`:

| Lớp           | Làm gì                                                                                                                                                                       | Ví dụ                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `core`        | Hạ tầng chung: bus sự kiện, bộ chạy hệ thống, cấu hình, Registry, toán, đa ngôn ngữ                                                                                          | `Registry`, `GameSystem`                            |
| `content`     | Dữ liệu JSON (phòng, đồ vật, thí nghiệm, chủ đề, câu hỏi, chữ) và hàm nạp. Lược đồ Zod phần lớn nằm ở lớp dùng dữ liệu đó; `content/` chỉ giữ lược đồ sách và bảng tuần hoàn | `content/experiments/*.json`                        |
| `world`       | Phòng, cảnh, thực thể và trạng thái của chúng                                                                                                                                | `SceneManager`, `world/definitions.ts`              |
| `gameplay`    | Nhân vật, đồ vật, di chuyển, tương tác, quy trình vào phòng sạch, trạm thí nghiệm, tiến độ                                                                                   | `StationSystem`, `ProcedureSystem`                  |
| `physics`     | Thế giới Rapier: va chạm, cầm đồ, cửa, người chơi (hình viên nang)                                                                                                           | `PhysicsSystem.ts`, `rapier.ts`                     |
| `simulation`  | Định nghĩa thí nghiệm, bộ chạy, và **mô hình tất định** trong `simulation/models`                                                                                            | `experiment.ts`, `models/freeFall.ts`               |
| `persistence` | Bản lưu có số phiên bản và bước chuyển đổi, cài đặt, lược đồ lịch sử các lần chạy (phần ghi vào IndexedDB ở `platform/runHistoryDb.ts`)                                      | `SaveSystem.ts`                                     |
| `multiplayer` | Giao thức phòng LAN. Tin được kiểm cả hai chiều: bằng Zod trong game; trong SimLab, máy chủ Rust kiểm lại theo cùng luật (`src-tauri/src/rooms/protocol.rs`)                 | `protocol.ts`                                       |
| `game`        | Gốc lắp ráp: `Game.ts` tạo các hệ thống logic với phụ thuộc ghi rõ; các hệ thống báo nhau qua sự kiện khai báo trong `GameEvents.ts`                                         | `Game.ts`, `labPack.ts`                             |
| `platform`    | Phần chạy trong trình duyệt: vẽ three.js, giao diện, âm thanh Web Audio, mạng, IndexedDB                                                                                     | `platform/render`, `platform/audio`, `platform/net` |
| `main.ts`     | Tạo các hệ thống của trình duyệt (vẽ, giao diện, âm thanh, mạng), giao cho `Game`, chạy vòng lặp khung hình                                                                  |                                                     |

Chiều phụ thuộc chính (A → B nghĩa là A dùng B): `main.ts` → `platform` → `game` → `gameplay` /
`world` / `physics` / `simulation` / `persistence` / `multiplayer` / `content` → `core`.

Hình dưới chỉ vẽ các mũi tên chính. Trong mã thật:

- `platform` còn dùng thẳng `gameplay`, `simulation`, `world` và `content`;
- các lớp giữa dùng lẫn nhau, ví dụ `gameplay` → `simulation`, `physics` → `gameplay`;
- các lớp giữa nhập kiểu `GameState`, `GameEvents` từ `game` (chỉ kiểu, không nhập mã chạy).

Luật nào có máy kiểm, luật nào là quy ước:

- ESLint (`game/eslint.config.js`) báo lỗi ở bốn luật:
  1. chỉ `platform` và `main.ts` được dùng three.js và các biến của trình duyệt (`window`,
     `document`, `localStorage`, `navigator`, `requestAnimationFrame`);
  2. ngoài `platform` và `main.ts`, không ai được nhập `platform`;
  3. chỉ `physics` được nhập Rapier;
  4. `core` không được nhập `game`, `gameplay`, `world`, `simulation`, `physics`, `persistence`.
- ESLint còn kiểm một luật về tải: gói thí nghiệm, các mô hình và bảng kết quả chỉ được tải bằng
  `import()` khi cần, để menu mở nhanh.
- Phần còn lại là **quy ước**, chưa có máy kiểm: lớp giữa chỉ nhập kiểu từ `game`, không nhập mã
  chạy; `core` không nhập `content` hay `multiplayer`.
- CI chạy ESLint này mỗi khi `game/` thay đổi.

```mermaid
flowchart TD
  MAIN["main.ts: tạo hệ thống trình duyệt, vòng lặp khung hình"] --> PLAT
  MAIN --> GAME
  PLAT["platform: vẽ three.js, giao diện, âm thanh, mạng, IndexedDB"] --> GAME
  GAME["game: Game.ts lắp ráp các hệ thống"] --> GP["gameplay: tương tác, trạm thí nghiệm"]
  GAME --> WORLD["world: phòng, cảnh"]
  GAME --> PHYS["physics: Rapier"]
  GAME --> SIM["simulation: mô hình tất định"]
  GAME --> PERS["persistence: bản lưu"]
  GAME --> MP["multiplayer: giao thức phòng LAN"]
  GAME --> CONT["content: dữ liệu JSON"]
  GP --> WORLD
  PHYS --> WORLD
  SIM --> WORLD
  PHYS -. "tải khi cần" .-> RAP[("Rapier WebAssembly")]
  PLAT --> THREE[("three.js WebGL")]
  GP --> CORE["core: sự kiện, Registry, đa ngôn ngữ"]
  WORLD --> CORE
  PHYS --> CORE
  SIM --> CORE
  PERS --> CORE
  MP --> CORE
  CONT --> CORE
```

**Cách SimLab nhúng game.**

- `npm run build:game` (`scripts/game/build.mjs`) dựng game với cờ `VITE_SIMLAB_EMBED=1` vào
  `public/game/` (thư mục này có trong kho). Sau đó lệnh xóa `ultra/` (ảnh vật liệu, 111.922.731
  byte), `max/` (người thật, vải, vết mòn, 97.278.425 byte) và `models/` (mô hình MediaPipe) để bộ cài
  không quá nặng.
- Bản nhúng **không có**: dựng khuôn mặt từ ảnh (camera, MediaPipe), trò chuyện bằng giọng, mức đồ
  họa Ultra.
- Bản nhúng **thêm** ba thứ, nối qua `game/src/platform/net/simlabHost.ts`: nối phòng LAN với máy
  chủ và bộ lọc chat của SimLab; nút "Về SimLab" ở menu chính; cờ bản Android (ẩn nút xem video
  giới thiệu).
- Game mở trong một `<dialog>` toàn màn hình chứa `<iframe>` cùng nguồn
  (`src/app/game/GameDialog.tsx`), không có thuộc tính `sandbox`. Nghĩa là trình duyệt không dựng
  tường ngăn giữa game và SimLab; ranh giới do mã hai bên tự giữ. Đóng hộp thì gỡ iframe, nên bộ nhớ
  đồ họa (WebGL) của game được trả lại.
- Cầu nối: khi game mở, SimLab đặt `window.simlabGame` (nút về, cờ Android) và `window.simlabRooms`
  (lọc chat, báo cáo) lên cửa sổ của mình (`src/app/game/gameBridge.ts`); game đọc chúng qua
  `window.parent`.
- Lần đầu mở game, SimLab ghi ngôn ngữ đang dùng vào khóa `simlab.settings.language` của game (chỉ
  khi khóa này chưa có).
- Mỗi lần mở game, SimLab dừng bài vật lý đang chạy phía sau; đóng game thì bài không tự chạy lại
  (`src/app/game/gameStore.ts`).
- Game lưu dưới khóa `simlab.*`, không đụng khóa `stemsim.*` của SimLab. Game không tải gì từ
  Internet.

```mermaid
flowchart LR
  subgraph APP["SimLab (Tauri: React + Rust)"]
    LIB["Thư viện: nút SimLab 3D"] --> DLG["GameDialog: dialog + iframe cùng nguồn"]
    BR["gameBridge.ts: window.simlabGame, window.simlabRooms"]
    MOD["Bộ lọc nội dung, nhật ký sự cố"]
    ROOMS["Rust: máy chủ phòng 127.0.0.1:5189"]
    BR --> MOD
  end
  DLG --> G["public/game/index.html (bản nhúng)"]
  G -- "simlabHost.ts qua window.parent" --> BR
  G -- "HTTP: SSE xuống, POST lên" --> ROOMS
```

### A3. Trung thực khoa học

**Hai loại "vật lý" tách hẳn nhau** (`game/docs/experiments.md`, `game/docs/physics.md`):

|                | Vật lý trò chơi (Rapier)                                                                       | Mô hình thí nghiệm (`simulation/models`)                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Dùng cho       | Đi lại, va chạm, cầm và đặt đồ (kể cả dụng cụ thủy tinh ở bàn pha loãng, bàn chuẩn độ), mở cửa | Mọi con số của thí nghiệm                                                                                  |
| Bước thời gian | Cố định 1/60 s, số thực 32 bit                                                                 | Bước riêng của từng thí nghiệm (ví dụ 1 ms), số thực 64 bit                                                |
| Tính chất      | Chuyển động trông hợp lý                                                                       | Tất định. Test kiểm rằng trên cùng một máy, kết quả giống nhau tới từng bit dù tốc độ khung hình khác nhau |

Khi một lần chạy bắt đầu, vật bay (ví dụ vật ném xiên) được lấy ra khỏi Rapier và đặt theo trạng thái
của mô hình. Quả lắc và quả bóng rơi tự do không có thân Rapier; chúng chỉ được vẽ theo góc và độ cao
mô hình tính ra. Luật của game (`game/CLAUDE.md`, dịch): vật lý trò chơi không bao giờ thay mô hình
thí nghiệm tất định.

**Mô hình.** 79 mô hình (danh sách `BUILT_IN_MODELS`) nằm trong 75 tệp của
`game/src/simulation/models/` (không kể `index.ts`; vài tệp chứa hai mô hình). Mỗi mô hình là mã
thuần, không dùng three.js, DOM hay Rapier, và có hàm `predict` cho kết quả lý thuyết. Ví dụ:

- Rơi tự do: chạm đất được giải đúng ngay trong bước tính. Test so `predict` với công thức
  t = √(2h/g) viết riêng (g của Trái Đất, Mặt Trăng, Sao Mộc), và so lần chạy với `predict` ở bốn giá
  trị g (thêm Sao Hỏa).
- Con lắc đơn: cho cả chu kỳ góc nhỏ T₀ = 2π√(L/g) (ghi rõ là gần đúng) và chu kỳ đúng (qua tích phân
  elliptic).
- Chuẩn độ acid – base: pH tính từ cân bằng điện tích có Kw; đầu vào ngoài miền thì bị từ chối kèm lý
  do, không bị ép vào miền.
- Một số mô hình là định tính (ví dụ thử thức ăn, bộ nhiễm sắc thể): test so với bảng dữ liệu hoặc
  hành vi mong đợi, vì không có công thức để so.

Có 74 tệp test mô hình: 73 tệp mô hình có tệp test cùng tên đi cạnh; hai tệp `dnaExtraction.ts` và
`karyotype.ts` dùng chung `dnaKaryotype.test.ts`.

**Người học thấy gì.**

- Bảng kết quả có ba cột "Lý thuyết", "Mô phỏng", "Chênh lệch". Cột cuối gọi là chênh lệch, không gọi
  là sai số, vì lý thuyết có thể chỉ là gần đúng. Dưới bảng có ghi chú riêng của từng thí nghiệm, nói
  lý thuyết và số đo nghĩa là gì.
- Số đọc trên dụng cụ là bội gần nhất của "Độ phân giải d", kèm "Độ không đảm bảo chuẩn u = d/√12" và
  "Sai số làm tròn lớn nhất d/2" (đúng chữ trên màn hình). Đây chỉ là phần do độ phân giải, không phải
  độ không đảm bảo tổng của một phép đo thật. Không thêm nhiễu; giá trị mô phỏng không bị làm tròn
  hay sửa.
- Lần chạy mà phòng không hiển thị được thì bị từ chối kèm lý do. Số đo không bao giờ bị sửa, làm mịn
  hay bịa ra.

**Ví dụ giải mẫu và câu hỏi: phần nào máy kiểm, phần nào chưa.**

- Ví dụ giải mẫu trên bảng của nhân vật thầy giáo lấy đáp số từ `predict` của mô hình. Bước nào có
  biểu thức kiểm (312 trong 352 bước) thì khi nạp nội dung, mã tính lại biểu thức đó và so với
  `predict` (sai lệch tương đối tối đa 10⁻⁶). Mã kiểm biểu thức đi kèm bước, không đọc dòng chữ viết
  trên bảng.
- 40 bước còn lại chỉ viết công thức hoặc hằng số tra bảng và **không được máy kiểm**. Vài dòng trong
  đó có số gõ tay, ví dụ `n = 2/180.156 mol` ở thí nghiệm lên men.
- Câu hỏi dùng số của mô hình thì lấy số từ `predict`. Phương án nào có biểu thức kiểm thì khi nạp,
  mã kiểm phương án đúng phải khớp và phương án sai phải lệch. Có biểu thức kiểm: 2.026 trong 4.192
  phương án nhiều lựa chọn, 899 trong 2.128 mệnh đề đúng / sai.
- Phần còn lại **không có máy kiểm**. Phần này gồm câu khái niệm, số tra bảng, và cả phương án có số
  tính bằng một công thức viết tay ngay trong chữ của phương án (ví dụ câu `find-b` của máy phát điện
  xoay chiều). Chỉ người duyệt mới kiểm được phần này, mà việc duyệt chưa làm (xem dưới).

**Phần minh họa.**

- "Sinh hiệu" trong đoạn mở đầu tên lửa ghi "minh họa" trên màn hình.
- Quy trình vào phòng sạch có bảng thông báo nói rõ đây là chuỗi minh họa để dạy, không phải quy
  trình được chứng nhận.
- Tình huống cháy cũng là chuỗi minh họa để dạy, nhưng **trên màn hình chưa có nhãn "minh họa"**
  (mục A8).

**Chỗ còn thiếu so với Virtual Lab:** game chưa có Thẻ Khoa học, mức tin cậy (xanh lá / vàng / xanh
dương), hay trạng thái duyệt (`review_status`) cho từng mục. Game cũng chưa có ô ghi nguồn riêng cho
từng thí nghiệm; một số thí nghiệm ghi nguồn ngay trong ghi chú (ví dụ CRC Handbook ở thí nghiệm lực
đẩy Archimedes). Bảng kết quả và ghi chú là chỗ thay thế; việc duyệt được theo dõi chung trong
`docs/DATA_REVIEW.md`.

**Chưa được giáo viên duyệt.** Ba mục trong `docs/DATA_REVIEW.md` đều còn **pending** (chờ duyệt):

- `GAME-1`: bản 12/11/2026 (rơi tự do, ném xiên, con lắc đơn, định luật Hooke, dao động lò xo, quy
  tắc đọc số, chữ tiếng Việt);
- `GAME-2`: bản cập nhật 19/11/2026 (bảng tuần hoàn theo PubChem, cấu tạo nguyên tử, tình huống khẩn
  cấp, tên lửa, các thí nghiệm mới);
- `GAME-3`: "Hướng dẫn SimLab 3D" cho AI Teacher.

Việc bỏ nhãn "Bản thử nghiệm" ngày 13/11/2026 không có nghĩa là nội dung đã được duyệt. Khi trình
bày, nói: "mỗi mô hình có test: so với công thức hoặc lời giải tham chiếu, mô hình định tính thì so
với bảng dữ liệu; phần lớn ví dụ và đáp án có số được máy kiểm khi nạp; nội dung đang chờ giáo viên
duyệt".

### A4. Dây chuyền nội dung và AI Teacher

```mermaid
flowchart LR
  R["content: 13 phòng, đồ vật, chữ"] -- "Zod + kiểm chéo, khi khởi động" --> CORE["Nội dung lõi"]
  J["content/experiments: 79 thí nghiệm, 35 chủ đề"] -- "Zod + kiểm chéo" --> LP["Gói thí nghiệm (tải khi cần)"]
  M["simulation/models: 79 mô hình + test"] --> LP
  Q["79 bộ câu hỏi, 1.580 câu"] -- "kiểm các phương án có biểu thức kiểm" --> QB["Gói câu hỏi (tải khi cần)"]
  R -- "npm run game-guide" --> GG["data/game_guide.json: 145 mục, pending"]
  J -- "npm run game-guide" --> GG
  GG -- "chỉ khi là câu hỏi về game" --> AT["AI Teacher"]
```

1. **Nội dung là dữ liệu.** Mỗi thí nghiệm là một tệp JSON trong `game/src/content/experiments/`:
   dùng mô hình nào, thông số (đơn vị, khoảng, bộ giá trị mẫu), bước thời gian, đại lượng đo, đồ thị,
   dụng cụ, ghi chú, ví dụ mẫu. Mã không bao giờ rẽ nhánh theo tên một thí nghiệm.
2. **Kiểm trước khi dùng.** Lược đồ Zod cộng kiểm chéo (mô hình có thật, chủ đề có thí nghiệm, ví dụ
   khớp mô hình…). Mọi lỗi được liệt kê một lần; có lỗi thì không nạp gì. Phòng, đồ vật và chữ là nội
   dung lõi, kiểm lúc khởi động; thí nghiệm, chủ đề và mô hình kiểm khi gói thí nghiệm được tải. Test
   nạp toàn bộ nội dung đóng gói.
3. **Tải khi cần.** Gói thí nghiệm và ngân hàng câu hỏi là các phần tải riêng, không làm chậm menu.
4. **Hướng dẫn cho AI Teacher.** `npm run game-guide` (`scripts/game/gen-game-guide.mjs`) đọc
   `game/src/content/`, phím mặc định và chữ giao diện của game, rồi viết `data/game_guide.json`
   (145 mục: 12 mục chung, 13 phòng, 35 chủ đề, 6 nhiệm vụ, 79 thí nghiệm; `reviewStatus` là
   `pending`).
   - Số đếm, tên, thông số và các bước lấy từ dữ liệu game. Một số đoạn giải thích chung (ví dụ cách
     chơi LAN, menu và bản lưu) viết sẵn trong script, theo `docs/GAME.md`.
   - Hướng dẫn chờ duyệt (`GAME-3`), cả vì các đoạn viết sẵn này, cả vì nội dung khoa học của game
     chưa được duyệt (`GAME-1`, `GAME-2`).
   - Không ai sửa tay tệp JSON này. `tests/game-guide.test.ts` báo lỗi khi tệp cũ hơn game. Ngày
     10/12/2026, sinh lại thì ra đúng tệp trong kho.
5. **Khi nào AI Teacher đọc hướng dẫn.** Chỉ khi `isGameQuestion` / `continuesGame`
   (`src/teacher/chat/gameGuide.ts`) nhận ra câu hỏi về game:
   - có chữ "game" (trừ "game of", "game theory" trong bài tập tiếng Anh), hoặc một cụm chỉ game mới
     có: "SimLab 3D", "thầy Quang", "phòng chuẩn bị", "khu con lắc", "tạo nhân vật", "chọn nhân vật",
     "chơi nhiều người", "máy chủ phòng", "màn mở đầu tên lửa"…;
   - chữ "LAN" một mình không tính, vì dễ lẫn với "phong lan";
   - câu hỏi có dấu thì so có dấu, để "thầy Quang" (nhân vật) không lẫn với "thấy quang phổ"; câu gõ
     không dấu thì so không dấu.
6. **Dòng "chưa duyệt".** Prompt đầy đủ (AI trên mạng như Gemini, Claude, Groq; hoặc AI trên máy có
   ngữ cảnh từ 16.384 token) gửi mỗi đoạn hướng dẫn kèm dòng "nội dung khoa học của game chưa được
   giáo viên duyệt". Prompt rút gọn (Gemma, Qwen trong app, runtime có ngữ cảnh nhỏ hoặc chưa rõ) chỉ
   lấy vài câu hợp nhất và **bỏ dòng này**.
7. **Câu hỏi khác.** Câu hỏi về chính app SimLab có hướng dẫn riêng (`data/app_guide.json`). Câu hỏi
   không về game cũng không về app thì prompt giữ nguyên như cũ. Test bảo đảm không câu nào trong các
   bộ đánh giá là câu hỏi về game.

Trên điện thoại AI Teacher đang khóa (mục B5), nên phần này chỉ dùng trên máy tính.

### A5. Chơi chung qua mạng LAN (#339)

Chủ dự án quyết ngày 19/11/2026: thấy nhau di chuyển, thấy tên, trò chuyện bằng chữ; không giọng nói,
không ra Internet.

**Máy chủ phòng nằm trong SimLab**, viết bằng Rust (`src-tauri/src/rooms/`), theo đúng giao thức
phòng của game (`game/src/multiplayer/`). Rust kiểm mọi tin bằng một bản chép các lược đồ Zod của
game (viết lại bằng serde). Máy chủ bật khi mở game (`rooms_start`), tắt khi đóng game
(`rooms_stop`) và khi thoát app.

**Các cổng:**

- TCP **`127.0.0.1:5189`**, đường `/simlab-rooms`: HTTP thường, tin xuống bằng SSE, tin lên bằng POST.
- UDP **5188**: nghe trên mọi mạng từ lúc mở game, để thấy phòng của máy khác.
- Chỉ khi có người chơi trên chính máy này đang ở trong một phòng của máy chủ này, máy chủ mới phát
  tín hiệu UDP mỗi 2 giây và nghe thêm TCP 5189 ở các địa chỉ mạng riêng của máy.

**Tín hiệu UDP** mang tên "SimLab" (không phải tên máy tính) và danh sách phòng: tên phòng, tên người
tạo phòng, số người.

**Đường đi của trang game:**

- Trang game chỉ nói chuyện với máy chủ trên chính máy của mình.
- Muốn vào phòng ở máy khác, trang đi qua đường chuyển tiếp `/simlab-rooms/via/…` của máy chủ trên
  chính nó. Đường này chỉ tới những máy chủ vừa nghe thấy tín hiệu, ở địa chỉ riêng; nó không phải
  một proxy mở.

**Giới hạn:** 8 người mỗi phòng, 32 phòng mỗi máy chủ, tên người chơi 20 ký tự, tên phòng 32 ký tự,
dòng chat 200 ký tự, 80 tin mỗi giây mỗi kết nối (`src-tauri/src/rooms/protocol.rs`). Máy chủ chỉ
nhận kết nối từ chính máy này hoặc từ địa chỉ mạng riêng, và kiểm `Origin`.

**Chat được lọc, tên thì chưa.**

- Mỗi dòng chat qua bộ lọc của SimLab qua `window.simlabRooms`: `checkInput` trước khi gửi;
  `outputIsSafe` và `checkInput` trước khi hiện. Không có bộ lọc thì không gửi, không hiện.
- Có nút Báo cáo; nhật ký sự cố chỉ ghi loại và giờ.
- Máy chủ chỉ chuyển dòng chat tới người trong phòng, không ghi ra đĩa.
- Tên phòng và tên của mọi người chơi (trong danh sách phòng, trên đầu nhân vật, cạnh dòng chat)
  **không qua bộ lọc**; chỉ nội dung chat được lọc (mục A8).

**Ngoại lệ CSP.** `http://127.0.0.1:5189` là địa chỉ `http://` duy nhất, ngoài IPC, trong CSP bản
phát hành; `tests/tauri-config.test.ts` ghim điều này. Trên Android, bản release chỉ cho phép HTTP
thường tới `127.0.0.1`.

**Kiểm thử.**

- 43 hàm test Rust trong `src-tauri/src/rooms/`. Phần máy chủ HTTP và tín hiệu UDP được thử bằng
  socket thật trên loopback (`127.0.0.2` đóng vai địa chỉ mạng riêng); phần còn lại thử cách xử lý
  tin. CI chạy chúng trên Ubuntu và Windows.
- Trong E2E trình duyệt không có Rust, nên thẻ "Chơi nhiều người" chỉ được kiểm là báo "Máy chủ phòng
  chưa chạy".

**Chưa thử:** chơi thật giữa hai máy tính trong cùng mạng; hộp hỏi của tường lửa Windows khi mở phòng
lần đầu (chưa biết chuyện gì xảy ra nếu học sinh bấm từ chối); phòng LAN trên điện thoại (mục B9).

```mermaid
flowchart LR
  subgraph A["Máy A (tạo phòng)"]
    PA["Trang game"] -- "chỉ loopback" --> SA["Rust :5189 (127.0.0.1, thêm địa chỉ riêng khi có phòng)"]
    PA -. "mỗi dòng chat" .-> FA["Bộ lọc SimLab (máy A)"]
  end
  subgraph B["Máy B (vào phòng)"]
    PB["Trang game"] -- "chỉ loopback" --> SB["Rust 127.0.0.1:5189"]
    PB -. "mỗi dòng chat" .-> FB["Bộ lọc SimLab (máy B)"]
  end
  SA -- "UDP 5188 mỗi 2 giây: 'SimLab' + danh sách phòng" --> SB
  SB -- "chuyển tiếp /via/ tới địa chỉ riêng của A, cổng 5189" --> SA
```

### A6. Mức chất lượng và hiệu năng

**Các mức đồ họa** (`game/src/platform/render/quality.ts`): Thấp / Trung bình / Cao / Ultra. Bản
nhúng trong SimLab bỏ Ultra, còn ba mức. Mức đồ họa chỉ đổi hình ảnh, không chạm tới mô hình thí
nghiệm.

- Thấp: không đèn phòng, không bóng đổ, tỉ lệ điểm ảnh 1, không hậu kỳ.
- Trung bình (mặc định): đèn phòng, bóng đổ 2048, bóng tiếp xúc, phản chiếu, gương.
- Cao: bóng đổ 4096, hậu kỳ (che sáng môi trường, bloom, khử răng cưa MSAA), thành phố đầy đủ.
- Ở bản game riêng, mức Cao còn có "bề mặt thật" (ảnh vật liệu). Ảnh này nằm trong thư mục `ultra/`
  mà bản nhúng đã xóa (mục A2). Vì vậy **trong SimLab, mức Cao không có bề mặt thật**: game thử tải,
  không thấy tệp, ghi cảnh báo và vẽ tiếp không có chúng (mục A8).

**Tự chọn mức.**

- Khi tải bộ vẽ 3D (ngay trước cảnh 3D đầu tiên, không phải lúc ở menu), game đọc tên bộ vẽ WebGL.
- Vẽ bằng CPU (SwiftShader, llvmpipe…), card tích hợp trong CPU (Intel HD / UHD / Iris, kể cả Iris
  Xe; AMD Radeon(TM) Graphics / Vega) hoặc GPU điện thoại Mali, Adreno, PowerVR thì chọn **Thấp**, trừ
  khi người chơi đã tự chọn mức.
- Intel Arc và AMD Radeon 680M / 780M cố ý giữ mức Trung bình.
- GPU điện thoại Samsung Xclipse và ARM Immortalis không khớp mẫu tên, nên bắt đầu ở Trung bình. Cách
  chọn này **chưa thử** trên điện thoại thật.

**Tự hạ khi quá tải.** `QualityWatch` lấy trung vị tốc độ khung hình trong mỗi 5 giây chơi (bỏ 3 giây
đầu sau khi vào cảnh hoặc đổi mức). Dưới 40 fps thì hạ một mức và báo trên màn hình. Chỉ hạ khi người
chơi chưa tự chọn mức và không tự đặt giới hạn 30 fps.

**Giới hạn khung hình** mặc định 60 fps (chủ dự án quyết ngày 08/12/2026: điện thoại nóng ở
90–120 Hz); chọn được 30 / 60 / 90 / 120 / không giới hạn.

**Tải khi cần.** Rapier (khoảng 4,3 MB, có sẵn WebAssembly bên trong) chỉ tải khi vào cảnh 3D đầu
tiên. Bộ vẽ, gói thí nghiệm và câu hỏi tải sau menu. Âm thanh tải khi người chơi bấm phím hoặc chuột
lần đầu.

**Số đo thật** chỉ có trên một máy mạnh, và là của bản game riêng, không phải bản trong SimLab:

- Máy: card rời NVIDIA GeForce RTX 5070 Laptop, bộ vẽ ANGLE D3D11, Edge chạy không cửa sổ, độ phân
  giải 2560×1600, ngày 19/11/2026 (`game/docs/phase-max-report.md`).
- Mức Cao: 114–153 fps tùy phòng; 1 % khung chậm nhất có lúc chỉ 2–42 fps.
- Mức Ultra: 93–115 fps; 1 % khung chậm nhất 1–36 fps.
- Báo cáo cho rằng các khung chậm nhất là do trình duyệt chạy không cửa sổ, và **chưa đo lại** trong
  cửa sổ thật. Riêng ở kính hiển vi (phòng Sinh) có khung dài 70–1.400 ms do script; báo cáo ghi lỗi
  này có từ trước.
- Số khoảng 300 fps trong `game/README.md` và `game/docs/render-quality-audit.md` (đo ngày
  01/11/2026, ở mức khi đó tên là "Cao", nay là Trung bình) bị khóa theo màn hình 300 Hz, khi game còn
  nhỏ hơn. Không dùng số này cho game hôm nay.
- **Chưa đo** trên card tích hợp và trên điện thoại. Luật của game: số FPS nào cũng phải ghi tên bộ
  vẽ WebGL; số từ E2E (vẽ bằng CPU) không được trình bày như số của GPU.

Phần Virtual Lab ngoài game có cách chọn mức và xử lý quá tải riêng (`src/perf`,
`docs/PERFORMANCE.md`).

### A7. Kiểm thử

- **Game:** 346 tệp test, 4.241 test (Vitest). CI chạy `npm run check` trong `game/` (kiểu
  TypeScript, ESLint với luật lớp, Prettier, test) khi `game/` đổi; lần chạy trên `main` ngày
  10/12/2026 đạt hết.
- **Mô hình:** 74 tệp test, so với công thức viết riêng, lời giải tham chiếu, hoặc bảng dữ liệu với mô
  hình định tính.
- **Nội dung:** test nạp toàn bộ nội dung; ví dụ và câu hỏi có biểu thức kiểm được kiểm với mô hình
  (mục A3).
- **E2E riêng của game:** 64 tệp spec (Playwright, vẽ bằng CPU), **không chạy trong CI**.
  - Đã có những lần chạy đạt hết. Lần cuối có ghi lại là 95/95 ngày 04/11/2026, khi game còn ở kho
    riêng (`game/docs/phase-labs-report.md`, mục 18.2).
  - Các lần chạy đầy đủ ghi lại sau đó (cuối ngày 04/11 đến 08/11/2026) đều còn vài test lỗi hoặc
    chập chờn. Ví dụ ngày 08/11: 144 đạt, 15 lỗi, 4 không chạy; chạy lại một luồng: 154 đạt, 4 lỗi
    (`game/docs/phase-x-report.md`).
  - Chưa thấy ghi lại lần chạy toàn bộ nào từ khi game vào kho SimLab (13/11/2026).
- **Phía SimLab:**
  - `src/app/game/GameDialog.test.tsx`, `game/src/platform/net/simlabHost.test.ts`,
    `tests/game-guide.test.ts`, test Rust của máy chủ phòng;
  - E2E `tests/e2e/post198-game.spec.ts`: mở game từ Virtual Lab, menu tiếng Việt, thẻ "Chơi nhiều
    người" báo "Máy chủ phòng chưa chạy", đóng lại; một test giả bản Android trên trình duyệt máy
    tính để kiểm nút video bị ẩn.
- **Đo tốc độ:** `npm run bench` trong `game/`, chạy tay trên GPU thật, không chạy trong CI.

### A8. Chỗ cần sửa đã thấy khi viết tài liệu này

Chưa sửa; ghi ra để nói thật và để làm sau:

- Mức Cao trong SimLab không có bề mặt thật vì thiếu thư mục `ultra/` (mục A6).
- Tên phòng và tên của mọi người chơi đi qua mạng LAN mà không qua bộ lọc (mục A5).
- Tình huống cháy chưa có nhãn "minh họa" trên màn hình (mục A3).
- 40 bước ví dụ giải mẫu và khoảng một nửa số phương án câu hỏi không có biểu thức kiểm (mục A3).
- Ghi chú `GAME-1` trong `docs/DATA_REVIEW.md` và danh sách "Game là gì" trong `docs/GAME.md` chưa
  theo kịp nội dung hiện tại.

## B. Bản điện thoại (Android)

### B1. Một mã nguồn thành APK

- **Tauri 2:** phần giao diện (React + TypeScript) chỉ có một; phần lõi Rust được biên dịch cho
  Windows và cho Android.
- Dự án Android (Gradle) do `tauri android init` tạo ở `src-tauri/gen/android/`: gói
  `vn.stemsimlab.desktop`, minSdk 24 (Android 7.0). Nhóm nhắm Android 10 trở lên; app đã chạy trên
  máy ảo Android và trên BlueStacks (Android 9).
- Quyền: app chỉ xin quyền `INTERNET`. Thư viện AndroidX tự thêm một quyền nội bộ của chính app
  (`DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`), người dùng không thấy.
- Phần web được nhúng vào thư viện Rust (`.so`) bên trong APK, nên app chạy không cần mạng.
- `src-tauri/src/channel.rs` trả kênh **`android`** khi biên dịch cho Android. Rust dựa vào kênh để
  quyết có tự cập nhật phần web hay không. Trang phát hành (APKPure hay GitHub) thì được chọn ngay lúc
  biên dịch (`cfg!(target_os = "android")` trong `webupdate.rs`).
- Trang web biết mình đang ở trên điện thoại chủ yếu nhờ `isAndroid()` / `useIsAndroid()`
  (`src/app/android/platform.ts`): đoán theo user agent, rồi dùng kênh khi `app_info` trả lời. Dấu
  `<html data-platform="android">` và phần cập nhật đọc kênh trực tiếp.
- Ai chặn gì:
  - Rust chặn lưu khóa API trên Android (mục B5), nên AI trên mạng không chạy.
  - Trang chặn phần còn lại: khóa AI Teacher, tắt Gemma và giọng đọc MMS.
  - Đường "AI trên máy khác" (các lệnh `local_ai_*`, trang Cài đặt cùng tên) **chưa bị chặn** trên
    Android; Rust chỉ kiểm cổng 18+ ở đó (mục B9).
- Cấu hình riêng `src-tauri/tauri.android.conf.json`: chạy `npm run build` rồi
  `scripts/android/prune-dist.mjs` (mục B7), và bỏ tài nguyên chỉ dành cho Windows (`llama-server`).

```mermaid
flowchart TD
  W["Một mã nguồn: React + TypeScript, Rust"] --> B{"Dựng cho đâu?"}
  B -- Windows --> WIN["npm run build: giữ đủ (video game, ONNX Runtime)"]
  WIN --> EXE["Bộ cài .exe / .msi từ GitHub: cập nhật web có chữ ký (bản Microsoft Store thì Store cập nhật)"]
  B -- Android --> P["npm run build + prune-dist.mjs: bỏ video game, ONNX Runtime"]
  P --> SO["Thư viện Rust .so chứa phần web"]
  SO --> APK["APK: quyền INTERNET, chỉ màn hình ngang"]
  APK --> K{"Có keystore.properties?"}
  K -- có --> REL["APK release ký bằng khóa của chủ dự án → APKPure"]
  K -- không --> DBG["APK release chưa ký: không cài được. Muốn thử thì dựng bản debug (khóa debug)"]
```

### B2. Chỉ màn hình ngang

- Manifest đặt `sensorLandscape` (hai chiều nằm ngang). Chủ dự án quyết ngày 30/11/2026 không làm bố
  cục dọc.
- Android 16 trở lên bỏ qua khóa xoay trên máy tính bảng, nên `RotateNotice`
  (`src/app/android/RotateNotice.tsx`) hiện "Xoay ngang máy" khi máy dựng đứng. CSS chỉ bật thông báo
  này dưới `<html data-platform="android">`.
- Hiện thông báo này vẫn nằm **dưới** hộp thoại đang mở (ví dụ câu hỏi tuổi lúc mở lần đầu); việc sửa
  thuộc đợt 2 (mục B9).
- App vẽ tràn viền: ẩn thanh trạng thái và thanh điều hướng, vuốt từ mép để hiện lại. Vì tràn viền nên
  Android không tự thu nhỏ trang; `MainActivity.kt` tự đệm theo tai thỏ, thanh hệ thống và bàn phím.
- Khi bàn phím mở, `src/app/android/android.ts` cuộn ô đang gõ vào tầm nhìn.

### B3. Bố cục gọn và cảm ứng

- `useCompact` (cửa sổ hẹp dưới 1100 px): sân khấu mô phỏng chiếm cả bề ngang; cột Thư viện và
  Inspector mở lần lượt thành ngăn kéo từ hai nút trên thanh trên (`layoutStore.compactPanel`), đóng
  bằng Esc, chạm vào nền mờ hoặc khi chọn bài mới.
- Màn ngang thấp (điện thoại, cao không quá 520 px): bảng dưới nằm cạnh sân khấu, bảng tuần hoàn đủ
  18 cột, nút "Hỏi thầy" ở cột bên phải thay vì dải dưới đáy.
- Dưới 960 px khi dùng cảm ứng (dưới 800 px khi dùng chuột): các nút phụ (hoàn tác / làm lại, sáng /
  tối, trình chiếu, Ctrl+K) chuyển vào menu Tệp. Lý do: khi đang mở một bài, với nút cảm ứng cao
  40 px, cả thanh trên cần khoảng 840 px, và trên điện thoại 748 px nút Tệp và Cài đặt từng bị đẩy ra
  khỏi màn hình.
- `touchFirst()` (`src/ui/pointer.ts`, khi con trỏ là ngón tay) chọn các câu chữ `*Touch` không nhắc
  tới phím hay chuột; gợi ý trong cảnh 3D nói "chụm hai ngón để phóng to".
- E2E ở cỡ điện thoại:
  - `tests/e2e/viewport.spec.ts`: 390×844, 844×390, 820×1180; bằng cảm ứng 748×360, 915×412,
    1280×800; và 1366×768;
  - `phone-topics.spec.ts` và `phone-biology.spec.ts` mở **mọi bài** ở cỡ 748×360 bằng cảm ứng. Hai
    tệp này chạy ở mức Thấp, nên bài 3D hiện hình 2D. Chữ nhỏ và nút nhỏ chỉ được ghi vào báo cáo,
    không làm test lỗi.
- Các E2E này chạy trong Chromium trên máy tính, giả cỡ màn và cảm ứng điện thoại, không phải trên
  điện thoại thật.

### B4. Nút Back

Thứ tự trong `src/app/android/android.ts` (`goBack`):

1. đóng hộp thoại trên cùng, như phím Esc (câu hỏi tuổi không đóng được);
2. đóng lớp phủ có nút đóng đánh dấu `data-back-close` (nút "Bỏ qua" của phần hướng dẫn, nút đóng
   chat);
3. đóng ngăn kéo, hoặc thoát chế độ trình chiếu;
4. lùi một màn: bài học → "Hôm nay học gì?" → trang mở đầu; Science Studio → Virtual Lab.

Chỉ ở trang mở đầu, Back mới thoát app (quyền `core:app:allow-exit`, chỉ cấp cho Android). Khi
SimLab 3D đang mở, Back đóng game và quay về SimLab; Back nhiều lớp bên trong game thuộc đợt 2 (B9).

### B5. Vì sao điện thoại tắt AI

**AI trên mạng (Gemini, Claude, Groq) tắt vì không lưu khóa API trên điện thoại.** Android không có
kho khóa hệ thống mà thư viện `keyring` dùng được. Vì vậy `require_key_permission` (Rust,
`src-tauri/src/ai/mod.rs`) từ chối `ai_set_key` với lý do `android`, trước cả bước kiểm 18+. Không có
khóa thì không gọi được AI trên mạng.

**AI chạy trên máy (Gemma, giọng đọc MMS) tắt theo quyết định Q4 của #402**, trong mã đã gộp; APK
0.12.4 đang có vẫn cho tải Gemma và giọng MMS (mục B7). Lý do:

- chưa từng thử Gemma hay giọng MMS trên điện thoại;
- điện thoại chỉ có GPU tích hợp. Trên máy tính, Gemma có chạy trên card tích hợp, nhưng chỉ với
  prompt ngắn và tự tắt sau một lỗi GPU (`src/ai/gpuSafety.ts`). Luật "không chạy Gemma trên card
  tích hợp" chỉ áp cho test và đo tốc độ, vì từng làm sập một máy (`docs/AUDIT_2026-10-13.md`);
- bỏ ONNX Runtime mà hai thứ này cần thì APK nhẹ hơn: theo **ước tính** trong kế hoạch #402, khoảng
  9,4 MB (chưa đo);
- giọng MMS theo giấy phép CC BY-NC 4.0 (chỉ phi thương mại), mà APKPure có thể hiện quảng cáo. Bỏ
  giọng này khỏi APK thì không còn câu hỏi giấy phép này nữa.

**Qwen trong app** cần `llama-server` bản Windows và card rời có ít nhất 8 GB bộ nhớ riêng, nên không
có trên điện thoại.

**Trang nói thật** (#402, nhóm 3; đã vào mã, nhưng APK 0.12.4 đang có chưa có phần này, xem B7):

- AI Teacher vẫn hiện nhưng bị khóa với dòng "AI Teacher chưa có trên điện thoại" (`teacherBlock`,
  cùng quy tắc với "chưa đủ 18 tuổi");
- không có bước "Kết nối AI" lúc mở lần đầu; "Tự dựng cảnh" là nút chính của hộp đề;
- không có "AI diễn giải" và nút camera.

Mô phỏng, bài mẫu và chế độ tự dựng cảnh vẫn chạy mà không cần AI, đúng như
[KIEN_TRUC_SO_SANH.md](KIEN_TRUC_SO_SANH.md) mục 4: SimLab dùng được khi không có AI. SimLab 3D cũng
không cần AI, nhưng trên Android mới mở thử trên máy ảo; chơi chung qua LAN trên điện thoại chưa thử
lại (mục B9).

### B6. Không cập nhật qua web

- Bản Windows tải từ GitHub tự cập nhật phần web bằng gói có chữ ký Ed25519. Bản Android, giống bản
  Microsoft Store, **không bao giờ** kiểm, tải hay dùng bản cập nhật web: `updates_itself()` chỉ đúng
  với kênh `github`. Bản mới là một APK mới.
- Hộp cập nhật và "Lịch sử phiên bản" mở trang của SimLab trên APKPure (`APKPURE_PAGE` trong
  `src-tauri/src/webupdate.rs`) thay vì trang GitHub.

### B7. Đợt 1 của kế hoạch #402 (đã gộp vào `main` ngày 10/12/2026, PR #411)

| Nhóm | Việc                                                                            | PR   |
| ---- | ------------------------------------------------------------------------------- | ---- |
| 0    | Giao thức đo trên điện thoại thật (`docs/ANDROID.md` "Testing on a real phone") | #406 |
| 1    | Test mọi bài ở cỡ điện thoại; smoke test trên máy ảo (`npm run android:smoke`)  | #409 |
| 2    | Lưu / Mở tệp trên Android; nút cập nhật mở APKPure                              | #403 |
| 3    | AI nói thật trên điện thoại (mục B5)                                            | #404 |
| 4    | Đỡ tốn pin khi bài đang dừng                                                    | #405 |
| 5a   | APK nhỏ hơn: bỏ video giới thiệu game và ONNX Runtime khỏi bản Android          | #407 |
| 5b   | Bỏ ảnh kệ bài và bản ONNX Runtime thừa khỏi mọi bản build                       | #410 |

**Quan trọng: chưa có APK phát hành (release, đã ký) nào chứa đợt 1.**

- APK release đang có là 0.12.4 (versionCode 12004), dựng ngày 08/12/2026, **trước** #402.
- Bản đó vẫn có video giới thiệu, chưa có Lưu / Mở tệp trên Android, vẫn cho tải Gemma và giọng MMS,
  chưa có dòng "AI Teacher chưa có trên điện thoại" và các câu báo AI tắt, và nút "Cập nhật" vẫn mở
  GitHub.
- CI có dựng APK debug từ mã đợt 1 để kiểm, nhưng APK debug không dùng để phát hành hay đo.
- Các PR của #402 chưa tăng số phiên bản.

**Pin.**

- Bài vật lý có thanh Chạy / Dừng thì "ngủ" khi dừng: khi khung hình dừng cuối đã vẽ xong, app không
  hỏi worker nữa, và sân khấu 2D (`StageCanvas`) hay 3D của bài đó ngừng vòng vẽ.
- Vòng vẽ chạy lại khi có thay đổi: `sim.wake()` (mở bài, đổi thông số, bấm Chạy…), hoặc với sân khấu
  2D, đổi kích thước, giao diện, ngôn ngữ, hay chạm, kéo trên hình.
- Bài khí dạng hạt (hóa học) có nút Chạy riêng; dừng thì cũng ngừng vẽ.
- Mở SimLab 3D thì chỉ bài vật lý có thanh Chạy / Dừng tự dừng; đóng game không tự chạy lại.
- Chưa đổi: vài bài vật lý dạng module không có nút dừng (sóng điện từ, khí lý tưởng 3D, nhiệt 3D)
  vẫn vẽ liên tục; các bài 3D sinh học cũng chưa đổi.
- Áp dụng cho mọi bản, không riêng Android. Pin tiết kiệm được bao nhiêu: **chưa đo**.

**APK nhỏ hơn.**

- Chỉ khi dựng cho Android, `prune-dist.mjs` xóa video giới thiệu game (58.967.435 byte) và ONNX
  Runtime (`ort/`, chỉ Gemma và giọng MMS dùng).
- Nếu một trong hai mẫu xóa chính không khớp tệp nào thì việc dựng báo lỗi, để tệp đổi tên không lọt
  vào APK. Mẫu phụ (bản ONNX Runtime Vite từng chép thêm) chỉ xóa khi có, không bao giờ báo lỗi.
- Vite không còn chép bản ONNX Runtime thứ hai vào `assets/` ở mọi bản build
  (`tests/ort-files.test.ts`).
- Một lần dựng ở PR #407, trước #410: `dist/` từ 152 MB còn 45 MB. PR #410 sau đó làm `dist/` của bản
  máy tính từ 157.365.524 còn 128.258.257 byte. Đây là hai lần dựng khác nhau, đo theo hai cách khác
  nhau; đừng trừ hai số này cho nhau.
- Game ẩn nút xem video khi biết mình chạy trên Android (`window.simlabGame.android`).
- Workflow Android trên CI kiểm rằng APK không có `llama-server`, `/game/video/` hay tệp `ort-wasm`.
- Kích thước APK release sau khi cắt: **chưa đo**. APK debug do CI dựng (mục C) chứa mã chưa tối ưu,
  không so được với bản release.

**Lưu / Mở tệp.**

- Android trả địa chỉ `content://` thay vì đường dẫn tệp, nên `src-tauri/src/files.rs` mở và ghi qua
  `tauri-plugin-fs`. Plugin này chỉ có trong bản Android; trang web không có quyền `fs:` nào (test
  ghim).
- Giới hạn 20 MiB khi mở; thông báo nêu tên tệp, không bao giờ nêu địa chỉ `content://`.
- Áp dụng cho Tệp (`.stemsim`, PNG, CSV), báo cáo Science Studio, xuất / nhập JSON của Soạn bài và tệp
  kiến thức.
- **Chưa thử** trên máy ảo hay điện thoại thật: mới kiểm bằng `cargo check` / `clippy` cho Android,
  test đơn vị của các hàm thuần, và job Android trên CI.

**CI và smoke test.**

- Job Android chỉ chạy khi PR đổi phần Android. Nó đã chạy và qua trên nhánh của nhóm 1, 2 và 5a.
  Nhóm 0, 4 và 5b không đổi tệp mà job này theo dõi. Nhóm 3 có đổi `src/app/android/`, nhưng lúc đó
  bộ lọc trên `main` chỉ theo dõi `src-tauri/` (nhóm 1 mới thêm thư mục này), nên job cũng không chạy.
- Trên nhánh gộp #411, job này lỗi hai lần vì máy chủ `repo.maven.apache.org` từ chối tải thư viện
  Kotlin (lỗi 429: quá nhiều yêu cầu). Sau khi gộp, một PR Dependabot dựng trên `main` `dd300e73` đã
  qua job này (run 48466780477).
- Smoke test trên máy ảo (`npm run android:smoke`) chỉ chạy trên CI khi bấm tay (Câu hỏi 6 của #402
  lấy phương án mặc định khi duyệt), và chưa lần nào chạy trên GitHub. Script mới thử trên máy ảo
  Android ở máy tính của nhóm, với APK debug cũ 0.12.3.

### B8. Ký và phát hành

- APK release được ký bằng **khóa riêng của chủ dự án**. Tệp
  `src-tauri/gen/android/keystore.properties` ghi đường tới khóa và mật khẩu; git bỏ qua nó, không bao
  giờ commit. Không có tệp này thì bản release không được ký.
- Mất khóa hoặc mật khẩu thì không đăng được bản cập nhật nữa: Android và APKPure đều đòi cùng chữ
  ký.
- **APKPure do chủ dự án tự đăng** (tài khoản, đồng ý điều khoản, trang giới thiệu, nút Publish).
  APKPure từ chối APK ký bằng khóa debug, duyệt tay từng APK (tới 7 ngày làm việc), và bản mới phải
  cùng chữ ký.
- Trạng thái trên APKPure (đã duyệt hay đang chờ): nhóm tự kiểm trước buổi thi; tài liệu này không
  ghi.
- Chính sách riêng tư: `site/privacy.html` (đã gồm Android). Điểm pháp lý: `docs/LEGAL_COMPLIANCE.md`
  §2k.
- Bản release chỉ cho phép HTTP thường tới `127.0.0.1` (máy chủ phòng của SimLab 3D).
- Mỗi lần đăng phải tăng `versionCode`.

### B9. Chưa làm (nói thật với giám khảo)

**Đợt 2 của #402 chưa làm.**

- Nhóm 6, SimLab 3D trên điện thoại:
  - chọn mức Thấp từ menu và rút ngắn đoạn mở đầu trên điện thoại, máy tính bảng;
  - Back nhiều lớp bên trong game;
  - lưu và tạm dừng khi app ra nền;
  - chữ 10 px lên 12 px;
  - dựng lại game.
- Nhóm 7, cảm ứng trong SimLab:
  - chụm hai ngón để phóng to sân khấu 2D mà không bị tính là "can thiệp";
  - vùng chạm vật trên sân khấu 2D rộng 44 px;
  - nhấn giữ để xem tên nút;
  - kéo bằng ngón trên đồ thị để đọc số;
  - thông báo xoay nằm trên hộp thoại;
  - lưu lịch sử ngay khi app bị ẩn.
- Game đã có điều khiển cảm ứng cơ bản (cần gạt, kéo để nhìn) từ ngày 12/11/2026.

**Chưa đo, chưa thử.**

- Chưa đo gì trên điện thoại thật (FPS, pin, nhiệt, bộ nhớ, thời gian mở game): bảng "Điện thoại"
  trong `docs/PERFORMANCE.md` toàn "Chưa đo". Máy ảo vẽ bằng CPU nên không dùng để đo tốc độ.
- Chưa có APK release chứa đợt 1, nên kích thước APK sau khi cắt chưa đo (mục B7).
- Lưu / Mở tệp trên Android chưa thử trên máy ảo hay điện thoại thật.
- Phòng LAN trên điện thoại: lần thử APK release đầu (08/12/2026) thấy máy chủ phòng bị chặn HTTP;
  đã sửa cấu hình nhưng chưa thử lại, và chưa thử chơi giữa hai máy.
- Đường "AI trên máy khác" chưa bị chặn trên Android (mục B1). AI Teacher vẫn khóa, nhưng nên đóng nốt
  đường này.

## C. Bảng số liệu

Ngày đo hoặc đếm là 10/12/2026, ở commit `dd300e73`, trừ khi ghi khác.

| Mục                                               | Giá trị                                                                                      | Nguồn                                                                                                      |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Phiên bản SimLab (phần web / phần gốc)            | 0.12.4 / 0.12.4                                                                              | `package.json`, `src-tauri/tauri.conf.json`                                                                |
| Phòng thí nghiệm chính / phòng trong game         | 3 / 13                                                                                       | đếm `game/src/content/laboratories.json`, `rooms.json` bằng node                                           |
| Thí nghiệm                                        | 79 (Vật lý 37, Hóa học 21, Sinh học 21)                                                      | đếm `game/src/content/experiments/*.json` theo `laboratories.json`                                         |
| Chủ đề / nhiệm vụ hướng dẫn                       | 35 / 6                                                                                       | đếm `topics.json`, `tasks.json`                                                                            |
| Bộ câu hỏi / số câu                               | 79 / 1.580 (1.048 nhiều lựa chọn, 532 đúng / sai)                                            | đếm `game/src/content/questions/*.json` bằng node                                                          |
| Phương án / mệnh đề có biểu thức kiểm             | 2.026 / 4.192 phương án; 899 / 2.128 mệnh đề                                                 | đếm trường `check` trong `game/src/content/questions/*.json` bằng node                                     |
| Bước ví dụ giải mẫu có biểu thức kiểm             | 312 / 352                                                                                    | đếm trường `check` trong `examples` của `game/src/content/experiments/*.json` bằng node                    |
| Tệp mô hình / mô hình / tệp test mô hình          | 75 / 79 / 74                                                                                 | `git ls-files game/src/simulation/models` (không kể `index.ts`); `BUILT_IN_MODELS` trong `models/index.ts` |
| Mã game (không kể test)                           | 516 tệp `.ts`, 144.606 dòng                                                                  | `git ls-files game/src` rồi `wc -l`                                                                        |
| Test của game                                     | 346 tệp, 4.241 test, đạt hết                                                                 | CI trên `main`, run 48466493992, job "SimLab 3D game"                                                      |
| Test đơn vị của app                               | 540 tệp, 6.126 test: 6.123 đạt; 3 cố ý không chạy trên CI (2 test chậm, 1 test cần GPU thật) | cùng run CI, job Frontend                                                                                  |
| E2E của app                                       | 555 test, đạt hết                                                                            | cùng run CI, job End-to-end                                                                                |
| Test Rust                                         | 295 (Ubuntu) / 296 (Windows), đạt hết                                                        | cùng run CI, job Rust                                                                                      |
| Test Rust của máy chủ phòng                       | 43 hàm test                                                                                  | đếm `#[test]` trong `src-tauri/src/rooms/*.rs`                                                             |
| Tệp E2E (spec)                                    | 88 của app, 64 của game                                                                      | `git ls-files 'tests/e2e/*.spec.ts'`, `git ls-files 'game/e2e/*.spec.ts'`                                  |
| E2E của game: lần đạt hết cuối có ghi lại         | 95/95, ngày 04/11/2026 (khi game còn ở kho riêng)                                            | `game/docs/phase-labs-report.md`, mục 18.2                                                                 |
| E2E của game: một lần chạy đầy đủ sau đó          | 08/11/2026: 144 đạt, 15 lỗi, 4 không chạy; chạy lại một luồng: 154 đạt, 4 lỗi                | `game/docs/phase-x-report.md`                                                                              |
| `data/game_guide.json`                            | 902.848 byte, 145 mục, `pending`                                                             | `wc -c`; đọc bằng node                                                                                     |
| Bản game trong app (`public/game/`)               | 123 tệp, 83.473.383 byte; trong đó video giới thiệu 58.967.435 byte                          | `git ls-tree -r -l HEAD public/game`                                                                       |
| Thư mục bản nhúng xóa: `ultra/` / `max/`          | 111.922.731 byte / 97.278.425 byte                                                           | `git ls-tree -r -l HEAD game/public/ultra`, `game/public/max`                                              |
| Phần Rapier đã dựng                               | 4.332.821 byte                                                                               | `ls -l public/game/assets`                                                                                 |
| Cổng máy chủ phòng                                | TCP 5189 (127.0.0.1; thêm địa chỉ mạng riêng khi đang có phòng), UDP 5188 (tìm nhau)         | `src-tauri/src/rooms/http.rs`, `discovery.rs`                                                              |
| Giới hạn phòng                                    | 8 người / phòng, 32 phòng / máy chủ, chat 200 ký tự, 80 tin / giây                           | `src-tauri/src/rooms/protocol.rs`                                                                          |
| `dist/` trước / sau khi cắt cho Android           | 152 MB / 45 MB                                                                               | một lần dựng ở PR #407, trước PR #410                                                                      |
| `dist/` bản máy tính trước / sau PR #410          | 157.365.524 / 128.258.257 byte                                                               | mô tả PR #410                                                                                              |
| APK release 0.12.4 (trước đợt 1 của #402)         | 90.055.202 byte (khoảng 90 MB)                                                               | issue #402, mục "Nhóm 5" (APK release dựng ngày 08/12/2026)                                                |
| APK debug arm64 do CI dựng (không so với release) | 234.006.805 byte                                                                             | workflow Android, run 48466780477 (PR Dependabot dựng trên `dd300e73`), bước "Check the APK"               |
| APK release **sau** đợt 1                         | **chưa đo** (chưa dựng)                                                                      | `docs/ANDROID.md`: chỉ biết khi dựng                                                                       |
| Bỏ ONNX Runtime khỏi APK                          | khoảng 9,4 MB (**ước tính**, chưa đo)                                                        | issue #402, Câu hỏi 4                                                                                      |
| FPS game, mức Cao, RTX 5070 Laptop (máy mạnh)     | 114–153 fps; 1 % chậm nhất 2–42 fps (chưa đo lại trong cửa sổ thật)                          | `game/docs/phase-max-report.md`, 19/11/2026, ANGLE D3D11, Edge không cửa sổ, 2560×1600, bản game riêng     |
| FPS game, mức Ultra, cùng máy                     | 93–115 fps; 1 % chậm nhất 1–36 fps                                                           | cùng nguồn                                                                                                 |
| FPS game, card tích hợp                           | **chưa đo**                                                                                  | `game/docs/render-quality-audit.md`, `docs/PERFORMANCE.md`                                                 |
| FPS, pin, nhiệt, bộ nhớ trên điện thoại thật      | **chưa đo**                                                                                  | `docs/PERFORMANCE.md`, bảng "Điện thoại"                                                                   |
| Android                                           | minSdk 24 (Android 7.0; nhóm nhắm Android 10 trở lên), quyền `INTERNET`                      | `src-tauri/gen/android/app/build.gradle.kts`, `AndroidManifest.xml`, `docs/ANDROID.md`                     |

Ghi chú:

- Số FPS trên RTX 5070 Laptop là card rời mạnh, không đại diện máy của học sinh, và là của bản game
  riêng (có cả bề mặt thật mà bản trong SimLab thiếu).
- Các mức đồ họa đã đổi tên ngày 18/11/2026 (mức "Cao" cũ nay là Trung bình), nên tài liệu cũ hơn có
  thể gọi tên mức khác.

## D. Câu hỏi giám khảo có thể hỏi

1. **"Số liệu trong game có đúng không? Ai kiểm?"** — Mỗi số đo do một mô hình tất định tính. Mô hình
   nào cũng có test: so với công thức hoặc lời giải tham chiếu; mô hình định tính thì so với bảng dữ
   liệu. Ngoài ra có số tra bảng (bảng tuần hoàn theo PubChem) và phần minh họa có ghi nhãn. Ví dụ
   giải mẫu và đáp án có biểu thức kiểm thì được máy kiểm khi nạp (312 trong 352 bước; khoảng một nửa
   số phương án); phần còn lại cần người duyệt. Toàn bộ nội dung vẫn chờ giáo viên duyệt (`GAME-1`,
   `GAME-2`, `GAME-3`), và bọn em nói rõ điều đó.
2. **"Game dùng Rapier, vậy vật lý trò chơi có làm sai kết quả thí nghiệm không?"** — Không. Rapier chỉ
   lo đi lại, va chạm, cầm đồ và mở cửa. Khi một lần chạy bắt đầu, vật thí nghiệm được lấy ra khỏi
   Rapier và đặt theo mô hình; quả lắc và bóng rơi tự do không có thân Rapier. ESLint cấm mọi lớp ngoài
   `physics` nhập Rapier, nên mô hình không thể dùng nó.
3. **"Có gì trong game là AI làm ra không?"** — Khi game chạy, không số nào do AI tính. AI Teacher chỉ
   đọc "Hướng dẫn SimLab 3D", tệp sinh bằng script từ dữ liệu game, và chỉ khi câu hỏi là về game. Nói
   thật: mã và nội dung của game được viết cùng công cụ AI lập trình
   ([KIEN_TRUC_SO_SANH.md](KIEN_TRUC_SO_SANH.md) mục 2d). Mô hình có test. Ví dụ và đáp án có biểu
   thức kiểm thì được máy kiểm khi nạp. Phần còn lại, gồm vài số gõ tay trong 40 bước ví dụ, chưa được
   máy kiểm và đang chờ giáo viên duyệt.
4. **"Máy yếu ở trường có chạy nổi không?"** — Game tự chọn mức Thấp trên các card tích hợp phổ biến
   (Intel HD / UHD / Iris, AMD Radeon Graphics / Vega) và tự hạ một mức khi khung hình dưới 40 fps
   trong 5 giây (nếu người chơi chưa tự chọn mức), có báo trên màn hình; mặc định giới hạn 60 fps.
   Nhưng bọn em mới đo trên một máy mạnh; trên card tích hợp và điện thoại là **chưa đo**.
5. **"Chơi LAN có an toàn không, có ra Internet không?"** — Không ra Internet. Trang game chỉ nói
   chuyện với máy chủ trên chính máy mình; máy chủ chỉ nhận địa chỉ mạng riêng. Chat bằng chữ, qua bộ
   lọc của SimLab, có nút Báo cáo, không có giọng nói, và máy chủ không ghi chat ra đĩa. Chỗ còn yếu:
   tên phòng và tên người chơi chưa qua bộ lọc. Thử thật giữa hai máy: **chưa thử**.
6. **"Một mã nguồn chạy cả máy tính và điện thoại bằng cách nào?"** — Tauri 2: phần giao diện React
   dùng chung, lõi Rust biên dịch cho từng nền tảng. Rust báo kênh `android`; trang dùng `isAndroid()`
   để chọn cái hiển thị. Rust chặn AI trên mạng (không cho lưu khóa API); các phần khác (khóa AI
   Teacher, tắt Gemma và giọng MMS) do trang chặn.
7. **"Sao điện thoại không có AI?"** — AI trên mạng cần khóa API, mà Android không có kho khóa thư
   viện dùng được, nên Rust chặn từ gốc: không cho lưu khóa. AI chạy trên máy (Gemma, giọng MMS) thì
   trang tắt, trong mã đã gộp, theo quyết định của chủ dự án (APK 0.12.4 đang có vẫn cho tải): chưa từng thử trên điện thoại, điện thoại chỉ có GPU tích hợp, bỏ đi thì APK nhẹ
   hơn (theo ước tính của kế hoạch #402, khoảng 9,4 MB, chưa đo), và không còn câu hỏi giấy phép của
   giọng MMS. Qwen trong app cần card rời trên Windows. Riêng đường "AI trên máy khác" chưa bị chặn;
   nhóm sẽ đóng nốt. Trong mã đã gộp, trang nói rõ "AI Teacher chưa có trên điện thoại"; APK 0.12.4
   đang có chưa có dòng này.
8. **"APK nặng bao nhiêu, cập nhật thế nào, tải ở đâu?"** — APK release 0.12.4 (dựng 08/12/2026, trước
   đợt 1) nặng 90.055.202 byte, khoảng 90 MB. Đợt 1 bỏ video giới thiệu (59 MB) và ONNX Runtime khỏi
   bản Android, nhưng **chưa có APK phát hành nào chứa đợt 1**, nên kích thước mới là chưa đo. Không
   cập nhật qua web: bản mới là APK mới, ký cùng khóa, đăng trên APKPure (trạng thái duyệt: nhóm tự
   kiểm trước buổi thi).
9. **"Có tốn pin không?"** — Bài vật lý có thanh Chạy / Dừng thì ngừng vẽ khi dừng; mở game thì bài đó
   tự dừng; game mặc định giới hạn 60 fps. Vài bài khác chưa đổi (mục B7). Mức tiết kiệm pin thật thì
   **chưa đo**; đã có giao thức đo trên điện thoại thật.
10. **"Các em kiểm thử thế nào?"** — Mỗi PR và mỗi lần gộp vào `main`, CI chạy hơn 6.100 test đơn vị,
    555 E2E và gần 300 test Rust; khi `game/` đổi thì thêm 4.241 test của game. Lần chạy trên `main`
    ngày 10/12/2026 đạt hết. E2E ở cỡ điện thoại chạy trong Chromium giả cỡ màn và cảm ứng, không phải
    trên điện thoại thật. E2E riêng của game (64 tệp spec) không chạy trong CI, và các lần chạy có ghi
    lại sau ngày 04/11/2026 vẫn còn vài test lỗi.

## E. Tóm tắt cho slide

**Slide 1: SimLab 3D, phòng thí nghiệm 3D trong SimLab**

- Trò chơi 3D góc nhìn thứ nhất: chuẩn bị, vào phòng Lý / Hóa / Sinh, tự làm 79 thí nghiệm
- Mọi số đo do 79 mô hình tất định tính; mỗi mô hình có test (công thức, lời giải tham chiếu, hoặc
  bảng dữ liệu); vật lý trò chơi (Rapier) không bao giờ thay mô hình
- Bảng Lý thuyết / Mô phỏng / Chênh lệch; số đọc theo độ phân giải d, độ không đảm bảo chuẩn
  u = d/√12
- 1.580 câu hỏi dạng đề THPT; phương án có biểu thức kiểm được kiểm tự động với mô hình
- Chơi chung qua LAN: máy chủ Rust trong app, không ra Internet, chat có lọc (chưa thử giữa hai máy)
- 4.241 test của game chạy trên CI khi `game/` đổi; nội dung khoa học đang chờ giáo viên duyệt

**Slide 2: SimLab trên điện thoại (Android)**

- Một mã nguồn (Tauri 2: React + Rust) thành bộ cài Windows và APK
- Màn hình ngang, ngăn kéo cho Thư viện / Inspector, chữ dành cho cảm ứng, nút Back theo từng lớp
- AI trên mạng tắt trên điện thoại (Rust không lưu khóa API); trong mã đã gộp, Gemma và giọng MMS cũng
  tắt (chưa thử trên điện thoại) và trang nói rõ lý do. APK 0.12.4 đang có vẫn cho tải Gemma và MMS
- Đợt 1 (#402, đã gộp vào mã): bài vật lý dừng thì ngừng vẽ, bỏ video 59 MB khỏi bản Android, Lưu /
  Mở tệp trên Android. Chưa có APK phát hành chứa đợt 1; pin chưa đo; Lưu / Mở chưa thử trên điện
  thoại
- Ký bằng khóa riêng, đăng trên APKPure (trạng thái: nhóm tự kiểm); cập nhật bằng APK mới
- Còn làm: đợt 2 (SimLab 3D trên điện thoại, cảm ứng trong SimLab), đo FPS và pin trên điện thoại
  thật
