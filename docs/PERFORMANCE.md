# Hiệu năng

## Ngân sách (MASTER_PROMPT §4.2)

| Chỉ số                                | Mục tiêu |
| ------------------------------------- | -------- |
| 2D, cảnh SGK điển hình, máy tối thiểu | 60 FPS   |
| 3D                                    | ≥ 30 FPS |
| Khởi động lạnh                        | < 3 s    |
| RAM của app (không tính LLM)          | < 300 MB |
| File cài đặt (gồm dữ liệu)            | < 80 MB  |

**Máy tối thiểu:** CPU 4 nhân (i3 / Ryzen 3, ~2018), RAM 8 GB, GPU tích hợp Intel UHD 620,
màn hình 1366×768, Windows 10.

## Bộ nhớ ảnh nền 360° (#454)

Ảnh nền được tải từ WebP rồi giải mã thành RGBA trên GPU, không mipmap. Một mặt phẳng phủ toàn màn hình (full-screen quad) vẽ trực tiếp ảnh equirectangular; đường nền dùng cùng texture. Nhờ vậy, sky không tạo render target khối lập phương sáu mặt. Chỉ mức Cao, GPU rời được nhận diện theo model và WebGL2 có `MAX_TEXTURE_SIZE` ít nhất 8192 mới chọn ảnh 8K; các trường hợp khác dùng ảnh 4K.

| Trường hợp                    | Ảnh nền mỗi nơi              |                 Bộ nhớ GPU cho texture sky | Kích thước WebP trên đĩa        |
| ----------------------------- | ---------------------------- | -----------------------------------------: | ------------------------------- |
| Cao + GPU rời + WebGL2 ≥ 8192 | 8192×4096 RGBA, không mipmap | 128 MiB (texture nguồn; không có cube sky) | bãi cỏ 3 352 kB, xưởng 1 849 kB |
| Các mức/GPU khác              | 4096×2048 RGBA, không mipmap |  32 MiB (texture nguồn; không có cube sky) | bãi cỏ 1 060 kB, xưởng 636 kB   |

Hai nơi là `field` và `workshop`; số bộ nhớ là cho texture ảnh nền của mỗi nơi, không cộng bản đồ vật liệu. `light.hdr` vẫn được dùng riêng cho ánh sáng môi trường và giữ nguyên đường chuyển đổi của nó; texture HDR và các bề mặt không nằm trong hai con số trên.

Mở bài trên RTX 5060 (dev server, 1366×768, tổng thời gian đứng hình trên 50 ms trong 5 s sau khi mở, 20/12/2026, máy đang chạy việc khác nên số dao động): `main` (ảnh 4K đổi sang hộp sáu mặt) so với nhánh này (ảnh 8K vẽ thẳng): Rơi tự do lần đầu 1 806 → 1 806 ms, mở lại 467 → 424 ms; Ném ngang lần đầu 1 170 → 485 ms, mở lại 400 → 369 ms. Lần đo trước khi bỏ hộp sáu mặt, ảnh 8K thêm khoảng 10–100 ms mỗi lần mở.

## Kết quả đo

| Ngày       | Giai đoạn  | Máy                                                                   | Chỉ số                                                                                                                                                     | Kết quả                                                                                                                                                     |
| ---------- | ---------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-09-28 | 0          | Máy build (Linux)                                                     | Bundle giao diện (JS gzip / CSS gzip)                                                                                                                      | ≈ 90 KB / 5 KB                                                                                                                                              |
| 2026-09-28 | 0          | Máy build (Linux)                                                     | Tránh render thừa khi kéo panel                                                                                                                            | Các panel dùng `memo` + selector hẹp của Zustand                                                                                                            |
| 2026-09-29 | 6          | Máy build (Linux, Chromium headless, vẽ bằng CPU)                     | Khởi động lạnh (bản build, tới khi giao diện sẵn sàng)                                                                                                     | 0,28 s (DOMContentLoaded 0,14 s)                                                                                                                            |
| 2026-09-29 | 6          | như trên                                                              | JS tải lúc khởi động (gzip)                                                                                                                                | 168 KB (JS 161 KB + CSS 7 KB); các môn, three.js, RDKit, KaTeX tải khi cần                                                                                  |
| 2026-09-29 | 6          | như trên                                                              | Bộ nhớ JS (heap): lúc chờ / ném xiên đang chạy / phân tử 3D / cơ chế / cuối phiên                                                                          | 6 / 11 / 15 / 14 / 19 MB                                                                                                                                    |
| 2026-09-29 | 6          | như trên                                                              | FPS: ném xiên, thuyết va chạm (hạt), khuếch tán (hạt)                                                                                                      | 60 / 60 / 60 (không kích hoạt hạ cấp)                                                                                                                       |
| 2026-09-29 | 6          | như trên                                                              | Thư mục `dist` (gồm RDKit WASM)                                                                                                                            | 10,1 MB                                                                                                                                                     |
| 2026-09-29 | 7          | như trên                                                              | Gói cài bản release (Linux `.deb`; cùng binary và dữ liệu như bản Windows)                                                                                 | 6,35 MB (mục tiêu < 80 MB). Bộ cài Windows: xem `installer-sizes.txt` trong kết quả workflow Release                                                        |
| 2026-11-12 | 0.8.1 #234 | RTX 4080 (ANGLE D3D11), Chromium của Playwright, dev server, 1366×768 | Quả cầu AI Teacher lúc chờ, bậc Medium (300 điểm) / High (600 điểm): khung trang p50 / p95, khung quả cầu mỗi giây, heap JS trước / khi chạy / sau khi rời | Medium 16,7 / 16,7 ms, 16,4 khung/s; High 16,7 / 16,7 ms, 16,8 khung/s; heap 51 / 51 / 51 MB                                                                |
| 2026-11-12 | 0.8.1 #234 | SwiftShader (vẽ bằng CPU), như trên                                   | như trên                                                                                                                                                   | Medium 16,7 / 16,8 ms, 17,0 khung/s; High 16,7 / 16,7 ms, 16,8 khung/s; heap 51 / 51 / 51 MB                                                                |
| 2026-11-13 | 0.8.1 #234 | RTX 4080 (ANGLE D3D11), như trên                                      | Quả cầu lúc "đang suy nghĩ" (vẽ mọi khung): khung trang p50 / p95, khung quả cầu mỗi giây, heap JS                                                         | Medium 16,7 / 16,7 ms, 60,2 khung/s, 51 MB; High 16,7 / 16,7 ms, 60,2 khung/s, 48 MB                                                                        |
| —          | 0.8.1 #234 | Card đồ hoạ tích hợp                                                  | Quả cầu                                                                                                                                                    | **Chưa đo.** Lúc "đang nói" với giọng thật cũng chưa đo. Không chạy Gemma trên card tích hợp (AUDIT 2026-10-13); các số đo quả cầu ở trên không dùng Gemma. |

### Điện thoại (Android, #402)

Đo theo giao thức "Testing on a real phone" trong `docs/ANDROID.md`: chỉ lấy số từ **APK phát
hành đã ký**, không lấy từ máy ảo (vẽ bằng CPU), không chạy Gemma. Mỗi số FPS hoặc thời gian khung
ghi kèm **renderer WebGL** (dòng "GPU" của Tệp → Thông tin máy, chế độ Nâng cao). Ô nào chưa đo
thì ghi "Chưa đo"; không ước đoán.

**Máy đã đo**

| Mục                                                    | Máy 1   |
| ------------------------------------------------------ | ------- |
| Model, chip                                            | Chưa đo |
| Bản Android                                            | Chưa đo |
| RAM                                                    | Chưa đo |
| Bản Android System WebView                             | Chưa đo |
| Tần số màn hình (Hz)                                   | Chưa đo |
| Cỡ chữ / cỡ hiển thị                                   | Chưa đo |
| Tiết kiệm pin                                          | Chưa đo |
| APK (phiên bản; phát hành hay debug)                   | Chưa đo |
| renderer WebGL                                         | Chưa đo |
| Điểm đo lúc mở lần đầu (CPU, vẽ 2D, luồng) và mức chọn | Chưa đo |
| Tỉ lệ điểm ảnh (DPR) và giới hạn của mức               | Chưa đo |
| Tần số khung hình đếm được (Thông tin máy)             | Chưa đo |

**Kết quả** (mỗi kịch bản 5 phút; sau Nhóm 4 của #402 thêm một dòng mới cho cùng kịch bản, giữ
dòng cũ để so sánh trước/sau)

| Kịch bản                              | Lần đo (ngày, bản APK) | renderer WebGL | FPS (thanh trạng thái) | Khung giật (`gfxinfo`) | CPU / bộ nhớ (`top`, `meminfo`) | Nhiệt (`thermalservice`) | Thông báo quá tải | Ghi chú |
| ------------------------------------- | ---------------------- | -------------- | ---------------------- | ---------------------- | ------------------------------- | ------------------------ | ----------------- | ------- |
| Trang mở đầu, nền tối, để yên         | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| Ném xiên, đang dừng                   | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| Ném xiên, đang chạy                   | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| Con lắc đơn 3D, đang chạy             | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| Sóng điện từ 3D                       | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| Nguyên phân 3D, đang chạy             | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| Phân tử 3D, xoay và chạm 20 nguyên tử | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| Bài 3D, ra nền 2 phút rồi quay lại    | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| SimLab 3D: thời gian mở menu          | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| SimLab 3D: phòng chuẩn bị             | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| SimLab 3D: sảnh                       | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |
| SimLab 3D: hành lang Vật lý, Động học | Chưa đo                | Chưa đo        | Chưa đo                | Chưa đo                | Chưa đo                         | Chưa đo                  | Chưa đo           | Chưa đo |

Cột "FPS (thanh trạng thái)" chỉ có số ở các bài tự báo FPS (khung 2D của bài vật lí khi đang
chạy, hình 3D của bộ 3D dùng chung khi đang chuyển động). Trang mở đầu, Ném xiên đang dừng và Phân
tử 3D (chỉ vẽ khi có thay đổi) luôn hiện "—": ghi "—" và lấy số khung từ `dumpsys gfxinfo`. Nếu
mức chất lượng là Thấp, các bài 3D hiện hình 2D kèm thông báo: ghi vào "Ghi chú" (hoặc đặt Cài
đặt → Chất lượng hiển thị = Trung bình và ghi rõ).

SimLab 3D: FPS đọc ở bảng F3 của game (FPS, thời gian khung, tần số màn hình, giới hạn khung, mức
đồ họa, GPU), bấm F3 bằng bàn phím cắm USB hoặc Bluetooth; không có bàn phím thì đọc từ `dumpsys
gfxinfo`. Cột "Ghi chú" nói rõ số đọc theo cách nào.

