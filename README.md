# HỆ THỐNG HỌC TẬP VÀ QUẢN LÝ ĐÀO TẠO STEM ROBOTIC CẤP TRUNG HỌC (StemRoboticEdu)

<p align="center">
  <img src="https://img.shields.io/badge/Release-v4.0.0-047857?style=for-the-badge&logo=git&logoColor=white" alt="Release v4.0.0" />
  <img src="https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge&logo=opensourceinitiative&logoColor=white" alt="License: MIT" />
  <img src="https://img.shields.io/badge/Node.js-Express%20%2B%20EJS-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js Express EJS" />
  <img src="https://img.shields.io/badge/FastAPI-Judge%20Engine%20%3A5000-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI Judge Engine" />
  <img src="https://img.shields.io/badge/SQL%20Server-StemRoboticDB__V2-CC292B?style=for-the-badge&logo=microsoft-sql-server&logoColor=white" alt="SQL Server" />
  <img src="https://img.shields.io/badge/HTTP%20%26%20HTTPS-Port%2080%20%7C%20443-5A52FF?style=for-the-badge" alt="Dual-Port 80 & 443" />
  <img src="https://img.shields.io/badge/IPO%20Modules-27%2F27%20(100%25)-0B0F19?style=for-the-badge" alt="27/27 Modules" />
</p>

---

## HƯỚNG DẪN TẢI VỀ VÀ MỞ WEB TRONG 3 BƯỚC (QUICK START)

Dự án được phát hành dưới giấy phép mã nguồn mở **[MIT License](LICENSE)**, đóng gói sẵn bộ cài đặt 1-Click cho Windows và bộ cấu hình Docker để bất kỳ ai tải về từ GitHub cũng có thể khởi chạy ngay trong vài phút.

### Yêu cầu môi trường
- **Chạy trực tiếp trên Windows:** Node.js 18+ (khuyên dùng v20 LTS), Python 3.10+ (chọn *Add Python to PATH* khi cài), Microsoft SQL Server Express (`localhost\SQLEXPRESS`).
- **Hoặc chạy bằng Docker (Windows / macOS / Linux):** Chỉ cần cài sẵn **Docker Desktop** (không cần cài riêng Node.js, Python hay SQL Server).

### Cách 1 — Cài đặt và Mở web 1-Click trên Windows (Khuyên dùng)
1. **Bước 1 — Tải mã nguồn về máy:**
   ```bash
   git clone https://github.com/TrAn-MInh-NhAt/StemRoboticEdu.git
   cd StemRoboticEdu
   ```
   *(Hoặc bấm nút **Code → Download ZIP** trên GitHub rồi giải nén ra thư mục bất kỳ).*
2. **Bước 2 — Cài đặt tự động 1 lần đầu:**
   - Nhấp đúp chuột vào tệp **[Cai_Dat_He_Thong.bat](Cai_Dat_He_Thong.bat)** tại thư mục gốc.
   - Kịch bản sẽ tự động kiểm tra Node.js/Python, tạo tệp `.env` từ `.env.example`, chạy `npm install` trong `server/`, tạo `judge_engine\venv` và cài FastAPI, khởi tạo CSDL `StemRoboticDB_V2` qua `sqlcmd` (nếu có) và nạp sẵn toàn bộ giáo trình, bài tập, TestCase cùng tài khoản mẫu.
3. **Bước 3 — Mở trang web:**
   - Nhấp đúp chuột vào tệp **[Start_STEM_Robotic.bat](Start_STEM_Robotic.bat)** *(hoặc nhấp đúp [Tao_Icon_Desktop.bat](Tao_Icon_Desktop.bat) để tạo biểu tượng lối tắt ngoài Desktop)*.
   - Hệ thống tự khởi động Judge Engine (`:5000`) và Web Server (`:80` & `:443`), sau đó tự mở trình duyệt tại **`http://localhost`** (hỗ trợ cả **`https://localhost`**). Khi kết thúc, nhấn phím `Enter` để tự dọn sạch mọi cổng.

### Cách 2 — Chạy trọn gói 1 lệnh bằng Docker (Windows / macOS / Linux)
1. Tải mã nguồn và giải nén (hoặc `git clone`).
2. Mở Terminal tại thư mục gốc dự án và chạy 1 lệnh duy nhất:
   ```bash
   docker compose up -d --build
   ```
