# SimLab

Ứng dụng desktop chạy offline, mô phỏng **Vật lý · Hóa học · Sinh học** cho học sinh THPT, giáo
viên và giám khảo các cuộc thi Khoa học Kỹ thuật.

Nguyên tắc cốt lõi: **mọi con số của mô phỏng do engine tính.** Khi phân tích đề, AI chỉ đọc đề và
diễn giải kết quả. AI Teacher trả lời câu hỏi bằng lời; giá trị nó tự đưa ra (số có đơn vị, số
thập phân, số lớn hơn 10…) thì bị gắn nhãn "Số do AI tự đưa ra". Mỗi mô phỏng có một _Thẻ Khoa học_ ghi rõ mô hình, giả định, nguồn và mức độ tin cậy.

## AI Teacher

Trang mở đầu có hai lối vào: **Virtual Lab** và **AI Teacher**. AI Teacher có bong bóng chat
trong Virtual Lab, tùy chọn chia sẻ ngữ cảnh mô phỏng, chế độ Think kiểm tra câu trả lời qua API
thứ hai, thư viện kiến thức có thể nạp tệp và tùy chọn Gemma chạy ngay trong app bằng WebGPU
(không cần Ollama). Xem
[docs/AI_TUTOR.md](docs/AI_TUTOR.md) để biết yêu cầu cài đặt, quyền riêng tư và giới hạn.

![Virtual Lab: bài Con lắc lò xo, hình 3D](docs/images/virtual-lab-2026-12.jpg)

## Bắt đầu nhanh

1. Cài công cụ theo [docs/SETUP_WINDOWS.md](docs/SETUP_WINDOWS.md) (Build Tools, Rust, Node.js, Git).
2. Mở PowerShell trong thư mục dự án, rồi chạy:
   ```powershell
   npm install
   npm run tauri dev
   ```

## Tài liệu

- [MASTER_PROMPT.md](MASTER_PROMPT.md): đề bài gốc và lộ trình
- [CLAUDE.md](CLAUDE.md): quy ước dự án và lệnh build/test
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): kiến trúc
- [docs/SCIENCE_ACCURACY.md](docs/SCIENCE_ACCURACY.md): độ chính xác khoa học (nộp kèm hồ sơ thi)
- [docs/DATA_REVIEW.md](docs/DATA_REVIEW.md): dữ liệu chờ giáo viên duyệt
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md): ngân sách và kết quả đo hiệu năng
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md): hướng dẫn sử dụng

## Công nghệ

Tauri 2 (Rust) · React 19 + TypeScript (strict) · Vite 8 · Zustand · three.js · RDKit.js · KaTeX ·
uPlot · Zod · SQLite · Lucide · Vitest · Playwright. SimLab 3D (`game/`) dùng thêm Rapier.
