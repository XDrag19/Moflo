# Moflo · Chi tiêu gia đình

Web app quản lý chi tiêu cho hai vợ chồng: ngân sách theo danh mục, giao dịch, hóa đơn định kỳ, mục tiêu tiết kiệm, báo cáo 6 tháng. Cài được lên màn hình chính điện thoại (PWA), chạy cả khi mất mạng, đồng bộ thời gian thực qua Supabase.

## Tính năng

- **4 cách ghi khoản chi/thu:** bàn phím số; gõ nhanh ("phở 85k lan", "coop 1tr2 chung"); đọc ảnh thông báo ngân hàng/ví (OCR chạy ngay trên máy, không gửi ảnh đi); nói bằng giọng.
- **Tổng quan:** số còn được chi, mức chi mỗi ngày, vạch nhịp thời gian, xem dạng bảng kê hoặc lịch.
- **Ngân sách:** hạn mức theo danh mục, cảnh báo khi chạm 80/90/100%.
- **Kế hoạch:** mục tiêu tiết kiệm (ghi ai góp bao nhiêu); hóa đơn định kỳ, đánh dấu đã trả thì tự ghi khoản chi.
- **Báo cáo:** tổng chi 6 tháng, cơ cấu chi, ai chi bao nhiêu, ghi nhận tự động.
- **Offline:** ghi bình thường khi mất mạng; thay đổi được xếp hàng và tự gửi khi có mạng lại.

## Cài đặt (một lần, khoảng 10 phút)

### 1. Tạo project Supabase

1. Vào <https://supabase.com>, đăng ký miễn phí, bấm **New project**.
2. Mở **SQL Editor**, dán toàn bộ nội dung [`supabase/schema.sql`](supabase/schema.sql), bấm **Run**.
3. Vào **Authentication › Sign In / Providers › Email**:
   - Muốn đăng ký xong dùng ngay: tắt **Confirm email**.
   - Nếu để bật: mỗi người bấm link xác nhận trong email rồi quay lại đăng nhập. Khi đó vào **Authentication › URL Configuration** đặt **Site URL** là địa chỉ GitHub Pages của app.
4. Vào **Project Settings › API**, sao chép **Project URL** và khóa **anon public**.

### 2. Điền cấu hình

Mở [`config.js`](config.js), dán URL và anon key vào. Anon key là khóa công khai, để trong mã nguồn là an toàn: dữ liệu được bảo vệ bằng Row Level Security, chỉ thành viên của gia đình mới đọc/ghi được.

Nếu để trống, app sẽ hỏi URL và key ở lần mở đầu tiên (lưu riêng trên thiết bị đó).

### 3. Đưa lên GitHub Pages

**Settings › Pages › Build and deployment**: chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`. Sau khoảng một phút app có ở `https://<tên-github>.github.io/<tên-repo>/`.

### 4. Bắt đầu dùng

1. Người thứ nhất mở app, **Tạo tài khoản mới**, rồi **Tạo gia đình mới** (nhập tên hai người).
2. Vào **Cài đặt** để thấy **Mã mời gia đình** (6 ký tự), gửi cho người kia.
3. Người thứ hai mở app, tạo tài khoản, chọn **Tham gia bằng mã mời**.

### Cài lên điện thoại

- **iPhone (Safari):** nút Chia sẻ › **Thêm vào MH chính**.
- **Android (Chrome):** menu ⋮ › **Cài đặt ứng dụng** / **Thêm vào màn hình chính**.
- **Máy tính (Chrome/Edge):** biểu tượng cài đặt ở cuối thanh địa chỉ.

## Cấu trúc

| Tệp | Vai trò |
| --- | --- |
| `index.html` | Giao diện và CSS (tông tím/xanh lá, khung blueprint) |
| `app.js` | Toàn bộ logic: hiển thị, tính toán, lưu trữ, đồng bộ |
| `config.js` | URL và anon key Supabase |
| `sw.js` | Service worker: giữ app để mở khi offline |
| `manifest.webmanifest`, `icons/` | Thông tin cài đặt PWA |
| `supabase/schema.sql` | Bảng, quyền truy cập (RLS), hàm tạo/tham gia gia đình |

Không cần build: sửa tệp rồi đẩy lên là xong. Khi sửa `app.js` hoặc `index.html`, đổi `VERSION` trong `sw.js` để điện thoại tải bản mới.

## Ghi chú

- **Nhận giọng nói** dùng Web Speech API của trình duyệt (Chrome, Edge, Safari mới). Trình duyệt không hỗ trợ thì dùng micro của bàn phím trong tab Gõ nhanh.
- **Đọc ảnh** dùng Tesseract.js với tiếng Việt. Lần đầu cần tải khoảng 10 MB, sau đó dùng được offline. Kết quả nên kiểm tra lại bằng nút "Sửa chi tiết".
- **Chế độ dùng thử** ("Dùng thử, chỉ lưu trên máy này") không cần Supabase. Có thể bật đồng bộ sau trong Cài đặt, nhưng dữ liệu dùng thử không tự chuyển lên.
