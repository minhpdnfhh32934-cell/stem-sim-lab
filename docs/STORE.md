# Đưa SimLab lên Microsoft Store

Bộ cài trên GitHub chưa được ký số nên Windows SmartScreen hiện "Windows protected your PC". Bản
trên Microsoft Store thì Microsoft ký sau khi duyệt, người dùng cài bằng một nút **Nhận**, không có
cảnh báo, và Store tự cập nhật.

Quyết định của người dùng (13/10/2026):

- Bản cài từ Store **chỉ cập nhật qua Store**. Ứng dụng tự nhận ra mình chạy từ gói MSIX
  (`src-tauri/src/channel.rs`) và tắt tự tải phần web; menu ☰ → Kiểm tra cập nhật chỉ mở Store.
  Bản cài từ GitHub vẫn tự cập nhật như cũ.
- Chính sách quyền riêng tư đặt trên GitHub Pages:
  `https://minhpdnfhh32934-cell.github.io/stem-sim-lab/privacy.html` (tệp `site/privacy.html`).

## Trạng thái (12/11/2026)

- Tài khoản nhà phát triển cá nhân: **FPTTECH**. App: **SimLab**, Store ID `9P1FDCQBSDHT`,
  trang Store: <https://apps.microsoft.com/detail/9P1FDCQBSDHT>.
- Bản nộp 1 (gói `SimLab_0.5.1.0_x64.msix`): gửi duyệt ngày 13/10/2026, là bản đầu tiên lên Store.
- Bản nộp 2 (gói `SimLab_0.7.1.0_x64.msix`, gồm cả 0.6.0 và 0.7.0): **đã lên Store** (kiểm tra trang
  Store ngày 26/10/2026: mục "Có gì mới trong phiên bản này" ghi "Bản 0.7.1…"). Chưa ghi lại ngày
  phát hành chính xác.
- Bản nộp 3 (cùng gói 0.7.1.0, chỉ thay ảnh chụp trên trang Store bằng 8 ảnh mới trong
  `store/listing/screenshots/`, cho cả tiếng Việt và tiếng Anh): **gửi duyệt ngày 26/10/2026**, chọn
  **giữ lại**: duyệt xong, người dùng bấm **Publish now** thì ảnh mới mới hiện trên Store.
- Bản nộp 4 (gói `SimLab_0.8.1.0_x64.msix`, gồm cả 0.8.0 vì 0.8.0 không phát hành riêng): **gửi
  duyệt ngày 13/11/2026**, chọn **giữ lại**; **đã lên Store** (kiểm tra ngày 14/11/2026: Partner Center
  báo "Your product is now updated", mục Store presence là bản nộp 4). Gói lấy từ
  artifact **simlab-store** của lượt Release 43438967262 (19,4 MB, danh tính `FPTTECH.SimLab`,
  `Version="0.8.1.0"`, Partner Center báo "Validated"). Trang Store tiếng Việt và tiếng Anh: chữ
  "Có gì mới" của 0.8.1 và **7 ảnh** 0.8.1 (bỏ ảnh 2 AI Teacher theo lựa chọn của người dùng ngày
  13/11/2026, vì ảnh đó chụp lúc chưa kết nối AI và trước giao diện AI Teacher mới); bản nộp sau thêm
  ảnh AI Teacher mới theo mục "Chụp lại ảnh AI Teacher". Lý do `runFullTrust` dán lại như bước 5.
  Ngày 12/11/2026 máy bàn đã dựng thử gói bằng `node scripts/store/make-msix.mjs` (13,6 MB).
- Bản nộp 5 (gói `SimLab_0.8.2.0_x64.msix`): **gửi duyệt ngày 15/11/2026**, chọn **giữ lại** (người
  dùng bấm **Publish now** sau khi duyệt xong). Gói lấy từ artifact **simlab-store** của lượt Release
  43601965239 (14/11/2026, main e89c7e06; tệp .msix 20,7 MB, danh tính `FPTTECH.SimLab`,
  `Version="0.8.2.0"`, Partner Center báo "Validated"). Theo yêu cầu "nộp giùm tôi" của người dùng,
  Claude điền bản nộp trong Chrome của người dùng: chữ "Có gì mới" 0.8.2 (vi, en) lấy từ hai tệp
  listing, lý do `runFullTrust` giữ từ lần trước; người dùng tự kéo tệp gói vào (tiện ích Chrome chỉ
  gửi được tệp dưới 10 MB). Ảnh giữ như bản nộp 4.
