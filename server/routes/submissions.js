const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const axios = require('axios');
const { getPool, sql } = require('../config/db');
const { isLoggedIn, requireRole, isTeacherOrAdmin } = require('../middleware/authMiddleware');
const { runInactiveStudentReminderSweep, resolveStudentRemindersOnSubmission } = require('../utils/inactiveReminder');

// Cấu hình thư mục lưu file nộp bài
const uploadDir = path.join(__dirname, '../uploads/submissions');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'sub-' + uniqueSuffix + ext);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.ino', '.cpp', '.py'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ chấp nhận các tệp mã nguồn (.ino, .cpp, .py)'));
    }
  }
});

// Helper lấy MaNguoiDung từ activeUser (theo tab), session hoặc request body/headers
function getStudentId(req) {
  if (req.activeUser && req.activeUser.MaNguoiDung) {
    return req.activeUser.MaNguoiDung;
  }
  if (req.session && req.session.user) {
    return req.session.user.MaNguoiDung;
  }
  return req.body.maNguoiDung || req.headers['x-user-id'] || null;
}

function getTeacherId(req) {
  if (req.activeUser && (req.activeUser.VaiTro === 'Giáo viên' || req.activeUser.VaiTro === 'Admin')) {
    return req.activeUser.MaNguoiDung;
  }
  if (req.session && req.session.user && req.session.user.VaiTro === 'Giáo viên') {
    return req.session.user.MaNguoiDung;
  }
  return req.body.maGiaoVien || req.headers['x-teacher-id'] || 2; // TS. Đặng Hùng Vĩ
}

// =========================================================================
// 1. GET /api/projects - Lấy danh sách dự án & kiểm tra khóa/mở khóa (DF-02)
// =========================================================================
router.get('/projects', isLoggedIn, async (req, res) => {
  try {
    const pool = getPool();
    const studentId = getStudentId(req) || 3; // Mặc định học sinh Trần Minh Nhật

    const result = await pool.request()
      .input('studentId', sql.Int, studentId)
      .query(`
        SELECT 
          da.MaDuAn, da.TenDuAn, da.YeuCauDuAn, da.NgayGiao, da.HanNop, da.CapDo, 
          da.TrangThai, da.MaDuAnTienQuyet,
          tq.TenDuAn AS TenDuAnTienQuyet,
          lt.TenLoTrinh,
          -- Kiểm tra bài nộp của học sinh đối với dự án này
          (
            SELECT TOP 1 bn.TrangThai 
            FROM BaiNop bn 
            WHERE bn.MaDuAn = da.MaDuAn AND bn.MaNguoiDung = @studentId 
            ORDER BY bn.MaBaiNop DESC
          ) AS TrangThaiBaiNopHienTai,
          (
            SELECT TOP 1 ISNULL(kq.TongDiem, kq.DiemCode) 
            FROM BaiNop bn 
            JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop 
            WHERE bn.MaDuAn = da.MaDuAn AND bn.MaNguoiDung = @studentId 
            ORDER BY ISNULL(kq.TongDiem, kq.DiemCode) DESC, bn.MaBaiNop DESC
          ) AS DiemHienTai
        FROM DuAnBaiTap da
        LEFT JOIN DuAnBaiTap tq ON da.MaDuAnTienQuyet = tq.MaDuAn
        LEFT JOIN KhoaHocLoTrinh lt ON da.MaLoTrinh = lt.MaLoTrinh
        ORDER BY da.TenDuAn ASC
      `);

    // Tính toán trạng thái Khóa / Mở khóa cho từng dự án dựa trên MaDuAnTienQuyet (DF-02)
    const projects = [];
    for (const project of result.recordset) {
      let isUnlocked = true;
      let unlockReason = 'Dự án cơ bản';

      if (project.MaDuAnTienQuyet) {
        // Kiểm tra xem học sinh đã có bài nộp đạt cho dự án tiên quyết chưa (DF-02)
        const checkPrereq = await pool.request()
          .input('prereqId', sql.Int, project.MaDuAnTienQuyet)
          .input('studentId', sql.Int, studentId)
          .query(`
            SELECT TOP 1 bn.MaBaiNop, bn.TrangThai, kq.KetQuaVideo, kq.KetQuaCode, kq.TongDiem, kq.DiemCode
            FROM BaiNop bn
            JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
            WHERE bn.MaDuAn = @prereqId AND bn.MaNguoiDung = @studentId
              AND (
                -- 1. Đã chốt điểm: Điểm tổng >= 5 hoặc Video đạt
                (bn.TrangThai = N'Đã chốt điểm' AND (kq.TongDiem >= 5.0 OR kq.KetQuaVideo = N'Đạt'))
                -- 2. Đang chờ duyệt video nhưng máy chấm tự động chấm Code đã Đạt (DF-01, DF-02)
                OR (bn.TrangThai = N'Chờ duyệt Video' AND (kq.KetQuaCode = N'Đạt' OR kq.DiemCode >= 5.0))
              )
            ORDER BY ISNULL(kq.TongDiem, kq.DiemCode) DESC, bn.MaBaiNop DESC
          `);

        if (checkPrereq.recordset.length === 0) {
          isUnlocked = false;
          unlockReason = `Yêu cầu hoàn thành đạt bài '${project.TenDuAnTienQuyet}' (DF-02)`;
        } else {
          isUnlocked = true;
          unlockReason = `Đã mở khóa tự động nhờ hoàn thành '${project.TenDuAnTienQuyet}' (DF-02)`;
        }
      }

      projects.push({
        ...project,
        isUnlocked,
        unlockReason
      });
    }

    return res.json({ success: true, projects });
  } catch (err) {
    console.error('Lỗi lấy danh sách dự án:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy dự án' });
  }
});

