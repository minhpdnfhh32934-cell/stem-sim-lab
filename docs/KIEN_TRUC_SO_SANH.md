# Cấu trúc SimLab so với cấu trúc "dây chuyền nhiều AI"

Tài liệu cho đội FPT Nova-Simlab trả lời ban giám khảo (09/12/2026). Hình mẫu là một sản phẩm
"Thí nghiệm ảo · Lớp 10 · Định luật II Newton": các AI chuyên môn làm ra bài học theo dây chuyền.
Mọi chỗ nói về SimLab bên dưới đều chỉ tới file trong kho mã.

## 1. Cấu trúc trong hình

- **Điều phối:** một AI tên "Mây" nhận đầu vào ("Nội dung cần đạt") và giao việc.
- **Các khâu:** Khâu chuẩn bị (6 trạm) → Tạo sản phẩm → Kiểm tra → Bàn giao.
- **Trạm = một AI chuyên môn có "kỹ năng":** GPT Biên soạn, Thiết kế, Tra cứu, Tạo ảnh, Dựng mô
  phỏng, Đánh giá, Dữ liệu, Kiểm duyệt. Mỗi kỹ năng có chấm trạng thái (ổn / lỗi / chưa kiểm).
- **Trạng thái từng trạm:** Đã duyệt, Cần duyệt (chờ người), Cần sửa, Đang chờ, Đã tắt.
- **Trạm tùy chọn** có công tắc ("AI tham chiếu · Bật", "Tư liệu · Tắt").
- **Vòng "Sửa và kiểm tra lại"** từ khâu Kiểm tra quay về Tạo sản phẩm.
- **Thanh trạng thái:** Tạm dừng AI, % đã duyệt, khâu hiện tại, thời gian còn lại, Xem thêm (nhật ký).
- Điểm cốt lõi: **AI làm ra sản phẩm** (kể cả mô phỏng), AI khác kiểm tra AI, người duyệt ở vài cổng.

## 2. SimLab nói bằng cùng ngôn ngữ

SimLab có ba dây chuyền cho người dùng và một dây chuyền làm phần mềm. Khác biệt gốc: **sản phẩm
(mô phỏng, con số) do mã tất định làm ra và được kiểm bằng mã; AI chỉ đứng ở hai đầu** (đọc đề,
giải thích). Đây là luật cao nhất của dự án (`CLAUDE.md`, "Supreme rule").

### 2a. "Phân tích đề" (đề bài → mô phỏng) — nay hiện ngay trong app

Hộp "Tôi hiểu đề như sau" có phần **"Cách SimLab xử lý đề này"** (`src/app/ai/PipelineStrip.tsx`,
`src/app/ai/pipelineSteps.ts`): 9 trạm, mỗi trạm ghi **ai làm** (AI / SimLab / Bạn) và **trạng thái**
(Xong / Lấy lại bài đã xác nhận / Cần sửa / Cần bạn duyệt / Đang chờ). Chế độ Cơ bản thì gập lại,
Nâng cao thì mở sẵn.