- **Bản nộp kế tiếp (chưa nộp):** chữ "Có gì mới" là mục "— bản 0.13.1". Gói phải lấy từ một lượt Release
  chạy trên `main` từ `36dfcbd0` trở đi (có 18 bài hình 3D dựng lại); gói đó mang số `0.13.0.0` vì phần lõi
  vẫn là 0.13.0. Không dùng gói của lượt phát hành 0.13.0: gói đó chưa có hình 3D mới.
- Ảnh chụp 0.12.1 (21/11/2026; người dùng: "thay đổi ảnh screenshot mới trong ms store"): 8 ảnh PNG
  1366×768 của giao diện hiện tại (giao diện Bàn thí nghiệm của bộ ảnh 0.8.1 đã bỏ từ 15/11/2026),
  thứ tự = tên tệp: 1 sinh thái 3D (Con mồi – vật ăn thịt), 2 SimLab 3D (menu của game), 3 giao thoa
  sóng hai nguồn, 4 ADN → mARN → Protein 3D, 5 chuẩn độ acid – base, 6 nguyên phân 3D, 7 Science
  Studio, 8 trang mở đầu. Không có ảnh AI Teacher: không có câu trả lời thật thì ảnh chỉ là trang lúc
  chưa kết nối AI (người dùng đã bỏ ảnh đó ngày 13/11/2026). Chụp bằng
  `node scripts/store/screenshots.mjs` (dev server trên localhost:1420, mọi máy chủ AI bị chặn; máy
  chụp dùng WebGL trên card AMD Radeon 780M). Claude tải 8 ảnh lên bản nộp 7 cho cả trang tiếng
  Việt và tiếng Anh, thay 7 ảnh của bản nộp 4.
- Ảnh chụp 0.8.1 (8 ảnh PNG 1366×768, giao diện Bàn thí nghiệm, thứ tự = tên tệp): 1 sinh thái 3D
  (Con mồi – vật ăn thịt), 2 AI Teacher, 3 giao thoa sóng hai nguồn, 4 ADN → mARN → Protein 3D,
  5 chuẩn độ acid – base, 6 nguyên phân 3D, 7 Science Studio, 8 trang mở đầu. Chụp bằng
  `node scripts/store/screenshots.mjs` (dev server, card đồ họa thật, mọi máy chủ AI bị chặn nên
  không gọi AI). Ảnh 2 hiện là trang AI Teacher **lúc chưa kết nối AI** (người dùng chọn ngày
  12/11/2026): trước khi nộp, người dùng thay bằng ảnh có câu trả lời thật, theo mục "Chụp lại ảnh AI
  Teacher" dưới đây. Ảnh của 0.7.1 vẫn còn trong lịch sử git.
- Chữ "Có gì mới" cho bản nộp 4: mục "Có gì mới (What's new) — bản 0.8.1" trong
  `store/listing/listing.vi.md` và `listing.en.md`.
- Bản nộp 5 (gói `SimLab_0.8.2.0_x64.msix`): **gửi duyệt ngày 15/11/2026** (chi tiết ở mục bản
  nộp 5 phía trên). Chữ "Có gì mới": mục "— bản 0.8.2" trong hai tệp listing. Ảnh chụp giữ 7 ảnh
  của bản nộp 4.