**Mở bài 3D (19/12/2026).** Lần vẽ đầu của một cảnh chờ `compileAsync` (cảnh và hậu kỳ) thay vì dịch chương trình ngay trong khung vẽ (`useThreeHost.ts`). Đo trên bản build thật (RTX 5060, 1600×900, mức Cao, bốn bài 3D mở lần lượt trong một trang): tổng thời gian đứng hình trong 5 s sau khi mở một bài đã mở trước đó giảm từ 236–3479 ms xuống 127–285 ms; lần mở đầu của Nguyên phân từ 2091–3236 ms xuống 1067–1183 ms; bài 3D đầu tiên của trang vẫn đứng khoảng 2 s. Chi tiết: `docs/work-log/2026-12-19-perf-3d-open-freeze.md`.

## Bớt việc thừa (#481, 22/12/2026)

Đo trong cửa sổ ứng dụng thật trên laptop của người dùng (màn hình 2560×1440, 165 Hz). "% CPU" tính
theo một nhân, cộng mọi tiến trình của SimLab. Mỗi số "trước" đo một lượt.

| Lúc                             | Trước | Sau  | Việc đã làm                                                                    |
| ------------------------------- | ----- | ---- | ------------------------------------------------------------------------------ |
| Trang mở đầu, không ai chạm vào | 106 % | 0 %  | Hình trang trí chuyển động lúc mở rồi đứng yên (`fx.css`, `learner.css`)       |
| Cửa sổ đã thu nhỏ               | 86 %  | 2 %  | Trang được ẩn nên ngủ như một thẻ nền (`sleep_while_minimised`, `src-tauri`)   |
| Con lắc đơn đang chạy, 2D       | 182 % | 54 % | Mọi vòng lặp vẽ tối đa 60 hình/giây, trên cùng một nhịp (`src/perf/frames.ts`) |
| Con lắc đơn đang chạy, 3D       | 172 % | 49 % | Như trên                                                                       |

- Hai dòng đầu so bản 0.12.5 đã cài với bản sửa; hai dòng sau so cùng một bản có và không có giới
  hạn 60 hình/giây. Giới hạn chỉ bỏ bớt **hình vẽ**: mỗi bước vẫn dài bằng thời gian thật đã trôi
  qua. Hai chỗ từng phụ thuộc màn hình đã sửa cùng lúc: khí trong hộp luôn đi từng bước cố định (trước
  đây số va chạm đếm được khác nhau giữa màn hình 60 và 165 Hz), và bộ máy
  không còn giới hạn 512 bước mỗi hình (nên ×1000 từng chậm hơn ×1000 trên màn hình 60 Hz): chỉ còn hạn
  8 ms mỗi hình; quá hạn đó thì chạy chậm lại và báo trên thanh trạng thái.
- Đích dưới 50 % cho bài đang chạy mới đạt ở 3D. Mã của SimLab chiếm khoảng 12 %; phần
  còn lại là WebView2 ghép hình lên màn hình lớn.
- Khi SimLab 3D mở, các bài phía sau đứng yên, đồng hồ của chúng cũng dừng (`coverPage`); Gemma và
  Qwen trả lại bộ nhớ, trừ khi đang trả lời hoặc đang đọc đề.
- Đo lại hai dòng đầu: `powershell -ExecutionPolicy Bypass -File scripts/perf/measure-app.ps1 -Exe <tệp exe>`.
  Kịch bản tự mở ứng dụng, đo, rồi chỉ đóng đúng bản nó đã mở.

## Kéo thanh trượt khi xem 3D (#481, 22/12/2026)

Mỗi nấc của thanh trượt dựng lại cảnh 3D. Trước đây khung hình bị ẩn cho tới khi cảnh mới vẽ xong, nên
trong lúc kéo người học gần như chỉ thấy nền trống. Giờ hình cũ ở lại tới khi hình mới vẽ xong, nhưng
không quá 150 ms (`OLD_PICTURE_MS`, `useThreeHost.ts`): hình cũ không được đứng cạnh số mới.

Đo bằng Edge, cửa sổ 1600×860, kéo liên tục 3 giây, mỗi số một lượt. Cột là số mili giây hình bị ẩn:

| Bài (thanh trượt)                      | RTX 5060, mức Cao | Radeon 780M, mức Trung bình |
| -------------------------------------- | ----------------- | --------------------------- |
| Con lắc đơn (chiều dài dây)            | 2.466 → 0         | 2.727 → 0                   |
| Rơi tự do, cảnh thật (độ cao ban đầu)  | 2.515 → 0         | 2.909 → 0                   |
| Giao thoa sóng (khoảng cách hai nguồn) | 2.490 → 0         | 2.635 → 0                   |
| Khuếch tán (số lỗ trên màng)           | 679 → 0           | 504 → 0                     |

Card 780M, mức Trung bình, CPU làm chậm 4 lần (giả lập máy yếu): bản mới cũng không mất hình, lần khựng
lâu nhất 139 ms. Nếu để tự chọn, app xếp máy như vậy vào mức Thấp và mở hình 2D.

## Mở hình 3D lần đầu (#481, 22/12/2026)

Ba việc từng làm trang đứng hình lúc mở, giờ làm ngoài luồng của trang:

- **Ánh sáng phòng chụp và tên card** (mỗi việc khoảng 0,3 s): `studio.worker.ts` làm từ khi vào Virtual
  Lab; mỗi hình 3D chép kết quả vào. Hình giống bản cũ từng điểm ảnh.
- **Ảnh nơi chốn 4K** được giải mã như ảnh 8K, trước khi đưa lên card.
- **Mức Cao:** cảnh được dịch chương trình vẽ cho màn hình nhưng lại vẽ vào vùng đệm, nên three.js dịch
  lại lúc đang vẽ. Giờ dịch đúng cho từng nửa hình (`postfx.ts` `compileAsync`): bài Nguyên phân chờ
  1.306 ms → 0.

Lần đứng hình dài nhất khi mở bài (ms), Edge 1600×860, RTX 5060, mức Cao, mỗi số một lượt. "Lần đầu" là
hồ sơ trình duyệt mới; "lần sau" là mở lại khi trình duyệt đã có bộ nhớ đệm chương trình vẽ, như ứng dụng
đã dùng một lần. Lần đứng dưới 80 ms ghi là "< 80".

| Bài                   | Lần đầu    | Lần sau    |
| --------------------- | ---------- | ---------- |
| Con lắc đơn           | 312 → < 80 | 81 → < 80  |
| Ném xiên (cảnh thật)  | 223 → 224  | 297 → 194  |
| Rơi tự do (cảnh thật) | 224 → 253  | 227 → 214  |
| Giao thoa sóng        | 100 → < 80 | 86 → < 80  |
| Nguyên phân           | 644 → 121  | 222 → 102  |
| Tế bào nhân sơ        | 284 → < 80 | 164 → < 80 |
| Tăng trưởng quần thể  | 555 → < 80 | 112 → < 80 |

Còn lại ở hai bài cảnh thật là lúc đưa ảnh 8K lên card (khoảng 0,1–0,2 s).

## Mở ứng dụng và vào game nhẹ hơn (#481, 23/12/2026)

**Mã tải lúc mở ứng dụng:** hộp Cài đặt và khung chat AI Teacher chỉ tải khi mở lần đầu (`useLoaded`), nên
mã khởi động giảm 35 %. **Phân tử 3D:** chọn một nguyên tử chỉ vẽ lại phần tô sáng; trước đó mỗi lần bấm dựng lại cả
trình xem (6 ngữ cảnh WebGL mới, khung dài nhất 18–25 ms; nay 0 và 7–11 ms).

**Thanh bước của bốn bài Sinh học 3D** (nguyên phân, giảm phân, DNA → protein, Mendel): `shownTime` cập nhật 10 lần
mỗi giây khi đang chạy, đúng thời điểm khi dừng; hình vẫn vẽ mỗi khung. Bài Mendel: luồng chính 26 → 22 %.

**Vào khu Vật lí của SimLab 3D**, mức Thấp, RTX 5060, cửa sổ 2560×1600, bản dựng chưa nén, đứng 3 s ở menu:

| Đo                                  | Trước        | Sau                      |
| ----------------------------------- | ------------ | ------------------------ |
| Thời gian vào, CPU thường           | 8,0 s        | 6,2 s                    |
| Thời gian vào, CPU làm chậm 4 lần   | 29–30 s      | 24 s                     |
| Bộ nhớ của trang, Thấp / Cao        | 1,6 / 2,4 GB | 1,1 / 1,9 GB             |
| Bộ nhớ trên card, Thấp / Cao        | 0,8 / 1,5 GB | 0,4 / 1,0 GB             |
| Khung dài nhất khi đi qua phòng ngủ | 18 ms        | 36 ms (780M: 24 → 42 ms) |

Cả mười phòng từng được biên dịch, viết chữ và vẽ thử trước khi vào. Nay chỉ phòng ở gần; phòng xa ngủ ngay từ đầu và được
chuẩn bị khi người chơi tới gần, mỗi khung một nhãn chữ và 2 MB ảnh (`WAKE_BYTES`). Chữ trên nhãn chỉ vẽ lúc card cần, rồi
trả lại bộ nhớ (`paintedTexture.ts`): 317 → 46 MB ảnh nhãn. **Chưa đạt đích 15 s** trên CPU chậm (giả lập): phần còn lại
là dựng đồ vật của cả mười phòng, cơ thể nhân vật và trình điều khiển đồ họa.

## Đồ họa của SimLab 3D: thử ở phòng Động học (#481, 23/12/2026)

- **Bóng ở góc phòng, chân tường, chân tủ** (mức Thấp và Vừa, `roomShade.ts`): tính một lần từ tường và đồ đạc thành một
  ảnh nhỏ theo mặt bằng, mọi vật liệu đọc ảnh đó. Mức Cao đã có hậu kỳ làm việc này.
- **Ánh sáng dội lên tường và trần** (mức Vừa và Cao): trước đó phần trên đèn chiếu gần như đen. Phòng tối (Quang học, bể
  sóng) không có; phòng tắt đèn thì tối theo.
- **Bóng dưới dụng cụ đứng yên** (mọi mức, một lệnh vẽ): chỉ khi có mặt bàn hoặc sàn ngay dưới; vật treo, đang cầm hay đang
  chạy thì không.
- **Kim loại ở mức Cao** giữ 28 % màu riêng: trước đó xe đẩy và bệ phóng chỉ phản chiếu sàn nên đen kịt.

Đo trên Radeon 780M, mức Thấp, cửa sổ 2560×1600, thời gian card vẽ một khung (trung vị, hai lượt): ở cửa phòng 3,2 / 3,6 →
3,4 / 3,2 ms; trước bàn 2,2 / 2,2 → 2,1 / 2,4 ms, chênh trong sai số (giới hạn đặt ra: thêm 1 ms). Vào game trên RTX 5060:
6,1–6,4 → 6,2–6,8 s (ba lượt). Không tải thêm tệp nào.

