/**
 * Hệ thống Học tập STEM Robotic cấp Trung học
 * Tệp Unit Test độc lập cho chức năng chấm điểm bài nộp tự động (XLBN.02 - XLBN.03)
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

// =============================================================================
// PHẦN 1: CẤU HÌNH ĐIỀU KIỆN & HÀM NGHIỆP VỤ CẦN KIỂM THỬ (evaluateCodeSubmission)
// =============================================================================

// Giới hạn thời gian chạy tối đa mặc định cho mỗi Test Case (ms)
const DEFAULT_TIME_LIMIT_MS = 3000;
// Ngưỡng điểm đạt tối thiểu mặc định trên thang điểm 10
const DEFAULT_PASS_THRESHOLD = 8.0;

/**
 * Đánh giá kết quả kiểm thử bài nộp mã nguồn (XLBN.02 - XLBN.03 - KQBN.01)
 * @param {Object} baiNop - Thông tin định danh bài nộp (MaBaiNop, MaHocSinh, MaBaiTap)
 * @param {Array} danhSachKetQuaTest - Danh sách kết quả chạy từng Test Case
 * @param {Object} cauHinh - Cấu hình tùy chọn (gioiHanThoiGian_ms, nguongDiemDat)
 * @returns {Object} Kết quả đánh giá tổng hợp bài nộp
 */
function evaluateCodeSubmission(baiNop, danhSachKetQuaTest, cauHinh = {}) {
  // Bước 1 (Validation): Kiểm tra thông tin bài nộp và tính hợp lệ của bộ Test Case
  if (
    !baiNop ||
    typeof baiNop !== 'object' ||
    !baiNop.MaBaiNop ||
    (typeof baiNop.MaBaiNop === 'string' && baiNop.MaBaiNop.trim() === '') ||
    !baiNop.MaHocSinh ||
    (typeof baiNop.MaHocSinh === 'string' && baiNop.MaHocSinh.trim() === '') ||
    !baiNop.MaBaiTap ||
    (typeof baiNop.MaBaiTap === 'string' && baiNop.MaBaiTap.trim() === '')
  ) {
    throw new Error('Thieu thong tin dinh danh bai nop');
  }

  if (!Array.isArray(danhSachKetQuaTest) || danhSachKetQuaTest.length === 0) {
    throw new Error('Danh sach ket qua Test Case khong duoc rong');
  }

  let tongTrongSo = 0;
  for (const item of danhSachKetQuaTest) {
    if (typeof item.ThoiGianChay_ms !== 'number' || item.ThoiGianChay_ms < 0) {
      throw new Error('ThoiGianChay_ms khong duoc nho hon 0');
    }
    if (typeof item.TrongSoDiem !== 'number' || item.TrongSoDiem < 0) {
      throw new Error('TrongSoDiem khong duoc nho hon 0');
    }
    tongTrongSo += item.TrongSoDiem;
  }

  if (tongTrongSo <= 0) {
    throw new Error('Tong TrongSoDiem cua bo Test Case phai lon hon 0');
  }

  // Bước 2 (Kiểm soát Time Limit Exceeded & Trạng thái từng Test Case)
  const gioiHanThoiGian_ms =
    typeof cauHinh.gioiHanThoiGian_ms === 'number'
      ? cauHinh.gioiHanThoiGian_ms
      : DEFAULT_TIME_LIMIT_MS;

  const nguongDiemDat =
    typeof cauHinh.nguongDiemDat === 'number'
      ? cauHinh.nguongDiemDat
      : DEFAULT_PASS_THRESHOLD;

  let trongSoDat = 0;
  let coQuaThoiGian = false;
  let coLoiThucThi = false;
  const DanhSachLogLoi = [];
  const ChiTietKetQua = [];

  for (const item of danhSachKetQuaTest) {
    const maTC = item.MaTestCase || 'UNKNOWN_TC';
    let datTestCase = false;

    if (item.ThoiGianChay_ms > gioiHanThoiGian_ms) {
      coQuaThoiGian = true;
      DanhSachLogLoi.push(
        `[${maTC}] Time Limit Exceeded: Thoi gian chay ${item.ThoiGianChay_ms}ms vuot qua gioi han ${gioiHanThoiGian_ms}ms`
      );
    }

    if (item.TrangThai === 'Error') {
      coLoiThucThi = true;
      const chiTietLoi = item.LogLoi ? item.LogLoi : 'Runtime/Syntax Error';
      DanhSachLogLoi.push(`[${maTC}] ${chiTietLoi}`);
    } else if (item.TrangThai === 'Fail') {
      const chiTietLoi = item.LogLoi ? item.LogLoi : 'Ket qua khong khop';
      DanhSachLogLoi.push(`[${maTC}] ${chiTietLoi}`);
    } else if (item.TrangThai === 'Pass' && item.ThoiGianChay_ms <= gioiHanThoiGian_ms) {
      datTestCase = true;
      trongSoDat += item.TrongSoDiem;
    }

    ChiTietKetQua.push({
      MaTestCase: maTC,
      TrangThai: item.TrangThai,
      ThoiGianChay_ms: item.ThoiGianChay_ms,
      TrongSoDiem: item.TrongSoDiem,
      Dat: datTestCase
    });
  }

  // Bước 3 (Tính điểm & Điều hướng trạng thái bài nộp)
  const DiemTong = Math.round((trongSoDat / tongTrongSo) * 10 * 100) / 100;
  const DatDieuKienCode = !coQuaThoiGian && !coLoiThucThi && DiemTong >= nguongDiemDat;
  const TrangThaiBaiNop = DatDieuKienCode ? 'CHO_DUYET_VIDEO' : 'CAN_SUA_CODE';
  const BuocTiepTheo = DatDieuKienCode
    ? 'KQBN.01_KIEM_DUYET_VIDEO'
    : 'XLBN.03_SUA_VA_NOP_LAI';

  return {
    MaBaiNop: baiNop.MaBaiNop,
    MaHocSinh: baiNop.MaHocSinh,
    MaBaiTap: baiNop.MaBaiTap,
    DiemTong,
    DatDieuKienCode,
    TrangThaiBaiNop,
    BuocTiepTheo,
    DanhSachLogLoi,
    ChiTietKetQua
  };
}

