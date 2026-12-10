/**
 * test_word_requirements.js
 * ==============================================================================
 * KIỂM THỬ TỰ ĐỘNG 11 YÊU CẦU TRONG TÀI LIỆU WORD (v4.1)
 * Bảo đảm liên kết đầy đủ giữa Giao diện -> API -> Session đa tab -> SQL Server.
 *
 * Cách chạy:
 *   node server/tests/test_word_requirements.js
 * ==============================================================================
 */

'use strict';

require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const session = require('express-session');
const { connectDB, getPool, sql } = require('../config/db');

const authRoutes = require('../routes/auth');
const adminRoutes = require('../routes/admin');
const communityRoutes = require('../routes/community');
const submissionRoutes = require('../routes/submissions');
const examRoutes = require('../routes/exam');
const supportRoutes = require('../routes/support');
const pageRoutes = require('../routes/pages');
const { resolveStudentRemindersOnSubmission } = require('../utils/inactiveReminder');

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  cyan: '\x1b[36m'
};

let total = 0;
let passed = 0;
let failed = 0;

function assertTest(code, title, cond, details = '') {
  total++;
  if (cond) {
    passed++;
    console.log(`  ${C.green}✓ [PASS]${C.reset} ${C.bold}[${code}]${C.reset} ${title}`);
  } else {
    failed++;
    console.error(`  ${C.red}✗ [FAIL]${C.reset} ${C.bold}[${code}]${C.reset} ${title}${details ? ' -> ' + details : ''}`);
  }
}

function createCookieJar() {
  const cookies = new Map();
  return {
    updateFromHeaders(setCookieHeader) {
      if (!setCookieHeader) return;
      const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
      list.forEach((entry) => {
        const pair = String(entry).split(';')[0];
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) {
          cookies.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
        }
      });
    },
    headerString() {
      return Array.from(cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    }
  };
}

function httpCall(port, method, urlPath, { headers = {}, body = null, jar = null } = {}) {
  return new Promise((resolve, reject) => {
    const reqHeaders = { ...headers };
    if (jar) {
      const c = jar.headerString();
      if (c) reqHeaders.Cookie = c;
    }

    let payload = body;
    if (body && !Buffer.isBuffer(body) && typeof body === 'object') {
      payload = JSON.stringify(body);
      if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    }
    if (payload !== null && payload !== undefined && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: reqHeaders,
      timeout: 8000
    }, (res) => {
      if (jar) jar.updateFromHeaders(res.headers['set-cookie']);
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, text: raw, json });
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('HTTP timeout'));
    });

    if (payload !== null && payload !== undefined) req.write(payload);
    req.end();
  });
}