// =========================================================================
// 1.1. GET /api/projects/:id - Lấy chi tiết 1 dự án, TestCases và bài nộp học sinh
// =========================================================================
router.get('/projects/:id', isLoggedIn, async (req, res) => {
  try {
    const projectId = parseInt(req.params.id);
    if (!projectId || isNaN(projectId)) {
      return res.status(400).json({ success: false, message: 'Mã dự án không hợp lệ' });
    }

    const pool = getPool();
    const studentId = getStudentId(req) || 3;

    // 1. Thông tin dự án và lộ trình
    const projRes = await pool.request()
      .input('id', sql.Int, projectId)
      .query(`
        SELECT 
          da.MaDuAn, da.TenDuAn, da.YeuCauDuAn, da.NgayGiao, da.HanNop, da.CapDo, 
          da.TrangThai, da.MaDuAnTienQuyet, da.MaLoTrinh,
          tq.TenDuAn AS TenDuAnTienQuyet,
          lt.TenLoTrinh, lt.ThuTuHoc, lt.ChuDe
        FROM DuAnBaiTap da
        LEFT JOIN DuAnBaiTap tq ON da.MaDuAnTienQuyet = tq.MaDuAn
        LEFT JOIN KhoaHocLoTrinh lt ON da.MaLoTrinh = lt.MaLoTrinh
        WHERE da.MaDuAn = @id
      `);

    if (projRes.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy dự án' });
    }

    const project = projRes.recordset[0];

    // 2. Kiểm tra mở khóa DF-02
    let isUnlocked = true;
    let unlockReason = 'Dự án cơ bản';
    if (project.MaDuAnTienQuyet) {
      const checkPrereq = await pool.request()
        .input('prereqId', sql.Int, project.MaDuAnTienQuyet)
        .input('studentId', sql.Int, studentId)
        .query(`
          SELECT TOP 1 bn.MaBaiNop, bn.TrangThai, kq.KetQuaVideo, kq.KetQuaCode, kq.TongDiem, kq.DiemCode
          FROM BaiNop bn
          JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
          WHERE bn.MaDuAn = @prereqId AND bn.MaNguoiDung = @studentId
            AND (
              -- 1. Đã chốt điểm: Điểm tổng >= 5 hoặc Video đạt
              (bn.TrangThai = N'Đã chốt điểm' AND (kq.TongDiem >= 5.0 OR kq.KetQuaVideo = N'Đạt'))
              -- 2. Hoặc đang chờ duyệt video nhưng máy chấm tự động chấm Code đã Đạt (DF-01, DF-02)
              OR (bn.TrangThai = N'Chờ duyệt Video' AND (kq.KetQuaCode = N'Đạt' OR kq.DiemCode >= 5.0))
            )
          ORDER BY ISNULL(kq.TongDiem, kq.DiemCode) DESC, bn.MaBaiNop DESC
        `);

      if (checkPrereq.recordset.length === 0) {
        isUnlocked = false;
        unlockReason = `Yêu cầu hoàn thành đạt bài '${project.TenDuAnTienQuyet}' (DF-02)`;
      } else {
        isUnlocked = true;
        unlockReason = `Đã mở khóa tự động nhờ hoàn thành '${project.TenDuAnTienQuyet}' (DF-02)`;
      }
    }

    // 3. Danh sách TestCases
    const tcRes = await pool.request()
      .input('id', sql.Int, projectId)
      .query(`
        SELECT MaTestCase, DuLieuDauVao, KetQuaDauRa, TrongSoDiem, GoiYSuaLoi
        FROM TestCase
        WHERE MaDuAn = @id
        ORDER BY MaTestCase ASC
      `);

    // 4. Bài nộp gần nhất của học sinh cho dự án này
    const subRes = await pool.request()
      .input('id', sql.Int, projectId)
      .input('studentId', sql.Int, studentId)
      .query(`
        SELECT TOP 1 
          bn.MaBaiNop, bn.MaNguon, bn.VideoVanHanh, bn.TrangThai, bn.ThoiGianNop,
          kq.TongDiem, kq.DiemCode, kq.KetQuaCode, kq.KetQuaVideo, kq.NhanXet, kq.NgayChotDiem
        FROM BaiNop bn
        LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
        WHERE bn.MaDuAn = @id AND bn.MaNguoiDung = @studentId
        ORDER BY bn.MaBaiNop DESC
      `);

    // 5. Học liệu gợi ý liên quan TRỰC TIẾP tới dự án này (có fallback an toàn nếu DB chưa migrate 3 cột MaDuAn/VideoUrl/CodeMau)
    let materials = [];
    if (projectId) {
      const colCheck = await pool.request().query(`
        SELECT
          COL_LENGTH('HocLieu', 'MaDuAn') AS hasMaDuAn,
          COL_LENGTH('HocLieu', 'VideoUrl') AS hasVideoUrl,
          COL_LENGTH('HocLieu', 'CodeMau') AS hasCodeMau
      `);
      const c = colCheck.recordset[0] || {};
      const hasExtendedCols = Boolean(c.hasMaDuAn && c.hasVideoUrl && c.hasCodeMau);

      if (hasExtendedCols) {
        try {
          const matRes = await pool.request()
            .input('maDuAn', sql.Int, projectId)
            .input('maLoTrinh', sql.Int, project.MaLoTrinh)
            .query(`
              SELECT MaHocLieu, MaDuAn, TenHocLieu, LoaiHocLieu, NoiDung, DuongDanTep, VideoUrl, CodeMau
              FROM HocLieu
              WHERE (MaDuAn = @maDuAn OR (MaDuAn IS NULL AND MaLoTrinh = @maLoTrinh))
                AND (TrangThai LIKE N'%xuất bản%' OR TrangThai = N'Xuất bản')
              ORDER BY (CASE WHEN MaDuAn = @maDuAn THEN 0 ELSE 1 END), MaHocLieu ASC
            `);
          const specificMats = matRes.recordset.filter(m => m.MaDuAn === projectId);
          materials = specificMats.length > 0 ? specificMats : matRes.recordset.slice(0, 3);
        } catch (extErr) {
          console.warn('Fallback truy vấn HocLieu cơ bản:', extErr.message);
          const fallbackRes = await pool.request()
            .input('maLoTrinh', sql.Int, project.MaLoTrinh)
            .query(`
              SELECT MaHocLieu, TenHocLieu, LoaiHocLieu, NoiDung, DuongDanTep
              FROM HocLieu
              WHERE MaLoTrinh = @maLoTrinh
                AND (TrangThai LIKE N'%xuất bản%' OR TrangThai = N'Xuất bản')
              ORDER BY MaHocLieu ASC
            `);
          materials = fallbackRes.recordset.slice(0, 3);
        }
      } else {
        const fallbackRes = await pool.request()
          .input('maLoTrinh', sql.Int, project.MaLoTrinh)
          .query(`
            SELECT MaHocLieu, TenHocLieu, LoaiHocLieu, NoiDung, DuongDanTep
            FROM HocLieu
            WHERE MaLoTrinh = @maLoTrinh
              AND (TrangThai LIKE N'%xuất bản%' OR TrangThai = N'Xuất bản')
            ORDER BY MaHocLieu ASC
          `);
        materials = fallbackRes.recordset.slice(0, 3);
      }
    }

    return res.json({
      success: true,
      project: {
        ...project,
        isUnlocked,
        unlockReason,
        testCases: tcRes.recordset,
        latestSubmission: subRes.recordset[0] || null,
        materials
      }
    });

  } catch (err) {
    console.error('Lỗi lấy chi tiết dự án:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy chi tiết dự án' });
  }
});