| #   | Trạm                                                                                                           | Ai làm               | Ở đâu trong mã                                                          |
| --- | -------------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------- |
| 1   | Đề bài                                                                                                         | Bạn                  | `src/app/layout/ProblemInput.tsx`                                       |
| 2   | Kiểm tra an toàn nội dung (+ thẻ hỗ trợ khủng hoảng)                                                           | SimLab               | `safetyBlock` trong `src/app/ai/analyze.ts`, `src/safety/moderation.ts` |
| 3   | Nhận ra chủ đề                                                                                                 | AI                   | `src/ai/pipeline.ts` (bước `classify`)                                  |
| 4   | Lấy số liệu và câu hỏi (ra JSON `SceneSpec` theo lược đồ cố định)                                              | AI                   | `src/ai/pipeline.ts` (bước `extract`)                                   |
| 5   | Kiểm số liệu: mỗi số phải có trong đề, mặc định do mã điền và ghi nguồn "mặc định", phần chưa hỗ trợ ghi riêng | SimLab               | `buildDraft` trong `src/ai/draft.ts`, `src/ai/numbers.ts`               |
| 6   | Xác nhận bảng số liệu (sửa được mọi ô; thiếu thì "Cần nhập")                                                   | **Bạn — cổng duyệt** | `src/app/ai/ProblemDialog.tsx`                                          |
| 7   | Tính bằng công thức / bộ giải số trong Web Worker                                                              | SimLab               | `src/workers/engines.ts`, `src/core/sim`                                |
| 8   | Kiểm tra chéo bằng cách tính thứ hai (sai lệch tương đối ≤ 10⁻⁸, trừ chỗ Thẻ Khoa học ghi rõ), khi chủ đề có   | SimLab               | `compareCheck` trong `src/physics/tolerance.ts`                         |
| 9   | Thẻ Khoa học: mô hình, phương trình, giả định, độ tin cậy, nguồn                                               | SimLab               | `src/science-card`                                                      |

Sau đó (tùy chọn) AI giải thích kết quả **bằng lời**; lời giải thích nào chứa số lạ bị ẩn
(`src/ai/explain.ts`). Mọi chữ AI viết đi qua bộ lọc đầu ra (`outputIsSafe`) và có nhãn "AI hỗ trợ"
kèm nút báo lỗi (`src/safety/AiContentBar.tsx`).

**Vòng sửa và kiểm tra lại:** trạm 5 báo "Cần sửa" / "Cần nhập" → người học sửa ô → ô thiếu, dấu
và giới hạn được kiểm lại ngay (các lỗi đọc đề khác ở lại danh sách "Vấn đề"); "Đọc lại bằng AI" chạy lại từ trạm 3. Phía Rust (`src-tauri/src/ai/mod.rs`): thử lại tối đa 3
lần khi lỗi 429/5xx, hết giờ, hủy (`ai_cancel`), giới hạn lượt/ngày, nhà cung cấp dự phòng chỉ khi
hết lượt.

### 2b. AI Teacher trả lời một câu hỏi

Câu hỏi → kiểm tra an toàn / khủng hoảng → chọn máy AI (`src/app/ai/engineChoice.ts`) → **SimLab tính
số bằng công cụ** (`src/teacher/chat/tools.ts`, thẻ "Kết quả do SimLab tính") → AI viết lời → (nếu bật **Think**) AI thứ
hai rà bản nháp → bỏ phần suy luận ẩn (`src/ai/reasoning.ts`) → số AI tự đưa ra bị gắn chip
"Số do AI tự đưa ra" (`src/teacher/chat/provenance.ts`) → lọc đầu ra → bảng trắng (`src/teacher/board/lessonCheck.ts`) / giọng đọc
(`toSpeech`) → nhãn AI + nút báo lỗi. Nhật ký sự cố chỉ ghi **loại + giờ**, không ghi nội dung.

"Kỹ năng" của AI Teacher: công cụ tính của SimLab, thư viện kiến thức (`src/teacher/chat/knowledge.ts`), hướng dẫn
SimLab 3D và hướng dẫn app (`data/game_guide.json`, `data/app_guide.json`, sinh bằng script).
"Công tắc trạm" giống hình: Think, tra Wikipedia (tắt sẵn), giọng đọc, chọn máy AI.

### 2c. Science Studio (bài học có hướng dẫn)

Dự đoán → Thí nghiệm → Quan sát → Giải thích → Kết luận → Báo cáo (`src/studio`). Mỗi bằng chứng
nhớ nguồn gốc: máy tính / người học / AI (`src/studio/session.ts`). "Soạn bài" cho giáo viên: mọi lựa
chọn lấy từ bộ máy tính hoặc bảng dữ liệu, luôn ghi "chưa duyệt". Dữ liệu khoa học mang
`review_status: "pending" | "verified"` và danh sách chờ giáo viên duyệt ở `docs/DATA_REVIEW.md`.

