# Ghi dữ liệu cử chỉ trong một tài khoản Windows riêng

Quyết định của người dùng 15/12/2026. Các trợ lý AI lập trình chạy bằng tài khoản Windows hằng ngày,
nên đọc được mọi tệp của tài khoản đó. Dữ liệu ghi tay để trong hồ sơ của một tài khoản khác thì
Windows từ chối chúng, thay vì chỉ có quy định "không được mở".

Trong tài liệu này: **tài khoản chính** là tài khoản hằng ngày (có AI), **tài khoản ghi** là tài khoản
mới (không có AI). Luật về dữ liệu: `scripts/data/gesture_training/README.md`.

## Điều gì làm mất lớp bảo vệ

- **Ở tài khoản chính, mở thư mục của tài khoản ghi rồi bấm "Continue" / "Tiếp tục".** Windows sẽ cấp
  quyền đọc lâu dài cho tài khoản chính, tức là cho cả các AI. Đừng mở thư mục đó từ tài khoản chính.
- Chạy ứng dụng AI bằng quyền quản trị ("Run as administrator").
- Cài hay đăng nhập ứng dụng AI, OneDrive hoặc dịch vụ đồng bộ trong tài khoản ghi.
- Chép dữ liệu ra `D:\`, `C:\Users\Public` hay USB.

## Phần 1. Tạo tài khoản (một lần, trong tài khoản chính)

1. Mở **Settings → Accounts → Other users → Add account**.
2. Chọn **I don't have this person's sign-in information**, rồi **Add a user without a Microsoft
   account**. Tài khoản không gắn Microsoft thì không tự bật OneDrive.
3. Đặt tên ngắn, không dấu, không khoảng trắng (ví dụ `ghitay`) và một mật khẩu tự nhớ. Không đưa mật
   khẩu cho AI hay ghi vào kho mã.
4. Để loại tài khoản là **Standard User**.
5. Bấm Start → ảnh tài khoản → **Sign out** (không dùng Switch user: ứng dụng ở tài khoản chính sẽ
   còn chạy), rồi đăng nhập tài khoản mới.

## Phần 2. Cài đặt (một lần, trong tài khoản ghi)

Git, Node.js và Chrome đã cài chung cho cả máy. Mở **Command Prompt** (không dùng PowerShell: ở tài
khoản mới nó chặn lệnh `npm`) và chạy từng dòng, đợi dòng trước xong:

```bat
cd /d "%USERPROFILE%"
git clone https://github.com/minhpdnfhh32934-cell/stem-sim-lab.git
cd stem-sim-lab
npm ci
npm run fetch-models
```

Python chỉ cần cho bước train, có thể cài sau. Cài xong dòng đầu thì đóng và mở lại Command Prompt:

```bat
winget install --id Python.Python.3.13 --scope user
cd /d "%USERPROFILE%"
py -3.13 -m venv simlab-gesture-env
simlab-gesture-env\Scripts\python.exe -m pip install torch==2.14.1 --index-url https://download.pytorch.org/whl/cu130
simlab-gesture-env\Scripts\python.exe -m pip install -r stem-sim-lab\scripts\gestures\requirements.txt
cd stem-sim-lab
npm run gestures:pytest
```

Thư mục `simlab-gesture-env` phải nằm cạnh `stem-sim-lab` thì lệnh train mới tìm thấy.

## Phần 3. Mỗi buổi ghi

1. Phiếu đồng ý đã được duyệt và ký. **Sign out** khỏi tài khoản chính, đăng nhập tài khoản ghi.
2. Trong Command Prompt:

   ```bat
   cd /d "%USERPROFILE%\stem-sim-lab"
   npm run dev
   ```

3. Mở Chrome (không đăng nhập Google) ở `http://localhost:1420/?dev=gestures`, cho phép camera, chọn
   loại buổi và mã người ghi.
4. Ghi xong: bấm tắt camera, đóng trang, bấm Ctrl+C trong Command Prompt, rồi **Sign out**.

Trang chỉ lưu khi bản dự án nằm trong thư mục riêng của tài khoản đang đăng nhập. Chạy nhầm ở
`D:\Projects\stem-sim-lab` thì trang từ chối lưu. Trang không
biết tài khoản nào là tài khoản ghi: đừng tải bản dự án vào thư mục riêng của tài khoản chính để ghi.

## Phần 4. Kiểm tra buổi thử, rồi train

Chạy trong tài khoản ghi, ở thư mục `stem-sim-lab`. Các lệnh và ý nghĩa: `README.md` của thư mục dữ
liệu. Trước khi chạy, lấy bản mới nhất (có kế hoạch chấm điểm đã chốt) bằng `git pull --ff-only`.

- Sau buổi thử: `npm run gestures:trial`, rồi xóa buổi thử bằng `node scripts/gestures/forget.mjs pilot`.
- Đủ 5 người: lần lượt `npm run gestures:prepare`, `npm run gestures:torch`, `npm run gestures:eval`,
  `npm run gestures:export`.

Chỉ **hai tệp kết quả** được mang sang tài khoản chính, qua `C:\Users\Public`: `docs\GESTURE_EVAL.md`
(số liệu gộp của 5 người) và `data\gesture_model.json` (mô hình, chỉ có khi đạt ngưỡng):

```bat
copy docs\GESTURE_EVAL.md C:\Users\Public\
copy data\gesture_model.json C:\Users\Public\
```

Nếu không có mô hình nào đạt ngưỡng thì `gestures:export` báo lỗi và không tạo tệp mô hình: chỉ mang
báo cáo sang.

Sang tài khoản chính, nhờ Claude đưa hai tệp vào kho mã, rồi xóa chúng khỏi `C:\Users\Public`.

## Phần 5. Rút lại và kết thúc

- Một người rút lại: trong tài khoản ghi, chạy lệnh xóa với mã của người đó, ví dụ người mã P3:
  `node scripts/gestures/forget.mjs P3`, rồi làm theo những gì
  lệnh in ra. Nếu hai tệp kết quả đã sang tài khoản chính mà chưa đưa lên GitHub thì xóa cả ở đó và
  trong `C:\Users\Public`.
- Hết thời gian giữ dữ liệu ghi trên phiếu: xóa tài khoản ghi trong **Settings → Accounts → Other
  users → Remove → Delete account and data**.