// =========================================================================
// 2. POST /api/submissions - Học sinh nộp bài đa phương tiện (XLBN.01, DF-01, DF-04)
// =========================================================================
router.post('/submissions', requireRole('Học sinh'), upload.single('codeFile'), async (req, res) => {
  const pool = getPool();
  try {
    const maDuAn = parseInt(req.body.maDuAn);
    const videoUrl = (req.body.videoUrl || req.body.VideoVanHanh || req.body.videoVanHanh || '').trim();
    const maNguoiDung = parseInt(getStudentId(req));

    // Tiếp nhận mã nguồn: Hỗ trợ cả tải lên File VÀ nhập/dán code trực tiếp trên trình soạn thảo web
    let fileContent = '';
    let originalName = 'solution.py';
    let relativeFilePath = '';
    let savedFilePath = '';

    if (req.file) {
      savedFilePath = req.file.path;
      originalName = req.file.originalname;
      relativeFilePath = 'uploads/submissions/' + req.file.filename;
      fileContent = fs.readFileSync(savedFilePath, 'utf8');
    } else if (req.body.code || req.body.codeDirect) {
      fileContent = (req.body.code || req.body.codeDirect || '').trim();
      originalName = req.body.filename || req.body.fileName || `solution_${maDuAn || 1}.py`;
      const ext = path.extname(originalName) || '.py';
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      const generatedName = 'sub-' + uniqueSuffix + ext;
      savedFilePath = path.join(uploadDir, generatedName);
      relativeFilePath = 'uploads/submissions/' + generatedName;
      fs.writeFileSync(savedFilePath, fileContent, 'utf8');
    }

    // RÀNG BUỘC NGHIỆP VỤ XLBN.01: Bắt buộc cả Mã nguồn VÀ Link Video
    if (!fileContent || !videoUrl) {
      if (savedFilePath && fs.existsSync(savedFilePath) && !req.file) {
        try { fs.unlinkSync(savedFilePath); } catch (e) {}
      }
      return res.status(400).json({
        success: false,
        message: 'Lỗi nộp bài: Bắt buộc phải có Mã nguồn (.ino, .cpp, .py) VÀ nhập Liên kết Video vận hành robot thực tế!'
      });
    }

    if (!maDuAn) {
      return res.status(400).json({ success: false, message: 'Thiếu mã dự án (maDuAn)' });
    }

    if (!maNguoiDung) {
      return res.status(401).json({ success: false, message: 'Chưa xác thực danh tính học sinh' });
    }

    // Kiểm tra dự án, hạn nộp (QLDA.01) và điều kiện tiên quyết (DF-02)
    const projectRes = await pool.request()
      .input('maDuAn', sql.Int, maDuAn)
      .query(`
        SELECT da.MaDuAn, da.TenDuAn, da.MaDuAnTienQuyet, da.TrangThai, da.HanNop,
               tq.TenDuAn AS TenDuAnTienQuyet
        FROM DuAnBaiTap da
        LEFT JOIN DuAnBaiTap tq ON da.MaDuAnTienQuyet = tq.MaDuAn
        WHERE da.MaDuAn = @maDuAn
      `);

    if (projectRes.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Dự án không tồn tại' });
    }

    const project = projectRes.recordset[0];
    if (project.TrangThai === 'Đã đóng' || (project.HanNop && new Date(project.HanNop) < new Date())) {
      return res.status(403).json({
        success: false,
        expired: true,
        message: `Dự án '${project.TenDuAn}' đã hết hạn nộp bài (Deadline: ${project.HanNop ? new Date(project.HanNop).toLocaleString('vi-VN') : 'Đã đóng'}). Hệ thống đã khóa chức năng nộp bài (QLDA.01).`
      });
    }
    if (project.MaDuAnTienQuyet) {
      const prereqCheck = await pool.request()
        .input('prereqId', sql.Int, project.MaDuAnTienQuyet)
        .input('studentId', sql.Int, maNguoiDung)
        .query(`
          SELECT TOP 1 bn.MaBaiNop 
          FROM BaiNop bn
          JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
          WHERE bn.MaDuAn = @prereqId AND bn.MaNguoiDung = @studentId
            AND (
              -- 1. Đã chốt điểm: Điểm tổng >= 5 hoặc Video đạt
              (bn.TrangThai = N'Đã chốt điểm' AND (kq.TongDiem >= 5.0 OR kq.KetQuaVideo = N'Đạt'))
              -- 2. Hoặc đang chờ duyệt video nhưng máy chấm tự động chấm Code đã Đạt (DF-01, DF-02)
              OR (bn.TrangThai = N'Chờ duyệt Video' AND (kq.KetQuaCode = N'Đạt' OR kq.DiemCode >= 5.0))
            )
        `);

      if (prereqCheck.recordset.length === 0) {
        const prereqTitle = project.TenDuAnTienQuyet || `Dự án #${project.MaDuAnTienQuyet}`;
        return res.status(403).json({
          success: false,
          message: `Dự án '${project.TenDuAn}' đang bị khóa (DF-02). Bạn phải hoàn thành đạt '${prereqTitle}' trước!`
        });
      }
    }

    // 1. Lấy danh sách TestCase của Dự án từ SQL Server
    const tcRes = await pool.request()
      .input('maDuAn', sql.Int, maDuAn)
      .query(`
        SELECT MaTestCase, DuLieuDauVao, KetQuaDauRa, TrongSoDiem, GoiYSuaLoi
        FROM TestCase
        WHERE MaDuAn = @maDuAn
      `);

    const testCases = tcRes.recordset;
    if (testCases.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Dự án này chưa có bộ TestCase kiểm thử từ giáo viên.'
      });
    }

    // 2. Lấy cấu hình máy chấm từ bảng MayCham (DiaChiAPI)
    const judgeRes = await pool.request().query(`
      SELECT TOP 1 MaMayCham, TenMayCham, DiaChiAPI, NgonNguHoTro 
      FROM MayCham 
      WHERE TrangThai = N'Đang hoạt động'
    `);

    const mayCham = judgeRes.recordset[0] || {
      MaMayCham: 1,
      DiaChiAPI: 'http://127.0.0.1:5000/api/judge'
    };

    // 3. Gọi Máy chấm tự động (Python FastAPI)
    const judgeUrl = mayCham.DiaChiAPI.replace('localhost', '127.0.0.1') + '-json';

    let judgeResult;
    try {
      const resp = await axios.post(judgeUrl, {
        code: fileContent,
        filename: originalName,
        test_cases: testCases,
        time_limit_ms: 3000
      }, { timeout: 15000 });
      judgeResult = resp.data;
    } catch (jErr) {
      console.error('Lỗi kết nối máy chấm tự động:', jErr.message);
      return res.status(502).json({
        success: false,
        message: 'Không thể kết nối tới dịch vụ Máy chấm tự động (Judge Engine cổng 5000). Vui lòng đảm bảo judge engine đang chạy.'
      });
    }

    const diemCode = Number(judgeResult.total_score || 0.0);
    const passedAll = Boolean(judgeResult.passed_all);
    const hasErrorOrTle = Boolean(judgeResult.has_error_or_tle) ||
      (Array.isArray(judgeResult.results) && judgeResult.results.some(r =>
        r.is_error || r.is_tle || r.status === 'ERROR' || r.status === 'TLE' || (Number(r.time_ms) > 3000)
      ));
    // THỰC THI CHUẨN NGHIỆP VỤ XLBN.02 - XLBN.03 - KQBN.01:
    // Đạt điều kiện chuyển duyệt Video khi: không có TestCase nào Error/TLE (>3000ms) và DiemCode >= 8.0
    const readyForVideo = !hasErrorOrTle && diemCode >= 8.0;
    const ketQuaCode = readyForVideo ? 'Đạt' : 'Không đạt';
    const logLoi = judgeResult.log || '';
    const totalTimeMs = judgeResult.total_time_ms || 0;

    let trangThaiBaiNop = readyForVideo ? 'Chờ duyệt Video' : 'Chưa đạt — Cần sửa code';

    // 4. Lưu bài nộp vào bảng BaiNop (ENT-06)
    const insertBaiNop = await pool.request()
      .input('maNguoiDung', sql.Int, maNguoiDung)
      .input('maDuAn', sql.Int, maDuAn)
      .input('maNguon', sql.VarChar(255), relativeFilePath)
      .input('videoVanHanh', sql.VarChar(255), videoUrl)
      .input('trangThai', sql.NVarChar(30), trangThaiBaiNop)
      .query(`
        INSERT INTO BaiNop (MaNguoiDung, MaDuAn, MaNguon, VideoVanHanh, TrangThai)
        OUTPUT INSERTED.MaBaiNop
        VALUES (@maNguoiDung, @maDuAn, @maNguon, @videoVanHanh, @trangThai)
      `);

    const maBaiNop = insertBaiNop.recordset[0].MaBaiNop;

    // 5. THỰC THI CHUẨN NGHIỆP VỤ DF-04: Lưu toàn bộ LogLoi vào bảng KetQuaDiem
    await pool.request()
      .input('maBaiNop', sql.Int, maBaiNop)
      .input('maMayCham', sql.Int, mayCham.MaMayCham)
      .input('diemCode', sql.Decimal(5, 2), diemCode)
      .input('ketQuaCode', sql.NVarChar(30), ketQuaCode)
      .input('logLoi', sql.NVarChar(sql.MAX), logLoi)
      .input('thoiGianChay', sql.Int, totalTimeMs)
      .query(`
        INSERT INTO KetQuaDiem (MaBaiNop, MaMayCham, DiemCode, KetQuaCode, LogLoi, ThoiGianChay_ms)
        VALUES (@maBaiNop, @maMayCham, @diemCode, @ketQuaCode, @logLoi, @thoiGianChay)
      `);

    // Tự động đóng nhắc nhở quá hạn nếu học sinh vừa quay lại nộp bài
    try {
      await resolveStudentRemindersOnSubmission(pool, maNguoiDung);
    } catch (_) {}

    // Kiểm tra mở khóa tự động các thử thách cấp cao hơn (DF-02) khi Code đạt chuẩn
    let unlockedProjects = [];
    if (readyForVideo && maDuAn) {
      const nextRes = await pool.request()
        .input('maDuAnCurrent', sql.Int, maDuAn)
        .query(`
          SELECT MaDuAn, TenDuAn, CapDo
          FROM DuAnBaiTap
          WHERE MaDuAnTienQuyet = @maDuAnCurrent AND TrangThai != N'Đã đóng'
          ORDER BY MaDuAn ASC
        `);
      unlockedProjects = nextRes.recordset.map(p => ({
        maDuAn: p.MaDuAn,
        tenDuAn: p.TenDuAn,
        capDo: p.CapDo
      }));
    }

    const unlockedMsgSuffix = unlockedProjects.length > 0
      ? ` Tự động mở khóa thử thách tiếp theo (DF-02): ${unlockedProjects.map(p => p.tenDuAn).join(', ')}.`
      : '';

    return res.json({
      success: true,
      maBaiNop,
      diemCode,
      ketQuaCode,
      passedAll,
      readyForVideo,
      hasErrorOrTle,
      trangThai: trangThaiBaiNop,
      df02_unlocked: unlockedProjects.length > 0,
      unlockedProjects,
      logLoi,
      thoiGianChay_ms: totalTimeMs,
      ketQuaChiTiet: (judgeResult.results || []).map(r => ({
        test_case_id: r.test_case_id,
        status: r.status || (r.passed ? 'PASS' : 'FAIL'),
        actual_output: r.actual_output,
        expected_output: r.expected_output,
        time_ms: r.time_ms,
        error_log: r.error_log
      })),
      message: readyForVideo
        ? `Mã nguồn đạt ${diemCode}/10.0 điểm (không có lỗi/TLE). Trạng thái bài nộp đã tự động chuyển sang "Chờ duyệt Video" (DF-01).${unlockedMsgSuffix}`
        : (hasErrorOrTle
            ? `Bài nộp bị lỗi thực thi hoặc vượt quá thời gian 3000ms (${diemCode}/10.0). Vui lòng kiểm tra Log lỗi và nộp lại.`
            : `Code của bạn đạt ${diemCode}/10.0 (< 8.0 điểm chuẩn). Vui lòng xem Log lỗi và nộp lại.`)
    });

  } catch (err) {
    console.error('Lỗi xử lý nộp bài:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi nộp bài: ' + err.message });
  }
});

// =========================================================================
// 2.1 GET /api/submissions/my-history - Học sinh xem lịch sử bài nộp của mình (XLBN.01, KQBN.02)
// =========================================================================
router.get('/submissions/my-history', isLoggedIn, async (req, res) => {
  try {
    const pool = getPool();
    const studentId = parseInt(getStudentId(req));
    if (!studentId) {
      return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để xem lịch sử nộp bài' });
    }

    const result = await pool.request()
      .input('studentId', sql.Int, studentId)
      .query(`
        SELECT 
          bn.MaBaiNop, bn.MaNguoiDung,
          da.MaDuAn, da.TenDuAn, da.CapDo,
          bn.MaNguon, bn.VideoVanHanh, bn.ThoiGianNop, bn.TrangThai,
          kq.DiemCode, kq.KetQuaCode, kq.LogLoi, kq.KetQuaVideo, kq.TongDiem, kq.NhanXet, kq.NgayChotDiem
        FROM BaiNop bn
        LEFT JOIN DuAnBaiTap da ON bn.MaDuAn = da.MaDuAn
        LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
        WHERE bn.MaNguoiDung = @studentId
        ORDER BY bn.MaBaiNop DESC
      `);

    return res.json({ success: true, submissions: result.recordset });
  } catch (err) {
    console.error('Lỗi lấy lịch sử bài nộp:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy lịch sử bài nộp' });
  }
});