### 2d. Cách làm ra phần mềm (giống hình nhất)

Máy Lead `/sl-plan` viết kế hoạch → **người dùng gắn `approved`** (cổng duyệt) → máy Builder
`/sl-implement` làm, mở PR `needs-review` → `/sl-review` duyệt độc lập theo nhiều góc nhìn →
`changes-requested` (vòng sửa và kiểm tra lại) → CI chạy đủ kiểm thử → **chủ dự án gộp** (bàn giao)
→ phát hành do người dùng quyết. Bộ điều phối là `scripts/agents/watch.ps1` (đọc nhãn GitHub);
"kỹ năng" nằm trong `.claude/skills/` và `.claude/commands/`; có tác tử chuyên duyệt khoa học
(`.claude/agents/science-reviewer.md`). Chi tiết: `docs/TWO_MACHINE_WORKFLOW.md`. Từ 11/11/2026 chỉ còn một máy chạy: cùng một phiên lập kế hoạch, làm,
cho tác tử khác duyệt độc lập, rồi chủ dự án gộp.

## 3. Bảng so sánh

| Tiêu chí                                | Trong hình                 | SimLab                                                                                                       | Nhận xét                                               |
| --------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Ai làm ra mô phỏng / con số             | AI ("GPT Dựng mô phỏng")   | Mã tất định, có kiểm thử so với nghiệm đúng                                                                  | Khác có chủ ý — điểm mạnh của SimLab                   |
| Điều phối                               | Một AI điều phối           | Mã điều khiển cố định (`analyze.ts`, `chatService`), không để AI quyết luồng                                 | AI không thể tự bỏ qua bước kiểm                       |
| Chuyên môn hóa                          | Mỗi AI một vai, có kỹ năng | Mỗi chủ đề một bộ máy tính (`src/physics/registry.ts`, `src/modules/registry.ts`); AI có công cụ và thư viện | Tương đương, nhưng phần "chuyên môn" là mã             |
| Cổng duyệt của người                    | "Cần duyệt" ở vài trạm     | Người học duyệt **mỗi đề do AI đọc** trước khi chạy; giáo viên duyệt dữ liệu; cổng 18+ trong Rust            | SimLab chặt hơn                                        |
| Kiểm tra                                | AI kiểm AI                 | Mã kiểm: số có trong đề, kiểm tra chéo 10⁻⁸, bộ lọc nội dung, bộ đề vàng, E2E                                | Kiểm bằng mã thì lặp lại được, không "ảo giác"         |
| Vòng sửa                                | "Sửa và kiểm tra lại"      | Cần sửa / Cần nhập → sửa → kiểm lại; Think; `changes-requested`                                              | Có, nay hiện trong app                                 |
| Trạm tùy chọn                           | Công tắc trên thẻ          | Think, Wikipedia, giọng đọc, Cơ bản/Nâng cao                                                                 | Có, nằm rải ở Cài đặt và khung chat                    |
| Tiến độ, giờ còn lại, tạm dừng, nhật ký | Một thanh chung            | Tên bước trên nút "Phân tích đề", nút hủy, ETA chỉ khi tải mô hình (`src/ui/eta.ts`), "Lượt dùng"            | **Còn thiếu** một khung tiến độ chung khi AI đang chạy |
| Nguồn gốc từng con số                   | Không thấy                 | Mỗi số ghi "đề bài / mặc định / đã chỉnh"; chip "Số do AI tự đưa ra"; Thẻ Khoa học có nguồn                  | SimLab mạnh hơn                                        |
| Chạy không mạng / không khóa API        | Không rõ (phụ thuộc AI)    | Toàn bộ mô phỏng, bài mẫu, chế độ tự dựng cảnh chạy không cần mạng                                           | SimLab mạnh hơn                                        |
| Hiệu ứng                                | "Hiệu ứng · Đầy đủ"        | Chuyển động (theo máy / giảm / đầy đủ), mức chất lượng tự hạ khi máy yếu nhưng báo rõ                        | Tương đương                                            |