- Bản nộp 6 (gói `SimLab_0.12.0.0_x64.msix`, gồm cả 0.9.0, 0.9.1, 0.10.0 và 0.11.0): **đã lên
  Store** (người dùng nộp và bấm **Publish now** ngày 20/11/2026; tối 20/11 khi Claude mở trang Overview,
  trang ghi "In Microsoft Store", "Congrats! Your product is now updated" và "Store presence (Submission 6)"). Gói lấy từ artifact **simlab-store** của lượt Release 44681373015 (dựng thử
  `publish=false`, main 0a662998; tệp .msix 110 MB vì có kèm `llama-server` cho Qwen; danh tính
  `FPTTECH.SimLab`, `Version="0.12.0.0"`). Claude dùng bản nháp Submission 6 có sẵn trong Partner
  Center (tạo 15/11/2026, chưa đổi gì): gỡ gói 0.8.2.0, điền chữ "Có gì mới" (mục "— bản 0.12.0"
  trong hai tệp listing, vi và en); tùy chọn phát hành giữ "Don't publish this submission until I
  select Publish now". Người dùng kéo tệp gói vào mục **Packages** (tiện ích Chrome chỉ gửi được tệp
  dưới 10 MB) rồi nộp. Còn lại cho người dùng: duyệt xong (thường vài giờ, có khi tới 3 ngày làm việc)
  thì bấm **Publish now** trên trang Overview. Ảnh chụp giữ 7 ảnh của bản nộp 4.