3. Đợi container SQL Server khởi tạo xong (khoảng 30–60 giây cho lần đầu) rồi mở trình duyệt tại **`http://localhost`**. *(Tắt toàn bộ bằng lệnh `docker compose down`)*.

### Tài khoản đăng nhập trải nghiệm nhanh (4 vai trò)

| Vai trò | Họ và tên | Email đăng nhập | Mật khẩu | Trang đích |
| :--- | :--- | :--- | :---: | :---: |
| **Quản trị viên (Admin)** | Quản Trị Viên Hệ Thống | `admin@stemrobotic.edu.vn` | `123456` | `/admin` |
| **Giáo viên (Teacher)** | TS. Đặng Hùng Vĩ | `gv.hungvi@stemrobotic.edu.vn` | `123456` | `/teacher` |
| **Học sinh (Student)** | Trần Minh Nhật | `hs.minhnhat@stemrobotic.edu.vn` | `123456` | `/student` |
| **Học sinh (Student)** | Phạm Kỳ Hải | `hs.kyhai@stemrobotic.edu.vn` | `123456` | `/student` |
| **Khách truy cập** | Không cần tài khoản | Truy cập trực tiếp `http://localhost` | — | `/` |

### Xử lý nhanh 2 lỗi thường gặp khi mới cài
- **Trùng cổng `80` hoặc `443` (`EADDRINUSE`):** Do IIS, Skype hoặc tiến trình web cũ đang chiếm cổng. Mở PowerShell (Run as Administrator) chạy `Get-NetTCPConnection -LocalPort 80,443,5000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }` rồi mở lại `Start_STEM_Robotic.bat`.
- **Dịch vụ `SQL Server (SQLEXPRESS)` chưa bật:** Nhấn `Win + R` → gõ `services.msc` → tìm **`SQL Server (SQLEXPRESS)`** → chuột phải chọn **Start**. Nếu máy dùng tài khoản `sa` thay vì Windows Authentication, mở tệp `.env`, đổi `DB_TRUSTED_CONNECTION=false` và bỏ dấu `#` ở `DB_USER`, `DB_PASSWORD`.

---

## 1. THÔNG TIN ĐỀ TÀI VÀ NHÓM THỰC HIỆN