## 4. SimLab mạnh hơn ở đâu (lý lẽ cho giám khảo)

1. **Không có con số nào do AI tính.** Trạm "Dựng mô phỏng" trong hình là AI; ở SimLab trạm đó là
   bộ máy tính đã kiểm thử, mỗi chủ đề vật lí có kiểm thử so với nghiệm giải tích và bộ giải
   DOPRI5 (`src/physics/registry.test.ts`, `tests/`).
2. **Người học là cổng duyệt bắt buộc** trước khi chạy một đề do AI đọc, và thấy nguồn của từng số.
3. **Kiểm tra bằng mã, không bằng AI khác:** AI kiểm AI có thể cùng sai; mã kiểm cho cùng một kết
   quả mỗi lần.
4. **Trung thực khi không chắc:** phần chưa hỗ trợ được nói ra; dữ liệu chưa duyệt ghi "chờ giáo viên
   duyệt"; can thiệp bằng chuột hạ độ tin cậy và ghi "Đã có can thiệp".
5. **An toàn cho người dùng:** cổng 18+ nằm trong Rust, kiểm nội dung hai chiều, thẻ khủng hoảng,
   nhật ký không lưu nội dung, khóa API không bao giờ tới trang web.
6. **Dùng được khi không có AI** (không khóa, không mạng, điện thoại Android hiện tắt AI).

## 5. Không làm theo hình, và vì sao

| Trong hình                         | Lý do SimLab không làm                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------ |
| AI dựng mô phỏng                   | Trái luật cao nhất: AI không tính, không bịa mô phỏng                                      |
| AI tạo ảnh thiết kế                | Không có mô hình tạo ảnh trong app; thêm mô hình mới phải hỏi người dùng và kiểm giấy phép |
| AI kiểm tra dữ liệu thay giáo viên | Dữ liệu khoa học do giáo viên duyệt (`docs/DATA_REVIEW.md`)                                |
| Hình robot cho từng AI             | Người dùng đã bỏ mặt hoạt hình (02/12/2026); AI Teacher là quả cầu                         |
| Ước tính "khoảng 3 phút" cho AI    | Không đoán: ETA chỉ tính từ tiến độ thật (`src/ui/eta.ts`)                                 |

## 6. Câu hỏi giám khảo có thể hỏi

- **"Bộ điều phối của các em ở đâu?"** — Trong app là mã điều khiển cố định (`src/app/ai/analyze.ts`
  cho Phân tích đề, `src/teacher/chat` cho AI Teacher), không phải một AI, để AI không thể bỏ bước
  kiểm. Khi làm phần mềm thì có bộ điều phối nhiều tác tử (mục 2d).