- Bản nộp 7 (gói `SimLab_0.12.1.0_x64.msix`): **đã lên Store** (gửi duyệt và tự phát hành ngày 21/11/2026)
  (20/11/2026; người dùng: "Làm gói 0.12.1.0 và nộp lại lên Store", rồi "publish bản cập nhật mới lên
  ms store và github giùm tôi"). Gói 0.12.0.0 còn lỗi menu SimLab 3D (nút Cài đặt bị cắt trên màn
  hình máy xách tay, PR #353). Bản nộp 6 đã duyệt xong, nên người dùng chọn phát hành nó trước rồi
  nộp 0.12.1.0 ở bản nộp 7, thay vì hủy lượt duyệt đã đạt. Lõi lên 0.12.1 chỉ để Store nhận gói
  (không có thay đổi mã Rust). Gói lấy từ artifact **simlab-store** của lượt dựng thử Release
  44773060452 (`publish=false`, main 1ad03e90; 115 MB; `FPTTECH.SimLab`, `Version="0.12.1.0"`).
  Claude tạo bản nháp Submission 7 (Start update), điền chữ "Có gì mới" (mục "— bản 0.12.1" trong
  hai tệp listing, vi 1173 và en 1231 ký tự), gỡ gói 0.12.0.0 khỏi mục Packages và đổi tùy chọn phát
  hành thành "Publish this submission as soon as it passes certification" (người dùng muốn bản mới
  tự lên Store). Người dùng kéo tệp gói vào mục **Packages** (tiện ích Chrome chỉ gửi được tệp dưới
  10 MB; Partner Center báo "Validated"). Gói mới làm mục **Submission options** thành "Incomplete":
  ô lý do `runFullTrust` trống (người dùng: "hiện đang thiếu submission option trong ms store kìa").
  Claude dán lý do ở bước 5, bấm Save, rồi **Submit for certification** (trang báo "Update in
  certification"). Ngày 21/11/2026 người dùng báo "Store đã duyệt xong"; Claude mở trang Overview:
  "In Microsoft Store", "Congrats! Your product is now updated" và "Store presence (Submission 7)".
- Bản nộp 8 (gói `SimLab_0.12.2.0_x64.msix`): **đã lên Store** (gửi duyệt ngày 01/12/2026; ngày
  03/12/2026 trang Overview ghi "In Microsoft Store" và "Store presence (Submission 8)"). Chuẩn bị ngày 30/11/2026 (kế hoạch #364, người dùng chọn "Phát hành
  bản mới"). Lõi lên 0.12.2 vì `Cargo.lock` đổi (bản vá bảo mật #361). Chữ "Có gì mới" là mục
  "— bản 0.12.2" trong hai tệp listing (trên Partner Center: vi 374, en 377 ký tự). Ngày 01/12/2026
  người dùng: "em up lên ms store giúp anh". Gói nặng 115 MB, tiện ích Chrome chỉ gửi tệp dưới
  10 MB, nên Claude chạy một máy chủ nhỏ chỉ trên `127.0.0.1` (chỉ trả đúng tệp gói, chỉ cho
  `https://partner.microsoft.com`); người dùng tự bấm "Cho phép" khi Chrome hỏi quyền truy cập
  mạng cục bộ cho trang đó; trang đọc tệp rồi thả vào ô **Packages**. Lần thả đầu bị 401 vì phiên
  đăng nhập của tab (mở từ tối hôm trước) đã hết hạn: tải lại trang rồi thả lại thì tải lên được.
  Partner Center báo "Validated" (chỉ cảnh báo `runFullTrust` như mọi lần); Save gỡ gói 0.12.1.0.
  Mục **Submission options** không đổi (lý do `runFullTrust` còn nguyên, "Publish this submission
  as soon as it passes certification"), rồi Claude bấm **Submit for certification**.
- Bản nộp 9 (gói `SimLab_0.12.3.0_x64.msix`): **gửi duyệt ngày 03/12/2026** (Partner Center báo
  "Update in certification"; tự phát hành khi duyệt xong). Người dùng: "kiểm tra lại toàn bộ rồi up bản
  mới lên ms store". Lõi lên 0.12.3 vì phần lõi đổi sau 0.12.2 (rusqlite, pin-project-lite, kênh
  Android; PR nâng số #386). Gói lấy từ artifact **simlab-store** của lượt dựng thử Release
  47045189988 (`publish=false`, main ea4574a0; 115 861 972 byte; `FPTTECH.SimLab`, `Version="0.12.3.0"`,
  x64, đọc AppxManifest.xml). Claude tạo bản nháp Submission 9 (Start update). Gói được đưa vào ô
  **Packages** như bản nộp 8: máy chủ nhỏ chỉ trên `127.0.0.1`, chỉ trả tệp gói, chỉ cho
  `https://partner.microsoft.com`; lần này Chrome không hỏi lại quyền mạng cục bộ. Partner Center báo
  "Validated" (chỉ cảnh báo `runFullTrust` như mọi lần); Save gỡ gói 0.12.2.0. Chữ "Có gì mới" là mục
  "— bản 0.12.3" trong hai tệp listing (vi 701, en 789 ký tự). **Submission options** không đổi (lý do
  `runFullTrust` còn nguyên, "Publish this submission as soon as it passes certification"), rồi Claude
  bấm **Submit for certification**. Ảnh chụp giữ 8 ảnh của bản 0.12.1. GitHub Release v0.12.3 chưa có
  (cần người dùng chạy Release với `publish = true` và duyệt).
- Tự nộp từ GitHub Actions: **không dùng** (quyết định 13/10/2026, xem bước 7).

### Chụp lại ảnh AI Teacher (ảnh 2) trước bản nộp 4

Script không gọi AI thật, nên ảnh có câu trả lời của AI Teacher phải chụp từ app đã cài, bằng key
của bạn:

1. Cài SimLab 0.8.1, mở app, xác nhận 18+ và nhập key ở Cài đặt → Kết nối AI.
2. Để giao diện sáng, cửa sổ ít nhất 1366×768 (Store nhận ảnh từ 1366×768 trở lên).
3. Trang mở đầu → **AI Teacher** → **Giảng trên bảng**. Hỏi một câu ngắn, ví dụ "Giải thích giúp em ý
   chính của chủ đề ném xiên", và chờ thầy giảng xong.
4. Chụp cửa sổ (Win + Shift + S, chế độ cửa sổ), lưu PNG đè lên
   `store/listing/screenshots/2-ai-teacher.png`, hoặc tải thẳng ảnh đó lên Partner Center thay cho
   ảnh 2. Không dùng câu trả lời bịa hay sửa chữ trên ảnh.

## Cách hoạt động

| Phần                   | Ở đâu                                                                       |
| ---------------------- | --------------------------------------------------------------------------- |
| Gói MSIX               | `scripts/store/make-msix.mjs` bọc `stem-sim-lab.exe` + logo + manifest      |
| Danh tính gói          | `store/identity.json` (chép từ Partner Center, không phải bí mật)           |
| Dựng gói khi phát hành | workflow **Release**, bước "Store package (MSIX)" → artifact `simlab-store` |
| Nộp các bản sau        | **nộp tay** trong Partner Center (bước 7); workflow không có job tự nộp     |
| Trang quyền riêng tư   | `site/` → workflow **Pages**                                                |
| Nội dung trang Store   | `store/listing/` (mô tả, tính năng, ảnh chụp 1366×768)                      |

Gói MSIX **không ký**: Microsoft ký sau khi duyệt. Gói cần Windows 10 1809 trở lên và WebView2
(có sẵn trên Windows 11 và hầu hết máy Windows 10).

## Việc chỉ bạn làm được (theo thứ tự)

### 1. Bật GitHub Pages (một lần)

GitHub → repo → **Settings → Pages** → mục **Source** chọn **GitHub Actions**. Sau khi nhánh có
`site/` được gộp vào `main`, workflow **Pages** tự đăng trang. Mở thử
`https://minhpdnfhh32934-cell.github.io/stem-sim-lab/privacy.html`.

Đọc lại trang quyền riêng tư: đó là mô tả theo mã hiện tại, không phải ý kiến pháp lý. Bạn là
người công bố, nên cần tự xác nhận nội dung đúng (xem `docs/LEGAL_COMPLIANCE.md`).

### 2. Tạo tài khoản nhà phát triển (miễn phí cho cá nhân)

1. Mở <https://storedeveloper.microsoft.com> (lối vào duy nhất của cách đăng ký miễn phí; vào
   thẳng Partner Center sẽ ra cách cũ). Bấm **Get started for free**.
2. Chọn **Individual developer** (cá nhân: dự án học tập, phi thương mại). Không đổi sang công ty
   được về sau.
3. Đăng nhập bằng tài khoản Microsoft cá nhân.
4. Xác minh danh tính: chụp **giấy tờ tùy thân gốc** (CCCD/hộ chiếu) và **ảnh selfie** bằng điện
   thoại, chỗ đủ sáng.
5. Kiểm tra thông tin tự điền, chọn **Publisher display name** (tên nhà phát triển hiện trên Store,
   khác tên app), xong bấm **Go to Partner Center dashboard** và chọn đúng tài khoản vừa dùng.
   Chưa thấy ô **Apps & Games** thì đợi khoảng 5 phút rồi tải lại trang.

### 3. Giữ tên app và chép danh tính gói

1. Partner Center → **Apps and games → New product → MSIX or PWA app**.
2. Nhập tên **SimLab** → **Check availability** → **Reserve product name**. Nếu đã có người dùng
   tên này, thử "SimLab — Mô phỏng STEM" hoặc tên khác (tên trong app vẫn là SimLab).
3. Vào app vừa tạo → **Product management → Product identity**. Chép 4 giá trị vào
   `store/identity.json` (hoặc gửi cho Claude để chép):

   | Trong Partner Center                    | Trong `store/identity.json` |
   | --------------------------------------- | --------------------------- |
   | Package/Identity/Name                   | `identityName`              |
   | Package/Identity/Publisher              | `publisher` (bắt đầu `CN=`) |
   | Package/Properties/PublisherDisplayName | `publisherDisplayName`      |
   | Store ID (ví dụ `9NXXXXXXXXXX`)         | `productId`                 |

   Mấy giá trị này hiện công khai trên Store, không phải mật khẩu.

### 4. Dựng gói MSIX

Sau khi `store/identity.json` được điền và gộp vào `main`: GitHub → **Actions → Release (Windows
installer) → Run workflow**. Khi xong, trong trang của lượt chạy có artifact **simlab-store** chứa
`SimLab_<phiên bản>.0_x64.msix`. Tải về, giải nén.

(Dựng trên máy: `npx tauri build --no-bundle` rồi `node scripts/store/make-msix.mjs`.)

### 5. Nộp lần đầu (làm tay trong Partner Center)

Vào app → **Start your submission**, điền từng mục:

- **Pricing and availability:** Free (miễn phí); thị trường: tất cả, hoặc chỉ Việt Nam.
- **Properties:** Category **Education**; Privacy policy URL: link ở bước 1; Website và Support
  contact: `https://github.com/minhpdnfhh32934-cell/stem-sim-lab/issues`.
- **Age ratings:** trả lời bảng câu hỏi (IARC) trung thực. Gợi ý thông tin để trả lời: app có
  trò chuyện với AI (nội dung do AI tạo, có lọc nội dung không phù hợp và nút báo cáo); không có
  trò chuyện giữa người dùng với nhau; không mua bán trong app; phần AI yêu cầu 18+.
- **Packages:** kéo tệp `.msix` vào.
- **Store listings:** thêm ngôn ngữ **Vietnamese** và **English**; dán nội dung từ
  `store/listing/listing.vi.md` / `listing.en.md`; tải ảnh trong `store/listing/screenshots/`.
- **Submission options → Restricted capabilities:** gói khai báo `runFullTrust`. Dán lý do:
  "SimLab is a desktop (Win32) app built with Tauri and packaged as MSIX; runFullTrust is required
  to run its desktop executable."

Bấm **Submit to the Store**. Microsoft duyệt từ vài giờ đến khoảng 3 ngày làm việc; bị từ chối thì
email ghi lý do — gửi cho Claude để sửa.

### 6. Sau khi app lên Store

Thử cài từ Store trên một máy, mở menu ☰ → **Kiểm tra cập nhật**: phải thấy "Bản này được cài từ
Microsoft Store…". Dữ liệu của bản Store nằm riêng với bản cài từ GitHub; khóa AI dùng chung (kho
khóa của Windows).

### 7. Nộp bản cập nhật (làm tay, khoảng 3 phút)

**Quyết định của người dùng (13/10/2026): không dùng tự nộp từ GitHub Actions.** Tự nộp cần một
tenant Microsoft Entra; tạo tenant đi qua form đăng ký tổ chức, bắt buộc mã số thuế doanh nghiệp
(TIN) và bước thiết lập thanh toán, trong khi tài khoản nhà phát triển là **cá nhân**. Microsoft
cũng dặn không nhập giấy tờ cá nhân vào ô mã đăng ký. Đổi lại chỉ đỡ vài phút mỗi bản, nên nộp tay.

Mỗi lần ra bản mới cho Store:

1. Tăng phiên bản lõi (`tauri.conf.json` + `Cargo.toml` + `package.json`, ví dụ 0.5.1 → 0.5.2):
   Store chỉ nhận gói có số lớn hơn lần trước.
2. Chạy workflow **Release** (hoặc dựng trên máy). Tải artifact **simlab-store**, giải nén lấy
   `SimLab_<phiên bản>.0_x64.msix`.
3. Partner Center → SimLab → **Update** (tạo bản nộp mới từ bản đã phát hành).
4. **Packages**: xóa gói cũ, kéo gói mới vào, đợi "Validated", bấm **Save**.
5. (Tùy chọn) **Store listings** → mỗi ngôn ngữ → **What's new in this version**: ghi điểm mới.
6. **Submit for certification**. Mô tả, ảnh, xếp loại, giá giữ nguyên từ lần trước.

Người dùng đã cài từ Store tự nhận bản mới sau khi Microsoft duyệt (và sau khi bấm Publish now nếu
bản nộp chọn giữ lại).

Nếu sau này có công ty (có mã số thuế), có thể làm tự nộp: tenant Entra, ứng dụng vai trò Manager,
4 secret `PARTNER_CENTER_*` và `msstore publish` (tài liệu: "Publish app updates to Microsoft Store
with GitHub Actions" trên Microsoft Learn). App phải đã lên Store và miễn phí. Khi đó, đặt các
secret này trong một environment có người duyệt (như `release`), không ở mức repo
(`docs/RELEASE.md`, mục "An toàn khi phát hành").

## Ghi chú kỹ thuật

- Phiên bản gói = phiên bản lõi (`tauri.conf.json`) + `.0` (Store yêu cầu số thứ tư là 0). Mỗi lần
  nộp phải có số lớn hơn lần trước, nên mỗi bản Store cần tăng phiên bản lõi.
- Gói MSIX ghi dữ liệu vào thư mục riêng của gói (Windows tự chuyển hướng `%APPDATA%`), vì thế
  bản Store không thấy dữ liệu của bản cài từ GitHub.
- Quyền khai báo: Internet, camera ("Chụp đề bài"), `runFullTrust`. Không dùng micro.
- Thử gói trên máy (không lên Store được): `node scripts/store/make-msix.mjs --test` tạo gói với
  danh tính thử. Cài thử cần bật Developer Mode của Windows hoặc tin một chứng chỉ tự ký — đều là
  cài đặt bảo mật của máy, người dùng tự quyết.
- Bộ kiểm tra của Microsoft (Windows App Certification Kit, `appcert.exe`) cần quyền quản trị; Store
  cũng tự chạy kiểm tra khi duyệt.