// =========================================================================
// 3. GET /api/teacher/submissions - Giáo viên xem danh sách bài nộp (KQBN.01)
// =========================================================================
router.get('/teacher/submissions', isTeacherOrAdmin, async (req, res) => {
  try {
    const pool = getPool();
    const result = await pool.request().query(`
      SELECT 
        bn.MaBaiNop, bn.MaNguoiDung, nd.HoTen AS TenHocSinh, nd.Email,
        da.MaDuAn, da.TenDuAn, da.CapDo,
        bn.MaNguon, bn.VideoVanHanh, bn.ThoiGianNop, bn.TrangThai,
        kq.DiemCode, kq.KetQuaCode, kq.LogLoi, kq.KetQuaVideo, kq.TongDiem, kq.NhanXet, kq.NgayChotDiem
      FROM BaiNop bn
      JOIN NguoiDung nd ON bn.MaNguoiDung = nd.MaNguoiDung
      LEFT JOIN DuAnBaiTap da ON bn.MaDuAn = da.MaDuAn
      LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
      ORDER BY bn.MaBaiNop DESC
    `);

    return res.json({ success: true, submissions: result.recordset });
  } catch (err) {
    console.error('Lỗi lấy danh sách bài nộp:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy bài nộp' });
  }
});

// =========================================================================
// 4. POST /api/teacher/grade - Giáo viên Duyệt Video & Chốt điểm (KQBN.02, DF-02)
// =========================================================================
router.post('/teacher/grade', isTeacherOrAdmin, async (req, res) => {
  const pool = getPool();
  try {
    const { maBaiNop, ketQuaVideo, tongDiem, nhanXet } = req.body;
    const maGiaoVien = parseInt(getTeacherId(req));

    if (!maBaiNop || !ketQuaVideo) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng cung cấp đầy đủ maBaiNop và kết quả kiểm duyệt video (ketQuaVideo).'
      });
    }

    // 1. Kiểm tra bài nộp
    const bnRes = await pool.request()
      .input('maBaiNop', sql.Int, maBaiNop)
      .query(`
        SELECT bn.MaBaiNop, bn.MaNguoiDung, bn.MaDuAn, bn.TrangThai, kq.DiemCode, kq.KetQuaCode
        FROM BaiNop bn
        LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
        WHERE bn.MaBaiNop = @maBaiNop
      `);

    if (bnRes.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài nộp' });
    }

    const sub = bnRes.recordset[0];
    const diemFinal = tongDiem !== undefined && tongDiem !== null 
      ? parseFloat(tongDiem) 
      : (sub.DiemCode !== null ? parseFloat(sub.DiemCode) : 10.0);

    // 2. Cập nhật KetQuaDiem
    await pool.request()
      .input('maBaiNop', sql.Int, maBaiNop)
      .input('maGiaoVien', sql.Int, maGiaoVien)
      .input('ketQuaVideo', sql.NVarChar(30), ketQuaVideo)
      .input('tongDiem', sql.Decimal(5, 2), diemFinal)
      .input('nhanXet', sql.NVarChar(sql.MAX), nhanXet || 'Đạt yêu cầu mô hình thực tế.')
      .query(`
        UPDATE KetQuaDiem
        SET MaNguoiDung = @maGiaoVien,
            KetQuaVideo = @ketQuaVideo,
            TongDiem = @tongDiem,
            NhanXet = @nhanXet,
            NgayChotDiem = CURRENT_TIMESTAMP
        WHERE MaBaiNop = @maBaiNop
      `);

    // 3. Cập nhật trạng thái BaiNop thành N'Đã chốt điểm'
    await pool.request()
      .input('maBaiNop', sql.Int, maBaiNop)
      .query(`
        UPDATE BaiNop
        SET TrangThai = N'Đã chốt điểm'
        WHERE MaBaiNop = @maBaiNop
      `);

    // 4. THỰC THI CHUẨN NGHIỆP VỤ DF-02:
    // Khi Giáo viên chốt điểm Đạt tại KQBN.02, tự động mở khóa dự án nâng cao tiếp theo (MaDuAnTienQuyet) cho học sinh đó.
    let unlockedProjects = [];
    const isPass = (ketQuaVideo === 'Đạt' || ketQuaVideo === 'Pass') && diemFinal >= 5.0;

    if (isPass && sub.MaDuAn) {
      const nextProjectsRes = await pool.request()
        .input('maDuAnCurrent', sql.Int, sub.MaDuAn)
        .query(`
          SELECT MaDuAn, TenDuAn, CapDo 
          FROM DuAnBaiTap 
          WHERE MaDuAnTienQuyet = @maDuAnCurrent
        `);

      unlockedProjects = nextProjectsRes.recordset;
    }

    return res.json({
      success: true,
      message: '✅ Đã chốt điểm và lưu minh chứng thành công (KQBN.02)!',
      maBaiNop,
      tongDiem: diemFinal,
      ketQuaVideo,
      trangThai: 'Đã chốt điểm',
      df02_unlocked: isPass && unlockedProjects.length > 0,
      unlockedProjects: unlockedProjects.map(p => ({
        maDuAn: p.MaDuAn,
        tenDuAn: p.TenDuAn,
        capDo: p.CapDo
      }))
    });

  } catch (err) {
    console.error('Lỗi chốt điểm:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi chốt điểm: ' + err.message });
  }
});

// =========================================================================
// 5. GET /api/lotrinh - Lấy danh sách Lộ trình học kèm Dự án (MOD-02, MOD-03)
// =========================================================================
router.get('/lotrinh', isLoggedIn, async (req, res) => {
  try {
    const pool = getPool();
    const studentId = getStudentId(req) || 3;

    // Lấy tất cả lộ trình
    const ltRes = await pool.request().query(`
      SELECT MaLoTrinh, TenLoTrinh, ChuDe, CapDo, ThuTuHoc, MoTa, TrangThai
      FROM KhoaHocLoTrinh
      WHERE TrangThai = N'Đang hoạt động'
      ORDER BY ThuTuHoc ASC
    `);

    const viewerUser = req.activeUser || (req.session && req.session.user);
    const isStudentView = !viewerUser || viewerUser.VaiTro === 'Học sinh';
    const daFilterSql = isStudentView ? "WHERE da.TrangThai != N'Đã đóng'" : '';

    // Lấy tất cả dự án đang mở (ẩn dự án Đã đóng với Học sinh, hiện lại khi GV mở) kèm tiền quyết
    const daRes = await pool.request()
      .input('studentId', sql.Int, studentId)
      .query(`
        SELECT 
          da.MaDuAn, da.MaLoTrinh, da.TenDuAn, da.YeuCauDuAn, da.NgayGiao, da.HanNop, da.CapDo, 
          da.TrangThai, da.MaDuAnTienQuyet,
          tq.TenDuAn AS TenDuAnTienQuyet,
          (
            SELECT TOP 1 bn.TrangThai 
            FROM BaiNop bn 
            WHERE bn.MaDuAn = da.MaDuAn AND bn.MaNguoiDung = @studentId 
            ORDER BY bn.MaBaiNop DESC
          ) AS TrangThaiBaiNopHienTai,
          (
            SELECT TOP 1 ISNULL(kq.TongDiem, kq.DiemCode) 
            FROM BaiNop bn 
            JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop 
            WHERE bn.MaDuAn = da.MaDuAn AND bn.MaNguoiDung = @studentId 
            ORDER BY ISNULL(kq.TongDiem, kq.DiemCode) DESC, bn.MaBaiNop DESC
          ) AS DiemHienTai
        FROM DuAnBaiTap da
        LEFT JOIN DuAnBaiTap tq ON da.MaDuAnTienQuyet = tq.MaDuAn
        ${daFilterSql}
        ORDER BY da.MaDuAn ASC, da.TenDuAn ASC
      `);

    // Gán cờ isUnlocked theo DF-02
    const projectsWithLock = [];
    for (const project of daRes.recordset) {
      let isUnlocked = true;
      let unlockReason = 'Dự án cơ bản';

      if (project.MaDuAnTienQuyet) {
        const checkPrereq = await pool.request()
          .input('prereqId', sql.Int, project.MaDuAnTienQuyet)
          .input('studentId', sql.Int, studentId)
          .query(`
            SELECT TOP 1 bn.MaBaiNop, bn.TrangThai, kq.KetQuaVideo, kq.KetQuaCode, kq.TongDiem, kq.DiemCode
            FROM BaiNop bn
            JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
            WHERE bn.MaDuAn = @prereqId AND bn.MaNguoiDung = @studentId
              AND (
                -- 1. Đã chốt điểm: Điểm tổng >= 5 hoặc Video đạt
                (bn.TrangThai = N'Đã chốt điểm' AND (kq.TongDiem >= 5.0 OR kq.KetQuaVideo = N'Đạt'))
                -- 2. Hoặc đang chờ duyệt video nhưng máy chấm tự động chấm Code đã Đạt (DF-01, DF-02)
                OR (bn.TrangThai = N'Chờ duyệt Video' AND (kq.KetQuaCode = N'Đạt' OR kq.DiemCode >= 5.0))
              )
            ORDER BY ISNULL(kq.TongDiem, kq.DiemCode) DESC, bn.MaBaiNop DESC
          `);

        if (checkPrereq.recordset.length === 0) {
          isUnlocked = false;
          unlockReason = `Yêu cầu hoàn thành đạt bài '${project.TenDuAnTienQuyet}' (DF-02)`;
        } else {
          isUnlocked = true;
          unlockReason = `Đã mở khóa tự động nhờ hoàn thành '${project.TenDuAnTienQuyet}' (DF-02)`;
        }
      }

      projectsWithLock.push({ ...project, isUnlocked, unlockReason });
    }

    // Lấy học liệu đã xuất bản liên kết lộ trình (TCPP.01)
    const hlRes = await pool.request().query(`
      SELECT MaHocLieu, MaLoTrinh, TenHocLieu, LoaiHocLieu, NoiDung, DuongDanTep, CoCanCapNhat, TrangThai
      FROM HocLieu
      WHERE TrangThai LIKE N'%xuất bản%' OR TrangThai = N'Xuất bản'
      ORDER BY MaHocLieu ASC
    `);

    // Ghép dự án và học liệu vào từng lộ trình
    const lotrinhList = ltRes.recordset.map(lt => {
      return {
        ...lt,
        duAnList: projectsWithLock.filter(da => da.MaLoTrinh === lt.MaLoTrinh),
        hocLieuList: hlRes.recordset.filter(hl => hl.MaLoTrinh === lt.MaLoTrinh)
      };
    });

    return res.json({ success: true, lotrinhList });
  } catch (err) {
    console.error('Lỗi lấy danh sách lộ trình:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy lộ trình' });
  }
});