- **Tên đề tài:** Hệ thống Học tập và Quản lý Đào tạo STEM Robotic cấp Trung học (`StemRoboticEdu`)
- **Học phần:** Phân tích Hệ thống Thông tin
- **Đơn vị:** Khoa Toán – Tin, Trường Đại học Sư phạm – Đại học Đà Nẵng
- **Giảng viên hướng dẫn:** TS. Đặng Hùng Vĩ
- **Phiên bản phát hành:** `v4.0.0` (Tháng 12/2026)
- **Kho lưu trữ:** [https://github.com/TrAn-MInh-NhAt/StemRoboticEdu](https://github.com/TrAn-MInh-NhAt/StemRoboticEdu)
- **Giấy phép mã nguồn mở:** [MIT License](LICENSE)
- **Tài liệu hướng dẫn sử dụng đầy đủ (Word):** [Huong_Dan_Su_Dung_He_Thong_STEM_Robotic.docx](Huong_Dan_Su_Dung_He_Thong_STEM_Robotic.docx)

### Danh sách 05 thành viên nhóm thực hiện

| STT | Họ và tên | Lớp | Tài khoản GitHub | Vai trò chính & Phân công (27/27 Mô-đun, DF-01..DF-07) |
| :---: | :--- | :---: | :--- | :--- |
| 1 | **Phạm Kỳ Hải** | 23SPT | `kyhaipham95-oss` | Quản lý Chất lượng & Kiểm thử QA — Phân hệ 3 (`MOD-03`: `QLDA.01`, `KTĐG.01`, `KTĐG.02`), Phân hệ 6 (`MOD-06`: `TTCĐ.02`), Luồng `DF-06` |
| 2 | **Trần Minh Nhật** | 23SPT | `TrAn-MInh-NhAt` | Trưởng nhóm & Kiến trúc sư trưởng — Phân hệ 1 (`MOD-01`: `QLTK.01–03`, `QTHT.01`), Phân hệ 4 (`MOD-04`: `XLBN.01–03`, `KQBN.01–02`), Luồng `DF-01`, `DF-03`, `DF-04` (Fullstack, Dual-Port `:80/:443`, Judge Engine `:5000`, Watchdog, Merge PR) |
| 3 | **Phạm Thị Hà Vy** | 24SPT | `phamthihavy032-dev` | Phân tích Nghiệp vụ & Phát triển Học liệu — Phân hệ 2 (`MOD-02`: `QTHL.01`, `QTHL.02`, `TCPP.01`, `TCPP.02`), Luồng `DF-05` (Cập nhật học liệu cảnh báo) |
| 4 | **Trần Thế Quân** | 24CNTT1 | `tranquan6211-dot` | Thiết kế Hệ thống & Cơ sở dữ liệu — Phân hệ 1 (`MOD-01`: `QTHT.02`, `QTHT.03`), Phân hệ 3 (`MOD-03`: `QLDA.02`), Phân hệ 6 (`MOD-06`: `HTTB.01`, `HTTB.02`), Luồng `DF-02`, `DF-07` |
| 5 | **Nguyễn Thị Thanh Thảo** | 24CNTT1 | `thanhthao-21` | Phân tích Chức năng, Báo cáo & Thiết kế UI/UX — Phân hệ 5 (`MOD-05`: `TKDL.01`, `TKDL.02`, `XBC.01`, `XBC.02`), Phân hệ 6 (`MOD-06`: `TTCĐ.01`), Luồng `DF-05` (Cảnh báo lỗi > 30%) |

---

## 2. ĐIỂM MỚI NỔI BẬT TRONG BẢN CẬP NHẬT `v4.0.0` (CHANGELOG)

- **Cấu hình Dual-Port HTTP & HTTPS (`:80` & `:443`):** Web Server Node.js chạy song song `http://localhost` (cổng `80`) và `https://localhost` (cổng `443`) với chứng chỉ SSL tự ký cục bộ tại `server/certs/` (được loại trừ khỏi Git), tự động fallback an toàn về HTTP nếu máy chưa tạo cert; kịch bản `STEM_Robotic_App.ps1` tự động mở trình duyệt và giải phóng sạch cả 3 cổng `80, 443, 5000` khi tắt.
- **Chuẩn hóa Máy chấm Tự động Judge Engine (`XLBN.02` – `XLBN.03` – `KQBN.01`):**
  - Đồng bộ giới hạn thời gian chạy `time_limit_ms = 3000` (3 giây) giữa Node.js và FastAPI.
  - Chuẩn hóa điều kiện chuyển trạng thái `Chờ duyệt Video`: bài nộp không có TestCase nào bị `Error` hay `Time Limit Exceeded` (> 3000ms) và đạt `DiemCode >= 8.0`.
  - Kích hoạt Sandbox biên dịch thật C++/Arduino (`g++ -std=c++17` + `arduino_mock.h` đọc `stdin` cho `analogRead`, `digitalRead`, `pulseIn`, `Serial`) kèm fallback mô phỏng khi máy không cài `g++`.
  - Cô lập tiến trình Python (`python -I` trong thư mục tạm độc lập), chặn tĩnh AST và khóa runtime các thư viện/hàm hệ thống nguy hiểm (`os`, `subprocess`, `shutil`, `socket`, `eval`, `exec`, `open`).
- **Hoàn thiện luồng Tạo & Đóng/Mở Kỳ thi trực tuyến và Bài tập (`KTĐG.02`, `QLDA.01`, `DF-06`):**
  - Bổ sung API `POST /api/exams`, `PATCH /api/exams/:id/status`, `PATCH /api/projects/:id/status` với ràng buộc RBAC chặt chẽ (chặn học sinh `403 Forbidden`).
  - Bổ sung bảng quản lý Đóng/Mở bài tập đã giao, biểu mẫu tạo kỳ thi trực tuyến (hỗ trợ đính kèm bài tập), nút chuyển trạng thái `Chưa mở` / `Đang mở` / `Đã đóng` và bảng giám sát vi phạm chuyển tab `DF-06` ngay trên Dashboard Giáo viên.
  - Bổ sung danh sách kỳ thi trên Dashboard Học sinh tự động khóa/mở nút **Vào phòng thi** (`/exam?id=<MaBaiThi>`) theo trạng thái và khung giờ thực tế.
- **Bộ tài liệu & ảnh minh họa thực tế:** Xuất hoàn chỉnh tài liệu Word [Huong_Dan_Su_Dung_He_Thong_STEM_Robotic.docx](Huong_Dan_Su_Dung_He_Thong_STEM_Robotic.docx) và 10 ảnh chụp giao diện thực tế mới nhất tại `docs/images/`.

---

## 3. KIẾN TRÚC HỆ THỐNG VÀ CÔNG NGHỆ SỬ DỤNG

### 3.1. Công nghệ & Kiến trúc 3 tầng

```
Trình duyệt Người dùng (1366x768 · Neo-Brutalist & Bento Grid · 100% SVG)
        |  HTTP (:80) / HTTPS (:443)
        v
Tầng 1: Web Server (Node.js + Express + EJS + Session RBAC)
        |                                       |
        | HTTP POST (:5000 /api/judge-json)     | TDS (:1433 · mssql)
        v                                       v
Tầng 2: Judge Engine (Python FastAPI)    Tầng 3: Microsoft SQL Server
- Sandbox Python cô lập (timeout 3000ms) - Database: StemRoboticDB_V2
- Sandbox g++ -std=c++17 + arduino_mock  - 12 bảng chuẩn hóa BCNF
- Bộ phân tích lỗi tiếng Việt (DF-04)    - Bảo toàn lịch sử Soft Delete (DF-07)
```

### 3.2. Tổng hợp 6 Phân hệ — 12 Nhóm chức năng — 27 Mô-đun nghiệp vụ

| STT | Phân hệ | Nhóm chức năng | Danh sách Mô-đun (27/27) |
| :---: | :--- | :--- | :--- |
| 1 | **MOD-01:** Quản lý Hệ thống & Người dùng | 1.1 Quản lý tài khoản<br>1.2 Quản trị hệ thống & Hồ sơ | `QLTK.01` (Đăng ký & kích hoạt), `QLTK.02` (Đăng nhập & phân luồng), `QLTK.03` (Quên mật khẩu OTP)<br>`QTHT.01` (Phân quyền RBAC 403), `QTHT.02` (Hồ sơ cá nhân), `QTHT.03` (Khóa mềm/mở khóa) |
| 2 | **MOD-02:** Quản lý Học liệu & Khóa học | 2.1 Quản trị nội dung học liệu<br>2.2 Tra cứu & Phân phối học liệu | `QTHL.01` (Thêm bài giảng, video, sơ đồ, code mẫu), `QTHL.02` (Cập nhật, tắt cờ DF-05 & ẩn học liệu)<br>`TCPP.01` (Cây danh mục lộ trình học), `TCPP.02` (Tra cứu linh kiện & bắt lỗi có dấu/không dấu) |
| 3 | **MOD-03:** Quản lý Dự án & Tiến độ | 3.1 Tổ chức Dự án & Lộ trình<br>3.2 Kiểm tra & Đánh giá | `QLDA.01` (Giao dự án, TestCase & Đóng/Mở nhận bài), `QLDA.02` (Khóa/mở khóa thử thách nâng cao)<br>`KTĐG.01` (Theo dõi % tiến độ lớp 10/1), `KTĐG.02` (Tạo, Đóng/Mở & Phòng thi trực tuyến khép kín) |
| 4 | **MOD-04:** Xử lý Bài nộp & Đánh giá | 4.1 Tiếp nhận & Chấm tự động<br>4.2 Đánh giá Kết quả & Phản hồi | `XLBN.01` (Nộp bài đa phương tiện Code + Video), `XLBN.02` (Judge `:5000` Sandbox 3000ms), `XLBN.03` (Trả điểm & log lỗi tiếng Việt)<br>`KQBN.01` (Kiểm duyệt Video phần cứng), `KQBN.02` (Chốt điểm tổng hợp & lưu minh chứng) |
| 5 | **MOD-05:** Báo cáo, Thống kê | 5.1 Thống kê Hiệu suất & Lỗi<br>5.2 Xuất Báo cáo | `TKDL.01` (Biểu đồ thống kê nộp bài & phổ điểm), `TKDL.02` (Bảng xếp hạng Log lỗi lập trình)<br>`XBC.01` (Báo cáo chủ đề Top Trending), `XBC.02` (Xuất bảng điểm CSV & mẫu in PDF) |
| 6 | **MOD-06:** Tương tác Cộng đồng & Bảo trì | 6.1 Tương tác & Vinh danh<br>6.2 Hỗ trợ Kỹ thuật & Thông báo | `TTCĐ.01` (Diễn đàn trao đổi & chia sẻ lỗi), `TTCĐ.02` (Bình chọn 1 vote/tài khoản & Wall of Fame)<br>`HTTB.01` (Gửi & xử lý phiếu sự cố), `HTTB.02` (Phát Banner thông báo bảo trì hệ thống) |

### 3.3. Bảy Luồng đồng bộ tự động (`DF-01` → `DF-07`)

| Mã luồng | Cơ chế tự động hóa |
| :---: | :--- |
| `DF-01` | Mã nguồn đạt `>= 8.0` điểm và không có TestCase nào bị `Error`/`TLE` (> 3000ms) tự động chuyển trạng thái `Chờ duyệt Video`. |
| `DF-02` | Giáo viên chốt điểm Đạt tại `KQBN.02` tự động tháo khóa dự án nâng cao kế tiếp có ràng buộc `MaDuAnTienQuyet`. |
| `DF-03` | Tự động cập nhật Bảng vàng `Wall of Fame` và gắn nhãn `Top Trending` khi bài viết đạt ngưỡng bình chọn. |
| `DF-04` | Bộ phân tích lỗi dịch thông báo `stderr` (Python/C++/Arduino) sang chỉ dẫn sư phạm tiếng Việt và lưu `LogLoi` vào `KetQuaDiem`. |
| `DF-05` | Tự động gắn cờ `CoCanCapNhat = 1` cho học liệu liên quan khi tỷ lệ làm bài lỗi vượt ngưỡng `30%` và hiển thị cảnh báo đỏ trên Dashboard Giáo viên. |
| `DF-06` | Giám sát sự kiện `visibilitychange` & `window blur` trong phòng thi; rời màn hình quá 3 lần tự động niêm phong và khóa bài thi. |
| `DF-07` | Khóa mềm tài khoản (`TrangThai = N'Đã khóa'`) chặn đăng nhập mới nhưng bảo toàn nguyên vẹn lịch sử nộp bài và thống kê điểm lớp. |

---

## 4. HƯỚNG DẪN CÀI ĐẶT VÀ KHỞI CHẠY HỆ THỐNG (TỪ A ĐẾN Z)

### 4.1. Yêu cầu môi trường
- **Hệ điều hành:** Windows 10 / 11 (có quyền mở cổng mạng `80`, `443`, `5000`).
- **Node.js:** v20.x hoặc v22.x LTS.
- **Python:** v3.10 trở lên (đã thêm vào biến môi trường `PATH`).
- **Microsoft SQL Server:** 2019 hoặc 2022 (Developer / Express) kèm SSMS.
- **Trình biên dịch `g++` (Tùy chọn):** MinGW-w64 nếu muốn biên dịch trực tiếp mã C++/Arduino; hệ thống tự động fallback sang bộ mô phỏng khi máy không cài `g++`.

### 4.2. Các bước cài đặt chi tiết

1. **Sao chép mã nguồn:**
   ```bash
   git clone https://github.com/TrAn-MInh-NhAt/StemRoboticEdu.git
   cd StemRoboticEdu
   ```
2. **Khởi tạo Cơ sở dữ liệu SQL Server (`StemRoboticDB_V2`):**
   - Mở **SQL Server Management Studio (SSMS)**, mở tệp [database_schema.sql](database_schema.sql) và nhấn **Execute (F5)**.
3. **Cấu hình tệp `.env`:**
   - Sao chép [.env.example](.env.example) thành `.env` tại thư mục gốc và điền thông tin kết nối SQL Server:
     ```ini
     PORT=80
     HTTPS_PORT=443
     DB_SERVER=ADMIN-PC\SQLEXPRESS
     DB_NAME=StemRoboticDB_V2
     DB_USER=sa
     DB_PASSWORD=your_password_here
     DB_TRUST_CERT=true
     JUDGE_URL=http://localhost:5000
     SESSION_SECRET=stemrobotic_secret_2026
     ```
4. **Cài đặt thư viện & nạp dữ liệu mẫu:**
   ```bash
   cd server && npm install && cd ..
   cd judge_engine && pip install -r requirements.txt && cd ..
   npm run seed
   ```
5. **Tạo chứng chỉ SSL cục bộ (tùy chọn cho cổng `443`):**
   ```powershell
   mkdir server\certs
   openssl req -x509 -newkey rsa:2048 -nodes -keyout server\certs\localhost.key -out server\certs\localhost.crt -days 365 -subj "/CN=localhost"
   ```
6. **Khởi chạy hệ thống:**
   - **Cách 1 (1-Click khuyến nghị):** Nhấp đúp [Start_STEM_Robotic.bat](Start_STEM_Robotic.bat) (chạy [STEM_Robotic_App.ps1](STEM_Robotic_App.ps1)) để tự động bật cả Judge Engine `:5000`, Web Server `:80` & `:443`, tự mở trình duyệt tới `http://localhost` và tự giải phóng toàn bộ cổng khi đóng cửa sổ.
   - **Cách 2 (Thủ công 2 cửa sổ Terminal):**
     ```bash
     # Cửa sổ 1: Máy chấm FastAPI (Port 5000)
     cd judge_engine && python -m uvicorn main:app --host 0.0.0.0 --port 5000

     # Cửa sổ 2: Web Server Node.js (Port 80 & 443)
     cd server && npm start
     ```
   - Truy cập trực tiếp `http://localhost` hoặc `https://localhost`.

### 4.3. Danh sách tài khoản mẫu (4 vai trò)

| Vai trò | Họ và tên | Email đăng nhập | Mật khẩu | Trang đích |
| :--- | :--- | :--- | :---: | :---: |
| **Quản trị viên (Admin)** | Quản Trị Viên Hệ Thống | `admin@stemrobotic.edu.vn` | `123456` | `/admin` |
| **Giáo viên (Teacher)** | TS. Đặng Hùng Vĩ | `gv.hungvi@stemrobotic.edu.vn` | `123456` | `/teacher` |
| **Học sinh (Student)** | Trần Minh Nhật | `hs.minhnhat@stemrobotic.edu.vn` | `123456` | `/student` |
| **Học sinh (Student)** | Phạm Kỳ Hải | `hs.kyhai@stemrobotic.edu.vn` | `123456` | `/student` |
| **Khách truy cập** | Không cần tài khoản | Truy cập trực tiếp `http://localhost` | — | `/` |

---

## 5. HƯỚNG DẪN SỬ DỤNG CHI TIẾT THEO TỪNG VAI TRÒ

### 5.1. Dành cho Khách truy cập
- Truy cập `http://localhost` để xem tổng quan chương trình STEM Robotic, 3 lộ trình đào tạo từ cơ bản đến nâng cao và Bảng xếp hạng học sinh tiêu biểu.
- Chọn nút **Đăng nhập** trên thanh điều hướng để mở màn hình xác thực: hỗ trợ chuyển thẻ **Đăng ký tài khoản mới** (kèm xác thực thẻ học sinh Lớp `10/1`) và **Quên mật khẩu qua mã OTP 6 số** (`QLTK.01` – `QLTK.03`).

![Trang chủ công khai StemRoboticEdu](docs/images/01_trang_chu.png)
*Hình 1: Trang chủ công khai của hệ thống tại `http://localhost`.*

![Màn hình đăng nhập và khôi phục mật khẩu OTP](docs/images/02_dang_nhap_otp.png)
*Hình 2: Giao diện Đăng nhập, Đăng ký tài khoản mới và Quên mật khẩu qua OTP (`QLTK.01–03`).*

---

### 5.2. Dành cho Học sinh
1. **Học theo lộ trình & Tra cứu linh kiện/lỗi code (`TCPP.01` – `TCPP.02`):** Chọn mục **Lộ trình & Dự án**, **Thư viện bài giảng** hoặc **Tra cứu linh kiện & Lỗi** để tìm kiếm sơ đồ chân (Arduino, HC-SR04, L298N, Servo) và hướng dẫn gỡ lỗi bằng cả tiếng Việt có dấu lẫn không dấu.
2. **Nộp bài đa phương tiện & Máy chấm tự động (`XLBN.01` – `XLBN.03`):** Chọn dự án đang mở, dán link video vận hành robot thực tế, nhập/tải mã nguồn (`.py`, `.ino`, `.cpp`) và gửi bài. Nếu đạt `>= 8.0/10` và không phát sinh `Error`/`TLE` (> 3000ms), bài tự động chuyển sang `Chờ duyệt Video` (`DF-01`); nếu chưa đạt, hệ thống hiển thị log lỗi tiếng Việt chi tiết (`DF-04`).
3. **Kỳ thi trực tuyến chống gian lận (`KTĐG.02`, `DF-06`):** Mở mục **Kỳ thi trực tuyến** để xem các kỳ thi đang mở và bấm **Vào phòng thi** (`/exam?id=<MaBaiThi>`). Hệ thống đếm ngược thời gian, chấm trắc nghiệm + code và tự động khóa bài nếu chuyển tab quá 3 lần.
4. **Cộng đồng & Bảng vàng (`TTCĐ.01` – `TTCĐ.02`, `HTTB.01`):** Đăng thảo luận kỹ thuật, bình luận, bình chọn dự án xuất sắc (mỗi tài khoản 1 lượt bình chọn/bài) trên **Wall of Fame** và gửi phiếu báo cáo sự cố khi cần hỗ trợ.

![Dashboard Học sinh và Trạm tra cứu linh kiện](docs/images/03_hs_dashboard_hoc_lieu.png)
*Hình 3: Không gian Học sinh — Trạm tra cứu linh kiện phần cứng và gợi ý sửa lỗi (`TCPP.01–02`).*

![Giao diện nộp bài đa phương tiện và máy chấm tự động](docs/images/04_hs_du_an_nop_bai.png)
*Hình 4: Nộp bài thực hành đa phương tiện Code + Video và kết quả Máy chấm tự động (`XLBN.01–03`).*

![Phòng thi trực tuyến khép kín chống chuyển tab](docs/images/05_hs_phong_thi.png)
*Hình 5: Phòng thi trực tuyến khép kín tích hợp giám sát chuyển tab (`KTĐG.02`, `DF-06`).*

![Diễn đàn kỹ thuật và Bảng vàng Wall of Fame](docs/images/06_hs_cong_dong_wall_of_fame.png)
*Hình 6: Diễn đàn thảo luận kỹ thuật và Bảng vàng vinh danh Wall of Fame (`TTCĐ.01–02`).*

---

### 5.3. Dành cho Giáo viên
1. **Quản trị Học liệu, Dự án & Đóng/Mở Kỳ thi (`QTHL.01–02`, `QLDA.01`, `KTĐG.02`):**
   - Tại **Học liệu & Bài giảng**: thêm/cập nhật bài giảng, video, code mẫu; cập nhật học liệu đang bị gắn cờ cảnh báo `DF-05` (> 30% lớp mắc lỗi) để tự động gỡ cờ.
   - Tại **Giao dự án & TestCase**: tạo dự án thực hành, cấu hình bộ TestCase (`Input`, `Output`, `Trọng số điểm`, `Gợi ý sửa lỗi`) và bấm trực tiếp **Mở nhận bài / Đóng bài tập**.
   - Tại **Tổ chức & Giám sát kỳ thi**: tạo kỳ thi trực tuyến mới (có thể đính kèm bài tập), chuyển nhanh trạng thái `Chưa mở` / `Đang mở` / `Đã đóng` và theo dõi danh sách học sinh nộp bài kèm cảnh báo vi phạm `DF-06`.
2. **Duyệt Video & Chốt điểm (`KQBN.01` – `KQBN.02`, `DF-02`):** Xem video vận hành phần cứng tại mục **Duyệt Video Thẩm Định**, nhập điểm tổng kết và nhận xét; khi chốt Đạt, hệ thống tự động mở khóa dự án nâng cao kế tiếp cho học sinh.
3. **Thống kê & Xuất báo cáo (`TKDL.01–02`, `XBC.01–02`):** Xem phổ điểm theo dự án, bảng xếp hạng lỗi lập trình phổ biến, Top Trending và bấm **Xuất bảng điểm (.CSV)** hoặc **Xuất Báo Cáo PDF**.

![Dashboard Giáo viên tổ chức và đóng mở kỳ thi](docs/images/07_gv_hoc_lieu_du_an_ky_thi.png)
*Hình 7: Bàn làm việc Giáo viên — Tạo, Đóng/Mở Kỳ thi trực tuyến và giám sát vi phạm (`KTĐG.02`, `DF-06`).*

![Giao diện kiểm duyệt video và chốt điểm](docs/images/08_gv_duyet_video_chot_diem.png)
*Hình 8: Kiểm duyệt Video vận hành phần cứng và chốt điểm tổng hợp (`KQBN.01–02`).*

![Biểu đồ thống kê nộp bài và phân tích lỗi](docs/images/09_gv_thong_ke_bao_cao.png)
*Hình 9: Thống kê kết quả nộp bài, bảng xếp hạng lỗi lập trình và xuất báo cáo CSV/PDF (`TKDL.01–02`, `XBC.01–02`).*

---

### 5.4. Dành cho Quản trị viên (Admin)
- Quản lý toàn bộ tài khoản người dùng, phân quyền RBAC 4 vai trò (`QTHT.01`) và thực hiện **Khóa mềm tài khoản** (`QTHT.03`) mà vẫn bảo toàn điểm số lịch sử trên bảng thống kê (`DF-07`).
- Duyệt thẻ học sinh đăng ký mới, quản lý lớp học, tiếp nhận xử lý **Phiếu sự cố kỹ thuật** (`HTTB.01`) và phát **Banner thông báo bảo trì hệ thống** (`HTTB.02`).

![Giao diện Quản trị viên Admin](docs/images/10_admin_quan_tri.png)
*Hình 10: Trung tâm Điều hành Quản trị viên — Phân quyền RBAC, Khóa mềm tài khoản và Bảo trì hệ thống (`QTHT.01–03`, `HTTB.01–02`).*

---

## 6. KIỂM THỬ VÀ XỬ LÝ SỰ CỐ THƯỜNG GẶP

### 6.1. Kiểm thử tự động
```bash
# Kiểm thử unit test bộ đánh giá mã nguồn
npm test

# Kiểm thử khép kín 27 mô-đun & 7 luồng tự động (khi server :80 và judge :5000 đang chạy)
node server/tests/full_system_test.js
```

### 6.2. Xử lý sự cố thường gặp trên Windows
1. **Lỗi trùng cổng `80` hoặc `443` (`EADDRINUSE`):**
   - Kiểm tra và giải phóng tiến trình đang chiếm cổng bằng PowerShell (quyền Administrator):
     ```powershell
     Get-NetTCPConnection -LocalPort 80,443,5000 -State Listen -ErrorAction SilentlyContinue |
       ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
     ```
   - Khuyến nghị luôn đóng hệ thống bằng phím `Enter` trong cửa sổ [Start_STEM_Robotic.bat](Start_STEM_Robotic.bat) để Watchdog tự động dọn sạch cả 3 cổng.
2. **Lỗi không kết nối được Máy chấm tự động (HTTP `502` cổng `5000`):**
   - Kiểm tra dịch vụ FastAPI tại `http://127.0.0.1:5000/health`. Nếu chưa chạy, khởi động lại bằng `Start_STEM_Robotic.bat` hoặc chạy `python -m uvicorn main:app --host 127.0.0.1 --port 5000` trong thư mục `judge_engine/`.
3. **Cảnh báo chứng chỉ tự ký khi truy cập `https://localhost`:**
   - Do chứng chỉ tại `server/certs/` là chứng chỉ tự ký dùng phát triển cục bộ; nhấn **Nâng cao (Advanced)** → **Tiếp tục truy cập localhost**, hoặc sử dụng `http://localhost` trên cổng `80`.

---

## 7. TÀI LIỆU KỸ THUẬT ĐÍNH KÈM
- [Huong_Dan_Su_Dung_He_Thong_STEM_Robotic.docx](Huong_Dan_Su_Dung_He_Thong_STEM_Robotic.docx): Tài liệu hướng dẫn sử dụng chi tiết 6 chương kèm 16 hình ảnh thực tế.
- [docs/DAC_TA_CSDL.md](docs/DAC_TA_CSDL.md): Đặc tả 12 bảng CSDL chuẩn hóa `StemRoboticDB_V2`.
- [docs/NGHIEP_VU_HOC_LIEU.md](docs/NGHIEP_VU_HOC_LIEU.md): Đặc tả nghiệp vụ học liệu, sơ đồ chân linh kiện & `DF-05`.
- [docs/THIET_KE_UI_UX.md](docs/THIET_KE_UI_UX.md): Đặc tả hệ thống thiết kế Neo-Brutalist & Responsive.
- [docs/BAO_CAO_TIEN_DO_NHOM.md](docs/BAO_CAO_TIEN_DO_NHOM.md): Báo cáo phân công và tiến độ phát triển của 5 thành viên.
- [PRODUCT.md](PRODUCT.md) · [CHANGELOG.md](CHANGELOG.md)