function buildMultipartFormData(fieldName, filename, contentType, contentBuffer) {
  const boundary = '----StemRoboticTestBoundary' + Date.now();
  const header = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`,
    'utf8'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    buffer: Buffer.concat([header, contentBuffer, footer])
  };
}

async function runTests() {
  console.log(`${C.bold}${C.cyan}========================================================================${C.reset}`);
  console.log(`${C.bold}${C.cyan} KIỂM THỬ 11 YÊU CẦU NÂNG CẤP (WORD SPEC v4.1) - STEM ROBOTIC EDU${C.reset}`);
  console.log(`${C.bold}${C.cyan}========================================================================${C.reset}`);

  await connectDB();
  const pool = getPool();

  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '../views'));
  app.use(session({
    secret: 'test_word_secret_2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 3600000 }
  }));
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/community', communityRoutes);
  app.use('/api/thaoluan', communityRoutes);
  app.use('/api/exam', examRoutes);
  app.use('/api/exams', examRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api', submissionRoutes);
  app.use('/', pageRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  // Tracking cleanup items
  const createdUserIds = [];
  const createdFiles = [];
  let createdExamSubId = null;
  let originalProj1Status = null;
  let votedPostId = null;
  let voterUserId = null;
  let maxHoTroBeforeY14 = null;

  try {
    // -------------------------------------------------------------------------
    // YC 1 + YC 3 + YC 11 (Student HS.XXXXX): Upload thẻ từ máy + Gmail check + OTP 6 số
    // -------------------------------------------------------------------------
    const pngStub = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D]);
    const mp = buildMultipartFormData('cardFile', 'test_student_card.png', 'image/png', pngStub);
    const uploadCardRes = await httpCall(port, 'POST', '/api/auth/register/upload-card', {
      headers: { 'Content-Type': mp.contentType },
      body: mp.buffer
    });
    assertTest(
      'YC-01',
      'Upload trực tiếp ảnh thẻ học sinh từ máy trả về cardUrl /public/uploads/cards/...',
      uploadCardRes.status === 200 && uploadCardRes.json?.success && String(uploadCardRes.json.cardUrl).startsWith('/public/uploads/cards/'),
      `status=${uploadCardRes.status}`
    );
    if (uploadCardRes.json?.cardUrl) {
      const diskPath = path.resolve(__dirname, '../../public/uploads/cards', path.basename(uploadCardRes.json.cardUrl));
      createdFiles.push(diskPath);
    }

    const badEmailRes = await httpCall(port, 'POST', '/api/auth/register/send-otp', {
      body: {
        hoTen: 'Test Invalid Gmail',
        email: 'nonexistent.user@not-a-valid-domain-xyz-998877.com',
        matKhau: '123456'
      }
    });
    assertTest(
      'YC-03A',
      'Đăng ký từ chối email có tên miền không tồn tại trước khi tạo tài khoản',
      badEmailRes.status === 400 && badEmailRes.json?.invalidEmail === true,
      `status=${badEmailRes.status}, msg=${badEmailRes.json?.message}`
    );

    const testStudentEmail = `qa.otp.${Date.now()}@gmail.com`;
    const regJar = createCookieJar();
    const otpSendRes = await httpCall(port, 'POST', '/api/auth/register/send-otp', {
      jar: regJar,
      body: {
        hoTen: 'Học Sinh Kiểm Thử OTP',
        email: testStudentEmail,
        matKhau: '123456',
        lop: '10/1',
        truongHoc: 'THPT Chuyên STEM',
        anhTheHocSinh: uploadCardRes.json?.cardUrl || '/images/cards/default_student_card.png',
        autoVerifyCard: true
      }
    });
    const demoOtp = otpSendRes.json?.demoOtp;
    assertTest(
      'YC-03B',
      'Kiểm tra Gmail hợp lệ và phát sinh mã OTP 6 số cho bước xác thực',
      otpSendRes.status === 200 && otpSendRes.json?.success && /^\d{6}$/.test(String(demoOtp || '')),
      `status=${otpSendRes.status}, email=${testStudentEmail}`
    );

    const wrongOtpRes = await httpCall(port, 'POST', '/api/auth/register/verify-otp', {
      jar: regJar,
      body: { email: testStudentEmail, otpCode: '000000' === demoOtp ? '111111' : '000000' }
    });
    assertTest(
      'YC-03C',
      'Nhập sai mã OTP bị chặn tạo tài khoản (HTTP 400)',
      wrongOtpRes.status === 400 && !wrongOtpRes.json?.success,
      `status=${wrongOtpRes.status}`
    );

    const okOtpRes = await httpCall(port, 'POST', '/api/auth/register/verify-otp', {
      jar: regJar,
      body: { email: testStudentEmail, otpCode: demoOtp }
    });
    if (okOtpRes.json?.user?.MaNguoiDung) {
      createdUserIds.push(okOtpRes.json.user.MaNguoiDung);
    }
    assertTest(
      'YC-03D',
      'Xác thực đúng OTP 6 số tạo tài khoản Học sinh với mã HS.XXXXX (5 số)',
      okOtpRes.status === 201 && okOtpRes.json?.success && /^HS\.\d{5}$/.test(okOtpRes.json?.user?.MaDinhDanhHS || ''),
      `status=${okOtpRes.status}, code=${okOtpRes.json?.user?.MaDinhDanhHS}`
    );

    // -------------------------------------------------------------------------
    // YC 2 + YC 9 + YC 10 + YC 11: Multi-tab session trên CÙNG Cookie Jar & Admin API
    // -------------------------------------------------------------------------
    const sharedJar = createCookieJar();
    // Tab 1 đăng nhập Admin, Tab 2 đăng nhập Giáo viên, Tab 3 đăng nhập Học sinh trên CÙNG browser jar
    const loginAdmin = await httpCall(port, 'POST', '/api/auth/login', {
      jar: sharedJar,
      body: { email: 'admin@stemrobotic.edu.vn', password: '123456' }
    });
    const loginTeacher = await httpCall(port, 'POST', '/api/auth/login', {
      jar: sharedJar,
      body: { email: 'gv.hungvi@stemrobotic.edu.vn', password: '123456' }
    });
    const loginStudent = await httpCall(port, 'POST', '/api/auth/login', {
      jar: sharedJar,
      body: { email: 'hs.minhnhat@stemrobotic.edu.vn', password: '123456' }
    });

    const reloadAdminHtml = await httpCall(port, 'GET', '/admin', { jar: sharedJar });
    const reloadTeacherHtml = await httpCall(port, 'GET', '/teacher', { jar: sharedJar });
    const reloadStudentHtml = await httpCall(port, 'GET', '/student', { jar: sharedJar });
    assertTest(
      'YC-02A',
      'Tải lại F5 /admin, /teacher, /student cùng lúc giữ đúng vai trò từng tab không bị nhảy tài khoản',
      loginAdmin.json?.success && loginTeacher.json?.success && loginStudent.json?.success &&
      reloadAdminHtml.status === 200 && reloadAdminHtml.text.includes("window.__PAGE_ROLE__ = 'Admin'") &&
      reloadTeacherHtml.status === 200 && reloadTeacherHtml.text.includes("window.__PAGE_ROLE__ = 'Giáo viên'") &&
      reloadStudentHtml.status === 200 && reloadStudentHtml.text.includes("window.__PAGE_ROLE__ = 'Học sinh'"),
      `statuses=${reloadAdminHtml.status}/${reloadTeacherHtml.status}/${reloadStudentHtml.status}`
    );

    assertTest(
      'YC-02B',
      'Giao diện /student, /teacher, /admin tích hợp tab-session.js và history pushState/popstate cho nút Back 1 tab',
      reloadStudentHtml.text.includes('/js/tab-session.js') && reloadStudentHtml.text.includes('history.pushState') &&
      reloadTeacherHtml.text.includes('/js/tab-session.js') && reloadTeacherHtml.text.includes('history.pushState') &&
      reloadAdminHtml.text.includes('/js/tab-session.js') && reloadAdminHtml.text.includes('history.pushState')
    );

    // YC-10: Dù tab Học sinh mới đăng nhập sau cùng, Admin vẫn tạo/phân quyền thành công với x-tab-role: Admin (không 403)
    const adminBlockCreateAdmin = await httpCall(port, 'POST', '/api/admin/users', {
      jar: sharedJar,
      headers: { 'x-tab-role': 'Admin' },
      body: {
        hoTen: 'Test Forbidden Admin',
        email: `forbid.admin.${Date.now()}@stemrobotic.edu.vn`,
        matKhau: '123456',
        vaiTro: 'Admin'
      }
    });
    assertTest(
      'YC-09',
      'Admin dashboard không hiển thị tùy chọn vai trò Admin khi tạo user & API từ chối tạo thêm Admin (HTTP 400)',
      !reloadAdminHtml.text.includes('<option value="Admin">') && adminBlockCreateAdmin.status === 400,
      `blockStatus=${adminBlockCreateAdmin.status}`
    );

    const createdTeacherRes = await httpCall(port, 'POST', '/api/admin/users', {
      jar: sharedJar,
      headers: { 'x-tab-role': 'Admin' },
      body: {
        hoTen: 'Giáo Viên Kiểm Thử Mới',
        email: `qa.gv.${Date.now()}@stemrobotic.edu.vn`,
        matKhau: '123456',
        vaiTro: 'Giáo viên'
      }
    });
    if (createdTeacherRes.json?.user?.MaNguoiDung) {
      createdUserIds.push(createdTeacherRes.json.user.MaNguoiDung);
    }
    const createdTeacherCode = createdTeacherRes.json?.user?.MaDinhDanhHS || '';
    assertTest(
      'YC-10',
      'Admin tạo Giáo viên thành công khi tab Học sinh đang mở song song (không bị 403) & cấp mã GV.XX',
      createdTeacherRes.status === 201 && createdTeacherRes.json?.success && /^GV\.\d{2,}$/.test(createdTeacherCode),
      `status=${createdTeacherRes.status}, code=${createdTeacherCode}`
    );

    // Test role switching GV <-> HS cập nhật mã định danh + kiểm tra AD.00
    const newTeacherId = createdTeacherRes.json?.user?.MaNguoiDung;
    const roleSwitchRes = await httpCall(port, 'POST', `/api/admin/users/${newTeacherId}/role`, {
      jar: sharedJar,
      headers: { 'x-tab-role': 'Admin' },
      body: { vaiTro: 'Học sinh' }
    });
    const adminDbCheck = await pool.request().query(`SELECT MaNguoiDung, VaiTro, MaDinhDanhHS FROM NguoiDung WHERE MaNguoiDung IN (1, 2) ORDER BY MaNguoiDung`);
    const adminCode = adminDbCheck.recordset.find(r => r.MaNguoiDung === 1)?.MaDinhDanhHS;
    const gv01Code = adminDbCheck.recordset.find(r => r.MaNguoiDung === 2)?.MaDinhDanhHS;
    assertTest(
      'YC-11',
      'Định dạng mã tài khoản chuẩn AD.00 (Admin), GV.01 (GVCN), HS.XXXXX (HS) khi truy vấn và đổi vai trò',
      adminCode === 'AD.00' && gv01Code === 'GV.01' && roleSwitchRes.status === 200 && /^HS\.\d{5}$/.test(roleSwitchRes.json?.maDinhDanh || ''),
      `admin=${adminCode}, gv01=${gv01Code}, switched=${roleSwitchRes.json?.maDinhDanh}`
    );

    // -------------------------------------------------------------------------
    // YC 4: Đóng/Mở Dự án 1 cập nhật đúng trên mục 1 - Lập trình Arduino cơ bản
    // -------------------------------------------------------------------------
    const proj1Res = await pool.request().query(`SELECT MaDuAn, TrangThai, MaLoTrinh FROM DuAnBaiTap WHERE MaDuAn = 1`);
    originalProj1Status = proj1Res.recordset[0]?.TrangThai || 'Đang mở';

    await httpCall(port, 'PATCH', '/api/projects/1/status', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') },
      body: { trangThai: 'Đã đóng' }
    });
    const loTrinhWhenClosed = await httpCall(port, 'GET', '/api/lotrinh', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
    });
    const stage1Closed = (loTrinhWhenClosed.json?.lotrinhList || []).find(lt => Number(lt.MaLoTrinh) === 4 || String(lt.TenLoTrinh).includes('Arduino cơ bản'));
    const hasProj1WhenClosed = (stage1Closed?.duAnList || []).some(p => Number(p.MaDuAn) === 1);

    await httpCall(port, 'PATCH', '/api/projects/1/status', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') },
      body: { trangThai: 'Đang mở' }
    });
    const loTrinhWhenOpen = await httpCall(port, 'GET', '/api/lotrinh', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
    });
    const stage1Open = (loTrinhWhenOpen.json?.lotrinhList || []).find(lt => Number(lt.MaLoTrinh) === 4 || String(lt.TenLoTrinh).includes('Arduino cơ bản'));
    const hasProj1WhenOpen = (stage1Open?.duAnList || []).some(p => Number(p.MaDuAn) === 1);

    assertTest(
      'YC-04',
      'Giáo viên đóng Dự án 1 thì ẩn khỏi mục 1 - Lập trình Arduino cơ bản; mở lại thì hiện lại',
      !hasProj1WhenClosed && hasProj1WhenOpen,
      `whenClosed=${hasProj1WhenClosed}, whenOpen=${hasProj1WhenOpen}`
    );

    // -------------------------------------------------------------------------
    // YC 5: Bảng vinh danh & Diễn đàn sắp xếp giảm dần lượt thích + Like đổi màu đỏ (+1)
    // -------------------------------------------------------------------------
    const fameRes = await httpCall(port, 'GET', '/api/community/wall-of-fame', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
    });
    const fameList = fameRes.json?.wallOfFame || [];
    const fameSortedDesc = fameList.every((item, i, arr) => i === 0 || Number(arr[i - 1].SoLuotBinhChon || 0) >= Number(item.SoLuotBinhChon || 0));

    const forumRes = await httpCall(port, 'GET', '/api/community/posts', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
    });
    const postsList = forumRes.json?.posts || [];
    const postsSortedDesc = postsList.every((item, i, arr) => i === 0 || Number(arr[i - 1].LuotThich || 0) >= Number(item.LuotThich || 0));

    // Tìm 1 bài của tác giả khác với Trần Minh Nhật (MaNguoiDung = 3) để vote rồi unvote lại
    voterUserId = 3; // Trần Minh Nhật
    const otherPost = postsList.find(p => Number(p.MaNguoiDung || p.MaTacGia) !== voterUserId && !p.LaTacGia);
    let voteToggleOk = false;
    if (otherPost) {
      votedPostId = otherPost.MaNoiDung || otherPost.MaThaoLuan;
      const beforeLikes = Number(otherPost.LuotThich || 0);
      const r1 = await httpCall(port, 'POST', `/api/community/posts/${votedPostId}/vote`, {
        jar: sharedJar,
        headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
      });
      const r2 = await httpCall(port, 'POST', `/api/community/posts/${votedPostId}/vote`, {
        jar: sharedJar,
        headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
      });
      if (r1.json?.success && r2.json?.success && r1.json.voted !== r2.json.voted) {
        voteToggleOk = true;
      }
      // Restore initial state if needed
      if (Boolean(otherPost.DaBinhChon) !== Boolean(r2.json?.voted)) {
        await httpCall(port, 'POST', `/api/community/posts/${votedPostId}/vote`, {
          jar: sharedJar,
          headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
        });
      }
      void beforeLikes;
    }

    assertTest(
      'YC-05',
      'Bảng vinh danh & Diễn đàn sắp xếp giảm dần theo lượt thích và hỗ trợ Like/Bỏ thích (+1/-1) đổi màu đỏ',
      fameSortedDesc && postsSortedDesc && voteToggleOk &&
      reloadStudentHtml.text.includes('likeWallOfFameItem') && reloadStudentHtml.text.includes('#DC2626'),
      `fameSorted=${fameSortedDesc}, postsSorted=${postsSortedDesc}, voteToggle=${voteToggleOk}`
    );

    // -------------------------------------------------------------------------
    // YC 6: Nút "Nộp lại code" trong Khoang máy chấm Student
    // -------------------------------------------------------------------------
    assertTest(
      'YC-06',
      'Khoang máy chấm (#view-judge) có nút "Nộp lại code" điều hướng lại #view-submission khi bài chưa đạt',
      reloadStudentHtml.text.includes('id="btnResubmitCode"') &&
      reloadStudentHtml.text.includes('resubmitFailedCode()') &&
      reloadStudentHtml.text.includes('Nộp lại code')
    );

    // -------------------------------------------------------------------------
    // YC 7: GV nhấn "Cho phép thi lại" mở khóa học sinh bị DF-06 -> Học sinh vào thi lại được
    // -------------------------------------------------------------------------
    const examRowRes = await pool.request().query(`SELECT TOP 1 MaBaiThi FROM BaiThi WHERE TrangThai = N'Đang mở' ORDER BY MaBaiThi DESC`);
    let targetExamId = examRowRes.recordset[0]?.MaBaiThi;
    if (targetExamId) {
      const insLocked = await pool.request()
        .input('uid', sql.Int, createdUserIds[0]) // student just created via OTP
        .input('examId', sql.Int, targetExamId)
        .query(`
          INSERT INTO BaiNop (MaNguoiDung, MaDuAn, MaBaiThi, MaNguon, VideoVanHanh, SoLanChuyenTabHS, TrangThai)
          OUTPUT INSERTED.MaBaiNop
          VALUES (@uid, NULL, @examId, 'locked_test.py', NULL, 4, N'Đã khóa (DF-06)')
        `);
      createdExamSubId = insLocked.recordset[0].MaBaiNop;

      const reopenRes = await httpCall(port, 'POST', `/api/exam/teacher/submissions/${createdExamSubId}/reopen`, {
        jar: sharedJar,
        headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
      });

      const subAfter = await pool.request()
        .input('id', sql.Int, createdExamSubId)
        .query(`SELECT SoLanChuyenTabHS, TrangThai FROM BaiNop WHERE MaBaiNop = @id`);

      // Login as newly created student on a separate jar and verify can enter exam
      const stuRetakeJar = createCookieJar();
      await httpCall(port, 'POST', '/api/auth/login', {
        jar: stuRetakeJar,
        body: { email: testStudentEmail, password: '123456' }
      });
      const stuStartRes = await httpCall(port, 'POST', '/api/exam/start', {
        jar: stuRetakeJar,
        body: { maBaiThi: targetExamId }
      });

      assertTest(
        'YC-07',
        'Giáo viên cho phép thi lại mở khóa DF-06 và học sinh vào thi lại được (isLocked=false)',
        reopenRes.status === 200 && reopenRes.json?.success &&
        subAfter.recordset[0]?.SoLanChuyenTabHS === 0 &&
        stuStartRes.status === 200 && stuStartRes.json?.isLocked === false &&
        reloadTeacherHtml.text.includes('Cho phép thi lại'),
        `reopen=${reopenRes.status}, isLocked=${stuStartRes.json?.isLocked}`
      );
    } else {
      assertTest('YC-07', 'Giáo viên cho phép thi lại DF-06', false, 'Không tìm thấy kỳ thi Đang mở');
    }

    // -------------------------------------------------------------------------
    // YC 8: GV bấm "Hồ sơ ↗" mở đúng hồ sơ học sinh đó & ẩn Đổi mật khẩu; Hồ sơ GV hiện "Thẻ giáo viên: Đã xác thực" & "Mã giáo viên"
    // -------------------------------------------------------------------------
    const viewStudentProfile = await httpCall(port, 'GET', '/profile/4?role=Gi%C3%A1o%20vi%C3%AAn', {
      jar: sharedJar
    });
    const viewTeacherProfile = await httpCall(port, 'GET', '/profile?role=Gi%C3%A1o%20vi%C3%AAn', {
      jar: sharedJar
    });
    assertTest(
      'YC-08',
      'GV xem hồ sơ học sinh đúng người và ẩn mục Đổi mật khẩu; Hồ sơ GV hiển thị "Thẻ giáo viên" và "Mã giáo viên"',
      viewStudentProfile.status === 200 &&
      viewStudentProfile.text.includes('Phạm Kỳ Hải') &&
      !viewStudentProfile.text.includes('Đổi Mật Khẩu Bảo Mật') &&
      viewTeacherProfile.status === 200 &&
      viewTeacherProfile.text.includes('Thẻ giáo viên:') &&
      viewTeacherProfile.text.includes('Mã giáo viên:') &&
      viewTeacherProfile.text.includes('GV.01') &&
      reloadTeacherHtml.text.includes('/profile/${s.MaNguoiDung}?role=Gi%C3%A1o%20vi%C3%AAn'),
      `stuStatus=${viewStudentProfile.status}, gvStatus=${viewTeacherProfile.status}`
    );

    // -------------------------------------------------------------------------
    // YC 12: Kiểm tra ràng buộc có ảnh thẻ khi duyệt, nút Chờ duyệt thẻ -> Modal kiểm tra, banner nhắc HS tải thẻ
    // -------------------------------------------------------------------------
    const stuCardJar = createCookieJar();
    await httpCall(port, 'POST', '/api/auth/login', {
      jar: stuCardJar,
      body: { email: testStudentEmail, password: '123456' }
    });
    const stuIdForCard = createdUserIds[0];

    // Xóa tạm ảnh thẻ để test trường hợp học sinh chưa có file ảnh thẻ
    await pool.request().input('uid', sql.Int, stuIdForCard).query("UPDATE NguoiDung SET AnhTheHocSinh = NULL, TrangThaiXacThucThe = N'Chờ duyệt thẻ' WHERE MaNguoiDung = @uid");

    const approveMissingCardRes = await httpCall(port, 'POST', `/api/teacher/approve-student/${stuIdForCard}`, {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
    });
    const reqUploadCardRes = await httpCall(port, 'POST', `/api/teacher/reject-student-card/${stuIdForCard}`, {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
    });
    const studentDashboardAlertHtml = await httpCall(port, 'GET', '/student', {
      jar: stuCardJar
    });

    const ownProfileHtml = await httpCall(port, 'GET', '/profile?role=H%E1%BB%8Dc%20sinh', {
      jar: stuCardJar
    });
    const cardPng = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D]);
    const cardMp = buildMultipartFormData('cardFile', 'student_id_card_v41.png', 'image/png', cardPng);
    const upCardProfileRes = await httpCall(port, 'POST', '/api/auth/profile/student-card', {
      jar: stuCardJar,
      headers: {
        'Content-Type': cardMp.contentType,
        'x-tab-role': encodeURIComponent('Học sinh')
      },
      body: cardMp.buffer
    });
    if (upCardProfileRes.json?.cardUrl) {
      createdFiles.push(path.resolve(__dirname, '../../public/uploads/cards', path.basename(upCardProfileRes.json.cardUrl)));
    }

    const rosterAfterUpload = await httpCall(port, 'GET', '/api/teacher/class-roster?lop=10%2F1', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
    });
    const stuInRoster = (rosterAfterUpload.json?.students || []).find(s => Number(s.MaNguoiDung) === Number(stuIdForCard));
    const teacherInspectProfile = await httpCall(port, 'GET', `/profile/${stuIdForCard}?role=Gi%C3%A1o%20vi%C3%AAn`, {
      jar: sharedJar
    });

    const approveCardRes = await httpCall(port, 'POST', `/api/teacher/approve-student/${stuIdForCard}`, {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
    });
    const dbAfterApprove = await pool.request()
      .input('uid', sql.Int, stuIdForCard)
      .query('SELECT AnhTheHocSinh, TrangThaiXacThucThe FROM NguoiDung WHERE MaNguoiDung = @uid');

    assertTest(
      'YC-12',
      'Chặn duyệt khi thiếu ảnh thẻ -> GV yêu cầu tải thẻ -> HS thấy thông báo & upload -> GV kiểm tra xác thực thành công',
      approveMissingCardRes.status === 400 && approveMissingCardRes.json?.missingCard === true &&
      reqUploadCardRes.status === 200 && reqUploadCardRes.json?.trangThaiXacThucThe === 'Yêu cầu cung cấp ảnh thẻ' &&
      studentDashboardAlertHtml.status === 200 && studentDashboardAlertHtml.text.includes('studentCardRequestBanner') &&
      ownProfileHtml.status === 200 && ownProfileHtml.text.includes('btnPickStudentCardFile') &&
      upCardProfileRes.status === 200 && upCardProfileRes.json?.trangThaiXacThucThe === 'Chờ duyệt thẻ' &&
      Boolean(stuInRoster && stuInRoster.AnhTheHocSinh === upCardProfileRes.json.cardUrl) &&
      teacherInspectProfile.status === 200 &&
      teacherInspectProfile.text.includes(upCardProfileRes.json.cardUrl) &&
      teacherInspectProfile.text.includes('btnApproveStudentCard') &&
      reloadTeacherHtml.text.includes('openStudentCardModal(${s.MaNguoiDung})') &&
      approveCardRes.status === 200 &&
      dbAfterApprove.recordset[0]?.TrangThaiXacThucThe === 'Đã xác thực (GVCN duyệt)',
      `missing=${approveMissingCardRes.status}, req=${reqUploadCardRes.status}, up=${upCardProfileRes.status}, approve=${approveCardRes.status}`
    );

    // -------------------------------------------------------------------------
    // YC 13: Luồng mở khóa thử thách nâng cao (DF-02) & Theo dõi tiến độ từng học sinh (KTĐG.01)
    // -------------------------------------------------------------------------
    const initialProjRes = await httpCall(port, 'GET', '/api/projects', {
      jar: stuCardJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
    });
    const initP1 = (initialProjRes.json?.projects || []).find(p => Number(p.MaDuAn) === 1);
    const initP2 = (initialProjRes.json?.projects || []).find(p => Number(p.MaDuAn) === 2);
    const initP4 = (initialProjRes.json?.projects || []).find(p => Number(p.MaDuAn) === 4);

    // Học sinh mới thử nộp thẳng Dự án #2 khi chưa đạt #1 -> bị chặn HTTP 403 (DF-02)
    const lockedSubmitRes = await httpCall(port, 'POST', '/api/submissions', {
      jar: stuCardJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') },
      body: {
        maDuAn: 2,
        codeDirect: 'print("17.24")',
        filename: 'locked_try.py',
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
      }
    });

    // Tạo bài nộp Dự án #1 và Giáo viên chốt điểm Đạt -> Tự động mở khóa #2, vẫn khóa #4 (Trung bình)
    const insSub1 = await pool.request()
      .input('uid', sql.Int, stuIdForCard)
      .query(`
        INSERT INTO BaiNop (MaNguoiDung, MaDuAn, MaNguon, VideoVanHanh, TrangThai)
        OUTPUT INSERTED.MaBaiNop
        VALUES (@uid, 1, 'uploads/submissions/df02_test.py', 'https://youtu.be/dQw4w9WgXcQ', N'Chờ duyệt Video')
      `);
    const sub1Id = insSub1.recordset[0].MaBaiNop;
    await pool.request()
      .input('subId', sql.Int, sub1Id)
      .query(`
        INSERT INTO KetQuaDiem (MaBaiNop, DiemCode, KetQuaCode)
        VALUES (@subId, 10.0, N'Đạt')
      `);

    const gradeRes = await httpCall(port, 'POST', '/api/teacher/grade', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') },
      body: { maBaiNop: sub1Id, ketQuaVideo: 'Đạt', tongDiem: 9.5, nhanXet: 'Hoàn thành xuất sắc DF-02!' }
    });

    const afterPassP1Res = await httpCall(port, 'GET', '/api/projects', {
      jar: stuCardJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
    });
    const afterP2 = (afterPassP1Res.json?.projects || []).find(p => Number(p.MaDuAn) === 2);
    const afterP4 = (afterPassP1Res.json?.projects || []).find(p => Number(p.MaDuAn) === 4);

    // Giáo viên gọi API theo dõi tiến độ chi tiết của đúng học sinh này + mở hồ sơ học sinh
    const teacherStuProgRes = await httpCall(port, 'GET', `/api/teacher/students/${stuIdForCard}/progress`, {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
    });
    const progSummary = teacherStuProgRes.json?.summary || {};
    const progItems = teacherStuProgRes.json?.projectProgress || [];
    const progP1 = progItems.find(p => Number(p.MaDuAn) === 1);
    const progP2 = progItems.find(p => Number(p.MaDuAn) === 2);
    const progP4 = progItems.find(p => Number(p.MaDuAn) === 4);

    const profileProgHtml = await httpCall(port, 'GET', `/profile/${stuIdForCard}?role=Gi%C3%A1o%20vi%C3%AAn`, {
      jar: sharedJar
    });

    assertTest(
      'YC-13',
      'Mở khóa thử thách tăng dần DF-02 (#1->#2->#4->#5->#3) & Theo dõi tiến độ từng học sinh (KTĐG.01)',
      initP1?.isUnlocked === true && initP2?.isUnlocked === false && initP4?.isUnlocked === false &&
      lockedSubmitRes.status === 403 &&
      gradeRes.status === 200 && gradeRes.json?.df02_unlocked === true &&
      (gradeRes.json?.unlockedProjects || []).some(p => Number(p.maDuAn) === 2) &&
      afterP2?.isUnlocked === true && afterP4?.isUnlocked === false &&
      teacherStuProgRes.status === 200 && progSummary.soDuAnDat === 1 && progSummary.soDuAnDaMoKhoa === 2 &&
      progP1?.statusLabel === 'Hoàn thành' && progP2?.statusLabel === 'Đã mở khóa — Sẵn sàng' && progP4?.isUnlocked === false &&
      reloadStudentHtml.text.includes('df02ProgressionStepper') &&
      reloadTeacherHtml.text.includes('openStudentProgressModal') &&
      profileProgHtml.status === 200 && profileProgHtml.text.includes('studentProfileProgressSection'),
      `lockedSubmit=${lockedSubmitRes.status}, unlockedP2=${afterP2?.isUnlocked}, unlockedP4=${afterP4?.isUnlocked}, prog=${progSummary.soDuAnDat}/${progSummary.tongSoDuAn}`
    );

    // -------------------------------------------------------------------------
    // YC 14: Luồng tự động nhắc nhở học sinh quá 7 ngày chưa làm bài
    // -------------------------------------------------------------------------
    const maxHotroRes = await pool.request().query('SELECT ISNULL(MAX(MaHoTro), 0) AS MaxId FROM HoTroThongBao');
    maxHoTroBeforeY14 = maxHotroRes.recordset[0]?.MaxId || 0;

    // Lùi thời gian hoạt động của học sinh test về 10 ngày trước để kiểm tra ngưỡng > 7 ngày
    await pool.request()
      .input('uid', sql.Int, stuIdForCard)
      .query('UPDATE KetQuaDiem SET NgayChotDiem = DATEADD(DAY, -10, GETDATE()) WHERE MaBaiNop IN (SELECT MaBaiNop FROM BaiNop WHERE MaNguoiDung = @uid)');
    await pool.request()
      .input('uid', sql.Int, stuIdForCard)
      .query('UPDATE BaiNop SET ThoiGianNop = DATEADD(DAY, -10, GETDATE()) WHERE MaNguoiDung = @uid');

    const sweepFirstRes = await httpCall(port, 'POST', '/api/teacher/reminders/run', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') },
      body: { stuckDays: 7, lop: '10/1' }
    });
    const sweepRepeatRes = await httpCall(port, 'POST', '/api/teacher/reminders/run', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') },
      body: { stuckDays: 7, lop: '10/1' }
    });

    const stuRemListRes = await httpCall(port, 'GET', '/api/support/my-reminders', {
      jar: stuCardJar,
      headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
    });
    const myRem = (stuRemListRes.json?.reminders || []).find(r => Number(r.MaNguoiDung) === Number(stuIdForCard));

    const teacherHistRes = await httpCall(port, 'GET', '/api/teacher/reminders/history', {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
    });

    let dismissOk = false;
    if (myRem) {
      const disRes = await httpCall(port, 'POST', `/api/support/my-reminders/${myRem.MaHoTro}/dismiss`, {
        jar: stuCardJar,
        headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
      });
      const afterDisRes = await httpCall(port, 'GET', '/api/support/my-reminders', {
        jar: stuCardJar,
        headers: { 'x-tab-role': encodeURIComponent('Học sinh') }
      });
      dismissOk = disRes.status === 200 && !(afterDisRes.json?.reminders || []).some(r => r.MaHoTro === myRem.MaHoTro);
    }

    // Kiểm tra gửi nhắc nhở thủ công 1 học sinh + tự động đóng nhắc nhở khi học sinh nộp bài
    const manualSendRes = await httpCall(port, 'POST', `/api/teacher/reminders/send/${stuIdForCard}`, {
      jar: sharedJar,
      headers: { 'x-tab-role': encodeURIComponent('Giáo viên') }
    });
    const resolvedCount = await resolveStudentRemindersOnSubmission(pool, stuIdForCard);

    assertTest(
      'YC-14',
      'Luồng tự động nhắc nhở HS quá 7 ngày chưa làm bài (chống spam 24h, lịch sử GV, banner HS, tự đóng khi nộp bài)',
      sweepFirstRes.status === 200 && sweepFirstRes.json?.sentCount >= 1 &&
      (sweepFirstRes.json?.remindedStudents || []).some(s => Number(s.MaNguoiDung) === Number(stuIdForCard)) &&
      sweepRepeatRes.status === 200 && sweepRepeatRes.json?.skippedCount >= 1 &&
      Boolean(myRem) &&
      teacherHistRes.status === 200 && (teacherHistRes.json?.reminders || []).some(r => Number(r.MaNguoiDung) === Number(stuIdForCard)) &&
      dismissOk &&
      manualSendRes.status === 200 && resolvedCount >= 1 &&
      reloadStudentHtml.text.includes('loadMyAutoReminders') &&
      reloadTeacherHtml.text.includes('runAutoInactiveReminders'),
      `sent=${sweepFirstRes.json?.sentCount}, skipped=${sweepRepeatRes.json?.skippedCount}, dismiss=${dismissOk}, resolved=${resolvedCount}`
    );

  } finally {
    // Cleanup DB test records & files
    try {
      if (maxHoTroBeforeY14 !== null) {
        await pool.request()
          .input('maxId', sql.Int, maxHoTroBeforeY14)
          .query(`DELETE FROM HoTroThongBao WHERE MaHoTro > @maxId AND LoaiThongTin = N'Nhắc nhở tự động'`);
      }
      if (originalProj1Status) {
        await pool.request()
          .input('st', sql.NVarChar, originalProj1Status)
          .query(`UPDATE DuAnBaiTap SET TrangThai = @st WHERE MaDuAn = 1`);
      }
      if (createdExamSubId) {
        await pool.request().input('id', sql.Int, createdExamSubId).query(`DELETE FROM KetQuaDiem WHERE MaBaiNop = @id`);
        await pool.request().input('id', sql.Int, createdExamSubId).query(`DELETE FROM BaiNop WHERE MaBaiNop = @id`);
      }
      for (const uid of createdUserIds) {
        await pool.request().input('uid', sql.Int, uid).query(`DELETE FROM HoTroThongBao WHERE MaNguoiDung = @uid`);
        await pool.request().input('uid', sql.Int, uid).query(`DELETE FROM KetQuaDiem WHERE MaBaiNop IN (SELECT MaBaiNop FROM BaiNop WHERE MaNguoiDung = @uid)`);
        await pool.request().input('uid', sql.Int, uid).query(`DELETE FROM BaiNop WHERE MaNguoiDung = @uid`);
        await pool.request().input('uid', sql.Int, uid).query(`DELETE FROM NguoiDung WHERE MaNguoiDung = @uid`);
      }
    } catch (cleanErr) {
      console.error('Lỗi cleanup DB:', cleanErr.message);
    }

    for (const fPath of createdFiles) {
      try {
        if (fs.existsSync(fPath)) fs.unlinkSync(fPath);
      } catch (_) {}
    }

    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`\n${C.bold}Tổng kết: ${passed}/${total} PASSED, ${failed} FAILED${C.reset}`);
  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