**Máy không có card đồ họa** (trình duyệt vẽ bằng CPU, `SOFTWARE_RENDERER`) không nạp bóng góc phòng và ánh sáng dội: ở đó
mỗi điểm ảnh là việc của CPU, đo xen kẽ bốn lượt trước máy phóng: `main` 86 ms một khung, có bóng 104 ms, tắt bóng 89 ms. Trên 100 ms
một khung, thời gian trong game chạy chậm lại. Rẽ nhánh trong shader không giúp: trình vẽ bằng CPU tính mọi nhánh.

## Thiết kế lại các phòng của SimLab 3D (29/12/2026)

Đo xen kẽ bản cũ → bản mới, mỗi bản hai lượt (viết a / b), RTX 5060, cửa sổ 1600×900, bỏ giới hạn khung. Laptop đang chạy việc
khác: cùng một bản, hai lượt có khi chênh nhau 50 %. Ở mức Thấp card đổi giữa hai mức xung: cùng một hình khi 0,2 khi 0,9 ms, ở
cả hai bản.

| Chỗ đứng         | Lệnh vẽ, Vừa | Nghìn tam giác, Vừa | Card vẽ, Vừa (ms)         | Card vẽ, Thấp (ms)        | Khung, Vừa (ms)       | Khung, Thấp (ms)      |
| ---------------- | ------------ | ------------------- | ------------------------- | ------------------------- | --------------------- | --------------------- |
| Phòng chuẩn bị   | 150 → 154    | 42 → 49             | 0,61 / 0,61 → 0,69 / 0,70 | 0,19 / 0,19 → 0,23 / 0,23 | 2,9 / 3,3 → 2,7 / 3,4 | 2,5 / 1,7 → 2,5 / 2,6 |
| Phòng giáo viên  | 52 → 54      | 32 → 35             | 0,52 / 0,53 → 0,72 / 0,70 | 0,15 / 0,16 → 0,24 / 0,24 | 1,3 / 1,6 → 2,3 / 1,8 | 1,3 / 1,4 → 2,0 / 1,8 |
| Sảnh, lối vào    | 172 → 170    | 1183 → 941          | 2,35 / 2,38 → 2,32 / 2,82 | 0,30 / 0,30 → 0,34 / 0,35 | 3,3 / 3,6 → 2,8 / 4,0 | 2,4 / 2,3 → 2,4 / 2,5 |
| Sảnh, góc tây    | 104 → 101    | 1156 → 914          | 1,64 / 1,64 → 2,07 / 2,24 | 0,23 / 0,24 → 0,31 / 0,32 | 3,2 / 3,0 → 3,5 / 3,4 | 1,3 / 1,6 → 1,6 / 2,2 |
| Hành lang Vật lý | 208 → 206    | 40 → 55             | 0,82 / 0,82 → 0,75 / 0,78 | 0,24 / 0,24 → 0,22 / 0,25 | 4,0 / 4,1 → 4,2 / 4,1 | 3,4 / 3,4 → 3,9 / 4,4 |
| Động học         | 182 → 176    | 87 → 125            | 0,68 / 0,68 → 0,72 / 0,72 | 0,21 / 0,21 → 0,20 / 0,95 | 4,9 / 5,5 → 5,8 / 5,1 | 4,0 / 3,9 → 4,2 / 5,0 |
| Điện học         | 324 → 314    | 122 → 142           | 0,62 / 1,23 → 0,76 / 0,76 | 0,90 / 0,19 → 0,92 / 0,93 | 6,4 / 6,4 → 6,3 / 7,1 | 4,7 / 5,3 → 4,5 / 5,7 |
| Động lực học     | 249 → 239    | 139 → 169           | 1,26 / 0,63 → 0,79 / 0,78 | 0,19 / 0,92 → 0,21 / 1,00 | 5,9 / 6,0 → 6,4 / 6,0 | 4,4 / 4,6 → 4,0 / 5,2 |
| Năng lượng       | 140 → 133    | 73 → 96             | 0,60 / 0,58 → 0,71 / 0,73 | 0,20 / 0,20 → 0,22 / 0,22 | 4,6 / 4,5 → 5,8 / 4,4 | 3,6 / 4,4 → 3,3 / 3,9 |
| Quang học        | 130 → 125    | 77 → 81             | 0,57 / 0,57 → 0,69 / 0,71 | 0,18 / 0,18 → 0,17 / 0,18 | 4,4 / 4,2 → 5,3 / 4,5 | 2,8 / 3,9 → 3,4 / 4,4 |
| Chất lưu, Nhiệt  | 273 → 257    | 134 → 159           | 1,22 / 0,63 → 1,51 / 0,75 | 0,20 / 0,18 → 0,19 / 0,93 | 6,4 / 5,4 → 7,0 / 6,5 | 4,5 / 4,5 → 4,9 / 5,7 |
| Dao động & Sóng  | 165 → 154    | 87 → 114            | 0,60 / 0,62 → 0,78 / 0,78 | 0,20 / 0,18 → 0,24 / 0,24 | 5,0 / 4,8 → 5,1 / 4,8 | 3,1 / 4,7 → 2,5 / 5,1 |
| Từ trường        | 178 → 167    | 87 → 106            | 0,60 / 0,60 → 0,75 / 0,75 | 0,19 / 0,87 → 0,20 / 0,93 | 5,2 / 5,0 → 4,8 / 5,6 | 3,1 / 4,6 → 3,4 / 4,8 |

- **Nhẹ hơn:** ít hơn 1 đến 17 lệnh vẽ ở mọi phòng của khu Vật lí; sảnh mức Vừa bớt 242 nghìn tam giác.
- **Nặng hơn:** thêm 2 đến 4 lệnh vẽ ở phòng chuẩn bị, hành lang sạch, phòng giáo viên (sảnh mức Thấp thêm 1 đến 3); thêm 4 đến
  38 nghìn tam giác ở khu Vật lí; card vẽ lâu hơn khoảng 0,1 ms ở phần lớn các phòng, góc sảnh mức Vừa 0,5 ms. Khung hình: trung vị
  +4 % ở mức Vừa, +6 % ở mức Thấp, nhỏ hơn chênh lệch giữa hai lượt của cùng một bản.
- Đo riêng CPU ở ba chỗ trông chậm hơn (phòng giáo viên, góc sảnh, bệ phóng; mức Thấp), hai bản liền nhau: bản mới ngang bản cũ.
- **Nắng qua cửa sổ và sàn bóng** chỉ vẽ từ mức Vừa; mức Thấp giữ màu tường, cửa sổ, cây và các hình định luật.
- **Chưa đo trên card tích hợp:** ở đó phần card vẽ thêm có thể tốn gấp nhiều lần.
- **Sau lượt sửa máy vẽ (29/12/2026)** đo lại sáu chỗ, không chỗ nào chậm hơn 10 % so với trung bình hai lượt ở bảng. Khung mức
  Vừa: phòng chuẩn bị 3,3 / 3,0 ms, lối vào sảnh 3,8 / 3,6, hành lang Vật lý 3,9, Động học 5,3, Điện học 6,5, Chất lưu, Nhiệt 6,1.
  Khung mức Thấp, cùng thứ tự: 1,7, 2,2, 3,7, 4,4, 4,8, 4,3 ms.
- **Khung chậm nhất khi máy chưa có chương trình vẽ nào lưu sẵn** (hồ sơ trình duyệt mới, mức Vừa, RTX 5060):
  - vào game rồi nhìn gương lần đầu 28 đến 53 ms; từ hành lang quay lại nhìn gương 335 → 149 đến 183 ms (vẽ trước vài vật mỗi
    khung), có một lượt 509 ms lúc máy bận;
  - đi tới cửa sảnh, ngang bồn rửa tay: 127 đến 365 ms qua nhiều lượt của ba lần đo khác nhau (trước khi sửa, một lượt: 216 ms).
    Thành phố dưới sàn kính nay nạp khi người chơi còn cách sảnh 4 m và có hình khoảng 0,6 s sau khi bấm mở cửa, trước lúc cửa
    mở đủ để nhìn vào; trước đó sàn đen khoảng 0,7 s sau bước chân đầu tiên;
  - đứng ở sảnh lúc mặt trời lặn hoặc mọc: 986 đến 1425 ms → 19 đến 22 ms. Đèn mặt trời của thành phố trước đó bị tắt hẳn, số đèn
    đổi nên mọi chương trình vẽ biên dịch lại trong một khung; nay đèn vẫn còn và chỉ giảm độ sáng về 0.
- **Lần đầu vào thế giới sau khi cài (30/12/2026):** màn trắng 5,4 đến 9,2 s → 3,5 đến 4,5 s (bốn lượt mỗi bản, xen kẽ, hồ sơ
  trình duyệt mới, "Chơi tiếp" ở khu Vật lí, mức Vừa, RTX 5060, máy đang bận việc khác). Phần lớn thời gian đó trang ngồi chờ card
  biên dịch chương trình vẽ. Nay 47 chương trình của những gì ở gần làm dưới màn trắng (trước: 67); chương trình của các phòng ở xa
  làm dần sau khi màn trắng tan. Đứng yên 10 giây đầu không có khung nào quá 40 ms; chưa đo lúc chạy ngay sang phòng xa.
- **Chưa sửa:** đổi mức chất lượng lần đầu trong lúc chơi vẫn đứng hình: Vừa → Cao 8 đến 12 s, rồi Cao → Thấp 1,7 s (mọi vật liệu
  biên dịch lại). Đã thử giữ hình cũ trong lúc biên dịch trước (một lượt đo): trang còn chạy được 5,3 s rồi vẫn đứng 7,3 s, tổng
  thời gian chờ như cũ, nên không giữ cách này. Các lần đổi lại về sau 0,2 s.

## Lượt tối ưu trước ngày nộp (#481, 25/12/2026)

**Hình 3D**

- **Kéo thanh trượt không còn trống hình.** Mỗi nấc trượt dựng cảnh mới; trước đó cảnh nào cũng chờ một nhịp để biên dịch
  nên bị nấc sau thay mất. Kéo bán kính chuyển động tròn trong 2 giây: 0 hình, trống 1,8 giây; nay khoảng 50 hình, trống 0 giây.
  Cảnh cần chương trình mới vẫn chờ như cũ.
- **Mức Cao không tự tắt hậu kỳ khi kéo.** Thời gian dựng cảnh từng bị tính là card chậm; nay mỗi cảnh chỉ bị xét bằng khung
  của chính nó.
- **Tên trên hình** đứng trên nền đặc 90 %, không làm mờ hình đang chạy phía sau nữa. Độ tương phản chữ vẫn trên 7 : 1.
- **Thước rơi** nạp hai người một lần: trước đó mỗi nấc trượt nạp lại (252 yêu cầu, 10 ảnh mỗi nấc trong lần đo).

**Bài học và khung trò chuyện**

- **Cộng hưởng:** bấm "Bắt đầu" ở thử thách từng làm app đứng 5,4 giây (Node); nay 12 ms. Phép kiểm chéo chỉ tích phân khi
  có người đọc nó, giá trị và sai số cho phép giữ nguyên.
