// Cấu hình Supabase cho Moflo.
// Anon key là khóa công khai (an toàn khi để trong mã nguồn); dữ liệu được bảo vệ bằng Row Level Security trong supabase/schema.sql.
// Để trống thì app sẽ hỏi URL và key ở lần mở đầu tiên.
window.MOFLO_CONFIG = {
  supabaseUrl: "https://ttdfkaaksulfgkmmwhxw.supabase.co",
  supabaseAnonKey: ""
};