// =============================================================================
// PHẦN 2: BỘ 10 CA KIỂM THỬ ĐƠN VỊ (UT-01 ĐẾN UT-10)
// =============================================================================

describe('Hệ thống Học tập STEM Robotic cấp Trung học - Unit Test evaluateCodeSubmission (XLBN.02 - XLBN.03)', () => {
  it('UT-01: Đạt 100% Test Case (trọng số 30, 30, 40; thời gian 250, 320, 410ms) -> DiemTong = 10, TrangThaiBaiNop = CHO_DUYET_VIDEO', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_001',
      MaHocSinh: 'HS_001',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 30, ThoiGianChay_ms: 250, TrangThai: 'Pass' },
      { MaTestCase: 'TC_02', TrongSoDiem: 30, ThoiGianChay_ms: 320, TrangThai: 'Pass' },
      { MaTestCase: 'TC_03', TrongSoDiem: 40, ThoiGianChay_ms: 410, TrangThai: 'Pass' }
    ];

    // Act (Gọi hàm xử lý)
    const ketQua = evaluateCodeSubmission(baiNop, danhSachKetQuaTest);

    // Assert (Kiểm tra kết quả)
    assert.equal(ketQua.DiemTong, 10);
    assert.equal(ketQua.DatDieuKienCode, true);
    assert.equal(ketQua.TrangThaiBaiNop, 'CHO_DUYET_VIDEO');
    assert.equal(ketQua.BuocTiepTheo, 'KQBN.01_KIEM_DUYET_VIDEO');
    assert.equal(ketQua.DanhSachLogLoi.length, 0);
  });

  it('UT-02: Biên hợp lệ đạt đúng ngưỡng 8.0 (TC_01 Pass 80đ, TC_02 Fail 20đ) -> DiemTong = 8, DatDieuKienCode = true, TrangThaiBaiNop = CHO_DUYET_VIDEO', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_002',
      MaHocSinh: 'HS_002',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 80, ThoiGianChay_ms: 300, TrangThai: 'Pass' },
      { MaTestCase: 'TC_02', TrongSoDiem: 20, ThoiGianChay_ms: 200, TrangThai: 'Fail', LogLoi: 'Sai lech goc quay dong co' }
    ];

    // Act (Gọi hàm xử lý)
    const ketQua = evaluateCodeSubmission(baiNop, danhSachKetQuaTest);

    // Assert (Kiểm tra kết quả)
    assert.equal(ketQua.DiemTong, 8);
    assert.equal(ketQua.DatDieuKienCode, true);
    assert.equal(ketQua.TrangThaiBaiNop, 'CHO_DUYET_VIDEO');
    assert.equal(ketQua.BuocTiepTheo, 'KQBN.01_KIEM_DUYET_VIDEO');
  });

  it('UT-03: Biên dưới ngưỡng đạt 7.9 < 8.0 (TC_01 Pass 79đ, TC_02 Fail 21đ) -> DiemTong = 7.9, DatDieuKienCode = false, TrangThaiBaiNop = CAN_SUA_CODE', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_003',
      MaHocSinh: 'HS_003',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 79, ThoiGianChay_ms: 400, TrangThai: 'Pass' },
      { MaTestCase: 'TC_02', TrongSoDiem: 21, ThoiGianChay_ms: 220, TrangThai: 'Fail', LogLoi: 'Toc do banh xe khong dong deu' }
    ];

    // Act (Gọi hàm xử lý)
    const ketQua = evaluateCodeSubmission(baiNop, danhSachKetQuaTest);

    // Assert (Kiểm tra kết quả)
    assert.equal(ketQua.DiemTong, 7.9);
    assert.equal(ketQua.DatDieuKienCode, false);
    assert.equal(ketQua.TrangThaiBaiNop, 'CAN_SUA_CODE');
    assert.equal(ketQua.BuocTiepTheo, 'XLBN.03_SUA_VA_NOP_LAI');
  });

  it('UT-04: Quá thời gian chạy (TC_02 Pass nhưng ThoiGianChay_ms = 3500 > 3000) -> hủy điểm TC_02, DiemTong = 5, DanhSachLogLoi chứa Time Limit Exceeded, TrangThaiBaiNop = CAN_SUA_CODE', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_004',
      MaHocSinh: 'HS_004',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 50, ThoiGianChay_ms: 500, TrangThai: 'Pass' },
      { MaTestCase: 'TC_02', TrongSoDiem: 50, ThoiGianChay_ms: 3500, TrangThai: 'Pass' }
    ];

    // Act (Gọi hàm xử lý)
    const ketQua = evaluateCodeSubmission(baiNop, danhSachKetQuaTest);

    // Assert (Kiểm tra kết quả)
    assert.equal(ketQua.DiemTong, 5);
    assert.equal(ketQua.DatDieuKienCode, false);
    assert.equal(ketQua.TrangThaiBaiNop, 'CAN_SUA_CODE');
    assert.equal(ketQua.BuocTiepTheo, 'XLBN.03_SUA_VA_NOP_LAI');
    assert.ok(ketQua.DanhSachLogLoi.some((log) => log.includes('Time Limit Exceeded')));
  });

  it('UT-05: Lỗi biên dịch / Runtime Error (TrangThai = Error, LogLoi = SyntaxError at line 12) -> DiemTong = 0, DanhSachLogLoi chứa SyntaxError at line 12, TrangThaiBaiNop = CAN_SUA_CODE', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_005',
      MaHocSinh: 'HS_005',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      {
        MaTestCase: 'TC_01',
        TrongSoDiem: 100,
        ThoiGianChay_ms: 80,
        TrangThai: 'Error',
        LogLoi: 'SyntaxError at line 12'
      }
    ];

    // Act (Gọi hàm xử lý)
    const ketQua = evaluateCodeSubmission(baiNop, danhSachKetQuaTest);

    // Assert (Kiểm tra kết quả)
    assert.equal(ketQua.DiemTong, 0);
    assert.equal(ketQua.DatDieuKienCode, false);
    assert.equal(ketQua.TrangThaiBaiNop, 'CAN_SUA_CODE');
    assert.equal(ketQua.BuocTiepTheo, 'XLBN.03_SUA_VA_NOP_LAI');
    assert.ok(ketQua.DanhSachLogLoi.some((log) => log.includes('SyntaxError at line 12')));
  });

  it('UT-06: Làm tròn 2 chữ số thập phân với trọng số lẻ (1/3 TC Pass, mỗi TC 10đ, cấu hình nguongDiemDat: 5.0) -> DiemTong = 3.33, TrangThaiBaiNop = CAN_SUA_CODE', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_006',
      MaHocSinh: 'HS_006',
      MaBaiTap: 'BT_ROBOT_02'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 10, ThoiGianChay_ms: 150, TrangThai: 'Pass' },
      { MaTestCase: 'TC_02', TrongSoDiem: 10, ThoiGianChay_ms: 180, TrangThai: 'Fail', LogLoi: 'Cam bien hong ngoai sai nguong' },
      { MaTestCase: 'TC_03', TrongSoDiem: 10, ThoiGianChay_ms: 160, TrangThai: 'Fail', LogLoi: 'Khong dung dung vat can' }
    ];
    const cauHinh = { nguongDiemDat: 5.0 };

    // Act (Gọi hàm xử lý)
    const ketQua = evaluateCodeSubmission(baiNop, danhSachKetQuaTest, cauHinh);

    // Assert (Kiểm tra kết quả)
    assert.equal(ketQua.DiemTong, 3.33);
    assert.equal(ketQua.DatDieuKienCode, false);
    assert.equal(ketQua.TrangThaiBaiNop, 'CAN_SUA_CODE');
    assert.equal(ketQua.BuocTiepTheo, 'XLBN.03_SUA_VA_NOP_LAI');
  });

  it('UT-07: Validation — Thiếu MaBaiNop (chuỗi rỗng) -> ném lỗi Thieu thong tin dinh danh bai nop', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: '',
      MaHocSinh: 'HS_007',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 100, ThoiGianChay_ms: 100, TrangThai: 'Pass' }
    ];

    // Act (Gọi hàm xử lý) & Assert (Kiểm tra kết quả)
    assert.throws(
      () => evaluateCodeSubmission(baiNop, danhSachKetQuaTest),
      { message: 'Thieu thong tin dinh danh bai nop' }
    );
  });

  it('UT-08: Validation — Mảng danhSachKetQuaTest rỗng [] -> ném lỗi Danh sach ket qua Test Case khong duoc rong', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_008',
      MaHocSinh: 'HS_008',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [];

    // Act (Gọi hàm xử lý) & Assert (Kiểm tra kết quả)
    assert.throws(
      () => evaluateCodeSubmission(baiNop, danhSachKetQuaTest),
      { message: 'Danh sach ket qua Test Case khong duoc rong' }
    );
  });

  it('UT-09: Validation — Thời gian chạy âm (ThoiGianChay_ms = -50) -> ném lỗi ThoiGianChay_ms khong duoc nho hon 0', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_009',
      MaHocSinh: 'HS_009',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 100, ThoiGianChay_ms: -50, TrangThai: 'Pass' }
    ];

    // Act (Gọi hàm xử lý) & Assert (Kiểm tra kết quả)
    assert.throws(
      () => evaluateCodeSubmission(baiNop, danhSachKetQuaTest),
      { message: 'ThoiGianChay_ms khong duoc nho hon 0' }
    );
  });

  it('UT-10: Validation — Tổng trọng số điểm bằng 0 (TrongSoDiem = 0) -> ném lỗi Tong TrongSoDiem cua bo Test Case phai lon hon 0', () => {
    // Arrange (Dữ liệu đầu vào)
    const baiNop = {
      MaBaiNop: 'BN_010',
      MaHocSinh: 'HS_010',
      MaBaiTap: 'BT_ROBOT_01'
    };
    const danhSachKetQuaTest = [
      { MaTestCase: 'TC_01', TrongSoDiem: 0, ThoiGianChay_ms: 100, TrangThai: 'Pass' },
      { MaTestCase: 'TC_02', TrongSoDiem: 0, ThoiGianChay_ms: 120, TrangThai: 'Pass' }
    ];

    // Act (Gọi hàm xử lý) & Assert (Kiểm tra kết quả)
    assert.throws(
      () => evaluateCodeSubmission(baiNop, danhSachKetQuaTest),
      { message: 'Tong TrongSoDiem cua bo Test Case phai lon hon 0' }
    );
  });
});
