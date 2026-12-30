# SimLab 3D (trò chơi phòng thí nghiệm 3D) trong SimLab

**Trạng thái:** bản chính thức của trò chơi trong 0.8.1. Đưa vào 0.8.1 theo yêu cầu của người dùng
ngày 12/11/2026 ("tích hợp game vào được trong đêm nay và hoàn thành đóng gói bản mới trong 6h
sáng"); ngày 13/11/2026 người dùng bỏ nhãn "Bản thử nghiệm" và dòng ghi chú trên thanh của game
("vì đây là bản chính thức của trò chơi"). Nội dung khoa học trong game vẫn **đang chờ giáo viên
duyệt** (DATA_REVIEW `GAME-1`): bỏ nhãn trên giao diện không có nghĩa là nội dung đã được duyệt.

## Game là gì

Trò chơi góc nhìn thứ nhất, viết bằng TypeScript + three.js + Rapier, do máy B làm:

- Người chơi chuẩn bị ở phòng chuẩn bị (đọc nội quy; bấm một lần ở bồn rửa là nhân vật tự rửa tay đủ các bước, bấm một lần ở tủ đồ là tự mặc áo blouse, đeo kính và găng tay).
- Sau đó đi qua sảnh vào các phòng thí nghiệm. Khu Vật lý có mười phòng, mỗi phòng một mảng kiến thức (Động học, Điện học, Quang học…); học sinh tự lắp dụng cụ tại bàn của từng thí nghiệm rồi chạy.
- Kết quả đo được đặt cạnh kết quả lý thuyết.

Có tiếng Việt và tiếng Anh.

## Nguồn

- Tệp `SimLab 3D - Copy.zip` người dùng đưa ngày 12/11/2026 (23:03).
- Kho git riêng của game, không có remote: commit `934e493` ("Phase F world…"), cộng các thay đổi chưa commit có trong zip.
- **Mã nguồn nằm trong `game/`** (đưa vào ngày 13/11/2026, người dùng: "làm ngay trong 0.8.1"). Gồm `src`, `e2e`, `docs` (báo cáo từng giai đoạn của game), `scripts`, cấu hình, `public/audio` và `public/hub-city`.
- **Không đưa vào kho:**
  - `node_modules`, `.git`, `.claude`, `dist`;
  - `public/models` (mô hình MediaPipe; muốn dùng "khuôn mặt từ ảnh" khi chạy game độc lập thì tải lại theo báo cáo giai đoạn F của game).
- **Texture bề mặt** (`game/public/ultra`, 107 MB, ambientCG CC0; mức Cao của bản độc lập dùng) có trong kho để mã nguồn đủ và test `surfaces.test.ts` của game đạt (người dùng chọn ngày 13/11/2026). App **không** dùng các texture này: `npm run build:game` bỏ chúng khỏi `public/game/`, và bản nhúng không tìm tải chúng (`quality.ts`).

### Bản cập nhật 19/11/2026

- Tệp `D:\SimLab 3D.zip` người dùng đưa ngày 19/11/2026 (16:08, 1,7 GB): "Đây là bản cập nhật mới của game, bạn hãy add vào". `game/` được thay bằng bản này. Thêm mới, theo báo cáo giai đoạn trong `game/docs/` (`phase-g2-report.md`, `phase-max-report.md`, `phase-w-report.md`): vụ khẩn cấp (cháy, đội ứng cứu), bảng tuần hoàn (dữ liệu PubChem, có ghi nguồn trong `game/src/content/periodic-table.json`), màn mở đầu tên lửa, nhân vật và chuyển động mới, menu sống động, video giới thiệu, mức đồ hoạ Ultra mới.
- Người dùng chọn (19/11/2026) "Mã + tài nguyên game dùng". **Không đưa vào kho:** `promo/` (845 MB), `node_modules`, `dist*`, `.git`, `.claude`, `graphify-out`, `public/models` (như trước), `public/audio-trial` và `sound-compare.html` (thử âm thanh), vỏ desktop Electron (`electron/`, `npm run app`, `test:app`, `playwright.app.config.ts`, `e2e/*.app.ts`, `scripts/desktop-app.ps1`, `scripts/make-icon.mjs`) và phần đóng gói hình nền Lively (`vite.wallpaper.config.ts`, `wallpaper.html`, `scripts/wallpaper*`). Mã cảnh nền `src/platform/wallpaper` vẫn giữ vì menu sống động dùng nó. Electron được bỏ khỏi `game/package.json`; `game/package-lock.json` tạo lại (chỉ bớt các gói của Electron).
- Video giới thiệu `game/public/video/simlab3d-gioi-thieu.mp4` (57 MB): người dùng xác nhận ngày 19/11/2026 là do mình làm, được phát hành cùng app. Ngày 09/12/2026 (#402, câu hỏi 3) người dùng chọn bỏ video khỏi **bản Android** (APK) và ẩn nút xem video ở đó; bản máy tính vẫn có video (mục "Bản nhúng khác bản gốc ở đâu").
- Mô hình người Microsoft Rocketbox (`game/public/max/people`, MIT) và vải, vết mòn (`game/public/max/textures`) chỉ dùng ở mức Ultra: có trong mã nguồn, **không** đóng gói vào app (`npm run build:game` bỏ `max`).
- Bốn chỗ `VITE_SIMLAB_EMBED` của bản nhúng (bảng dưới) không có trong bản zip mới (bản zip làm tiếp từ kho riêng của game) và đã được làm lại trên mã mới.

### Bản cập nhật 22/12/2026

- Tệp `SimLab3D-source-825419c.zip` người dùng đưa ngày 22/12/2026: "Đây là phiên bản game mới nhất, đã loại bỏ phòng sinh và hóa. Chỉ tập trung vào vật lí". **Trong tệp nhận được, hai phòng Hóa học, Sinh học và 42 thí nghiệm của chúng vẫn còn** (79 thí nghiệm, 37 của Vật lý); đã báo và hỏi người dùng. Người dùng quyết định cùng ngày: **"Đóng phòng hóa và sinh"** (mục "Môn đang mở" bên dưới).
- Cách đưa vào: **ghép ba bên**, không thay cả thư mục. Commit `6ef1b2f1` đặt bản zip lên bản nhập ngày 19/11/2026, rồi gộp với `main`; nhờ vậy mọi phần SimLab đã sửa trong `game/` vẫn còn (bản nhúng, phòng LAN, cảm ứng, chơi bằng tay, chính tả). Lần sau cũng làm như vậy: đặt zip mới lên `6ef1b2f1` thành một commit, rồi gộp vào nhánh.
- Có gì mới: khu Vật lý chia thành mười phòng theo mảng kiến thức, mỗi thí nghiệm một bàn, tự lắp và kéo từng bộ phận bằng tay, không còn bàn điều khiển ở khu này; máy tính bảng đọc đồ thị và kết quả; phím F, G xem mô hình 3D của bộ phận; mặc định tự chạy, giữ Shift để đi chậm; đồ họa còn ba mức, Cao là mức cao nhất (mức Ultra và mô hình người, vải của nó đã bỏ).
- **Không đưa vào kho**, như lần trước: vỏ Electron, phần đóng gói hình nền, thử âm thanh, mô hình MediaPipe.
- `game/public/max/people` có hai người Microsoft Rocketbox (MIT) mà bản zip đã bỏ. SimLab giữ lại vì chính SimLab đọc chúng: `scripts/places/build_hand.py`, `build_people.py` và một test. Game không dùng và không đóng gói.
- Máy chủ phòng LAN (`src-tauri/src/rooms/`) nhận thêm các tin mới của game (đặt lại cả trạm, leo trèo, vấp ngã) và từ chối vào phòng khi hai máy khác bản nội dung game. `tests/room-protocol.test.ts` so danh sách từ của hai bên. Đây là thay đổi phần native: bản phát hành sau phải tăng cả hai số phiên bản.
- Kéo bộ phận của dụng cụ bằng tay qua camera: có từ ngày 28/12/2026 (mục "Chơi bằng tay qua camera", đoạn "Làm thí nghiệm bằng nắm tay").

## Môn đang mở (người dùng quyết định 22/12/2026)

Người chơi chỉ vào được phòng Vật lý. Phòng Hóa học và phòng Sinh học **đóng, không xóa**: nội dung của chúng vẫn nằm trong `game/src/content/` và vẫn được test.

- **Một chỗ quyết định:** `game/src/content/open-subjects.json` (`["physics"]`). `openSubjects.ts` lọc nội dung trước khi game đọc: phòng, cảnh, thí nghiệm, chủ đề, nhiệm vụ, câu hỏi, và những gì ở Sảnh có ghi `"subject"` trong `rooms.json`, `npcs.json` (cửa, biển, đèn lối đi, mô hình ADN, chặng đi của thầy Quang). Laptop, Bảng Tiến độ và danh sách thí nghiệm tự theo.
- **Bảng tuần hoàn và mô hình nguyên tử vẫn ở Sảnh** vì Vật lý cũng dùng. Màn mở đầu tên lửa vẫn nhắc cả ba môn.
- **Tệp lưu cũ:** người đang đứng trong phòng đã đóng sẽ chơi tiếp ở Sảnh. Những gì đã làm ở phòng Hóa, Sinh (thí nghiệm đã xong, dung dịch đang pha, chỗ để dụng cụ, nhiệm vụ đang theo) vẫn nằm trong tệp lưu, chờ ngày mở lại, nhưng không được đếm. Bài kiểm tra có câu hỏi của phòng đã đóng thì không chấm nữa: bài đã chấm giữ điểm cũ, bài chưa chấm giữ nguyên. Thứ duy nhất bị bỏ là dụng cụ của hai phòng này đang ở trong túi.
- **Chơi chung qua LAN:** số `content` gửi khi vào phòng gồm phiên bản tệp lưu và các môn đang mở (`LanRooms.ts`), nên hai bản mở môn khác nhau không vào chung phòng.
- **Nhiệm vụ hướng dẫn (phím T):** sáu nhiệm vụ viết sẵn đều thuộc phòng Hóa học nên không còn. Khu Vật lý dùng hướng dẫn của từng thí nghiệm, mở từ màn hình tường; phím T dừng hướng dẫn đang theo, và Bảng Tiến độ đếm các hướng dẫn này (0/37).
- **Test** chạy với cả ba môn (`bootTestGame`; máy chủ E2E đặt `VITE_ALL_SUBJECTS=1`, bản dựng phát hành luôn bỏ biến này). `openSubjects.test.ts` kiểm tra đúng bản người chơi nhận.
- **Mở lại một môn:** thêm nó vào `open-subjects.json`, chạy `npm run game-guide`, chụp lại `game/public/menu/live-still.jpg`, rồi `npm run build:game`.

## Dựng lại bản dùng trong SimLab (`public/game/`)

```
npm run build:game
```

`scripts/game/build.mjs` làm ba việc:

1. Cài thư viện riêng của game (`game/package-lock.json`, `npm ci --ignore-scripts`) nếu chưa cài.
2. Dựng game với `VITE_SIMLAB_EMBED=1` và `--base ./` vào `public/game/`.
3. Bỏ các thư mục `ultra`, `max` và `models`.

Kết quả khoảng 22 MB: JS, Rapier wasm, mô hình glTF của thành phố dưới sàn sảnh, âm thanh. Ngày 13/11/2026, dựng lại từ `game/` cho ra **đúng từng byte** bản đã có trong `public/game/` (`git status` sạch). Vì vậy bản cài 0.8.1 khớp với mã nguồn này. Từ bản cập nhật 19/11/2026 bản dựng khoảng **80 MB**: thêm video giới thiệu (57 MB) và ảnh menu sống động; bỏ `ultra`, `max`, `models`.

Game có kiểm tra riêng: trong `game/` chạy `npm run check` (typecheck, ESLint, Prettier, Vitest). Kiểm tra chung của SimLab bỏ qua `game/` (`eslint.config.js`, `.prettierignore`); Vitest và tsconfig của SimLab vốn chỉ đọc `src` và `tests`.

Quy tắc khi làm việc trong `game/`:

- `game/CLAUDE.md` và `game/docs/agents/` là quy tắc riêng của game. Đầu hai tệp đã ghi: trong kho SimLab, `CLAUDE.md` gốc thắng. Claude không gộp, không push `main`.
- **Không chạy** `npm run dev:lan` / `preview:lan` của game: hai lệnh này mở game ra mạng (`vite --host`).

## Bản nhúng khác bản gốc ở đâu (cờ `VITE_SIMLAB_EMBED=1`)

Cờ đọc lúc dựng (`import.meta.env.VITE_SIMLAB_EMBED === '1'`). Bản độc lập của game không đổi.

| Bỏ                                                                         | Chỗ trong mã                                                          | Lý do                                                                                                                                                                                      |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Khuôn mặt từ ảnh** (camera + MediaPipe Face Landmarker / Hair Segmenter) | `game/src/platform/ui/characterPage/Customiser.ts`                    | CLAUDE.md: không chạy thêm mô hình nào trong app nếu chưa hỏi người dùng; quyền riêng tư camera. Mã đọc ảnh không được đưa vào bản dựng (không có `tasks-vision`), thư mục `models/` bị bỏ |
| **Trò chuyện bằng giọng**                                                  | `game/src/main.ts`, `ChatView.ts`, `ControlsPanel.ts`, `PlayPages.ts` | Người dùng chọn ngày 19/11/2026 không bật giọng nói (micro, không lọc được). Không tạo `VoiceChat`; chữ hướng dẫn chỉ nói chat. Phòng LAN thì **có** (xem "Chơi chung qua LAN")            |
| **Bề mặt chụp ảnh của mức Cao**                                            | `game/src/platform/render/quality.ts`                                 | 107 MB texture (`ultra`, CC0) làm bộ cài và bản cập nhật web nặng gấp nhiều lần; mức Cao trong SimLab vẫn có mọi hiệu ứng khác                                                             |

Ngoài ra bản nhúng chỉ **thêm** bốn chỗ, cùng ở `game/src/platform/net/simlabHost.ts`: nút **"Chơi bằng tay (camera)"** ở bảng tạm dừng (`PauseMenu.ts`, mục "Cách mở trong SimLab"), phần nối phòng LAN với SimLab (mục "Chơi chung qua LAN"), nút **"Về SimLab"** ở menu chính (`MainMenu.ts`, `simlabGame()`; mục "Cách mở trong SimLab"), và cờ **bản Android** (`onSimlabAndroid()`, #402). Bản độc lập không có nút này và không bao giờ coi mình là bản Android.

Bản Android (APK) không có video giới thiệu (người dùng chọn ngày 09/12/2026, #402): `scripts/android/prune-dist.mjs` xóa `game/video` khỏi `dist/` chỉ khi build cho Android (`docs/ANDROID.md`). SimLab đặt cờ `android` trên `window.simlabGame` (`src/app/game/gameBridge.ts`, theo dấu `<html data-platform="android">` của `src/app/android/android.ts`); game đọc cờ qua `simlabHost.ts`, không đọc trang của SimLab, và ẩn nút xem video (`MainMenu.ts`). `public/game` vẫn là một bản dựng chung cho máy tính và Android.

### Sửa giao diện game trong SimLab (20/11/2026)

Người dùng báo giao diện lỗi sau khi cài 0.12.0. Ba chỗ sửa trong mã game, áp dụng cho cả bản độc lập:

- Menu sống động (`liveMenu.css`, `liveMenu.ts`): trên cửa sổ thấp (máy xách tay 125–150 %, cộng
  thanh của SimLab phía trên game, thanh này bỏ ngày 02/12/2026) nút "Cài đặt" bị cắt ở mép dưới và không cuộn tới được. Khi cửa sổ
  cao dưới 760 px, các nút gọn lại (nút 52 px, nút Chơi 72 px). Cửa sổ thấp hơn nữa thì nhóm nút
  và tên được đẩy lên, theo chiều cao đo được (`--controls-h`, `--brand-h`), để nút cuối luôn nằm
  trong khung ở cả ba góc nhìn.
- Trong đoạn mở đầu, các nút menu tuy ẩn nhưng vẫn bấm được (bấm vào bên trái màn hình là vào game).
  Giờ chúng ẩn hẳn (`visibility: hidden`) cho tới khi menu hiện.
- Cài đặt → thẻ "Điều khiển" không có chữ: phần này được thêm vào trước khi có tên
  (`ControlSettings.ts`).

## Chơi chung qua LAN (#339, người dùng quyết ngày 19/11/2026)

- Máy chủ phòng nằm trong SimLab (Rust, `src-tauri/src/rooms/`, cổng cố định 5189), làm theo đúng giao
  thức phòng LAN của game (`game/src/multiplayer/`). `GameDialog` gọi `rooms_start` khi mở game,
  `rooms_stop` khi đóng. Máy chủ chỉ nghe 127.0.0.1; khi người học tạo phòng nó mới mở ra mạng riêng
  và phát tín hiệu UDP 5188 (tên gửi đi là "SimLab", không phải tên máy).
- Game nhúng gọi `http://127.0.0.1:5189/simlab-rooms` (`game/src/platform/net/simlabHost.ts`). Đây
  là địa chỉ `http://` duy nhất (ngoài IPC) trong CSP, có test ghim (`tests/tauri-config.test.ts`).
- Chỉ thấy nhau di chuyển, tên và trò chuyện bằng chữ; không giọng nói. Mọi người trong phòng nhắn
  được. Mỗi tin qua bộ lọc của SimLab trên cửa sổ cha (`src/app/game/gameBridge.ts`); không có bộ lọc
  thì không gửi, không hiện. Có nút Báo cáo; nhật ký sự cố chỉ ghi loại và thời gian. Điểm pháp lý:
  `docs/LEGAL_COMPLIANCE.md` mục 2j.
- Trong trình duyệt thường (`npm run dev`, E2E) không có máy chủ: thẻ "Chơi nhiều người" ghi "Máy chủ
  phòng chưa chạy".
- Điểm bài kiểm tra là của riêng người làm bài: câu thầy Quang đọc điểm (`NpcScript.personal`) không bao giờ gửi lên phòng, các câu khác của thầy vẫn chung (`LanRooms.ts`, test `LanRooms.test.ts`).

## Cách mở trong SimLab

- Virtual Lab → cột Thư viện bên trái → nút **SimLab 3D** (ngay dưới nút Science Studio).
- Game mở trong một `<dialog>` toàn màn hình (`src/app/game/GameDialog.tsx`, tên hộp "SimLab 3D"). Game chạy trong một `<iframe>` cùng nguồn và chiếm cả hộp: **không có thanh nào phía trên** (người dùng quyết ngày 02/12/2026, bỏ thanh "← Về SimLab | SimLab 3D").
- Đường về là nút **"Về SimLab"** trong menu chính của game (dưới "Cài đặt"; đang chơi: Esc → "Về màn hình chính" → "Về SimLab"). Nút gọi `window.simlabGame.back()` mà SimLab đặt lên cửa sổ của mình khi mở game (`src/app/game/gameBridge.ts`, giống `window.simlabRooms`); không có thì nút ẩn. Màn báo lỗi khởi động của game cũng có nút "Back to SimLab". Esc khi con trỏ đang ở phía SimLab và nút Back của Android vẫn đóng hộp.
- **Nhắc nghỉ mắt (A4.1):** chơi cũng tính là dùng liên tục. Thao tác trong iframe không tới cửa sổ của SimLab, nên `GameDialog` chuyển phím, chuột, chạm và cuộn trong khung lên `useBreakReminder` (`forwardFrameActivity`, sự kiện `simlab:activity`; không sửa game); 5 phút không thao tác vẫn bắt đầu lại. Hộp game có `Toaster` riêng (thông báo của SimLab nằm dưới lớp trên cùng của hộp), nên lời nhắc hiện trên game, không dừng game và không chặn thao tác; bấm vào thông báo thì bàn phím trở lại game. Chỉ chơi bằng tay cầm (gamepad) thì chưa được tính: tay cầm không phát sự kiện nào.
- **Chơi bằng tay qua camera (người dùng quyết ngày 17–18/12/2026; chỉ trên Windows):** bảng tạm dừng (Esc) có nút "Chơi bằng tay (camera)". SimLab bật camera và đọc tay (`src/app/game/gameHand.ts`, cùng bộ nhận dạng với bài vật lý; chỉ tay của người gần camera nhất, `src/input/hand/nearest.ts`), đổi dáng tay thành lệnh chơi (`src/input/hand/play.ts`, hàm thuần) và đưa qua `window.simlabGame.hand`. Game chỉ đọc lệnh (`game/src/platform/handInput.ts`: đi tới, lùi, rẽ, nhìn, một lần bấm E, nắm tay đang giữ và đã đi bao xa, ném, nhảy, đổi ô đồ) và báo lại khi nó đang bỏ qua tay vì tạm dừng hay mở bảng (`play('menu')`, `play('panel')`; khi mở bảng thì nhận thêm con trỏ của một bàn tay, xem dưới), SimLab không đưa hình camera hay tọa độ khớp cho game. Khung game cùng nguồn với SimLab, nên đây là quy định cho mã của game, không phải một bức tường kỹ thuật. Hai tay như nhau, một tay cũng chơi được:

  | Dáng tay                              | Trong game                                                                                                                      |
  | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
  | Giơ ngón trỏ                          | Đi tới theo năm hướng tính từ chỗ vừa giơ (bảng dưới); lòng bàn tay ra khỏi mép dưới của hình thì dừng                          |
  | Giơ ngón trỏ và ngón giữa thành chữ V | Lùi; tính từ chỗ vừa giơ: giữ ở giữa để lùi thẳng, sang bên để xoay tại chỗ, chéo lên để vừa lùi vừa rẽ; không chạy lùi         |
  | Xòe tay rồi di chuyển                 | Nhìn quanh, như kéo chuột; hạ thẳng tay xuống hẳn rồi giơ lên xòe lại thì hướng nhìn giữ nguyên                                 |
  | Nắm tay                               | Một lần phím E: cầm, đặt xuống, dùng, mở cửa. Nắm vào bộ phận trượt được thì kéo nó. Lỡ hở tay dưới 0,5 giây vẫn là một lần nắm |

  Năm hướng của ngón trỏ (người dùng quyết ngày 18/12/2026), tính từ chỗ vừa giơ ngón:

  | ↖ chéo lên trái: vừa đi vừa rẽ trái | ↑ thẳng lên cao: chạy        | ↗ chéo lên phải: vừa đi vừa rẽ phải |
  | ----------------------------------- | ---------------------------- | ----------------------------------- |
  | ← sang hẳn bên trái: xoay tại chỗ   | ● chỗ vừa giơ ngón: đi thẳng | → sang hẳn bên phải: xoay tại chỗ   |

  Hạ tay thấp hơn chỗ vừa giơ vẫn đi tới (thấp và sang hẳn một bên thì xoay tại chỗ). Chữ V thẳng lùi; đưa tay chéo lên
  từ chỗ giơ V thì vừa lùi vừa rẽ, sang hẳn một bên thì xoay tại chỗ. Rẽ và xoay luôn cùng một tốc độ, tay xa hay gần cũng vậy: khoảng 69° mỗi giây ở độ nhạy 1×
  (`TURN` trong `play.ts` × `TURN_RATE` của `handInput.ts`), khoảng nửa tốc độ khi đẩy hết cần phải của tay cầm, vì
  tay không thể nhẹ dần trước chỗ muốn nhìn. Đo trên 40 video IPN Hand của những người bộ dữ liệu để riêng để chấm, mà mạng đọc dáng
  chưa học (tay do app tự đọc, 15 lần mỗi giây; mạng đã train thêm IPN Hand ở cả hai cột; script thử không nằm trong
  repo): lúc người trong video chỉ tay, nhân vật đi hoặc xoay 91,3 % thời gian (luật cũ: 78,3 %) và bị ngắt 4,6 lần
  mỗi phút (luật cũ: 12,3). Riêng đi tới thì ít hơn: 52,8 % thời gian (luật cũ: 72,3 %), bị ngắt 21,8 lần mỗi phút
  (luật cũ: 10,7), chạy 6,2 % (luật cũ: 19,5 %), vì người trong các video này đưa ngón tay qua lại như một con trỏ,
  nay thành xoay tại chỗ (38,5 % thời gian). Lúc họ không làm cử chỉ nào, nhân vật đi hoặc xoay nhầm 7,3 % thời gian
  (luật cũ: 6,1 %): năm hướng mà không đọc bàn tay bị mép dưới cắt thì 6,7 %, phần còn lại vì bàn tay bị cắt như
  thế nay cũng được đọc (`docs/HAND_SIGNS.md`).

  Ba cú vung của nắm tay (người dùng duyệt ngày 17/12/2026, **bản thử nghiệm**), làm khi tay vẫn nắm:

  | Vung nắm tay       | Trong game                                                   |
  | ------------------ | ------------------------------------------------------------ |
  | Đẩy mạnh tới trước | Ném vật đang cầm (tay không thì không làm gì)                |
  | Sang trái / phải   | Ô đồ trước / sau trên thanh công cụ, như nút ‹ › của tay cầm |
  | Vung nhanh lên     | Nhảy                                                         |

  Đang cầm vật mà nắm tay lại thì game đợi tay mở ra rồi mới đặt vật xuống, và một cú vung (của tay nào cũng vậy) hủy lần đặt đó; nếu bấm E ngay thì vật rơi trước khi kịp ném; camera mất dấu tay thì vật vẫn được giữ, và khi tay đó đã quá 1 giây không còn được đọc là nắm (mất dấu, đọc không chắc, hay bị mép hình cắt) thì tay kia nắm rồi mở cũng đặt được vật xuống (`game/src/platform/handInput.ts`). Sau hơn 1 giây đó, chính tay ấy hiện lại mà đang mở thì không đặt gì xuống: phải thấy nó nắm lại (ba lần đọc và 0,12 giây liền nhau, như một lần bấm: có một lần đọc khác xen giữa thì đếm lại từ đầu) rồi mới mở. Camera đọc 7 đến 30 lần mỗi giây còn game vẽ nhanh chậm tùy máy, nên SimLab đưa cho game mọi lần đọc trong giây vừa qua theo đúng thứ tự (`HandPlay.readings`); game đi qua từng lần đọc mới, tới lần nào có lệnh thì dừng, để thế giới trong game làm xong lệnh đó rồi khung hình sau mới đọc tiếp. Vì vậy cùng một chuỗi cử chỉ cho cùng một chuỗi lệnh dù game chạy 60, 20 hay 15 khung hình mỗi giây hoặc khựng lại một lúc (`src/app/game/handFrames.test.ts`); game khựng quá 1 giây thì các lần đọc cũ hơn được gộp lại. Mỗi lần đọc có số thứ tự (`HandPlay.n`) và tên cảnh đang hiện đúng lúc nó tới (`world`, SimLab hỏi game: `HandInput.world`): mỗi cảnh, và mỗi lần cảnh hiện lại sau một bảng, một câu hỏi "làm gì" hay bảng tạm dừng, là một số khác; đang bị che thì không có. Game chỉ làm theo lần đọc của đúng cảnh đang hiện, có số thứ tự lớn hơn lần cuối đã đi qua: làm trước đó hay lúc bị che thì bỏ, làm ngay sau khi cảnh hiện lại thì có ở khung hình kế tiếp. Nắm giữ hết theo cảnh; bước đi thì tiếp tục qua cửa, kể cả khi bên kia chưa có lần đọc nào (quyết định 18/12/2026). Đổi người, bật lại camera hay camera đứng hình quá 1 giây thì đếm lại từ lần đọc đầu tiên sau đó. Về màn hình chính của game thì camera tắt. Cú vung do một mạng nhỏ đọc từ đường đi của lòng bàn tay trong 0,6 giây (`src/input/hand/swings.ts`), train trên cánh tay mô phỏng và trên tọa độ tay mà app tự đọc trong video của 36 người thật thuộc một bộ dữ liệu công khai, chưa thử với nắm tay thật trong game: giới hạn và số đo ở `docs/HAND_SIGNS.md`. Đường đi của tay trước khi nắm lại không tính, và đưa tay về sau khi vung, kể cả về làm hai chặng, không phải là vung ngược lại.

  **Làm thí nghiệm bằng nắm tay (người dùng quyết ngày 28/12/2026):** trước đó chỉ 3 trong 37 thí nghiệm Vật lý làm xong được bằng tay, vì tay không kéo được bộ phận và không có dấu cho phím G. Tất cả đi qua đúng các hệ thống của chuột và phím (`game/src/platform/handInput.ts`), phím và chuột vẫn như cũ:

  - **Kéo:** nắm tay vào một bộ phận mà chuột phải giữ nút trái để kéo (con lắc, cổng quang, con trượt, núm trượt…) là cầm nó: tay đi thì bộ phận đi theo trên đường của nó, từ chỗ nó đang đứng, còn góc nhìn đi theo bộ phận. Đưa tay nửa bề rộng tầm với là hết đường kéo; tay đi chậm thì bộ phận đi ít hơn, chậm hẳn thì một phần trăm tầm với là một vạch chia nhỏ nhất, và thả ra gần một vạch thì nó vào đúng vạch đó như với chuột (`HandleSystem.ts`). Đang kéo thì không đi, không nhìn quanh, không bấm E, không vung. Mở tay là thả (con lắc thả ra là bắt đầu chạy). Bộ phận cũng được thả, ở chỗ nó đang đứng, khi: mất dấu tay quá 0,35 giây; quá 0,5 giây không đọc chắc được là tay nắm (đọc không chắc, hoặc bàn tay bị mép trên hay hai bên hình cắt; một lần đọc ra nắm lẻ loi giữa những lần không chắc thì không tính); lòng bàn tay xuống dưới mép dưới của hình đủ ba lần đọc; một bàn tay khác hay một người khác vào thay; mở một bảng hay tạm dừng. Chỉ cổ tay ra dưới mép dưới, lòng bàn tay còn trong hình, thì vẫn kéo được. Máy đọc chậm thì thả ở lần đọc đầu tiên sau mốc đó (7 lần đọc mỗi giây: 0,43 giây khi mất dấu, 0,57 giây khi đọc không chắc). Các mốc nằm ở một chỗ: `src/input/hand/times.ts`. Lỡ hở tay một thoáng (không quá 0,5 giây, tính từ lần đọc đầu tiên thấy tay hở tới lần đọc đầu tiên thấy nắm lại; đúng 0,5 giây vẫn là lỡ; ở 7,5 lần đọc mỗi giây là ba lần đọc) thì chính nắm tay đó kéo tiếp, nếu tâm nhìn vẫn còn ở bộ phận đó; trừ con lắc đã thả cho chạy. Giới hạn đã biết: khi một tay để yên trong hình mà đang nắm thì tay kia không kéo được; hãy mở tay đó ra hoặc đưa nó ra khỏi hình. Nắm rồi mở ngay tại chỗ, tay đi chưa tới 3 % tầm với, vẫn là một lần bấm. 3 % đầu đó không tính, vì khép tay lại cũng làm lòng bàn tay đi một chút; còn lại, khi kéo nhanh, tay đi bao nhiêu thì bộ phận đi bấy nhiêu, kể cả đoạn cuối ngay trước khi mở tay và đoạn đầu mà game chưa kịp đọc (camera báo nắm tay và cú kéo giữa hai khung hình của game: tính từ chỗ tay đã nắm, không từ chỗ tay đang ở), nên cùng một cú kéo nhanh thì tới cùng một chỗ dù máy đọc 7 hay 25 lần mỗi giây. Kéo chậm thì bộ phận đi ít hơn tay (như trên), và máy đọc càng ít lần thì nó đi càng xa: tay đi 0,2 tầm với trong 2 giây thì cổng quang đi 10,8 cm ở 7 lần đọc mỗi giây, 7,0 cm ở 25 lần (đo trong game không màn hình). Nắm tay chỉ kéo đúng bộ phận nó đã nắm: nếu chuột xoay hình sang vật khác trước khi tay đi thì cú nắm đó không kéo và cũng không bấm gì. Nút trái của chuột vẫn là của chuột: bấm nó lúc tay đang kéo, hay đúng lúc tay đó vừa bị thay, thì chuột giữ bộ phận tiếp, từ đúng chỗ nó đang đứng, tay thả ra không làm chuột thả theo.
  - **Hai việc trở lên:** vật có cả việc của E lẫn việc của G (hay của cú bấm chuột, như vít chỉnh số 0) thì nắm tay mở ra các nút lớn, mỗi việc một nút bằng đúng chữ của lời nhắc, và nút "Thôi" (`ui/HandChoice.ts`); bàn tay bấm bằng con trỏ của các bảng (đoạn dưới). Nút vặn từng nấc (cả núm chỉnh thông số, biến trở và nguồn điện) thì ở lại để bấm tiếp. Vật chỉ có một việc thì làm ngay, kể cả việc của G; vật đang đung đưa thì nắm tay là bắt lại ngay, không hỏi. Việc chỉ để xem thêm (chữ, mô hình 3D, khung lắp ráp khi đang cầm bộ phận) chỉ được hỏi khi E đang bị từ chối. Các nút thuộc về đúng một bộ phận (công tắc và biến trở trên cùng một bảng mạch là hai bộ phận). Nhìn sang bộ phận khác hay chỗ khác, tạm dừng, mở một bảng khác, tắt camera, đổi người trước camera hay vật không còn làm được những việc đó thì các nút đóng lại, không làm gì, kể cả nút vừa bấm mà game chưa kịp làm. Nút bấm lúc nhân vật còn đang làm việc trước thì chờ việc đó xong rồi mới làm; trong lúc chờ mà nhìn đi chỗ khác thì bỏ, dù có nhìn lại. Bàn tay cầm con trỏ bị thay bằng bàn tay khác trước khi game kịp làm thì nút đã bấm cũng bỏ, còn các nút ở lại cho bàn tay mới (hạ tay xuống sau khi bấm thì nút vẫn được làm; tay mất dấu rồi hiện lại được coi là bàn tay khác; nút bấm bằng chuột thật thì không thuộc bàn tay nào, nên vẫn được làm).
  - **Nắm gần trúng:** khi tâm ngắm không vào vật nào dùng được, nắm tay lấy vật dùng được gần nhất trong vòng 3° (đo tới mép gần nhất của cả vật, không chỉ của núm vặn), nếu mắt nhìn thẳng vào đó thì thấy và với tới được; vật ấy sáng lên và có lời nhắc từ trước khi nắm (bộ phận kéo được thì có viền vàng). Ngắm trúng luôn được ưu tiên; không bao giờ lấy xuyên tường hay kính (`InteractionSystem.pickNear`, chỉ khi tay đang bật). Đo ngày 29/12/2026 trên 12 bàn thí nghiệm, 4.680 hướng nhìn: ở 865 hướng ngắm trượt mà có vật dùng được trong vòng 3°, nắm tay lấy được vật ở 719 hướng (trước đó 643 trên 864), lấy nhầm vật xa tâm hơn hẳn ở 2 hướng (trước đó 6). Những hướng còn lại không lấy gì, phần lớn vì mép gần nhất ngoài tầm với hay bị che.
  - **Lời nhắc** gọi tên dấu tay thay cho phím khi tay đang bật: "Nắm tay", "Nắm và kéo", "Nắm rồi mở", "Đẩy nắm tay"; dòng hướng dẫn dưới màn hình cũng đổi. Nắm tay mà không có gì thì game nói "Chưa có gì để cầm ở đây. Hãy nhìn thẳng vào một vật trước.", nhiều nhất năm giây một lần.
  - **Bảng kết quả** ở trạm có nút Đóng lớn và nhận con trỏ của tay khi tay đang bật (với chuột nó vẫn đóng khi nhìn đi chỗ khác).
  - **Vẫn cần phím hoặc chuột:** tạm dừng và bảng tạm dừng (Esc), gõ số và chữ, kéo thanh trượt trong một bảng, rót và nghiêng dụng cụ đang cầm (R), túi đồ (I, Q), xoay vật đang cầm (con lăn).

  **Đếm lại (28/12/2026):** một người chơi giả lập chỉ dùng các lệnh tay ở trên làm xong **37 trong 37** thí nghiệm Vật lý, từ bộ phận đầu tiên trên kệ tới lúc đọc kết quả (`handPlayerTesting.ts`, `handExperiments.test.ts`; CI chạy năm thí nghiệm, chạy hết: `cd game`, `npx vitest run --mode slow src/platform/handExperiments.test.ts`, khoảng 6 phút). Đây là chứng minh rằng không còn bước nào thiếu dấu tay, **không phải** là người thật làm được dễ: người giả lập được đặt sẵn vào chỗ đứng, ngắm đúng tâm, tay không run, và nút trong bảng của máy tính bảng (hai thí nghiệm đọc kết quả ở đó) được gọi thẳng chứ không bấm bằng con trỏ. Chưa có người thật nào thử.

  Nhắm và bấm một vật nhỏ, đo bằng người mô phỏng ngày 25/12 (tay run và đọc nhầm như webcam, 40 lần mỗi việc, hai phần sửa ngày 28/12 của SimLab và của game cùng chạy): vật 4 cm ở cách 1,2 m mất trung vị 3,2 giây khi đọc tay tốt và đã quen, 3,4 giây với kiểu đọc của webcam và người mới (trước đó 10,0 và 9,1 giây); trúng ngay lần nắm đầu 90 % và 95 % (trước đó 33 % và 18 %). Bấm nhầm vật bên cạnh cách 10 cm: 3 trong 40 lần ở nhóm đầu, không lần nào ở nhóm sau. Đây cũng là tay giả lập.

  **Tay trên các bảng (người dùng yêu cầu ngày 18/12/2026: "khi vào phòng thí nghiệm để thí nghiệm thì sẽ sử dụng cử chỉ riêng để tránh bị nhầm lẫn"):** khi một bảng đang mở (bàn thí nghiệm của một thiết bị, túi đồ, máy tính, nhiệm vụ, giải thích, hội thoại, tờ giấy, chat) thì bàn tay là con trỏ: một vòng tròn trên màn hình đi theo lòng bàn tay, như soi gương (`game/src/platform/handCursor.ts`). Nắm tay là nhấn chuột xuống, xòe tay là nhả; nhả trên đúng thứ vừa nhấn thì là một cú bấm, nhả chỗ khác thì không (như chuột). Chụm tay hay khum tay như cầm cốc cũng là nhấn: cùng `grasp.ts` với con trỏ của bài học. Tay đang nắm lúc bảng mở (cú nắm vừa bấm E để mở bàn thí nghiệm) phải xòe ra một lần rồi mới nhấn được; mất dấu tay rồi thấy lại cũng vậy. Đi, nhìn, phím E và các cú vung không làm gì khi bảng mở. Thấy hai tay thì con trỏ theo một tay. Lúc bảng mở, nó chọn tay đang giơ trong hình (không phải tay đã hạ xuống dưới mép hình) và gần camera hơn, tức to hơn trong hình. Tay đang nắm thì giữ con trỏ; con trỏ sang tay kia khi tay này mất dấu hay hạ xuống, hoặc khi tay kia to hơn rõ rệt (hơn 1,3 lần). Mỗi lần đổi tay, cú nhấn đang dở được nhả mà không thành cú bấm, và tay mới phải xòe ra một lần rồi mới nhấn được (`src/app/game/gameHand.ts`). Đây chỉ là chọn giữa hai tay mà bộ đọc tay đưa ra; tay của người khác thì bộ đọc tay đã bỏ ra từ trước (chỉ tay của người gần camera nhất, `src/input/hand/nearest.ts`). Ra khỏi bảng: bấm nút thoát hay đóng của bảng bằng con trỏ (Esc vẫn dùng được). SimLab chỉ đưa vị trí con trỏ (0..1 của khung game) và tay đang nắm hay không (`HandPlay.cursor`). Nút, nhãn của nút tròn và hộp kiểm, hình bấm được trong bản vẽ (chai hóa chất, ô nguyên tố) và nút "Thoát" đều bấm được; danh sách thả xuống thì mỗi lần bấm chuyển sang lựa chọn kế tiếp (trình duyệt không mở danh sách cho cú bấm do mã gửi); ô chữ được chọn để gõ bằng bàn phím. Nắm tay rồi kéo lên hay xuống quá 24 điểm ảnh thì vùng cuộn được dưới chỗ nhấn (tờ bài kiểm tra, danh sách nhiệm vụ, trang sách trên máy tính…) cuộn theo tay, như vuốt trên màn hình cảm ứng, và nhả tay ra không bấm gì; chỉ cuộn lên xuống, không cuộn ngang. Nắm tay trên mô hình 3D (khung xem bộ phận, khung lắp ráp) rồi di chuyển thì mô hình xoay hay bộ phận đi theo tay: thứ đã nhấn nhận cả đường kéo cho tới lúc nhả, và mất dấu tay thì lần kéo bị hủy. Nút đang tắt và khung cảnh phía sau bảng không nhận gì từ con trỏ; cú nhấn của tay trên bảng cũng không phải là nút chuột trong thế giới, nên không gì bị giữ lại khi mất dấu tay. Danh sách "Điều khiển" ở bảng tạm dừng (Esc) có thêm dòng "Tay khi mở một bảng".

  Dáng bàn tay do một mạng nhỏ đọc, đã train trên khớp tay của 52.239 người trong ảnh (HaGRID) và 36 người trong video webcam (IPN Hand) (`docs/HAND_SIGNS.md`); khi không chắc thì dáng cũ giữ nguyên, tối đa 1 giây. Dáng tay phải giữ 0,12 giây và có trong ít nhất 3 lần đọc mới tính, nên một khung hình đọc nhầm không làm đi hay dừng; một lần đọc không chắc xen giữa không làm phép đếm đó bắt đầu lại, trừ khi tay đang nắm (nắm là một lần bấm, phải thấy rõ liền nhau). Góc nhìn không đi theo bàn tay ở những lần đọc không chắc là tay xòe: lúc tay đang khép lại để nắm thì hình đứng yên, vật đang nhắm không trượt đi (tay xòe chỉ bị cắt đầu ngón ở mép trên hay hai bên thì hình vẫn đi theo). Khi tay đang nắm, SimLab còn báo cho game là tay nào, lần nắm thứ mấy và lòng bàn tay đã đi bao xa từ lúc nắm (`HandPlay.hold`, theo bề rộng và cao của tầm với), để game kéo bộ phận theo tay; tay chưa đọc được chắc là nắm thì số đó đứng yên, và nó hết đúng lúc bộ phận được thả (các mốc ở mục "Kéo" phía trên). Một bàn tay khác vào chỗ của tay trước thì không làm nốt cú nắm tay trước đang dở, cũng không mở nắm thay nó. Đổi người, hay tắt rồi bật lại camera, thì `HandPlay.person` đổi số: lệnh của người trước mà game chưa kịp đọc thì bỏ, thứ họ đang kéo thì thả ra. Khi một phần bàn tay ra khỏi hình ở phía trên hoặc hai bên thì dáng cũ giữ nguyên; chỉ ra ở phía dưới mà lòng bàn tay (trung bình cổ tay và bốn khớp gốc ngón) còn trong hình thì dáng tay vẫn được đọc; lòng bàn tay ra khỏi mép dưới là tay đã hạ xuống nghỉ: nhân vật đứng lại ngay và không còn lệnh nào, cho tới khi lòng bàn tay lên lại trên 0,97 chiều cao hình (nên tay rung ở mép dưới không làm nhân vật đi đi dừng dừng); mất dấu tay quá 0,35 giây thì đứng lại, và nếu ngón trỏ hiện lại trong vòng 1 giây (kể cả sau một lần nắm tay) thì vẫn tính từ chỗ giơ cũ. Mốc (cả cao thấp lẫn sang bên) tính từ chỗ cánh tay dừng lại sau khi giơ ngón trỏ, nên đang giơ tay lên, kể cả chéo lên, thì chưa phải chạy hay rẽ; chạy khi tay lên quá 0,3 chiều cao tầm với và còn ở giữa, thôi chạy khi xuống dưới 0,2. Sang bên: lệch quá 0,14 bề rộng tầm với thì rẽ, về trong 0,1 thì đi thẳng lại, nên tay trôi nhẹ (đo được khoảng 0,1) không làm rẽ. Ngang hay chéo tính theo góc thật của cánh tay trong phòng (khung tầm với rộng hơn cao, `mapping.ts`): dưới 15° là ngang, trên 30° là chéo, ở giữa thì giữ như cũ, để tay ở gần ranh giới không làm nhân vật đổi qua đổi lại. Nhìn lên xuống cũng vậy: sau khi giơ tay lên, chạy hay hạ thấp hẳn, cánh tay phải dừng lại 0,25 giây thì phần lên xuống mới tính (nhìn sang bên thì tính ngay). Đang xòe mà hạ tay xuống nghỉ thì hướng nhìn trở về chỗ cánh tay dừng lần cuối, ngay từ lúc cổ tay ra khỏi mép dưới (lòng bàn tay còn trong hình cũng vậy); đưa tay ra khỏi cạnh bên của hình thì giữ nguyên. Bảng camera nói nhân vật đang làm gì (đi, chạy, xoay tại chỗ) và vì sao đứng lại: tay đang hạ (nói trong 3 giây), hoặc thấy tay mà quá 1 giây chưa đọc được dáng nào (khi đó cần đưa cả bàn tay vào hình, gần camera hơn, lòng bàn tay hướng về camera); các câu này chỉ là chữ, không đổi gì trong game. Khi túi đồ hay một bảng đang mở thì tay không điều khiển nhân vật mà là con trỏ của bảng (đoạn "Tay trên các bảng" ở trên). Phím, chuột và tay cầm vẫn dùng được; rót và mở túi đồ vẫn dùng phím hoặc chuột. Góc dưới bên phải game có dấu "Camera đang bật", nút "Tắt camera" và hình camera nhỏ (`GameHandPanel.tsx`); khi một bảng của game đang mở thì chỉ còn dấu, hai nút và một dòng nhắc "Bàn tay đang là con trỏ trên bảng: nắm tay để bấm, xòe tay để thả, nắm rồi kéo lên xuống để cuộn.", để khỏi che nút của bảng. Camera tắt khi bấm nút đó, khi đóng game và khi cửa sổ bị ẩn; mở game cũng tắt camera của bài học phía sau. Bản độc lập và bản Android không có nút này.

**Làm quen trước khi chơi (người dùng quyết ngày 18/12/2026):** lần đầu bật tay trong mỗi lần mở SimLab (chỉ nhớ trong bộ nhớ, không lưu), bảng camera hỏi lần lượt sáu bước: giơ ngón trỏ (đi tới), giơ ngón trỏ và ngón giữa thành chữ V (lùi), xòe tay (nhìn), nắm tay (dùng), nắm tay đưa đi rồi xòe ra (kéo và thả, thêm ngày 28/12/2026), hạ tay ra khỏi hình (đứng, nghỉ tay). Bước làm quen chỉ dạy hai dấu đi tới và lùi, không dạy hướng đi. Hàm thuần `src/app/game/handPractice.ts` chỉ tính dáng thấy trong chính khung hình đó mà game cũng đang nhận (`play.ts` `signs()`): game giữ dáng cũ qua một bàn tay bị cắt ở mép trên hay hai bên, hay một bàn tay mạng không chắc, nhưng những lần đọc đó không tính cho bước làm quen (bước cuối: không còn tay nào trong hình, hay chỉ còn tay ở dưới mép). Một bước qua khi dáng của nó được đọc liền 0,5 giây; ở 10 lần đọc mỗi giây, lỡ một hai lần đọc vẫn tính, mất quá 0,35 giây thì tính lại từ đầu. Riêng bước kéo qua khi nắm tay đã đi ít nhất 0,15 tầm với rồi chính tay đó xòe ra; xòe ngay chỗ vừa nắm thì chưa qua. Sau 4 giây chưa qua thì hiện mẹo (lại gần camera, quay lòng bàn tay về phía camera, giơ thẳng cả ngón trỏ hoặc cả hai ngón tạo chữ V). Trong lúc làm quen game không nhận lệnh nào (`gameHand.play()` trả `null`), nên nhân vật đứng yên; nếu một bảng của game đang mở (mở bằng phím hay chuột) thì bàn tay vẫn là con trỏ của bảng như dòng nhắc nói, và phần làm quen chờ tới khi bảng đóng. Như khi chơi, chỉ tay của người gần camera nhất được tính (`src/input/hand/nearest.ts`; giới hạn ở `docs/PERFORMANCE.md`). Bảng có nút "Bỏ qua", sau đó là nút "Làm quen lại"; mỗi bước đổi, mẹo và câu "Camera thấy rồi, giữ yên nhé…" được đọc qua một vùng thông báo lịch sự (`aria-live="polite"`, có sẵn từ khi mở game và chỉ có chữ khi camera đã bật); thanh đầy dần khi giữ dáng không hiện khi chọn giảm chuyển động. Tắt camera giữa chừng thì lần bật sau làm quen lại từ đầu. Phần này chỉ kiểm tra và hướng dẫn: không lưu hay gửi hình, khớp tay hay số liệu của người chơi, và không chỉnh mạng nhận dáng theo từng người.

**Sau một bảng hay menu (#460, 18/12/2026):** mỗi bàn tay bị chặn với dáng (đã đọc chắc) nó đang làm lúc thế giới bị che, và chỉ ra lệnh lại khi chính tay đó làm một dáng khác giữ ổn định, hay rời khỏi hình (hoặc xuống dưới mép hình) quá 1 giây (`SAME_WALK`); nắm tay, hay một dáng khác, chỉ tính nếu bắt đầu sau lúc đó; một lần đọc nhầm đúng lúc bảng đóng thì không chặn gì. Một bàn tay khác vào thay thì chỉ dáng đi, lùi hay nhìn của tay trước còn bị chặn (phần lớn đó vẫn là tay cũ vừa đưa nhanh); nắm tay của nó là một lần bấm khi chính nó được đọc đủ ba lần và ít nhất 0,12 giây (ở 25 lần đọc mỗi giây là bốn lần). Riêng tay xòe sẵn lúc bảng đóng (mọi cú bấm nút đều kết thúc như vậy) và sau đó còn được đọc chắc là xòe thì cú nắm kế tiếp tính ngay, và tay đó nhìn quanh lại được khi đã đứng yên 0,25 giây (28/12/2026; trước đó cú nắm đầu tiên sau mỗi lần chọn việc bị mất). Giới hạn đã biết, Codex tìm ra khi soát và chưa sửa vì hiếm gặp, ít hại: (1) ở 10 lần đọc mỗi giây, một tay đang không làm gì, bị đọc nắm hai lần rồi không chắc ba lần ngay trước khi đóng bảng, vẫn có thể bấm E nếu giữ nắm tay; (2) một tay đang trỏ bị dịch sang ngang, xòe ba lần đọc rồi trỏ lại tại chỗ thì nhân vật xoay thay vì đi thẳng. Chưa ai thử với tay thật.

- Đóng hộp thì gỡ iframe, nên ngữ cảnh WebGL của game được giải phóng.
- Lần mở đầu, game theo ngôn ngữ của app: ghi `simlab.settings.language`, khoá riêng của game. Nếu người học đã đổi ngôn ngữ trong game thì lựa chọn đó được giữ.
- Game lưu bài chơi trong `localStorage` với tiền tố `simlab.*`, không đụng khoá `stemsim.*` của SimLab.

## AI Teacher biết gì về game (27/11/2026)

Người dùng báo AI Teacher "chưa hiểu rõ về game". AI Teacher giờ đọc **"Hướng dẫn SimLab 3D"**
(`data/game_guide.json`), tạo từ chính dữ liệu của game bằng `npm run game-guide`: từng phòng, thí
nghiệm (thông số, các bước, bộ phận, ghi chú lý thuyết), nhiệm vụ hướng dẫn, chủ đề, phím điều khiển
của bản nhúng, thầy Quang (giảng, ra đề, chấm bài), nhân vật và cách tạo nhân vật, laptop và sách ở
sảnh, các bảng ở sảnh, cách làm thí nghiệm (bàn điều khiển, bàn làm việc, sai số, khớp đường thẳng),
quy trình vào phòng sạch, cháy và số gọi cứu hỏa, menu và bản lưu, chơi LAN (bổ sung 27/11/2026 cùng
Antigravity). Tên thẻ, dáng đứng, nút đều đọc từ chữ của game, không gõ lại. **Khi nội dung game
đổi (`game/src/content/`, phím, chữ hướng dẫn), chạy lại `npm run game-guide`**: test
`tests/game-guide.test.ts` báo lỗi khi tệp cũ. Chỉ câu hỏi về game mới dùng hướng dẫn này; chi tiết
trong `docs/AI_TUTOR.md` ("The SimLab 3D guide"). Câu chữ chờ duyệt: DATA_REVIEW `GAME-3`.

## CSP và bản cài

CSP chỉ thêm một địa chỉ cho phòng LAN (`http://127.0.0.1:5189`, mục "Chơi chung qua LAN"); phần còn lại không phải sửa:

- `default-src 'self'` cho phép iframe, glTF và âm thanh cùng nguồn.
- `script-src 'self' 'wasm-unsafe-eval'` cho phép Rapier.

Game không tải gì từ Internet. Phần phòng LAN chỉ hỏi máy chủ phòng của SimLab trên chính máy này (`http://127.0.0.1:5189/simlab-rooms/hello`) và tự dừng khi không có máy chủ.

## Giấy phép

- Mã game: của dự án (máy B).
- Thư viện: three.js (MIT), Rapier (`@dimforge/rapier3d-compat`, Apache-2.0), zod (MIT).
- Tài nguyên, tất cả CC0 1.0:
  - âm thanh Kenney (`public/game/audio/CREDITS.md`);
  - mô hình thành phố Quaternius "Downtown City MegaKit" (`public/game/hub-city/README.md`).
- Video giới thiệu: do người dùng làm (xác nhận 19/11/2026).
- **Cần người dùng xác nhận:** từ bản 22/12/2026, nhân vật Minh trong cảnh nền của menu mặc áo đồng phục có phù hiệu FPT rất nhỏ trên ngực (`fptMark` trong `game/src/platform/wallpaper/props.ts`, tác giả game tự vẽ lại, không phải tệp gốc). Khung hình menu nhìn từ sau lưng nên không thấy phù hiệu. Tác giả game ghi trong `game/docs/phase-w-report.md`: đưa game ra công chúng thì cần trường cho phép dùng phù hiệu.
- Chỉ trong mã nguồn, không đóng gói cùng game: hai người Microsoft Rocketbox (MIT, `game/public/max/people/LICENSE-Rocketbox.md`), SimLab dùng cho các bài vật lý.

Xem `docs/THIRD_PARTY.md`.

## Kiểm thử

- `src/app/game/GameDialog.test.tsx`: mở và đóng, không có nút của SimLab, `window.simlabGame.back()` đóng hộp và gỡ iframe, ngôn ngữ lần đầu, thao tác trong khung tới lời nhắc nghỉ và thông báo hiện trong hộp; `src/learn/useBreakReminder.test.tsx`: chơi 45 phút thì nhắc, 5 phút không thao tác thì đếm lại.
- `game/src/platform/net/simlabHost.test.ts`: `simlabGame()` chỉ có trong bản nhúng.
- Chơi bằng tay: `src/input/hand/play.test.ts` (dáng tay thành lệnh), `src/app/game/gameHand.test.ts` (không kéo bài học phía sau, tắt sạch), `src/app/game/handFrames.test.ts` (cùng những lần đọc cho cùng một chuỗi lệnh ở mọi tốc độ khung hình), `game/src/platform/handInput.test.ts` (lệnh thành bước đi, hướng nhìn, phím E), `game/src/platform/handHold.test.ts` (kéo bộ phận), `handChoice.test.ts` (hỏi việc nào, nắm vào chỗ trống), `BrowserInput.test.ts` (con trỏ của tay không bao giờ là nút chuột của thế giới), `handExperiments.test.ts` (cả thí nghiệm bằng tay), `game/src/platform/handCursor.test.ts` (con trỏ trên bảng: nhấn, bấm, nhả chỗ khác, tay nắm sẵn), `tests/e2e/post198-game.spec.ts` (camera giả: bật trên game, đóng game thì tắt). Số đo: `docs/PERFORMANCE.md`.
- `tests/e2e/post198-game.spec.ts` (WebGL phần mềm): mở từ Virtual Lab, không có thanh, menu game tiếng Việt, "Chơi đơn" và "Chơi nhiều người", rồi "Quay lại" và "Về SimLab" trong menu của game đóng lại, không lỗi trang.
