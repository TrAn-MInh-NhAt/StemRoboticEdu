require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const express = require('express');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const session = require('express-session');
const { connectDB, getPool } = require('./config/db');
const { runInactiveStudentReminderSweep } = require('./utils/inactiveReminder');

const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const communityRoutes = require('./routes/community');
const reportsRoutes = require('./routes/reports');
const submissionRoutes = require('./routes/submissions');
const examRoutes = require('./routes/exam');
const materialsRoutes = require('./routes/materials');
const supportRoutes = require('./routes/support');
const judgeProxyRoutes = require('./routes/judgeProxy');
const pageRoutes = require('./routes/pages');

const app = express();
const PORT = parseInt(process.env.PORT, 10) || 80;
const HTTPS_PORT = parseInt(process.env.HTTPS_PORT, 10) || 443;

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Session
app.use(session({
  secret: process.env.SESSION_SECRET || 'stemrobotic_secret_2026',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 86400000,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  }
}));

// Static files
app.use('/public', express.static(path.join(__dirname, '../public')));
app.use('/css', express.static(path.join(__dirname, '../public/css')));
app.use('/js', express.static(path.join(__dirname, '../public/js')));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/thaoluan', communityRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/exam', examRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/materials', materialsRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/judge', judgeProxyRoutes);
app.use('/api', submissionRoutes);
app.use('/', pageRoutes);

// Bắt lỗi toàn cục ngăn server sập đột ngột (Unhandled Exceptions / Rejections)
process.on('uncaughtException', (err) => {
  console.error('⚠️ [Cảnh báo Hệ thống] Đã bắt ngoại lệ UncaughtException:', err.message);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ [Cảnh báo Hệ thống] Đã bắt UnhandledRejection:', reason);
});

// Start server after DB connection (Dual-Port HTTP:80 & HTTPS:443)
(async () => {
  try {
    await connectDB();
    console.log('✅ Kết nối SQL Server thành công!');

    // Tự động quét & nhắc nhở học sinh quá 7 ngày chưa làm bài (sau 3 giây và định kỳ mỗi 6 giờ)
    const runScheduledReminderSweep = async () => {
      try {
        const res = await runInactiveStudentReminderSweep(getPool(), { thresholdDays: 7, triggerSource: 'scheduler' });
        if (res.sentCount > 0) {
          console.log(`🔔 [Auto-Reminder] Đã gửi nhắc nhở tự động tới ${res.sentCount} học sinh quá hạn (> 7 ngày).`);
        }
      } catch (remErr) {
        console.warn('⚠️ [Auto-Reminder] Lỗi quét nhắc nhở tự động:', remErr.message);
      }
    };
    setTimeout(runScheduledReminderSweep, 3000).unref();
    setInterval(runScheduledReminderSweep, 6 * 60 * 60 * 1000).unref();

    const httpServer = http.createServer(app);
    httpServer.listen(PORT, () => {
      console.log(`🚀 HTTP Server đang chạy tại http://localhost${PORT === 80 ? '' : ':' + PORT}`);
    });

    const keyPath = path.join(__dirname, 'certs', 'localhost.key');
    const certPath = path.join(__dirname, 'certs', 'localhost.crt');
    if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
      try {
        const sslOptions = {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath)
        };
        const httpsServer = https.createServer(sslOptions, app);
        httpsServer.listen(HTTPS_PORT, () => {
          console.log(`🔒 HTTPS Server đang chạy tại https://localhost${HTTPS_PORT === 443 ? '' : ':' + HTTPS_PORT}`);
        });
        httpsServer.on('error', (sslErr) => {
          console.warn(`⚠️ Không thể mở cổng HTTPS ${HTTPS_PORT} (${sslErr.message}). Hệ thống tiếp tục chạy bình thường trên HTTP cổng ${PORT}.`);
        });
      } catch (sslInitErr) {
        console.warn(`⚠️ Lỗi đọc chứng chỉ SSL (${sslInitErr.message}). Fallback chỉ chạy HTTP cổng ${PORT}.`);
      }
    } else {
      console.warn(`⚠️ Thiếu chứng chỉ SSL tại server/certs/ (localhost.key / localhost.crt). Fallback chỉ chạy HTTP cổng ${PORT}.`);
    }
  } catch (err) {
    console.error('❌ Lỗi kết nối SQL Server:', err.message);
    process.exit(1);
  }
})();