- **Đồ thị:** khi chỉ dấu mốc di chuyển, đường cong, thang đo và trục không phải tính lại; uPlot vẫn xóa và tô lại cả hình từ
  những đường đã tính, theo nhịp vẽ đồ thị của mức chất lượng. Chú giải đọc đúng dữ liệu của đường cong đang hiện.
- **Vết chuyển động** của bài chạy không có điểm dừng: phút cuối vẽ đủ; phần trước đó chỉ giữ những đoạn tới chỗ mới (dao động
  tắt dần vẫn thấy cung rộng lúc đầu). Con lắc sau 199 giây: thêm 390 điểm; mỗi khung dưới 0,01 ms, mỗi 40 bước tính lại một lần
  hết 0,5 ms (×10: 2,5 ms), trung vị trong Node.
- **Giao thoa:** mặt nước giữ ảnh sóng khi hình không đổi chỗ.
- **Trò chuyện:** mỗi đoạn chữ mới chỉ vẽ lại câu đang viết. **Đo phần cứng lúc mở app** chia thành lát 50 ms.

**Sinh học**

- Một nấc trượt chạy mô hình **một lần** thay vì ba (hình, nhãn và đồ thị dùng chung kết quả, `src/biology/lastResult.ts`; không nơi
  nào được sửa kết quả chung).
- **Trôi dạt di truyền** rút số nhị thức nhanh hơn, cùng hạt giống cho cùng kết quả. Trung vị trong Node: 2,2 → 0,8 ms,
  43 → 10 ms, 200 → 48 ms. Mặt đảo ở mức Vừa: 6 228 → 1 119 lần tính nhiễu mỗi đảo.
- Bốn bài quần thể không còn vẽ lại trang 60 lần mỗi giây. **Hardy–Weinberg, trôi dạt di truyền:** chữ, đồ thị và hình cùng sang
  thế hệ mới ngay khi tới (trôi dạt 150 thế hệ: 12–13 lần mỗi giây). **Tăng trưởng logistic, vật ăn thịt – con mồi:** chữ, đồ thị
  và số hình đếm được đổi cùng lúc, 10 lần mỗi giây; chuyển động vẫn vẽ mỗi nhịp theo thời gian đúng.

**SimLab 3D**

- **Cánh cửa giữa hai phòng không vẽ thì không vẽ:** 146 → 76 lệnh vẽ ở một góc nhìn trong phòng Động học, mức Thấp.
- **Thế giới sau laptop, máy tính bảng, màn hình tường** vẽ 20 lần mỗi giây. Lần đo: thế giới 27 → khoảng 16,5 khung/giây, trang đang đọc
  27 → 60.
- **Bộ tính vật lí** đi kèm là tệp `.wasm`, không còn thêm bản chữ 4,1 MB: thư mục game 88,1 → 84,0 MB.

Chưa đo trên cửa sổ đã cài và trên laptop chỉ có card tích hợp.

## Chọn mức chất lượng tự động (Giai đoạn 1)

Lần đầu mở app, app đo nhanh cấu hình máy trong khoảng 1,2 giây (`src/perf/benchmark.ts`):

- **CPU:** tính lực hấp dẫn giữa 48 vật trong 600 ms. Kết quả là số "nghìn vật-bước mỗi ms".
- **Vẽ 2D:** vẽ các hình tròn lên canvas 800×600 trong 600 ms, có đọc lại điểm ảnh để tính cả
  thời gian GPU. Kết quả là số "hình tròn mỗi ms".
- **WebGL2:** có hỗ trợ hay không. Số luồng CPU lấy từ `navigator.hardwareConcurrency`.

Từ kết quả đo, app xếp máy vào mức **Thấp / Trung bình / Cao**. Mức chất lượng chỉ ảnh hưởng hình
ảnh (độ nét, khử răng cưa, bóng đổ, số hạt vẽ, độ mịn khối cầu), không ảnh hưởng số liệu. Người
dùng chỉnh được trong Cài đặt → Chất lượng hiển thị, hoặc bấm "Đo lại". Các ngưỡng phân loại hiện
là ước lượng. Cần hiệu chỉnh lại trên máy tối thiểu thật (i3, UHD 620), rồi ghi kết quả vào bảng
bên trên.

Cách đo lại: `npm run build`, chạy `npx vite preview --port 4173`, rồi `node scripts/perf/measure.mjs`
(đặt `PW_CHROMIUM` nếu dùng Chromium có sẵn). Heap JS chỉ là một phần RAM của app; RAM thật của
WebView2 trên Windows đo bằng `scripts/perf/measure-app.ps1`; trên máy tối thiểu (i3, UHD 620) **chưa đo**.

## Xử lý quá tải (Giai đoạn 6, MASTER_PROMPT §5)

Nguyên tắc: hy sinh độ mượt trước, **không bao giờ âm thầm giảm độ chính xác**.

| Bậc | Khi nào                                                                      | Làm gì                                                                                                                                      | Người dùng thấy                                                    |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 0   | Như bậc 1, khi đang xem hình 3D (`report3dOverload`)                         | Vẽ một nửa số điểm ảnh (`coarse`), vẫn là 3D; chậm tiếp mới sang bậc 1. Đo bằng WebGL phần mềm: thời gian vẽ giảm 35 %                      | Như bậc 1                                                          |
| 1   | 45 khung hình liên tiếp chậm hơn ngân sách 20 % (`FrameMonitor`)             | Hạ mức chất lượng vẽ một bậc (độ nét, khử răng cưa, bóng, số hạt vẽ, tần số cập nhật đồ thị). Số liệu không đổi. Đặt lại khi mở chủ đề khác | Thanh trạng thái: "Đã hạ chất lượng hiển thị… (số liệu không đổi)" |
| 2   | Máy không kịp tính đủ bước vật lý trong thời gian thực (ngân sách mỗi khung) | Chạy chậm hơn thời gian thực, giữ nguyên bước tích phân                                                                                     | "Chuyển động chậm ×0,5 để giữ độ chính xác"                        |
| 3   | Phân tử                                                                      | Mức chi tiết khối cầu theo mức chất lượng; phân tử trong app ≤ 30 nguyên tử nên chưa cần dạng cartoon                                       | —                                                                  |
| 4   | Nhiều hạt                                                                    | Va chạm hạt dùng lưới không gian (spatial hashing)                                                                                          | —                                                                  |
| 5   | Mô phỏng hạt                                                                 | Hạt chỉ minh họa; kết quả định lượng lấy từ phương trình (Fick, ODE cân bằng, Maxwell–Boltzmann)                                            | Thẻ Khoa học ghi rõ                                                |
| 6   | Giới hạn cứng                                                                | Thanh trượt giới hạn số hạt (khí ≤ 800, khuếch tán ≤ 400) theo mức chất lượng                                                               | —                                                                  |

**Điều khiển bằng tay qua camera (`src/input/hand/rate.ts`, 14/12/2026; sửa độ trễ 16/12/2026; delegate GPU 19/12/2026).**
Nhận dạng tay chạy trong worker riêng, mỗi lần chỉ một khung hình. Worker chọn delegate một lần lúc khởi tạo:
GPU chỉ khi tên model của renderer WebGL2 trên từng canvas của task mà MediaPipe dùng xác nhận một card rời đã biết;
nếu thiếu canvas hoặc có renderer không rõ, worker dùng CPU và không truyền canvas cho task. Card tích hợp, phần mềm
và renderer bị che tên luôn dùng CPU. Nếu khởi tạo task bằng GPU lỗi, worker báo lỗi để trang tạo một worker mới
chỉ dùng CPU; nó không thử lại trong worker cũ. MediaPipe vẫn đưa mỗi khung hình qua một ngữ cảnh WebGL nhỏ để đổi
định dạng (thư viện bản 1.2.3 không có cách khác). Tần số tối đa theo mức chất lượng: Cao 30, Vừa 30, Thấp 20 khung hình/giây (trang ghi dữ liệu giữ Thấp 10 như trước); mỗi ảnh mới
của camera được xét ngay khi nó tới (hay khi tính xong khung trước): đủ nhịp thì gửi luôn, còn quá sớm thì bỏ qua và chờ ảnh sau, không gửi một ảnh
cũ hay một ảnh hai lần (`nextDue`, 28/12/2026). Mỗi ảnh gửi đi vẫn tốn trọn một nhịp và chỉ một khung được tính một lúc, nên máy
chậm không bị giao nhiều việc hơn trước. Tính trên máy với camera giả 30 ảnh/giây, tuổi trung bình của ảnh lúc gửi: ở 20 lần/giây 16,5 → 2 ms;
ở 30 lần/giây có lúc trang bị khựng 5,0 → 2,2 ms; chưa đo bằng camera thật. Khi 8 khung liên
tiếp chậm hơn 1,5 lần nhịp của nó, tracker tự hạ một bậc (30 → 20 → 10); khi số khung vừa với
bậc trên nhiều hơn số khung trễ 30 khung thì lên lại (trang ghi dữ liệu vẫn cần 30 khung liên tiếp). Nó **không** hạ mức chất lượng của sân khấu và không đụng tới mô phỏng; thanh trạng
thái (và `PerfNotes` khi trình chiếu) nói "Nhận dạng tay chậm lại để máy chạy kịp". Trong bài học, vai và cánh
tay được đọc sau mỗi 4 khung, sau khi đã trả lời vị trí tay; trang ghi dữ liệu vẫn đọc ở mọi khung.

Các phép đo dưới đây đều lấy từ một máy.

Đo ngày 19/12/2026 trên máy RTX 5060 + Radeon 780M iGPU, dùng video IPN giữ lại làm camera và controller của ứng dụng (`start(2)`): CPU delegate đạt 20 lần đọc/giây, trung vị 29 ms và p90 78 ms mỗi khung; GPU delegate đạt 30 lần đọc/giây, trung vị 8 ms và p90 13 ms. Đổi lại, lần đọc đầu tiên đến chậm hơn: sau khi bật camera 5,7 giây trên GPU (khung đầu mất khoảng 4,6 giây; có lẽ card đang biên dịch các chương trình của nó, chưa được profile), so với 1,2 giây trên CPU. Số này đo với hồ sơ trình duyệt mới mỗi lần (Playwright), nên chưa có bộ nhớ đệm chương trình của card; một bộ dò dùng lần đầu giữa chừng (ví dụ khi số tay thấy được thay đổi) còn có thể đứng một lần 4–11 giây. Đo lại với một hồ sơ trình duyệt được giữ giữa các lần (như WebView2 của app giữ hồ sơ của nó): lần 1 như trên (5,9 s, một lần đứng 4,2 s), lần 2 và 3 có lần đọc đầu sau 1,4 và 1,2 s, 30 lần đọc/giây, trung vị 8 ms, chậm nhất 23–24 ms. Vậy chỉ lần đầu dùng trên một máy là chậm; trong cửa sổ app thật (WebView2) chưa đo. Chọn card tích hợp (`GPU=igpu`) thì worker giữ CPU: 18 lần đọc/giây, trung vị 33 ms.