// =========================================================================
// 6. POST /api/teacher/projects - Giáo viên giao dự án mới + TestCase (QLDA.01)
// =========================================================================
router.post('/teacher/projects', isTeacherOrAdmin, async (req, res) => {
  const pool = getPool();
  try {
    const { tenDuAn, maLoTrinh, maDuAnTienQuyet, yeuCauDuAn, hanNop, capDo, testCases } = req.body;
    const maGiaoVien = parseInt(getTeacherId(req));

    if (!tenDuAn || !yeuCauDuAn) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập đầy đủ Tên dự án và Yêu cầu dự án.'
      });
    }

    const hanNopVal = hanNop ? new Date(hanNop) : new Date(Date.now() + 30 * 24 * 3600 * 1000);
    const capDoVal = capDo || 'Cơ bản';
    const maLoTrinhVal = maLoTrinh ? parseInt(maLoTrinh) : null;
    const maDuAnTienQuyetVal = maDuAnTienQuyet ? parseInt(maDuAnTienQuyet) : null;

    // 1. Tạo dự án trong DuAnBaiTap
    const insertProject = await pool.request()
      .input('maGiaoVien', sql.Int, maGiaoVien)
      .input('maLoTrinh', sql.Int, maLoTrinhVal)
      .input('maDuAnTienQuyet', sql.Int, maDuAnTienQuyetVal)
      .input('tenDuAn', sql.NVarChar(200), tenDuAn)
      .input('yeuCauDuAn', sql.NVarChar(sql.MAX), yeuCauDuAn)
      .input('hanNop', sql.DateTime, hanNopVal)
      .input('capDo', sql.NVarChar(50), capDoVal)
      .query(`
        INSERT INTO DuAnBaiTap (MaNguoiDung, MaLoTrinh, MaDuAnTienQuyet, TenDuAn, YeuCauDuAn, HanNop, CapDo, TrangThai)
        OUTPUT INSERTED.MaDuAn
        VALUES (@maGiaoVien, @maLoTrinh, @maDuAnTienQuyet, @tenDuAn, @yeuCauDuAn, @hanNop, @capDo, N'Đang mở')
      `);

    const newMaDuAn = insertProject.recordset[0].MaDuAn;
    let addedCount = 0;

    // 2. Thêm danh sách TestCase nếu có
    if (Array.isArray(testCases) && testCases.length > 0) {
      for (const tc of testCases) {
        const out = tc.expectedOutput || tc.output || tc.KetQuaDauRa;
        if (out) {
          await pool.request()
            .input('maDuAn', sql.Int, newMaDuAn)
            .input('input', sql.NVarChar(sql.MAX), tc.input || tc.DuLieuDauVao || '')
            .input('output', sql.NVarChar(sql.MAX), out)
            .input('weight', sql.Decimal(5, 2), tc.weight || tc.TrongSoDiem || 1.0)
            .input('hint', sql.NVarChar(sql.MAX), tc.hint || tc.GoiYSuaLoi || '')
            .query(`
              INSERT INTO TestCase (MaDuAn, DuLieuDauVao, KetQuaDauRa, TrongSoDiem, GoiYSuaLoi)
              VALUES (@maDuAn, @input, @output, @weight, @hint)
            `);
          addedCount++;
        }
      }
    }

    return res.json({
      success: true,
      message: '✅ Đã giao dự án thực hành và khởi tạo bộ TestCase thành công (QLDA.01)!',
      maDuAn: newMaDuAn,
      tenDuAn,
      testCasesCount: addedCount
    });

  } catch (err) {
    console.error('Lỗi giao dự án:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi giao dự án: ' + err.message });
  }
});

// =========================================================================
// 6.1 PATCH /api/projects/:id/status - Giáo viên Đóng/Mở bài tập/dự án (QLDA.01)
// =========================================================================
const handleToggleProjectStatus = async (req, res) => {
  try {
    const pool = getPool();
    const id = parseInt(req.params.id, 10);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Mã dự án không hợp lệ.' });
    }

    const cur = await pool.request()
      .input('id', sql.Int, id)
      .query(`SELECT MaDuAn, TenDuAn, TrangThai FROM DuAnBaiTap WHERE MaDuAn = @id`);
    if (cur.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy dự án/bài tập.' });
    }

    const allowed = ['Đang mở', 'Đã đóng'];
    const requested = req.body && (req.body.trangThai || req.body.TrangThai);
    const nextStatus = allowed.includes(requested)
      ? requested
      : (cur.recordset[0].TrangThai === 'Đã đóng' ? 'Đang mở' : 'Đã đóng');

    const upd = await pool.request()
      .input('id', sql.Int, id)
      .input('trangThai', sql.NVarChar(30), nextStatus)
      .query(`
        UPDATE DuAnBaiTap SET TrangThai = @trangThai
        OUTPUT INSERTED.MaDuAn, INSERTED.TenDuAn, INSERTED.TrangThai
        WHERE MaDuAn = @id
      `);

    return res.json({
      success: true,
      message: `Đã chuyển trạng thái bài tập "${upd.recordset[0].TenDuAn}" sang "${nextStatus}".`,
      project: upd.recordset[0]
    });
  } catch (err) {
    console.error('Lỗi cập nhật trạng thái dự án (QLDA.01):', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi cập nhật trạng thái bài tập.' });
  }
};
router.patch('/projects/:id/status', isTeacherOrAdmin, handleToggleProjectStatus);
router.post('/projects/:id/status', isTeacherOrAdmin, handleToggleProjectStatus);

// GET /api/teacher/projects/:id/testcases - Lấy chi tiết dự án & danh sách TestCase để chỉnh sửa (QLDA.01)
router.get('/teacher/projects/:id/testcases', isTeacherOrAdmin, async (req, res) => {
  const pool = getPool();
  try {
    const projectId = parseInt(req.params.id);
    const projRes = await pool.request()
      .input('id', sql.Int, projectId)
      .query(`SELECT MaDuAn, TenDuAn, MaLoTrinh, MaDuAnTienQuyet, YeuCauDuAn, HanNop, CapDo, TrangThai FROM DuAnBaiTap WHERE MaDuAn = @id`);
    
    if (projRes.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy dự án' });
    }

    const tcRes = await pool.request()
      .input('id', sql.Int, projectId)
      .query(`SELECT MaTestCase, DuLieuDauVao, KetQuaDauRa, TrongSoDiem, GoiYSuaLoi FROM TestCase WHERE MaDuAn = @id ORDER BY MaTestCase ASC`);

    return res.json({
      success: true,
      project: projRes.recordset[0],
      testCases: tcRes.recordset
    });
  } catch (err) {
    console.error('Lỗi lấy TestCase của dự án:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server: ' + err.message });
  }
});

