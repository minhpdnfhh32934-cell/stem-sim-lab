# SimLab — Version History & Release Notes

Lịch sử phiên bản và ghi chú phát hành của SimLab (tên cũ: STEM Sim Lab). Tạo tự động từ `release-notes/versions.json` bằng `npm run release-notes`. Đừng sửa tay. Bằng chứng được kiểm lần cuối ngày 30/12/2026.

## I. Tổng quan lịch sử SimLab

SimLab (tên cũ: STEM Sim Lab) là ứng dụng desktop mô phỏng Vật lý, Hóa học và Sinh học cho người học, chạy ngay trên máy (Tauri 2 + React). Mọi con số của mô phỏng do chương trình tính bằng mô hình ghi trong Thẻ Khoa học; AI đọc đề, giải thích và trả lời câu hỏi bằng lời.

Dự án bắt đầu ngày 28/09/2026: Phase 0–7 (khung app, lõi tính toán, Vật lý, AI đọc đề, Hóa học, Sinh học, dự án và bộ cài Windows) xong trong hai ngày đầu. Tiếp theo là giai đoạn 3b (học bằng khám phá, an toàn khi dùng AI, hai bộ cài), bản fork 'Thầy AI' (09–12/10/2026) mà nay là AI Teacher, rồi đổi tên thành SimLab ở 0.5.0 và đợt rà soát toàn diện G0–G5 cho 0.6.0. Bản 0.7.0 và 0.7.1 đưa cả 11 bài Sinh học lên hình 3D. Bản 0.8.0 (không phát hành riêng) và 0.8.1 (13/11/2026) bám sách Kết nối tri thức, thêm nhiều bài mới và thay toàn bộ giao diện bằng Bàn thí nghiệm. Bản 0.9.0 quay về giao diện cửa sổ quen thuộc; 0.9.0, 0.10.0 và 0.11.0 lần lượt thêm các bài lí thuyết lớp 10, 11 và 12. Bản 0.13.0 và 0.13.1 thêm mô phỏng Vật lí 10 từ đời thật và dựng lại hình 3D của 18 bài Vật lí.

Tài liệu này được tạo tự động từ release-notes/versions.json (npm run release-notes). Mọi mốc thời gian lấy từ git, GitHub (PR, Actions, Releases) và tài liệu trong repo; ô ghi 'Chưa xác minh được' nghĩa là chưa có bằng chứng, không có nghĩa là việc đó không xảy ra. Giờ được đổi sang giờ Việt Nam (UTC+7); giá trị gốc nằm trong versions.json.

- Số phiên bản ghi nhận: 32 (0.1.0 → 0.15.0).
- Đã phát hành trên GitHub: 0.2.0 (05/10/2026), 0.3.0 (06/10/2026), 0.4.1 (12/10/2026), 0.5.0 (13/10/2026), 0.5.2 (13/10/2026), 0.6.0 (19/10/2026), 0.7.0 (20/10/2026), 0.7.1 (22/10/2026), 0.8.1 (13/11/2026), 0.8.2 (14/11/2026), 0.9.0 (16/11/2026), 0.9.1 (16/11/2026), 0.10.0 (17/11/2026), 0.11.0 (18/11/2026), 0.12.0 (20/11/2026), 0.12.1 (21/11/2026), 0.12.2 (30/11/2026), 0.12.3 (03/12/2026), 0.12.4 (08/12/2026), 0.12.5 (11/12/2026), 0.13.0 (28/12/2026), 0.13.1 (29/12/2026), 0.13.2 (30/12/2026).
- Đã gộp, chưa phát hành: 0.5.1, 0.8.0, 0.13.3, 0.14.0.
- Đang xét duyệt: 0.15.0.
- Bản phát triển, không phát hành: 0.1.0.
- Chưa xác minh: 0.4.0, 0.4.2, 0.4.3.
- Phiên bản mới nhất trong dữ liệu: 0.15.0 (Đang xét duyệt).

## II. Dòng thời gian phát triển từ bản gốc

Cũ nhất ở trên. Cột "Ngày phát hành" chỉ ghi ngày khi có GitHub Release thật (published\_at, giờ Việt Nam); bản chưa có Release ghi "Chưa phát hành".

| Phiên bản | Trạng thái | Ngày phát hành | PR | Tag |
| --- | --- | --- | --- | --- |
| 0.1.0 | Bản phát triển, không phát hành | Chưa phát hành | — | — |
| 0.2.0 | Đã phát hành | 05/10/2026 (đã xác minh) | — | [v0.2.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.2.0) |
| 0.3.0 | Đã phát hành | 06/10/2026 (đã xác minh) | — | [v0.3.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.3.0) |
| 0.4.0 | Chưa xác minh | Chưa phát hành | — | — |
| 0.4.1 | Đã phát hành | 12/10/2026 (đã xác minh) | [#7](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/7) | [v0.4.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.4.1) |
| 0.4.2 | Chưa xác minh | Chưa phát hành | [#8](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/8) | — |
| 0.4.3 | Chưa xác minh | Chưa phát hành | [#8](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/8) | — |
| 0.5.0 | Đã phát hành | 13/10/2026 (đã xác minh) | [#8](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/8), [#11](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/11), [#12](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/12), [#13](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/13), [#14](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/14) | [v0.5.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.5.0) |
| 0.5.1 | Đã gộp, chưa phát hành | Chưa phát hành | [#15](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/15), [#16](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/16), [#17](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/17) | — |
| 0.5.2 | Đã phát hành | 13/10/2026 (đã xác minh) | [#18](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/18), [#19](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/19) | [v0.5.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.5.2) |
| 0.6.0 | Đã phát hành | 19/10/2026 (đã xác minh) | [#20](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/20), [#21](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/21), [#22](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/22), [#29](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/29), [#30](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/30) | [v0.6.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.6.0) |
| 0.7.0 | Đã phát hành | 20/10/2026 (đã xác minh) | [#32](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/32) | [v0.7.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.7.0) |
| 0.7.1 | Đã phát hành | 22/10/2026 (đã xác minh) | [#35](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/35), [#38](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/38) | [v0.7.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.7.1) |
| 0.8.0 | Đã gộp, chưa phát hành | Chưa phát hành | [#26](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/26), [#27](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/27), [#28](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/28), [#40](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/40), [#41](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/41), [#42](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/42), [#43](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/43), [#44](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/44), [#45](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/45), [#46](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/46), [#47](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/47), [#48](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/48), [#49](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/49), [#50](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/50), [#51](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/51), [#53](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/53), [#55](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/55), [#56](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/56), [#79](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/79), [#81](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/81), [#82](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/82), [#83](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/83), [#84](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/84), [#85](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/85), [#86](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/86), [#87](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/87), [#88](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/88), [#89](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/89), [#90](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/90), [#91](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/91), [#93](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/93), [#94](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/94), [#95](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/95), [#96](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/96), [#97](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/97), [#98](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/98), [#99](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/99), [#100](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/100), [#101](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/101), [#102](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/102), [#103](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/103) | — |
| 0.8.1 | Đã phát hành | 13/11/2026 (đã xác minh) | [#104](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/104), [#108](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/108), [#110](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/110), [#111](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/111), [#114](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/114), [#117](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/117), [#118](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/118), [#120](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/120), [#122](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/122), [#123](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/123), [#124](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/124), [#125](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/125), [#126](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/126), [#129](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/129), [#130](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/130), [#131](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/131), [#132](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/132), [#133](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/133), [#135](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/135), [#137](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/137), [#139](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/139), [#141](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/141), [#143](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/143), [#145](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/145), [#147](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/147), [#149](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/149), [#151](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/151), [#153](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/153), [#155](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/155), [#157](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/157), [#159](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/159), [#161](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/161), [#163](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/163), [#165](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/165), [#167](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/167), [#169](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/169), [#171](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/171), [#173](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/173), [#175](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/175), [#177](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/177), [#179](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/179), [#181](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/181), [#183](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/183), [#185](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/185), [#187](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/187), [#189](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/189), [#191](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/191), [#196](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/196), [#197](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/197), [#198](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/198), [#199](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/199), [#203](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/203), [#204](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/204), [#206](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/206), [#207](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/207), [#208](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/208), [#209](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/209), [#210](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/210), [#211](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/211), [#212](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/212), [#213](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/213), [#214](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/214), [#215](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/215), [#216](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/216), [#217](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/217), [#218](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/218), [#219](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/219), [#220](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/220), [#221](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/221), [#222](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/222), [#223](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/223), [#224](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/224), [#225](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/225), [#226](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/226), [#227](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/227), [#228](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/228), [#229](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/229), [#230](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/230), [#231](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/231), [#232](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/232), [#233](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/233), [#235](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/235), [#236](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/236), [#237](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/237), [#238](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/238), [#239](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/239), [#240](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/240), [#241](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/241), [#242](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/242), [#243](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/243), [#244](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/244), [#245](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/245), [#246](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/246), [#247](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/247), [#248](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/248), [#249](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/249) | [v0.8.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.8.1) |
| 0.8.2 | Đã phát hành | 14/11/2026 (đã xác minh) | [#250](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/250), [#251](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/251), [#252](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/252), [#253](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/253), [#254](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/254) | [v0.8.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.8.2) |
| 0.9.0 | Đã phát hành | 16/11/2026 (đã xác minh) | [#256](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/256), [#257](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/257), [#260](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/260), [#261](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/261), [#262](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/262), [#264](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/264), [#265](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/265), [#266](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/266), [#267](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/267), [#268](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/268), [#269](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/269), [#270](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/270), [#271](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/271), [#272](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/272), [#273](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/273) | [v0.9.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.9.0) |
| 0.9.1 | Đã phát hành | 16/11/2026 (đã xác minh) | [#275](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/275) | [v0.9.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.9.1) |
| 0.10.0 | Đã phát hành | 17/11/2026 (đã xác minh) | [#277](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/277), [#278](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/278), [#279](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/279), [#283](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/283), [#284](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/284), [#285](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/285), [#286](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/286), [#287](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/287), [#288](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/288), [#289](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/289), [#290](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/290), [#291](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/291) | [v0.10.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.10.0) |
| 0.11.0 | Đã phát hành | 18/11/2026 (đã xác minh) | [#293](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/293), [#294](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/294), [#295](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/295), [#296](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/296), [#297](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/297), [#298](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/298), [#299](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/299), [#300](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/300), [#301](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/301), [#303](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/303), [#304](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/304), [#305](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/305), [#306](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/306), [#307](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/307), [#309](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/309), [#310](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/310), [#311](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/311), [#312](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/312), [#313](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/313), [#314](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/314), [#315](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/315), [#316](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/316), [#317](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/317) | [v0.11.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.11.0) |
| 0.12.0 | Đã phát hành | 20/11/2026 (đã xác minh) | [#280](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/280), [#308](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/308), [#318](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/318), [#319](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/319), [#320](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/320), [#321](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/321), [#322](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/322), [#323](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/323), [#324](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/324), [#325](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/325), [#326](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/326), [#327](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/327), [#328](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/328), [#329](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/329), [#330](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/330), [#331](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/331), [#332](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/332), [#333](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/333), [#334](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/334), [#335](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/335), [#336](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/336), [#337](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/337), [#338](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/338), [#340](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/340), [#341](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/341), [#343](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/343), [#344](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/344), [#345](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/345), [#346](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/346), [#347](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/347), [#348](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/348), [#349](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/349), [#350](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/350) | [v0.12.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.0) |
| 0.12.1 | Đã phát hành | 21/11/2026 (đã xác minh) | [#351](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/351), [#352](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/352), [#353](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/353), [#354](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/354) | [v0.12.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.1) |
| 0.12.2 | Đã phát hành | 30/11/2026 (đã xác minh) | [#355](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/355), [#356](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/356), [#360](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/360), [#361](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/361), [#362](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/362), [#365](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/365) | [v0.12.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.2) |
| 0.12.3 | Đã phát hành | 03/12/2026 (đã xác minh) | [#366](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/366), [#367](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/367), [#368](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/368), [#369](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/369), [#370](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/370), [#374](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/374), [#375](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/375), [#377](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/377), [#378](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/378), [#379](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/379), [#380](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/380), [#381](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/381), [#382](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/382), [#383](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/383), [#384](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/384), [#385](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/385), [#386](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/386), [#387](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/387) | [v0.12.3](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.3) |
| 0.12.4 | Đã phát hành | 08/12/2026 (đã xác minh) | [#388](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/388), [#389](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/389), [#394](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/394), [#395](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/395), [#396](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/396), [#397](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/397), [#398](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/398), [#400](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/400) | [v0.12.4](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.4) |
| 0.12.5 | Đã phát hành | 11/12/2026 (đã xác minh) | [#401](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/401), [#403](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/403), [#404](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/404), [#405](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/405), [#406](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/406), [#407](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/407), [#408](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/408), [#409](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/409), [#410](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/410), [#411](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/411), [#414](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/414), [#415](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/415), [#416](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/416), [#417](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/417), [#418](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/418), [#421](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/421) | [v0.12.5](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.5) |
| 0.13.0 | Đã phát hành | 28/12/2026 (đã xác minh) | [#474](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/474), [#478](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/478), [#480](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/480), [#482](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/482), [#483](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/483), [#484](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/484), [#485](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/485), [#486](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/486), [#489](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/489), [#490](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/490), [#491](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/491), [#493](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/493), [#494](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/494), [#496](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/496), [#497](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/497), [#498](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/498), [#499](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/499) | [v0.13.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.0) |
| 0.13.1 | Đã phát hành | 29/12/2026 (đã xác minh) | [#501](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/501), [#502](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/502), [#503](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/503), [#505](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/505), [#507](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/507) | [v0.13.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.1) |
| 0.13.2 | Đã phát hành | 30/12/2026 (đã xác minh) | [#509](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/509), [#511](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/511) | [v0.13.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.2) |
| 0.13.3 | Đã gộp, chưa phát hành | Chưa phát hành | [#512](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/512) | — |
| 0.14.0 | Đã gộp, chưa phát hành | Chưa phát hành | [#508](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/508), [#513](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/513), [#517](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/517) | — |
| 0.15.0 | Đang xét duyệt | Chưa phát hành | — | — |

### Các mốc phát triển

| Thời điểm (giờ VN) | Mốc | Bằng chứng |
| --- | --- | --- |
| 28/09/2026 18:13 | Phase 0 — khung dự án, bố cục, giao diện sáng/tối, tiếng Việt/Anh, CI | commit b9a2430; docs/PROGRESS.md hàng '2026-09-28 \| 0' |
| 28/09/2026 18:34 | Phase 1 — lõi tính toán: đơn vị SI, hằng số CODATA 2022, bộ giải ODE, Thẻ Khoa học | commit 51f3540; PROGRESS '2026-09-28 \| 1' |
| 28/09/2026 22:27 | Phase 2 — 13 chủ đề Vật lý 2D | commit b3d2270 'complete Phase 2 physics MVP'; PROGRESS '2026-09-28 \| 2' |
| 29/09/2026 07:05 | Phase 3 — AI đọc đề, bảng 'Tôi hiểu đề như sau', bộ đề chuẩn 31 bài | commit e75f7f6; PROGRESS '2026-09-29 \| 3' |
| 29/09/2026 12:16 | Phase 4 — Hóa học: bảng tuần hoàn, phân tử 3D, 39 phản ứng, cân bằng phương trình | commit fcf8279 'complete Phase 4'; PROGRESS '2026-09-29 \| 4' |
| 29/09/2026 12:50 | Phase 5 — Sinh học: 11 chủ đề | commit 5d647b8; PROGRESS '2026-09-29 \| 5' |
| 29/09/2026 13:25 | Phase 6 — tệp .stemsim, hoàn tác, lịch sử, chế độ trình chiếu, tour | commit 624b23e; PROGRESS '2026-09-29 \| 6' |
| 29/09/2026 17:09 | Phase 7 — workflow bộ cài Windows, Hướng dẫn sử dụng, SCIENCE\_ACCURACY | commit 365761f; PROGRESS '2026-09-29 \| 7' |
| 29/09/2026 19:26 | Lần dựng bộ cài đầu tiên trên GitHub Actions (artifact 0.1.0, không phát hành) | run 36565163753, job 'Build Windows installers' |
| 29/09/2026 22:09 | Bắt đầu cập nhật ngay trong app (gói web ký số) | commit c515250; PROGRESS '2026-09-29 \| sửa' |
| 05/10/2026 13:20 | 3b.1 — lớp AI cắm-rút (Gemini + Claude), gỡ OpenAI, hai bản build | commit d587a4c; PROGRESS '2026-10-05 \| 3b.1' |
| 05/10/2026 20:14 | 3b.3 — an toàn và tuân thủ khi dùng AI | commit 3a52794; PROGRESS '2026-10-05 \| 3b.3' |
| 06/10/2026 10:01 | 3b.4 — giao diện cho người học (trang chủ, Cơ bản/Nâng cao) | commit df84ddf; PROGRESS '2026-10-06 \| 3b.4' |
| 06/10/2026 10:58 | 3b.5 — học bằng khám phá (Dự đoán trước, thử thách, huy hiệu) | commit a2c3561; PROGRESS '2026-10-06 \| 3b.5' |
| 06/10/2026 21:25 | 3b.6 — hai bộ cài, hai kênh cập nhật | commit b72f030; PROGRESS '2026-10-06 \| 3b.6' |
| 06/10/2026 22:30 | T0 — đặc tả Dạy học bằng AI (chờ duyệt) | commit d480445; PROGRESS '2026-10-06 \| T0' |
| 09/10/2026 | Bắt đầu bản fork 'Thầy AI' (làm ngoài git) | PROGRESS các hàng '2026-10-09 \| fork…' |
| 10/10/2026 | Fork: Gemma chạy ngay trong app bằng card đồ họa (bỏ Ollama) | PROGRESS '2026-10-10 \| fork-webgemma' |
| 11/10/2026 17:26 | Quy trình hai máy Claude Code (Lead/Builder) vào main | PR #1 gộp lúc 2026-10-11T10:26:53Z |
| 12/10/2026 18:43 | Bỏ bản thử nghiệm THPT (một bộ cài duy nhất) | commit cbb176a (máy B) và 8430959 (máy A); PROGRESS '2026-10-12 \| 0.5.0' |
| 12/10/2026 20:39 | Đổi tên app thành SimLab, 'Thầy AI' thành AI Teacher | commit f58a9be; PROGRESS '2026-10-12 \| 0.5.0-bảng' |
| 13/10/2026 | Nộp SimLab lên Microsoft Store (bản nộp 1, gói 0.5.1.0): đang chờ duyệt, chọn giữ lại | PROGRESS '0.5.1-store-nộp' ('In certification'); docs/STORE.md; commit 87df5ad |
| 13/10/2026 | Sự cố máy khởi động lại khi đo Gemma 1B trên card đồ họa tích hợp → sửa lỗi GPU-01 | docs/AUDIT\_2026-10-13.md, mục 'Sự cố' |
| 14/10/2026 02:05 | Mở PR #20 — rà soát G0–G5 (0.6.0) | PR #20 createdAt 2026-10-13T19:05:41Z; commit đầu 511345d |
| 14/10/2026 07:14 | Đánh giá cách giảng 168/168 lượt trên Gemma 1B (nhánh local) | commit 4f1e2c7; docs/TEACHING\_EVAL.md |
| 19/10/2026 10:48 | Mở PR #21 — G8: bảng dạy, “Khoanh để hỏi”, AI trên máy khác (0.6.0) | PR #21 createdAt 2026-10-19T03:48:53Z (gh pr list); đầu nhánh abc9e0c |
| 19/10/2026 18:58 | Phát hành 0.6.0 (v0.6.0): Science Studio, AI Teacher giảng trên bảng, Nguyên phân 3D | GitHub Release v0.6.0, published\_at 2026-10-19T11:58:38Z (mục 0.6.0, dates.released) |
| 20/10/2026 22:22 | Phát hành 0.7.0 (v0.7.0): bảy bài Sinh học có hình 3D riêng, sửa nhiều lỗi | GitHub Release v0.7.0, published\_at 2026-10-20T15:22:50Z, lượt Release 39444423723 |
| 21/10/2026 10:35 | Science Studio vào trong Phòng thí nghiệm (PR #35) | PR #35 mergedAt 2026-10-21T03:35:48Z (gh pr view 35), merge commit b6d7298 |
| 22/10/2026 18:40 | Phát hành 0.7.1 (v0.7.1): cả 11 bài Sinh học có hình 3D, bốn bài quần thể có khung cảnh riêng | GitHub Release v0.7.1, published\_at 2026-10-22T11:40:31Z, lượt Release 39769849056 |
| 12/11/2026 00:25 | Bàn thí nghiệm thành giao diện duy nhất (PR #198, B8) | PR #198 mergedAt 2026-11-11T17:25:52Z (gh pr view 198), merge commit f2e535e |
| 13/11/2026 21:23 | Phát hành 0.8.1 (v0.8.1): giao diện Bàn thí nghiệm, nhiều bài mới theo sách Kết nối tri thức, trò chơi SimLab 3D, AI Teacher mới | GitHub Release v0.8.1, published\_at 2026-11-13T14:23:52Z (gh api releases/latest) |

## III. Chi tiết từng phiên bản

### 0.15.0 (Đang xét duyệt)

Bản 0.15.0 cho máy tính: thêm 40 bài Hóa học và Sinh học tự chuyển động trên thanh thời gian chung, chơi SimLab 3D bằng tay trước camera dễ hơn, và lưu tệp an toàn hơn. Bản này cần cài bộ cài mới.

- Trạng thái: Đang xét duyệt.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Bản cho máy tính, làm theo yêu cầu của người dùng chiều 30/12/2026 ("tiếp tục hoàn thiện các công việc còn lại cho tới khi xong toàn bộ thì up lên bản 0.15"). Chưa có GitHub Release khi viết dòng này. Phần lõi (src-tauri) có đổi cách lưu tệp, nên người đang dùng bản cũ cần cài bộ cài mới.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 30/12/2026 | `2026-12-30` |
| Commit đầu tiên | 30/12/2026 16:41 | `2026-12-30T16:41:48+07:00` |
| Commit cuối cùng | 31/12/2026 04:44 | `2026-12-31T04:44:48+07:00` |
| Gộp vào nhánh (merge) | Chưa xác minh được | — |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Thêm 40 bài Hóa học và Sinh học tự chạy khi mở, trên cùng một thanh thời gian: bấm chạy, dừng, kéo tới lui hoặc đi từng bước. Trên máy đã chọn giảm chuyển động, bài mở ra ở trạng thái dừng.
- SimLab 3D bằng tay trước camera: nắm tay lại để kéo các bộ phận mà chuột kéo được; khi một vật có nhiều việc để làm, trò chơi hiện bảng cho bạn chọn. Đây vẫn là tính năng thử nghiệm.
- AI Teacher: khi câu hỏi có thể là lời kêu cứu, một thẻ ghi số điện thoại hỗ trợ hiện cạnh câu hỏi; câu hỏi của bạn vẫn được gửi.

**Cải tiến**

- Điều khiển SimLab 3D bằng tay: nắm tay chọn vật gần hướng nhìn nhất, gợi ý trên màn hình ghi tên cử chỉ, phần luyện tập có thêm bước kéo rồi thả, và cú nắm tay trước một cánh cửa không còn làm việc ở phòng bên kia.
- Hình 3D ở cửa sổ nhỏ: các bài enzyme, khuếch tán và thẩm thấu giữ hình đủ lớn; tên bộ phận của tế bào không mất khi phóng to.
- Giao diện tiếng Anh ghi nguồn tham khảo bằng tiếng Anh.
- Báo cáo của Science Studio hiện thành tiêu đề, danh sách và bảng dễ đọc.

**Sửa lỗi**

- Lưu tệp: bản đang có trên máy chỉ được thay khi bản mới đã ghi xong; mất điện giữa chừng không còn làm hỏng cả hai.
- Khi bộ nhớ của ứng dụng đầy, bài học vẫn mở được và SimLab nói rõ điều gì chưa lưu được.
- SimLab 3D: vật lấy ra khỏi túi về đúng tay bạn dù đang ở phòng nào; thẻ nhiệm vụ theo đúng bước đang làm; đồ thị chỉ ghi "Trực tiếp" khi thí nghiệm đang chạy; số trên thước và đồng hồ viết theo ngôn ngữ đang dùng (0,5).
- AI Teacher: biểu tượng chỉ báo "đã trả lời" khi thật sự có câu trả lời.
- Bài khuếch tán: màng không có lỗ thì thẻ ghi rõ không có gì đi qua, không còn ghi là gần cân bằng.

**Vấn đề đã biết**

- SimLab 3D: lần đầu đổi sang chất lượng hình Cao khi đang chơi, hình có thể đứng hơn mười giây.
- 18 bài Hóa học chưa chuyển sang thanh thời gian chung; các bài đó vẫn dùng như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

**Điểm nổi bật trong app**

- Thêm 40 bài Hóa học và Sinh học tự chuyển động: chạy, dừng, kéo tới lui trên một thanh thời gian.
- SimLab 3D bằng tay trước camera (thử nghiệm): nắm tay để cầm và kéo dụng cụ dễ hơn.
- SimLab 3D: túi đồ, thẻ nhiệm vụ và đồ thị theo đúng việc bạn đang làm.
- Lưu tệp an toàn hơn: bản cũ chỉ được thay khi bản mới đã ghi xong.
- AI Teacher hiện số điện thoại hỗ trợ khi câu hỏi có thể là lời kêu cứu.

**Bằng chứng**

- devStart: yêu cầu của người dùng chiều 30/12/2026
- firstCommit: 8158d5c2 2026-12-30T16:41:48+07:00, lastCommit: 67e4130b 2026-12-31T04:44:48+07:00 (git log --no-merges origin/main..HEAD, trước commit ghi chú này)
- Phần lõi: src-tauri/src/files.rs (lưu tệp: ghi bản mới trọn vẹn rồi mới thay bản cũ), nên số phiên bản của phần lõi cũng lên 0.15.0
- Cách đọc số mới trong câu trả lời của AI không nằm trong bản này: soát chéo 31/12/2026 chưa cho gộp.

### 0.14.0 (Đã gộp, chưa phát hành)

Bản 0.14.0 cho máy tính: SimLab 3D có diện mạo mới ở sảnh và khu Vật lí, rửa tay và mặc đồ bảo hộ chỉ cần một lần bấm, và mười bài Sinh học, Hóa học có hình 3D dựng lại.

- Trạng thái: Đã gộp, chưa phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Bản cho máy tính, chuẩn bị chiều 30/12/2026 theo yêu cầu của người dùng ("hoàn thiện các công việc còn lại để xuất bản 0.14 cho buổi chiều nay"). Chưa có GitHub Release khi viết dòng này. Phần lõi (src-tauri) chỉ đổi bốn gói dùng trên Linux, nên người đang dùng 0.13.0 trở lên cập nhật được ngay trong ứng dụng.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 25/12/2026 | `2026-12-25` |
| Commit đầu tiên | 25/12/2026 06:50 | `2026-12-25T06:50:53+07:00` |
| Commit cuối cùng | 30/12/2026 15:11 | `2026-12-30T15:11:26+07:00` |
| Gộp vào nhánh (merge) | 30/12/2026 15:58 | `2026-12-30T15:58:00+07:00` |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- SimLab 3D: bấm một lần ở bồn rửa, nhân vật tự làm đủ các bước rửa tay; bấm một lần ở tủ đồ, nhân vật tự mặc áo, đeo kính và găng tay. Bạn đi chỗ khác lúc nào cũng được, lần bấm sau làm tiếp phần còn lại.

**Cải tiến**

- SimLab 3D có diện mạo mới ở sảnh và khu Vật lí: nắng qua cửa sổ, cây xanh, bàn và kệ mới, sàn phản chiếu ánh đèn, và các định luật chuyển động ngay trên tường (ném vật, bình thông nhau, la bàn quanh nam châm…). Các hình trên tường là hình minh họa.
- Hình 3D dựng lại cho chín bài Sinh học (tế bào nhân sơ và nhân thực, từ tế bào đến DNA, virus, operon lac, đột biến nhiễm sắc thể, liên kết gene, di truyền liên kết giới tính, động học enzyme, khuếch tán và thẩm thấu) và bài Thành phần của nguyên tử.
- Cột thư viện: tên bài ngắn, số bài, nhãn 3D và dấu đã mở nằm trên một dòng khi cột đủ rộng; ghi chú về sách giáo khoa gọn trong một dòng khi cột rộng như mặc định.

**Sửa lỗi**

- SimLab 3D: nhân vật không đi lọt vào mép cánh cửa đang mở và không rung khi đi dọc tường.
- Cột thư viện: tên bài không còn bị gãy dòng sớm, và không còn bị nhãn 3D đè lên ở cỡ chữ lớn hoặc khi mở khung trò chuyện.
- Thư viện phản ứng: tên phản ứng giữ đúng cách viết công thức (AgCl, không còn thành AGCL).

**Vấn đề đã biết**

- SimLab 3D: lần đổi chất lượng hình đầu tiên khi đang chơi có thể làm hình đứng vài giây.
- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

**Điểm nổi bật trong app**

- SimLab 3D có diện mạo mới: nắng qua cửa sổ, cây xanh, bàn kệ mới, định luật chuyển động trên tường.
- SimLab 3D: bấm một lần để rửa tay, một lần để mặc đồ bảo hộ.
- Chín bài Sinh học và bài Thành phần của nguyên tử có hình 3D dựng lại.
- Cột thư viện gọn hơn: tên bài không còn gãy dòng khi bên phải vẫn trống.

**Bằng chứng**

- devStart: yêu cầu của người dùng sáng 25/12/2026 (thiết kế 3D mới cho SimLab 3D, một nút rửa tay, một nút mặc đồ bảo hộ)
- firstCommit: 29312df4 2026-12-25T06:50:53+07:00, lastCommit: 51553467 2026-12-30T15:11:26+07:00 (git log --no-merges v0.13.2..HEAD, trước commit ghi chú này)
- Phần lõi: git diff --stat v0.13.2 HEAD -- src-tauri chỉ có Cargo.lock và .cargo/audit.toml
- Phần làm lại điều khiển bằng tay (feat/hand-rework) không nằm trong bản này: soát chéo 30/12/2026 chưa cho gộp.
- merged: 20f05737 2026-12-30T15:58:00+07:00 (git log --merges origin/main, PR #517)

### 0.13.3 (Đã gộp, chưa phát hành)

Bản 0.13.3 xếp lại cột thư viện: tên bài dùng hết bề ngang của cột, không còn gãy dòng khi bên phải vẫn trống, nên một màn hình thấy được nhiều bài hơn.

- Trạng thái: Đã gộp, chưa phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Bản sửa nhỏ của phần web, chuẩn bị sáng 30/12/2026 sau khi người dùng cài 0.13.2 và gửi ảnh cột thư viện ("các dòng chữ đang bị kéo xuống và làm dư nhiều chỗ trống"). Chưa có GitHub Release khi viết dòng này. Phần lõi trên Windows không đổi, nên người đang dùng 0.13.0 trở lên cập nhật được ngay trong ứng dụng.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 30/12/2026 | `2026-12-30` |
| Commit đầu tiên | 30/12/2026 10:06 | `2026-12-30T10:06:33+07:00` |
| Commit cuối cùng | 30/12/2026 10:06 | `2026-12-30T10:06:33+07:00` |
| Gộp vào nhánh (merge) | 30/12/2026 11:35 | `2026-12-30T11:35:07+07:00` |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Cải tiến**

- Cột thư viện: tên bài ngắn, số bài, nhãn 3D và dấu đã mở nằm trên một dòng khi cột đủ rộng; ghi chú về sách giáo khoa gọn trong một dòng khi cột rộng như mặc định.

**Sửa lỗi**

- Cột thư viện: tên bài không còn bị gãy dòng sớm, và không còn bị nhãn 3D đè lên ở cỡ chữ lớn hoặc khi mở khung trò chuyện.
- Thư viện phản ứng: tên phản ứng giữ đúng cách viết công thức (AgCl, không còn thành AGCL).

**Vấn đề đã biết**

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

**Điểm nổi bật trong app**

- Cột thư viện gọn hơn: tên bài không còn gãy dòng khi bên phải vẫn trống.
- Tên phản ứng viết đúng công thức, ví dụ AgCl.

**Bằng chứng**

- Bản trước: tag v0.13.2 → 11b5415a; nhánh fix/0133-library tách từ đó
- firstCommit: f9fb6236 2026-12-30T10:06:33+07:00, lastCommit: f9fb6236 2026-12-30T10:06:33+07:00 (git log --no-merges 11b5415a..HEAD, trước commit ghi chú này)
- Phần lõi: git diff --stat v0.13.2 HEAD -- src-tauri chỉ có Cargo.lock và .cargo/audit.toml: bốn gói chỉ dùng trên Linux (zbus, zbus\_macros, zvariant, zvariant\_utils) lên bản vá của RUSTSEC-2026-0740 và RUSTSEC-2026-0741; cargo tree cho Windows và Android không đổi gói nào
- Cột thư viện: đo 108 trạng thái (ba môn, bốn mục lớp, bốn bề rộng, ba cỡ chữ, hai ngôn ngữ) trước và sau khi sửa trong trình duyệt có thanh cuộn thật; test tests/e2e/layout.spec.ts
- merged: ad6727c3 2026-12-30T11:35:07+07:00 (git log --merges origin/main, PR #512)

### 0.13.2 (Đã phát hành)

Bản 0.13.2 sửa các lỗi tìm thấy khi thử lại bản 0.13.1: đi qua cửa trong SimLab 3D không còn bị kẹt, thư viện đọc được khi mở khung trò chuyện, công thức và lời giải thích trong nhiều bài đúng hơn.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành sáng 30/12/2026 từ main @ 11b5415a (lượt Release 52657163264, người dùng tự chạy; lượt chạy xong lúc 09:08 giờ Việt Nam, 02:08 UTC). Bản sửa lỗi của phần web, chuẩn bị sau khi người dùng cài 0.13.1 ("Đã cài bản cập nhật mới. Em kiểm và sửa lỗi"). Phần lõi (src-tauri) không đổi, nên người đang dùng 0.13.0 hoặc 0.13.1 cập nhật được ngay trong ứng dụng. Người dùng đã cài bản này sáng 30/12/2026.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 29/12/2026 | `2026-12-29` |
| Commit đầu tiên | 29/12/2026 08:31 | `2026-12-29T08:31:20+07:00` |
| Commit cuối cùng | 30/12/2026 04:51 | `2026-12-30T04:51:48+07:00` |
| Gộp vào nhánh (merge) | 30/12/2026 05:23 | `2026-12-29T22:23:36Z` |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | 30/12/2026 09:08 | `2026-12-30T02:08:41Z` |
| Tạo tag | Chưa xác minh được | — |

**Cải tiến**

- Trong SimLab 3D, thẻ hướng dẫn bài Chuyển động ném xiên nhắc lấy thước dây trước khi bắn và nói rõ góc nào bắn xa nhất ở trạm.

**Sửa lỗi**

- SimLab 3D: bấm mở cửa rồi đi tới ngay không còn bị kẹt ở cửa; bước lùi khỏi tủ đồ được ngay; trò chơi không còn khựng lúc mặt trời lặn hoặc mọc.
- SimLab 3D: phân số có số thập phân viết đúng trên bảng, đề kiểm tra và phần giải thích bằng tiếng Việt; bảng công thức ở hành lang ghi đúng F = m·a.
- SimLab 3D: màn hình hướng dẫn trên tường, dòng nhắc phím và bảng kết quả dễ đọc hơn; bài Định luật Ôm và Suất điện động chỉnh kim đồng hồ về 0 trước khi cắm.
- SimLab 3D: kết quả, bảng so sánh và đồ thị bằng tiếng Việt dùng dấu phẩy thập phân; đổi quả nặng sau khi đo xong thì lò xo về đúng vị trí ngay; nhân vật chọn lần trước được nhớ.
- Tên bài trong thư viện không còn bị số bài đè lên khi mở khung trò chuyện hoặc dùng cỡ chữ lớn.
- Lời giải viết đúng bình phương của số rất nhỏ và số âm, và hiện đúng chỉ số dưới như trong sách.
- Bài Chuyển động tròn đều và Định luật Kepler vẽ đúng vệt chuyển động ở mọi tốc độ.
- Bài Đột biến điểm giải thích đúng thay đổi của chuỗi protein, kể cả khi thêm hoặc mất trọn bộ ba.
- Lập công thức phân tử: các phần trăm không khớp với công thức nào thì bài báo lại, thay vì đưa ra một công thức sai.
- Ròng rọc và Điện trường không còn đứng yên vì một thông số đang ẩn; xe ben, diều và vài bài khác báo khi góc hoặc lực nhập vào không có nghĩa.
- Thẻ Khoa học của Con lắc, Lò xo và vài bài khác chỉ ghi đã đối chiếu khi thật sự có phép đối chiếu.
- Mở lại một bài trong Lịch sử ngay sau khi đổi thông số thì giữ đúng giá trị vừa đổi.
- AI Teacher hiện và đọc đúng các công thức có số mũ.
- Khung trò chuyện giữ câu đang gõ dở khi đóng hoặc phóng to, và nút đóng luôn bấm được ở cỡ chữ lớn; trang chủ của Virtual Lab cho biết AI đang đọc đề và có nút hủy.
- Phân tử 3D: liên kết đôi và ba của CO₂, C₂H₂, HCN hiện rõ từ góc nhìn đầu tiên, mũi tên phân cực không còn chìm trong nguyên tử; BF₃ và HF ghi đúng là liên kết cộng hóa trị.
- DNA → mRNA → Protein: chuỗi polypeptide được giải phóng không còn chìm sau thanh thời gian.

**Bảo mật**

- Bộ lọc an toàn của AI Teacher và khung trò chuyện nhận ra thêm nhiều cách viết của câu cầu cứu, yêu cầu nguy hiểm và số điện thoại.

**Vấn đề đã biết**

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

**Điểm nổi bật trong app**

- SimLab 3D: đi qua cửa không bị kẹt; phân số và bảng hướng dẫn hiện đúng.
- Tên bài trong thư viện dễ đọc khi mở khung trò chuyện.
- Lời giải viết đúng bình phương và chỉ số dưới.
- Đột biến điểm, Lập công thức phân tử và nhiều Thẻ Khoa học chính xác hơn.
- AI Teacher hiện và đọc đúng công thức có số mũ.

**Bằng chứng**

- Bản trước: tag v0.13.1 → 7ee97cf5; nhánh fix/0132 tách từ đó
- firstCommit: e840a45d 2026-12-29T08:31:20+07:00, lastCommit: 3cddfee1 2026-12-29T17:10:50+07:00 (git log --no-merges 7ee97cf5..HEAD, trước commit ghi chú này)
- Phần lõi không đổi: git diff --stat v0.13.1 HEAD -- src-tauri không có dòng nào
- Nguồn các lỗi: thử tay bản 0.13.1 đã cài; Codex soát lại PR #499 và PR #501 sáng 29/12/2026 rồi soát nhánh fix/0132; thử phá bản 0.13.1 trên RTX 5060
- Kẹt ở cửa và đứng hình lúc mặt trời lặn: game/src/physics/stuck.test.ts, game/src/platform/render/city/CityView.test.ts
- merged: PR cuối của bản này là #511, commit 11b5415a 2026-12-30T05:23:36+07:00
- released: bước "softprops/action-gh-release" của lượt Release 52657163264 (công bố GitHub Release) xong lúc 2026-12-30T02:08:41Z (gh run view --json jobs); giờ published\_at của GitHub Release chưa đọc được; tag v0.13.2 → 11b5415a (git rev-parse)
- lastCommit sau PR #511: 78f7e8f0 (git log --no-merges v0.13.1..v0.13.2)

### 0.13.1 (Đã phát hành)

Bản 0.13.1 có hình 3D dựng lại của 18 bài Vật lí và sửa những chỗ dễ gặp trong vài phút đầu: hình 3D hầu như không còn biến mất khi kéo thanh trượt, cột thông số không nhảy, SimLab 3D không báo nhầm bộ nhớ đầy; ứng dụng cũng nhẹ hơn.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 29/12/2026 lúc 07:24 giờ Việt Nam (00:24 UTC) từ main @ 7ee97cf5 (lượt Release 52411414217, người dùng tự chạy). Bản sửa của phần web kèm hình 3D dựng lại của 18 bài Vật lí, chuẩn bị sau khi thử bản 0.13.0 đã cài. Phần lõi (src-tauri) không đổi, nên chỉ phần web lên 0.13.1 và người đang dùng 0.13.0 cập nhật được ngay trong ứng dụng. Người dùng đã cài bản này sáng 29/12/2026.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | Chưa xác minh được | — |
| Commit đầu tiên | 24/12/2026 21:05 | `2026-12-24T21:05:00+07:00` |
| Commit cuối cùng | 29/12/2026 00:17 | `2026-12-29T00:17:10+07:00` |
| Gộp vào nhánh (merge) | 29/12/2026 01:16 | `2026-12-28T18:16:38Z` |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | 29/12/2026 07:24 | `2026-12-29T00:24:31Z` |
| Tạo tag | Chưa xác minh được | — |

**Cải tiến**

- 18 bài Vật lí có hình 3D dựng lại, giống dụng cụ thật hơn: con lắc, sóng, tụ điện, dòng điện, nam châm, chất khí, hạt nhân… Bấm 3D ở góc hình để xem; số liệu vẫn do bộ máy tính của bài đưa ra.
- Bài Lò xo (định luật Hooke) nay hỏi về độ dãn của lò xo, đúng nội dung của bài, thay vì hỏi chu kì dao động.
- Trong SimLab 3D trên máy tính, bảng điều khiển để các phím lên trước, kí hiệu tay ở sau (khi chơi bằng tay thì ngược lại); phần kí hiệu tay có chỗ rộng hơn nên dễ đọc hơn.

**Sửa lỗi**

- Hình 2D của bài Điện thế vẽ đúng dấu của bản cực và chiều điện trường khi U âm.
- Kéo thanh trượt trong bài 3D thì hình cũ ở lại tới khi có hình mới, nên sân khấu hầu như không còn trống.
- Lần đầu đổi một thông số, các thanh trượt đứng yên, không còn chạy khỏi con trỏ.
- Mở SimLab 3D không còn hiện nhầm thông báo "Bộ nhớ đang cao".
- Lần đầu vào SimLab 3D, trò chơi không còn đứng vài giây khi nhìn về phía gương.
- Danh mục của SimLab 3D đếm đúng 37 thí nghiệm, nên có thể hoàn thành đủ.
- Giọng đọc của AI Teacher đọc đúng số mũ có dấu phẩy.

**Hiệu năng**

- Bài Phiêu bạt di truyền, thử thách Cộng hưởng, đồ thị, khung trò chuyện và phòng Động học của SimLab 3D chạy nhẹ hơn; kết quả tính không đổi.

**Thay đổi**

- Mọi Thẻ Khoa học chưa có giáo viên duyệt, kể cả các bài Vật lí, nay đều ghi "Đang chờ giáo viên duyệt".

**Vấn đề đã biết**

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

**Điểm nổi bật trong app**

- 18 bài Vật lí có hình 3D mới, giống dụng cụ thật hơn.
- Kéo thanh trượt trong bài 3D: hình hầu như không còn biến mất, các thanh đứng yên.
- SimLab 3D không báo nhầm bộ nhớ; bảng điều khiển dễ đọc hơn.
- Bài Lò xo (định luật Hooke) có câu hỏi và thử thách mới về độ dãn của lò xo.
- Đồ thị, trò chuyện và nhiều bài chạy nhẹ hơn.

**Bằng chứng**

- Bản trước: tag v0.13.0 → b3b92ad5; devStart để trống vì nhánh tối ưu (PR #501) có commit sớm hơn bản phát hành đó
- firstCommit: 86eebf20 2026-12-24T21:05:00+07:00 (nhánh hình 3D), lastCommit: 204352bd 2026-12-29T00:17:10+07:00 (git log --no-merges v0.13.0..HEAD, trước commit ghi chú này)
- Phần lõi không đổi: git diff --stat v0.13.0 HEAD -- src-tauri không có dòng nào
- Tối ưu: PR #501, số đo ở docs/PERFORMANCE.md
- Hình 3D Vật lí: PR #502; ảnh trước và sau chụp trên RTX 5060, cả giao diện tối, tiếng Anh, mức Thấp và Cao
- Các lỗi gặp khi thử 0.13.0: bảng kéo thanh trượt (src/app/sim/ParamsPanel.tsx), thông báo bộ nhớ (src/perf/memory.ts), danh mục thí nghiệm (game/src/platform/ui/ExperimentCatalog.ts)
- merged: PR #502 mergedAt 2026-12-28T18:16:38Z, commit 36dfcbd0 (gh pr view 502); PR này chứa trọn PR #503
- released: GitHub Release v0.13.1 published\_at 2026-12-29T00:24:31Z, tag v0.13.1 → 7ee97cf5, không phải bản nháp hay bản thử; web-bundle.zip 106946976 byte; web-update.json: webVersion 0.13.1, minNative 0.13.0, minRequired 0.12.0, chữ ký v1 và v2 đúng với khóa công khai (kiểm sáng 29/12/2026)

### 0.13.0 (Đã phát hành)

Bản 0.13.0 cho máy tính: 21 mô phỏng Vật lí mới lấy từ đời thật, thêm các bài tự chuyển động trên thanh thời gian, điều khiển bằng tay trước camera, SimLab 3D tập trung vào khu Vật lí làm lại, ứng dụng nhẹ hơn, và hàng trăm chỗ sai hoặc khó đọc trong các bài đã được sửa.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 28/12/2026 lúc 09:52 giờ Việt Nam (02:52 UTC) từ main @ b3b92ad5 (lượt Release 52209146112, người dùng tự chạy). Bản máy tính, chuẩn bị theo yêu cầu của người dùng ngày 24/12/2026 ("Hoàn thiện toàn bộ và đóng góp bản chính thức"): PR #498 và đợt sửa lỗi trước ngày nộp (PR #499). Phần lõi đổi (src-tauri/src), nên phần web và phần lõi cùng lên 0.13.0; web-update.json ghi minNative 0.13.0, nên người dùng cần tải bộ cài mới. Bản Android và Microsoft Store không thuộc bản này (người dùng 24/12/2026: hoàn thiện bản máy tính trước). Các bài Hóa học và Sinh học tự chuyển động (chặng 4–6 của #495) và phần còn lại của #477 chưa có trong bản này.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | Chưa xác minh được | — |
| Commit đầu tiên | 10/12/2026 19:40 | `2026-12-10T19:40:29+07:00` |
| Commit cuối cùng | 24/12/2026 16:40 | `2026-12-24T16:40:48+07:00` |
| Gộp vào nhánh (merge) | 28/12/2026 09:18 | `2026-12-28T02:18:27Z` |
| Dựng bộ cài (GitHub Actions) | 28/12/2026 09:51 | `2026-12-28T02:51:40Z` |
| Phát hành (GitHub Release) | 28/12/2026 09:52 | `2026-12-28T02:52:17Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Vật lí 10 có thêm 21 mô phỏng, xếp thành hàng ngay trên hình của bài: robot đi rồi quay lại, robot xuất phát sau, hai lực kế, xe đẩy sau khi buông tay, tời kéo xe chở hàng, thùng hàng trên xe ben, đẩy túi đậu vào vạch, bệ phóng xe đồ chơi, đo g bằng cổng quang, thước rơi đo phản xạ, vật rơi qua vạch, hai vật rơi, drone thả hàng, bi lăn khỏi mép bàn, ném tạ, ném bóng rổ có và không có sức cản, bóng nổi lên trong nước, diều, kéo hàng lên dốc bằng tời và hai xe trên đệm khí.
- Nhiều bài tự chuyển động trên cùng một thanh thời gian có nút chạy, dừng, tua và chọn tốc độ: phóng xạ, phản ứng hạt nhân, cảm ứng điện từ, lực từ, sóng điện từ, chuỗi Fourier, khí lí tưởng, nhiệt và sự chuyển thể, vi sinh vật. Phần lớn các bài này tự chạy khi mở ra; nếu bạn chọn giảm chuyển động thì bài mở ra đứng yên.
- Điều khiển bằng tay trước camera (Windows): nắm tay lại để cầm và kéo vật trong các bài Vật lí có vật kéo được, dùng được cả hai tay; SimLab 3D cũng đi lại được bằng cử chỉ. Camera chỉ bật khi bạn bấm nút; hình ảnh được đọc ngay trên máy, không gửi đi và không lưu lại.
- Khi mô phỏng chạy xong, SimLab hiện kết quả trong một dòng, kèm nút "Vì sao?" để xem lời giải thích.
- Bài tập tự làm trong phần Thử thách của 29 bài Vật lí: gõ đáp số, SimLab tự chấm bằng chính phép tính của bài, không cần AI.

**Cải tiến**

- Hình 3D của các bài chuyển động đặt trong nơi chốn thật (sân cỏ, sân bóng rổ, xưởng) bằng ảnh chụp 360°, với vật dụng giống thật và bóng đổ mềm.
- SimLab 3D: khu Vật lí chia thành mười phòng theo mảng kiến thức, mỗi thí nghiệm một bàn để bạn tự lắp dụng cụ; phòng Động học có hình ảnh mới và biển tên kệ đọc được từ cửa.
- Khi một phần của bài gặp lỗi, chỉ phần đó báo lỗi và có nút "Thử lại"; phần còn lại của SimLab vẫn dùng bình thường.

**Sửa lỗi**

- Đã kiểm lại cả 163 chủ đề của ba môn và sửa hàng trăm chỗ: nhãn đè nhau hoặc bị cắt, hình tràn khung, đồ thị thiếu đơn vị, câu chữ và số liệu hiển thị chưa đúng, nút bấm không phản hồi.
- Dừng, tua lại rồi chạy tiếp một bài Vật lí không còn làm hình và số lệch nhau.
- Các bản 0.12 không tự cài được bản web mới vì gói cập nhật lớn hơn giới hạn của ứng dụng. Từ bản này, cập nhật trong ứng dụng dùng lại được; riêng lần này bạn cần tải bộ cài mới.
- Mở SimLab lần thứ hai giờ đưa cửa sổ đang mở lên trước, thay vì mở thêm một bản rồi hai bản ghi đè tiến độ học của nhau.
- Đáp số và lời giải đúng hơn: con lắc có lực cản không còn hiện chu kì và tốc độ cực đại của con lắc không có lực cản, bài liên kết gene kiểm định số liệu trước khi kết luận, đột biến gene chỉ tô những bộ ba thật sự đổi, công thức phân tử tính được từ phần trăm đã làm tròn.
- Trong ô nhập số đếm, 1.200 được hiểu là một nghìn hai trăm; lưu tệp không còn làm hỏng tệp cũ khi đĩa đầy hoặc mất quyền ghi.
- SimLab 3D: phòng chơi chung hiện đúng số dụng cụ còn trên kệ khi bạn khác lấy đi; đặt lại một bàn thí nghiệm không còn làm một dụng cụ nằm ở hai chỗ.
- Bảng và khung trò chuyện của AI Teacher giữ đủ dấu nhân, vẽ đúng công thức, bảng và đoạn mã.

**Bảo mật**

- Tăng cường quyền riêng tư: giọng đọc "Tự động" ưu tiên giọng đọc ngay trên máy; camera chụp đề tự tắt khi cửa sổ bị ẩn hoặc thu nhỏ; khi chưa có AI nào sẵn sàng trả lời thì câu hỏi không được gửi đi tra cứu. Cập nhật một thư viện có cảnh báo bảo mật.
- Nhận ra nhiều cách nói hơn khi bạn gặp khủng hoảng, cả khi gõ không dấu, và hiện ngay số điện thoại hỗ trợ; lời nhắn đó không gửi tới AI. Phần nói về dữ liệu gửi đi trong Cài đặt đã viết lại cho đúng với những gì ứng dụng thật sự gửi.

**Hiệu năng**

- Nhẹ hơn: phần lớn bài 3D mở ra đứng hình ngắn hơn nhiều, SimLab ngừng vẽ khi cửa sổ thu nhỏ, Cài đặt và khung trò chuyện chỉ tải khi bạn mở, hình vẽ không quá 60 khung mỗi giây.
- Gemma tự rời bộ nhớ card đồ họa sau 5 phút không dùng (đổi được trong Cài đặt).

**Thay đổi**

- SimLab 3D hiện chỉ mở khu Vật lí. Phòng Hóa học và Sinh học tạm đóng; những gì bạn đã làm ở đó vẫn được giữ trong tệp lưu.
- Dừng hoặc xóa Qwen không còn cần bước xác nhận 18 tuổi; trả lời "chưa đủ 18" thì Qwen tự dừng.

**Vấn đề đã biết**

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

**Điểm nổi bật trong app**

- 21 mô phỏng Vật lí 10 mới từ đời thật: ném bóng rổ, ném tạ, drone thả hàng, thước rơi, diều…
- Thêm nhiều bài tự chuyển động, với thanh thời gian để chạy, dừng và tua.
- Dùng bàn tay trước camera để cầm vật trong bài Vật lí và đi lại trong SimLab 3D.
- Đã kiểm lại cả 163 chủ đề và sửa hàng trăm chỗ sai hoặc khó đọc.
- Nhẹ hơn: phần lớn bài 3D mở nhanh và mượt hơn, thu nhỏ cửa sổ thì ngừng vẽ.

**Bằng chứng**

- Bản trước: tag v0.12.5 → f97e5f14 (git ls-remote); devStart để trống vì vài nhánh của bản này có commit sớm hơn bản phát hành đó
- firstCommit: 2f0c32f0 2026-12-10T19:40:29+07:00, lastCommit: 5c4cbf32 2026-12-24T16:40:48+07:00 (git log --no-merges v0.12.5..HEAD, trước commit nâng số)
- Thay đổi phần lõi: git diff --stat v0.12.5 HEAD -- src-tauri: src/ai/builtin/mod.rs, src/lib.rs, src/rooms/hub.rs, src/rooms/protocol.rs, Cargo.lock (tao 0.37.1 → 0.37.2, RUSTSEC-2026-0717)
- Mô phỏng mới: 21 mục của SUB\_SIMS trong src/physics/registry.ts; thanh thời gian chung: các tệp clock.ts dùng storeClock
- Kiểm lại toàn bộ: 163 chủ đề, #495 và docs/DATA\_REVIEW.md mục AUD-\*
- merged: PR #498 mergedAt 2026-12-25T01:40:24Z, commit 1a15c35b (gh pr view 498)
- merged: PR cuối của bản này là #499, commit b3b92ad5 2026-12-28T09:18:27+07:00 (git log --first-parent 1a15c35b..v0.13.0)
- built: lượt Release 52209146112 (workflow\_dispatch, main, b3b92ad5), job "Tests before packaging" đạt 02:35:43Z, job "Build Windows installers" xong 2026-12-28T02:51:40Z (gh run view)
- released: GitHub Release v0.13.0 published\_at 2026-12-28T02:52:17Z, tag v0.13.0 → b3b92ad5, không phải bản nháp hay bản thử; tệp: SimLab\_0.13.0\_x64-setup.exe, SimLab\_0.13.0\_x64\_en-US.msi, SHA256SUMS.txt, web-bundle.zip (108478740 byte), web-update.json (minNative 0.13.0, minRequired 0.12.0) (gh api repos/…/releases/tags/v0.13.0)

### 0.12.5 (Đã phát hành)

Bản 0.12.5: trên điện thoại Android, menu Tệp lưu và mở được tệp, các nút AI nói rõ là chưa có trên điện thoại, bài học đang dừng đỡ tốn pin và APK nhẹ hơn; hộp "Tôi hiểu đề như sau" cho thấy từng bước SimLab xử lý một đề bài.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 11/12/2026 lúc 21:30 giờ Việt Nam (14:30 UTC) từ main @ f97e5f14 (lượt Release 48799181451). Phần lõi đổi (tauri-plugin-fs chỉ cho Android, serde 1.0.230), nên phần web và phần lõi cùng lên 0.12.5; web-update.json ghi minNative 0.12.5, nên ứng dụng cũ hơn cài từ GitHub được báo cần tải bộ cài mới. Bản Android: APK arm64 0.12.5 (versionCode 12005) dựng từ nhánh release/0.12.5, ký bằng khóa của người dùng, để tải lên APKPure theo yêu cầu của người dùng ngày 10/12/2026 ("cố gắng đóng gói nhanh nhất có thể rồi up lên apkpure"). Đợt 2 của #402 (SimLab 3D trên điện thoại, thao tác chạm) không có trong bản này.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 08/12/2026 19:51 | `2026-12-08T12:51:29Z` |
| Commit đầu tiên | 08/12/2026 19:54 | `2026-12-08T19:54:31+07:00` |
| Commit cuối cùng | 10/12/2026 17:44 | `2026-12-10T17:44:35+07:00` |
| Gộp vào nhánh (merge) | 11/12/2026 20:14 | `2026-12-11T13:14:05Z` |
| Dựng bộ cài (GitHub Actions) | 11/12/2026 21:30 | `2026-12-11T14:30:22Z` |
| Phát hành (GitHub Release) | 11/12/2026 21:30 | `2026-12-11T14:30:45Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Hộp "Tôi hiểu đề như sau" có thêm phần "Cách SimLab xử lý đề này": các bước từ đọc đề đến chạy mô phỏng, mỗi bước ghi ai làm (AI, SimLab hay bạn) và đang ở trạng thái nào. AI chỉ đọc đề; mọi con số do SimLab tính. Ở chế độ Cơ bản phần này gập lại.

**Cải tiến**

- Tệp → Thông tin máy (chế độ Nâng cao) cho biết thêm về màn hình và trình duyệt của máy, để đo SimLab trên điện thoại; các bài 3D cũng báo số khung hình mỗi giây khi hình đang chuyển động.

**Sửa lỗi**

- Trên điện thoại Android, menu Tệp chạy được: lưu và mở tệp .stemsim, xuất ảnh PNG và CSV, lưu báo cáo của Science Studio, xuất và nhập bài soạn, thêm tệp vào thư viện kiến thức. Thông báo ghi tên tệp.

**Hiệu năng**

- Bài học đang dừng không vẽ lại liên tục nữa: hình chỉ vẽ lại khi có gì thay đổi (đổi thông số, bấm Bước, đổi giao diện…), nên máy đỡ tốn pin. Mở SimLab 3D thì bài đang chạy tự dừng.
- APK cho điện thoại nhẹ hơn: không còn video giới thiệu SimLab 3D (nút xem video ẩn trên điện thoại) và không còn phần chạy AI trên máy. Bộ cài máy tính bỏ một tệp trùng.

**Thay đổi**

- Trên điện thoại Android, AI Teacher, Kết nối AI, Gemma và giọng đọc trên máy hiện rõ "chưa có trên điện thoại" thay vì báo lỗi; "Tự dựng cảnh" là nút chính của ô đề bài. Các mô phỏng vẫn dùng đầy đủ.
- Trên điện thoại Android, "Cập nhật" và "Lịch sử phiên bản" mở trang SimLab trên APKPure.

**Điểm nổi bật trong app**

- Điện thoại: menu Tệp lưu, mở và xuất tệp được trên Android.
- Điện thoại: các nút AI nói rõ "chưa có trên điện thoại" thay vì báo lỗi.
- Bài học đang dừng không vẽ lại liên tục nữa, máy đỡ tốn pin.
- APK nhẹ hơn: bỏ video giới thiệu SimLab 3D và phần chạy AI trên máy.
- Hộp "Tôi hiểu đề như sau" cho thấy từng bước SimLab xử lý đề, và ai làm bước đó.

**Bằng chứng**

- devStart: GitHub Release v0.12.4 published\_at 2026-12-08T12:51:29Z (mục 0.12.4)
- firstCommit: ea8e2dfe 2026-12-08T19:54:31+07:00, lastCommit: 35c0f843 2026-12-10T17:44:35+07:00 (git log --no-merges v0.12.4..origin/main)
- merged: #414 2026-12-10T12:12:37Z, PR cuối gộp vào main trước nhánh release/0.12.5 (gh pr list --state merged)
- PR gộp vào main sau v0.12.4 (git log --first-parent v0.12.4..da4593c1): #401, #408, #411 (đoàn tàu đợt 1 của #402: #403, #404, #405, #406, #407, #409, #410), #415, #414
- PR gộp thêm trước khi phát hành (git log --first-parent da4593c1..v0.12.5): #421 (nâng số), #416, #417, #418; merged ở trên là #418, chính là đích của tag
- built: lượt Release 48799181451 (workflow\_dispatch, main, f97e5f14), job "Build Windows installers" xong 2026-12-11T14:30:22Z (gh run view)
- released: GitHub Release v0.12.5 published\_at 2026-12-11T14:30:45Z, tag v0.12.5 → f97e5f14; tệp: SimLab\_0.12.5\_x64-setup.exe, SimLab\_0.12.5\_x64\_en-US.msi, SHA256SUMS.txt, web-bundle.zip (80443988 byte), web-update.json (minNative 0.12.5, minRequired 0.12.0) (gh api repos/…/releases/tags/v0.12.5)

### 0.12.4 (Đã phát hành)

Bản 0.12.4: SimLab và trò chơi SimLab 3D gọn hơn trên màn hình thấp (như điện thoại xoay ngang) và trong cửa sổ hẹp, SimLab 3D mặc định giới hạn 60 khung hình mỗi giây, chữ tiếng Việt trong trò chơi đặt dấu giống ứng dụng, kèm một bản vá bảo mật.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 08/12/2026 lúc 19:51 giờ Việt Nam (12:51 UTC) từ main @ b245036d (lượt Release 48059996339, chạy với publish = true theo yêu cầu của người dùng ngày 08/12/2026: "Tiếp tục cho đến khi hoàn thành toàn bộ không có lỗi và phát hành chính thức"). PR nâng số #400 gộp nhánh release/0.12.4 (nâng số, ghi chú, và phần cuối của #394, #395, #397), nên cả ba PR được GitHub ghi đã gộp. Phần lõi đổi (serde\_json 1.0.154 → 1.0.157 trong Cargo.lock, #396), nên phần web và phần lõi cùng lên 0.12.4; web-update.json ghi minNative 0.12.4, nên ứng dụng 0.12.3 cài từ GitHub được báo cần tải bộ cài mới. Bản Android: APK arm64 0.12.4 (versionCode 12004) đã dựng từ b245036d và ký bằng khóa của người dùng, chờ người dùng tải lên APKPure; chưa phát hành ở đâu khi viết dòng này. Microsoft Store không thuộc bản này.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 03/12/2026 15:41 | `2026-12-03T08:41:17Z` |
| Commit đầu tiên | 03/12/2026 15:47 | `2026-12-03T15:47:28+07:00` |
| Commit cuối cùng | 08/12/2026 17:57 | `2026-12-08T17:57:49+07:00` |
| Gộp vào nhánh (merge) | 08/12/2026 19:16 | `2026-12-08T12:16:04Z` |
| Dựng bộ cài (GitHub Actions) | 08/12/2026 19:51 | `2026-12-08T12:51:02Z` |
| Phát hành (GitHub Release) | 08/12/2026 19:51 | `2026-12-08T12:51:29Z` |
| Tạo tag | Chưa xác minh được | — |

**Cải tiến**

- Màn hình thấp (cao không quá 520 px, rộng dưới 1100 px, như điện thoại xoay ngang): ngăn Thư viện rộng hơn, phần đầu xếp gọn để danh sách bài hiện ra ngay; thanh thời gian gọn lại; nút chuyển 3D / 2D chuyển xuống góc dưới sân khấu nên không bị chữ che; ở các bài Sinh học 3D, các nút giai đoạn không còn tràn lên thanh phát; ở bài chuẩn độ, phần số đo (pH, thanh trượt thể tích) nằm cạnh bình thay vì bị đẩy xuống khuất.
- Cửa sổ hẹp (dưới 800 px, hoặc dưới 960 px trên máy có màn hình cảm ứng): Tìm nhanh, Hoàn tác, Làm lại, Đổi giao diện sáng / tối và Chế độ trình chiếu chuyển từ thanh trên cùng vào menu "Tệp", nên nút "Tệp" và "Cài đặt" không còn bị đẩy ra ngoài màn hình khi đang mở một bài học.
- Màn hình thấp như điện thoại xoay ngang (rộng dưới 1100 px): khung trò chuyện mở cạnh bài học hẹp lại để mô phỏng vẫn có chỗ, ô nhập câu hỏi và các nút nằm trên một hàng khi đủ chỗ; trang AI Teacher đặt quả cầu bên cạnh khung trò chuyện (và bảng, khi mở bảng), cả trang cuộn được và các nút yêu cầu nhanh ("Giải thích lại", "Chậm hơn"…) nằm trên một hàng cuộn ngang.
- Khi điều khiển bằng ngón tay (điện thoại, máy tính bảng), lời hướng dẫn của bảy mô hình 3D (sáu bài Sinh học và bài Alkane, alkene, alkyne, arene) nói "chụm hai ngón để phóng to" thay cho "cuộn để phóng to". Trên màn hình cảm ứng, các ô nhập số cao ít nhất 40 px để dễ chạm.
- SimLab 3D trên màn hình thấp (cao không quá 520 px, như điện thoại xoay ngang): menu chính đặt tên trò chơi ở góc trên bên trái và xếp các nút thành hai cột, nút "Về SimLab" không còn bị đẩy ra ngoài màn hình; các trang của menu gọn hơn; khi chơi, bảng nhiệm vụ hẹp hơn, trên điện thoại và máy tính bảng thì nằm gọn phía trên thanh vật phẩm; trên điện thoại, chữ trên các nút chạm hiện đủ, không còn bị cắt.

**Sửa lỗi**

- SimLab 3D trên màn hình thấp (như điện thoại xoay ngang): các hộp hỏi trước khi bật đồ họa Cao hoặc Ultra cuộn được bên trong và luôn giữ các nút chọn ở đáy hộp, nên người chơi bằng cảm ứng (không có phím Esc) không còn bị kẹt ở hộp này.

**Bảo mật**

- Cập nhật một thư viện của phần lõi để vá hai lỗi bảo mật mới được công bố.

**Thay đổi**

- SimLab 3D mặc định giới hạn 60 khung hình mỗi giây (trước đây mặc định không giới hạn, chạy theo tần số quét của màn hình), để máy đỡ nóng trên màn hình 90–120 Hz. Mức đã tự chọn trước đó được giữ nguyên; đổi trong Cài đặt → Đồ họa → Giới hạn FPS của trò chơi. Thí nghiệm và kết quả không phụ thuộc vào mức này.
- Chữ tiếng Việt trong SimLab 3D đặt dấu như phần còn lại của ứng dụng: "đồ họa", "xóa", "hủy", "oxi hóa"… Chỉ đổi vị trí dấu, nội dung giữ nguyên.

**Điểm nổi bật trong app**

- Cửa sổ hẹp và điện thoại xoay ngang: SimLab gọn hơn, nút Tệp và Cài đặt không còn bị đẩy ra ngoài.
- Khung trò chuyện và trang AI Teacher gọn hơn trên điện thoại xoay ngang.
- SimLab 3D: menu, các trang của menu và bảng nhiệm vụ gọn hơn trên màn hình thấp.
- SimLab 3D mặc định giới hạn 60 khung hình mỗi giây; đổi được trong Cài đặt của trò chơi.
- Vá lỗi bảo mật trong một thư viện của phần lõi.

**Bằng chứng**

- devStart: GitHub Release v0.12.3 published\_at 2026-12-03T08:41:17Z, target 37e62396 (gh api repos/…/releases/tags/v0.12.3)
- firstCommit: 9c4f4f64 2026-12-03T15:47:28+07:00 (#388), commit sớm nhất theo giờ commit trong git log --no-merges v0.12.3..v0.12.4
- lastCommit: 19c381f7 2026-12-08T17:57:49+07:00 (#394, kiểm thử của trò chơi), commit mới nhất theo giờ commit trong git log --no-merges v0.12.3..v0.12.4 ngoài hai commit phát hành của #400: a7ade0f3 (nâng số, 2026-12-08T18:23:50+07:00) và 92eeeee1 (ghi chú, 2026-12-08T18:43:26+07:00)
- PR gộp vào main sau v0.12.3 (git log --first-parent v0.12.3..v0.12.4, gh pr view): #388 (2026-12-03T09:20:06Z), #389 (2026-12-03T15:19:49Z), #396 (2026-12-08T10:43:09Z), #398 (2026-12-08T11:16:02Z, đoàn tàu gộp #396, #394, #397, #395 và d82ab0d1), #400 (2026-12-08T12:16:04Z, nâng số và ghi chú; gộp thêm phần cuối của #394 (19c381f7), #395 (04ba48db), #397 (793855f3), nên gh pr view 394, 395, 397 ghi MERGED)
- #387 (bản nộp Store 9) gộp 37e62396, chính là đích của tag v0.12.3, nên thuộc 0.12.3 (đã ghi ở mục 0.12.3), không thuộc bản này
- Chỉ tài liệu: #388 (ghi 0.12.3 đã phát hành). Chỉ kiểm thử: #389 (playwright.config.ts, tests/e2e/nav.ts, studio.spec.ts, studio-biology.spec.ts, post198-ui.spec.ts, CLAUDE.md) (git show --stat)
- Thay đổi phần lõi: git diff --stat v0.12.3 v0.12.4 -- src-tauri: Cargo.lock (serde\_json 1.0.154 → 1.0.157, RUSTSEC-2026-0649 và RUSTSEC-2026-0650, #396; cùng dòng phiên bản của chính ứng dụng), Cargo.toml và tauri.conf.json (0.12.3 → 0.12.4, #400) và cấu hình Android trong gen/android (build.gradle.kts, AndroidManifest.xml, hai network\_security\_config.xml, #397); mã Rust không đổi
- minNative: scripts/release/web-bundle.mjs lấy minNative từ version trong tauri.conf.json; webupdate.rs evaluate() báo needs\_installer khi minNative mới hơn phần lõi đang chạy
- Ghi chú công khai đối chiếu với mô tả PR (gh pr view 394–398) và diff (git diff v0.12.3 c0318028): FileMenu.tsx và layout.css (@media (max-width: 959px) and (any-pointer: coarse), (max-width: 799px); khối (orientation: landscape) and (max-height: 520px) cho cửa sổ compact dưới 1100 px), chat.css, teacher.css, bio.css (thanh m3d của bảy bài Sinh học 3D), chem.css (chuẩn độ), src/ui/pointer.ts (pointerHint ở 7 khung nhìn 3D), src/ui/ui.css, game/src/persistence/settings.ts (DEFAULT\_FRAME\_CAP 60), game/docs/game-core.md, game/src/platform/ui/\*.css và settings.ts (hộp hỏi trước khi bật Cao hoặc Ultra), game/src/content/\*\*
- Chữ trò chơi (#395): bỏ dấu thanh ở bản trước và sau rồi so sánh, 7 tệp đổi (game/src/content/\*\*, data/game\_guide.json) chỉ khác vị trí dấu
- merged: #400 (PR nâng số) gộp b245036d 2026-12-08T12:16:04Z (gh pr view 400)
- built: lượt Release 48059996339 (workflow\_dispatch, main, b245036d, publish = true), job "Tests before packaging" đạt 12:28:36Z → 12:36:12Z, job "Build Windows installers" xong 2026-12-08T12:51:02Z (gh run view)
- released: GitHub Release v0.12.4 published\_at 2026-12-08T12:51:29Z, target b245036d, không phải bản nháp hay bản thử (gh api repos/…/releases/tags/v0.12.4); tệp: SimLab\_0.12.4\_x64-setup.exe, SimLab\_0.12.4\_x64\_en-US.msi, SHA256SUMS.txt, web-bundle.zip, web-update.json; tag v0.12.4 → b245036d (git ls-remote)
- web-update.json của v0.12.4: webVersion 0.12.4, minNative 0.12.4, minRequired 0.12.0, edition main, size khớp web-bundle.zip (89294478 byte)

### 0.12.3 (Đã phát hành)

Bản 0.12.3: giao diện gọn cho cửa sổ nhỏ, nhãn 2D và 3D trong Thư viện, ma sát trong hai bài cơ học, mô hình 3D rõ hơn ở cả ba môn và nút "Về SimLab" trong SimLab 3D.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 03/12/2026 lúc 15:41 giờ Việt Nam (08:41 UTC) từ main @ 37e62396 (lượt Release 47066080695, người dùng chạy với publish = true). Người dùng yêu cầu ngày 03/12/2026: "kiểm tra lại toàn bộ rồi up bản mới lên ms store". Gói Microsoft Store 0.12.3.0 dựng từ lượt Release 47045189988 trên main @ ea4574a0 (bản nộp 9, docs/STORE.md), đang chờ Store duyệt khi viết dòng này. Phần lõi đổi (rusqlite 0.41.1 → 0.43.0 trong #374; pin-project-lite 0.2.17 → 0.2.19 trong #378 vì bản cũ bị rút khỏi crates.io; kênh android trong channel.rs và ai/mod.rs của #367), nên phần web và phần lõi cùng lên 0.12.3; web-update.json sẽ ghi minNative 0.12.3. Phần Android (#367) mới chỉ được dựng thử trong CI, chưa phát hành.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 30/11/2026 14:13 | `2026-11-30T07:13:30Z` |
| Commit đầu tiên | 30/11/2026 14:29 | `2026-11-30T14:29:38+07:00` |
| Commit cuối cùng | 03/12/2026 09:08 | `2026-12-03T09:08:15+07:00` |
| Gộp vào nhánh (merge) | 03/12/2026 12:45 | `2026-12-03T05:45:09Z` |
| Dựng bộ cài (GitHub Actions) | 03/12/2026 15:40 | `2026-12-03T08:40:36Z` |
| Phát hành (GitHub Release) | 03/12/2026 15:41 | `2026-12-03T08:41:17Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Cửa sổ hẹp dưới 1100 px: sân khấu rộng hết màn hình; "Thư viện chủ đề" và "Thuộc tính và Thẻ Khoa học" mở thành ngăn kéo từ hai nút trên thanh trên cùng (Esc hoặc bấm ra ngoài để đóng).
- Thư viện ghi nhãn 2D hoặc 3D cho từng bài ở cả ba môn.
- Định luật III Newton: sau khi lò xo đẩy, hai xe chậm dần rồi dừng trên hai đoạn ray nhám (thông số mới "Hệ số ma sát lăn ở đoạn nhám"; đặt 0 thì ray nhẵn như trước). Lời giải có thêm quãng đường và thời gian mỗi xe đi tới khi dừng.
- Va chạm: hai vật trượt trên mặt bàn có ma sát, chậm dần rồi dừng (thông số mới "Hệ số ma sát trượt với mặt bàn"; đặt 0 thì mặt bàn nhẵn như trước). v₁, v₂ nay là vận tốc ngay trước va chạm.
- SimLab 3D: nút "Về SimLab" nằm trong menu chính của trò chơi; thanh phía trên trò chơi được bỏ để trò chơi có thêm chỗ.

**Cải tiến**

- Mô hình 3D rõ hơn ở cả ba môn: nhiều hình được căn khung chặt hơn, nhãn ít đè lên nhau hơn, dây, lò xo và đường sức dày và rõ hơn, ô tinh thể vừa khung, bào quan tô màu rõ hơn.
- Bài Cảm ứng điện từ 3D: cực N tô đỏ, cực S tô xanh, và chú thích dưới hình nói rõ đây là quy ước thường gặp ở nam châm thí nghiệm, không phải màu của điện tích.
- AI Teacher có biểu tượng mới: quả cầu chấm giống trang AI Teacher, thay cho mặt cười.

**Điểm nổi bật trong app**

- Cửa sổ nhỏ: Thư viện và Thuộc tính thành ngăn kéo, sân khấu rộng hết màn.
- Thư viện ghi rõ bài nào 2D, bài nào 3D.
- Định luật III Newton và Va chạm: vật chậm dần rồi dừng vì ma sát.
- Mô hình 3D rõ hơn ở cả ba môn.
- SimLab 3D: nút "Về SimLab" trong menu của trò chơi.

**Bằng chứng**

- devStart: GitHub Release v0.12.2 published\_at 2026-11-30T07:13:30Z (mục 0.12.2)
- firstCommit: 4aca791c 2026-11-30T14:29:38+07:00 (#367), commit đầu tạo sau khi v0.12.2 phát hành (27d41e6f, 9766c1b7, c1b6fe95, 18cea031, b3f75398 của #366 và 84ed2274 của #374 tạo trước, gộp sau)
- lastCommit: 38e83f62 2026-12-03T09:08:15+07:00 (#385), commit mới nhất theo giờ commit trong git log --no-merges v0.12.2..main; commit nâng số nằm trong PR này
- merged: #386 (PR nâng số) gộp ea4574a0 2026-12-03T05:45:09Z (gh pr view 386)
- built: lượt Release 47066080695 (workflow\_dispatch, main, 37e62396), job 'Build Windows installers' xong 2026-12-03T08:40:36Z (gh run view)
- released: job 'Publish GitHub Release' của lượt 47066080695 ghi 'Release ready at …/releases/tag/v0.12.3' lúc 2026-12-03T08:41:17Z và tải lên SimLab\_0.12.3\_x64-setup.exe, SimLab\_0.12.3\_x64\_en-US.msi, SHA256SUMS.txt, web-bundle.zip, web-update.json (gh run view --log); tag v0.12.3 → 37e62396 (git ls-remote). Giờ lấy từ log, chưa đối chiếu published\_at qua API
- Microsoft Store: bản nộp 9 (0.12.3.0) gửi duyệt 03/12/2026, Partner Center ghi 'Update in certification' (docs/STORE.md)
- PR gộp vào main sau v0.12.2 (git log --first-parent v0.12.2..main, gh pr view): #366 (2026-11-30T07:36:47Z), #368 (2026-12-01T12:29:47Z), #367 (2026-12-01T23:00:27Z), #370 (2026-12-01T23:37:35Z), #369 (2026-12-02T01:20:49Z), #374 (2026-12-02T04:14:48Z), #375 (2026-12-02T07:40:40Z), #377 (2026-12-02T10:00:58Z), #378 (2026-12-03T01:16:59Z), #384 (2026-12-03T02:20:29Z, gộp #379–#383), #385 (2026-12-03T02:53:44Z)
- Thay đổi phần lõi: git diff --stat v0.12.2 main -- src-tauri (ngoài gen/android): Cargo.lock, Cargo.toml (rusqlite 0.43.0), capabilities/android.json, src/ai/mod.rs, src/channel.rs, src/webupdate.rs, tauri.android.conf.json
- Mô hình 3D: issue #376, PR #379–#383 gộp chung qua #384, ba lỗi còn lại sửa trong #385

### 0.12.2 (Đã phát hành)

Bản 0.12.2: AI Teacher hiểu trò chơi SimLab 3D và chính ứng dụng SimLab, kèm một bản vá bảo mật.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 30/11/2026 lúc 14:13 giờ Việt Nam (07:13 UTC) từ main @ 65d16a80 (lượt Release 46368833525). AI Teacher hiểu trò chơi SimLab 3D và chính ứng dụng (#360, có phần do Antigravity viết, Máy A rà và sửa), bản vá bảo mật cho ba thư viện của phần lõi (#361 và curve25519-dalek trong PR nâng số #365) và việc kiểm tra trên máy (#362). Phần lõi đổi Cargo.lock (cookie 0.18.3, url 2.5.9), nên phần web và phần lõi cùng lên 0.12.2; web-update.json ghi minNative 0.12.2, nên ứng dụng 0.12.1 cài từ GitHub được báo cần tải bộ cài mới. Không bắt buộc cập nhật: minRequired giữ 0.12.0. Gói Microsoft Store SimLab\_0.12.2.0\_x64.msix: bản nộp 8 trong docs/STORE.md, gửi duyệt 01/12/2026, đã lên Store. Số 0.12.2 thuộc kế hoạch #364 (người dùng chọn "Phát hành bản mới", 30/11/2026).
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 21/11/2026 05:58 | `2026-11-20T22:58:28Z` |
| Commit đầu tiên | 21/11/2026 06:27 | `2026-11-21T06:27:43+07:00` |
| Commit cuối cùng | 28/11/2026 07:56 | `2026-11-28T07:56:59+07:00` |
| Gộp vào nhánh (merge) | 30/11/2026 13:40 | `2026-11-30T06:40:32Z` |
| Dựng bộ cài (GitHub Actions) | 30/11/2026 14:13 | `2026-11-30T07:13:05Z` |
| Phát hành (GitHub Release) | 30/11/2026 14:13 | `2026-11-30T07:13:30Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- AI Teacher trả lời câu hỏi về trò chơi SimLab 3D (các phòng, thí nghiệm, phím điều khiển, nhiệm vụ hướng dẫn, thầy Quang, chơi qua LAN) theo hướng dẫn lấy từ chính trò chơi.
- AI Teacher trả lời câu hỏi về chính SimLab: các màn hình, phím tắt, cài đặt và các chế độ AI.

**Bảo mật**

- Cập nhật ba thư viện của phần lõi để vá các lỗi bảo mật mới được công bố.

**Điểm nổi bật trong app**

- AI Teacher hiểu trò chơi SimLab 3D: hỏi về phòng, thí nghiệm, phím bấm.
- Hỏi AI Teacher về chính SimLab: màn hình, phím tắt, cài đặt.
- Vá lỗi bảo mật trong thư viện của phần lõi.

**Bằng chứng**

- devStart: GitHub Release v0.12.1 published\_at 2026-11-20T22:58:28Z, target 392681b1 (gh api repos/…/releases/tags/v0.12.1)
- firstCommit: a8c1924f 2026-11-21T06:27:43+07:00 (#356), commit đầu tạo sau khi v0.12.1 phát hành (cd604fd2 và d73d177f của #355 tạo lúc 00:06 và 05:35, trước khi phát hành, gộp sau)
- lastCommit: 8468084b 2026-11-28T07:56:59+07:00 (#362), commit mới nhất theo giờ commit trong git log --no-merges 392681b1..main
- merged: #365 (PR nâng số) gộp 65d16a80 2026-11-30T06:40:32Z (gh pr view 365)
- PR gộp sau v0.12.1: #355 (gộp 2026-11-20T23:07:34Z), #356 (2026-11-21T00:17:28Z), #361 (2026-11-28T01:17:02Z), #362 (2026-11-28T01:57:22Z), #360 (2026-11-28T02:58:46Z) (gh pr view)
- Thay đổi phần lõi: git diff --stat 392681b1 main -- src-tauri chỉ có src-tauri/Cargo.lock (cookie 0.18.2 → 0.18.3, url 2.5.8 → 2.5.9, form\_urlencoded 1.2.2 → 1.2.3; RUSTSEC-2026-0594, RUSTSEC-2026-0592)
- curve25519-dalek 5.0.0 → 5.1.0 (RUSTSEC-2026-0620, công bố sau khi mở PR nâng số; cargo update -p curve25519-dalek trong PR này, chỉ gói đó đổi)
- built: lượt Release 46368833525 (workflow\_dispatch, main, 65d16a80), job 'Build Windows installers' xong 2026-11-30T07:13:05Z
- released: GitHub Release v0.12.2 'SimLab 0.12.2', published\_at 2026-11-30T07:13:30Z, target 65d16a80; tệp: SimLab\_0.12.2\_x64-setup.exe, SimLab\_0.12.2\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt (gh api repos/…/releases/tags/v0.12.2)
- web-update.json: webVersion 0.12.2, minNative 0.12.2, minRequired 0.12.0, edition main (đọc từ bản phát hành v0.12.2)
- Microsoft Store: Partner Center (trang Overview, 03/12/2026) ghi 'In Microsoft Store', 'Congrats! Your product is now updated' và 'Store presence (Submission 8: Last modified on 12/02/2026)'

### 0.12.1 (Đã phát hành)

Bản 0.12.1 sửa các lỗi giao diện sau bản 0.12.0: menu SimLab 3D hiện đủ nút trên màn hình máy xách tay, và vài chỗ hiển thị trong SimLab gọn gàng hơn.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 21/11/2026 lúc 05:58 giờ Việt Nam (22:58 UTC ngày 20/11) từ main @ 392681b1 (lượt Release 44830235120, người dùng chạy; Claude thử chạy hộ khi người dùng nhờ "publish bản cập nhật mới lên ms store và github" nhưng lệnh bị chặn). Sửa lỗi giao diện người dùng báo sau khi cài 0.12.0. Số 0.12.1 do người dùng yêu cầu ("Chuẩn bị bản 0.12.1"). Phần web và phần lõi cùng lên 0.12.1. Không có thay đổi Rust sau v0.12.0: lõi được nâng số chỉ để có gói Microsoft Store 0.12.1.0 (Store chỉ nhận gói có số lớn hơn 0.12.0.0 của bản nộp 6; người dùng yêu cầu "Làm gói 0.12.1.0 và nộp lại lên Store", docs/STORE.md). Vì vậy web-update.json ghi minNative 0.12.1, nên ứng dụng 0.12.0 cài từ GitHub được báo cần tải bộ cài mới; bộ cài trong bản phát hành mang số 0.12.1. Không bắt buộc cập nhật: minRequired giữ 0.12.0 của bản trước. Gói Microsoft Store SimLab\_0.12.1.0\_x64.msix lấy từ lượt dựng thử 44773060452 (publish=false, main 1ad03e90; từ 1ad03e90 tới 392681b1 chỉ thêm tài liệu, #354): bản nộp 7 trong docs/STORE.md, gửi duyệt 21/11/2026.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 20/11/2026 15:27 | `2026-11-20T08:27:40Z` |
| Commit đầu tiên | 20/11/2026 18:27 | `2026-11-20T18:27:51+07:00` |
| Commit cuối cùng | 20/11/2026 19:10 | `2026-11-20T19:10:46+07:00` |
| Gộp vào nhánh (merge) | 20/11/2026 21:35 | `2026-11-20T14:35:52Z` |
| Dựng bộ cài (GitHub Actions) | 21/11/2026 05:57 | `2026-11-20T22:57:45Z` |
| Phát hành (GitHub Release) | 21/11/2026 05:58 | `2026-11-20T22:58:28Z` |
| Tạo tag | Chưa xác minh được | — |

**Sửa lỗi**

- SimLab 3D: trên màn hình máy xách tay, nút Cài đặt của menu không còn bị cắt ở mép dưới.
- SimLab 3D: bấm chuột trong đoạn phim mở đầu không còn vô tình vào game.
- SimLab 3D: thẻ Điều khiển trong Cài đặt có lại tên.
- Lần đầu mở app: dòng ghi chú dưới các lớp không còn dính vào thẻ đang chọn.
- Ô Tìm chủ đề không còn lấn xuống danh sách; trang Hôm nay học gì? không còn dải tối ở cuối trang.

**Điểm nổi bật trong app**

- Menu SimLab 3D hiện đủ nút trên màn hình máy xách tay.
- Sửa vài chỗ hiển thị: hộp chọn lớp, ô Tìm chủ đề, trang Hôm nay học gì?

**Bằng chứng**

- devStart: GitHub Release v0.12.0 published\_at 2026-11-20T08:27:40Z (mục 0.12.0)
- firstCommit: 2e32be6b 2026-11-20T18:27:51+07:00 (#352), commit đầu sau khi 0.12.0 phát hành (commit a5e9f5cc của #351 tạo lúc 15:07, trước khi phát hành, gộp sau)
- lastCommit: bc31bcea 2026-11-20T19:10:46+07:00 (#353, sửa giao diện); commit nâng số 0.12.1 nằm trong cùng PR
- merged: #353 gộp 1ad03e90 2026-11-20T14:35:52Z (gh pr view 353); CI và Security checks của 1ad03e90 trên main đạt
- PR gộp sau 0.12.0: #351 (tài liệu Store), #352 (0.12.0 đã phát hành); rồi #353
- Không có thay đổi mã Rust: git diff --stat v0.12.0..main -- src-tauri chỉ có số phiên bản (tauri.conf.json, Cargo.toml, Cargo.lock: 0.12.0 → 0.12.1, cho gói Store 0.12.1.0)
- Lỗi do người dùng báo (ảnh hộp chọn lớp và menu SimLab 3D, 20/11/2026); đo lại trong trình duyệt ở 1366×768 (khung game cao 711 px: nút cuối ở 683 px, trước là 735 px)
- built: lượt Release 44830235120 (workflow\_dispatch, main, 392681b1), job 'Build Windows installers' xong 2026-11-20T22:57:45Z
- released: GitHub Release v0.12.1 'SimLab 0.12.1', published\_at 2026-11-20T22:58:28Z, target 392681b1; tệp: SimLab\_0.12.1\_x64-setup.exe, SimLab\_0.12.1\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt (gh api repos/…/releases/tags/v0.12.1)
- web-update.json: webVersion 0.12.1, minNative 0.12.1, minRequired 0.12.0, edition main (đọc từ bản phát hành v0.12.1)
- Gói Microsoft Store: artifact simlab-store của lượt dựng thử 44773060452 (publish=false, main 1ad03e90, job 'Build Windows installers' xong 2026-11-20T16:42:00Z): SimLab\_0.12.1.0\_x64.msix (115 614 861 byte, Identity FPTTECH.SimLab, Version="0.12.1.0", x64; đọc AppxManifest.xml); git diff --stat 1ad03e90 392681b1 chỉ có docs/ và release-notes/ (#354)

### 0.12.0 (Đã phát hành)

Bản 0.12.0 thêm Qwen 3.5 9B chạy ngay trên máy em, chơi chung SimLab 3D với bạn trong cùng mạng LAN, công cụ mới cho phòng thí nghiệm (Sổ ghi, Quét tham số, Theo dõi một hạt) và nhiều sửa lỗi cho AI Teacher.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 20/11/2026 từ main @ 0a662998 (lượt Release 44700384834, người dùng chạy). Có thay đổi Rust (#280, #328, #341) nên phần web và phần lõi cùng lên 0.12.0: bộ cài trong bản phát hành mang số 0.12.0, web-update.json ghi minNative 0.12.0, nên ứng dụng 0.8.2 cài từ GitHub được báo cần tải bộ cài mới. Bắt buộc cập nhật: minRequired 0.12.0 (người dùng chọn khi chạy lượt Release). Số 0.12.0 do Claude chọn theo quy tắc của docs/RELEASE.md khi người dùng giao quyền tự quyết (thêm tính năng → tăng số giữa; lõi và web cùng một số). Gói Microsoft Store (SimLab\_0.12.0.0\_x64.msix) nộp riêng: bản nộp 6 trong docs/STORE.md.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 18/11/2026 07:08 | `2026-11-18T00:08:48Z` |
| Commit đầu tiên | 18/11/2026 08:12 | `2026-11-18T08:12:05+07:00` |
| Commit cuối cùng | 20/11/2026 11:50 | `2026-11-20T11:50:44+07:00` |
| Gộp vào nhánh (merge) | 20/11/2026 12:27 | `2026-11-20T05:27:26Z` |
| Dựng bộ cài (GitHub Actions) | 20/11/2026 15:27 | `2026-11-20T08:27:16Z` |
| Phát hành (GitHub Release) | 20/11/2026 15:27 | `2026-11-20T08:27:40Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- AI Teacher: Qwen 3.5 9B chạy ngay trong SimLab trên máy em, tải về khi em chọn; cần card đồ họa rời có từ 8 GB bộ nhớ.
- SimLab 3D: chơi chung với bạn trong cùng mạng LAN, thấy nhau di chuyển, thấy tên và trò chuyện bằng chữ (không có giọng nói).
- SimLab 3D: bản cập nhật mới của trò chơi.
- Phòng thí nghiệm: tab "Sổ ghi" lưu mỗi lần chạy bài Vật lí cùng đáp số.
- Chế độ Nâng cao: "Quét tham số" vẽ một đáp số theo một tham số.
- Hộp khí: "Theo dõi một hạt" (hình minh họa).
- Nguyên phân và giảm phân 3D: "Làm mờ phần còn lại" để nhìn rõ phần đang chọn.
- Ctrl+/ mở danh sách phím tắt.
- Cài đặt → Chuyển động: Theo hệ thống, Giảm hoặc Đầy đủ.
- Xóa cuộc trò chuyện với AI Teacher có nút hoàn tác.

**Cải tiến**

- Trong phòng thí nghiệm, khung AI Teacher là một cột riêng, không còn che mô phỏng.
- AI Teacher có giao diện đồng đều với phần còn lại của SimLab; câu trả lời hiện dần đúng định dạng trong lúc viết.
- Cài đặt: trang "AI trong SimLab" gồm cả Gemma và Qwen.
- Gemma: "Viết tiếp" nối liền mạch hơn, không mở lại bằng câu dẫn, không lặp hay chép lại phần đã viết.
- Gemma: câu trả lời không còn đọc lại ghi chú của thư viện hay nói về ghi chú đó.
- Gemma: thanh tải và nạp mô hình không còn nhảy lùi.
- Trang mở đầu có màn mở đầu và nền chuyển động nhẹ.
- Nút logo có tên rõ ràng và huy hiệu dễ đọc hơn, ở cả nền sáng và tối.

**Sửa lỗi**

- AI Teacher: danh sách đánh số hiện đúng số; dấu chọn Deepthink hiện đúng; báo lỗi có nút mở đúng trang Cài đặt.
- AI Teacher: câu hỏi đã dừng không còn được gửi lại; công thức trong chữ đậm hiện đúng; tiêu đề không còn dấu "#" thừa.
- Nhãn "Số do AI tự đưa ra" đọc đúng phân số như ½, ¼ và (a)/(b).
- Khung mô phỏng không còn kéo con trỏ ra khỏi ô đề bài.
- Hộp khí vẫn chạy khi em chọn giảm chuyển động.

**Bảo mật**

- Phòng chơi chung chỉ mở trong mạng nội bộ khi em tạo phòng, chỉ nhận kết nối từ SimLab và giới hạn số kết nối.

**Thay đổi**

- Bỏ vòng tròn chuyển màn khi bấm.
- Cập nhật các thư viện dùng chung.

**Vấn đề đã biết**

- Với Gemma 1B và E2B, câu trả lời đôi khi lạc đề, thiếu công thức, đánh số lại hoặc bỏ dở một mục khi "Viết tiếp".
- Chơi chung qua LAN mới được thử trên một máy. Lần đầu tạo phòng, Windows có thể hỏi về tường lửa: chọn mạng riêng tư.
- Một số nội dung mới (Theo dõi một hạt, trò chơi) đang chờ giáo viên duyệt.

**Điểm nổi bật trong app**

- AI Teacher có thêm Qwen 3.5 9B chạy ngay trên máy em.
- Chơi chung SimLab 3D với bạn trong cùng mạng LAN.
- Sổ ghi các lần chạy, Quét tham số và Theo dõi một hạt.

**Bằng chứng**

- devStart: GitHub Release v0.11.0 published\_at 2026-11-18T00:08:48Z (mục 0.11.0)
- firstCommit: e547b359 2026-11-18T08:12:05+07:00, commit đầu sau khi 0.11.0 phát hành (các commit dependabot của #280 và #308 tạo trước đó, gộp sau)
- lastCommit: 5db3602f 2026-11-20T11:50:44+07:00 (#350, lượt sửa cuối của #342)
- merged: #348 (nâng số 0.12.0) gộp 2026-11-20T03:51:05Z (gh pr view 348); #349 gộp 2026-11-20T04:26:49Z; #350 gộp 0a662998 2026-11-20T05:27:26Z (gh pr view 350), commit mà bản phát hành dựng từ đó
- PR gộp sau 0.11.0: gh pr list --state merged --search 'merged:\>=2026-11-18T00:09:00Z' (30 PR, #280–#347), rồi #348, #349 và #350
- Thay đổi Rust: git diff --stat v0.11.0..main -- src-tauri (19 tệp: #280, #328, #341)
- built: lượt Release 44700384834 (workflow\_dispatch, main, 0a662998), job 'Build Windows installers' xong 2026-11-20T08:27:16Z
- released: GitHub Release v0.12.0 'SimLab 0.12.0', published\_at 2026-11-20T08:27:40Z, target 0a662998; tệp: SimLab\_0.12.0\_x64-setup.exe, SimLab\_0.12.0\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt (đọc từ API công khai của GitHub)
- web-update.json: webVersion 0.12.0, minNative 0.12.0, minRequired 0.12.0, edition main (đọc từ bản phát hành mới nhất)
- Gói Microsoft Store: artifact simlab-store của lượt dựng thử 44681373015 (publish=false, cùng commit 0a662998)

### 0.11.0 (Đã phát hành)

Bản 0.11.0 hoàn thành chương trình lớp 12 theo sách Kết nối tri thức: mọi bài lí thuyết của Vật lí 12, Hóa học 12 và Sinh học 12 đều có bài học trong SimLab, số liệu lấy từ sách giáo khoa và có ghi trang.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 18/11/2026 từ main @ e3a839dc (lượt Release 44203229726, người dùng chạy). Gói lớp 12 (#255): mọi bài lí thuyết của Vật lí 12 (21/21), Hóa học 12 (22/22) và Sinh học 12 (28/28) có chủ đề, qua 14 đợt (#293–#307); và hình 3D cho mọi bài làm được 3D (#302, chín đợt 6a–6i, PR #309–#316), cùng sửa bước npm audit (#317). Mỗi PR CI 8/8 xanh trước khi gộp. Chỉ phần web lên 0.11.0; lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Bắt buộc cập nhật: minRequired 0.11.0 (người dùng chọn khi chạy lượt Release). Hộp “Có gì mới” đóng gói trong bản này được viết trước khi ghi chú nhắc tới hình 3D (thêm 18/11 sau khi phát hành).
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 17/11/2026 07:43 | `2026-11-17T00:43:39Z` |
| Commit đầu tiên | 17/11/2026 09:30 | `2026-11-17T09:30:49+07:00` |
| Commit cuối cùng | 18/11/2026 05:41 | `2026-11-18T05:41:22+07:00` |
| Gộp vào nhánh (merge) | 18/11/2026 06:21 | `2026-11-17T23:21:24Z` |
| Dựng bộ cài (GitHub Actions) | 18/11/2026 07:08 | `2026-11-18T00:08:22Z` |
| Phát hành (GitHub Release) | 18/11/2026 07:08 | `2026-11-18T00:08:48Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Vật lí 12: nội năng, nhiệt độ, nhiệt dung riêng, nhiệt nóng chảy và nhiệt hóa hơi riêng; khí lí tưởng và các định luật chất khí; lực từ, cảm ứng từ, cảm ứng điện từ và máy phát điện xoay chiều; cấu trúc hạt nhân, năng lượng liên kết và hiện tượng phóng xạ.
- Hóa học 12: ester và chất béo, amine, amino acid và peptide, thế điện cực và pin Galvani, tính chất của kim loại, nguyên tố nhóm IA và IIA, kim loại chuyển tiếp, phức chất (có mô hình 3D khi sách nêu dạng hình học).
- Sinh học 12: operon lac, di truyền liên kết với giới tính, liên kết và hoán vị gene, đột biến nhiễm sắc thể, bằng chứng tiến hóa và các đại địa chất, giới hạn sinh thái, tháp sinh thái và hiệu suất sinh thái.
- Thêm các bài học có hướng dẫn cho những bài chủ yếu mô tả: dự đoán trước, rồi làm các hoạt động xếp thứ tự, phân loại, ghép.
- Hình 3D cho nhiều bài (bấm nút 3D trên hình): Vật lí — điện trường, điện thế, tụ điện, dòng điện, lực từ, cảm ứng điện từ, sóng điện từ, sóng cơ, giao thoa, sóng dừng, khí lí tưởng, nội năng và nhiệt lượng, hạt nhân, phóng xạ, các bài ném, chuyển động tròn đều, định luật II Kepler, con lắc đơn, con lắc lò xo; Hóa học — orbital, thành phần nguyên tử, hydrocarbon; Sinh học 12 — operon lac, di truyền liên kết với giới tính, liên kết gene, đột biến cấu trúc nhiễm sắc thể. Mọi số trong hình do SimLab tính, như hình 2D.

**Cải tiến**

- Thư viện xếp các bài lớp 12 theo đúng chương và bài của sách; mỗi thẻ khoa học ghi tên bài và trang sách.

**Vấn đề đã biết**

- Nội dung lớp 12 đang chờ giáo viên duyệt; những chỗ sách in chưa khớp nhau được ghi rõ trong bài.

**Điểm nổi bật trong app**

- Đủ mọi bài lí thuyết lớp 12: Vật lí, Hóa học, Sinh học.
- Tính bằng số liệu của sách: pin điện, phóng xạ, tháp sinh thái, hoán vị gene.
- Xem 3D nhiều bài Vật lí, Hóa học, Sinh học: bấm nút 3D trên hình.

**Bằng chứng**

- devStart: GitHub Release v0.10.0 published\_at 2026-11-17T00:43:39Z (các thay đổi sau đó thuộc 0.11.0)
- firstCommit: 765aaf3c 2026-11-17T09:30:49+07:00 'feat(data): VL12 thermal tables from the textbook, sgkVl12 sources (#255)'
- Phạm vi: data/curriculum\_kntt.json (scripts/data/gen\_curriculum\_kntt.py) — mọi bài lí thuyết của VL12, HH12, SH12 đều được xếp chủ đề (đếm 17/11/2026 trên nhánh feat/255-sh12-ecology)
- Nhật ký từng đợt: docs/work-log/2026-11-17-255-vl12-\*.md, 2026-11-17-255-hh12-\*.md, 2026-11-17-255-sh12-\*.md
- Dữ liệu và lời văn mới chờ giáo viên duyệt: docs/DATA\_REVIEW.md VL12-\*, HH12-\*, SH12-\*
- Hình 3D (#302): docs/work-log/2026-11-17-302-3d-\*.md, 2026-11-18-302-3d-sh12.md; câu chữ chờ duyệt docs/DATA\_REVIEW.md PHY3D-1 … PHY3D-28, SH12-3D-1 … SH12-3D-5, HH11-3D-1
- npm audit (#317): .github/npm-audit-allow.json bỏ qua đúng GHSA-fc5q-39xc-vjpf (picomatch, chưa có bản vá, chỉ trong công cụ phát triển), quyết định của người dùng 18/11/2026
- lastCommit: d6699b35 2026-11-18T05:41:22+07:00 'Merge main into feat/302-3d-sh12 (#302)' (commit cuối của PR #316 trước khi gộp)
- PR #316 gộp e3a839dc 2026-11-17T23:21:24Z (gh pr view 316)
- built: lượt Release 44203229726 (workflow\_dispatch, main, e3a839dc), job 'Build Windows installers' xong 2026-11-18T00:08:22Z
- released: GitHub Release v0.11.0 'SimLab 0.11.0', published\_at 2026-11-18T00:08:48Z, target e3a839dc; tệp: SimLab\_0.8.2\_x64-setup.exe, SimLab\_0.8.2\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt
- web-update.json: webVersion 0.11.0, minNative 0.8.2, minRequired 0.11.0, edition main (đọc từ bản phát hành)

### 0.10.0 (Đã phát hành)

Bản 0.10.0 hoàn thành chương trình lớp 11 theo sách Kết nối tri thức: mọi bài lí thuyết của Vật lí 11, Hóa học 11 và Sinh học 11 đều có bài học trong SimLab, số liệu lấy từ sách giáo khoa và có ghi trang.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 17/11/2026 từ main @ d21a55f9 (lượt Release 43987526826, người dùng chạy). Gói lớp 11 (#255): mọi bài lý thuyết của Vật lí 11 (20/20), Hóa học 11 (19/19) và Sinh học 11 (20/20) có chủ đề, qua 12 đợt 2a–2l (PR #277, #278, #279, #283–#291, mỗi PR CI 8/8 xanh). Chỉ phần web lên 0.10.0; phần lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Không bắt buộc cập nhật (minRequired để trống). Bản Store nhận ở lần nộp có lõi mới.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 16/11/2026 17:43 | `2026-11-16T10:43:58Z` |
| Commit đầu tiên | 16/11/2026 22:56 | `2026-11-16T22:56:47+07:00` |
| Commit cuối cùng | 17/11/2026 06:27 | `2026-11-17T06:27:18+07:00` |
| Gộp vào nhánh (merge) | 17/11/2026 06:52 | `2026-11-16T23:52:32Z` |
| Dựng bộ cài (GitHub Actions) | 17/11/2026 07:43 | `2026-11-17T00:43:24Z` |
| Phát hành (GitHub Release) | 17/11/2026 07:43 | `2026-11-17T00:43:39Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Vật lí 11: sóng ngang và sóng dọc, sóng điện từ và thang sóng điện từ, điện thế và công của lực điện, tụ điện ghép nối tiếp và song song, cường độ dòng điện và tốc độ trôi của electron.
- Hóa học 11: pH và chất chỉ thị, nitrogen và sulfur trên trục số oxi hóa, nhóm chức và lập công thức phân tử, đồng phân, hydrocarbon, dẫn xuất halogen, alcohol, phenol, hợp chất carbonyl và carboxylic acid; thêm bài học có hướng dẫn về tách biệt và tinh chế.
- Sinh học 11: hai mươi bài học có hướng dẫn, từ trao đổi chất, cảm ứng, sinh trưởng và phát triển đến sinh sản, mỗi bài có câu dự đoán và các hoạt động xếp thứ tự, phân loại, ghép.

**Cải tiến**

- Thư viện xếp các bài lớp 11 theo đúng chương và bài của sách; mỗi thẻ khoa học ghi tên bài và trang sách.
- Bài chuẩn độ acid – base dùng hằng số Kw của sách giáo khoa.

**Vấn đề đã biết**

- Nội dung lớp 11 đang chờ giáo viên duyệt; ba chỗ sách in chưa khớp (một nhiệt độ sôi, một phần trăm phân li, một phương trình) được ghi rõ trong bài.

**Điểm nổi bật trong app**

- Đủ mọi bài lí thuyết lớp 11: Vật lí, Hóa học, Sinh học.
- Hai mươi bài Sinh học 11 có hướng dẫn: dự đoán trước, rồi làm hoạt động.

**Bằng chứng**

- devStart: GitHub Release v0.9.1 published\_at 2026-11-16T10:43:58Z (các thay đổi sau đó thuộc 0.10.0)
- firstCommit: bf73b7ac 2026-11-16T22:56:47+07:00 'feat(physics): cite the Vật lí 11 KNTT lesson and pages on every VL11 card (#255)'
- Phạm vi: data/curriculum\_kntt.json (scripts/data/gen\_curriculum\_kntt.py) — mọi bài lí thuyết của VL11, HH11, SH11 đều được xếp chủ đề (đếm 17/11/2026 trên nhánh feat/255-sh11-reproduction)
- Nhật ký từng đợt: docs/work-log/2026-11-16-255-vl11-waves.md và các tệp 2026-11-17-255-\*.md (vl11-electric, hh11-aqueous, hh11-nitrogen-sulfur, hh11-organic-basics, hh11-hydrocarbons, hh11-derivatives, sh11-metabolism, sh11-animals, sh11-response, sh11-growth, sh11-reproduction)
- Dữ liệu và lời văn mới chờ giáo viên duyệt: docs/DATA\_REVIEW.md VL11-\*, HH11-AB-\*, HH11-NS-\*, HH11-ORG-\*, HH11-GL-1, HH11-HC-\*, HH11-DER-\*, SH11-GL-1 … SH11-GL-20
- lastCommit: 858e8686 2026-11-17T06:27:18+07:00 'docs(release): 0.10.0 notes list the merged grade-11 PRs #277–#290 (#255)' (commit cuối của PR #291 trước khi gộp)
- PR #291 gộp d21a55f9 2026-11-16T23:52:32Z (gh pr view 291)
- built: lượt Release 43987526826 (workflow\_dispatch, main, d21a55f9), job 'Build Windows installers' xong 2026-11-17T00:43:24Z
- released: GitHub Release v0.10.0 'SimLab 0.10.0', published\_at 2026-11-17T00:43:39Z, target d21a55f9; tệp: SimLab\_0.8.2\_x64-setup.exe, SimLab\_0.8.2\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt
- web-update.json: webVersion 0.10.0, minNative 0.8.2, minRequired trống, edition main (tải từ bản phát hành)

### 0.9.1 (Đã phát hành)

Bản 0.9.1 làm nốt hai việc của gói lớp 10: app tính được số oxi hóa trong các muối như CuSO₄, AgNO₃, NH₄Cl nhờ bảng ion nhiều nguyên tử, và chữ “hóa” được viết thống nhất trong toàn app.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 16/11/2026 từ main @ 59303d21 (lượt Release 43849341900, người dùng chạy). Hai việc còn lại của gói lớp 10 (#255): viết “hóa” và bảng ion nhiều nguyên tử (người dùng trả lời 16/11/2026). Chỉ phần web lên 0.9.1; phần lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Không bắt buộc cập nhật (minRequired để trống). Bản Store nhận ở lần nộp có lõi mới.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 16/11/2026 09:31 | `2026-11-16T02:31:46Z` |
| Commit đầu tiên | 16/11/2026 14:02 | `2026-11-16T14:02:47+07:00` |
| Commit cuối cùng | 16/11/2026 15:00 | `2026-11-16T08:00:34Z` |
| Gộp vào nhánh (merge) | 16/11/2026 15:24 | `2026-11-16T08:24:20Z` |
| Dựng bộ cài (GitHub Actions) | 16/11/2026 17:43 | `2026-11-16T10:43:29Z` |
| Phát hành (GitHub Release) | 16/11/2026 17:43 | `2026-11-16T10:43:58Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Bảng ion nhiều nguyên tử cho bài Phản ứng oxi hóa – khử: NH₄⁺ theo sách giáo khoa (Quy tắc 4); SO₄²⁻, NO₃⁻, CO₃²⁻, PO₄³⁻ theo OpenStax.

**Cải tiến**

- Fe + CuSO₄, Cu + HNO₃ đặc và loãng nay có số oxi hóa, chất khử, chất oxi hóa và số electron trao đổi; AgNO₃ + NaCl và NH₄Cl → NH₃ + HCl được xếp đúng là không phải phản ứng oxi hóa – khử.

**Thay đổi**

- Toàn app viết “hóa”, “họa”, “hòa”, “khóa”, “tỏa”, “thủy” (dấu trên chữ cái đầu của vần). Tên bài trong mục lục sách vẫn chép đúng như sách in.

**Vấn đề đã biết**

- Bảng ion nhiều nguyên tử và cách đọc muối đang chờ giáo viên duyệt.

**Điểm nổi bật trong app**

- Tính được số oxi hóa trong CuSO₄, AgNO₃, NH₄Cl nhờ bảng ion nhiều nguyên tử.
- Chữ “hóa” viết thống nhất trong toàn app.

**Bằng chứng**

- devStart: GitHub Release v0.9.0 published\_at 2026-11-16T02:31:46Z (các thay đổi sau đó thuộc 0.9.1)
- firstCommit: 19a5f370 2026-11-16T14:02:47+07:00 'fix(i18n): write "hóa" across the app (#255)' — commit đầu tiên sau khi v0.9.0 phát hành
- Bảng ion nhiều nguyên tử: SGK Hóa học 10 KNTT Bài 15 tr. 72 (Quy tắc 4, ví dụ NH₄⁺); OpenStax Chemistry 2e §2.6 Bảng 2.5 (DATA\_REVIEW HH10-RX-9)
- Chính tả “hóa”: src/app/spelling.test.ts kiểm mọi tệp nguồn (trừ các tệp đọc chữ người học hoặc AI gõ vào, nhận cả hai cách viết)
- lastCommit: 0a8be19f 2026-11-16T15:00:34+07:00 'docs(release): notes for 0.9.1 (#255)' (commit cuối của PR #275 trước khi gộp)
- PR #275 gộp 59303d21 2026-11-16T08:24:20Z (gh pr view 275)
- built: lượt Release 43849341900 (workflow\_dispatch, main, 59303d21), job 'Build Windows installers' xong 2026-11-16T10:43:29Z
- released: GitHub Release v0.9.1 'SimLab 0.9.1', published\_at 2026-11-16T10:43:58Z, target 59303d21; tệp: SimLab\_0.8.2\_x64-setup.exe, SimLab\_0.8.2\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt
- web-update.json: webVersion 0.9.1, minNative 0.8.2, minRequired trống, edition main (gh api releases/assets)

### 0.9.0 (Đã phát hành)

Bản 0.9.0 có đủ các bài lý thuyết lớp 10 theo sách Kết nối tri thức: thêm 30 chủ đề Vật lí, Hóa học và Sinh học (8 trong số đó là bài học có hướng dẫn), lấy số liệu theo sách giáo khoa, và quay về giao diện cửa sổ quen thuộc.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 16/11/2026 từ main @ cc285f00 (lượt Release 43790944755). Gói lớp 10 (#255): đủ 59/59 bài lý thuyết lớp 10. Chỉ phần web lên 0.9.0; phần lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Không bắt buộc cập nhật (minRequired để trống). Bản Store nhận ở lần nộp có lõi mới. Người dùng yêu cầu phát hành khi hoàn thiện (16/11/2026).
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 14/11/2026 21:08 | `2026-11-14T14:08:13Z` |
| Commit đầu tiên | 14/11/2026 21:16 | `2026-11-14T21:16:52+07:00` |
| Commit cuối cùng | 16/11/2026 08:44 | `2026-11-16T01:44:05Z` |
| Gộp vào nhánh (merge) | 16/11/2026 09:12 | `2026-11-16T02:12:12Z` |
| Dựng bộ cài (GitHub Actions) | 16/11/2026 09:31 | `2026-11-16T02:31:21Z` |
| Phát hành (GitHub Release) | 16/11/2026 09:31 | `2026-11-16T02:31:46Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Vật lí 10: Tổng hợp và phân tích lực; Định luật III Newton; Trọng lực và lực căng dây; Lực cản của chất lưu; Moment lực và cân bằng vật rắn; Công, công suất và hiệu suất; Áp suất chất lỏng.
- Hóa học 10: Thành phần của nguyên tử; Nguyên tố hóa học và đồng vị; Oxide và hydroxide trong chu kì 3; Quy tắc octet; Liên kết ion; Liên kết cộng hóa trị; Liên kết hydrogen và tương tác van der Waals; Phản ứng oxi hoá – khử; Biến thiên enthalpy của phản ứng; Nhóm halogen; Hydrogen halide · Muối halide.
- Sinh học 10: Các nguyên tố hóa học và nước; Các phân tử sinh học (phân tử 3D); Sinh trưởng của quần thể vi khuẩn; Khái quát về virus (hình 3D).
- Tám bài Sinh học 10 chỉ mô tả (Bài 3, 12, 13, 14, 19, 20, 22, 25) thành bài học có hướng dẫn: dự đoán trước, rồi xếp thứ tự, ghép cặp, phân nhóm theo nội dung sách, kiểm tra và xem lí do. Các bài này không phải mô phỏng.

**Cải tiến**

- Mọi bài lý thuyết lớp 10 (59 bài) đều có chủ đề trong mục Lớp 10, xếp theo mục lục sách Kết nối tri thức.
- Thẻ Khoa học các bài Vật lí 10 ghi bài và trang sách giáo khoa; kí hiệu viết như sách (giao diện tiếng Anh dùng kí hiệu tiếng Anh).

**Thay đổi**

- Giao diện quay về cửa sổ quen thuộc: thanh trên, cột Thư viện, khung giữa, bảng dưới và cột Thuộc tính. Bàn thí nghiệm và khung chọn môn học không còn hiện; nút SimLab 3D, Thông tin máy và chế độ sáng/tối vẫn còn.
- Số liệu theo sách giáo khoa trước: g mặc định là 9,8 m/s² như SGK (máy đang để 9,81 tự chuyển sang 9,8; giá trị khác bạn tự chọn được giữ), nước ở 20 °C là 999 kg/m³ (SGK Bảng 34.2). Đề bài cho số nào thì vẫn dùng số của đề.

**Vấn đề đã biết**

- Câu chữ, số liệu và vị trí bài trong lớp của các bài mới đang chờ giáo viên duyệt.
- Ở vài chỗ sách giáo khoa ghi hai số khác nhau (nhiệt độ sôi của H₂S, biến thiên enthalpy khi phân hủy CaCO₃ và của phản ứng nhiệt nhôm): app dùng số trong bảng của sách và ghi chú số còn lại.

**Điểm nổi bật trong app**

- Đủ 59 bài lý thuyết lớp 10 (Vật lí, Hóa học, Sinh học) theo sách Kết nối tri thức.
- Tám bài Sinh học 10 thành bài học có hướng dẫn: dự đoán, xếp thứ tự, ghép cặp, phân nhóm.
- Các phân tử sinh học và Khái quát về virus có hình 3D.
- Quay về giao diện cửa sổ quen thuộc.
- Số liệu theo sách giáo khoa; g mặc định 9,8 m/s².

**Bằng chứng**

- devStart: GitHub Release v0.8.2 published\_at 2026-11-14T14:08:13Z (các thay đổi sau đó thuộc 0.9.0)
- firstCommit: 82297dc0 2026-11-14T21:16:52+07:00 'fix(physics): review fixes for round 1a of #255' — commit đầu tiên sau khi v0.8.2 phát hành (git log v0.8.2..origin/main; các commit đợt 1a viết trước đó nhưng gộp sau)
- Vật lí 10: PR #256 (đợt 1a), #257 (1b), #260 (1c), #261 (kí hiệu tiếng Anh), #262 (Bài 33), #268 (rà soát theo SGK)
- Hóa học 10: PR #265 (1d), #267 (1e), #269 (1f); Sinh học 10: PR #266 (1g), #270 (1h, bài học có hướng dẫn)
- Giao diện cửa sổ cũ: PR #264 (#263, quyết định của người dùng 15/11/2026)
- Bám sát SGK (quyết định 15/11 và 16/11/2026): PR #267, #268, #269, #272 (g mặc định 9,8; bỏ phần capsomere)
- Mục lục: data/curriculum\_kntt.json — VL10 26/26, HH10 16/16, SH10 17/17 bài lý thuyết có chủ đề
- lastCommit: 6e2011a1 2026-11-16T01:44:05Z (commit cuối của PR #273 trước khi gộp)
- PR #273 (ghi chú phát hành 0.9.0, PROGRESS, luật graphify) gộp cc285f00 2026-11-16T02:12:12Z (gh pr view 273)
- built: lượt Release 43790944755 (workflow\_dispatch, main, cc285f00), job 'Build Windows installers' xong 2026-11-16T02:31:21Z
- released: GitHub Release v0.9.0 'SimLab 0.9.0', published\_at 2026-11-16T02:31:46Z, target cc285f00; tệp: SimLab\_0.8.2\_x64-setup.exe, SimLab\_0.8.2\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt
- web-update.json: webVersion 0.9.0, minNative 0.8.2, minRequired trống, edition main (gh api releases/assets)

### 0.8.2 (Đã phát hành)

Bản 0.8.2 sửa Thẻ Khoa học của các bài ném và bài Các định luật Newton, thêm ảnh bìa cho mọi thẻ bài Hóa học và Sinh học, và đổi tên "Suy nghĩ kĩ (Think)" thành "Deepthink".

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 14/11/2026 từ main @ e89c7e06 (lượt Release 43601965239). Phần web và phần lõi cùng lên 0.8.2 vì lõi Rust đổi thư viện kể từ 0.8.1 (PR #251), nên ứng dụng 0.8.1 cài từ GitHub được báo cài bộ cài mới. Không bắt buộc cập nhật (minRequired để trống). Bản Store: gói 0.8.2.0, người dùng nộp tay trong Partner Center. notesReady đặt true khi mở PR #254; người dùng gộp PR ngày 14/11/2026.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 13/11/2026 21:23 | `2026-11-13T14:23:52Z` |
| Commit đầu tiên | 13/11/2026 21:52 | `2026-11-13T21:52:52+07:00` |
| Commit cuối cùng | 14/11/2026 08:13 | `2026-11-14T08:13:09+07:00` |
| Gộp vào nhánh (merge) | 14/11/2026 18:00 | `2026-11-14T11:00:41Z` |
| Dựng bộ cài (GitHub Actions) | 14/11/2026 21:07 | `2026-11-14T14:07:55Z` |
| Phát hành (GitHub Release) | 14/11/2026 21:08 | `2026-11-14T14:08:13Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Ảnh bìa cho mọi thẻ bài Hóa học, Sinh học và bài Hoạ âm và chuỗi Fourier: chụp từ chính mô phỏng của bài, theo giao diện sáng hoặc tối. Thẻ "Tiếp tục" cũng có ảnh.

**Sửa lỗi**

- Thẻ Khoa học của Ném ngang và Rơi tự do hiện đúng phương trình của bài (trước đây hiện phương trình của Ném xiên, có góc α).
- Thẻ Khoa học của Các định luật Newton hiện công thức của mặt đường ngang (N = mg − F sin α), không còn công thức mặt phẳng nghiêng.
- Sai lệch kiểm chứng trên Thẻ Khoa học ghi theo cách viết số thông thường (ví dụ 5·10⁻¹⁶), không còn dạng "0.0e+0".
- Dung lượng mô hình AI và khối lượng mol dùng dấu phẩy thập phân (3,80 GB; 46,07 g/mol).
- Bài Tinh thể kim loại và NaCl: hình 3D của ô mạng lại lấp đầy khung mô phỏng (trước đây co lại thành một dải mỏng ở trên cùng, gần như không thấy tinh thể).
- Ô nhập số hiện đủ giá trị: hằng số Coulomb k = 8987550000 N·m²/C² trước đây chỉ thấy "89875".
- Dòng "Có thể chỉnh khi đang chạy (tính là can thiệp)" dưới thanh trượt g nằm gọn trên một hàng (trước đây bị dồn mỗi dòng một chữ).
- Giao diện tiếng Anh không còn chữ tiếng Việt: bài chuẩn độ ghi V\_eq, danh sách nguyên tố, thẻ nguyên tố và chú thích bảng tuần hoàn không kèm tên tiếng Việt, ghi chú quang điện dùng K\_max.
- Bài chuẩn độ: chỉ số dưới của V\_tđ nằm đúng dòng (trước đây bị đẩy lên như số mũ).

**Bảo mật**

- Cập nhật hai thư viện mạng có lỗ hổng đã biết.

**Thay đổi**

- Nút "Suy nghĩ kĩ (Think)" của AI Teacher nay tên là "Deepthink" (một AI thứ hai rà soát câu trả lời, như trước).
- Đầu trang AI Teacher không còn nhãn "Là một AI"; tên AI Teacher, dòng chú thích dưới khung chat và nhãn "AI hỗ trợ" trên mỗi câu trả lời vẫn cho biết đây là AI.

**Vấn đề đã biết**

- Bài Phiêu bạt di truyền ở dạng 3D: ba đường chỉ tên bên trái vẫn cắt qua hình một hòn đảo khi có nhiều đảo.
- Vị trí các bài trong từng lớp (Lớp 10 · 11 · 12) lấy từ mục lục sách Kết nối tri thức và đang chờ giáo viên duyệt.
- Câu chữ và dữ liệu có nguồn của các bài mới đang chờ giáo viên duyệt; số liệu trên màn hình vẫn do mô hình của bài tính.
- Bài Định luật II Kepler dùng đơn vị tương đối (bán trục lớn bằng 1), chưa có số liệu hành tinh thật; bài Tinh thể chưa ghi độ dài cạnh ô mạng.
- Bài Chuẩn độ chỉ có acid mạnh với base mạnh; acid yếu và dung dịch đệm chưa có.
- SimLab 3D trong app không có mức đồ hoạ Ultra, chơi nhiều người, trò chuyện bằng giọng và khuôn mặt từ ảnh.

**Điểm nổi bật trong app**

- Mọi thẻ bài Hóa học và Sinh học có ảnh bìa chụp từ chính mô phỏng.
- Bài Tinh thể kim loại và NaCl hiện lại hình 3D đầy khung.
- Thẻ Khoa học của các bài ném và Các định luật Newton hiện đúng phương trình.
- "Suy nghĩ kĩ (Think)" nay tên là "Deepthink".

**Bằng chứng**

- devStart: GitHub Release v0.8.1 published\_at 2026-11-13T14:23:52Z (các thay đổi sau đó thuộc 0.8.2)
- firstCommit: dbe1c317 2026-11-13T21:52:52+07:00 'docs(release-notes): 0.8.1 released on GitHub'; lastCommit: a691c963 2026-11-14T08:13:09+07:00 'fix(science-card): …' (git log a171a0f..HEAD)
- PR #250 (ghi chú 0.8.1 đã phát hành, bản nộp Store 4) gộp c35ee397 2026-11-14T07:26:04+07:00
- PR #251 (quinn-proto 0.11.19, quinn-udp 0.5.16; RUSTSEC-2026-0523, -0524, -0538; cargo audit đỏ trên main tối 13/11) gộp f781f3a8 2026-11-14T06:43:07+07:00
- PR #252 (ảnh bìa cho thẻ bài Hóa học, Sinh học và Fourier; 56 ảnh trong public/shelf) gộp 249be0b8 2026-11-14T07:39:59+07:00
- PR #253 (bỏ nhãn "Là một AI"; "Suy nghĩ kĩ (Think)" thành "Deepthink"; quyết định của người dùng 14/11/2026) gộp 89217ab3 2026-11-14T07:44:39+07:00
- Thẻ Khoa học: người dùng báo lỗi 14/11/2026; trong ứng dụng 0.8.1 bài Ném ngang hiện phương trình của Ném xiên và "sai lệch tương đối 0.0e+0"; quét 48 thẻ thêm thẻ Các định luật Newton (công thức mặt phẳng nghiêng); sửa ở commit a691c963 cùng dung lượng mô hình ("3,80 GB") và khối lượng mol ("46,07 g/mol")
- Rà soát toàn bộ ứng dụng 14/11/2026 (người dùng yêu cầu: "Tổng kiểm tra lại toàn bộ mã nguồn của phần mềm, tìm kiếm và fix toàn bộ bug"): quét 48 bài (mở, chạy, kéo mọi thanh trượt tới hai đầu) ở tiếng Việt/tiếng Anh, Nâng cao/Cơ bản, sáng/tối, cùng 13 trang Cài đặt, AI Teacher, Science Studio và trò chơi; sửa ở các commit fbbe7cc…a3ad26d trên nhánh fix/audit-sweep
- PR #254 (Thẻ Khoa học, rà soát toàn bộ ứng dụng, phiên bản 0.8.2) gộp e89c7e06 2026-11-14T11:00:41Z (gh pr view 254)
- built: lượt Release 43601965239 (workflow\_dispatch, main, e89c7e06), job 'Build Windows installers' xong 2026-11-14T14:07:55Z; REQUIRED: false, MIN\_REQUIRED trống (log job 'Signed in-app update')
- released: GitHub Release v0.8.2 'SimLab 0.8.2', published\_at 2026-11-14T14:08:13Z, target e89c7e06; tệp: SimLab\_0.8.2\_x64-setup.exe, SimLab\_0.8.2\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt

### 0.8.1 (Đã phát hành)

Bản 0.8.1 có giao diện mới "Bàn thí nghiệm" và gộp mọi thay đổi của bản 0.8.0 (bản đó không phát hành riêng). Có nhiều bài mới bám sách Kết nối tri thức, như Chuyển động tròn đều, Giao thoa sóng, Mạch điện một chiều, Chuẩn độ acid – base và Từ tế bào đến DNA, cùng thanh chọn Lớp 10 · 11 · 12; Phòng thí nghiệm nay tên là Virtual Lab. Giao diện cũng dễ đọc và dễ bấm hơn, và các bài có chuyển động lặp lại nay chạy liên tục tới khi em bấm Tạm dừng.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 13/11/2026 từ main @ a171a0f (lượt Release 43438967262). Gộp mọi thay đổi của 0.8.0 (bản đó không phát hành riêng). Phần web và phần lõi cùng số 0.8.1 vì lõi Rust đã đổi kể từ 0.7.1 (thư viện Cargo, PR #125 và #199), nên ứng dụng 0.7.1 cài từ GitHub được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống). Bản Store: gói 0.8.1.0, người dùng nộp tay trong Partner Center. notesReady đặt true ngày 12/11/2026 theo lời đồng ý của người dùng, sau khi rà ghi chú.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 26/10/2026 06:08 | `2026-10-25T23:08:42Z` |
| Commit đầu tiên | 02/11/2026 01:58 | `2026-11-01T18:58:55Z` |
| Commit cuối cùng | 13/11/2026 14:22 | `2026-11-13T14:22:52+07:00` |
| Gộp vào nhánh (merge) | 13/11/2026 15:05 | `2026-11-13T08:05:47Z` |
| Dựng bộ cài (GitHub Actions) | 13/11/2026 21:23 | `2026-11-13T14:23:38Z` |
| Phát hành (GitHub Release) | 13/11/2026 21:23 | `2026-11-13T14:23:52Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Giao diện mới "Bàn thí nghiệm" thay cho giao diện cũ: kệ bài để chọn chủ đề; khi mở một bài, sổ ở bên trái (Đồ thị, Lời giải, Thẻ Khoa học…), khay thông số ở bên phải và mép bàn ở dưới khung mô phỏng với nút Chạy, thanh tua và tốc độ.
- Vật lí: bài Chuyển động tròn đều (Vật lí 10, Bài 31–32). Em chọn đề cho biết tốc độ, tốc độ góc, chu kì hay tần số; app tính các đại lượng còn lại, gia tốc hướng tâm và lực hướng tâm.
- Vật lí: bài Sóng dừng trên dây (Vật lí 11, Bài 13). Xem bụng, nút và số bó sóng; khi chưa có sóng dừng, nút "Dùng fₙ" đặt đúng tần số cộng hưởng gần nhất.
- Vật lí: bài Điện trường của điện tích điểm (Vật lí 11, Bài 16–18). Đặt một đến ba điện tích hoặc hai bản tụ phẳng, xem đường sức, điểm có điện trường bằng 0 và lực lên điện tích thử.
- Vật lí: bài Giao thoa sóng hai nguồn (Vật lí 11, Bài 12). Kéo một nguồn hoặc điểm M; app đếm số cực đại, cực tiểu trên đoạn S₁S₂ và tính biên độ tại M. Khi hai tần số khác nhau, em thấy hiện tượng phách (phần mở rộng ngoài sách).
- Vật lí: bài Dao động cưỡng bức và cộng hưởng. Đồ thị biên độ theo tần số góc của ngoại lực cho thấy cộng hưởng; có thử thách "Tìm cộng hưởng".
- Vật lí: bài Mạch điện một chiều (Vật lí 11, Bài 23–25). Nguồn có điện trở trong, 7 cách mắc điện trở, ampe kế và vôn kế; lời giải từng bước, mọi đáp số đều được kiểm chéo.
- Vật lí: bài Định luật II Kepler (mở rộng, ngoài sách Kết nối tri thức). Quỹ đạo elip và các dải quét có diện tích bằng nhau trong những khoảng thời gian bằng nhau.
- Vật lí: bài Hoạ âm và chuỗi Fourier. Cộng dần các hoạ âm để dựng sóng vuông hoặc răng cưa; nút "Nghe" phát đúng âm đang vẽ.
- Vật lí: đồ thị không gian pha cho Lò xo, Con lắc lò xo và Con lắc đơn; con lắc lò xo không có lực cản còn có vòng tròn pha.
- Hoá học: bài Chuẩn độ acid – base. HCl trong cốc, NaOH từ buret; kéo thể tích NaOH để thấy pH và màu chất chỉ thị đổi, cùng đường cong chuẩn độ.
- Hoá học: bài Tinh thể kim loại và NaCl, hình 3D. App đếm số hạt trong một ô mạng, số phối trí và độ đặc khít của lập phương tâm khối, tâm mặt, lục phương đặc khít và NaCl.
- Hoá học: bài Cân bằng hoá học có giản đồ năng lượng phản ứng, vẽ từ năng lượng hoạt hoá em nhập; bài Phân tử 3D có thêm 22 phân tử hữu cơ và ô "Lọc theo nhóm chức".
- Sinh học: bài Tế bào nhân sơ và tế bào nhân thực (Sinh học 10, Bài 7–8), có hình 3D và 2D. Bấm một bộ phận để xem tên và chức năng.
- Sinh học: bài Từ tế bào đến DNA. Phóng to qua 6 cấp, từ tế bào tới chuỗi xoắn kép DNA; mỗi cấp có thước tỉ lệ.
- Kệ bài và bước làm quen có thanh Lớp 10 · 11 · 12 · Tất cả, xếp chủ đề theo mục lục sách Kết nối tri thức. Cách xếp này đang chờ giáo viên duyệt.
- Science Studio có hướng dẫn "Cách học" ngay trong app.
- AI Teacher dùng kết quả do SimLab tính cho thêm 8 dạng câu hỏi: khối lượng mol, cấu hình electron, đổi đơn vị, codon, mạch bổ sung và chuỗi axit amin, phép lai Mendel, Hardy–Weinberg và hằng số vật lí.
- Chế độ trưng bày: Ctrl+K → "Chế độ trưng bày (tự chạy các cảnh)" tự chạy 8 cảnh có sẵn ở chế độ trình chiếu; bấm hoặc nhấn một phím bất kì để dừng.
- Ở chế độ Nâng cao, Tệp → "Thông tin máy" cho xem mức chất lượng hiển thị (kèm lúc đo), FPS và RAM.
- Trò chơi SimLab 3D: một phòng thí nghiệm 3D nhìn qua mắt người chơi, mở từ Virtual Lab → SimLab 3D. Em chuẩn bị đồ bảo hộ rồi làm các thí nghiệm rơi tự do, ném xiên, con lắc và lò xo. Chỉ chơi một người.
- AI Teacher có diện mạo mới: một quả cầu hạt sáng đổi theo việc thầy đang làm (chờ, nghe em gõ, suy nghĩ, giảng) và phồng lên theo giọng đọc; sân khấu riêng cho giao diện sáng và tối; tab 01 Trò chuyện · 02 Bảng giảng; câu trả lời nằm trên thẻ kính. Khi sang Bảng giảng, quả cầu thu nhỏ về góc. Ở chế độ Nâng cao có thêm tab Ghi nhớ (thầy đang nhớ gì của cuộc trò chuyện) và Lượt dùng (số lượt AI trực tuyến hôm nay so với giới hạn em đặt).

**Cải tiến**

- Đồ thị các bài Vật lí đọc được trên màn hình 1366×768.
- Thẻ bài trên kệ ghi "Đã mở" cho mọi chủ đề em đã mở, kèm số bước đã làm.
- Bảng "Tôi hiểu đề như sau" báo khi đề cho một đại lượng mà cách bố trí đang chọn không dùng tới.
- Khi AI đọc đề: số viết dạng 4.10⁻⁸ được đọc đúng, số bịa rất nhỏ bị chặn chắc hơn, và bảng báo khi dấu của điện tích có thể không khớp với đề.
- AI đọc đề hiểu số thập phân dài như 0,2187 là một số.
- Rà soát toàn bộ giao diện: chữ tiếng Việt thống nhất, lựa chọn "API" nay gọi là "AI trực tuyến", nút đủ lớn để bấm, nhãn trên hình 3D Sinh học không che nhau.
- Hình Vật lí: nhãn có chỉ số dưới thật, tên mũi tên đặt sau đầu mũi tên, hai đường có thể trùng nhau được vẽ nét đứt; số trên trục không còn bị thanh công cụ che.
- Ô nhập số hiểu cả "9,81" lẫn "9.81"; khi số vượt giới hạn, dưới ô ghi rõ mô phỏng đang chạy với giá trị nào.
- Đồ thị đủ điểm khi chạy chậm hoặc bấm "Bước" từng bước; bảng Số liệu và tệp CSV vẫn là giá trị do mô hình tính, không nội suy.
- Bảng Lời giải chỉ ghi "khớp" khi phép kiểm chéo độc lập lệch không quá một phần trăm triệu; đáp số gần 0 ghi độ lệch kèm đơn vị.
- Mọi chữ của Bàn thí nghiệm to theo Cài đặt → Cỡ chữ; khi chữ to, ô Tìm và trạng thái AI chỉ còn biểu tượng để tên bài có chỗ.
- Dễ đọc và dễ bấm hơn ở mọi màn hình: chữ nhỏ nhất 12 px, mọi vùng bấm ít nhất 40 px, có viền rõ khi dùng bàn phím; tên bài và nhãn dài không còn bị cắt, chữ đầy đủ hiện khi rê chuột hoặc dùng bàn phím.
- Các bài có chuyển động lặp lại chạy liên tục tới khi em bấm Tạm dừng: chuyển động tròn đều, Kepler, dao động cưỡng bức, giao thoa, sóng dừng, lò xo và con lắc; trong Sinh học: con mồi – vật ăn thịt, tăng trưởng logistic, khuếch tán và thẩm thấu. Bảng Số liệu và tệp CSV ghi rõ đoạn thời gian đang giữ.
- Khi một bài chạy lâu làm năng lượng lệch khỏi giá trị ban đầu quá một phần tỉ, Thẻ Khoa học báo ngay và có nút chạy lại.
- Khi máy bật “giảm chuyển động”, các bài mở ở trạng thái dừng.
- Hoá học: bảng tuần hoàn ô to, chữ rõ, bấm vào chú giải để làm nổi một nhóm; bài Maxwell–Boltzmann hiện biểu đồ phân bố tốc độ ngay cạnh hộp khí. Thanh trượt Hoá và Sinh có ô nhập số và nút −/+ như bài Vật lí.
- AI Teacher gọn hơn: một tiêu đề, thêm chỗ cho cuộc trò chuyện; khi chưa kết nối AI có thẻ hướng dẫn “Kết nối AI”; nút Think nay ghi “Suy nghĩ kĩ (Think)”.
- Khi chữ to, đầu trang gọn lại: Hoàn tác và Làm lại vào menu Tệp, đường dẫn giữa thu thành “…” (đọc đủ khi rê chuột hoặc dùng bàn phím).

**Sửa lỗi**

- Bảng của AI Teacher: không còn viết dòng nguồn "Theo ghi chú từ…", chữ phụ đề không còn kí hiệu thô, và không cắt câu giữa chừng.
- Thẻ Khoa học của bài Chuyển động thẳng đều ghi nhầm "gia tốc không đổi"; nay ghi đúng là vận tốc không đổi.
- Khi AI đọc một đề va chạm có câu "bỏ qua ma sát", nó không còn tự đặt độ lệch tâm bằng 0; độ lệch tâm chỉ lấy từ đề hoặc do em nhập.
- Kiểm chéo của bốn bài Mặt phẳng nghiêng, Định luật Newton, Lò xo và Con lắc lò xo không còn báo lệch nhầm; công thức của các bài vốn đúng.
- Khi AI giải thích lời giải mà chép nguyên công thức của một bước, lời giải thích không còn bị ẩn nhầm.
- Công thức giữ dấu phẩy thập phân liền số: 9,81 không còn hiện thành "9, 81", trong chat, Thẻ Khoa học và trên bảng.
- Gemma 4 E2B chạy trên máy không còn hiện cả lời nhắc trước câu trả lời.
- Hoá học: dòng "Công thức phân tử" của HCN không còn ghi CHN; phương trình gõ với mũi tên ⇌ giữ đúng mũi tên hai chiều; câu nguồn của dữ liệu nguyên tố ghi đúng phiên bản.
- Ảnh nhỏ trên thẻ bài đúng màu sau khi đổi giao diện sáng/tối.
- Nút Thoát trình chiếu không còn che các nút điều khiển của bài.
- Nguyên phân và giảm phân: tên kì không còn gãy dòng, nhãn trên thanh thời gian không còn đè nhau, nhãn cột trái ngắn lại.
- Science Studio: bước Báo cáo không còn tràn ngang màn hình.
- Bấm Ctrl+K hoặc mở “Nguồn & Giả định” khi một bài 3D đang chạy liên tục nay luôn mở được; nếu tải không được, app báo và lần sau thử lại.
- Sau khi bấm Tạm dừng, thời gian đứng đúng chỗ đã bấm.
- Khi em đã trả lời “chưa đủ 18 tuổi”, không còn lối nào mở trang AI Teacher (Ctrl+K hay nút “Hỏi thầy” trong 3D Nguyên phân, Giảm phân), đúng như thẻ AI Teacher bị khoá ở trang đầu.

**Bảo mật**

- Cập nhật các thư viện có lỗ hổng đã biết và các phụ thuộc khác.

**Thay đổi**

- Giao diện cũ (thanh trên, thanh trạng thái, bảng dưới, bong bóng chat) đã bỏ; cài đặt, tiến độ và lựa chọn 3D/2D đã lưu vẫn được giữ.
- "Phòng thí nghiệm" nay tên là "Virtual Lab" ở cả tiếng Việt và tiếng Anh.
- Nút sáng/tối ở thanh trên nay là một nút mặt trăng / mặt trời; "Theo máy" nằm ở Cài đặt → Giao diện.
- Máy cài SimLab 0.7.1 từ trang GitHub cần tải bộ cài mới để lên 0.8.1; bản này không cập nhật được trong app. Bản trên Microsoft Store được Store tự cập nhật.

**Vấn đề đã biết**

- Bài Phiêu bạt di truyền ở dạng 3D: ba đường chỉ tên bên trái vẫn cắt qua hình một hòn đảo khi có nhiều đảo.
- Vị trí các bài trong từng lớp (Lớp 10 · 11 · 12) lấy từ mục lục sách Kết nối tri thức và đang chờ giáo viên duyệt.
- Câu chữ và dữ liệu có nguồn của các bài mới đang chờ giáo viên duyệt; số liệu trên màn hình vẫn do mô hình của bài tính.
- Bài Định luật II Kepler dùng đơn vị tương đối (bán trục lớn bằng 1), chưa có số liệu hành tinh thật; bài Tinh thể chưa ghi độ dài cạnh ô mạng.
- Bài Chuẩn độ chỉ có acid mạnh với base mạnh; acid yếu và dung dịch đệm chưa có.
- SimLab 3D trong app không có mức đồ hoạ Ultra, chơi nhiều người, trò chuyện bằng giọng và khuôn mặt từ ảnh.

**Điểm nổi bật trong app**

- Giao diện mới Bàn thí nghiệm: chọn bài trên kệ, chỉnh thông số ở khay, bấm Chạy ở mép bàn.
- Bài Vật lí mới: Chuyển động tròn đều, Sóng dừng, Giao thoa sóng, Điện trường, Mạch điện một chiều, Dao động cưỡng bức, Hoạ âm và chuỗi Fourier, Định luật II Kepler.
- Hoá học và Sinh học: Chuẩn độ acid – base, Tinh thể kim loại và NaCl 3D, giản đồ năng lượng phản ứng, lọc phân tử theo nhóm chức; Tế bào nhân sơ và nhân thực (3D và 2D), Từ tế bào đến DNA.
- Mới: trò chơi SimLab 3D (Virtual Lab → SimLab 3D), và AI Teacher có quả cầu sáng theo việc thầy đang làm cùng tab Trò chuyện · Bảng giảng.
- Dễ đọc hơn (chữ, nút, bàn phím), và các bài có chuyển động lặp lại chạy liên tục tới khi em bấm Tạm dừng.

**Bằng chứng**

- devStart: issue #54 (kế hoạch 0.8.1) tạo lúc 2026-10-25T23:08:42Z (gh issue view 54)
- Khoảng commit: sau cd6cdd6 (PR #92, phiên bản 0.8.0, gộp 2026-10-28T13:47:27Z) đến main b91cc61; 211 commit không phải commit gộp (git rev-list --no-merges --count cd6cdd6..b91cc61)
- firstCommit: 7cc29de 2026-11-01T18:58:55Z 'build(deps): Bump Swatinem/rust-cache' (dependabot); commit đầu của app: 038deaa 2026-11-02T08:34:29+07:00 (dữ liệu chuẩn độ); lastCommit trước PR phiên bản: 226bf09 2026-11-12T01:36:14+07:00 (work-log #201)
- Lõi Rust: PR #125 async-executor 1.14.1, gộp a939222 2026-11-10T13:32:48Z; PR #199 rustix 1.1.6 (RUSTSEC-2026-0486), gộp b5820d5 2026-11-11T15:09:07Z; dependabot #122, #123, #124 qua PR #191
- PR #191 (cách B: 24 PR đơn vị, mỗi khối một merge commit), gộp aadc36a 2026-11-10T22:18:46Z: #104, #108 chuẩn độ (#106), #110 giao thoa (#105; kèm #143 không gian pha, #171 dao động cưỡng bức, #147 mạch điện một chiều), #111 Từ tế bào đến DNA (#107; kèm #149 tế bào 3D), #114 Bàn thí nghiệm B0–B7 (kèm #120, #151–#165, #181–#189), #117 giản đồ năng lượng (#116), #118 kiểm chéo DOPRI5 (#112), #122, #123, #124, #126 Gemma E2B, #130, #131, #132, #135 dấu phẩy KaTeX, #137 thêm 8 công cụ tính, #141, #145, #167 tinh thể, #169 bộ đọc số, #173 Fourier, #175 phân tử hữu cơ, #177 Kepler, #179 chế độ trưng bày
- PR #196 một quy tắc "khớp" (#119), gộp d09d611 2026-11-11T07:37:27Z; PR #197 chữ Hoá học (HCN, ⇌, câu nguồn mendeleev; #192), gộp d079b3f 2026-11-11T08:25:56Z
- PR #198 Bàn thí nghiệm thành giao diện duy nhất (B8, #193), gộp f2e535e 2026-11-11T17:25:52Z; PR #203 chữ theo Cỡ chữ, ảnh thẻ, nút Thoát trình chiếu, nút sáng/tối (#202), gộp bbd8ac2 2026-11-11T18:40:40Z; PR #204 Tệp → "Thông tin máy" (#201), gộp b91cc61 2026-11-11T19:10:27Z
- Vấn đề đã biết của 0.8.0 đã sửa: lời giải thích chép công thức của một bước không còn bị ẩn, commit c38ab29 2026-11-09T08:28:52+07:00; vẫn còn: đường chỉ tên ở Phiêu bạt di truyền 3D (work-log 2089e0d, #70 UI-49) và xếp lớp chờ giáo viên duyệt (DATA\_REVIEW KNTT-\*)
- Giới hạn ghi ở vấn đề đã biết: Kepler đơn vị tương đối (PR #177), tinh thể chưa có hằng số mạng (DATA\_REVIEW CRY-3), chuẩn độ chỉ acid mạnh – base mạnh (CLAUDE.md, mục Acid–base titration)
- lastCommit (cập nhật sau #233): d9ede91 2026-11-12T22:24:28+07:00 'docs(194): 0.8.1 work-log — check results', commit cuối không phải commit gộp trên main e289f69 (git log -1 --no-merges main); trước đó ghi 2026-11-12T01:36:14+07:00. 304 commit không phải commit gộp từ cd6cdd6 (git rev-list --no-merges --count cd6cdd6..d9ede91). Nếu PR game (#236) vào main trước khi phát hành thì lastCommit đổi theo commit cuối của nó.
- lastCommit (sau #249): 780de38 2026-11-13T14:22:52+07:00 'docs(game): "with the owner's permission" in the three asset source notes', commit cuối không phải commit gộp trên main a171a0f (git log -1 --no-merges a171a0f); 338 commit không phải commit gộp từ cd6cdd6 (git rev-list --no-merges --count cd6cdd6..a171a0f)
- merged: PR #249 (mã nguồn game trong game/) gộp a171a0f 2026-11-13T08:05:47Z, PR cuối vào main trước khi phát hành; PR phiên bản #206 gộp 60c4814 2026-11-11T23:18:16Z, sau đó #233, #237, #247 bổ sung ghi chú 0.8.1 (gh pr list --state merged)
- built: lượt Release 43438967262 (workflow\_dispatch, main, a171a0f), job 'Build Windows installers' xong 2026-11-13T14:23:38Z
- released: GitHub Release v0.8.1 'SimLab 0.8.1', published\_at 2026-11-13T14:23:52Z, target a171a0f, latest; tệp: SimLab\_0.8.1\_x64-setup.exe, SimLab\_0.8.1\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt
- web-update.json: webVersion 0.8.1, minNative 0.8.1, minRequired "" (không bắt buộc), có signature và signatureV2
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag

### 0.8.0 (Đã gộp, chưa phát hành)

Bản 0.8.0 bám theo sách Kết nối tri thức: thêm bài Chuyển động tròn đều, Sóng dừng trên dây và Điện trường của điện tích điểm (Vật lí), bài Tế bào nhân sơ và nhân thực (Sinh học), thanh chọn Lớp 10 · 11 · 12 trong thư viện, và đổi tên Phòng thí nghiệm thành Virtual Lab.

- Trạng thái: Đã gộp, chưa phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: PR phiên bản (#92) gộp vào main ngày 28/10/2026; không phát hành riêng. Toàn bộ nội dung gộp vào 0.8.1 (issue #194, kế hoạch người dùng đã duyệt). Bộ cài 0.8.0 chỉ dùng cho máy demo 07/11/2026. notesReady giữ false để hộp "Có gì mới" không hiện hai lần cùng một nội dung.
- Ghi chú công khai: bản nháp, chưa duyệt để công bố (không hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 22/10/2026 10:56 | `2026-10-22T03:56:04Z` |
| Commit đầu tiên | 22/10/2026 23:06 | `2026-10-22T23:06:49+07:00` |
| Commit cuối cùng | 28/10/2026 15:18 | `2026-10-28T15:18:56+07:00` |
| Gộp vào nhánh (merge) | 28/10/2026 20:47 | `2026-10-28T13:47:27Z` |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Vật lí: bài Chuyển động tròn đều (Vật lí 10, Bài 31–32). Em chọn đề cho biết tốc độ, tốc độ góc, chu kì hay tần số; app tính các đại lượng còn lại, gia tốc hướng tâm và lực hướng tâm.
- Vật lí: bài Sóng dừng trên dây (Vật lí 11, Bài 13). Xem bụng, nút và số bó sóng; khi chưa có sóng dừng, nút "Dùng fₙ" đặt đúng tần số cộng hưởng gần nhất.
- Vật lí: bài Điện trường của điện tích điểm (Vật lí 11, Bài 16–18). Đặt một đến ba điện tích hoặc hai bản tụ phẳng, xem đường sức, điểm có điện trường bằng 0 và lực lên điện tích thử.
- Sinh học: bài Tế bào nhân sơ và tế bào nhân thực (Sinh học 10, Bài 7–8), hình 2D. Chọn từng bộ phận trong danh sách bên cạnh hình để xem tên và chức năng.
- Thư viện, trang chủ và bước làm quen có thanh Lớp 10 · 11 · 12 · Tất cả, xếp chủ đề theo mục lục sách Kết nối tri thức. Cách xếp này đang chờ giáo viên duyệt.
- Science Studio có hướng dẫn "Cách học" ngay trong app.

**Cải tiến**

- Đồ thị các bài Vật lí đọc được trên màn hình 1366×768: vùng vẽ cao hơn, chú giải nằm ở cột bên phải.
- Dấu "Đã học" hiện cho mọi chủ đề em đã mở, kèm số bước còn lại.
- Bảng "Tôi hiểu đề như sau" báo khi đề cho một đại lượng mà cách bố trí đang chọn không dùng tới.
- Khi AI đọc đề: số viết dạng 4.10⁻⁸ được đọc đúng, số bịa rất nhỏ bị chặn chắc hơn, và bảng báo khi dấu của điện tích có thể không khớp với đề.
- Rà soát toàn bộ giao diện: chữ tiếng Việt thống nhất, lựa chọn "API" nay gọi là "AI trực tuyến", nút đủ lớn để bấm, nhãn trên hình 3D Sinh học không che nhau.
- Hình Vật lí: nhãn có chỉ số dưới thật, tên mũi tên đặt sau đầu mũi tên, hai đường có thể trùng nhau được vẽ nét đứt; số trên trục không còn bị thanh công cụ che.
- Ô nhập số hiểu cả "9,81" lẫn "9.81"; khi số vượt giới hạn, dưới ô ghi rõ mô phỏng đang chạy với giá trị nào.
- Đồ thị đủ điểm khi chạy chậm hoặc bấm "Bước" từng bước; bảng Số liệu và tệp CSV vẫn là giá trị do mô hình tính, không nội suy.

**Sửa lỗi**

- Bảng của AI Teacher: không còn viết dòng nguồn "Theo ghi chú từ…", chữ phụ đề không còn kí hiệu thô, và không cắt câu giữa chừng.
- Thẻ Khoa học của bài Chuyển động thẳng đều ghi nhầm "gia tốc không đổi"; nay ghi đúng là vận tốc không đổi.
- Khi AI đọc một đề va chạm có câu "bỏ qua ma sát", nó không còn tự đặt độ lệch tâm bằng 0; độ lệch tâm chỉ lấy từ đề hoặc do em nhập.

**Bảo mật**

- Cập nhật các thư viện có lỗ hổng đã biết và các phụ thuộc khác.

**Thay đổi**

- "Phòng thí nghiệm" nay tên là "Virtual Lab" ở cả tiếng Việt và tiếng Anh.
- Máy cài SimLab 0.7.1 từ trang GitHub cần tải bộ cài mới để lên 0.8.0; bản này không cập nhật được trong app. Bản trên Microsoft Store được Store tự cập nhật.

**Vấn đề đã biết**

- Bài Phiêu bạt di truyền ở dạng 3D: ba đường chỉ tên bên trái vẫn cắt qua hình một hòn đảo khi có nhiều đảo.
- Vị trí các bài trong từng lớp (Lớp 10 · 11 · 12) lấy từ mục lục sách Kết nối tri thức và đang chờ giáo viên duyệt.
- Khi AI giải thích lời giải mà chép nguyên công thức của một bước, lời giải thích có thể bị ẩn nhầm kèm lời báo có số chưa kiểm chứng. Số liệu do SimLab tính vẫn hiện đầy đủ; bản sau sẽ sửa.

**Điểm nổi bật trong app**

- Bài mới: Chuyển động tròn đều, Sóng dừng trên dây, Điện trường của điện tích điểm và Tế bào nhân sơ, nhân thực.
- Thư viện chọn được Lớp 10, 11, 12 theo sách Kết nối tri thức.
- Phòng thí nghiệm nay tên là Virtual Lab.
- Science Studio có hướng dẫn Cách học.

**Bằng chứng**

- devStart: issue #37 (kế hoạch 0.8.0) tạo lúc 2026-10-22T03:56:04Z (gh issue view 37); người dùng gắn approved ngày 26/10/2026; 10 issue con #68–#77 gắn approved cùng ngày
- Khoảng commit: sau ee8aaff (PR #39, ghi 0.7.1 đã phát hành) đến main 69b446d; 185 commit không phải commit gộp (git rev-list --no-merges --count ee8aaff..69b446d)
- firstCommit: 39bfd01 2026-10-22T23:06:49+07:00 'test(e2e): hw3d runs with reduced motion so the overload ladder cannot swap it to 2D'; lastCommit: a871bfd 2026-10-28T15:18:56+07:00 'fix(ai): "bỏ qua ma sát" no longer sets the collision's impact offset b to 0'
- (f) dấu "Đã học" cho mọi chủ đề đã mở: PR #79, gộp 18b6a5c 2026-10-26T12:52:42Z (issue #68)
- (g1) dữ liệu xếp lớp theo mục lục SGK Kết nối tri thức, sinh bằng scripts/data/gen\_curriculum\_kntt.py: PR #82, gộp 70b5b7c 2026-10-26T12:12:20Z (issue #71); docs/DATA\_REVIEW.md mục 12 và KNTT-1 … KNTT-11, đang chờ giáo viên duyệt
- (i1) đồ thị Vật lí đọc được ở 1366×768, test bố cục tests/e2e/layout.spec.ts: PR #81, gộp e9c5f3b 2026-10-26T17:33:59Z (issue #69)
- (j) hướng dẫn "Cách học" trong Science Studio: PR #83, gộp 41fbaee 2026-10-26T18:06:52Z (issue #72)
- (a) Chuyển động tròn đều (VL10 Bài 31–32), nhãn nhóm đơn vị (rad/s khác Hz, vòng/s, vòng/phút), cảnh báo "không dùng tới" trong bảng đọc đề: PR #87, gộp 3c728d1 2026-10-26T18:53:00Z (issue #74); DATA\_REVIEW UCM-1 … UCM-5
- Sinh (a) Tế bào nhân sơ và nhân thực, bản 2D (SH10 Bài 7–8): PR #88, gộp aeb52dd 2026-10-26T19:14:39Z (issue #77); DATA\_REVIEW CELL3D-1 … CELL3D-5
- (g2) thanh Lớp 10 · 11 · 12 · Tất cả trong thư viện, trang chủ và bước làm quen: PR #86, gộp c621f3f 2026-10-26T19:59:13Z (issue #71)
- (k) "Phòng thí nghiệm" thành "Virtual Lab" (chỉ chữ hiển thị, quyết định của chủ dự án 23/10/2026 ghi trong CLAUDE.md): PR #91, gộp f904250 2026-10-26T21:29:52Z (issue #73)
- (b) Sóng dừng trên dây (VL11 Bài 13), nút "Dùng fₙ": PR #90, gộp 006f519 2026-10-26T22:07:30Z (issue #75); DATA\_REVIEW SWV-1 … SWV-8
- (d) Điện trường của điện tích điểm (VL11 Bài 16–18), bộ lọc số AI đọc được số mũ chỉ số trên và so sánh tương đối, cảnh báo dấu điện tích: PR #89 (7 lượt duyệt; phạm vi cuối của bộ lọc ghi trong bình luận PR #89), gộp 32a9378 2026-10-27T06:15:14Z (issue #76)
- (i2) rà soát toàn bộ giao diện trước demo, làm sớm từ 27/10/2026 theo lựa chọn của chủ dự án (213 ảnh chụp, 54 nhóm gợi ý UI-01…UI-54, issue #70); mỗi PR duyệt bằng nhiều agent, CI 8/8 trước khi gộp: PR #93 gộp f5f0a35 2026-10-27T13:14:41Z; #94 cc38c21 2026-10-27T13:37:11Z; #95 b05f0e4 2026-10-27T14:46:11Z; #96 2bec769 2026-10-27T15:34:46Z; #99 db2abbb 2026-10-27T16:00:35Z; #98 5a5a573 2026-10-27T22:56:12Z (3 lượt duyệt); #102 5f23c4e 2026-10-28T00:36:08Z; #97 80342ab 2026-10-28T00:54:14Z (4 lượt duyệt; bộ lọc số AI giữ bằng main cộng các số do engine in ra, bản đọc TeX mới bị bỏ vì lỏng hơn main); #101 45d2514 2026-10-28T06:10:42Z; #100 0daaa31 2026-10-28T06:33:48Z
- Lỗi cũ "bỏ qua ma sát" đọc thành độ lệch tâm b = 0 ở bài va chạm (người dùng đồng ý sửa 28/10/2026): PR #103, gộp 69b446d 2026-10-28T08:53:05Z; quy tắc c\|b chỉ áp cho tham số có thứ nguyên cản; đề mẫu vc-04 trong tests/golden/physics.json
- Tài liệu Store: PR #56 (bản nộp 0.7.1 và 8 ảnh chụp đã gửi Partner Center ngày 26/10/2026), gộp 8ec9da5 2026-10-28T08:29:54Z; không đổi app
- Bảng của AI Teacher (dòng nguồn, chữ phụ đề, cắt câu giữa chừng, thấy trong bản ghi hình 26/10/2026): PR #55, gộp d6f9fec 2026-10-26T00:17:07Z
- Phụ thuộc có lỗ hổng: PR #48 tokio 1.53.3 (RUSTSEC-2026-0386), gộp 4321eb9 2026-10-23T15:51:45Z; PR #51 undici 8.12.3 và zod 4.6.7 (npm audit), gộp f7eb477 2026-10-24T05:12:59Z; dependabot PR #45, #49, #27, #53, #28, #26 gộp 24/10/2026
- Chỉ đổi CI và E2E, không đổi app: PR #40, #41, #42, #43, #44, #46, #47, #50, #84 (ci.yml), #85 (release.yml)
- merged: PR #92 gộp cd6cdd6 2026-10-28T13:47:27Z (gh pr view 92); không có tag hay GitHub Release 0.8.0; nội dung gộp vào 0.8.1 (issue #194)

### 0.7.1 (Đã phát hành)

Science Studio chuyển vào trong Phòng thí nghiệm (một lối vào cho mỗi chủ đề). Cả 11 bài Sinh học 3D đẹp và rõ hơn: bảy bài được vẽ lại, bốn bài quần thể có khung cảnh 3D riêng; không số liệu nào của mô hình bị đổi.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 22/10/2026 từ main @ 49c4d6a (lượt Release 39769849056). Phần web và phần lõi cùng số 0.7.1, nên ứng dụng 0.7.0 được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống).
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 20/10/2026 20:12 | `2026-10-20T20:12:42+07:00` |
| Commit đầu tiên | 20/10/2026 20:12 | `2026-10-20T20:12:42+07:00` |
| Commit cuối cùng | 22/10/2026 14:11 | `2026-10-22T14:11:19+07:00` |
| Gộp vào nhánh (merge) | 22/10/2026 16:57 | `2026-10-22T09:57:27Z` |
| Dựng bộ cài (GitHub Actions) | 22/10/2026 18:40 | `2026-10-22T11:40:17Z` |
| Phát hành (GitHub Release) | 22/10/2026 18:40 | `2026-10-22T11:40:31Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Nút Science Studio ở đầu thư viện chủ đề và trong Tìm nhanh (Ctrl+K).
- Chủ đề có bài hướng dẫn (Rơi tự do, Thư viện phản ứng đã kiểm chứng, Nguyên phân) có nút Học theo bài ở bảng bên phải.
- Bốn bài quần thể có khung cảnh 3D ngoài trời riêng: Hardy–Weinberg (con vật mang màu kiểu gen, hũ vốn gen, đi qua từng thế hệ), Phiêu bạt di truyền (mỗi lần chạy là một hòn đảo, có cờ khi chỉ còn một alen), Tăng trưởng logistic (đàn trong hàng rào, cột đo có vạch K, thanh thời gian vẽ đường N(t)), Con mồi – vật ăn thịt (hai loài trên đồng cỏ, hai ống đo và bảng quỹ đạo pha). Bấm vào con vật hay cột đo để xem thẻ giải thích; ba bài sau còn đưa hình tới gần chỗ đã bấm.

**Cải tiến**

- Mọi bài Sinh học 3D có sân khấu mới: nền dải màu, ánh sáng kiểu phòng chụp, vật liệu riêng cho màng, nhiễm sắc thể, ADN, protein, thủy tinh và chất lỏng. Ở chất lượng Cao trên máy có card đồ họa rời còn có bóng đổ thật, bóng ở chỗ khuất và ánh sáng nổi.
- Nguyên phân và Giảm phân 3D: nhiễm sắc thể to và có khối hơn, thoi phân bào trong mờ, màng tế bào và màng nhân có viền rõ trên nền sáng; nhãn không bao giờ đè lên nhiễm sắc thể.
- ADN → mARN → Protein và Đột biến điểm 3D: chuỗi xoắn có mạch khung liền và cặp bazơ bo tròn, ARN pôlimeraza và ribôxôm trong suốt, tARN hình chữ L; khi Theo dõi dịch mã, máy quay tới gần ribôxôm.
- Di truyền Mendel 3D thành bàn thí nghiệm: khay Punnett có ô, ống đong cho tỉ lệ kiểu hình, đủ 16 kiểu gen ở góc nhìn Bảng Punnett, mỗi số đếm của lần tạo ngẫu nhiên có ghi tên nhóm. Động học enzyme 3D đặt trong bể kính.
- Khuếch tán & thẩm thấu 3D: bể kính hai ngăn có màng và lỗ thật, ống chữ U có mặt khum, thước có vạch khắc; bể và màng dễ thấy trên nền sáng.

**Sửa lỗi**

- Thẩm thấu 3D: đáy mặt khum nay đúng bằng mực chất lỏng của mô hình, nên đọc ở đáy mặt khum ra đúng số.
- Động học enzyme 3D: hạt sản phẩm mới chỉ đi ra từ phức hợp enzyme–cơ chất (ES), không bao giờ từ phức hợp có chất ức chế (ESI).
- Đột biến điểm 3D: dấu “chuỗi kết thúc sớm” chỉ hiện khi bộ ba kết thúc thật sự đến sớm, không hiện khi chỉ mất trọn một bộ ba.
- Dịch mã 3D: màu bazơ của mARN và tARN không còn nhạt đi.
- Ở chất lượng Cao trên máy có card đồ họa rời, nền, màng tế bào và bóng dưới tế bào có đúng màu như ở các mức khác.
- Science Studio: tab môn Vật lý nay ghi “Vật lý” như tên môn ở mọi chỗ khác trong app (trước đây ghi “Vật lí”).

**Bảo mật**

- Phần lõi của ứng dụng dùng bản mới của thư viện kiểm tra chứng chỉ khi kết nối Internet.

**Hiệu năng**

- Các hiệu ứng ánh sáng nặng chỉ bật ở chất lượng Cao trên máy có card đồ họa rời; máy dùng đồ họa tích hợp không bị nâng mức và không có các hiệu ứng này, mức Thấp vẫn dùng hình 2D.

**Thay đổi**

- Trang mở đầu chỉ còn Phòng thí nghiệm và AI Teacher; Science Studio mở từ trong Phòng thí nghiệm, cạnh thư viện chủ đề.
- Ở chủ đề Rơi tự do, Dự đoán trước dẫn sang bài Science Studio thay vì có một phần dự đoán thứ hai.

**Vấn đề đã biết**

- Bản này đổi phần lõi, nên máy đã cài 0.7.0 cần cài bộ cài mới (không cập nhật được trong app).
- Khi quần thể đông hơn số hình vẽ được, mỗi hình ứng với nhiều cá thể và số hình được làm tròn; góc hình ghi rõ “1 hình = … cá thể”. Con vật, cây cỏ và chuyển động chỉ là minh họa.
- Lời giải thích mới đi kèm các hình 3D đang chờ giáo viên duyệt; số liệu vẫn do mô hình của bài tính.

**Điểm nổi bật trong app**

- Science Studio nằm ngay trong Phòng thí nghiệm, mở được từ chủ đề đang học.
- Bảy bài Sinh học 3D được vẽ lại đẹp và rõ hơn: ánh sáng mới, nhiễm sắc thể, chuỗi xoắn ADN, protein, thủy tinh và chất lỏng trông có khối thật.
- Bốn bài quần thể (Hardy–Weinberg, phiêu bạt di truyền, tăng trưởng logistic, con mồi – vật ăn thịt) có khung cảnh 3D riêng: đồng cỏ, đảo, con vật và cột đo; số con vẽ ra lấy từ mô hình của bài.
- Hình 3D khớp với mô hình hơn: mặt khum ở thẩm thấu đúng mực, sản phẩm enzyme chỉ ra từ phức hợp ES, dấu kết thúc sớm chỉ hiện khi chuỗi thật sự dừng sớm.
- Hiệu ứng đẹp nhất chỉ bật trên máy có card đồ họa rời; máy yếu vẫn dùng được như trước và có hình 2D.

**Bằng chứng**

- Quyết định của chủ dự án 20/10/2026: giữ tên Science Studio, bỏ thẻ Science Studio ở trang mở đầu (ghi trong CLAUDE.md, docs/ARCHITECTURE.md §3f)
- Science Studio trong Phòng thí nghiệm (PR #35): 61258ea 2026-10-20T23:03:28+00:00 'feat(studio): embed guided lessons in lab'; tiếp theo 9fb3061 (mở bài từ chủ đề, bỏ dự đoán trùng) và a5661cb (test)
- PR #35 mở 21/10/2026; 9be792c: vite 8.3.4 (npm audit); fbde966: rustls-webpki 0.103.16, webpki-root-certs 1.0.10 (cargo audit); phần lõi lên 0.7.1 theo quyết định của người dùng 21/10/2026
- firstCommit: c3cab4c 2026-10-20T20:12:42+07:00 'feat(3d): GPU class and post-processing flags in the quality table', commit đầu của phần Sinh học 3D trên nhánh feat/0.7.1 (sớm hơn 61258ea của PR #35); 46 commit c3cab4c … 8b6cc69, rồi gộp origin/main (b6d7298) ở 3bdb73a
- PR #35 đã gộp vào main lúc 2026-10-21T03:35:48Z (gh pr view 35, merge commit b6d7298); 22/10/2026: git fetch, origin/main vẫn ở b6d7298 và đã có trong nhánh (git log HEAD..origin/main rỗng), nên không phải gộp lại; nhánh feat/0.7.1 chưa có PR (gh pr list --head feat/0.7.1, 22/10/2026)
- Sinh học 3D: bộ công cụ c3cab4c, 5a3ddaf, c4decca, 01b1ef3, 1afbcbd; Nguyên phân và Giảm phân 9de55fc, 7079dd0; ADN → mARN → Protein và Đột biến điểm 0adba18, 4d6769b, b74758d; Mendel b97b2b5, 12f6fc1; Động học enzyme 3e3115c, 24ac90b; Khuếch tán & thẩm thấu 304ef28, ee773a0. Lời văn và hình mới: docs/DATA\_REVIEW.md mục 30–34 (M3D-33/34, MEI3D-15, DOG3D-11/12, MUT3D-5, MEN3D-6/7, ENZ3D-7/8, TRA3D-7 … 11, đang chờ duyệt); số đo từng mức chất lượng: docs/PERFORMANCE.md; nhật ký: docs/PROGRESS.md các hàng 0.7.1-\*
- Bốn bài quần thể 3D trên nhánh feat/0.7.1: bộ công cụ 0b4970f (chọn hình, dáng nghỉ, ánh sáng ngoài trời), 2f135f1 (cận cảnh, nhãn gọi tên); Hardy–Weinberg 1f51d5d, 5b9efef; Phiêu bạt di truyền fdfeecb, 6232792; Tăng trưởng logistic b5852b5, ccfc01e; Con mồi – vật ăn thịt 6a8b391, a3d8a97. Lời văn mới: docs/DATA\_REVIEW.md mục 35–42 (HW3D-1 … 8, DRF3D-1 … 7, LOG3D-1 … 6, LV3D-1 … 5, đang chờ duyệt); mục 43 gom danh mục duyệt của 0.7.1
- bd95467: E2E Nguyên phân 3D bền hơn khi máy chạy thử bận, ngân sách hiệu năng không đổi
- lastCommit: 2b069b6 2026-10-22T14:11:19+07:00 'perf(3d): software WebGL leaves out the look's accents', commit mã cuối của bản (sau 7f35c78 'fix(studio): subject tab says "Vật lý"…' và dafff80); commit tài liệu và gộp đến sau
- PR #34 (ghi 0.7.0 đã phát hành) gộp vào main 2026-10-22T09:18:07Z (0a89fa5); gộp main vào feat/0.7.1 ở 357e866, các tệp sinh ra được tạo lại bằng npm run release-notes, không sửa tay
- dafff80: E2E bốn bài quần thể 3D chỉ đọc vị trí khi camera đã dừng (hook moving() của Bio3DCanvas); lỗi CI lv3d "Mặt phẳng pha" và logistic3d 17,27 \< 19,17 tái hiện được trên máy khi làm chậm khung hình 400 ms; không điều kiện kiểm tra nào bị nới
- Bài đo @perf nguyên phân 3D trên CI (dafff80): p95 200 / 216,7 / 216,6 ms \> 150. Đo trên cùng một máy (SwiftShader, máy chủ dev chạy sẵn): 0.7.0 p95 66,7 ms, 0.7.1 83,3 ms. 2b069b6: Quality3D.accents — chỉ khi WebGL chạy bằng phần mềm mới bỏ đèn phụ + đèn viền, mặt sau sáng mờ của vỏ trong suốt và clear coat của bài phân bào; sau đó p95 66,6–66,7 ms (docs/PERFORMANCE.md). GPU tích hợp và GPU rời giữ nguyên vẻ 0.7.1
- PR #38 gộp 2026-10-22T09:57:27Z (49c4d6a), CI 8/8 đạt trên PR ở 357e866; CI trên main ở 49c4d6a: job E2E lần 1 hỏng ở bài @perf (p95 216,6 / 216,7 / 216,7 ms, máy CI dùng chung chậm hơn), chạy lại lần 2 đạt 8/8
- built: lượt Release 39769849056 (workflow\_dispatch, main, 49c4d6a), job 'Build Windows installers' xong 2026-10-22T11:40:17Z
- released: GitHub Release v0.7.1 'SimLab 0.7.1', published\_at 2026-10-22T11:40:31Z, target 49c4d6a, latest; tệp: SimLab\_0.7.1\_x64-setup.exe, SimLab\_0.7.1\_x64\_en-US.msi, web-bundle.zip, web-update.json, SHA256SUMS.txt
- web-update.json: webVersion 0.7.1, minNative 0.7.1, minRequired "" (không bắt buộc), có signature và signatureV2
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag

### 0.7.0 (Đã phát hành)

Bản cập nhật cho Sinh học 3D và sửa lỗi. Giảm phân, ADN → mARN → Protein, Đột biến điểm, Di truyền Mendel, Động học enzyme và Khuếch tán & thẩm thấu có hình 3D riêng; Nguyên phân 3D rõ và đẹp hơn. Mọi con số trong hình 3D do mô hình của bài tính. Ngoài ra sửa nhiều lỗi ở mô phỏng Vật lí, Hóa học, Sinh học, AI Teacher, bảng dạy, giọng đọc và phần cập nhật trong app.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 20/10/2026 từ main @ 433c3a9 (lượt Release 39444423723). Phần web và phần lõi cùng số 0.7.0, nên ứng dụng 0.6.x được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống).
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 19/10/2026 20:08 | `2026-10-19T20:08:43+07:00` |
| Commit đầu tiên | 19/10/2026 20:08 | `2026-10-19T20:08:43+07:00` |
| Commit cuối cùng | 20/10/2026 18:35 | `2026-10-20T18:35:27+07:00` |
| Gộp vào nhánh (merge) | 20/10/2026 21:59 | `2026-10-20T14:59:56Z` |
| Dựng bộ cài (GitHub Actions) | 20/10/2026 22:22 | `2026-10-20T15:22:28Z` |
| Phát hành (GitHub Release) | 20/10/2026 22:22 | `2026-10-20T15:22:50Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Giảm phân 3D: 12 bước từ G1 tới phân chia tế bào chất II ở tế bào động vật, có trao đổi chéo và điểm bắt chéo. Số NST, crômatit, ADN do mô hình đếm; hình 3D và hình 2D dùng cùng một lần sắp xếp ngẫu nhiên.
- ADN → mARN → Protein 3D: chuỗi xoắn kép mở ra, mARN được tổng hợp rồi ribôxôm dịch từng bộ ba. Chữ cái, bộ ba và axit amin lấy từ trình tự em nhập và bảng mã di truyền.
- Đột biến điểm 3D: ADN bình thường và ADN đột biến đặt cạnh nhau, kèm mARN và chuỗi axit amin trước và sau đột biến; chỗ nuclêôtit thay đổi và các axit amin khác nhau được tô nổi.
- Di truyền Mendel 3D: bố mẹ, giao tử, bảng Punnett và cột con lai cao theo xác suất; phần con lai ngẫu nhiên dùng cùng lần tạo ngẫu nhiên với bảng 2D.
- Động học enzyme 3D: tỉ lệ enzyme đang gắn cơ chất theo v/Vmax của công thức trong bài (làm tròn); có các dạng enzyme gắn chất ức chế và thang “1 hạt = … mM”.
- Khuếch tán & thẩm thấu 3D: số hạt mỗi ngăn theo định luật Fick ở mọi thời điểm, hạt đi qua lỗ màng; ống chữ U có thước cm và mực nước lấy từ đồ thị của bài.
- Hardy–Weinberg, Phiêu bạt di truyền, Tăng trưởng logistic và Con mồi – vật ăn thịt có hình 3D đơn giản: mỗi hình là một cá thể hoặc một nhóm cá thể (có ghi chú), số lượng lấy từ mô hình.

**Cải tiến**

- Nguyên phân 3D: mỗi crômatit co xoắn dần ngay tại chỗ, ánh sáng mới, tên bộ phận hiện trên hình, máy ảnh chuyển cảnh mượt; ở chất lượng Cao có màng nhân kép vỡ thành túi nhỏ, trung tử 9 bộ ba vi ống và túi tạo tấm tế bào.
- Mỗi bài Sinh học có nút 3D / 2D và nhớ lựa chọn; khi chất lượng hiển thị là Thấp, máy không có WebGL hoặc card đồ họa gặp lỗi, bài tự dùng hình 2D và nói lý do.
- Đồ thị ghi đơn vị ở tên trục và có đủ vạch chia; công thức dài trong Thẻ Khoa học tự thu nhỏ cho vừa khung thay vì phải cuộn ngang.
- Nút “Hỏi thầy” không còn che khung mô phỏng; nút bấm trên màn hình cảm ứng đủ lớn (≥ 40 px); chữ mờ dễ đọc hơn ở cả giao diện sáng và tối.
- Chế độ Cơ bản của các bài Sinh học giữ các thông số phụ sau nút “Thêm thông số”.

**Sửa lỗi**

- Vật lí: đổi g khi đang chạy nay chạy lại đúng ở con lắc, lò xo, mặt phẳng nghiêng, ròng rọc và đường ray (trước đây vẫn chạy theo g cũ). Sửa thêm: thời điểm gặp nhau ở chuyển động thẳng, báo lỗi khi dây con lắc sẽ bị chùng hoặc ném từ mặt đất mà không có vận tốc hướng lên, chu kì lò xo có tắt dần, máy Atwood cân bằng và kết luận của bài hạt qua hai đỉnh dốc.
- Sinh học: ống thẩm thấu báo đúng khi nhánh nước cạn, con mồi – vật ăn thịt giữ chính xác khi quần thể rất nhỏ, điểm uốn của đường logistic, tên đột biến quanh bộ ba mở đầu và chuỗi protein khi đột biến tạo bộ ba mở đầu mới.
- Hóa học: động học cân bằng tính chính xác và hình động không còn đứng hình; phương trình viết khác với phản ứng trong thư viện không còn bị gắn nhãn đã kiểm chứng; hệ số thập phân bị báo lỗi; nguyên tử trung tâm VSEPR và cấu trúc SMILES hiển thị đúng chất đang tìm.
- AI: “Giải thích” chấp nhận các số do SimLab tính; cụm từ phủ định (“không có ma sát”…) không bị đọc thành một giá trị; nút dừng dừng được câu trả lời của Gemma trong app.
- AI Teacher, bảng dạy và giọng đọc: xóa trò chuyện thì dừng câu trả lời; tra thư viện và Wikipedia dùng đúng lời em hỏi; bảng giữ đúng phép chia, lũy thừa và số thập phân; giọng đọc đọc đúng 2gh, khoảng giá trị, 0,125, đơn vị m³/s² và 5′→3′; công thức tải lỗi không làm bảng treo.
- Các từ sinh học như “túi tự sát” (lizôxôm), “tế bào tự sát”, từ tiếng Anh “sex chromosomes” và các dãy số liệu không còn bị chặn nhầm.
- Cập nhật trong app: bản đang mở không còn bị xóa trước khi khởi động lại (trước đây các chủ đề chưa mở có thể không tải được); tải gói cập nhật lớn không còn bị ngắt vì quá giờ.
- Card đồ họa có mã nhận dạng dài (ví dụ máy Windows chạy chip ARM) nay chọn được trong Cài đặt.
- Mở tệp .stemsim từ bất kỳ màn hình nào cũng hiện đúng chủ đề; phím tắt của phòng thí nghiệm chỉ hoạt động khi đang ở phòng thí nghiệm; chú thích nổi hiện trên hộp thoại; xuất CSV chỉ có ở chế độ Nâng cao; g chuẩn hiện là 9,80665; “Hướng dẫn nhanh” từ menu mở đúng phòng thí nghiệm.
- Science Studio: dự đoán và kết luận theo đúng ngôn ngữ đang chọn; bài Vật lí ở lại bước thí nghiệm sau khi chạy như hai môn kia.

**Bảo mật**

- Chụp ảnh đề bài nay cũng theo cổng an toàn và bộ lọc nội dung; khi em chọn Gemma, ảnh không bao giờ được gửi lên mạng.
- Hộp cập nhật bắt buộc và câu hỏi về tuổi hiện lại nếu bị đóng bằng phím Esc.
- Câu hỏi bị chặn ở lại ô nhập để em sửa, không còn bị lưu hay gửi đi sau đó.

**Hiệu năng**

- Hình 3D chỉ vẽ lại khi có thay đổi, chia mức chi tiết theo chất lượng hiển thị và giải phóng bộ nhớ khi rời bài; khi máy chậm, chuyển động bớt mượt nhưng số liệu vẫn giữ nguyên độ chính xác.

**Thay đổi**

- Các bài Sinh học mở bằng hình 3D; bấm 2D để quay lại hình cũ.

**Vấn đề đã biết**

- Bốn bài về quần thể (Hardy–Weinberg, Phiêu bạt di truyền, Tăng trưởng logistic, Con mồi – vật ăn thịt) mới có hình 3D đơn giản; hình 3D riêng, chi tiết như các bài khác sẽ có trong một bản cập nhật sau.
- Lời văn và cách vẽ của các hình 3D mới đang chờ giáo viên duyệt. Hình dạng, kích thước, vị trí và chuyển động trong hình 3D chỉ là minh họa; chỉ số lượng và tỉ lệ lấy từ mô hình.
- Giảm phân 3D chỉ vẽ tế bào động vật và bốn tế bào con bằng nhau (phân chia không đều ở con cái chỉ được ghi chú); chưa có giảm phân ở thực vật.
- Các vấn đề đã biết của bản 0.6.0 về Gemma và AI qua API vẫn còn (xem ghi chú 0.6.0).
- Bản Microsoft Store cần nộp gói mới và chờ Microsoft duyệt, nên người dùng Store nhận bản này muộn hơn người dùng bản tải từ GitHub.

**Điểm nổi bật trong app**

- Hình 3D mới cho Giảm phân, ADN → mARN → Protein, Đột biến điểm, Di truyền Mendel, Động học enzyme và Khuếch tán & thẩm thấu: xoay, phóng to và xem từng bước.
- Nguyên phân 3D rõ và đẹp hơn: NST co xoắn dần, tên các bộ phận hiện ngay trên hình.
- Số NST, số hạt, tỉ lệ con lai… trong hình 3D đều do mô hình của bài tính; hình dạng và chuyển động chỉ là minh họa. Máy yếu thì tự dùng hình 2D.
- Sửa nhiều lỗi ở mô phỏng Vật lí, Hóa học và Sinh học, ví dụ đổi g giữa chừng nay chạy lại đúng.
- AI Teacher, bảng dạy và giọng đọc ít lỗi hơn: đọc đúng đơn vị, xóa trò chuyện là dừng câu trả lời.

**Bằng chứng**

- firstCommit: d86c099 2026-10-19T20:08:43+07:00 'fix(physics): restart the run when g changes…', commit mã đầu tiên sau af13bc4 (ghi chú phát hành 0.6.0, sau tag v0.6.0 = feab5a8)
- lastCommit: b59cc1a 2026-10-20T18:35:27+07:00 'test(e2e): stable full runs with every biology lesson in 3D' (trước đó 825a08f: bài test hạt khuếch tán quá giờ khi chạy song song); sau đó là 745c913 'chore(lint): skip the git-ignored .agent-logs folder', 3fd363b 'chore(release): 0.7.0' (nâng phiên bản, ghi chú này) và 7f616cd 'docs(0.7.0)' (CLAUDE.md, ARCHITECTURE, USER\_GUIDE, DATA\_REVIEW, PROGRESS)
- feab5a8..b59cc1a: 87 commit trên nhánh feat/0.7, 402 tệp thay đổi (git diff --stat). Nhánh trên GitHub (origin/feat/0.7) đã tới 3773296; 825a08f, b59cc1a và commit phát hành sau chúng mới có trên máy người phát triển (20/10/2026)
- Sửa lỗi Vật lí d86c099 … 97029c9, Hóa học – Sinh học c52cd58 … 4c9fb7f, AI / bảng dạy / giọng đọc dc3112e … 25834a9, giao diện và dự án 52e0ecf … de16278, Rust 9e005c8 (gpu.rs) và b990432 (webupdate.rs); lời văn khoa học mới: docs/DATA\_REVIEW.md mục 24 và 25 (đang chờ duyệt)
- Sinh học 3D: bộ công cụ 3D dùng chung ff4f63f, d1de33b (src/ui/three, src/biology/view3d); Nguyên phân 3D 14f9423, 276656a, 6dadbd7, 353813a; Giảm phân 15ae66c; ADN → mARN → Protein 2ea45a6; Đột biến điểm 745dea0, 1a8f717; Mendel b361e3c; Động học enzyme 1c00c7c; Khuếch tán & thẩm thấu f302cff. Lời văn và hình mới: docs/DATA\_REVIEW.md mục 26–28 và các dòng M3D-25 … 32, MEI3D, DOG3D, MUT3D, MEN3D, ENZ3D, TRA3D (đang chờ duyệt)
- Bốn bài quần thể (Hardy–Weinberg, phiêu bạt di truyền, tăng trưởng logistic, con mồi – vật ăn thịt) có hình 3D đơn giản từ bộ công cụ chung (6a49c5d, bd23ab3); hình 3D riêng như bảy bài kia chưa làm
- GitHub: không có PR nào từ nhánh feat/0.7 (gh pr list --head feat/0.7, 20/10/2026); chưa có lượt Release, tag hay GitHub Release cho 0.7.0
- PR #32 gộp 2026-10-20T14:59:56Z (433c3a9), CI 8/8 đạt trên PR (job E2E chạy lại một lần: bài đo hiệu năng @perf dao động trên máy CI dùng chung)
- built: lượt Release 39444423723 (workflow\_dispatch, main, 433c3a9), job 'Build Windows installers' xong 2026-10-20T15:22:28Z
- released: GitHub Release v0.7.0 'SimLab 0.7.0', published\_at 2026-10-20T15:22:50Z, target 433c3a9 (gh api …/releases/latest)
- web-update.json: webVersion 0.7.0, minNative 0.7.0, minRequired "" (không bắt buộc), có signature và signatureV2
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag

### 0.6.0 (Đã phát hành)

Bản lớn: Science Studio mới với bài học có hướng dẫn cho Hóa học, Sinh học, Vật lí và trang Soạn bài. AI Teacher giảng trên cả bảng, có “Khoanh để hỏi”, dùng được chương trình AI em tự cài trên máy (Ollama, LM Studio, llama.cpp), dùng kết quả do SimLab tính và nói rõ điều gì chưa kiểm chứng. Ngoài ra có mô phỏng Nguyên phân 3D, Gemma có thêm lớp bảo vệ trên card đồ họa tích hợp và nhiều sửa lỗi bảo mật.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Phát hành 19/10/2026 từ main @ feab5a8 (lượt Release 39246720932). Phần web và phần lõi cùng số 0.6.0, nên ứng dụng 0.5.x được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống).
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 13/10/2026 22:42 | `2026-10-13T22:42:01+07:00` |
| Commit đầu tiên | 13/10/2026 22:42 | `2026-10-13T22:42:01+07:00` |
| Commit cuối cùng | 19/10/2026 10:25 | `2026-10-19T10:25:02+07:00` |
| Gộp vào nhánh (merge) | 19/10/2026 17:30 | `2026-10-19T10:30:25Z` |
| Dựng bộ cài (GitHub Actions) | 19/10/2026 18:58 | `2026-10-19T11:58:19Z` |
| Phát hành (GitHub Release) | 19/10/2026 18:58 | `2026-10-19T11:58:38Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Science Studio (trang mở đầu → thẻ “Science Studio”): bài học có hướng dẫn theo các bước Dự đoán → Thí nghiệm → Quan sát → Giải thích → Kết luận → Báo cáo. Vật lí: rơi tự do, thả từ độ cao gấp đôi và so sánh hai lần chạy A và B. Hóa học: bàn thí nghiệm ảo nhận biết ion Cl⁻ bằng dung dịch AgNO₃. Sinh học: Nguyên phân 3D, tìm kì mà NST kép xếp hàng ở mặt phẳng xích đạo và tìm bộ phận tế bào theo chức năng. Mọi số đo do mô phỏng tính; hiện tượng và phương trình hóa học chép từ thư viện phản ứng của SimLab.
- Soạn bài trong Science Studio: tạo, sửa, nhân bản, xóa và xem trước bài học cho ba môn; nhập và xuất tệp bài học. Chỉ chọn được những gì mô phỏng chạy được; bài soạn lưu trên máy này và luôn ghi “chưa được kiểm duyệt”.
- Báo cáo bài học trong Science Studio: xem trước, sao chép hoặc lưu thành tệp, với số đo của mô phỏng tách riêng khỏi phần em viết; bài đang làm được giữ lại khi mở lại app. Nút “Hỏi thầy” mở AI Teacher với câu hỏi viết sẵn; thầy chỉ thấy số đo và ghi chú của bài khi em bật “Lấy thông tin từ màn hình”.
- Mô phỏng Nguyên phân 3D cho tế bào động vật và thực vật: 7 bước, phát/tạm dừng/từng bước, xoay, chọn một bộ phận để đọc chức năng, có Thẻ Khoa học riêng.
- Thẻ 'Kết quả do SimLab tính' khi câu hỏi có phương trình hóa học: bộ cân bằng của SimLab giải phương trình, AI chỉ giải thích.
- Nút 'Gợi ý từng bước', và nút 'Xem mô phỏng' dưới câu trả lời khi câu hỏi nêu đúng tên một chủ đề có mô phỏng.
- Nút 'Dừng' để dừng câu trả lời đang viết, với Gemma lẫn AI trực tuyến.
- SimLab nhắc khi đề bài có thể còn thiếu số liệu, và liệt kê các con số AI tự đưa ra mà chưa ai cho (chưa kiểm chứng).
- Cảnh báo khi bật giọng đọc mà máy không có giọng tiếng Việt.
- Hộp 'SimLab đã được cập nhật' cho biết điểm mới sau khi cập nhật, và trang 'Lịch sử phiên bản' trong Cài đặt.
- “Khoanh để hỏi” trên bảng: khoanh, gạch chân hoặc chạm vào chỗ muốn hỏi rồi bấm “Hỏi thầy chỗ này”. App đọc đúng chữ, công thức và nhãn hình đang có trên bảng; câu trả lời hiện trong khung chat và bài giảng chờ đến khi bấm “Quay lại bài giảng”. Chỗ không có chữ chỉ được gửi dạng ảnh cho AI đọc ảnh chạy trên máy, không lên mạng.
- Cài đặt → “AI trên máy khác”: tìm, kiểm tra và chọn chương trình AI em tự cài trên máy (Ollama, LM Studio, llama.cpp hoặc máy chủ kiểu OpenAI) cho AI Teacher, “Phân tích đề” và “AI diễn giải”. Chỉ dùng địa chỉ trên chính máy; khi chương trình lỗi, app nói rõ và không tự gửi câu hỏi lên mạng; mô hình cloud của Ollama bị từ chối.
- Phóng to, thu nhỏ bảng (1–2×) và nút “Vừa khung”; chữ đã viết không đổi chỗ.
- Nguyên phân 3D: nút “Hỏi thầy về bộ phận này” mở AI Teacher với câu hỏi viết sẵn về bộ phận đang chọn.
- Trên ứng dụng desktop, câu trả lời của AI trực tuyến (Gemini, Claude, Groq) hiện dần trong khi đang viết.

**Cải tiến**

- Với AI trực tuyến, AI Teacher được hướng dẫn giảng theo trình tự: mục tiêu, giải thích đơn giản, ví dụ, các bước có lý do, một lỗi hay gặp. Gemma được dặn trả lời thẳng câu hỏi trước rồi giải thích ngắn, có lý do. Câu trả lời về khái niệm được dặn kết thúc bằng một câu hỏi kiểm tra (trừ Gemma trên card đồ họa tích hợp, để câu trả lời ngắn); Gemma 1B thường chưa làm theo (khoảng 1/5 câu trả lời khi đo).
- Thầy đọc đúng chữ đang viết trên bảng; tạm dừng giữa câu thì đọc lại câu đó; đọc ký hiệu đúng hơn (2n, \[S\], (aq), mũi tên phản ứng).
- Khi giọng đọc gặp lỗi, giọng dự phòng đọc tiếp từ đoạn chưa nghe, không đọc lặp.
- Gemma trả lời đúng ý hơn và bắt đầu nhanh hơn; câu trả lời lẫn chữ nước ngoài ít hơn hẳn (50 % → 7 %) và viết méo thuật ngữ cũng ít hơn (19 % → 4,8 %), nhưng vẫn còn (đo với Gemma 1B trên 42 câu hỏi; câu trả lời dài hơn trước).
- Tìm ghi chú kiến thức hợp với câu hỏi tốt hơn; ghi chú lạc đề không được gửi cho AI.
- Giọng đọc trên máy: âm lượng giữa các đoạn như nhau, tiếng đầu tiên đến sớm hơn, ngắt nghỉ theo câu và mệnh đề, không cắt giữa số và đơn vị; trước ý chính có một quãng nghỉ ngắn.
- Đọc đúng hơn nhiều ký hiệu khoa học: MeV, MPa, đơn vị mét vuông/mét khối, cấu hình electron, mũi tên phản ứng, "tan" trong hòa tan.
- Bảng chỉ trình bày nội dung bài học: phần suy nghĩ nội bộ của AI, câu lặp lại lời nhắc, dòng nguồn và ký hiệu định dạng thừa không được viết lên bảng hay đọc to; lời chào chỉ được nói, không viết.
- Thầy dùng cả bảng: mỗi bảng được chia theo nội dung (một, hai hoặc ba cột), phần không vừa xuống một dải ngang cả bảng, công thức dài viết thành nhiều dòng; không có chữ đè lên nhau khi đổi cỡ cửa sổ hay phóng to.
- Lỗi AI được nói bằng lời dễ hiểu (hết lượt, sai khóa, mất mạng, chương trình trên máy chưa mở…), dòng “gửi tới” nêu đúng nơi câu hỏi sẽ được gửi, và nhà cung cấp dự phòng chỉ trả lời khi nhà cung cấp chính hết lượt hoặc hết tiền.

**Sửa lỗi**

- Gemma có thể làm treo card đồ họa tích hợp và khiến máy khởi động lại: nay sau một lỗi card, Gemma dừng tới khi mở lại app; card tích hợp dùng lời nhắc ngắn hơn; câu trả lời bị treo được tự dừng.
- Khi bật giọng đọc, bài giảng trên bảng có thể dừng sau câu đầu tiên.
- Giọng đọc chạy trên máy không bao giờ nạp lại vào card đồ họa vừa gặp lỗi; khi card lỗi, giọng chuyển sang CPU.
- Bút của thầy có thể vẫn viết trên bảng cũ khi chuyển sang bảng khác: nay mỗi lượt giảng chỉ viết trên bảng của nó, và quay lại bảng cũ thì phần đã viết vẫn còn.
- “Viết tiếp” không còn ẩn hay đảo các dòng đã viết và không để lại phần dở dang.
- Giữ phím Enter không còn gửi câu hỏi đang gõ trong ô chat.

**Bảo mật**

- Quy trình phát hành chặt hơn: chỉ phát hành mã đã có trên nhánh chính, bước ký số chạy riêng, mọi công cụ tự động được ghim đúng phiên bản; bật quét bí mật và cảnh báo thư viện có lỗ hổng.
- Liên kết do AI viết không còn bấm được, và cửa sổ app không mở trang web lạ bên trong.
- Tài liệu và ghi chú đưa cho AI được đánh dấu là dữ liệu tham khảo, không phải lệnh.
- Giới hạn lượt AI mỗi ngày chắc chắn hơn (mặc định 100 lượt).
- Mô hình Gemma và giọng đọc trên máy luôn tải đúng một phiên bản đã ghim.

**Hiệu năng**

- Không tra Wikipedia khi Gemma đã có ghi chú phù hợp trong thư viện.

**Thay đổi**

- Phiên bản 0.6.0 thay đổi cả phần lõi: máy đang dùng 0.5.x cần tải bộ cài mới một lần.

**Vấn đề đã biết**

- Gemma 1B vẫn hay sai kiến thức và có lúc khen câu trả lời sai của học sinh; hãy kiểm tra lại bằng mô phỏng hoặc sách.
- Chưa đánh giá cách giảng với Gemini, Claude hoặc Groq thật (chưa có khóa để thử).
- Mô tả các kì của Nguyên phân 3D đang chờ giáo viên duyệt.
- Bản Microsoft Store cần nộp gói mới và chờ Microsoft duyệt, nên người dùng Store nhận bản này muộn hơn người dùng bản tải từ GitHub.
- Các lớp bảo vệ mới cho Gemma trên card đồ họa tích hợp chưa được thử lại trên một card tích hợp thật.
- Trên máy không có card đồ họa rời, giọng đọc trên máy chạy bằng CPU và chậm hơn lời nói nên có quãng chờ giữa các đoạn; ở bản này quãng chờ còn dài hơn trước (trung vị 7,3 s → 8,4 s mỗi câu, đo trên 19 câu).
- Giọng MMS không có ngữ điệu, cảm xúc thật; chưa có người nghe chấm độ tự nhiên.
- “Khoanh để hỏi”, AI trên máy khác, câu trả lời hiện dần và nút “Hỏi thầy” của Science Studio mới chỉ được thử với dịch vụ giả lập: chưa thử với khóa API thật hay Ollama, LM Studio, llama.cpp thật; ảnh vùng khoanh chưa được thử trên ứng dụng desktop.
- SimLab không chọn được card đồ họa cho chương trình AI trên máy khác; chọn trong chính chương trình đó.
- Nội dung bài học của Science Studio (mục tiêu, câu hỏi, gợi ý, kết luận tham khảo), thư viện phản ứng hóa học và mô tả kì, bộ phận tế bào của Nguyên phân 3D đang chờ giáo viên duyệt; Studio ghi “chưa được kiểm duyệt” cạnh những phần này.
- Science Studio mới có một bài cho mỗi môn, và Soạn bài chỉ tạo được bài trên các mô phỏng đó: rơi tự do (Vật lí), các phản ứng tạo kết tủa có trong thư viện (Hóa học), Nguyên phân 3D (Sinh học).

**Điểm nổi bật trong app**

- Science Studio mới: mỗi môn Hóa học, Sinh học, Vật lí có một bài học có hướng dẫn (dự đoán, thí nghiệm, quan sát, giải thích, báo cáo), và trang Soạn bài để tự tạo thêm bài.
- “Khoanh để hỏi”: khoanh chỗ em chưa hiểu trên bảng rồi hỏi thầy đúng chỗ đó.
- Thầy dùng cả bảng: bảng chia cột theo nội dung, công thức dài viết thành nhiều dòng, chữ không đè lên nhau.
- Dùng được chương trình AI em tự cài trên máy (Ollama, LM Studio, llama.cpp); khi chương trình lỗi, câu hỏi không tự bị gửi lên mạng.
- AI trả lời trung thực hơn: con số do SimLab tính, số AI tự đưa ra được ghi là chưa kiểm chứng, và lỗi được nói bằng lời dễ hiểu.

**Bằng chứng**

- firstCommit: 511345d 2026-10-13T22:42:01+07:00 'fix(security): release integrity…' (G1), commit đầu sau tag v0.5.2 (c25ad9d)
- Nâng phiên bản: 0ec0577 2026-10-14T00:14:16+07:00 'chore(release): 0.6.0 (web + native)' — package.json 0.5.2 → 0.6.0; tauri.conf.json, Cargo.toml 0.5.1 → 0.6.0
- lastCommit: abc9e0c 2026-10-19T10:25:02+07:00 'docs(release-notes): unreleased 0.6.0 notes for the G8 work; PROGRESS row with test numbers' = đầu PR #21 (origin/feat/teacher-board-runtime); commit mã cuối của G8: 051816b 2026-10-19T10:02:17+07:00. Science Studio chưa được commit nên không có trong lastCommit
- PR #20 'Audit G0–G5: security, GPU safety, AI Teacher teaching, 3D mitosis (0.6.0)' mở lúc 2026-10-13T19:05:41Z, chưa gộp
- Các commit f527f18..8a3c48d (98 commit, gồm commit gộp phần giọng đọc 10d35e0 và các sửa lỗi rà soát cuối) đã được đẩy lên PR #20 ngày 14/10/2026
- built: không có lượt release.yml nào cho nhánh này; chỉ có lượt 'Security checks' trên PR (2026-10-13T19:05:44Z). AUDIT ghi bản release dựng trên máy người phát triển báo app\_info = 0.6.0
- Mô tả PR #20: chưa dựng bộ cài Windows; bản Store cần nộp lại gói mới
- Gemma quality: docs/TEACHING\_EVAL.md (2026-10-14): key facts 31.3 % (0.5.2 prompt and decoding) -\> 47.7 % (v2 prompt, answer-only decoding); answers with foreign script 50 % -\> 7 %; corrupted terms 19 % -\> 4.8 %; first piece p50 1.90 s -\> 0.91 s; answer length 810 -\> 1047 characters. The blind AI judge still flagged language problems in 31 % of v2 answers; check question in 18.8 % of concept/misconception answers.
- Voice: docs/VOICE\_BENCHMARK.md §6 (2026-10-14): 19 sentences on the CPU, legacy vs natural pipeline: loudness spread 2.47 -\> 0 dB, first sound 4.07 -\> 3.22 s, waits between pieces per sentence (median) 7.3 -\> 8.4 s, no dropped/reordered words in either; RTF about 2 on the CPU in both modes. Nobody has listened to it yet (no naturalness rating).
- Gemma safeguards on integrated graphics (GPU-01): not retested on an integrated card after the fix (docs/AUDIT\_2026-10-13.md G2, 1B on AMD 780M: 'Không đo lại').
- G8: 120 commit 895ecf6..051816b (14/10–19/10/2026) trên feat/teacher-board-runtime, gồm nhánh gộp feat/local-ai-runtime (9a49b83, aac007a); đường dẫn dữ liệu mới và điều cần xác nhận: docs/AI\_TUTOR.md 'Where data goes', docs/LEGAL\_COMPLIANCE.md mục 2f
- G8 AI paths: docs/AI\_COMPATIBILITY.md (checked 2026-10-19) — every row is unit/E2E-tested against fakes or implemented only; none verified with a real provider key or a real local runtime
- PR #21 'G8: board shows only lessons, circle to ask, whole board, local AI runtimes, pen fix, honest AI connections' mở lúc 2026-10-19T03:48:53Z, nhánh feat/teacher-board-runtime, đầu abc9e0c, chưa gộp (gh pr list, 19/10/2026)
- Science Studio: docs/work-log/2026-10-19-S1-core-physics.md, -S2-chemistry, -S3-biology, -S3b-biology-finish, -S4-authoring, -S5-ai-report và -release-prep; nhánh feat/science-studio trên máy người phát triển (đã stage, chưa commit); nội dung khoa học mới: docs/DATA\_REVIEW.md mục 20–23 (đang chờ duyệt)
- PR #20 gộp 2026-10-19T09:14:09Z (a3b832d); PR #22 gộp 2026-10-19T09:45:44Z (c051a5e, kéo theo #21); PR #29 gộp 2026-10-19T10:00:56Z (cae3487); PR #30 gộp 2026-10-19T10:30:25Z (feab5a8), CI 8/8 đạt trên PR và trên main @ feab5a8
- built: lượt Release 39246720932 (workflow\_dispatch, main, feab5a8), job 'Build Windows installers' xong 2026-10-19T11:58:19Z
- released: GitHub Release v0.6.0 'SimLab 0.6.0', published\_at 2026-10-19T11:58:38Z, target feab5a8 (gh api …/releases/latest)
- web-update.json: webVersion 0.6.0, minNative 0.6.0, minRequired "" (không bắt buộc), có signature và signatureV2
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag

### 0.5.2 (Đã phát hành)

Giao diện đẹp và dễ dùng hơn: tìm nhanh bằng Ctrl+K, Gemma trả lời hiện dần từng chữ, ghim quỹ đạo để so sánh. Đây là bản cập nhật phần giao diện; bộ cài đi kèm mang số 0.5.1.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: chỉ cập nhật phần web (bộ cài giữ số phiên bản lõi cũ).
- Ghi chú trạng thái: Chỉ nâng phần web (package.json 0.5.2); phần lõi giữ 0.5.1, nên bộ cài kèm Release mang số 0.5.1. Đây cũng là lần đầu các thay đổi của 0.5.1 đến tay người dùng.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 13/10/2026 20:14 | `2026-10-13T20:14:02+07:00` |
| Commit đầu tiên | 13/10/2026 20:14 | `2026-10-13T20:14:02+07:00` |
| Commit cuối cùng | 13/10/2026 21:38 | `2026-10-13T21:38:33+07:00` |
| Gộp vào nhánh (merge) | 13/10/2026 21:38 | `2026-10-13T14:38:34Z` |
| Dựng bộ cài (GitHub Actions) | 13/10/2026 21:49 | `2026-10-13T14:49:42Z` |
| Phát hành (GitHub Release) | 13/10/2026 21:50 | `2026-10-13T14:50:00Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Tìm nhanh bằng Ctrl+K: chủ đề, trang, mục Cài đặt và thao tác; gõ không dấu vẫn tìm được.
- Câu trả lời của Gemma hiện dần từng chữ.
- Ghim quỹ đạo để so sánh trước và sau khi đổi thông số (bản sao của vết đã ghi, không tính lại).
- Bản đồ nhỏ của bảng trắng.
- Thanh tải cho biết thời gian còn lại ('còn khoảng … phút').
- Hiệu ứng nhẹ khi đoán đúng hoặc đạt thử thách (tắt khi bật giảm chuyển động).

**Cải tiến**

- Ô chọn và thẻ có viên chọn trượt; nút Chạy/Dừng và Sáng/Tối đổi hình mượt; khung chờ dạng xương thay vòng xoay.
- Tìm chủ đề không thấy thì gợi ý môn khác có kết quả, kèm nút 'Xóa tìm kiếm'.
- Thanh công cụ, bảng số nổi và đồng hồ có nền kính mờ.

**Sửa lỗi**

- Bảng thông tin phân tử không còn tràn khỏi cột Thuộc tính (sửa từ 0.5.1).
- Nút AI Teacher không còn che cột cuối của bảng; nay nằm ở góc vùng mô phỏng (sửa từ 0.5.1).
- Khung chat không còn mở cao hết màn hình (sửa từ 0.5.1).

**Bảo mật**

- Mỗi đoạn trả lời hiện dần của Gemma đều qua bộ lọc an toàn; có đoạn không an toàn thì cả câu trả lời bị thu lại.

**Hiệu năng**

- Tìm nhanh chỉ được tải khi dùng lần đầu (gói 6 kB), nên app mở vẫn nhẹ.

**Vấn đề đã biết**

- Bộ cài kèm bản này mang số 0.5.1 vì phần lõi không đổi; phần giao diện là 0.5.2.
- Máy đang dùng 0.5.0 cần tải bộ cài mới một lần.

**Điểm nổi bật trong app**

- Tìm nhanh bằng Ctrl+K, gõ không dấu cũng được.
- Câu trả lời của Gemma hiện dần từng chữ.
- Ghim quỹ đạo để so sánh trước và sau khi đổi thông số.
- Bản đồ nhỏ giúp đi lại trên bảng trắng.
- Thanh tải cho biết còn khoảng bao nhiêu phút.

**Bằng chứng**

- firstCommit: f25e3ae 2026-10-13T20:14:02+07:00 (commit đầu của PR #18)
- Nâng phiên bản: b1471c5 2026-10-13T21:34:59+07:00 — package.json 0.5.1 → 0.5.2; tauri.conf.json vẫn 0.5.1
- PR #18 gộp lúc 2026-10-13T14:29:18Z; PR #19 gộp lúc 2026-10-13T14:38:34Z (c25ad9d = tag v0.5.2)
- built: lượt Release 38415240996 (main, c25ad9d), job 'Build Windows installers' xong 2026-10-13T14:49:42Z
- released: GitHub Release v0.5.2 'SimLab 0.5.2', published\_at 2026-10-13T14:50:00Z, target c25ad9d (gh api …/releases)
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag
- AUDIT G0: 'main @ c25ad9d (PR #19 đã merge, Release v0.5.2 đã phát hành). CI 4/4 đạt.'

### 0.5.1 (Đã gộp, chưa phát hành)

Chuẩn bị đưa SimLab lên Microsoft Store và sửa vài lỗi bố cục. Bản này không có bản phát hành riêng; các sửa lỗi đến với người dùng qua bản 0.5.2.

- Trạng thái: Đã gộp, chưa phát hành.
- Kênh phân phối: Microsoft Store (bản nộp duyệt).
- Ghi chú trạng thái: Không có tag v0.5.1 và không có GitHub Release riêng; bộ cài lõi 0.5.1 được phát hành lần đầu kèm Release v0.5.2. Gói Microsoft Store 0.5.1.0 đã gửi duyệt ngày 13/10/2026 và được chọn giữ lại; chưa có tài liệu nào cho thấy app đã lên Store.
- Ghi chú công khai: bản nháp, chưa duyệt để công bố (không hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 13/10/2026 12:49 | `2026-10-13T12:49:58+07:00` |
| Commit đầu tiên | 13/10/2026 12:49 | `2026-10-13T12:49:58+07:00` |
| Commit cuối cùng | 13/10/2026 15:32 | `2026-10-13T15:32:06+07:00` |
| Gộp vào nhánh (merge) | 13/10/2026 12:56 | `2026-10-13T05:56:11Z` |
| Dựng bộ cài (GitHub Actions) | 13/10/2026 21:49 | `2026-10-13T14:49:42Z` |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Gói cài cho Microsoft Store; bản cài từ Store chỉ cập nhật qua Store (nút 'Mở Microsoft Store').
- Trang chính sách quyền riêng tư trên GitHub Pages.

**Sửa lỗi**

- Bảng thông tin phân tử không còn tràn khỏi cột Thuộc tính.
- Nút AI Teacher không còn che cột cuối của bảng; nay nằm ở góc vùng mô phỏng.
- Khung chat không còn mở cao hết màn hình.

**Vấn đề đã biết**

- Gói Store 0.5.1.0 đang chờ duyệt và được giữ lại; lúc ghi, app chưa có trên Microsoft Store.
- Gói Store này dùng giao diện cũ, chưa có phần làm đẹp của 0.5.2.
- Chưa kiểm chứng: cài thử gói Store và bộ kiểm tra của Windows (WACK).

**Điểm nổi bật trong app**

- Chuẩn bị bản SimLab cho Microsoft Store.
- Bảng phân tử không còn tràn, nút AI Teacher không còn che bảng.

**Bằng chứng**

- firstCommit: 2d506e7 2026-10-13T12:49:58+07:00 'feat(store): Microsoft Store package…' — package.json, tauri.conf.json, Cargo.toml 0.5.0 → 0.5.1
- PR #15 gộp lúc 2026-10-13T05:56:11Z; PR #16 lúc 08:20:00Z; PR #17 lúc 08:35:20Z
- lastCommit: 069df6c 2026-10-13T15:32:06+07:00 'chore(store): submit Store updates by hand…'
- built: không có lượt Release riêng cho 0.5.1; bộ cài lõi 0.5.1 do lượt 38415240996 (cùng phần web 0.5.2) dựng, job xong 2026-10-13T14:49:42Z
- Không có tag v0.5.1 và không có Release v0.5.1 (gh api …/releases, git ls-remote origin)
- Microsoft Store: docs/STORE.md và PROGRESS '0.5.1-store-nộp' ghi đã gửi duyệt ngày 13/10/2026, trạng thái 'In certification', giữ lại tới khi bấm Publish now

### 0.5.0 (Đã phát hành)

App đổi tên thành SimLab, 'Thầy AI' thành AI Teacher. AI Teacher giảng trên bảng trắng và đọc bằng giọng tiếng Việt; chọn được card đồ họa cho Gemma; trí nhớ hội thoại dài hơn.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 12/10/2026 18:43 | `2026-10-12T18:43:51+07:00` |
| Commit đầu tiên | 12/10/2026 18:43 | `2026-10-12T18:43:51+07:00` |
| Commit cuối cùng | 13/10/2026 09:19 | `2026-10-13T09:19:30+07:00` |
| Gộp vào nhánh (merge) | 13/10/2026 07:25 | `2026-10-13T00:25:18Z` |
| Dựng bộ cài (GitHub Actions) | 13/10/2026 09:39 | `2026-10-13T02:39:21Z` |
| Phát hành (GitHub Release) | 13/10/2026 09:39 | `2026-10-13T02:39:36Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- AI Teacher giảng trên bảng trắng: chữ viết tay tiếng Việt, công thức, khoanh/gạch chân/đóng khung, đồ thị và sơ đồ lực do chương trình vẽ, bút cho học sinh.
- Giọng đọc tiếng Việt với 3 nguồn: giọng Windows, Gemini TTS (trực tuyến) và giọng MMS chạy ngay trên máy.
- Chọn card đồ họa chạy Gemma trên Windows: gợi ý card rời, nút 'Mở lại ngay'.
- Trí nhớ hội thoại dài hơn, có tóm tắt phần cũ; Cài đặt 'Trí nhớ hội thoại: Vừa/Dài'.
- Nút 'Viết tiếp' khi câu trả lời dài bị dừng giữa chừng; thầy viết tiếp ngay trên cùng bảng.

**Cải tiến**

- AI Teacher được viết câu trả lời dài hơn trước.
- Cài đặt chia thành 11 trang nhỏ.
- Ô chọn đẹp hơn; trang AI Teacher và Phòng thí nghiệm gọn hơn; không để một chữ đứng một mình trên một dòng.

**Sửa lỗi**

- Gemma luôn chạy trên card tích hợp dù máy có card rời.
- Nút nhanh chỉ gửi đúng hai chữ 'Chậm hơn' nên AI hiểu sai; nay gửi câu hướng dẫn đầy đủ.
- Ghi chú kiến thức có sẵn được đánh dấu là đang chờ giáo viên duyệt.

**Hiệu năng**

- Bộ cài và gói cập nhật nhỏ hơn: bộ cài 21,6 MB (0.4.1) → 11,7 MB, gói cập nhật 32,1 MB → 18,2 MB.

**Thay đổi**

- Đổi tên app thành SimLab và 'Thầy AI' thành AI Teacher; dữ liệu và khóa đã lưu được giữ nguyên.
- Chỉ còn một bản cài (bỏ bản thử nghiệm THPT): một bộ cài, một kênh cập nhật; bỏ năm sinh, mã PIN người giám sát và phiếu đồng ý của phụ huynh.
- Các khung không còn ẩn/hiện bằng nút hay phím tắt Ctrl+B/I/J; vẫn kéo để đổi kích thước được.
- Phần lõi thay đổi: cần tải bộ cài mới một lần.

**Vấn đề đã biết**

- Máy đã cài bản thử nghiệm THPT (0.4.1 trở về trước) không nhận cập nhật nữa.
- Chưa kiểm chứng lúc phát hành: Gemma trên card rời sau khi gộp, giọng Gemini TTS với khóa thật, giọng 'Microsoft An' trong app, bộ cài Windows.

**Điểm nổi bật trong app**

- AI Teacher giảng trên bảng trắng, có công thức, đồ thị và sơ đồ lực.
- Giọng đọc tiếng Việt: giọng Windows, Gemini hoặc giọng chạy ngay trên máy.
- Chọn card đồ họa rời để Gemma chạy nhanh hơn.
- Trí nhớ hội thoại dài hơn và nút 'Viết tiếp'.
- App đổi tên thành SimLab; Cài đặt chia thành trang nhỏ.

**Bằng chứng**

- firstCommit: cbb176a 2026-10-12T18:43:51+07:00 (máy B), lần đầu package.json 0.4.1 → 0.5.0; máy A nâng riêng ở 6b89f13 2026-10-12T23:41:16+07:00; hai nhánh gộp ở 7a127ae
- merged: PR #14 gộp lúc 2026-10-13T00:25:18Z (65ae076); cùng đợt PR #8, #11, #12, #13; trước tag còn PR #3, #5, #6, #9
- lastCommit: c6d01f4 2026-10-13T09:19:30+07:00 (gộp PR #6) = tag v0.5.0
- built: lượt Release 38336613170 (main, c6d01f4), job 'Build Windows installers' xong 2026-10-13T02:39:21Z
- released: GitHub Release v0.5.0 'SimLab 0.5.0', published\_at 2026-10-13T02:39:36Z, target c6d01f4 (gh api …/releases)
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag
- Kích thước tài sản Release: bộ cài .exe 21 645 425 byte (v0.4.1) → 11 707 857 byte; web-bundle.zip 32 130 306 → 18 231 166 byte
- Một tệp ZIP mang tên v0.5.0 được tạo lúc 2026-10-12 23:43 (+07), trước khi gộp PR #8: khác bản phát hành (chưa mở)

### 0.4.3 (Chưa xác minh)

Bước phát triển nội bộ theo yêu cầu người dùng: trí nhớ hội thoại dài hơn, nút 'Viết tiếp', bỏ ẩn/hiện khung. Không phát hành riêng; nội dung đến người dùng trong 0.5.0.

- Trạng thái: Chưa xác minh.
- Kênh phân phối: Không phân phối.
- Ghi chú trạng thái: Nhãn nội bộ, chưa bao giờ là số phiên bản trong package.json (commit cbb176a nâng thẳng 0.4.1 → 0.5.0). Không có tag, Release hay ZIP. Nội dung, trừ bảng giảng LessonBoard đã bị thay, đến với người dùng trong 0.5.0.
- Ghi chú công khai: bản nháp, chưa duyệt để công bố (không hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 12/10/2026 | `2026-10-12` |
| Commit đầu tiên | 12/10/2026 18:43 | `2026-10-12T18:43:51+07:00` |
| Commit cuối cùng | 12/10/2026 18:43 | `2026-10-12T18:43:51+07:00` |
| Gộp vào nhánh (merge) | 13/10/2026 07:25 | `2026-10-13T00:25:20Z` |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Trí nhớ hội thoại theo độ dài, có tóm tắt phần cũ, và nút 'Viết tiếp' khi câu trả lời chạm giới hạn.
- Bảng giảng các bước hiện dần (sau đó được thay bằng bảng trắng ở 0.5.0).

**Cải tiến**

- AI được viết câu trả lời dài hơn.

**Sửa lỗi**

- Nút nhanh chỉ gửi đúng hai chữ 'Chậm hơn' nên Gemma hiểu sai; nay gửi câu hướng dẫn đầy đủ.

**Thay đổi**

- Bỏ ẩn/hiện khung (3 nút trên thanh trên cùng, phím Ctrl+B/I/J, nút X).

**Vấn đề đã biết**

- Chưa kiểm chứng: chất lượng tóm tắt và câu trả lời với Gemma và API thật, bộ cài Windows.

**Điểm nổi bật trong app**

- Trí nhớ hội thoại dài hơn và nút 'Viết tiếp'.

**Bằng chứng**

- Nhãn 0.4.3 chỉ có trong docs/PROGRESS.md ('fork-0.4.3'), CLAUDE.md và mô tả PR #8
- Một commit chung cho 0.4.2–0.5.0: cbb176a 2026-10-12T18:43:51+07:00 (máy B)
- merged: PR #8 gộp lúc 2026-10-13T00:25:20Z (vào nhánh bảng trắng, commit gộp 7a127ae)
- Bảng giảng LessonBoard.tsx bị xóa khi gộp, thay bằng bảng trắng (PROGRESS '0.5.0-gộp')

### 0.4.2 (Chưa xác minh)

Bước phát triển nội bộ: chọn card đồ họa cho Gemma trên Windows. Không phát hành riêng; nội dung đến người dùng trong 0.5.0.

- Trạng thái: Chưa xác minh.
- Kênh phân phối: Không phân phối.
- Ghi chú trạng thái: Nhãn nội bộ, chưa bao giờ là số phiên bản trong package.json. Không có tag, Release hay ZIP. Nội dung đến với người dùng trong 0.5.0.
- Ghi chú công khai: bản nháp, chưa duyệt để công bố (không hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 12/10/2026 | `2026-10-12` |
| Commit đầu tiên | 12/10/2026 18:43 | `2026-10-12T18:43:51+07:00` |
| Commit cuối cùng | 12/10/2026 19:44 | `2026-10-12T19:44:51+07:00` |
| Gộp vào nhánh (merge) | 13/10/2026 07:25 | `2026-10-13T00:25:20Z` |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Chọn card đồ họa chạy Gemma trên Windows: danh sách card và bộ nhớ, gợi ý card rời, nút 'Mở lại ngay'.

**Sửa lỗi**

- Gemma luôn chạy trên card tích hợp dù máy có card rời.

**Vấn đề đã biết**

- Chưa kiểm chứng: tốc độ Gemma thật trên từng card, bộ cài Windows.

**Điểm nổi bật trong app**

- Chọn card đồ họa rời cho Gemma.

**Bằng chứng**

- Nhãn 0.4.2 chỉ có trong docs/PROGRESS.md ('fork-0.4.2'), CLAUDE.md ('GPU choice (0.4.2)') và mô tả PR #8
- firstCommit: cbb176a 2026-10-12T18:43:51+07:00 (máy B), commit chung cho 0.4.2–0.5.0; lastCommit: d15587e 2026-10-12T19:44:51+07:00 'fix(ci): allow Windows-only GPU items…'
- merged: PR #8 gộp lúc 2026-10-13T00:25:20Z
- Đo thật trên laptop AMD Radeon 610M + NVIDIA RTX 5070: bản 0.4.1 luôn chạy trên card tích hợp; chọn card rời nhanh khoảng 10 lần ở phép tính mẫu (PROGRESS 'fork-0.4.2', docs/AI\_TUTOR.md)

### 0.4.1 (Đã phát hành)

Ra mắt Thầy AI (nay là AI Teacher): trang trò chuyện riêng, Think kiểm tra chéo bằng một AI thứ hai, Gemma chạy ngay trên máy, thư viện kiến thức STEM và ô 'Dữ liệu của em đi đâu?'.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: Bản phát hành công khai đầu tiên của nhánh AI Teacher (lúc đó gọi là 'Thầy AI'), gồm cả nội dung của bản ZIP 0.4.0. Release được publish từ nhánh fork/thay-ai 6 phút trước khi PR #7 được gộp; mã phát hành (e342263) đúng là mã được gộp.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 12/10/2026 | `2026-10-12` |
| Commit đầu tiên | 12/10/2026 12:52 | `2026-10-12T12:52:15+07:00` |
| Commit cuối cùng | 12/10/2026 12:53 | `2026-10-12T12:53:02+07:00` |
| Gộp vào nhánh (merge) | 12/10/2026 13:17 | `2026-10-12T06:17:26Z` |
| Dựng bộ cài (GitHub Actions) | 12/10/2026 13:11 | `2026-10-12T06:11:16Z` |
| Phát hành (GitHub Release) | 12/10/2026 13:11 | `2026-10-12T06:11:35Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Trang mở đầu với hai lối vào Phòng thí nghiệm và Thầy AI; khung chat nổi trong phòng thí nghiệm và trang Thầy AI riêng.
- Think: một nhà cung cấp AI thứ hai rà soát và viết lại câu trả lời.
- Gemma chạy ngay trên máy bằng card đồ họa: tải về một lần (bản 270M khoảng 345 MB), trả lời không gửi gì ra mạng.
- Thư viện kiến thức STEM (66 ghi chú) và thêm được tài liệu văn bản của riêng em.
- Chụp đề bằng camera; thầy đọc câu trả lời bằng giọng của máy; tin nhắn hiển thị công thức và khung code.
- Ô 'Dữ liệu của em đi đâu?', dòng cho biết câu hỏi sẽ được gửi tới đâu, nhãn AI và nút báo cáo trên mỗi câu trả lời.

**Cải tiến**

- Kiểm tra chỗ trống trước khi tải mô hình, nút 'Hủy tải', báo lỗi tải dễ hiểu và bước 'đang nạp vào GPU'.

**Sửa lỗi**

- Sửa 5 lỗi khiến Gemma không chạy được ở bản ZIP 0.4.0, gồm nút 'Đang tải…' quay mãi và việc mỗi lần mở app phải tải lại mô hình.
- Cài mới không còn bị kẹt chờ Gemma khi đã có khóa AI trực tuyến.
- Think không còn bị từ chối khi dùng Gemini kèm dự phòng Groq.

**Bảo mật**

- Tra Wikipedia thành tùy chọn, mặc định tắt (bản fork trước đó gửi câu hỏi tới Wikipedia mỗi lần mà không báo).
- Trang ngoài chỉ mở được từ một danh sách cố định.

**Thay đổi**

- Phần lõi thay đổi: cần tải bộ cài mới một lần.

**Vấn đề đã biết**

- Gemma 270M hay trả lời lạc đề.
- Chưa kiểm chứng lúc phát hành: Gemma 1B/E2B, chất lượng trả lời sau khi rút gọn lời nhắc, bộ cài Windows.

**Điểm nổi bật trong app**

- Gặp Thầy AI (nay là AI Teacher): hỏi bài ngay trong app.
- Gemma chạy ngay trên máy, không cần mạng sau khi tải.
- Think: một AI thứ hai kiểm tra lại câu trả lời.
- Thư viện kiến thức STEM với 66 ghi chú.
- Ô 'Dữ liệu của em đi đâu?' cho biết câu hỏi được gửi tới đâu.

**Bằng chứng**

- 17e1cd4 (nhánh local master, 2026-10-12T12:52:15+07:00) và e342263 (GitHub, 12:53:02+07:00) cùng tiêu đề 'feat(fork): Thầy AI 0.4.1 …'; e342263 nâng package.json, tauri.conf.json, Cargo.toml 0.3.0 → 0.4.1
- merged: PR #7 gộp lúc 2026-10-12T06:17:26Z (abb4339)
- built: lượt Release 38210325461 (nhánh fork/thay-ai, e342263), job 'Build Windows installers' xong 2026-10-12T06:11:16Z
- released: GitHub Release v0.4.1 'STEM Sim Lab 0.4.1', published\_at 2026-10-12T06:11:35Z, target e342263 — 6 phút trước khi PR #7 được gộp
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag
- git diff cea9d93 e342263: gồm trang mở đầu, chat, khuôn mặt thầy, thư viện kiến thức, camera, giọng đọc và engineChoice — tức cả công việc của bản fork 09–12/10
- Release v0.4.1 vẫn có bộ cài THPT (STEM.Sim.Lab.THPT\_0.4.1)

### 0.4.0 (Chưa xác minh)

Bản thử 'Thầy AI' gửi dạng tệp ZIP: trang mở đầu hai lối vào, chat, Think, Gemma chạy trên máy, thư viện kiến thức. Chưa xác minh được nội dung chính xác của ZIP; các tính năng này được phát hành chính thức ở 0.4.1.

- Trạng thái: Chưa xác minh.
- Kênh phân phối: Tệp ZIP gửi tay.
- Ghi chú trạng thái: Bản fork 'Thầy AI' gửi dưới dạng tệp ZIP. Không commit nào mang số 0.4.0 (package.json đi thẳng 0.3.0 → 0.4.1) và ZIP chưa được mở để kiểm. Nội dung vào git và được phát hành cùng 0.4.1.
- Ghi chú công khai: bản nháp, chưa duyệt để công bố (không hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 09/10/2026 | `2026-10-09` |
| Commit đầu tiên | 12/10/2026 08:16 | `2026-10-12T08:16:45+07:00` |
| Commit cuối cùng | Chưa xác minh được | — |
| Gộp vào nhánh (merge) | Chưa xác minh được | — |
| Dựng bộ cài (GitHub Actions) | Chưa xác minh được | — |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Trang mở đầu hai lối vào Phòng thí nghiệm / Thầy AI; chat dạng bong bóng và trang Thầy AI riêng.
- Think: rà soát câu trả lời bằng một nhà cung cấp AI thứ hai.
- Gemma chạy ngay trong app bằng card đồ họa (không cần Ollama).
- Thư viện kiến thức STEM (66 ghi chú) và nhập tệp văn bản trên máy.
- Chụp đề bằng camera; giọng đọc của thầy; tin nhắn hiển thị công thức và khung code.

**Sửa lỗi**

- Cài mới chọn sẵn Gemma làm 'Phân tích đề' và chat bị kẹt dù đã có khóa Gemini.
- Think với Gemini và dự phòng Groq luôn bị từ chối.
- Esc đóng Cài đặt cũng thoát trang Thầy AI và kết thúc hướng dẫn.

**Bảo mật**

- Tra Wikipedia thành tùy chọn, mặc định tắt.
- Gỡ phần mã Ollama cũ; trang ngoài chỉ mở từ một danh sách cố định.

**Vấn đề đã biết**

- Gemma trên máy chưa chạy được ở bản này; 0.4.1 sửa 5 lỗi khiến Gemma không chạy.

**Điểm nổi bật trong app**

- Bản thử Thầy AI dạng tệp ZIP (đã được phát hành chính thức ở 0.4.1).

**Bằng chứng**

- devStart: docs/PROGRESS.md hàng '2026-10-09 \| fork' (làm ngoài git, trên bản sao)
- firstCommit: 0f4d2f8 2026-10-12T08:16:45+07:00 'baseline: stem-sim-lab-ai.zip (2026-10-12)', chỉ trên nhánh local master, package.json 0.3.0 — trạng thái fork trước 0.4.0
- Tệp stem-sim-lab-ai-v0.4.0.zip: chỉ biết tên tệp và ngày sửa 2026-10-12 09:29:39 (+07); chưa mở
- docs/PROGRESS.md hàng '2026-10-12 \| fork-0.4.0'; CLAUDE.md: 'the old gemma.rs was removed in 0.4.0'
- Không có tag hay Release v0.4.0 (git tag, git ls-remote origin, gh api …/releases)

### 0.3.0 (Đã phát hành)

Học dễ hơn với trang chủ 'Hôm nay học gì?', chế độ Cơ bản/Nâng cao, Dự đoán trước và Thử thách; thêm Claude bên cạnh Gemini, dự phòng Groq và các lớp an toàn khi dùng AI.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 05/10/2026 13:20 | `2026-10-05T13:20:52+07:00` |
| Commit đầu tiên | 05/10/2026 13:20 | `2026-10-05T13:20:52+07:00` |
| Commit cuối cùng | 06/10/2026 22:40 | `2026-10-06T22:40:41+07:00` |
| Gộp vào nhánh (merge) | Chưa xác minh được | — |
| Dựng bộ cài (GitHub Actions) | 06/10/2026 22:51 | `2026-10-06T15:51:41Z` |
| Phát hành (GitHub Release) | 06/10/2026 22:51 | `2026-10-06T15:51:58Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Trang chủ 'Hôm nay học gì?' và phần làm quen lần đầu; chế độ Cơ bản/Nâng cao.
- Dự đoán trước (Dự đoán → Quan sát → Giải thích) và thử thách cho cả 13 chủ đề Vật lý; gợi ý từng bước; huy hiệu; nhắc nghỉ mắt sau khoảng 45 phút.
- Màn hình 'Kết nối AI' với nút 'Kiểm tra key'; thêm Claude bên cạnh Gemini.
- Dự phòng miễn phí Groq khi Gemini hoặc Claude hết lượt.
- Bộ cài thử nghiệm 'STEM Sim Lab THPT' cho buổi học có người giám sát (chỉ Claude, khóa do người giám sát nhập bằng PIN), có kênh cập nhật riêng.
- Hộp thoại tự hiện khi có bản mới ('Cập nhật ngay' / 'Để sau'); có thể đặt cập nhật bắt buộc, được ký số.

**Cải tiến**

- Tự thử lại khi máy chủ AI bận (tối đa 3 lần), giới hạn lượt AI mỗi ngày, nhớ đề đã xác nhận để không hỏi AI lại.
- Nút cao ít nhất 40 px, chữ bài học 15 px, vừa màn hình 1366×768 không cuộn ngang.

**Sửa lỗi**

- Bấm 'Thử lại' trong hộp thoại lỗi không còn tự hủy.

**Bảo mật**

- Lần đầu mở app hỏi xác nhận đủ 18 tuổi và điều khoản; chưa xác nhận thì không lưu khóa và không gọi AI.
- Nhãn 'Nội dung do AI hỗ trợ' và nút báo cáo; chặn đề có thông tin cá nhân; lọc câu trả lời của AI; nhật ký sự cố chỉ ghi loại và thời gian; trang Quyền riêng tư.

**Thay đổi**

- Bỏ OpenAI; AI dùng Gemini (mặc định) hoặc Claude.
- Phần lõi thay đổi: cần tải bộ cài mới một lần.

**Vấn đề đã biết**

- 'Dạy học bằng AI' mới ở mức thiết kế, chưa dùng được.
- Mô hình dự phòng Groq chưa được thử với khóa thật.

**Điểm nổi bật trong app**

- Trang chủ 'Hôm nay học gì?' với chế độ Cơ bản và Nâng cao.
- Dự đoán trước, thử thách và gợi ý từng bước.
- Kết nối AI có nút 'Kiểm tra key'; thêm Claude và dự phòng Groq.
- Xác nhận 18+ trước khi dùng AI; nhãn AI và nút báo cáo.
- App tự báo khi có bản mới.

**Bằng chứng**

- firstCommit: d587a4c 2026-10-05T13:20:52+07:00 'update: .github/workflows (3b.1: AIProvider, two editions)', commit đầu sau tag v0.2.0
- Nâng phiên bản: 3975db4 (package.json) và 884cc67 (tauri.conf.json, Cargo.toml) ngày 2026-10-06, 0.2.0 → 0.3.0
- lastCommit: 1e7029a 2026-10-06T22:40:41+07:00 = tag v0.3.0
- merged: không có PR (commit thẳng lên main)
- built: lượt Release 37489652593 (main, 1e7029a), job 'Build Windows installers' xong 2026-10-06T15:51:41Z; trước đó lượt 37480981103 chỉ dựng (không publish), lượt 37483213542 bị hủy
- released: GitHub Release v0.3.0 'STEM Sim Lab 0.3.0', published\_at 2026-10-06T15:51:58Z, target 1e7029a (gh api …/releases)
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag

### 0.2.0 (Đã phát hành)

Cập nhật ngay trong ứng dụng, không cần cài lại; AI đọc đề chuyển sang Gemini (có gói miễn phí) kèm hướng dẫn lấy khóa API.

- Trạng thái: Đã phát hành.
- Kênh phân phối: GitHub Releases: bộ cài Windows và cập nhật trong app.
- Ghi chú trạng thái: PROGRESS.md ghi 'Phiên bản 0.2.0' ngày 29/09/2026 (lúc nâng số), nhưng Release v0.2.0 phát hành ngày 05/10/2026 và gồm cả việc chuyển sang Gemini.
- Ghi chú công khai: đã duyệt để công bố (hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 29/09/2026 22:09 | `2026-09-29T22:09:05+07:00` |
| Commit đầu tiên | 29/09/2026 22:09 | `2026-09-29T22:09:05+07:00` |
| Commit cuối cùng | 05/10/2026 07:54 | `2026-10-05T07:54:58+07:00` |
| Gộp vào nhánh (merge) | Chưa xác minh được | — |
| Dựng bộ cài (GitHub Actions) | 05/10/2026 10:07 | `2026-10-05T03:07:05Z` |
| Phát hành (GitHub Release) | 05/10/2026 10:07 | `2026-10-05T03:07:21Z` |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- Cập nhật ngay trong app (menu ☰ → Kiểm tra cập nhật): tải phần giao diện mới, không cần cài lại tệp .exe.
- Hướng dẫn lấy khóa API Gemini ngay trong Cài đặt (người tạo khóa phải từ 18 tuổi).

**Cải tiến**

- Lỗi hết lượt, khóa sai hay tên mô hình sai được giải thích bằng lời dễ hiểu.

**Bảo mật**

- Bản cập nhật trong app được ký số và kiểm tra chữ ký trước khi dùng.

**Thay đổi**

- AI mặc định là Gemini (có gói miễn phí); bỏ LM Studio.

**Điểm nổi bật trong app**

- Cập nhật ngay trong app, không cần cài lại.
- AI đọc đề dùng Gemini, có gói miễn phí và hướng dẫn lấy khóa.
- Bản cập nhật được ký số trước khi dùng.

**Bằng chứng**

- firstCommit: c515250 2026-09-29T22:09:05+07:00 'update: .github/workflows (in-app updates, v0.2.0)'; nâng phiên bản ở fdb7e6e (package.json) và 47dc1ea (tauri.conf.json, Cargo.toml) cùng tối 29/09
- lastCommit: 7d32305 2026-10-05T07:54:58+07:00 'update: src-tauri/src/ai.rs (Gemini replaces LM Studio)' = tag v0.2.0
- merged: không có PR (commit thẳng lên main; PR đầu tiên của repo là #1 ngày 11/10)
- built: lượt Release 37257271728 (main, 7d32305), job 'Build Windows installers' xong 2026-10-05T03:07:05Z
- released: GitHub Release v0.2.0 'STEM Sim Lab 0.2.0', published\_at 2026-10-05T03:07:21Z, target 7d32305 (gh api …/releases)
- tagged: tag nhẹ (lightweight), git không lưu ngày tạo tag

### 0.1.0 (Bản phát triển, không phát hành)

Bản đầu tiên của STEM Sim Lab (tên cũ của SimLab): mô phỏng Vật lý, Hóa học và Sinh học chạy ngay trên máy. Bản này chỉ được dựng thử, chưa phát hành.

- Trạng thái: Bản phát triển, không phát hành.
- Kênh phân phối: Không phân phối.
- Ghi chú trạng thái: Phiên bản khởi tạo. GitHub Actions dựng bộ cài 2 lần ngày 29/09/2026 nhưng chỉ thành artifact: không có tag v0.1.0 và không có GitHub Release.
- Ghi chú công khai: bản nháp, chưa duyệt để công bố (không hiện trong hộp "Có gì mới").

| Mốc | Thời điểm (giờ VN) | Giá trị gốc |
| --- | --- | --- |
| Bắt đầu phát triển | 28/09/2026 18:13 | `2026-09-28T11:13:10Z` |
| Commit đầu tiên | 28/09/2026 18:13 | `2026-09-28T11:13:10Z` |
| Commit cuối cùng | 29/09/2026 20:09 | `2026-09-29T20:09:12+07:00` |
| Gộp vào nhánh (merge) | Chưa xác minh được | — |
| Dựng bộ cài (GitHub Actions) | 29/09/2026 19:26 | `2026-09-29T12:26:56Z` |
| Phát hành (GitHub Release) | Chưa xác minh được | — |
| Tạo tag | Chưa xác minh được | — |

**Tính năng mới**

- 13 chủ đề Vật lý 2D có đồ thị, lời giải từng bước, bảng số liệu và xuất CSV.
- Thẻ Khoa học cho mỗi mô phỏng: mô hình, công thức, giả định, mức tin cậy và nguồn.
- AI đọc đề bài và dựng mô phỏng; mọi con số do chương trình tính, bạn xác nhận bảng 'Tôi hiểu đề như sau' trước.
- Hóa học: bảng tuần hoàn 118 nguyên tố, 63 phân tử 3D, hình dạng phân tử VSEPR, 39 phản ứng (10 có cơ chế), cân bằng phương trình.
- Sinh học: 11 chủ đề (nguyên phân, giảm phân, ADN → protein, di truyền Mendel, Hardy–Weinberg, sinh thái, enzyme, khuếch tán và thẩm thấu).
- Lưu và mở tệp .stemsim, xuất ảnh PNG, hoàn tác/làm lại, lịch sử, chế độ trình chiếu và hướng dẫn lần đầu.
- Giao diện sáng/tối, tiếng Việt và tiếng Anh.

**Sửa lỗi**

- Mô phỏng không còn bỏ sót lúc vật chạm đất khi được ném từ mặt đất, hoặc khi điểm cao nhất và lúc chạm đất rơi vào cùng một bước tính.
- Công thức hiển thị đúng vị trí trong bản cài đặt.
- Không còn báo 'chuyển động chậm' sai trên màn hình có tần số quét cao.

**Vấn đề đã biết**

- Bản này không có bộ cài phát hành công khai; chỉ có bản dựng thử trên GitHub Actions.

**Điểm nổi bật trong app**

- Mô phỏng Vật lý, Hóa học và Sinh học chạy ngay trên máy.
- Mỗi mô phỏng có Thẻ Khoa học ghi rõ mô hình và mức tin cậy.

**Bằng chứng**

- firstCommit: b9a2430 2026-09-28T11:13:10Z 'chore: scaffold Vite + React 19 + TypeScript (strict) project' thêm "version": "0.1.0"; c8830ab (cùng thời điểm) thêm tauri.conf.json 'STEM Sim Lab' 0.1.0
- lastCommit: f857ec7 2026-09-29T20:09:12+07:00 'docs: where to find the installer artifact'; commit sau đó (c515250) bắt đầu 0.2.0
- built: lượt Release 36565163753 (workflow\_dispatch, 02ae6d2), job 'Build Windows installers' xong 2026-09-29T12:26:56Z; lượt thứ hai 36573143091 (f857ec7) xong 13:20:25Z; cả hai chỉ tạo artifact stem-sim-lab-windows
- Không có tag v0.1.0 và không có GitHub Release (gh api …/releases, git tag, git ls-remote origin)
- Nội dung: docs/PROGRESS.md các hàng 2026-09-28 (Phase 0–2) và 2026-09-29 (Phase 3–7)

## IV. Cải tiến về AI Teacher, bảng dạy, giọng nói, Gemma local + API

Gom từ các ghi chú có area teacher, voice, gemma và api, cũ nhất ở trên; trong ngoặc là trạng thái của phiên bản và loại thay đổi.

### AI Teacher và bảng dạy

- **0.3.0** (Đã phát hành, vấn đề đã biết): 'Dạy học bằng AI' mới ở mức thiết kế, chưa dùng được.
- **0.4.0** (Chưa xác minh, tính năng mới): Trang mở đầu hai lối vào Phòng thí nghiệm / Thầy AI; chat dạng bong bóng và trang Thầy AI riêng.
- **0.4.0** (Chưa xác minh, tính năng mới): Thư viện kiến thức STEM (66 ghi chú) và nhập tệp văn bản trên máy.
- **0.4.0** (Chưa xác minh, tính năng mới): Chụp đề bằng camera; giọng đọc của thầy; tin nhắn hiển thị công thức và khung code.
- **0.4.0** (Chưa xác minh, bảo mật): Tra Wikipedia thành tùy chọn, mặc định tắt.
- **0.4.1** (Đã phát hành, tính năng mới): Trang mở đầu với hai lối vào Phòng thí nghiệm và Thầy AI; khung chat nổi trong phòng thí nghiệm và trang Thầy AI riêng.
- **0.4.1** (Đã phát hành, tính năng mới): Thư viện kiến thức STEM (66 ghi chú) và thêm được tài liệu văn bản của riêng em.
- **0.4.1** (Đã phát hành, tính năng mới): Chụp đề bằng camera; thầy đọc câu trả lời bằng giọng của máy; tin nhắn hiển thị công thức và khung code.
- **0.4.1** (Đã phát hành, bảo mật): Tra Wikipedia thành tùy chọn, mặc định tắt (bản fork trước đó gửi câu hỏi tới Wikipedia mỗi lần mà không báo).
- **0.4.3** (Chưa xác minh, tính năng mới): Trí nhớ hội thoại theo độ dài, có tóm tắt phần cũ, và nút 'Viết tiếp' khi câu trả lời chạm giới hạn.
- **0.4.3** (Chưa xác minh, tính năng mới): Bảng giảng các bước hiện dần (sau đó được thay bằng bảng trắng ở 0.5.0).
- **0.4.3** (Chưa xác minh, cải tiến): AI được viết câu trả lời dài hơn.
- **0.4.3** (Chưa xác minh, sửa lỗi): Nút nhanh chỉ gửi đúng hai chữ 'Chậm hơn' nên Gemma hiểu sai; nay gửi câu hướng dẫn đầy đủ.
- **0.5.0** (Đã phát hành, tính năng mới): AI Teacher giảng trên bảng trắng: chữ viết tay tiếng Việt, công thức, khoanh/gạch chân/đóng khung, đồ thị và sơ đồ lực do chương trình vẽ, bút cho học sinh.
- **0.5.0** (Đã phát hành, tính năng mới): Trí nhớ hội thoại dài hơn, có tóm tắt phần cũ; Cài đặt 'Trí nhớ hội thoại: Vừa/Dài'.
- **0.5.0** (Đã phát hành, tính năng mới): Nút 'Viết tiếp' khi câu trả lời dài bị dừng giữa chừng; thầy viết tiếp ngay trên cùng bảng.
- **0.5.0** (Đã phát hành, cải tiến): AI Teacher được viết câu trả lời dài hơn trước.
- **0.5.0** (Đã phát hành, sửa lỗi): Nút nhanh chỉ gửi đúng hai chữ 'Chậm hơn' nên AI hiểu sai; nay gửi câu hướng dẫn đầy đủ.
- **0.5.0** (Đã phát hành, sửa lỗi): Ghi chú kiến thức có sẵn được đánh dấu là đang chờ giáo viên duyệt.
- **0.5.1** (Đã gộp, chưa phát hành, sửa lỗi): Nút AI Teacher không còn che cột cuối của bảng; nay nằm ở góc vùng mô phỏng.
- **0.5.1** (Đã gộp, chưa phát hành, sửa lỗi): Khung chat không còn mở cao hết màn hình.
- **0.5.2** (Đã phát hành, tính năng mới): Bản đồ nhỏ của bảng trắng.
- **0.5.2** (Đã phát hành, sửa lỗi): Nút AI Teacher không còn che cột cuối của bảng; nay nằm ở góc vùng mô phỏng (sửa từ 0.5.1).
- **0.5.2** (Đã phát hành, sửa lỗi): Khung chat không còn mở cao hết màn hình (sửa từ 0.5.1).
- **0.6.0** (Đã phát hành, tính năng mới): Thẻ 'Kết quả do SimLab tính' khi câu hỏi có phương trình hóa học: bộ cân bằng của SimLab giải phương trình, AI chỉ giải thích.
- **0.6.0** (Đã phát hành, tính năng mới): Nút 'Gợi ý từng bước', và nút 'Xem mô phỏng' dưới câu trả lời khi câu hỏi nêu đúng tên một chủ đề có mô phỏng.
- **0.6.0** (Đã phát hành, tính năng mới): Nút 'Dừng' để dừng câu trả lời đang viết, với Gemma lẫn AI trực tuyến.
- **0.6.0** (Đã phát hành, tính năng mới): SimLab nhắc khi đề bài có thể còn thiếu số liệu, và liệt kê các con số AI tự đưa ra mà chưa ai cho (chưa kiểm chứng).
- **0.6.0** (Đã phát hành, tính năng mới): “Khoanh để hỏi” trên bảng: khoanh, gạch chân hoặc chạm vào chỗ muốn hỏi rồi bấm “Hỏi thầy chỗ này”. App đọc đúng chữ, công thức và nhãn hình đang có trên bảng; câu trả lời hiện trong khung chat và bài giảng chờ đến khi bấm “Quay lại bài giảng”. Chỗ không có chữ chỉ được gửi dạng ảnh cho AI đọc ảnh chạy trên máy, không lên mạng.
- **0.6.0** (Đã phát hành, tính năng mới): Cài đặt → “AI trên máy khác”: tìm, kiểm tra và chọn chương trình AI em tự cài trên máy (Ollama, LM Studio, llama.cpp hoặc máy chủ kiểu OpenAI) cho AI Teacher, “Phân tích đề” và “AI diễn giải”. Chỉ dùng địa chỉ trên chính máy; khi chương trình lỗi, app nói rõ và không tự gửi câu hỏi lên mạng; mô hình cloud của Ollama bị từ chối.
- **0.6.0** (Đã phát hành, tính năng mới): Phóng to, thu nhỏ bảng (1–2×) và nút “Vừa khung”; chữ đã viết không đổi chỗ.
- **0.6.0** (Đã phát hành, cải tiến): Với AI trực tuyến, AI Teacher được hướng dẫn giảng theo trình tự: mục tiêu, giải thích đơn giản, ví dụ, các bước có lý do, một lỗi hay gặp. Gemma được dặn trả lời thẳng câu hỏi trước rồi giải thích ngắn, có lý do. Câu trả lời về khái niệm được dặn kết thúc bằng một câu hỏi kiểm tra (trừ Gemma trên card đồ họa tích hợp, để câu trả lời ngắn); Gemma 1B thường chưa làm theo (khoảng 1/5 câu trả lời khi đo).
- **0.6.0** (Đã phát hành, cải tiến): Tìm ghi chú kiến thức hợp với câu hỏi tốt hơn; ghi chú lạc đề không được gửi cho AI.
- **0.6.0** (Đã phát hành, cải tiến): Bảng chỉ trình bày nội dung bài học: phần suy nghĩ nội bộ của AI, câu lặp lại lời nhắc, dòng nguồn và ký hiệu định dạng thừa không được viết lên bảng hay đọc to; lời chào chỉ được nói, không viết.
- **0.6.0** (Đã phát hành, cải tiến): Thầy dùng cả bảng: mỗi bảng được chia theo nội dung (một, hai hoặc ba cột), phần không vừa xuống một dải ngang cả bảng, công thức dài viết thành nhiều dòng; không có chữ đè lên nhau khi đổi cỡ cửa sổ hay phóng to.
- **0.6.0** (Đã phát hành, sửa lỗi): Bút của thầy có thể vẫn viết trên bảng cũ khi chuyển sang bảng khác: nay mỗi lượt giảng chỉ viết trên bảng của nó, và quay lại bảng cũ thì phần đã viết vẫn còn.
- **0.6.0** (Đã phát hành, sửa lỗi): “Viết tiếp” không còn ẩn hay đảo các dòng đã viết và không để lại phần dở dang.
- **0.6.0** (Đã phát hành, sửa lỗi): Giữ phím Enter không còn gửi câu hỏi đang gõ trong ô chat.
- **0.6.0** (Đã phát hành, bảo mật): Tài liệu và ghi chú đưa cho AI được đánh dấu là dữ liệu tham khảo, không phải lệnh.
- **0.6.0** (Đã phát hành, vấn đề đã biết): “Khoanh để hỏi”, AI trên máy khác, câu trả lời hiện dần và nút “Hỏi thầy” của Science Studio mới chỉ được thử với dịch vụ giả lập: chưa thử với khóa API thật hay Ollama, LM Studio, llama.cpp thật; ảnh vùng khoanh chưa được thử trên ứng dụng desktop.
- **0.6.0** (Đã phát hành, vấn đề đã biết): SimLab không chọn được card đồ họa cho chương trình AI trên máy khác; chọn trong chính chương trình đó.
- **0.7.0** (Đã phát hành, sửa lỗi): AI Teacher, bảng dạy và giọng đọc: xóa trò chuyện thì dừng câu trả lời; tra thư viện và Wikipedia dùng đúng lời em hỏi; bảng giữ đúng phép chia, lũy thừa và số thập phân; giọng đọc đọc đúng 2gh, khoảng giá trị, 0,125, đơn vị m³/s² và 5′→3′; công thức tải lỗi không làm bảng treo.
- **0.8.0** (Đã gộp, chưa phát hành, sửa lỗi): Bảng của AI Teacher: không còn viết dòng nguồn "Theo ghi chú từ…", chữ phụ đề không còn kí hiệu thô, và không cắt câu giữa chừng.
- **0.8.1** (Đã phát hành, tính năng mới): AI Teacher dùng kết quả do SimLab tính cho thêm 8 dạng câu hỏi: khối lượng mol, cấu hình electron, đổi đơn vị, codon, mạch bổ sung và chuỗi axit amin, phép lai Mendel, Hardy–Weinberg và hằng số vật lí.
- **0.8.1** (Đã phát hành, tính năng mới): AI Teacher có diện mạo mới: một quả cầu hạt sáng đổi theo việc thầy đang làm (chờ, nghe em gõ, suy nghĩ, giảng) và phồng lên theo giọng đọc; sân khấu riêng cho giao diện sáng và tối; tab 01 Trò chuyện · 02 Bảng giảng; câu trả lời nằm trên thẻ kính. Khi sang Bảng giảng, quả cầu thu nhỏ về góc. Ở chế độ Nâng cao có thêm tab Ghi nhớ (thầy đang nhớ gì của cuộc trò chuyện) và Lượt dùng (số lượt AI trực tuyến hôm nay so với giới hạn em đặt).
- **0.8.1** (Đã phát hành, cải tiến): AI Teacher gọn hơn: một tiêu đề, thêm chỗ cho cuộc trò chuyện; khi chưa kết nối AI có thẻ hướng dẫn “Kết nối AI”; nút Think nay ghi “Suy nghĩ kĩ (Think)”.
- **0.8.1** (Đã phát hành, sửa lỗi): Bảng của AI Teacher: không còn viết dòng nguồn "Theo ghi chú từ…", chữ phụ đề không còn kí hiệu thô, và không cắt câu giữa chừng.
- **0.8.1** (Đã phát hành, sửa lỗi): Công thức giữ dấu phẩy thập phân liền số: 9,81 không còn hiện thành "9, 81", trong chat, Thẻ Khoa học và trên bảng.
- **0.8.1** (Đã phát hành, sửa lỗi): Khi em đã trả lời “chưa đủ 18 tuổi”, không còn lối nào mở trang AI Teacher (Ctrl+K hay nút “Hỏi thầy” trong 3D Nguyên phân, Giảm phân), đúng như thẻ AI Teacher bị khoá ở trang đầu.
- **0.8.2** (Đã phát hành, thay đổi): Nút "Suy nghĩ kĩ (Think)" của AI Teacher nay tên là "Deepthink" (một AI thứ hai rà soát câu trả lời, như trước).
- **0.8.2** (Đã phát hành, thay đổi): Đầu trang AI Teacher không còn nhãn "Là một AI"; tên AI Teacher, dòng chú thích dưới khung chat và nhãn "AI hỗ trợ" trên mỗi câu trả lời vẫn cho biết đây là AI.
- **0.12.0** (Đã phát hành, tính năng mới): AI Teacher: Qwen 3.5 9B chạy ngay trong SimLab trên máy em, tải về khi em chọn; cần card đồ họa rời có từ 8 GB bộ nhớ.
- **0.12.0** (Đã phát hành, tính năng mới): Xóa cuộc trò chuyện với AI Teacher có nút hoàn tác.
- **0.12.0** (Đã phát hành, cải tiến): Trong phòng thí nghiệm, khung AI Teacher là một cột riêng, không còn che mô phỏng.
- **0.12.0** (Đã phát hành, cải tiến): AI Teacher có giao diện đồng đều với phần còn lại của SimLab; câu trả lời hiện dần đúng định dạng trong lúc viết.
- **0.12.0** (Đã phát hành, sửa lỗi): AI Teacher: danh sách đánh số hiện đúng số; dấu chọn Deepthink hiện đúng; báo lỗi có nút mở đúng trang Cài đặt.
- **0.12.0** (Đã phát hành, sửa lỗi): AI Teacher: câu hỏi đã dừng không còn được gửi lại; công thức trong chữ đậm hiện đúng; tiêu đề không còn dấu "#" thừa.
- **0.12.0** (Đã phát hành, sửa lỗi): Nhãn "Số do AI tự đưa ra" đọc đúng phân số như ½, ¼ và (a)/(b).
- **0.12.2** (Đã phát hành, tính năng mới): AI Teacher trả lời câu hỏi về trò chơi SimLab 3D (các phòng, thí nghiệm, phím điều khiển, nhiệm vụ hướng dẫn, thầy Quang, chơi qua LAN) theo hướng dẫn lấy từ chính trò chơi.
- **0.12.2** (Đã phát hành, tính năng mới): AI Teacher trả lời câu hỏi về chính SimLab: các màn hình, phím tắt, cài đặt và các chế độ AI.
- **0.12.3** (Đã phát hành, cải tiến): AI Teacher có biểu tượng mới: quả cầu chấm giống trang AI Teacher, thay cho mặt cười.
- **0.12.4** (Đã phát hành, cải tiến): Màn hình thấp như điện thoại xoay ngang (rộng dưới 1100 px): khung trò chuyện mở cạnh bài học hẹp lại để mô phỏng vẫn có chỗ, ô nhập câu hỏi và các nút nằm trên một hàng khi đủ chỗ; trang AI Teacher đặt quả cầu bên cạnh khung trò chuyện (và bảng, khi mở bảng), cả trang cuộn được và các nút yêu cầu nhanh ("Giải thích lại", "Chậm hơn"…) nằm trên một hàng cuộn ngang.
- **0.12.5** (Đã phát hành, thay đổi): Trên điện thoại Android, AI Teacher, Kết nối AI, Gemma và giọng đọc trên máy hiện rõ "chưa có trên điện thoại" thay vì báo lỗi; "Tự dựng cảnh" là nút chính của ô đề bài. Các mô phỏng vẫn dùng đầy đủ.
- **0.13.0** (Đã phát hành, sửa lỗi): Bảng và khung trò chuyện của AI Teacher giữ đủ dấu nhân, vẽ đúng công thức, bảng và đoạn mã.
- **0.13.2** (Đã phát hành, sửa lỗi): AI Teacher hiện và đọc đúng các công thức có số mũ.
- **0.13.2** (Đã phát hành, sửa lỗi): Khung trò chuyện giữ câu đang gõ dở khi đóng hoặc phóng to, và nút đóng luôn bấm được ở cỡ chữ lớn; trang chủ của Virtual Lab cho biết AI đang đọc đề và có nút hủy.
- **0.15.0** (Đang xét duyệt, tính năng mới): AI Teacher: khi câu hỏi có thể là lời kêu cứu, một thẻ ghi số điện thoại hỗ trợ hiện cạnh câu hỏi; câu hỏi của bạn vẫn được gửi.
- **0.15.0** (Đang xét duyệt, sửa lỗi): AI Teacher: biểu tượng chỉ báo "đã trả lời" khi thật sự có câu trả lời.

### Giọng nói

- **0.5.0** (Đã phát hành, tính năng mới): Giọng đọc tiếng Việt với 3 nguồn: giọng Windows, Gemini TTS (trực tuyến) và giọng MMS chạy ngay trên máy.
- **0.6.0** (Đã phát hành, tính năng mới): Cảnh báo khi bật giọng đọc mà máy không có giọng tiếng Việt.
- **0.6.0** (Đã phát hành, cải tiến): Thầy đọc đúng chữ đang viết trên bảng; tạm dừng giữa câu thì đọc lại câu đó; đọc ký hiệu đúng hơn (2n, \[S\], (aq), mũi tên phản ứng).
- **0.6.0** (Đã phát hành, cải tiến): Khi giọng đọc gặp lỗi, giọng dự phòng đọc tiếp từ đoạn chưa nghe, không đọc lặp.
- **0.6.0** (Đã phát hành, cải tiến): Giọng đọc trên máy: âm lượng giữa các đoạn như nhau, tiếng đầu tiên đến sớm hơn, ngắt nghỉ theo câu và mệnh đề, không cắt giữa số và đơn vị; trước ý chính có một quãng nghỉ ngắn.
- **0.6.0** (Đã phát hành, cải tiến): Đọc đúng hơn nhiều ký hiệu khoa học: MeV, MPa, đơn vị mét vuông/mét khối, cấu hình electron, mũi tên phản ứng, "tan" trong hòa tan.
- **0.6.0** (Đã phát hành, sửa lỗi): Khi bật giọng đọc, bài giảng trên bảng có thể dừng sau câu đầu tiên.
- **0.6.0** (Đã phát hành, sửa lỗi): Giọng đọc chạy trên máy không bao giờ nạp lại vào card đồ họa vừa gặp lỗi; khi card lỗi, giọng chuyển sang CPU.
- **0.6.0** (Đã phát hành, vấn đề đã biết): Trên máy không có card đồ họa rời, giọng đọc trên máy chạy bằng CPU và chậm hơn lời nói nên có quãng chờ giữa các đoạn; ở bản này quãng chờ còn dài hơn trước (trung vị 7,3 s → 8,4 s mỗi câu, đo trên 19 câu).
- **0.6.0** (Đã phát hành, vấn đề đã biết): Giọng MMS không có ngữ điệu, cảm xúc thật; chưa có người nghe chấm độ tự nhiên.
- **0.13.1** (Đã phát hành, sửa lỗi): Giọng đọc của AI Teacher đọc đúng số mũ có dấu phẩy.

### Gemma chạy trên máy (local)

- **0.4.0** (Chưa xác minh, tính năng mới): Gemma chạy ngay trong app bằng card đồ họa (không cần Ollama).
- **0.4.0** (Chưa xác minh, sửa lỗi): Cài mới chọn sẵn Gemma làm 'Phân tích đề' và chat bị kẹt dù đã có khóa Gemini.
- **0.4.0** (Chưa xác minh, vấn đề đã biết): Gemma trên máy chưa chạy được ở bản này; 0.4.1 sửa 5 lỗi khiến Gemma không chạy.
- **0.4.1** (Đã phát hành, tính năng mới): Gemma chạy ngay trên máy bằng card đồ họa: tải về một lần (bản 270M khoảng 345 MB), trả lời không gửi gì ra mạng.
- **0.4.1** (Đã phát hành, cải tiến): Kiểm tra chỗ trống trước khi tải mô hình, nút 'Hủy tải', báo lỗi tải dễ hiểu và bước 'đang nạp vào GPU'.
- **0.4.1** (Đã phát hành, sửa lỗi): Sửa 5 lỗi khiến Gemma không chạy được ở bản ZIP 0.4.0, gồm nút 'Đang tải…' quay mãi và việc mỗi lần mở app phải tải lại mô hình.
- **0.4.1** (Đã phát hành, sửa lỗi): Cài mới không còn bị kẹt chờ Gemma khi đã có khóa AI trực tuyến.
- **0.4.1** (Đã phát hành, vấn đề đã biết): Gemma 270M hay trả lời lạc đề.
- **0.4.1** (Đã phát hành, vấn đề đã biết): Chưa kiểm chứng lúc phát hành: Gemma 1B/E2B, chất lượng trả lời sau khi rút gọn lời nhắc, bộ cài Windows.
- **0.4.2** (Chưa xác minh, tính năng mới): Chọn card đồ họa chạy Gemma trên Windows: danh sách card và bộ nhớ, gợi ý card rời, nút 'Mở lại ngay'.
- **0.4.2** (Chưa xác minh, sửa lỗi): Gemma luôn chạy trên card tích hợp dù máy có card rời.
- **0.4.2** (Chưa xác minh, vấn đề đã biết): Chưa kiểm chứng: tốc độ Gemma thật trên từng card, bộ cài Windows.
- **0.5.0** (Đã phát hành, tính năng mới): Chọn card đồ họa chạy Gemma trên Windows: gợi ý card rời, nút 'Mở lại ngay'.
- **0.5.0** (Đã phát hành, sửa lỗi): Gemma luôn chạy trên card tích hợp dù máy có card rời.
- **0.5.2** (Đã phát hành, tính năng mới): Câu trả lời của Gemma hiện dần từng chữ.
- **0.5.2** (Đã phát hành, bảo mật): Mỗi đoạn trả lời hiện dần của Gemma đều qua bộ lọc an toàn; có đoạn không an toàn thì cả câu trả lời bị thu lại.
- **0.6.0** (Đã phát hành, cải tiến): Gemma trả lời đúng ý hơn và bắt đầu nhanh hơn; câu trả lời lẫn chữ nước ngoài ít hơn hẳn (50 % → 7 %) và viết méo thuật ngữ cũng ít hơn (19 % → 4,8 %), nhưng vẫn còn (đo với Gemma 1B trên 42 câu hỏi; câu trả lời dài hơn trước).
- **0.6.0** (Đã phát hành, sửa lỗi): Gemma có thể làm treo card đồ họa tích hợp và khiến máy khởi động lại: nay sau một lỗi card, Gemma dừng tới khi mở lại app; card tích hợp dùng lời nhắc ngắn hơn; câu trả lời bị treo được tự dừng.
- **0.6.0** (Đã phát hành, bảo mật): Mô hình Gemma và giọng đọc trên máy luôn tải đúng một phiên bản đã ghim.
- **0.6.0** (Đã phát hành, hiệu năng): Không tra Wikipedia khi Gemma đã có ghi chú phù hợp trong thư viện.
- **0.6.0** (Đã phát hành, vấn đề đã biết): Gemma 1B vẫn hay sai kiến thức và có lúc khen câu trả lời sai của học sinh; hãy kiểm tra lại bằng mô phỏng hoặc sách.
- **0.6.0** (Đã phát hành, vấn đề đã biết): Các lớp bảo vệ mới cho Gemma trên card đồ họa tích hợp chưa được thử lại trên một card tích hợp thật.
- **0.7.0** (Đã phát hành, sửa lỗi): Card đồ họa có mã nhận dạng dài (ví dụ máy Windows chạy chip ARM) nay chọn được trong Cài đặt.
- **0.8.1** (Đã phát hành, sửa lỗi): Gemma 4 E2B chạy trên máy không còn hiện cả lời nhắc trước câu trả lời.
- **0.12.0** (Đã phát hành, cải tiến): Cài đặt: trang "AI trong SimLab" gồm cả Gemma và Qwen.
- **0.12.0** (Đã phát hành, cải tiến): Gemma: "Viết tiếp" nối liền mạch hơn, không mở lại bằng câu dẫn, không lặp hay chép lại phần đã viết.
- **0.12.0** (Đã phát hành, cải tiến): Gemma: câu trả lời không còn đọc lại ghi chú của thư viện hay nói về ghi chú đó.
- **0.12.0** (Đã phát hành, cải tiến): Gemma: thanh tải và nạp mô hình không còn nhảy lùi.
- **0.12.0** (Đã phát hành, vấn đề đã biết): Với Gemma 1B và E2B, câu trả lời đôi khi lạc đề, thiếu công thức, đánh số lại hoặc bỏ dở một mục khi "Viết tiếp".
- **0.13.0** (Đã phát hành, hiệu năng): Gemma tự rời bộ nhớ card đồ họa sau 5 phút không dùng (đổi được trong Cài đặt).
- **0.13.0** (Đã phát hành, thay đổi): Dừng hoặc xóa Qwen không còn cần bước xác nhận 18 tuổi; trả lời "chưa đủ 18" thì Qwen tự dừng.

### AI qua API (Gemini, Claude, Groq)

- **0.1.0** (Bản phát triển, không phát hành, tính năng mới): AI đọc đề bài và dựng mô phỏng; mọi con số do chương trình tính, bạn xác nhận bảng 'Tôi hiểu đề như sau' trước.
- **0.2.0** (Đã phát hành, tính năng mới): Hướng dẫn lấy khóa API Gemini ngay trong Cài đặt (người tạo khóa phải từ 18 tuổi).
- **0.2.0** (Đã phát hành, cải tiến): Lỗi hết lượt, khóa sai hay tên mô hình sai được giải thích bằng lời dễ hiểu.
- **0.2.0** (Đã phát hành, thay đổi): AI mặc định là Gemini (có gói miễn phí); bỏ LM Studio.
- **0.3.0** (Đã phát hành, tính năng mới): Màn hình 'Kết nối AI' với nút 'Kiểm tra key'; thêm Claude bên cạnh Gemini.
- **0.3.0** (Đã phát hành, tính năng mới): Dự phòng miễn phí Groq khi Gemini hoặc Claude hết lượt.
- **0.3.0** (Đã phát hành, cải tiến): Tự thử lại khi máy chủ AI bận (tối đa 3 lần), giới hạn lượt AI mỗi ngày, nhớ đề đã xác nhận để không hỏi AI lại.
- **0.3.0** (Đã phát hành, sửa lỗi): Bấm 'Thử lại' trong hộp thoại lỗi không còn tự hủy.
- **0.3.0** (Đã phát hành, thay đổi): Bỏ OpenAI; AI dùng Gemini (mặc định) hoặc Claude.
- **0.3.0** (Đã phát hành, vấn đề đã biết): Mô hình dự phòng Groq chưa được thử với khóa thật.
- **0.4.0** (Chưa xác minh, tính năng mới): Think: rà soát câu trả lời bằng một nhà cung cấp AI thứ hai.
- **0.4.0** (Chưa xác minh, sửa lỗi): Think với Gemini và dự phòng Groq luôn bị từ chối.
- **0.4.1** (Đã phát hành, tính năng mới): Think: một nhà cung cấp AI thứ hai rà soát và viết lại câu trả lời.
- **0.4.1** (Đã phát hành, sửa lỗi): Think không còn bị từ chối khi dùng Gemini kèm dự phòng Groq.
- **0.6.0** (Đã phát hành, tính năng mới): Trên ứng dụng desktop, câu trả lời của AI trực tuyến (Gemini, Claude, Groq) hiện dần trong khi đang viết.
- **0.6.0** (Đã phát hành, cải tiến): Lỗi AI được nói bằng lời dễ hiểu (hết lượt, sai khóa, mất mạng, chương trình trên máy chưa mở…), dòng “gửi tới” nêu đúng nơi câu hỏi sẽ được gửi, và nhà cung cấp dự phòng chỉ trả lời khi nhà cung cấp chính hết lượt hoặc hết tiền.
- **0.6.0** (Đã phát hành, bảo mật): Giới hạn lượt AI mỗi ngày chắc chắn hơn (mặc định 100 lượt).
- **0.6.0** (Đã phát hành, vấn đề đã biết): Chưa đánh giá cách giảng với Gemini, Claude hoặc Groq thật (chưa có khóa để thử).
- **0.8.0** (Đã gộp, chưa phát hành, cải tiến): Bảng "Tôi hiểu đề như sau" báo khi đề cho một đại lượng mà cách bố trí đang chọn không dùng tới.
- **0.8.0** (Đã gộp, chưa phát hành, cải tiến): Khi AI đọc đề: số viết dạng 4.10⁻⁸ được đọc đúng, số bịa rất nhỏ bị chặn chắc hơn, và bảng báo khi dấu của điện tích có thể không khớp với đề.
- **0.8.0** (Đã gộp, chưa phát hành, sửa lỗi): Khi AI đọc một đề va chạm có câu "bỏ qua ma sát", nó không còn tự đặt độ lệch tâm bằng 0; độ lệch tâm chỉ lấy từ đề hoặc do em nhập.
- **0.8.1** (Đã phát hành, cải tiến): Bảng "Tôi hiểu đề như sau" báo khi đề cho một đại lượng mà cách bố trí đang chọn không dùng tới.
- **0.8.1** (Đã phát hành, cải tiến): Khi AI đọc đề: số viết dạng 4.10⁻⁸ được đọc đúng, số bịa rất nhỏ bị chặn chắc hơn, và bảng báo khi dấu của điện tích có thể không khớp với đề.
- **0.8.1** (Đã phát hành, cải tiến): AI đọc đề hiểu số thập phân dài như 0,2187 là một số.
- **0.8.1** (Đã phát hành, sửa lỗi): Khi AI đọc một đề va chạm có câu "bỏ qua ma sát", nó không còn tự đặt độ lệch tâm bằng 0; độ lệch tâm chỉ lấy từ đề hoặc do em nhập.
- **0.8.1** (Đã phát hành, sửa lỗi): Khi AI giải thích lời giải mà chép nguyên công thức của một bước, lời giải thích không còn bị ẩn nhầm.

## V. Cải tiến mô phỏng 3D Sinh học

Mô phỏng 3D Sinh học xuất hiện lần đầu ở phiên bản 0.6.0 (Đã phát hành); các phiên bản trước không có ghi chú nào về mô phỏng 3D Sinh học.

- **0.6.0** (Đã phát hành, tính năng mới): Mô phỏng Nguyên phân 3D cho tế bào động vật và thực vật: 7 bước, phát/tạm dừng/từng bước, xoay, chọn một bộ phận để đọc chức năng, có Thẻ Khoa học riêng.
- **0.6.0** (Đã phát hành, tính năng mới): Nguyên phân 3D: nút “Hỏi thầy về bộ phận này” mở AI Teacher với câu hỏi viết sẵn về bộ phận đang chọn.
- **0.6.0** (Đã phát hành, vấn đề đã biết): Mô tả các kì của Nguyên phân 3D đang chờ giáo viên duyệt.
- **0.7.0** (Đã phát hành, tính năng mới): Giảm phân 3D: 12 bước từ G1 tới phân chia tế bào chất II ở tế bào động vật, có trao đổi chéo và điểm bắt chéo. Số NST, crômatit, ADN do mô hình đếm; hình 3D và hình 2D dùng cùng một lần sắp xếp ngẫu nhiên.
- **0.7.0** (Đã phát hành, tính năng mới): ADN → mARN → Protein 3D: chuỗi xoắn kép mở ra, mARN được tổng hợp rồi ribôxôm dịch từng bộ ba. Chữ cái, bộ ba và axit amin lấy từ trình tự em nhập và bảng mã di truyền.
- **0.7.0** (Đã phát hành, tính năng mới): Đột biến điểm 3D: ADN bình thường và ADN đột biến đặt cạnh nhau, kèm mARN và chuỗi axit amin trước và sau đột biến; chỗ nuclêôtit thay đổi và các axit amin khác nhau được tô nổi.
- **0.7.0** (Đã phát hành, tính năng mới): Di truyền Mendel 3D: bố mẹ, giao tử, bảng Punnett và cột con lai cao theo xác suất; phần con lai ngẫu nhiên dùng cùng lần tạo ngẫu nhiên với bảng 2D.
- **0.7.0** (Đã phát hành, tính năng mới): Động học enzyme 3D: tỉ lệ enzyme đang gắn cơ chất theo v/Vmax của công thức trong bài (làm tròn); có các dạng enzyme gắn chất ức chế và thang “1 hạt = … mM”.
- **0.7.0** (Đã phát hành, tính năng mới): Khuếch tán & thẩm thấu 3D: số hạt mỗi ngăn theo định luật Fick ở mọi thời điểm, hạt đi qua lỗ màng; ống chữ U có thước cm và mực nước lấy từ đồ thị của bài.
- **0.7.0** (Đã phát hành, tính năng mới): Hardy–Weinberg, Phiêu bạt di truyền, Tăng trưởng logistic và Con mồi – vật ăn thịt có hình 3D đơn giản: mỗi hình là một cá thể hoặc một nhóm cá thể (có ghi chú), số lượng lấy từ mô hình.
- **0.7.0** (Đã phát hành, cải tiến): Nguyên phân 3D: mỗi crômatit co xoắn dần ngay tại chỗ, ánh sáng mới, tên bộ phận hiện trên hình, máy ảnh chuyển cảnh mượt; ở chất lượng Cao có màng nhân kép vỡ thành túi nhỏ, trung tử 9 bộ ba vi ống và túi tạo tấm tế bào.
- **0.7.0** (Đã phát hành, cải tiến): Mỗi bài Sinh học có nút 3D / 2D và nhớ lựa chọn; khi chất lượng hiển thị là Thấp, máy không có WebGL hoặc card đồ họa gặp lỗi, bài tự dùng hình 2D và nói lý do.
- **0.7.0** (Đã phát hành, thay đổi): Các bài Sinh học mở bằng hình 3D; bấm 2D để quay lại hình cũ.
- **0.7.0** (Đã phát hành, vấn đề đã biết): Bốn bài về quần thể (Hardy–Weinberg, Phiêu bạt di truyền, Tăng trưởng logistic, Con mồi – vật ăn thịt) mới có hình 3D đơn giản; hình 3D riêng, chi tiết như các bài khác sẽ có trong một bản cập nhật sau.
- **0.7.0** (Đã phát hành, vấn đề đã biết): Lời văn và cách vẽ của các hình 3D mới đang chờ giáo viên duyệt. Hình dạng, kích thước, vị trí và chuyển động trong hình 3D chỉ là minh họa; chỉ số lượng và tỉ lệ lấy từ mô hình.
- **0.7.0** (Đã phát hành, vấn đề đã biết): Giảm phân 3D chỉ vẽ tế bào động vật và bốn tế bào con bằng nhau (phân chia không đều ở con cái chỉ được ghi chú); chưa có giảm phân ở thực vật.
- **0.7.1** (Đã phát hành, tính năng mới): Bốn bài quần thể có khung cảnh 3D ngoài trời riêng: Hardy–Weinberg (con vật mang màu kiểu gen, hũ vốn gen, đi qua từng thế hệ), Phiêu bạt di truyền (mỗi lần chạy là một hòn đảo, có cờ khi chỉ còn một alen), Tăng trưởng logistic (đàn trong hàng rào, cột đo có vạch K, thanh thời gian vẽ đường N(t)), Con mồi – vật ăn thịt (hai loài trên đồng cỏ, hai ống đo và bảng quỹ đạo pha). Bấm vào con vật hay cột đo để xem thẻ giải thích; ba bài sau còn đưa hình tới gần chỗ đã bấm.
- **0.7.1** (Đã phát hành, cải tiến): Mọi bài Sinh học 3D có sân khấu mới: nền dải màu, ánh sáng kiểu phòng chụp, vật liệu riêng cho màng, nhiễm sắc thể, ADN, protein, thủy tinh và chất lỏng. Ở chất lượng Cao trên máy có card đồ họa rời còn có bóng đổ thật, bóng ở chỗ khuất và ánh sáng nổi.
- **0.7.1** (Đã phát hành, cải tiến): Nguyên phân và Giảm phân 3D: nhiễm sắc thể to và có khối hơn, thoi phân bào trong mờ, màng tế bào và màng nhân có viền rõ trên nền sáng; nhãn không bao giờ đè lên nhiễm sắc thể.
- **0.7.1** (Đã phát hành, cải tiến): ADN → mARN → Protein và Đột biến điểm 3D: chuỗi xoắn có mạch khung liền và cặp bazơ bo tròn, ARN pôlimeraza và ribôxôm trong suốt, tARN hình chữ L; khi Theo dõi dịch mã, máy quay tới gần ribôxôm.
- **0.7.1** (Đã phát hành, cải tiến): Di truyền Mendel 3D thành bàn thí nghiệm: khay Punnett có ô, ống đong cho tỉ lệ kiểu hình, đủ 16 kiểu gen ở góc nhìn Bảng Punnett, mỗi số đếm của lần tạo ngẫu nhiên có ghi tên nhóm. Động học enzyme 3D đặt trong bể kính.
- **0.7.1** (Đã phát hành, cải tiến): Khuếch tán & thẩm thấu 3D: bể kính hai ngăn có màng và lỗ thật, ống chữ U có mặt khum, thước có vạch khắc; bể và màng dễ thấy trên nền sáng.
- **0.7.1** (Đã phát hành, sửa lỗi): Thẩm thấu 3D: đáy mặt khum nay đúng bằng mực chất lỏng của mô hình, nên đọc ở đáy mặt khum ra đúng số.
- **0.7.1** (Đã phát hành, sửa lỗi): Động học enzyme 3D: hạt sản phẩm mới chỉ đi ra từ phức hợp enzyme–cơ chất (ES), không bao giờ từ phức hợp có chất ức chế (ESI).
- **0.7.1** (Đã phát hành, sửa lỗi): Đột biến điểm 3D: dấu “chuỗi kết thúc sớm” chỉ hiện khi bộ ba kết thúc thật sự đến sớm, không hiện khi chỉ mất trọn một bộ ba.
- **0.7.1** (Đã phát hành, sửa lỗi): Dịch mã 3D: màu bazơ của mARN và tARN không còn nhạt đi.
- **0.7.1** (Đã phát hành, sửa lỗi): Ở chất lượng Cao trên máy có card đồ họa rời, nền, màng tế bào và bóng dưới tế bào có đúng màu như ở các mức khác.
- **0.8.1** (Đã phát hành, tính năng mới): Sinh học: bài Tế bào nhân sơ và tế bào nhân thực (Sinh học 10, Bài 7–8), có hình 3D và 2D. Bấm một bộ phận để xem tên và chức năng.
- **0.8.1** (Đã phát hành, tính năng mới): Sinh học: bài Từ tế bào đến DNA. Phóng to qua 6 cấp, từ tế bào tới chuỗi xoắn kép DNA; mỗi cấp có thước tỉ lệ.
- **0.9.0** (Đã phát hành, tính năng mới): Sinh học 10: Các nguyên tố hóa học và nước; Các phân tử sinh học (phân tử 3D); Sinh trưởng của quần thể vi khuẩn; Khái quát về virus (hình 3D).
- **0.11.0** (Đã phát hành, tính năng mới): Hình 3D cho nhiều bài (bấm nút 3D trên hình): Vật lí — điện trường, điện thế, tụ điện, dòng điện, lực từ, cảm ứng điện từ, sóng điện từ, sóng cơ, giao thoa, sóng dừng, khí lí tưởng, nội năng và nhiệt lượng, hạt nhân, phóng xạ, các bài ném, chuyển động tròn đều, định luật II Kepler, con lắc đơn, con lắc lò xo; Hóa học — orbital, thành phần nguyên tử, hydrocarbon; Sinh học 12 — operon lac, di truyền liên kết với giới tính, liên kết gene, đột biến cấu trúc nhiễm sắc thể. Mọi số trong hình do SimLab tính, như hình 2D.
- **0.12.0** (Đã phát hành, tính năng mới): Nguyên phân và giảm phân 3D: "Làm mờ phần còn lại" để nhìn rõ phần đang chọn.

**Kiểm thử liên quan**

- **0.6.0**: App desktop bản release dựng trên máy người phát triển: chặn điều hướng ra trang ngoài, công thức KaTeX đúng vị trí, mô phỏng 3D mở được (AUDIT)
- **0.7.0**: 20/10/2026 trên b59cc1a: format, lint, typecheck sạch (prettier chỉ báo hai tệp ngoài kho, không được theo dõi: AGENTS.md, bench.json); 3933/3933 unit test (272 tệp); E2E 102/102 (chromium 72, chromium-3d 29, chromium-3d-perf 1); Rust fmt + clippy -D warnings + 221 test
- **0.7.0**: Lần chạy E2E đầu tiên có lỗi ngẫu nhiên do thư mục kết quả Playwright nằm trong vùng Vite theo dõi (tệp .html của trace làm trang tải lại giữa chừng) và do chờ quá ngắn khi mở mô-đun lần đầu; đã sửa ở b59cc1a (không bỏ bài kiểm tra nào, không đổi điều được kiểm; lần mở mô-đun đầu tiên được chờ tới 20 s như các bài khác, dự án 3D chạy tối đa 4 luồng)
- **0.7.1**: E2E đầy đủ (npm run test:e2e): 100 qua, 2 hỏng, 1 không chạy (dự án chromium-3d-perf, phụ thuộc chromium-3d). Hỏng: mitosis3d.spec.ts 'plays through every stage' (hình 3D tự về 2D khi chạy phần mềm) và 'boxes never overlap' (chỉ khi chạy song song; chạy riêng thì qua). Bài đầu hỏng y hệt trên main 433c3a9 trong cùng sandbox, nên không do thay đổi này; chưa chạy trên máy Windows
- **0.7.1**: E2E trên cổng 1421 (một worktree khác có thể dùng 1420; trạng thái lưu của E2E được viết lại cho cổng 1421): dự án chromium 70/73; 3 bài hỏng vì tự ghi gốc http://localhost:1420 (ai-flow.spec.ts "first run" ×2, learner.spec.ts "touch screens get 40px targets"), bản sao chỉ đổi gốc sang 1421 thì qua 3/3. Hai trong bốn lần chạy dự án chromium còn hỏng thêm studio.spec.ts:137, chemistry.spec.ts:24, lesson-flow.spec.ts:74: quá giờ khi 8 luồng cùng mở mô-đun lần đầu lúc dev server còn lạnh (chạy riêng thì qua; ở lần qua mất 17,9 s, 39,6 s, 43,0 s). chromium-3d 31/31 và chromium-3d-perf 1/1 (chạy với --no-deps vì dự án chromium hỏng 3 bài do cổng)
- **0.7.1**: E2E 22/10/2026 trên cổng 1421 (trạng thái lưu viết cho 1421): dự án chromium 71/74 với 4 luồng; 3 bài hỏng chỉ vì tự ghi gốc http://localhost:1420 (ai-flow.spec.ts "first run" ×2, learner.spec.ts "touch screens get 40px targets"), bản sao chỉ đổi gốc và đường dẫn import thì qua (24/24 bài của hai tệp). Lần chạy 8 luồng trước đó còn 4 bài quá giờ 60 s khi chờ trang mở đầu (chemistry.spec.ts:83, studio.spec.ts:346, teacher.spec.ts:190, board.spec.ts:656); chạy riêng qua 4/4 trong 8,7 s. chromium-3d 34/34 và chromium-3d-perf 1/1 (chạy với --no-deps). studio.spec.ts 7/7 sau khi tab đổi thành “Vật lý”
- **0.7.1**: 22/10/2026 trên máy Windows, feat/0.7.1 ở 2b069b6: format, lint, typecheck sạch; 4203 unit test qua (307 tệp), 1 bỏ qua có điều kiện (postfx.gpu.test.ts); E2E chromium-3d 34/34 và @perf 7/7 lần chạy riêng (p95 66,6–66,7 ms) trên cổng 1421; dự án chromium vẫn có 3 bài chỉ hỏng vì tự ghi gốc http://localhost:1420 như các dòng trên
- **0.8.0**: PR #91: unit đạt (1 test chập chờn khi máy tải nặng, chạy riêng đạt); CI 8/8 gồm cả E2E 3D (docs/work-log/2026-10-27-k-virtual-lab.md)
- **0.11.0**: Nhánh cuối feat/255-sh12-ecology: vitest 5747 đạt và spelling.test sau khi sửa (3 bỏ qua có sẵn); typecheck và lint đạt; E2E chromium và chromium-3d đạt trong thư mục tạm (test "touch screens" chỉ hỏng ở thư mục tạm)
- **0.11.0**: Mỗi PR 3D #309–#316 và #317: CI 8/8 xanh trước khi gộp (gh pr checks)
- **0.13.0**: Nhánh gộp, máy A 24/12/2026: Vitest 8266 đạt, 1 lỗi do thư mục thử mượn chung gói cài đặt (tests/gestures/devServer.test.ts); E2E Playwright thường 417 đạt và 4 bài hỏng khi máy ngủ giữa lượt, chạy lại 3 lần đều đạt; 3D: 28 đạt và 1 bài hỏng cùng lý do, chạy lại 3 lần đều đạt
- **0.13.0**: Thử phá 163 chủ đề qua ba lượt cửa sổ (thường, nhỏ, nhỏ với 3D): 9928 thao tác, không chủ đề nào hỏng
- **0.13.0**: Đợt sửa lỗi (PR #499), máy A 25/12/2026: Vitest 8841 đạt, 3 bỏ qua như trước; CI của PR: Rust Windows và Ubuntu, giao diện, game, test trình duyệt 2D và 3D
- **0.13.1**: CI của PR #502 (lượt 52349664361, 6815ae63): Vitest 9183 đạt, 3 bỏ qua; SimLab 3D 7569 đạt; Rust Windows 312, Ubuntu 306; test trình duyệt 421 (2D), 162 (3D), 1 đo tốc độ
- **0.13.1**: Bản đã cài từ bộ cài phát hành (SHA-256 trùng với tệp trên GitHub), thử bằng tay sáng 29/12/2026 trên RTX 5060: bài 3D, SimLab 3D, AI Teacher, lưu và mở tệp chạy được; các lỗi gặp ghi ở bản 0.13.2
- **0.14.0**: Test đơn vị của ứng dụng và của SimLab 3D chạy trên máy A; toàn bộ chạy ở CI của PR
- **0.15.0**: Test đơn vị của ứng dụng, của SimLab 3D và của phần lõi chạy trên máy A; toàn bộ chạy ở CI của PR

## VI. Lịch sử bảo mật, hiệu năng và kết quả kiểm thử

### Bảo mật

- **0.2.0** (Đã phát hành): Bản cập nhật trong app được ký số và kiểm tra chữ ký trước khi dùng.
- **0.3.0** (Đã phát hành): Lần đầu mở app hỏi xác nhận đủ 18 tuổi và điều khoản; chưa xác nhận thì không lưu khóa và không gọi AI.
- **0.3.0** (Đã phát hành): Nhãn 'Nội dung do AI hỗ trợ' và nút báo cáo; chặn đề có thông tin cá nhân; lọc câu trả lời của AI; nhật ký sự cố chỉ ghi loại và thời gian; trang Quyền riêng tư.
- **0.4.0** (Chưa xác minh): Tra Wikipedia thành tùy chọn, mặc định tắt.
- **0.4.0** (Chưa xác minh): Gỡ phần mã Ollama cũ; trang ngoài chỉ mở từ một danh sách cố định.
- **0.4.1** (Đã phát hành): Tra Wikipedia thành tùy chọn, mặc định tắt (bản fork trước đó gửi câu hỏi tới Wikipedia mỗi lần mà không báo).
- **0.4.1** (Đã phát hành): Trang ngoài chỉ mở được từ một danh sách cố định.
- **0.5.2** (Đã phát hành): Mỗi đoạn trả lời hiện dần của Gemma đều qua bộ lọc an toàn; có đoạn không an toàn thì cả câu trả lời bị thu lại.
- **0.6.0** (Đã phát hành): Quy trình phát hành chặt hơn: chỉ phát hành mã đã có trên nhánh chính, bước ký số chạy riêng, mọi công cụ tự động được ghim đúng phiên bản; bật quét bí mật và cảnh báo thư viện có lỗ hổng.
- **0.6.0** (Đã phát hành): Liên kết do AI viết không còn bấm được, và cửa sổ app không mở trang web lạ bên trong.
- **0.6.0** (Đã phát hành): Tài liệu và ghi chú đưa cho AI được đánh dấu là dữ liệu tham khảo, không phải lệnh.
- **0.6.0** (Đã phát hành): Giới hạn lượt AI mỗi ngày chắc chắn hơn (mặc định 100 lượt).
- **0.6.0** (Đã phát hành): Mô hình Gemma và giọng đọc trên máy luôn tải đúng một phiên bản đã ghim.
- **0.7.0** (Đã phát hành): Chụp ảnh đề bài nay cũng theo cổng an toàn và bộ lọc nội dung; khi em chọn Gemma, ảnh không bao giờ được gửi lên mạng.
- **0.7.0** (Đã phát hành): Hộp cập nhật bắt buộc và câu hỏi về tuổi hiện lại nếu bị đóng bằng phím Esc.
- **0.7.0** (Đã phát hành): Câu hỏi bị chặn ở lại ô nhập để em sửa, không còn bị lưu hay gửi đi sau đó.
- **0.7.1** (Đã phát hành): Phần lõi của ứng dụng dùng bản mới của thư viện kiểm tra chứng chỉ khi kết nối Internet.
- **0.8.0** (Đã gộp, chưa phát hành): Cập nhật các thư viện có lỗ hổng đã biết và các phụ thuộc khác.
- **0.8.1** (Đã phát hành): Cập nhật các thư viện có lỗ hổng đã biết và các phụ thuộc khác.
- **0.8.2** (Đã phát hành): Cập nhật hai thư viện mạng có lỗ hổng đã biết.
- **0.12.0** (Đã phát hành): Phòng chơi chung chỉ mở trong mạng nội bộ khi em tạo phòng, chỉ nhận kết nối từ SimLab và giới hạn số kết nối.
- **0.12.2** (Đã phát hành): Cập nhật ba thư viện của phần lõi để vá các lỗi bảo mật mới được công bố.
- **0.12.4** (Đã phát hành): Cập nhật một thư viện của phần lõi để vá hai lỗi bảo mật mới được công bố.
- **0.13.0** (Đã phát hành): Tăng cường quyền riêng tư: giọng đọc "Tự động" ưu tiên giọng đọc ngay trên máy; camera chụp đề tự tắt khi cửa sổ bị ẩn hoặc thu nhỏ; khi chưa có AI nào sẵn sàng trả lời thì câu hỏi không được gửi đi tra cứu. Cập nhật một thư viện có cảnh báo bảo mật.
- **0.13.0** (Đã phát hành): Nhận ra nhiều cách nói hơn khi bạn gặp khủng hoảng, cả khi gõ không dấu, và hiện ngay số điện thoại hỗ trợ; lời nhắn đó không gửi tới AI. Phần nói về dữ liệu gửi đi trong Cài đặt đã viết lại cho đúng với những gì ứng dụng thật sự gửi.
- **0.13.2** (Đã phát hành): Bộ lọc an toàn của AI Teacher và khung trò chuyện nhận ra thêm nhiều cách viết của câu cầu cứu, yêu cầu nguy hiểm và số điện thoại.

### Hiệu năng

- **0.5.0** (Đã phát hành): Bộ cài và gói cập nhật nhỏ hơn: bộ cài 21,6 MB (0.4.1) → 11,7 MB, gói cập nhật 32,1 MB → 18,2 MB.
- **0.5.2** (Đã phát hành): Tìm nhanh chỉ được tải khi dùng lần đầu (gói 6 kB), nên app mở vẫn nhẹ.
- **0.6.0** (Đã phát hành): Không tra Wikipedia khi Gemma đã có ghi chú phù hợp trong thư viện.
- **0.7.0** (Đã phát hành): Hình 3D chỉ vẽ lại khi có thay đổi, chia mức chi tiết theo chất lượng hiển thị và giải phóng bộ nhớ khi rời bài; khi máy chậm, chuyển động bớt mượt nhưng số liệu vẫn giữ nguyên độ chính xác.
- **0.7.1** (Đã phát hành): Các hiệu ứng ánh sáng nặng chỉ bật ở chất lượng Cao trên máy có card đồ họa rời; máy dùng đồ họa tích hợp không bị nâng mức và không có các hiệu ứng này, mức Thấp vẫn dùng hình 2D.
- **0.12.5** (Đã phát hành): Bài học đang dừng không vẽ lại liên tục nữa: hình chỉ vẽ lại khi có gì thay đổi (đổi thông số, bấm Bước, đổi giao diện…), nên máy đỡ tốn pin. Mở SimLab 3D thì bài đang chạy tự dừng.
- **0.12.5** (Đã phát hành): APK cho điện thoại nhẹ hơn: không còn video giới thiệu SimLab 3D (nút xem video ẩn trên điện thoại) và không còn phần chạy AI trên máy. Bộ cài máy tính bỏ một tệp trùng.
- **0.13.0** (Đã phát hành): Nhẹ hơn: phần lớn bài 3D mở ra đứng hình ngắn hơn nhiều, SimLab ngừng vẽ khi cửa sổ thu nhỏ, Cài đặt và khung trò chuyện chỉ tải khi bạn mở, hình vẽ không quá 60 khung mỗi giây.
- **0.13.0** (Đã phát hành): Gemma tự rời bộ nhớ card đồ họa sau 5 phút không dùng (đổi được trong Cài đặt).
- **0.13.1** (Đã phát hành): Bài Phiêu bạt di truyền, thử thách Cộng hưởng, đồ thị, khung trò chuyện và phòng Động học của SimLab 3D chạy nhẹ hơn; kết quả tính không đổi.

### Kết quả kiểm thử

**0.1.0** (Bản phát triển, không phát hành)

- Bộ đề chuẩn 31 bài; E2E Playwright (PROGRESS '2026-09-29 \| 3')
- Đo hiệu năng: khởi động 0,28 s, JS ban đầu 168 KB gzip (PROGRESS '2026-09-29 \| 6')
- Job 'Tests before packaging' đạt ở run 36565163753 và 36573143091
- Số lượng unit/E2E/Rust test của bản này: chưa xác minh được

**0.2.0** (Đã phát hành)

- 317 unit test, 27 E2E, 21 Rust test đạt (PROGRESS '2026-10-05 \| sửa')
- Job 'Tests before packaging' đạt (run 37257271728)

**0.3.0** (Đã phát hành)

- Job 'Tests before packaging' đạt (run 37489652593); test bảo đảm bản THPT không chứa mã Gemini (PROGRESS 3b.1)
- E2E Kết nối AI (khóa đúng/sai/hết hạn mức/mất mạng), E2E 1366×768, test chữ ký thứ hai (commit e041c0b, 1409eeb, 511fef2)
- Tổng số unit/E2E/Rust test của 0.3.0: chưa xác minh được (các hàng 3b của PROGRESS không ghi số)

**0.4.0** (Chưa xác minh)

- format:check + lint + typecheck sạch, 412 unit test, build (PROGRESS 'fork-sửa'); 61 tệp / 416 test (PROGRESS 'fork-kiểm')
- 4 E2E Thầy AI mới; số liệu kiểm tra cuối của 0.4.0: chưa xác minh được (PROGRESS trỏ tới docs/AI\_TUTOR.md nhưng tài liệu đó không có số test)

**0.4.1** (Đã phát hành)

- 457 unit, 47 E2E, Rust 53 + 48 (bản chính + THPT), clippy (PROGRESS 'fork-0.4.1'; mô tả PR #7; commit e342263)
- Thử thật: tải Gemma 270M (≈ 343 MB), nạp lên GPU AMD, trả lời trên máy trong 39 s (PROGRESS 'fork-0.4.1')
- Job 'Tests before packaging' đạt (run 38210325461)

**0.4.2** (Chưa xác minh)

- 467 unit, 47 E2E (Edge 154), Rust 60 + 55 (bản chính + THPT), clippy; chọn RTX → mở lại → WebGPU báo nvidia/blackwell (PROGRESS 'fork-0.4.2')

**0.4.3** (Chưa xác minh)

- 491 unit, 48 E2E (Edge 154), Rust 63 + 57 (PROGRESS 'fork-0.4.3')
- Mâu thuẫn: mô tả PR #8 ghi 'npm run check PASS — 484 test', 'E2E 48/48', 'Rust … 58 test'; chưa xác minh được lần chạy nào đúng

**0.5.0** (Đã phát hành)

- format:check/lint/typecheck đạt; 553 unit; E2E 49/49; Rust fmt + clippy + 61 test; build; thử tay tải giọng MMS 115 MB và bài giảng mẫu trên bảng (PR #14, PROGRESS '0.5.0-gộp')
- 558 unit, 49 E2E, build; xem tận mắt 1366×768 sáng/tối (PROGRESS '0.5.0-gọn', vẫn trong PR #14)
- Job 'Tests before packaging' đạt (run 38336613170)

**0.5.1** (Đã gộp, chưa phát hành)

- format/lint/typecheck đạt; 565 unit; E2E 49/49; Rust fmt + clippy + 62 test; build web + bản release; dựng thử gói MSIX trên máy (12 MB) (PR #15, PROGRESS '0.5.1-store')
- PR #17: prettier, YAML hợp lệ, test cấp app (63)

**0.5.2** (Đã phát hành)

- format:check, lint, typecheck sạch; 587 unit test (86 tệp); build; 49 E2E; ảnh 1366×768 sáng/tối (PR #18, PROGRESS '0.5.2-ui-polish')
- Trạng thái ban đầu của audit tại c25ad9d: Rust fmt/clippy/62 test; 587 unit; 49 E2E; npm audit 0; CI 4/4 (AUDIT G0)
- Job 'Tests before packaging' đạt (run 38415240996)
- Hai E2E mở module Sinh học lần đầu có thể hết giờ khi chạy song song trên Windows; lần chạy đầu của PR #19 có 4 lần hết giờ khi máy tải nặng, chạy lại thì qua

**0.6.0** (Đã phát hành)

- format, lint, typecheck sạch; 792/792 unit test (106 tệp); E2E 52/52 hai lần liên tiếp; Rust fmt + clippy -D warnings + 71 test; npm audit 0; cargo audit 0 lỗ hổng (2 cảnh báo cũ); build web (docs/AUDIT\_2026-10-13.md 'Kiểm tra cuối (14/10)', đầu PR #20)
- App desktop bản release dựng trên máy người phát triển: chặn điều hướng ra trang ngoài, công thức KaTeX đúng vị trí, mô phỏng 3D mở được (AUDIT)
- Gemma 270M/1B chạy thật trên card NVIDIA RTX 5060; đánh giá 30 câu chấm lại ngày 14/10, cùng thước chấm và cùng cách sinh chữ (greedy, Gemma 1B, docs/TEACHING\_EVAL.md): câu trả lời về khái niệm/hiểu lầm kết thúc bằng câu hỏi kiểm tra ở 43,8 % với lời nhắc của PR #20 (f527f18) và chỉ 18,8 % với lời nhắc v2 trên nhánh local. Các số 4 % → 42 % và 29 % → 23 % trong AUDIT G3 theo thước chấm lúc đó, không so trực tiếp được
- Benchmark 168/168 lượt, 42 câu, Gemma 1B: cách sinh văn bản mới tăng ý chính đúng 13,4 điểm với prompt cũ (kiểm định dấu p = 0,007; câu đúng, McNemar p = 0,031); lời nhắc của PR #20 (f527f18) không đúng hơn prompt cũ; nhánh local dùng lời nhắc v2, đo được ý chính đúng 31,3 % (prompt và cách sinh cũ) → 47,7 % (docs/TEACHING\_EVAL.md)
- Workflow 'Security checks' đạt trên PR #20 (2026-10-13T19:05:44Z)
- Số test của các commit sau đầu PR f527f18: xem docs/PROGRESS.md hàng '0.6.0-g6-g7' (số cuối cùng được ghi ở đó)
- Số test sau phần G8 (051816b và commit tài liệu kèm theo): xem docs/PROGRESS.md hàng '0.6.0-g8'
- Science Studio + chuẩn bị phát hành (19/10/2026, nhánh feat/science-studio): xem docs/PROGRESS.md hàng '0.6.0-studio' và docs/work-log/2026-10-19-release-prep.md

**0.7.0** (Đã phát hành)

- 20/10/2026 trên b59cc1a: format, lint, typecheck sạch (prettier chỉ báo hai tệp ngoài kho, không được theo dõi: AGENTS.md, bench.json); 3933/3933 unit test (272 tệp); E2E 102/102 (chromium 72, chromium-3d 29, chromium-3d-perf 1); Rust fmt + clippy -D warnings + 221 test
- Lần chạy E2E đầu tiên có lỗi ngẫu nhiên do thư mục kết quả Playwright nằm trong vùng Vite theo dõi (tệp .html của trace làm trang tải lại giữa chừng) và do chờ quá ngắn khi mở mô-đun lần đầu; đã sửa ở b59cc1a (không bỏ bài kiểm tra nào, không đổi điều được kiểm; lần mở mô-đun đầu tiên được chờ tới 20 s như các bài khác, dự án 3D chạy tối đa 4 luồng)
- Build web, bộ cài Windows (NSIS + MSI, npm run tauri build) và kiểm tra app thật: xem docs/PROGRESS.md hàng '0.7.0'

**0.7.1** (Đã phát hành)

- 20/10/2026 trong sandbox đám mây (Linux) trên a5661cb + tài liệu: npm run check sạch (format, lint, typecheck) và 3942/3942 unit test (274 tệp); npm run format:check sạch
- E2E đầy đủ (npm run test:e2e): 100 qua, 2 hỏng, 1 không chạy (dự án chromium-3d-perf, phụ thuộc chromium-3d). Hỏng: mitosis3d.spec.ts 'plays through every stage' (hình 3D tự về 2D khi chạy phần mềm) và 'boxes never overlap' (chỉ khi chạy song song; chạy riêng thì qua). Bài đầu hỏng y hệt trên main 433c3a9 trong cùng sandbox, nên không do thay đổi này; chưa chạy trên máy Windows
- 21/10/2026 trên máy Windows (16 luồng), nhánh feat/0.7.1 sau khi gộp main (3bdb73a) cùng ghi chú này: npm run check sạch (format, lint, typecheck) và 4117 unit test qua, 1 bỏ qua có điều kiện (src/ui/three/postfx.gpu.test.ts chỉ chạy khi có WebGL 2 thật); npm run format:check sạch; cargo test trong src-tauri 221 qua
- E2E trên cổng 1421 (một worktree khác có thể dùng 1420; trạng thái lưu của E2E được viết lại cho cổng 1421): dự án chromium 70/73; 3 bài hỏng vì tự ghi gốc http://localhost:1420 (ai-flow.spec.ts "first run" ×2, learner.spec.ts "touch screens get 40px targets"), bản sao chỉ đổi gốc sang 1421 thì qua 3/3. Hai trong bốn lần chạy dự án chromium còn hỏng thêm studio.spec.ts:137, chemistry.spec.ts:24, lesson-flow.spec.ts:74: quá giờ khi 8 luồng cùng mở mô-đun lần đầu lúc dev server còn lạnh (chạy riêng thì qua; ở lần qua mất 17,9 s, 39,6 s, 43,0 s). chromium-3d 31/31 và chromium-3d-perf 1/1 (chạy với --no-deps vì dự án chromium hỏng 3 bài do cổng)
- 22/10/2026 trên máy Windows (16 luồng), nhánh feat/0.7.1 ở 7f35c78 cùng tài liệu của bước hoàn tất: npm run format:check, lint, typecheck sạch; 4200 unit test qua (307 tệp), 1 bỏ qua có điều kiện (src/ui/three/postfx.gpu.test.ts chỉ chạy khi có WebGL 2 thật); npm run build qua; npm run tauri build qua (Rust release 4 phút 26 giây, 0 cảnh báo): SimLab\_0.7.1\_x64-setup.exe 11,73 MiB và SimLab\_0.7.1\_x64\_en-US.msi 12,49 MiB. Phần Rust không đổi so với main b6d7298 nên không chạy lại cargo fmt/clippy/test (21/10/2026: cargo test 221 qua)
- E2E 22/10/2026 trên cổng 1421 (trạng thái lưu viết cho 1421): dự án chromium 71/74 với 4 luồng; 3 bài hỏng chỉ vì tự ghi gốc http://localhost:1420 (ai-flow.spec.ts "first run" ×2, learner.spec.ts "touch screens get 40px targets"), bản sao chỉ đổi gốc và đường dẫn import thì qua (24/24 bài của hai tệp). Lần chạy 8 luồng trước đó còn 4 bài quá giờ 60 s khi chờ trang mở đầu (chemistry.spec.ts:83, studio.spec.ts:346, teacher.spec.ts:190, board.spec.ts:656); chạy riêng qua 4/4 trong 8,7 s. chromium-3d 34/34 và chromium-3d-perf 1/1 (chạy với --no-deps). studio.spec.ts 7/7 sau khi tab đổi thành “Vật lý”
- Chưa kiểm bản dựng thật bằng exe + CDP: ngày 22/10/2026 SimLab đã cài (D:/SimLab/stem-sim-lab.exe) đang mở trên máy, nên bước này bỏ qua để không đụng tới tiến trình đó
- 22/10/2026 trên máy Windows, feat/0.7.1 ở 2b069b6: format, lint, typecheck sạch; 4203 unit test qua (307 tệp), 1 bỏ qua có điều kiện (postfx.gpu.test.ts); E2E chromium-3d 34/34 và @perf 7/7 lần chạy riêng (p95 66,6–66,7 ms) trên cổng 1421; dự án chromium vẫn có 3 bài chỉ hỏng vì tự ghi gốc http://localhost:1420 như các dòng trên

**0.8.0** (Đã gộp, chưa phát hành)

- CI 8/8 (Frontend lint · typecheck · test · build, Rust ubuntu và windows, E2E, npm audit, cargo audit, gitleaks, dependency review) xanh trước khi gộp trên mọi PR, trừ #43, #44, #46 (PR sửa E2E chập chờn, gộp 23/10/2026 khi E2E còn đỏ, trước khi main bắt buộc 8 bước) (gh pr checks)
- PR #87: E2E đầy đủ trên máy 125/125 đạt (26/10/2026, trước lượt duyệt); sau khi sửa theo duyệt: E2E ai-flow + physics 35/35 đạt (bình luận trên PR #87)
- PR #88: unit 4269 đạt; E2E learner 6/6 và biology + project 17/17 đạt (phiên làm PR #88, 27/10/2026)
- PR #90 sau lượt duyệt 2: unit 4339 đạt; E2E physics + layout 17/17 đạt (docs/work-log/2026-10-26-b-standing-wave.md)
- PR #91: unit đạt (1 test chập chờn khi máy tải nặng, chạy riêng đạt); CI 8/8 gồm cả E2E 3D (docs/work-log/2026-10-27-k-virtual-lab.md)
- PR #93–#102 (rà soát giao diện i2): CI 8/8 xanh trước khi gộp; unit và E2E liên quan do phiên làm PR chạy, ghi trong work-log docs/work-log/2026-10-27-i2-\*.md và 2026-10-28-i2-graph-samples.md
- PR #103: unit src/ai + src/physics + tests/golden 606 đạt, E2E ai-flow 21 đạt (mô tả PR #103); CI 8/8 trước khi gộp

**0.8.1** (Đã phát hành)

- CI 8/8 xanh trên lượt cuối trước khi gộp của PR #198, #203, #204 (gh pr checks; laptop xác nhận khi bật tự gộp)
- PR #204: npm run check 5036 đạt (1 bỏ qua có sẵn); E2E đủ nhóm trên máy bàn 214/214 đạt (docs/work-log/2026-11-12-201-machine-info.md)
- PR #203: npm run check 5033 đạt; E2E đủ nhóm trên máy bàn 212/212 đạt (docs/work-log/2026-11-12-202-bench-text-theme-exit.md)
- 13/11/2026 trên máy Windows, cây mã giống hệt main a171a0f (cùng tree 6d4a35d): npm run test:slow 2/2 đạt (bước bắt buộc trước mỗi bản, docs/RELEASE.md)
- CI và Security checks xanh trên main a171a0f (gh run list, 13/11/2026); lượt Release 43438967262: job 'Tests before packaging' đạt

**0.8.2** (Đã phát hành)

- CI 8/8 xanh trên main 89217ab3 sau khi gộp #250, #252, #253 (gh run view, 14/11/2026)
- Trên máy, main 89217ab3: npm run check 5169/5173 đạt; 1 test quá thời gian 15 s khi máy bận (src/ai/numbers.test.ts), chạy riêng 15/15 đạt
- Lượt Release 43601965239: job 'Tests before packaging' đạt (2026-11-14T14:02:10Z); CI 8/8 xanh trên PR #254 trước khi gộp

**0.9.0** (Đã phát hành)

- Mỗi PR: CI 8/8 xanh trước khi gộp (gh pr checks)
- npm run test:slow: 2 passed (16/11/2026, trên nhánh fix/255-sgk-follow)
- Lượt Release 43790944755: job 'Tests before packaging' đạt (2026-11-16T02:24:21Z); 5/5 job đạt
- CI 8/8 xanh trên PR #273 trước khi gộp

**0.9.1** (Đã phát hành)

- Mỗi PR: CI 8/8 xanh trước khi gộp (gh pr checks)
- PR #275: vitest 5509 đạt, typecheck/lint/format đạt, E2E 64/65 trong thư mục tạm (bài RDKit chỉ hỏng ở thư mục tạm), CI 8/8 xanh trước khi gộp
- Lượt Release 43849341900: job 'Tests before packaging' đạt (2026-11-16T10:36:27Z); 5/5 job đạt

**0.10.0** (Đã phát hành)

- Mỗi PR: CI 8/8 xanh trước khi gộp (gh pr checks)
- Nhánh cuối feat/255-sh11-reproduction: vitest 5611 đạt (3 bỏ qua có sẵn), typecheck và lint đạt; E2E sh11-guided 20/20 trong thư mục tạm (test "touch screens" và bài RDKit chỉ hỏng ở thư mục tạm)
- Lượt Release 43987526826: job 'Tests before packaging' đạt (2026-11-17T00:36:38Z); 5/5 job đạt

**0.11.0** (Đã phát hành)

- Mỗi PR: CI 8/8 xanh trước khi gộp (gh pr checks)
- Nhánh cuối feat/255-sh12-ecology: vitest 5747 đạt và spelling.test sau khi sửa (3 bỏ qua có sẵn); typecheck và lint đạt; E2E chromium và chromium-3d đạt trong thư mục tạm (test "touch screens" chỉ hỏng ở thư mục tạm)
- Mỗi PR 3D #309–#316 và #317: CI 8/8 xanh trước khi gộp (gh pr checks)
- Lượt Release 44203229726: job 'Tests before packaging' đạt (2026-11-18T00:02:47Z); 5/5 job đạt

**0.12.0** (Đã phát hành)

- Mỗi PR: CI 8/8 xanh trước khi gộp (tự gộp sau CI)
- AI Teacher với Gemma 1B và E2B thật trên máy bàn (RTX 4080): thử lại sau #343, #344, #345, #346, #347, #349 (app 0.12.0 mở bình thường); kết quả trong các bình luận của #342
- Qwen 3.5 9B trong app: máy bàn thử trên RTX 4080 (#328)
- Phòng chơi LAN: thử trên một máy, 9/10 rồi 3/3 đạt (#339); chưa thử trên hai máy
- npm run test:slow: 2 đạt trước lượt Release (20/11/2026)
- Lượt Release 44700384834: job 'Tests before packaging' đạt (2026-11-20T08:17:13Z); 5/5 job đạt

**0.12.1** (Đã phát hành)

- #353: E2E learner.spec, project.spec, post198-game.spec 296/296 đạt; Vitest src/app/layout, src/app/learner, spelling, tauri-config 56/56 đạt; typecheck đạt; game: tsc, ESLint, Prettier đạt
- Lượt Release 44830235120: job 'Tests before packaging' đạt (2026-11-20T22:47:01Z); 5/5 job đạt

**0.12.2** (Đã phát hành)

- #360: npx vitest run src/teacher tests/game-guide.test.ts tests/app-guide.test.ts 2491 đạt, src/app/spelling.test.ts đạt, npm run typecheck đạt (máy A, 28/11/2026); CI 8/8
- #361: cargo audit --deny unsound --deny yanked 0 lỗ hổng (máy A chạy lại); Antigravity: cargo fmt, clippy -D warnings, cargo test 293 đạt; CI 8/8
- #362: npm run check đạt (510 tệp, 5852 test, máy A 28/11/2026); CI 8/8
- PR nâng số: cargo audit --deny unsound --deny yanked 0 lỗ hổng sau khi nâng curve25519-dalek, cargo test webupdate 18 đạt, tests/release-notes, app-guide, game-guide 26 đạt (máy A, 30/11/2026)

**0.12.3** (Đã phát hành)

- CI và Security checks của a7da6da8 (main sau #385) đạt (gh run list --branch main)
- main a7da6da8, máy A 03/12/2026: npm run check đạt (prettier, eslint, tsc; Vitest 520 tệp, 6023 đạt, 3 bỏ qua có từ trước), npm run build đạt, npm run test:slow 2/2 đạt
- main a7da6da8, máy A 03/12/2026: cargo fmt --check, cargo clippy --all-targets -D warnings đạt, cargo test 293 đạt, cargo audit --deny unsound --deny yanked 0 lỗ hổng (1 cảnh báo đã cho phép, RUSTSEC-2026-0543)
- Nhánh release/0.12.3: tests/versions, release-notes, app-guide, whatsnew, spelling, tauri-config 63 đạt; ghi chú công khai và chữ Store được ba agent đối chiếu với mã, sửa 4 chỗ viết quá rộng

**0.12.4** (Đã phát hành)

- #398 (đoàn tàu #396, #394, #397, #395): CI (4), Security checks (4) và Android (1): 9 kiểm tra đạt trên a1c2fe1e (gh pr checks 398); main c0318028: CI, Security checks và Pages đạt (gh run list --branch main)
- Trò chơi, nhánh đoàn tàu, máy A 08/12/2026: Playwright e2e/settings.spec.ts "FPS limit" 2 đạt, tsc --noEmit, eslint và prettier trên các tệp đã sửa đạt
- Nhánh release/0.12.4, máy A 08/12/2026: npm run test:slow 2/2 đạt; npm run check: Vitest 6023 đạt, 3 lỗi chỉ vì mục 0.12.4 và data/app\_guide.json chưa cập nhật lúc chạy; sau khi thêm: tests/release-notes, app-guide, versions, whatsnew, spelling 55 đạt
- Ghi chú công khai: một agent viết, hai agent đối chiếu độc lập với mã và với quy tắc định dạng (schema zod, chính tả); bản dùng là bản đối chiếu với mã, cộng cách viết "xoay ngang"
- #400 (nhánh release/0.12.4 @ 92eeeee1): CI (4), Security checks (4) và Android (1): 9 kiểm tra đạt, gồm E2E Playwright, Rust trên ubuntu-24.04 và windows-latest, cargo audit và APK Android thử (gh pr view 400); main b245036d: CI và Security checks đạt
- Lượt Release 48059996339: job "Tests before packaging" đạt trước khi đóng gói

**0.12.5** (Đã phát hành)

- #408 và #411 được tự gộp sau khi các kiểm tra bắt buộc trên GitHub đạt (CI, Security checks, Android)
- Đoàn tàu #411, máy A 10/12/2026: Vitest 6122 đạt, Rust 296 đạt, trò chơi 4241 đạt, E2E Playwright 247 đạt

**0.13.0** (Đã phát hành)

- Nhánh gộp, máy A 24/12/2026: Vitest 8266 đạt, 1 lỗi do thư mục thử mượn chung gói cài đặt (tests/gestures/devServer.test.ts); E2E Playwright thường 417 đạt và 4 bài hỏng khi máy ngủ giữa lượt, chạy lại 3 lần đều đạt; 3D: 28 đạt và 1 bài hỏng cùng lý do, chạy lại 3 lần đều đạt
- Thử phá 163 chủ đề qua ba lượt cửa sổ (thường, nhỏ, nhỏ với 3D): 9928 thao tác, không chủ đề nào hỏng
- Đợt sửa lỗi (PR #499), máy A 25/12/2026: Vitest 8841 đạt, 3 bỏ qua như trước; CI của PR: Rust Windows và Ubuntu, giao diện, game, test trình duyệt 2D và 3D

**0.13.1** (Đã phát hành)

- CI của PR #502 (lượt 52349664361, 6815ae63): Vitest 9183 đạt, 3 bỏ qua; SimLab 3D 7569 đạt; Rust Windows 312, Ubuntu 306; test trình duyệt 421 (2D), 162 (3D), 1 đo tốc độ
- Thử trên trình duyệt với RTX 5060 trước khi gộp
- Bản đã cài từ bộ cài phát hành (SHA-256 trùng với tệp trên GitHub), thử bằng tay sáng 29/12/2026 trên RTX 5060: bài 3D, SimLab 3D, AI Teacher, lưu và mở tệp chạy được; các lỗi gặp ghi ở bản 0.13.2

**0.13.2** (Đã phát hành)

- Test của từng phần sửa chạy trên máy A; toàn bộ chạy ở CI của PR

**0.13.3** (Đã gộp, chưa phát hành)

- Test của cột thư viện chạy trên máy A; toàn bộ chạy ở CI của PR

**0.14.0** (Đã gộp, chưa phát hành)

- Test đơn vị của ứng dụng và của SimLab 3D chạy trên máy A; toàn bộ chạy ở CI của PR

**0.15.0** (Đang xét duyệt)

- Test đơn vị của ứng dụng, của SimLab 3D và của phần lõi chạy trên máy A; toàn bộ chạy ở CI của PR

## VII. Những vấn đề chưa hoàn thành

### Vấn đề đã biết của bản mới nhất (0.15.0, Đang xét duyệt)

- SimLab 3D: lần đầu đổi sang chất lượng hình Cao khi đang chơi, hình có thể đứng hơn mười giây.
- 18 bài Hóa học chưa chuyển sang thanh thời gian chung; các bài đó vẫn dùng như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

### Phiên bản chưa phát hành hoặc chưa xác minh

- **0.15.0** (Đang xét duyệt): Bản cho máy tính, làm theo yêu cầu của người dùng chiều 30/12/2026 ("tiếp tục hoàn thiện các công việc còn lại cho tới khi xong toàn bộ thì up lên bản 0.15"). Chưa có GitHub Release khi viết dòng này. Phần lõi (src-tauri) có đổi cách lưu tệp, nên người đang dùng bản cũ cần cài bộ cài mới.
- **0.14.0** (Đã gộp, chưa phát hành): Bản cho máy tính, chuẩn bị chiều 30/12/2026 theo yêu cầu của người dùng ("hoàn thiện các công việc còn lại để xuất bản 0.14 cho buổi chiều nay"). Chưa có GitHub Release khi viết dòng này. Phần lõi (src-tauri) chỉ đổi bốn gói dùng trên Linux, nên người đang dùng 0.13.0 trở lên cập nhật được ngay trong ứng dụng.
- **0.13.3** (Đã gộp, chưa phát hành): Bản sửa nhỏ của phần web, chuẩn bị sáng 30/12/2026 sau khi người dùng cài 0.13.2 và gửi ảnh cột thư viện ("các dòng chữ đang bị kéo xuống và làm dư nhiều chỗ trống"). Chưa có GitHub Release khi viết dòng này. Phần lõi trên Windows không đổi, nên người đang dùng 0.13.0 trở lên cập nhật được ngay trong ứng dụng.
- **0.8.0** (Đã gộp, chưa phát hành): PR phiên bản (#92) gộp vào main ngày 28/10/2026; không phát hành riêng. Toàn bộ nội dung gộp vào 0.8.1 (issue #194, kế hoạch người dùng đã duyệt). Bộ cài 0.8.0 chỉ dùng cho máy demo 07/11/2026. notesReady giữ false để hộp "Có gì mới" không hiện hai lần cùng một nội dung.
- **0.5.1** (Đã gộp, chưa phát hành): Không có tag v0.5.1 và không có GitHub Release riêng; bộ cài lõi 0.5.1 được phát hành lần đầu kèm Release v0.5.2. Gói Microsoft Store 0.5.1.0 đã gửi duyệt ngày 13/10/2026 và được chọn giữ lại; chưa có tài liệu nào cho thấy app đã lên Store.
- **0.4.3** (Chưa xác minh): Nhãn nội bộ, chưa bao giờ là số phiên bản trong package.json (commit cbb176a nâng thẳng 0.4.1 → 0.5.0). Không có tag, Release hay ZIP. Nội dung, trừ bảng giảng LessonBoard đã bị thay, đến với người dùng trong 0.5.0.
- **0.4.2** (Chưa xác minh): Nhãn nội bộ, chưa bao giờ là số phiên bản trong package.json. Không có tag, Release hay ZIP. Nội dung đến với người dùng trong 0.5.0.
- **0.4.0** (Chưa xác minh): Bản fork 'Thầy AI' gửi dưới dạng tệp ZIP. Không commit nào mang số 0.4.0 (package.json đi thẳng 0.3.0 → 0.4.1) và ZIP chưa được mở để kiểm. Nội dung vào git và được phát hành cùng 0.4.1.
- **0.1.0** (Bản phát triển, không phát hành): Phiên bản khởi tạo. GitHub Actions dựng bộ cài 2 lần ngày 29/09/2026 nhưng chỉ thành artifact: không có tag v0.1.0 và không có GitHub Release.

### Điểm chưa xác minh được

- Ngày tạo tag: mọi tag từ v0.2.0 tới v0.13.1 (22 tag) là tag nhẹ (lightweight), nên git không lưu thời điểm tạo tag; dates.tagged để trống. Cần audit log của GitHub, log của bước phát hành hoặc chủ repo xác nhận.
- 0.1.0: có hai bản dựng thử (artifact) ngày 29/09/2026 nhưng không có tag hay GitHub Release; cần quyết định có nhắc bản này trong ghi chú phát hành công khai hay không.
- 0.4.0: chỉ có tên tệp ZIP, hàng PROGRESS 'fork-0.4.0' và CLAUDE.md; chưa mở ZIP để xem package.json, và chưa biết ZIP được gửi cho ai, ngày nào (ngày sửa tệp không phải ngày phân phối).
- 0.4.2 và 0.4.3: chỉ là nhãn trong tài liệu, chưa bao giờ là số phiên bản thật. Số test của 0.4.3 mâu thuẫn: PROGRESS ghi 491 unit, 48 E2E, Rust 63 + 57; mô tả PR #8 ghi 484 test, E2E 48/48, Rust 58 test.
- 0.5.0: tệp ZIP mang tên v0.5.0 được tạo trước khi gộp PR #8, nên khác bản phát hành v0.5.0.
- 0.5.1: chưa biết trạng thái hiện tại của gói Microsoft Store (đã qua duyệt chưa, đã bấm Publish now chưa) và gói MSIX đã nộp được dựng ở đâu.
- Tổng số unit/E2E/Rust test của 0.1.0 và 0.3.0 không có trong tài liệu.

## VIII. Tham chiếu commit, PR, tag và GitHub Release

Kho mã: [https://github.com/minhpdnfhh32934-cell/stem-sim-lab](https://github.com/minhpdnfhh32934-cell/stem-sim-lab). Commit chỉ có trên nhánh local (ghi trong phần bằng chứng) không mở được trên GitHub.

| Phiên bản | Tag | Commit của tag | GitHub Release | PR | Commit (đầu → cuối) | Nhánh |
| --- | --- | --- | --- | --- | --- | --- |
| 0.15.0 | — | — | — | — | `67e4130b` | `release/0.15.0` |
| 0.14.0 | — | — | — | [#508](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/508), [#513](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/513), [#517](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/517) | `51553467` | `feat/3d-biology`, `feat/game-3d` |
| 0.13.3 | — | — | — | [#512](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/512) | `f9fb6236` | `fix/0133-library` |
| 0.13.2 | `v0.13.2` | `11b5415a9aeff4f5df173c5d985f17221cb7b69e` | [Release v0.13.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.2) | [#509](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/509), [#511](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/511) | `e840a45d` → `78f7e8f0` | `fix/0132`, `fix/0132-app` |
| 0.13.1 | `v0.13.1` | `7ee97cf53b6604692934940e00d17e061f81d74e` | [Release v0.13.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.1) | [#501](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/501), [#502](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/502), [#503](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/503), [#505](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/505), [#507](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/507) | `86eebf20` → `204352bd` | `perf/481-speed`, `feat/3d-physics`, `fix/first-minutes` |
| 0.13.0 | `v0.13.0` | `b3b92ad59f1aab36af3789a80eaffd58a3464118` | [Release v0.13.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.0) | [#474](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/474), [#478](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/478), [#480](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/480), [#482](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/482), [#483](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/483), [#484](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/484), [#485](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/485), [#486](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/486), [#489](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/489), [#490](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/490), [#491](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/491), [#493](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/493), [#494](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/494), [#496](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/496), [#497](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/497), [#498](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/498), [#499](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/499) | `2f0c32f0` → `5c4cbf32` | `release/0.13.0`, `fix/audit-1225` |
| 0.12.5 | `v0.12.5` | `f97e5f1407e3499eb0376b48d05cdd05884d7074` | [Release v0.12.5](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.5) | [#401](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/401), [#403](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/403), [#404](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/404), [#405](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/405), [#406](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/406), [#407](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/407), [#408](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/408), [#409](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/409), [#410](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/410), [#411](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/411), [#414](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/414), [#415](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/415), [#416](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/416), [#417](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/417), [#418](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/418), [#421](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/421) | `ea8e2dfe` → `35c0f843` | `feat/arch-pipeline-view`, `feat/402-0-measure`, `feat/402-1-phone-tests`, `feat/402-2-android-files`, `feat/402-3-ai-honest`, `feat/402-4-battery`, `feat/402-5a-apk-size`, `feat/402-5b-unused-files`, `train/402-wave1`, `release/0.12.5` |
| 0.12.4 | `v0.12.4` | `b245036d79544e6bb6b7e5cb2fd6aed489827dde` | [Release v0.12.4](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.4) | [#388](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/388), [#389](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/389), [#394](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/394), [#395](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/395), [#396](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/396), [#397](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/397), [#398](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/398), [#400](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/400) | `9c4f4f64` → `19c381f7` | `docs/0.12.3-released`, `fix/studio-biology-e2e-flaky`, `fix/serde-json-rustsec`, `fix/phone-ui`, `feat/android-release-signing`, `fix/game-spelling-hoa`, `train/merge-394-395-396-397`, `release/0.12.4` |
| 0.12.3 | `v0.12.3` | `37e62396ecad2e599b8723c4a57b35bdb387d0bc` | [Release v0.12.3](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.3) | [#366](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/366), [#367](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/367), [#368](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/368), [#369](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/369), [#370](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/370), [#374](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/374), [#375](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/375), [#377](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/377), [#378](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/378), [#379](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/379), [#380](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/380), [#381](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/381), [#382](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/382), [#383](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/383), [#384](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/384), [#385](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/385), [#386](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/386), [#387](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/387) | `4aca791c` → `38e83f62` | `feat/364-responsive`, `feat/364-android`, `feat/library-2d3d-thirdlaw-rough`, `fix/flaky-dogma3d-cellzoom`, `chore/deps-2026-12-02`, `fix/flaky-mitosis3d-layout`, `feat/teacher-orb-mark`, `feat/game-back-in-menu`, `chore/376-3d-train`, `fix/376-3d-review`, `release/0.12.3`, `docs/0.12.3-store-9` |
| 0.12.2 | `v0.12.2` | `65d16a8055238a6859feb9b8eb310e2d0b6e3ef8` | [Release v0.12.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.2) | [#355](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/355), [#356](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/356), [#360](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/360), [#361](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/361), [#362](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/362), [#365](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/365) | `a8c1924f` → `8468084b` | `store/screenshots-0.12.1`, `docs/0.12.1-released`, `feat/ai-teacher-game-guide`, `fix/cargo-audit-cookie-url`, `chore/local-checks-flaky-tests`, `release/0.12.2` |
| 0.12.1 | `v0.12.1` | `392681b1fdb09827a6c418d893f5f8652849c9e5` | [Release v0.12.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.1) | [#351](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/351), [#352](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/352), [#353](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/353), [#354](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/354) | `a5e9f5cc` → `2e32be6b` → `bc31bcea` → `392681b1` | `docs/store-0.12.0`, `docs/release-0.12.0`, `fix/ui-polish-0.12`, `docs/0.12.1-store-7` |
| 0.12.0 | `v0.12.0` | `0a662998c6a7241d4473d6ce51f6a4d55f4991d8` | [Release v0.12.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.0) | [#280](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/280), [#308](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/308), [#318](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/318), [#319](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/319), [#320](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/320), [#321](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/321), [#322](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/322), [#323](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/323), [#324](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/324), [#325](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/325), [#326](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/326), [#327](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/327), [#328](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/328), [#329](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/329), [#330](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/330), [#331](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/331), [#332](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/332), [#333](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/333), [#334](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/334), [#335](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/335), [#336](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/336), [#337](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/337), [#338](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/338), [#340](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/340), [#341](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/341), [#343](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/343), [#344](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/344), [#345](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/345), [#346](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/346), [#347](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/347), [#348](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/348), [#349](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/349), [#350](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/350) | `9009158f` → `3c5553a3` → `af42b36a` → `5db3602f` → `0a662998` | `dependabot/cargo/src-tauri/cargo-minor-and-patch-bb7ffa95c1`, `dependabot/npm_and_yarn/npm-minor-and-patch-8df34201c0`, `docs/0.11.0-released`, `fix/282-jsdom-31`, `chore/remove-bench`, `feat/teacher-ui-unify`, `feat/195-shortcut-sheet`, `feat/195-motion`, `feat/195-dim-rest`, `feat/195-run-log`, `feat/195-sweep`, `fix/e2e-sweep`, `feat/195-follow-particle`, `feat/195-axe`, `feat/190-qwen-builtin`, `feat/app-effects`, `fix/dev-web-version`, `feat/settings-ai-in-simlab`, `fix/runner-test-budget`, `fix/teacher-sweep`, `fix/dock-chat-no-transition`, `fix/teacher-real-model-bugs`, `feat/game-2026-11-19`, `feat/339-rooms-server`, `feat/339-rooms-embed`, `fix/342-model-quality`, `fix/342-model-quality-2`, `fix/342-model-quality-3`, `fix/342-model-quality-4`, `fix/342-model-quality-5`, `chore/0.12.0`, `fix/342-model-quality-6`, `fix/342-model-quality-7` |
| 0.11.0 | `v0.11.0` | `e3a839dc51026960e4ae7497641b9febdb6ed66d` | [Release v0.11.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.11.0) | [#293](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/293), [#294](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/294), [#295](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/295), [#296](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/296), [#297](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/297), [#298](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/298), [#299](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/299), [#300](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/300), [#301](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/301), [#303](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/303), [#304](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/304), [#305](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/305), [#306](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/306), [#307](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/307), [#309](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/309), [#310](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/310), [#311](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/311), [#312](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/312), [#313](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/313), [#314](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/314), [#315](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/315), [#316](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/316), [#317](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/317) | `765aaf3c` → `d6699b35` → `e3a839dc` | `feat/255-vl12-thermal`, `feat/255-vl12-ideal-gas`, `feat/255-vl12-magnetism`, `feat/255-vl12-nuclear`, `feat/255-hh12-ester-carbohydrate`, `feat/255-hh12-nitrogen-polymer`, `feat/255-hh12-electrochemistry`, `feat/255-hh12-metals`, `feat/255-hh12-groups`, `feat/255-hh12-complexes`, `feat/255-sh12-molecular`, `feat/255-sh12-heredity`, `feat/255-sh12-evolution`, `feat/255-sh12-ecology`, `feat/302-3d-electromagnetism`, `feat/302-3d-electrostatics`, `feat/302-3d-waves`, `feat/302-3d-gases`, `feat/302-3d-nuclear`, `feat/302-3d-orbitals`, `feat/302-3d-mechanics`, `feat/302-3d-sh12`, `fix/npm-audit-allowlist` |
| 0.10.0 | `v0.10.0` | `d21a55f922452f656f660d375794bd63104c6b77` | [Release v0.10.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.10.0) | [#277](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/277), [#278](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/278), [#279](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/279), [#283](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/283), [#284](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/284), [#285](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/285), [#286](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/286), [#287](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/287), [#288](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/288), [#289](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/289), [#290](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/290), [#291](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/291) | `bf73b7ac` → `858e8686` | `feat/255-vl11-waves`, `feat/255-vl11-electric`, `feat/255-hh11-acid-base`, `feat/255-hh11-nitrogen-sulfur`, `feat/255-hh11-organic-basics`, `feat/255-hh11-hydrocarbons`, `feat/255-hh11-derivatives`, `feat/255-sh11-metabolism`, `feat/255-sh11-animals`, `feat/255-sh11-response`, `feat/255-sh11-growth`, `feat/255-sh11-reproduction` |
| 0.9.1 | `v0.9.1` | `59303d2162574701d85e32fcc4e60967a1a859b9` | [Release v0.9.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.9.1) | [#275](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/275) | `19a5f370` → `0a8be19f` | `fix/255-hoa-polyatomic` |
| 0.9.0 | `v0.9.0` | `cc285f00a13ae733a666ca75fc88c6a992342547` | [Release v0.9.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.9.0) | [#256](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/256), [#257](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/257), [#260](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/260), [#261](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/261), [#262](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/262), [#264](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/264), [#265](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/265), [#266](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/266), [#267](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/267), [#268](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/268), [#269](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/269), [#270](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/270), [#271](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/271), [#272](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/272), [#273](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/273) | `82297dc0` → `6e2011a1` | `feat/old-shell`, `feat/255-hh10-atoms`, `feat/255-sh10-models`, `feat/255-hh10-bonds`, `fix/255-vl10-sgk-audit`, `feat/255-hh10-reactions`, `feat/255-sh10-guided`, `fix/biology-spec-cell-wait`, `fix/255-sgk-follow`, `docs/255-grade10-progress` |
| 0.8.2 | `v0.8.2` | `e89c7e06df943e411ddfb03cb1a036166bf724e4` | [Release v0.8.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.8.2) | [#250](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/250), [#251](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/251), [#252](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/252), [#253](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/253), [#254](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/254) | `dbe1c31` → `a691c96` | `main`, `fix/science-card-projectile`, `fix/audit-sweep` |
| 0.8.1 | `v0.8.1` | `a171a0f2419a36db4205da4ba65420c3a916111e` | [Release v0.8.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.8.1) | [#104](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/104), [#108](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/108), [#110](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/110), [#111](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/111), [#114](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/114), [#117](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/117), [#118](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/118), [#120](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/120), [#122](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/122), [#123](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/123), [#124](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/124), [#125](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/125), [#126](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/126), [#129](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/129), [#130](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/130), [#131](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/131), [#132](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/132), [#133](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/133), [#135](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/135), [#137](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/137), [#139](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/139), [#141](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/141), [#143](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/143), [#145](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/145), [#147](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/147), [#149](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/149), [#151](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/151), [#153](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/153), [#155](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/155), [#157](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/157), [#159](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/159), [#161](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/161), [#163](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/163), [#165](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/165), [#167](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/167), [#169](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/169), [#171](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/171), [#173](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/173), [#175](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/175), [#177](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/177), [#179](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/179), [#181](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/181), [#183](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/183), [#185](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/185), [#187](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/187), [#189](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/189), [#191](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/191), [#196](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/196), [#197](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/197), [#198](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/198), [#199](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/199), [#203](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/203), [#204](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/204), [#206](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/206), [#207](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/207), [#208](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/208), [#209](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/209), [#210](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/210), [#211](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/211), [#212](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/212), [#213](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/213), [#214](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/214), [#215](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/215), [#216](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/216), [#217](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/217), [#218](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/218), [#219](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/219), [#220](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/220), [#221](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/221), [#222](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/222), [#223](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/223), [#224](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/224), [#225](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/225), [#226](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/226), [#227](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/227), [#228](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/228), [#229](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/229), [#230](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/230), [#231](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/231), [#232](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/232), [#233](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/233), [#235](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/235), [#236](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/236), [#237](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/237), [#238](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/238), [#239](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/239), [#240](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/240), [#241](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/241), [#242](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/242), [#243](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/243), [#244](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/244), [#245](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/245), [#246](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/246), [#247](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/247), [#248](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/248), [#249](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/249) | `7cc29de` → `780de38` | `main`, `feat/194-release-0.8.1` |
| 0.8.0 | — | — | — | [#26](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/26), [#27](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/27), [#28](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/28), [#40](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/40), [#41](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/41), [#42](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/42), [#43](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/43), [#44](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/44), [#45](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/45), [#46](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/46), [#47](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/47), [#48](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/48), [#49](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/49), [#50](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/50), [#51](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/51), [#53](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/53), [#55](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/55), [#56](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/56), [#79](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/79), [#81](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/81), [#82](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/82), [#83](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/83), [#84](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/84), [#85](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/85), [#86](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/86), [#87](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/87), [#88](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/88), [#89](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/89), [#90](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/90), [#91](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/91), [#93](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/93), [#94](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/94), [#95](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/95), [#96](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/96), [#97](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/97), [#98](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/98), [#99](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/99), [#100](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/100), [#101](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/101), [#102](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/102), [#103](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/103) | `39bfd01` → `a871bfd` | `main`, `chore/0.8.0-version` |
| 0.7.1 | `v0.7.1` | `49c4d6a513ae452a5290d5f49359a4b243db911a` | [Release v0.7.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.7.1) | [#35](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/35), [#38](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/38) | `61258ea` → `9fb3061` → `a5661cb` → `3b2d0b8` → `9be792c` → `fbde966` → `c3cab4c` → `5a3ddaf` → `9de55fc` → `0adba18` → `4d6769b` → `b97b2b5` → `3e3115c` → `24ac90b` → `12f6fc1` → `304ef28` → `ee773a0` → `8b6cc69` → `3bdb73a` → `0b4970f` → `1f51d5d` → `2f135f1` → `5b9efef` → `fdfeecb` → `6232792` → `b5852b5` → `ccfc01e` → `6a8b391` → `a3d8a97` → `bd95467` → `7f35c78` → `dafff80` → `2b069b6` → `49c4d6a` | `claude/wizardly-galileo-k3vxcs`, `feat/0.7.1` |
| 0.7.0 | `v0.7.0` | `433c3a91b481e4ba9dabf593d2a6cb8b113ee8bf` | [Release v0.7.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.7.0) | [#32](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/32) | `d86c099` → `ff4f63f` → `15ae66c` → `2ea45a6` → `745dea0` → `b361e3c` → `1c00c7c` → `f302cff` → `3773296` → `825a08f` → `b59cc1a` → `433c3a9` | `feat/0.7` |
| 0.6.0 | `v0.6.0` | `feab5a8eec14e7ac728a0b5ca75629259ed87a3f` | [Release v0.6.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.6.0) | [#20](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/20), [#21](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/21), [#22](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/22), [#29](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/29), [#30](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/30) | `511345d` → `f527f18` → `8a3c48d` → `abc9e0c` → `c051a5e` → `cae3487` → `feab5a8` | `feat/audit-g0-g5`, `feat/mitosis-3d`, `feat/teacher-quality`, `feat/voice-natural`, `feat/release-history`, `feat/local-ai-runtime`, `feat/teacher-board-runtime`, `feat/science-studio`, `fix/release-0.6.0`, `fix/mitosis-card-linux` |
| 0.5.2 | `v0.5.2` | `c25ad9d37cc27efb6e9ad4cc8a7dd45f5256c0da` | [Release v0.5.2](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.5.2) | [#18](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/18), [#19](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/19) | `f25e3ae` → `c25ad9d` | `feat/ui-polish`, `release/0.5.2` |
| 0.5.1 | — | — | — | [#15](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/15), [#16](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/16), [#17](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/17) | `2d506e7` → `069df6c` | `feat/microsoft-store`, `chore/store-identity`, `chore/store-manual-submit` |
| 0.5.0 | `v0.5.0` | `c6d01f4081eee86e244136074e6997dd64bebe3f` | [Release v0.5.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.5.0) | [#8](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/8), [#11](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/11), [#12](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/12), [#13](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/13), [#14](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/14) | `cbb176a` → `c6d01f4` | `feat/simlab-ai-teacher-board`, `feat/v0.5.0-gpu-thay-ai`, `fix/knowledge-review-status`, `perf/ort-asyncify-only`, `chore/message-parse-module` |
| 0.4.3 | — | — | — | [#8](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/8) | `cbb176a` | `feat/v0.5.0-gpu-thay-ai` |
| 0.4.2 | — | — | — | [#8](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/8) | `cbb176a` → `d15587e` | `feat/v0.5.0-gpu-thay-ai` |
| 0.4.1 | `v0.4.1` | `e342263be0836737e1c0a1eab009ced49f22ad8c` | [Release v0.4.1](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.4.1) | [#7](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/pull/7) | `17e1cd4` → `e342263` | `fork/thay-ai`, `master` |
| 0.4.0 | — | — | — | — | `0f4d2f8` | `master` |
| 0.3.0 | `v0.3.0` | `1e7029a602ce17a29796a187e5093f7cec76987a` | [Release v0.3.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.3.0) | — | `d587a4c` → `1e7029a` | `main` |
| 0.2.0 | `v0.2.0` | `7d32305da0d2e21fd62676d7250170801c2240b9` | [Release v0.2.0](https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.2.0) | — | `c515250` → `7d32305` | `main` |
| 0.1.0 | — | — | — | — | `b9a2430` → `f857ec7` | `main` |