Dò hai tay mà chỉ thấy một, MediaPipe tìm lại trong cả khung hình ở mọi khung, tốn gần gấp đôi. Vì vậy khi có
một tay, worker theo tay đó bằng bộ dò một tay và chỉ tìm tay thứ hai sau mỗi 6 khung (`handReader.ts`).
Con trỏ còn nhìn trước đúng bằng tuổi của ảnh (tối đa 60 ms, `pointer.ts`).

**Chỉ người gần camera nhất (18/12/2026, `nearest.ts`; người dùng yêu cầu "chỉ 1 người thôi để tránh nhận diện
nhầm tay người khác").** Bộ dò đã theo đủ số tay nó tìm thì thôi tìm tay mới, nên tay người khác có thể chiếm chỗ
tay người chơi. Bài học và SimLab 3D: bộ dò hai tay; khi nó đủ hai tay mà một tay không phải của người chơi, một bộ
dò bốn tay đọc khung đó và 12 khung sau (rồi thử lại bộ hai tay). Trang ghi dữ liệu: bộ dò một tay theo tay người
chơi; khi nó mất tay hay bám vào tay người khác, bộ dò ba tay đọc. Vai và cánh tay: tìm tối đa 3 người.

Người gần nhất là người có hai vai rộng nhất trong hình (tính cả vai hơi ra ngoài mép dưới, như khi ngồi trước
laptop); người khác phải rộng hơn rõ (từ 1,3 lần) suốt 1 giây mới thay, hoặc người đang được chọn vắng quá 1
giây. Một lần đọc vai không khớp người đang chọn (bước sang một bước, cúi người, vai ngoài hình bị MediaPipe đặt
chỗ khác) thì người gần chỗ cũ nhất, nếu không hẹp hơn rõ, vẫn được coi như có thể là người chơi: tay của họ không
bị bỏ; vai của họ chưa dùng cho tới khi khớp lại, hoặc sau 1 giây thì chọn lại người rộng nhất (khung tầm với
đứng yên trong lúc đó).

Một bàn tay bị bỏ khi có bằng chứng là của người khác: nó nằm ở cổ tay của người khác (lần đọc vai và cánh tay
gần nhất, cũ không quá 1 giây), gần cổ tay đó hơn cổ tay người chơi, và không quá to so với người đó (không quá
nửa bề rộng vai của họ: lòng bàn tay cỡ một phần tư bề rộng vai, nên phải gần camera gấp đôi vai mới to tới vậy;
tay người chơi lướt qua cổ tay người ngồi sau vẫn là của người chơi); hoặc nó nhỏ chưa tới một nửa bàn tay lớn
nhất đang thấy (người ngồi xa gấp đôi trở lên; người chơi ở 0,6 m đưa một tay tới 0,4 m thì hai tay vẫn bằng 2/3
nhau). Tay mới vào hình còn được so với tay vừa dùng trong 0,35 giây trước (lúc tay người chơi chỉ bị mất dấu
chốc lát). Ở xa cổ tay người chơi **không bao giờ tự nó** là lý do bỏ tay: cổ tay được đọc trước bàn tay tới 4
khung và đọc sai khi tay giơ lên, nên tay đi nhanh hay cú vung của người chơi sẽ bị mất; khoảng cách đó chỉ dùng để
giữ một tay gần cổ tay người chơi hơn cổ tay người khác. Mỗi tay đang dùng từ khung trước đi tiếp vào tay **lớn
nhất** theo sau nó, rồi tới các tay lớn nhất khác. Bộ dò một tay mà bám vào tay người khác thì 12 khung sau dùng
bộ dò nhiều tay rồi mới thử lại.

Còn hở: tay của người mà MediaPipe không thấy thân vẫn được dùng khi nó to gần bằng tay người chơi và người chơi
đưa ít tay hơn số tay bài cần. Nếu nó được lấy đúng lúc tay người chơi bị mất dấu ngay cạnh nó, nó nhường chỗ khi
tay người chơi trở lại gần nó (trong tầm một khung, 0,15 bề ngang hình); trở lại xa hơn thì nó ở lại chừng nào còn
được theo, kể cả trên trang ghi dữ liệu. Người đứng cách camera gần bằng người chơi có thể lấy tay người chơi khi
tay đó đi qua gần cổ tay họ và gần cổ tay họ hơn cổ tay người chơi (đọc trước tới 4 khung). Thẻ mô hình BlazePose
xếp ảnh nhiều người ra ngoài phạm vi của nó (`docs/LEGAL_COMPLIANCE.md` mục 2l): chưa thử với nhiều người thật
trước camera.

Thử luật về cỡ tay trên tọa độ tay mà app đã đọc từ 200 video IPN Hand (mỗi video quay một người làm cử chỉ, nên
coi mọi tay bị bỏ là bỏ nhầm; tệp không có vai, nên chỉ luật cỡ tay chạy; 336.391 bàn tay trong 400.294 lần đọc,
15 lần mỗi giây): bị bỏ 1.404 bàn tay (0,42 %); 200 lần đọc
(0,05 %) bỏ mọi tay đang thấy; 40 lần việc bỏ kéo dài từ 0,4 giây. Ở 7,5 lần mỗi giây: bỏ 0,47 % số tay. Với ngưỡng
0,6 thay cho 0,5, số tay bị bỏ gấp đôi: số đọc cỡ một bàn tay có lúc tụt còn 0,45–0,6 từ khung này sang khung
sau, nên tay đang dùng chỉ so với tay đang thấy cùng lúc.

Chi phí: **ước tính, chưa đo** (chưa có công cụ đo; tính từ số đo ngày 16/12 ở dưới: tìm trong cả hình khi theo
một tay tốn 38 − 22 ≈ 16 ms; giả định bộ tìm người tốn cỡ bộ tìm bàn tay):

| Trường hợp                                                  | Thêm mỗi khung (ước tính)                                                                |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Tay người chơi, không có tay người khác chen vào bộ dò      | không (như trước)                                                                        |
| Bài học: tay người khác chen vào bộ dò hai tay              | ~16 ms ở những khung bộ dò bốn tay đọc (tìm lại cả hình)                                 |
| Trang ghi dữ liệu: bộ dò một tay mất tay hoặc bám tay khác  | ~16 ms ở những khung bộ dò ba tay đọc                                                    |
| Mỗi bàn tay người khác lúc bộ dò nhiều tay chạy             | một lần đọc khớp tay (chưa đo riêng)                                                     |
| Vai và cánh tay, bài học (đọc mỗi 4 khung, sau câu trả lời) | ~15 ms ở khung đó (~4 ms trung bình): tìm người cả hình                                  |
| Vai và cánh tay, trang ghi dữ liệu (mọi khung)              | ~15 ms mỗi khung, cộng một lần đọc khớp cho mỗi người khác                               |
| Bộ nhớ                                                      | bài học: thêm một bộ dò tay (4 bộ MediaPipe thay cho 3); trang ghi dữ liệu: 3 thay cho 2 |

Tracker hạ nấc khi 8 khung liền quá 50 ms (nấc 30). Theo các ước tính này: bài học và SimLab 3D với hai tay (trước
~42 ms) giữ nấc 30 khi không có tay người khác chen vào; trong lúc có, ~58 ms mỗi khung nên xuống nấc 20, rồi lên
lại khi tay đó đi (khung ≤ 43 ms được đếm, khung trễ trừ một). **Trang ghi dữ liệu** (trước ~22 + 17 = 39 ms) thành
~54 ms mỗi khung vì tìm người ở mọi khung: nó **xuống nấc 20 và ở đó** (nó chỉ lên lại sau 30 khung liền ≤ 33 ms),
nên các lượt ghi sẽ thưa hơn trước. Giữ nhịp ghi cũ thì phải bỏ bớt việc tìm người trên trang ghi (thêm một bộ đọc
vai chỉ theo người chơi, tìm cả hình vài khung một lần): việc này để người dùng quyết.

Đo ngày 16/12/2026 trên máy phát triển (16 luồng CPU, Chromium không giao diện, WebGL phần mềm, video **vẽ**
một người giơ một tay; chưa đo bằng camera thật), bài học dò hai tay:

|                                              | Ban đầu | Sau lần 1 | Sau lần 2 |
| -------------------------------------------- | ------- | --------- | --------- |
| Từ lúc lấy ảnh tới lúc có kết quả (trung vị) | 58 ms   | 42 ms     | 29 ms     |
| Khoảng cách giữa hai lần đọc (trung vị)      | 110 ms  | 46 ms     | 33 ms     |

Tính bằng mô phỏng (chuyển động với tay trơn, nhiễu ngẫu nhiên): bộ lọc chống rung từng làm con trỏ trễ
~150 ms, nay ~10 ms. Với tay qua nửa sân khấu trong 0,5 giây, sai lệch trung bình so với tay giảm từ 8,8%
(sau lần 1) xuống 3,6% bề ngang (sau lần 2), vượt đích nhiều nhất 1,2%. Có **hai** tay trong hình thì mỗi khung vẫn
tốn như sau lần 1.

Riêng từng mô hình: tìm hai tay 38 ms, một tay 22 ms, vai và cánh tay 17 ms mỗi khung.

**Cầm vật, trước và sau ngày 16/12/2026** (báo lỗi "khó cầm đồ vật"). Một người **vẽ** bằng máy đưa tay tới vật
theo sai lệch thấy trên màn hình, khép tay (chụm, khum như cầm cốc hoặc nắm; tay xoay ngẫu
nhiên), tối đa 9–10 giây mỗi lượt; MediaPipe thật đọc hình vẽ đó. Chưa đo bằng tay người thật.

|                                                 | Trước        | Sau     |
| ----------------------------------------------- | ------------ | ------- |
| Phòng thử 3D (`?dev=room`): cầm đúng vật        | 1 / 25       | 79 / 90 |
| … rồi nhấc và mang đi 4 giây không rơi          | 1 / 25       | 52 / 90 |
| Con lắc đơn: kéo được quả nặng                  | 0 / 12       | 22 / 24 |
| Giao thoa sóng: kéo được điểm M                 | chưa đo được | 20 / 24 |
| Thời gian tới lúc cầm được (trung vị, phòng 3D) | 6,6 s        | 1,3 s   |
| Phòng 3D, hai tay hai vật: cả hai tay cầm được  | chưa đo      | 23 / 24 |
| … và cả hai còn giữ vật tới cuối                | chưa đo      | 11 / 24 |

Cột "Sau" gộp các lượt đo ngày 17/12/2026. Theo cách cầm (phòng 3D, một tay, mỗi cách 30 lượt): nắm tay cầm
được 30 và giữ được 28; chụm 26 và 13; khum tay 23 và 11.
Với hình vẽ này, MediaPipe đọc tay đang chụm hoặc khum thành tay mở trong khoảng 3 trên 10 khung hình, còn nắm
tay thì không lần nào. Vì vậy chữ trong app mời nắm tay trước. Hai tay (chỉ đo nắm và khum): cả
hai đều nắm thì giữ được 6 / 6 lượt.

**Chơi SimLab 3D bằng tay (17/12/2026).** Cùng người vẽ và MediaPipe thật, trong bản game đóng gói đang chạy ở
mức đồ họa Thấp (129–132 khung hình/giây trên AMD Radeon 780M, ANGLE D3D11; đọc tay 16–18 lần/giây). Hai loạt 12
lượt, mỗi lượt đổi chỗ đứng, góc xoay và khoảng cách của tay. Giữa hai loạt có sửa luật; phát lại cả hai loạt qua
luật mới thì số lượt đúng không đổi. Hướng nhìn và chỗ đứng đọc từ bản lưu của game trước và sau mỗi việc (rẽ: hướng nhìn
phải xoay quá 0,5 rad); phím E đếm ở chỗ game hỏi phím. Đi và chạy thì nhiều lượt nhân vật đã chạm tường, nên cột
"Đúng" của hai dòng đó là lệnh game nhận được:

| Việc                                         | Đúng    | Từ lúc bắt đầu đổi tay (trung vị) |
| -------------------------------------------- | ------- | --------------------------------- |
| Giơ ngón trỏ: đi                             | 24 / 24 | 0,36 s                            |
| Giơ tay từ dưới lên: đi, không chạy          | 22 / 24 | 0,60 s                            |
| Đưa tay sang phải / sang trái: hướng nhìn rẽ | 45 / 48 | 0,24 s / 0,44 s                   |
| Về giữa: đi thẳng                            | 23 / 24 | 0,28 s                            |
| Đưa cánh tay lên: chạy                       | 24 / 24 | 0,29 s                            |
| Hạ cánh tay rồi giữ yên: lùi                 | 24 / 24 | 0,90 s                            |
| Hạ hẳn tay xuống nghỉ: đứng lại, không lùi   | 24 / 24 | 0,26 s                            |
| Xòe tay: đứng lại, rồi hướng nhìn theo tay   | 48 / 48 | 0,02 s / 0,28 s                   |
| Nắm tay: đúng một lần phím E (hai lần nắm)   | 48 / 48 | 0,37 s / 0,40 s                   |

Các lượt hỏng đều do số đọc tay, không do luật. Rẽ phải (hai lượt) và đi thẳng (một lượt): tay ở sát mép hình, ngón
trỏ bị đọc thành bàn tay xòe nên nhân vật đứng lại. Rẽ trái (một lượt): máy ngừng đọc gần một giây nên rẽ muộn. Giơ
tay (hai lượt): tay vừa vào hình thì MediaPipe mất dấu và không thấy lại trong cả lượt. Có ba lần bấm nhầm phím E:
hai lần lúc tay giơ cao sát mép trên, một lần lúc tay đang nắm để cầm đồ. Đưa tay cao đến mức cả bàn tay ra khỏi
hình thì nhân vật đứng lại.

**Máy đọc tay chậm thì kém hơn.** Cùng ngày, khi máy chỉ đọc được 10–14 lần/giây, mỗi loạt
12 lượt có 1–2 lượt hỏng ở việc rẽ và việc lùi, và có loạt bấm nhầm phím E tới 5 lần. Một phần là do tần số đọc kẹt ở nấc 10: một giây máy bận là
xuống nấc, mà 30 khung liên tiếp đều nhanh thì hiếm (có lần kẹt 200 giây). Cách đếm mới ở trên sửa chỗ đó.
**Chưa đo bằng tay người thật.**

Ổn định số học: runner phát hiện NaN/Infinity → dừng, khôi phục trạng thái hợp lệ gần nhất và báo
lỗi; hệ bảo toàn theo dõi sai lệch năng lượng (Giai đoạn 1–2); Lotka–Volterra hiển thị sai lệch của
đại lượng bảo toàn.

**Hậu kỳ 3D theo mức chất lượng (0.7.1)** (`src/ui/three/quality3d.ts`, `postfx.ts`):

| Mức                          | Vẽ thế nào                                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thấp                         | Không có 3D (hình 2D), không đổi.                                                                                                                                                                    |
| Trung bình                   | Không có hậu kỳ: khử răng cưa của canvas, Neutral, nền dải màu (+1 lệnh vẽ), môi trường, bóng giả.                                                                                                   |
| Cao, GPU tích hợp / phần mềm | Như Cao ở 0.7.0 (nhiều đoạn hơn, 10 nhãn, sheen/clear coat), không bóng thật, không hậu kỳ — không nặng hơn trước (Radeon 780M).                                                                     |
| Cao, GPU rời                 | Phần HDR (HalfFloat 4× MSAA + độ sâu): vật đặc → GTAO ½ → bloom (khi có vật làm nổi); rồi trên màn hình: nền → ghép tone map → màng/bóng giả vẽ thẳng như đường trực tiếp; khúc xạ, bóng thật 1024². |

Bộ canh khung hình: 30 khung hình động liên tiếp > 20 ms thì tắt AO, rồi bloom, rồi khúc xạ — chỉ
thay đổi hình, không đổi số hay vị trí nào.

Đo 2026-10-20 (SwiftShader, 1366×768, nguyên phân đang phát, 6 s): Thấp p50 16,7 ms / p95 16,7 ms
(trước 16,7 / 16,8); Trung bình p50 16,7 / p95 33,4 ms (trước 16,7 / 50), 20 lệnh vẽ (trước 19:
thêm nền), 9 604 tam giác (+2); Cao (phần mềm, không hậu kỳ) p50 33,3 / p95 50,1 ms (trước 33,3 /
66,6). Chi phí hậu kỳ trên GPU rời chưa đo trên máy thật (ước tính 2–4 ms/khung, 25–35 MB bộ nhớ
GPU; 0 khi đứng yên).

Vòng 2 (2026-10-20): hậu kỳ chia hai nửa — vật đặc qua HDR (GTAO, bloom), còn nền, màng trong suốt
và bóng giả vẽ thẳng trên màn hình như đường trực tiếp (thêm 1 lần vẽ nền + 1 quad ghép; khi bật hậu
kỳ khung nguyên phân 2n = 4 có 50 lệnh vẽ, gồm các bước hậu kỳ). Vân bề mặt (`relief.ts`) và tối
viền chỉ ở các phần nhỏ (NST, nhân con, enzyme, ARN pôlimeraza/ribôxôm), không đổi số lệnh vẽ
hay tam giác (44 lệnh, 35 828 tam giác ở 2n = 8, Cao). Bài kiểm ngân sách nguyên phân (phần mềm,
Cao, 2n = 8, phát 2×): p50 50 ms trước và sau; p95 dao động mạnh trên máy đang bận (trước 100–167
ms qua 11 lần, bản cuối 117–200 ms qua 3 lần; bước 16,7 ms), nên đã bỏ vân trên màng tế bào, giảm nhiễu
còn 1 lớp và bỏ clear coat của NST. Dựng khối protein nhanh hơn nhiều lần (lưới icosphere trực
tiếp).

Làm đẹp nguyên phân/giảm phân (2026-10-21, SwiftShader 1366×768, phát 8 s, 3 lần mỗi cách): nguyên
phân Cao 2n = 8 ở 2×: trước 125–137 khung, p50 50 ms, p95 100–117 ms; sau 114–132 khung, p50 50 ms,
p95 100–150 ms (lần đầu mỗi loạt chậm hơn, như trước); 32 lệnh vẽ như cũ. Mặt sau màng tế bào dùng
Lambert (chỉ ánh sáng khuếch tán) vì nó phủ cả tế bào: bản Standard đầu tiên làm chậm rõ trên phần
mềm. Giảm phân Nâng cao (không phóng to): như trước (≈ 190–200 khung, p50 33 ms, p95 67–83 ms).
Giảm phân Cơ bản, kì đầu I–kì giữa I: khung hình phóng vào NST nên màng tế bào phủ cả khung —
trên phần mềm Cao 140–150 khung, p50 50 ms (trước 33); Trung bình 195 khung (285 khi không phóng
to). Giống như khi người học tự cuộn phóng to; GPU thật chưa đo. Cập nhật một khung trên CPU
(2n = 46): p95 0,43–0,47 ms (trước 0,56). Bài `scene.perf.test` (< 2 ms) qua khi chạy riêng; khi
chạy cả bộ song song trên máy đang bận nó có thể vượt 2 ms — trước thay đổi cũng vậy.

Vòng 2 (2026-10-21, viền đậm cho vỏ trong suốt ở giao diện sáng + nhãn tránh NST): shader viền chỉ
thêm một phép `pow`/`mix` mỗi điểm ảnh, không thêm lệnh vẽ. Đo SwiftShader 1366×768, nguyên phân
Trung bình 2n = 4 ở 2×, 8 s, 3 lần: trước 155/173/160 khung, p50 33 ms, p95 83–100 ms; sau
152/161/172 khung, p50 33 ms, p95 67–100 ms; 31 lệnh vẽ cả hai. Mức Thấp không dùng hình 3D cho
nguyên phân/giảm phân (hiện 2D), nên không đổi. Giao diện tối không đổi một điểm ảnh nào (ảnh
trước/sau giống hệt khi chỉ có một tế bào). Nhãn: mỗi khung chiếu hộp bao các crômatit (8 đỉnh mỗi
crômatit) và các tế bào (6 điểm) lên màn hình.

**ADN → mARN → Protein và Đột biến điểm 3D — làm đẹp (2026-10-21, bản 0.7.1).** Mạch khung là ống
Catmull–Rom liền (`dogma3d/strandTube.ts`) thay cho một hình cầu + một ống trụ mỗi nuclêôtit: bộ đệm
cấp một lần theo sức chứa, chỉ các đoạn đổi mới được viết lại và tải lên (`addUpdateRange`). Khi
phiên mã, hai đoạn xoắn đứng yên hai bên bong bóng được dựng một lần ở tư thế nghỉ rồi chỉ quay
(`rigidSpan`); chỉ bong bóng (≤ 26 nuclêôtit) dựng lại mỗi khung. Đo CPU (`drawStats`, gen 300 cặp):
ADN → mARN → Protein Trung bình 197 388 → 158 880 tam giác, Cao 437 192 → 374 036, tối đa 20 lệnh vẽ
(ngân sách 32); Đột biến điểm Trung bình 402 736 → 343 280 (thay thế), Cao 879 856 → 769 880, 25 lệnh
vẽ (trước 28, ngân sách 28); dựng cảnh < 15 ms; một khung phát (thời điểm + cập nhật) vẫn < 2 ms
(p95, `scene.perf.test`). Đo SwiftShader 1366×768, gen mặc định 26 cặp, 2 lần: ADN → mARN → Protein
phát 8 s từ đầu — Trung bình trước 231/279 khung, p50 33 ms, p95 50–67 ms; sau 284/288 khung, p50 33
ms, p95 50 ms; Cao trước 159/170 khung, p50 50 ms, p95 100 ms; sau 158/161 khung, p50 50 ms, p95 83
ms. Đột biến điểm Trung bình trong 3 s viền nhấp nháy: trước 87/91 khung, sau 80/84 khung, p50 33 ms
và p95 67 ms cả hai (hai tấm nền làn phủ thêm diện tích tô). Hậu kỳ (GTAO, tỏa sáng) chỉ ở mức Cao
trên GPU rời như trước; tỏa sáng chỉ chạy khi khung bộ ba đang đọc / viền đột biến hiện. Mức Thấp
không có hình 3D cho hai bài (hiện 2D), nên không đổi; máy GPU tích hợp không bị nâng mức.

**Vòng 2 (2026-10-21).** Bazơ mARN có vật liệu riêng (thêm 1 chương trình shader, không thêm lệnh vẽ)
và được vẽ sau AO/tỏa sáng trên mức Cao. Vật cản của nhãn: "Đột biến điểm" tính một lần cho mỗi
cảnh; "ADN → mARN → Protein" tính lại chỉ khi thời điểm đổi, dùng lại mảng điểm (không cấp phát khi
phát); cỡ mỗi nhãn chữ nhỏ đo một lần cho mỗi chữ. Đo SwiftShader 1366×768, Trung bình, 2 lần: ADN →
mARN → Protein phát 8 s: 320/331 khung, p50 16,7 ms, p95 50 ms, 12 lệnh vẽ; Đột biến điểm 3 s viền
nhấp nháy: 93/91 khung, p50 33 ms, p95 50–67 ms, 25 lệnh vẽ — không chậm hơn lần đo trước.

**Di truyền Mendel và Động học enzyme 3D — làm đẹp (2026-10-21, bản 0.7.1).** Mendel thành "bàn
thí nghiệm" (khay có ô lõm và rãnh giao tử, bệ, ống đong thủy tinh có chất lỏng, vạch khắc); enzyme
trong bể kính có chất lỏng và đế. Đo CPU (`drawStats`): Mendel 9 nhóm + 200 hình con lai Trung bình
37 → 43 lệnh vẽ, 119 000 → 86 000 tam giác (Cao 44 lệnh, 174 000); enzyme Trung bình 11 → 16 lệnh
vẽ, 73 000 → 79 000 tam giác (Cao 18 lệnh, 183 000). Ngân sách trong `scene.test` cập nhật có chủ
ý. Đo SwiftShader 1366×768 (tổng khung trong lúc phát): Mendel phát lại 10 s — Trung bình trước
198/183 khung, p50 50 ms, p95 100 ms; bản đầu tiên sau khi làm đẹp chỉ còn 127/134 khung (mặt sau
mờ của 4 ống kính cao thêm 2 lớp trong suốt), nên mặt sau ống kính chỉ vẽ ở mức Cao và bàn vẽ
không chiếu sáng dưới mức có bóng (mặt phẳng, cùng màu): 175/183 khung, p50 50 ms, p95 100–117 ms;
Cao trước 103 khung, sau 102 khung (p50 100 ms). Enzyme phát đồ thị theo thời gian 6 s — Trung bình
trước 127/130 khung, p50 50 ms, p95 100 ms; sau (mặt trong và mặt sau bể chỉ ở mức Cao) 107/113/133
khung, p50 50 ms, p95 100–133 ms; Cao trước 71 khung, sau 52 khung (p95 333 ms; lớp chất lỏng và
mặt thoáng phủ cả bể — trên GPU thật không đáng kể, thang quá tải vẫn hạ mức khi chậm). Không có
khúc xạ kính ở hai bài (dữ liệu sau kính giữ đúng màu). Bóng đổ (shadow map) trên bàn/đế, GTAO và
tỏa sáng (viền enzyme được chọn) chỉ ở mức Cao trên GPU rời như trước. Mức Thấp không có hình 3D
cho hai bài (hiện 2D), nên không đổi; máy GPU tích hợp không bị nâng mức.

**Khuếch tán & thẩm thấu 3D — làm đẹp (2026-10-21, bản 0.7.1).** Khuếch tán: bể kính hai ngăn
có chất lỏng, đế và khung màng (bỏ khung dây); thẩm thấu: ống chữ U liền một khối, chất lỏng cắt
đúng mực bằng mặt phẳng cắt (`clippingPlanes`) + mặt khum, giá đỡ và thước có vạch khắc. Đo CPU
(`drawStats`): khuếch tán 400 hạt, 8 lỗ Trung bình 9 → 11 lệnh vẽ, 36 000 → 39 000 tam giác (Cao 13
lệnh, 95 000); thẩm thấu Trung bình 13 → 14 lệnh vẽ, khoảng 15 000 tam giác (Cao 16 lệnh, 38 000).
Ngân sách trong `scene.test` cập nhật có chủ ý. Đo SwiftShader 1366×768, phát 6 s (tổng khung): bản
đầu tiên của bể khuếch tán còn 212 khung ở mức Trung bình (trước 291/282) và 109 ở mức Cao (trước 199) — các lớp trong suốt mới (kính, chất lỏng, màng hai mặt vẽ hai lượt) phủ cả bể. Đã làm nhẹ:
chất lỏng không chiếu sáng và đế/khung chỉ khuếch tán (Lambert) dưới mức Cao, màng mỏng vẽ hai mặt
trong một lượt (`forceSinglePass`), ở mức Cao bỏ mặt trong của kính và lớp phủ bóng của đế, chấm
nước đục 20 mặt (không trong suốt). Sau: khuếch tán Trung bình 264/267 khung (p50 16,7 ms, p95
33–50 ms), Cao 141/143 khung (p50 50 ms, p95 100 ms); thẩm thấu Trung bình 283/288 khung (trước
252/258, p95 50 → 33 ms), Cao 159/159 (trước 163). Không có khúc xạ kính (dữ liệu sau kính giữ đúng
màu); bóng đổ (shadow map) lên đế chỉ ở mức Cao trên GPU rời. Mức Thấp hiện hình 2D cho bài này nên
không đổi; máy GPU tích hợp không bị nâng mức.

**Khuếch tán & thẩm thấu 3D — vòng 2 (2026-10-21, bản 0.7.1).** Nền sáng: kính bể có viền đậm hơn (chỉ thêm phép tính trong shader của mặt trước), chất lỏng đậm hơn (độ trong suốt đỉnh/đáy 0,14/0,26 thay vì 0,04/0,15) và một đường viền mặt nước cho hai ngăn (một lệnh vẽ, khoảng 770 tam giác). Đĩa màng thẩm thấu thêm viền tròn gộp vào cùng một lưới (không thêm lệnh vẽ). Đo CPU (`drawStats`): khuếch tán 400 hạt, 8 lỗ Trung bình 11 → 12 lệnh vẽ, khoảng 39 900 tam giác (Cao 14 lệnh, 95 800); thẩm thấu không đổi (14 lệnh Trung bình). Ngân sách trong `scene.test` cập nhật có chủ ý. SwiftShader 1366×768, phát 6 s: khuếch tán Trung bình 256/255 khung (trước 264/267, p50 16,7 ms, p95 50 ms), Cao 138 (trước 141/143); thẩm thấu Trung bình 283/283 (trước 283/288), Cao 159 (trước 159). Mức Thấp vẫn hiện 2D cho bài này; máy GPU tích hợp không bị nâng mức.

**Vẽ bằng phần mềm (2026-10-22, bản 0.7.1).** CI báo bài đo nguyên phân Cao (2n = 8, 2×) vượt ngân sách p95 150 ms ở cả ba lần phát (200 / 216,7 / 216,6 ms). Đo trên cùng một máy (SwiftShader 1366×768, máy chủ dev đã chạy sẵn, 1 luồng): bản 0.7.0 p95 66,7 ms (5/5 lần), bản 0.7.1 83,3 ms (3/3) — chậm thật, không phải nhiễu của máy CI. Thời gian vẽ một khung (trung vị 25 lần, tổng bốn kì) 142 ms; tắt riêng từng phần: mặt sau sáng mờ của màng −12 %, đèn phụ + đèn viền −7 %, clear coat −7 %, vật liệu vật lý −7 %, gân nổi / viền tối / viền Fresnel −3–5 % mỗi thứ; tắt mặt sau + hai đèn + clear coat còn 115 ms (−19 %), tắt hết còn 111 ms (−22 %). Vì vậy chỉ khi WebGL chạy bằng phần mềm (không có GPU) cảnh mới bỏ ba thứ đó (`Quality3D.accents`, mọi bài 3D); GPU tích hợp và GPU rời giữ nguyên vẻ 0.7.1. Sau khi sửa: p95 66,6–66,7 ms (4/4), 43 lệnh vẽ, 31 124 tam giác (trước 44 và 35 828).

**Ngân sách khung hình theo tốc độ máy chạy (2026-10-23).** Từ 04:17 UTC 23/10 mọi máy CI đều cho p95 khoảng 200–233 ms với cùng mã (vùng eastus, eastus2, westus, northcentralus, centralus; CPU AMD EPYC 7763 / 9V74, 4 nhân). Bài đo nay vẽ trước một bài mẫu WebGL cố định (`referencePlay`, không dùng mã app, thời gian một lần vẽ trọn) và dùng ngân sách max(150 ms; 1,7 × bài mẫu). Máy nhanh: bài mẫu 34–41 ms, ngân sách vẫn 150 ms (p95 66,7–83,3 ms). Máy CI EPYC 7763: bài mẫu 165,4–165,8 ms, ngân sách khoảng 281 ms (p95 216,7–233,3 ms, dư 17–23 %). Số lệnh vẽ và tam giác vẫn là giới hạn chính xác.

**Luật hạ chất lượng trong bài đo (2026-10-23).** Luật này hạ chất lượng sau 45 khung 3D liên tiếp dài quá 40 ms (1/30 s + 20 %). Máy nhanh (bài mẫu 34–44 ms, khung Nguyên phân 33 ms) vẫn giữ High. Máy CI (bài mẫu 164 ms, khung khoảng 117 ms) thì hạ chất lượng giữa lúc phát là đúng (PR #45, vùng westus2: `degraded: true`, tier medium, trong khi p95 vẫn đạt ngân sách). Vì vậy bài đo chỉ để luật chạy trên máy đủ nhanh cho ngân sách cố định 150 ms (bài mẫu ≤ 88 ms). Trên máy chậm hơn, nó tắt luật trước khi phát: mọi khung được đo đều ở High, và kiểm tra cuối vẫn xác nhận không có gì khác hạ chất lượng.

**Vật lí 3D, đợt 6a (2026-11-17, #302).** Lực từ, cảm ứng điện từ, sóng điện từ dùng bộ 3D của
Sinh học. Đo bằng SwiftShader 1366×768 (`info()` của móc kiểm thử, sau 4 s): mức Trung bình 25 /
34 / 8 lệnh vẽ, 708 / 3 938 / 2 114 tam giác; mức Cao 25 / 34 / 8 lệnh vẽ, 1 060 / 8 210 / 3 170
tam giác. Lực từ và cảm ứng chỉ vẽ khi có thay đổi (2 khung sau khi mở); sóng điện từ chạy minh họa
và đứng yên khi người dùng bật giảm chuyển động. Mức Thấp hiện hình 2D cho cả ba bài.

**Vật lí 3D, đợt 6b (2026-11-17, #302).** Điện trường, điện thế, tụ điện, dòng điện (bài dạng
`PhysicsScene`, hình 3D thay canvas). SwiftShader 1366×768, sau 4 s, chưa bấm Chạy: mức Trung bình
8 / 23 / 8 / 9 lệnh vẽ, 2 754 / 1 534 / 74 / 15 058 tam giác; mức Cao 8 / 23 / 8 / 9 lệnh vẽ,
4 994 / 3 150 / 74 / 35 978 tam giác. Đường sức gộp trong hai lệnh vẽ (nét liền, nét đứt), mũi tên
đường sức và hạt dùng instancing; tụ điện chưa tích điện nên chưa có chấm (hai lệnh vẽ instanced
khi có). Khi chạy, cảnh chỉ di chuyển vật (không dựng lại, không cấp phát mỗi khung hình). Mức Thấp
hiện hình 2D.

**Vật lí 3D, đợt 6c (2026-11-17, #302).** Giao thoa, sóng cơ, sóng dừng; SwiftShader 1366×768, phát
6 s (tổng khung trong 6 s): giao thoa Trung bình 5 lệnh vẽ, 5 148 tam giác, 211 khung (Cao 5 644 tam
giác, 200 khung); sóng cơ (sóng ngang) 6 lệnh vẽ, 31 458 tam giác, 198 khung (Cao 75 410, 126 khung);
sóng dừng lần đầu 51 914 tam giác, 84 khung, vì vùng mờ dùng 965 điểm biên dạng — giảm còn 24 điểm
mỗi bó và 12 mặt quanh trục: 22 794 tam giác, 172 khung (Cao 52 106 tam giác, 67 → 118 khung). Mặt
nước, phần tử và dây cập nhật trong cùng bộ đệm mỗi khung, không cấp phát. Mức Thấp hiện hình 2D.

**Vật lí 3D, đợt 6d (2026-11-17, #302).** Khí lí tưởng (hai xi lanh, 2 × 90 hạt chuyển động) và
nhiệt lượng (216 hạt); SwiftShader 1366×768, khung vẽ trong 6 s: khí lí tưởng Trung bình 13 lệnh
vẽ, 14 722 tam giác, 298 khung (Cao 35 042 tam giác, 205 khung); nhiệt lượng 3 lệnh vẽ, 17 294 tam
giác, 228 khung (Cao 41 486 tam giác, 167 khung). Hạt cập nhật trong cùng bộ đệm mỗi khung, không
cấp phát; đứng yên khi người dùng bật giảm chuyển động. Mức Thấp hiện hình 2D.

**Vật lí 3D, đợt 6e (2026-11-17, #302).** Hạt nhân (vàng, 197 nucleon, chỉ vẽ khi đổi) Trung bình
4 lệnh vẽ, 69 698 tam giác (Cao 161 570). Phóng xạ (200 hạt nhân, lần thử ngẫu nhiên chạy lặp lại):
bản đầu dùng quả cầu đủ chi tiết, 70 402 tam giác, 189 khung trong 6 s (Cao 163 202 tam giác, 84
khung); đổi sang quả cầu nửa chi tiết cho các chấm nhỏ: 16 002 tam giác, 362 khung (Cao 38 402 tam
giác, 230 khung). SwiftShader 1366×768. Mức Thấp hiện hình 2D.

**Hóa học 3D, đợt 6f (2026-11-17, #302).** Cả hai hình tĩnh, chỉ vẽ khi đổi. Orbital (đám mây một
lệnh vẽ dạng điểm): Trung bình 4 000 điểm, 6 lệnh vẽ, 354 tam giác (Cao 8 000 điểm, 818 tam giác).
Thành phần nguyên tử: C-12 4 lệnh vẽ, 6 338 tam giác (Cao 14 690); lớn nhất Kr-86 (36 proton, 50
neutron, 36 electron) 42 946 tam giác (Cao 99 554). SwiftShader 1366×768. Mức Thấp hiện hình 2D.

**Vật lí 3D, đợt 6g (2026-11-17, #302).** Năm hình cơ học, SwiftShader 1366×768, khung vẽ trong 6 s
khi chạy (Trung bình / Cao): Ném xiên 20 lệnh vẽ, 7 134 / 16 814 tam giác, 67 / 70 khung (vật bay
2,2 s rồi dừng); Chuyển động tròn đều 11 lệnh vẽ, 1 026 / 2 018 tam giác, 265 / 261 khung; Định
luật II Kepler 17 lệnh vẽ, 994 / 1 922 tam giác, 91 / 90 khung (chậm hơn các hình khác trên
SwiftShader, chưa rõ nguyên nhân; diện tích mỗi phần nay chỉ tính lại khi thông số đổi); Con lắc
đơn 14 lệnh vẽ, 910 / 1 934 tam giác, 294 / 290 khung; Con lắc lò xo 10 lệnh vẽ, 166 / 230 tam
giác, 272 / 275 khung. Mũi tên, dây, lò xo cập nhật trong bộ đệm có sẵn mỗi khung, không cấp phát.
Mức Thấp hiện hình 2D.

**Sinh học 3D, đợt 6h (2026-11-18, #302).** Bốn hình Sinh học 12, tĩnh (chỉ vẽ khi đổi),
SwiftShader 1366×768 (Trung bình / Cao): operon lac 11 lệnh vẽ, 9 986 / 26 466 tam giác; di truyền
liên kết giới tính 36 lệnh vẽ, 9 218 / 14 402 tam giác; liên kết gene 29 lệnh vẽ, 5 422 / 8 014 tam
giác; đột biến cấu trúc NST 13 lệnh vẽ, 4 578 / 6 866 tam giác. Mức Thấp hiện hình 2D.

**Bối cảnh thật trong bài Vật lí (2026-12-17, #454).** Bốn mô phỏng của bài "Rơi tự do", cửa sổ 1600×900, xoay hình
liên tục 3 s, bỏ giới hạn khung hình; ms giữa hai khung, trung vị / 95 %, số lệnh vẽ và tam giác kể cả lượt vẽ bóng:

| Mô phỏng (cảnh)         | RTX 5060, Cao (hậu kỳ) | Radeon 780M, Cao   | Radeon 780M, Trung bình   |
| ----------------------- | ---------------------- | ------------------ | ------------------------- |
| Thả rơi (bãi cỏ)        | 2,8 / 3,8; 26 lệnh     | 3,4 / 4,3; 15 lệnh | 3,5 / 5,1; 5 548 tam giác |
| Không khí và chân không | 3,7 / 4,6; 37 lệnh     | 3,8 / 5,5; 23 lệnh | 4,4 / 6,2; 5 492 tam giác |
| Đo g bằng cổng quang    | 3,1 / 4,0; 55 lệnh     | 4,0 / 5,9; 34 lệnh | 3,9 / 5,8; 3 544 tam giác |
| Thước rơi (bàn tay)     | 3,4 / 4,9; 19 lệnh     | 4,4 / 6,1; 13 lệnh | 4,2 / 6,0; 4 782 tam giác |

Ngân sách `PLACE_BUDGET` (40 lệnh vẽ, 30 000 tam giác, không tính lượt vẽ bóng) có test. Bóng đổ chỉ có trên card đồ họa thật.
Tải thêm khi mở lần đầu: bãi cỏ 1,5 MB, xưởng 0,95 MB. Mức Thấp hiện hình 2D. Chưa đo trên điện thoại.

**Thước rơi với hai người:** `timing3d.test.ts` đo cả cảnh với đúng số tam giác của hai mô hình Rocketbox nguồn; mỗi người gộp thành ba mẻ vật liệu. Hai bàn tay dự phòng (chỉ khi không tải được người): **15 lệnh vẽ, 2 410 tam giác**. Hai người: **19 lệnh vẽ, 17 162 tam giác** (người chiếm 6 lệnh, 16 960 tam giác), tính với năm đường nối nhãn; trên màn hình thường có bốn. Đều dưới `PLACE_BUDGET` (40 lệnh vẽ, 30 000 tam giác), không tính lượt vẽ bóng. Từ 23/12/2026 mỗi điểm trùng của mô hình chỉ lưu một lần (GLB 0,89 MB → 0,37 MB, tính cả thế tay thứ hai).

**Watchdog bộ nhớ** (`src/perf/memory.ts`): 10 giây đọc heap JS một lần (WebView2/Chromium). Khi vượt
1000 MB (hoặc 80 % giới hạn heap, nếu thấp hơn; trước 28/12/2026 là 240 MB, nên lần nào mở SimLab 3D cũng báo), app giải phóng bộ nhớ đệm đã đăng ký (ví dụ: bản
ghi đồ thị vật lý giữ lại một nửa số mẫu — chỉ giảm độ phân giải đồ thị, không ảnh hưởng mô phỏng)
và hiện cảnh báo một lần. Ở chế độ Nâng cao, thanh trạng thái hiện mức chất lượng, FPS và RAM hiện
tại; menu Tệp → **Thông tin máy** (#201) cho xem ba số đó, kèm lần đo mức chất lượng.

## Qwen 3.5 9B trong app (#190)

Một lần chạy thử trên máy bàn (RTX 4080, 18/11/2026), bằng đúng các tệp app đóng gói (llama.cpp b12246
Vulkan) và model đã ghim, `-c 6000 -np 1`, toàn bộ lớp trên card (`--device Vulkan0 -ngl 99`):

| Đo                                   | Kết quả                          |
| ------------------------------------ | -------------------------------- |
| Từ lúc chạy tới `/health` trả lời ok | 7,1 s                            |
| Bộ nhớ card đang dùng (nvidia-smi)   | 6 340 MiB (cả card, sau khi nạp) |
| Tốc độ sinh chữ của một câu ngắn     | 39 token/s                       |

Đây chỉ là một lần thử để biết bộ chạy đọc được model. Bước 9 của #190 (cùng ngày, sau khi gỡ Norton):
`/health` sẵn sàng sau 4,7 s (tệp model đã trong bộ nhớ đệm của Windows; chưa đo lần nạp nguội), bộ
nhớ card 1 285 → 6 464 MiB sau khi nạp, 7 647 MiB sau khi trả lời, về 1 288 MiB khi dừng; chữ đầu sau
126–445 ms; 42 câu: `docs/TEACHING_EVAL.md` "Đợt 18/11/2026".
Cấu hình tối thiểu: card rời có từ 8 GB bộ nhớ riêng (`src-tauri/src/ai/builtin/device.rs`); card
tích hợp luôn bị chặn. Server tự tắt sau 10 phút không dùng để trả lại bộ nhớ card.