// PUT /api/teacher/projects/:id - Cập nhật dự án & cập nhật bộ TestCase (QLDA.01)
router.put('/teacher/projects/:id', isTeacherOrAdmin, async (req, res) => {
  const pool = getPool();
  try {
    const projectId = parseInt(req.params.id);
    const { tenDuAn, maLoTrinh, maDuAnTienQuyet, yeuCauDuAn, hanNop, capDo, testCases } = req.body;

    if (!tenDuAn || !yeuCauDuAn) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ Tên dự án và Yêu cầu dự án.' });
    }

    const hanNopVal = hanNop ? new Date(hanNop) : null;
    const capDoVal = capDo || 'Cơ bản';
    const maLoTrinhVal = maLoTrinh ? parseInt(maLoTrinh) : null;
    const maDuAnTienQuyetVal = maDuAnTienQuyet ? parseInt(maDuAnTienQuyet) : null;

    // 1. Cập nhật thông tin dự án
    await pool.request()
      .input('id', sql.Int, projectId)
      .input('maLoTrinh', sql.Int, maLoTrinhVal)
      .input('maDuAnTienQuyet', sql.Int, maDuAnTienQuyetVal)
      .input('tenDuAn', sql.NVarChar(200), tenDuAn)
      .input('yeuCauDuAn', sql.NVarChar(sql.MAX), yeuCauDuAn)
      .input('hanNop', sql.DateTime, hanNopVal)
      .input('capDo', sql.NVarChar(50), capDoVal)
      .query(`
        UPDATE DuAnBaiTap
        SET MaLoTrinh = @maLoTrinh,
            MaDuAnTienQuyet = @maDuAnTienQuyet,
            TenDuAn = @tenDuAn,
            YeuCauDuAn = @yeuCauDuAn,
            HanNop = ISNULL(@hanNop, HanNop),
            CapDo = @capDo
        WHERE MaDuAn = @id
      `);

    // 2. Cập nhật bộ TestCase: Xóa cũ và thêm mới
    let addedCount = 0;
    if (Array.isArray(testCases)) {
      await pool.request()
        .input('maDuAn', sql.Int, projectId)
        .query(`DELETE FROM TestCase WHERE MaDuAn = @maDuAn`);

      for (const tc of testCases) {
        const out = tc.expectedOutput || tc.output || tc.KetQuaDauRa;
        if (out) {
          await pool.request()
            .input('maDuAn', sql.Int, projectId)
            .input('input', sql.NVarChar(sql.MAX), tc.input || tc.DuLieuDauVao || '')
            .input('output', sql.NVarChar(sql.MAX), out)
            .input('weight', sql.Decimal(5, 2), tc.weight || tc.TrongSoDiem || 1.0)
            .input('hint', sql.NVarChar(sql.MAX), tc.hint || tc.GoiYSuaLoi || '')
            .query(`
              INSERT INTO TestCase (MaDuAn, DuLieuDauVao, KetQuaDauRa, TrongSoDiem, GoiYSuaLoi)
              VALUES (@maDuAn, @input, @output, @weight, @hint)
            `);
          addedCount++;
        }
      }
    }

    return res.json({
      success: true,
      message: '✅ Đã cập nhật dự án và đồng bộ bộ TestCase mới thành công (QLDA.01)!',
      maDuAn: projectId,
      tenDuAn,
      testCasesCount: addedCount
    });

  } catch (err) {
    console.error('Lỗi cập nhật dự án:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi cập nhật: ' + err.message });
  }
});

// =========================================================================
// 7. GET /api/submissions/:id - Xem chi tiết bài nộp & LogLoi (DF-04)
// =========================================================================
router.get('/submissions/:id', isLoggedIn, async (req, res) => {
  try {
    const pool = getPool();
    const id = parseInt(req.params.id);

    const result = await pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          bn.MaBaiNop, bn.MaNguoiDung, nd.HoTen AS TenHocSinh, nd.Email,
          da.MaDuAn, da.TenDuAn, da.CapDo,
          bn.MaNguon, bn.VideoVanHanh, bn.ThoiGianNop, bn.TrangThai,
          kq.DiemCode, kq.KetQuaCode, kq.LogLoi, kq.ThoiGianChay_ms,
          kq.KetQuaVideo, kq.TongDiem, kq.NhanXet, kq.NgayChotDiem,
          mc.TenMayCham, mc.DiaChiAPI
        FROM BaiNop bn
        JOIN NguoiDung nd ON bn.MaNguoiDung = nd.MaNguoiDung
        LEFT JOIN DuAnBaiTap da ON bn.MaDuAn = da.MaDuAn
        LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
        LEFT JOIN MayCham mc ON kq.MaMayCham = mc.MaMayCham
        WHERE bn.MaBaiNop = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài nộp' });
    }

    return res.json({ success: true, submission: result.recordset[0] });
  } catch (err) {
    console.error('Lỗi lấy chi tiết bài nộp:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy chi tiết bài nộp' });
  }
});

// =========================================================================
// 8. QUẢN LÝ LỚP HỌC & THEO DÕI TIẾN ĐỘ (KTĐG.01 - TS. ĐẶNG HÙNG VĨ - LỚP 10/1)
// =========================================================================
router.get('/teacher/class-roster', isTeacherOrAdmin, async (req, res) => {
  try {
    const pool = getPool();
    const teacherId = getTeacherId(req) || 2;
    const requestedLop = (req.query.lop || '').toString().trim();
    const stuckThresholdDays = Math.max(1, parseInt(req.query.stuckDays, 10) || 7);

    const [classRes, allClassesRes, openProjRes] = await Promise.all([
      pool.request()
        .input('teacherId', sql.Int, teacherId)
        .query(`
          SELECT TOP 1 MaLop, TenLop, KhoiLop, NienKhoa, MoTa
          FROM LopHoc
          WHERE MaGiaoVienCN = @teacherId OR TenLop = N'10/1'
          ORDER BY MaLop ASC
        `),
      pool.request().query(`
        SELECT TenLop FROM LopHoc
        UNION
        SELECT DISTINCT Lop AS TenLop FROM NguoiDung WHERE VaiTro = N'Học sinh' AND Lop IS NOT NULL AND LTRIM(RTRIM(Lop)) <> ''
        ORDER BY TenLop ASC
      `),
      pool.request().query(`
        SELECT COUNT(*) AS TongSoDuAn FROM DuAnBaiTap WHERE TrangThai != N'Đã đóng'
      `)
    ]);

    const defaultLop = classRes.recordset[0] || { TenLop: '10/1', KhoiLop: 10, NienKhoa: '2025-2026', MoTa: 'Lớp Chuyên Kỹ Thuật Robotics 10/1' };
    const selectedLop = requestedLop || defaultLop.TenLop;
    const totalOpenProjects = Math.max(1, parseInt(openProjRes.recordset[0]?.TongSoDuAn, 10) || 5);
    const availableClasses = allClassesRes.recordset.map(r => r.TenLop).filter(Boolean);
    if (!availableClasses.includes(defaultLop.TenLop)) availableClasses.unshift(defaultLop.TenLop);

    const stuReq = pool.request();
    let lopFilterSql = '';
    if (selectedLop !== 'all') {
      stuReq.input('tenLop', sql.NVarChar, selectedLop);
      lopFilterSql = selectedLop === defaultLop.TenLop
        ? 'AND (nd.Lop = @tenLop OR nd.Lop IS NULL)'
        : 'AND nd.Lop = @tenLop';
    }

    const studentsRes = await stuReq.query(`
      SELECT 
        nd.MaNguoiDung, nd.HoTen, nd.Email, nd.Lop, nd.TruongHoc, nd.MaDinhDanhHS,
        nd.TrangThaiXacThucThe, nd.TrangThai, nd.AnhTheHocSinh, nd.NgayTao,
        (
          SELECT COUNT(DISTINCT bn.MaDuAn)
          FROM BaiNop bn
          JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
          WHERE bn.MaNguoiDung = nd.MaNguoiDung AND (kq.KetQuaVideo = N'Đạt' OR kq.TongDiem >= 5.0)
        ) AS SoDuAnHoanThanh,
        (
          SELECT ROUND(AVG(kq.TongDiem), 1)
          FROM BaiNop bn
          JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
          WHERE bn.MaNguoiDung = nd.MaNguoiDung AND kq.TongDiem IS NOT NULL
        ) AS DiemTrungBinh,
        (
          SELECT MAX(COALESCE(kq.NgayChotDiem, bn.ThoiGianNop))
          FROM BaiNop bn
          LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
          WHERE bn.MaNguoiDung = nd.MaNguoiDung
        ) AS LanHoatDongCuoi
      FROM NguoiDung nd
      WHERE nd.VaiTro = N'Học sinh' ${lopFilterSql}
      ORDER BY nd.TrangThai DESC, nd.HoTen ASC
    `);

    const nowMs = Date.now();
    let stuckCount = 0;
    const students = studentsRes.recordset.map(s => {
      const completed = s.SoDuAnHoanThanh || 0;
      const pct = Math.min(100, Math.round((completed / totalOpenProjects) * 100));
      const lastActivity = s.LanHoatDongCuoi ? new Date(s.LanHoatDongCuoi) : new Date(s.NgayTao || nowMs);
      const inactiveDays = Math.max(0, Math.floor((nowMs - lastActivity.getTime()) / (1000 * 60 * 60 * 24)));
      const isStuck = (s.TrangThai === 'Đang hoạt động') && (completed < totalOpenProjects) && (inactiveDays >= stuckThresholdDays);
      if (isStuck) stuckCount++;

      let danhHieu = 'Đang Khởi Động';
      if (pct >= 100) danhHieu = 'Bậc Thầy Robotics';
      else if (pct >= 60) danhHieu = 'Kỹ Sư Thực Hành';
      else if (completed >= 1) danhHieu = 'Học Viên Tích Cực';

      return {
        ...s,
        DanhHieu: danhHieu,
        SoDuAnDat: completed,
        TongSoDuAn: totalOpenProjects,
        TienTrinhPhanTram: pct,
        SoDuAnDatText: `${completed}/${totalOpenProjects} Dự án`,
        SoNgayKhongTienTrien: inactiveDays,
        BiKetBai: isStuck,
        LyDoCanhBao: isStuck ? `Chưa hoàn thành bài mới trong ${inactiveDays} ngày (ngưỡng ${stuckThresholdDays} ngày)` : null
      };
    });

    return res.json({
      success: true,
      lop: { ...defaultLop, TenLopHienTai: selectedLop },
      availableClasses,
      stuckThresholdDays,
      totalOpenProjects,
      stuckCount,
      students
    });
  } catch (err) {
    console.error('Lỗi lấy danh sách lớp giáo viên:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy danh sách lớp học: ' + err.message });
  }
});