- **"Ai duyệt sản phẩm của AI?"** — Người học duyệt bảng số liệu mỗi lần (mở hộp "Tôi hiểu đề như
  sau", phần "Cách SimLab xử lý đề này" cho thấy cổng "Cần bạn duyệt"); giáo viên duyệt dữ liệu.
- **"Làm sao biết mô phỏng đúng?"** — Mỗi chủ đề vật lí có kiểm thử so với nghiệm đúng và một cách tính thứ
  hai; app hiện "khớp" khi hai cách cho cùng kết quả; Thẻ Khoa học nói mô hình, giả định, giới hạn.
- **"Nếu bước kiểm không đạt thì sao?"** — Trạm "Kiểm số liệu" chuyển "Cần sửa", bảng chỉ chỗ sai,
  người học sửa rồi chạy; số AI tự thêm vào thì bị chặn hoặc gắn chip cảnh báo.
- **"Sao không để AI làm hết cho nhanh?"** — Vì sai một con số trong bài vật lí là dạy sai; AI ở
  SimLab chỉ đọc và giải thích, phần tính là mã đã kiểm thử.
- **"Có tạm dừng / hủy AI được không?"** — Có: nút hủy dừng lần gọi đang chạy; Rust giới hạn lượt
  mỗi ngày và hết giờ chờ.
- **"Không có Internet thì sao?"** — Mọi mô phỏng chạy không cần mạng; có chế độ tự dựng cảnh không
  dùng AI; AI có thể chạy trên máy (Gemma, Qwen, Ollama…) qua đường chỉ nội bộ.
- **"Dữ liệu của học sinh đi đâu?"** — Khóa API nằm trong Rust/keychain; nhật ký chỉ ghi loại sự cố
  và giờ; xem `site/privacy.html` và `docs/LEGAL_COMPLIANCE.md`.

## 7. Phương án cải thiện theo cấu trúc hình

**Giai đoạn A — đã làm (09/12/2026):** phần "Cách SimLab xử lý đề này" trong hộp xác nhận (9 trạm,
người làm, trạng thái, cổng duyệt, Cần sửa) và tài liệu này. Cỡ S.

**Giai đoạn B — sau cuộc thi, nhỏ đến vừa:**

1. Hiện các trạm **ngay khi đang chạy** (hiện chỉ có tên bước trên nút "Phân tích đề"); dùng lại
   `Stage` có sẵn trong `src/ai/pipeline.ts`. Cỡ S–M.
2. Cùng kiểu dải trạm cho **một câu trả lời của AI Teacher** (an toàn → SimLab tính → AI viết → Think
   rà → lọc → bảng/giọng), lúc đó mới cho `PipelineStrip` nhận danh sách trạm từ ngoài. Cỡ M.
3. Gom các công tắc trạm (Think, Wikipedia, giọng đọc) vào một chỗ nhìn thấy cạnh khung chat. Cỡ S.
4. Trong Science Studio, hiện trạng thái duyệt của bài (chờ giáo viên duyệt / đã duyệt) như nhãn
   trạm. Cỡ S.

**Giai đoạn C — lớn, cần anh quyết:**

1. **Dây chuyền soạn bài cho giáo viên** từ một mục tiêu KNTT (như hình), với cổng duyệt giáo viên ở
   từng trạm; AI chỉ được nháp lời (luôn "chờ duyệt"), số và mô phỏng vẫn lấy từ bộ máy tính. Cỡ L.
2. Một khung tiến độ chung cho mọi lần gọi AI (khâu hiện tại, nút hủy, nhật ký các bước) — không có
   ETA đoán mò. Cỡ M–L.

Không đụng kế hoạch #402 (tối ưu điện thoại): trên Android AI tắt, nên dải trạm chỉ thấy ở máy tính.

## 8. Sơ đồ

```mermaid
flowchart LR
  subgraph H[Trong hình: AI làm ra sản phẩm]
    M((Mây điều phối)) --> B[GPT Biên soạn] --> T[GPT Thiết kế]
    T --> R[GPT Tra cứu] & A[GPT Tạo ảnh] & L[Tư liệu]
    R & A & L --> D[GPT Dựng mô phỏng]
    D --> E{{GPT Đánh giá: Cần duyệt}} & K{{GPT Dữ liệu: Cần sửa}}
    K -- Sửa và kiểm tra lại --> D
    E --> G[GPT Kiểm duyệt: Bàn giao]
  end
```

```mermaid
flowchart LR
  subgraph S[SimLab: mã làm ra sản phẩm, AI ở hai đầu]
    P[Đề bài · Bạn] --> AN[Kiểm an toàn · SimLab] --> C1[Nhận chủ đề · AI] --> C2[Lấy số liệu · AI]
    C2 --> V{Kiểm số liệu · SimLab}
    V -- Cần sửa --> OK{{Xác nhận · Bạn}}
    V -- Xong --> OK
    OK -- sửa ô: kiểm lại ô thiếu, dấu, giới hạn --> OK
    OK --> EN[Tính · SimLab] --> X[Kiểm tra chéo · SimLab] --> SC[Thẻ Khoa học · SimLab]
    SC -. tùy chọn .-> EX[Giải thích bằng lời · AI, số lạ bị ẩn]
  end
```