router.post('/teacher/approve-student/:id', isTeacherOrAdmin, async (req, res) => {
  const userId = parseInt(req.params.id, 10);
  if (isNaN(userId)) {
    return res.status(400).json({ success: false, message: 'Mã học sinh không hợp lệ' });
  }

  try {
    const pool = getPool();
    const stuRes = await pool.request()
      .input('id', sql.Int, userId)
      .query('SELECT MaNguoiDung, HoTen, Lop, MaDinhDanhHS, AnhTheHocSinh FROM NguoiDung WHERE MaNguoiDung = @id');

    if (stuRes.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ học sinh cần xác thực.' });
    }

    const stu = stuRes.recordset[0];
    if (!stu.AnhTheHocSinh || !String(stu.AnhTheHocSinh).trim()) {
      return res.status(400).json({
        success: false,
        missingCard: true,
        message: `Học sinh ${stu.HoTen} chưa cung cấp file ảnh thẻ học sinh. Vui lòng bấm yêu cầu học sinh tải lên ảnh thẻ trước khi xác thực!`
      });
    }

    const nextCardStatus = 'Đã xác thực (GVCN duyệt)';

    await pool.request()
      .input('id', sql.Int, userId)
      .input('xacThuc', sql.NVarChar(50), nextCardStatus)
      .query(`
        UPDATE NguoiDung
        SET TrangThai = N'Đang hoạt động',
            TrangThaiXacThucThe = @xacThuc
        WHERE MaNguoiDung = @id
      `);

    return res.json({
      success: true,
      trangThaiXacThucThe: nextCardStatus,
      message: `Giáo viên chủ nhiệm đã xác thực thẻ của ${stu.HoTen} (${stu.MaDinhDanhHS || '#' + userId}) và chấp thuận vào Lớp ${stu.Lop || '10/1'}!`
    });
  } catch (err) {
    console.error('Lỗi GVCN duyệt học sinh:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi duyệt học sinh' });
  }
});

router.post('/teacher/reject-student-card/:id', isTeacherOrAdmin, async (req, res) => {
  const userId = parseInt(req.params.id, 10);
  if (isNaN(userId)) {
    return res.status(400).json({ success: false, message: 'Mã học sinh không hợp lệ' });
  }

  try {
    const pool = getPool();
    const stuRes = await pool.request()
      .input('id', sql.Int, userId)
      .query('SELECT MaNguoiDung, HoTen, MaDinhDanhHS, AnhTheHocSinh FROM NguoiDung WHERE MaNguoiDung = @id');

    if (stuRes.recordset.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ học sinh.' });
    }

    const stu = stuRes.recordset[0];
    const hasCard = Boolean(stu.AnhTheHocSinh && String(stu.AnhTheHocSinh).trim());
    const nextCardStatus = 'Yêu cầu cung cấp ảnh thẻ';

    await pool.request()
      .input('id', sql.Int, userId)
      .input('xacThuc', sql.NVarChar(50), nextCardStatus)
      .query(`
        UPDATE NguoiDung
        SET TrangThaiXacThucThe = @xacThuc
        WHERE MaNguoiDung = @id
      `);

    return res.json({
      success: true,
      trangThaiXacThucThe: nextCardStatus,
      message: hasCard
        ? `Ảnh thẻ của ${stu.HoTen} (${stu.MaDinhDanhHS || '#' + userId}) chưa đạt yêu cầu — đã gửi yêu cầu cung cấp lại ảnh thẻ rõ nét.`
        : `Học sinh ${stu.HoTen} (${stu.MaDinhDanhHS || '#' + userId}) chưa có ảnh thẻ — đã gửi yêu cầu cung cấp file ảnh thẻ học sinh.`
    });
  } catch (err) {
    console.error('Lỗi từ chối ảnh thẻ học sinh:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi cập nhật trạng thái ảnh thẻ' });
  }
});

// =========================================================================
// 9. THEO DÕI TIẾN ĐỘ HỌC TẬP CỦA TỪNG HỌC SINH (KTĐG.01 & DF-02)
// =========================================================================
async function buildStudentProgressData(pool, studentId, stuckThresholdDays = 7) {
  const [stuRes, projRes, subRes, examRes] = await Promise.all([
    pool.request()
      .input('id', sql.Int, studentId)
      .query(`
        SELECT MaNguoiDung, HoTen, Email, VaiTro, Lop, TruongHoc, MaDinhDanhHS,
               TrangThai, TrangThaiXacThucThe, AnhTheHocSinh, AnhDaiDien, NgayTao
        FROM NguoiDung
        WHERE MaNguoiDung = @id
      `),
    pool.request().query(`
      SELECT da.MaDuAn, da.TenDuAn, da.CapDo, da.HanNop, da.TrangThai, da.MaDuAnTienQuyet, da.MaLoTrinh,
             tq.TenDuAn AS TenDuAnTienQuyet,
             lt.TenLoTrinh, lt.ThuTuHoc
      FROM DuAnBaiTap da
      LEFT JOIN DuAnBaiTap tq ON da.MaDuAnTienQuyet = tq.MaDuAn
      LEFT JOIN KhoaHocLoTrinh lt ON da.MaLoTrinh = lt.MaLoTrinh
      WHERE da.TrangThai != N'Đã đóng'
      ORDER BY
        CASE da.CapDo
          WHEN N'Cơ bản' THEN 1
          WHEN N'Trung bình' THEN 2
          WHEN N'Nâng cao' THEN 3
          WHEN N'Chuyên sâu' THEN 4
          ELSE 5
        END,
        da.MaDuAn ASC
    `),
    pool.request()
      .input('studentId', sql.Int, studentId)
      .query(`
        SELECT bn.MaBaiNop, bn.MaDuAn, bn.TrangThai, bn.ThoiGianNop,
               kq.DiemCode, kq.KetQuaCode, kq.KetQuaVideo, kq.TongDiem, kq.NhanXet, kq.NgayChotDiem
        FROM BaiNop bn
        LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
        WHERE bn.MaNguoiDung = @studentId AND bn.MaDuAn IS NOT NULL
        ORDER BY bn.MaBaiNop DESC
      `),
    pool.request()
      .input('studentId', sql.Int, studentId)
      .query(`
        SELECT bn.MaBaiNop, bn.MaBaiThi, bt.TenBaiThi, bn.SoLanChuyenTabHS, bt.SoLanChuyenTab AS GioiHanChuyenTab,
               bn.TrangThai AS TrangThaiBaiNop, bn.ThoiGianNop,
               kq.DiemCode, kq.TongDiem, kq.KetQuaCode
        FROM BaiNop bn
        JOIN BaiThi bt ON bn.MaBaiThi = bt.MaBaiThi
        LEFT JOIN KetQuaDiem kq ON bn.MaBaiNop = kq.MaBaiNop
        WHERE bn.MaNguoiDung = @studentId AND bn.MaBaiThi IS NOT NULL
        ORDER BY bn.MaBaiNop DESC
      `)
  ]);

  if (stuRes.recordset.length === 0) return null;
  const student = stuRes.recordset[0];
  const submissions = subRes.recordset;

  const isRowPassed = (row) => {
    if (!row) return false;
    if (row.TrangThai === 'Đã chốt điểm' && ((row.TongDiem !== null && Number(row.TongDiem) >= 5.0) || row.KetQuaVideo === 'Đạt')) {
      return true;
    }
    if (row.TrangThai === 'Chờ duyệt Video' && (row.KetQuaCode === 'Đạt' || (row.DiemCode !== null && Number(row.DiemCode) >= 5.0))) {
      return true;
    }
    return false;
  };

  const passedSet = new Set();
  submissions.forEach((row) => {
    if (isRowPassed(row)) passedSet.add(row.MaDuAn);
  });

  const projectProgress = projRes.recordset.map((p) => {
    const mySubs = submissions.filter(s => s.MaDuAn === p.MaDuAn);
    const isPassed = passedSet.has(p.MaDuAn);
    const isUnlocked = !p.MaDuAnTienQuyet || passedSet.has(p.MaDuAnTienQuyet);
    const latestSub = mySubs[0] || null;
    const bestCodeScore = mySubs.reduce((max, s) => (s.DiemCode !== null && Number(s.DiemCode) > max ? Number(s.DiemCode) : max), -1);
    const bestTotalScore = mySubs.reduce((max, s) => {
      const val = s.TongDiem !== null ? Number(s.TongDiem) : (s.DiemCode !== null ? Number(s.DiemCode) : -1);
      return val > max ? val : max;
    }, -1);

    let statusLabel = 'Đang khóa (DF-02)';
    if (isPassed) {
      const gradedRow = mySubs.find(s => s.TrangThai === 'Đã chốt điểm');
      statusLabel = gradedRow ? 'Hoàn thành' : 'Chờ duyệt Video';
    } else if (!isUnlocked) {
      statusLabel = 'Đang khóa (DF-02)';
    } else if (mySubs.length > 0) {
      statusLabel = latestSub.TrangThai || 'Chưa đạt — Cần sửa code';
    } else {
      statusLabel = 'Đã mở khóa — Sẵn sàng';
    }

    return {
      MaDuAn: p.MaDuAn,
      TenDuAn: p.TenDuAn,
      CapDo: p.CapDo || 'Cơ bản',
      TenLoTrinh: p.TenLoTrinh || null,
      ThuTuHoc: p.ThuTuHoc || null,
      MaDuAnTienQuyet: p.MaDuAnTienQuyet || null,
      TenDuAnTienQuyet: p.TenDuAnTienQuyet || null,
      isUnlocked,
      isPassed,
      statusLabel,
      soLanNop: mySubs.length,
      diemCodeCaoNhat: bestCodeScore >= 0 ? Number(bestCodeScore.toFixed(1)) : null,
      tongDiemCaoNhat: bestTotalScore >= 0 ? Number(bestTotalScore.toFixed(1)) : null,
      lanNopCuoi: latestSub ? latestSub.ThoiGianNop : null,
      nhanXetGV: latestSub ? latestSub.NhanXet : null,
      unlockReason: !p.MaDuAnTienQuyet
        ? 'Dự án cơ bản nền tảng (Mở mặc định)'
        : (isUnlocked
            ? `Đã mở khóa tự động nhờ đạt '${p.TenDuAnTienQuyet}' (DF-02)`
            : `Cần hoàn thành đạt '${p.TenDuAnTienQuyet}' để mở khóa (DF-02)`)
    };
  });

  const tongSoDuAn = Math.max(1, projectProgress.length);
  const soDuAnDat = projectProgress.filter(p => p.isPassed).length;
  const soDuAnDaMoKhoa = projectProgress.filter(p => p.isUnlocked).length;
  const tienTrinhPhanTram = Math.min(100, Math.round((soDuAnDat / tongSoDuAn) * 100));

  const gradedTotals = submissions.filter(s => s.TongDiem !== null && s.TongDiem !== undefined).map(s => Number(s.TongDiem));
  const diemTrungBinh = gradedTotals.length > 0
    ? Number((gradedTotals.reduce((a, b) => a + b, 0) / gradedTotals.length).toFixed(1))
    : 0;

  const soLanNopLoi = submissions.filter(s => s.KetQuaCode === 'Không đạt' || (s.TrangThai && s.TrangThai.includes('Chưa đạt'))).length;
  const lastActivityDate = submissions.reduce((latest, s) => {
    const t = new Date(s.NgayChotDiem || s.ThoiGianNop || 0).getTime();
    return t > latest ? t : latest;
  }, new Date(student.NgayTao || Date.now()).getTime());
  const soNgayKhongTienTrien = Math.max(0, Math.floor((Date.now() - lastActivityDate) / (1000 * 60 * 60 * 24)));
  const biKetBai = (student.TrangThai === 'Đang hoạt động') && (soDuAnDat < tongSoDuAn) && (soNgayKhongTienTrien >= stuckThresholdDays);

  let danhHieu = 'Đang Khởi Động';
  if (tienTrinhPhanTram >= 100) danhHieu = 'Bậc Thầy Robotics';
  else if (tienTrinhPhanTram >= 60) danhHieu = 'Kỹ Sư Thực Hành';
  else if (soDuAnDat >= 1) danhHieu = 'Học Viên Tích Cực';

  const unlockedList = projectProgress.filter(p => p.isUnlocked);
  const capDoCaoNhatMoKhoa = unlockedList.length > 0 ? unlockedList[unlockedList.length - 1].CapDo : 'Cơ bản';
  const duAnTiepTheo = projectProgress.find(p => p.isUnlocked && !p.isPassed) || projectProgress.find(p => !p.isUnlocked) || null;

  return {
    student,
    summary: {
      tongSoDuAn: projectProgress.length,
      soDuAnDat,
      soDuAnDaMoKhoa,
      tienTrinhPhanTram,
      diemTrungBinh,
      tongLuotNop: submissions.length,
      soLanNopLoi,
      soNgayKhongTienTrien,
      biKetBai,
      danhHieu,
      capDoCaoNhatMoKhoa,
      duAnTiepTheo
    },
    projectProgress,
    examHistory: examRes.recordset
  };
}

router.get('/teacher/students/:id/progress', isTeacherOrAdmin, async (req, res) => {
  const studentId = parseInt(req.params.id, 10);
  if (isNaN(studentId)) {
    return res.status(400).json({ success: false, message: 'Mã học sinh không hợp lệ.' });
  }
  const stuckDays = Math.max(1, parseInt(req.query.stuckDays, 10) || 7);
  try {
    const pool = getPool();
    const data = await buildStudentProgressData(pool, studentId, stuckDays);
    if (!data) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy học sinh.' });
    }
    return res.json({ success: true, ...data });
  } catch (err) {
    console.error('Lỗi lấy tiến độ học sinh:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy tiến độ học tập của học sinh.' });
  }
});

router.get('/student/progress', isLoggedIn, async (req, res) => {
  const studentId = parseInt(getStudentId(req), 10);
  if (!studentId) {
    return res.status(401).json({ success: false, message: 'Chưa xác thực tài khoản học sinh.' });
  }
  try {
    const pool = getPool();
    const data = await buildStudentProgressData(pool, studentId);
    if (!data) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ học sinh.' });
    }
    return res.json({ success: true, ...data });
  } catch (err) {
    console.error('Lỗi lấy tiến độ cá nhân học sinh:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi lấy tiến độ cá nhân.' });
  }
});

// =========================================================================
// 10. LUỒNG TỰ ĐỘNG NHẮC NHỞ HỌC SINH QUÁ 7 NGÀY CHƯA LÀM BÀI
// =========================================================================
router.post('/teacher/reminders/run', isTeacherOrAdmin, async (req, res) => {
  try {
    const pool = getPool();
    const thresholdDays = Math.max(1, parseInt(req.body?.stuckDays || req.body?.thresholdDays || 7, 10) || 7);
    const lop = req.body?.lop || 'all';
    const force = Boolean(req.body?.force);

    const summary = await runInactiveStudentReminderSweep(pool, {
      thresholdDays,
      lop,
      force,
      triggerSource: 'teacher'
    });

    return res.json({
      success: true,
      ...summary,
      message: summary.sentCount > 0
        ? `Đã gửi nhắc nhở tự động tới ${summary.sentCount} học sinh quá ${thresholdDays} ngày chưa nộp bài (${summary.emailSentCount} email SMTP).`
        : (summary.totalMatched > 0
            ? `Có ${summary.totalMatched} học sinh quá hạn nhưng đã được nhắc nhở trong 24 giờ gần đây.`
            : `Không có học sinh nào quá ${thresholdDays} ngày chưa làm bài cần nhắc nhở.`)
    });
  } catch (err) {
    console.error('Lỗi chạy luồng nhắc nhở tự động:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi gửi nhắc nhở tự động: ' + err.message });
  }
});

router.post('/teacher/reminders/send/:studentId', isTeacherOrAdmin, async (req, res) => {
  const studentId = parseInt(req.params.studentId, 10);
  if (isNaN(studentId)) {
    return res.status(400).json({ success: false, message: 'Mã học sinh không hợp lệ.' });
  }
  try {
    const pool = getPool();
    const summary = await runInactiveStudentReminderSweep(pool, {
      thresholdDays: 1,
      studentId,
      force: true,
      triggerSource: 'teacher-manual'
    });

    if (summary.sentCount === 0) {
      return res.status(400).json({
        success: false,
        message: 'Học sinh đã hoàn thành toàn bộ dự án hoặc mới hoạt động trong hôm nay.'
      });
    }

    const item = summary.remindedStudents[0];
    return res.json({
      success: true,
      ...summary,
      message: `Đã gửi thông báo nhắc làm bài tới ${item.HoTen} (${item.MaDinhDanhHS || '#' + studentId})!`
    });
  } catch (err) {
    console.error('Lỗi gửi nhắc nhở tới học sinh:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi gửi nhắc nhở: ' + err.message });
  }
});

router.get('/teacher/reminders/history', isTeacherOrAdmin, async (req, res) => {
  try {
    const pool = getPool();
    const resHist = await pool.request().query(`
      SELECT TOP 40
        h.MaHoTro, h.MaNguoiDung, h.TieuDe, h.NoiDung, h.MucDoUuTien, h.TrangThai,
        FORMAT(h.NgayTao, 'dd/MM/yyyy HH:mm') AS NgayTaoFmt, h.NgayTao,
        nd.HoTen, nd.Email, nd.Lop, nd.MaDinhDanhHS
      FROM HoTroThongBao h
      JOIN NguoiDung nd ON h.MaNguoiDung = nd.MaNguoiDung
      WHERE h.LoaiThongTin = N'Nhắc nhở tự động'
      ORDER BY h.MaHoTro DESC
    `);
    return res.json({ success: true, reminders: resHist.recordset });
  } catch (err) {
    console.error('Lỗi tải lịch sử nhắc nhở:', err);
    return res.status(500).json({ success: false, message: 'Lỗi server khi tải lịch sử nhắc nhở.' });
  }
});

router.buildStudentProgressData = buildStudentProgressData;
module.exports = router;
