@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ========================================================================
echo        STEM ROBOTIC EDU - CAI DAT HE THONG TU DONG 1-CLICK (WINDOWS)
echo ========================================================================
echo.

:: 1. Kiem tra Node.js
where node >nul 2>&1
if errorlevel 1 (
    echo [LOI] May tinh chua cai dat Node.js!
    echo       Vui long tai va cai dat Node.js v18/v20 LTS tai: https://nodejs.org/
    goto :END_FAIL
)
for /f "delims=" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Da phat hien Node.js: %NODE_VER%

:: 2. Kiem tra Python
where python >nul 2>&1
if errorlevel 1 (
    echo [LOI] May tinh chua cai dat Python 3!
    echo       Vui long tai Python 3.10+ tai: https://www.python.org/downloads/
    echo       Luu y tich chon "Add Python to PATH" khi cai dat.
    goto :END_FAIL
)
for /f "delims=" %%v in ('python --version') do set PY_VER=%%v
echo [OK] Da phat hien Python: %PY_VER%

:: 3. Tu dong tao tep .env tu .env.example neu chua co
echo.
echo [Buoc 1/5] Kiem tra tep cau hinh moi truong (.env)...
if not exist ".env" (
    if exist ".env.example" (
        copy /Y ".env.example" ".env" >nul
        echo [OK] Da tu dong tao .env tu .env.example ^(mac dinh ket noi localhost\SQLEXPRESS^).
    ) else (
        echo [LOI] Khong tim thay tep .env.example!
        goto :END_FAIL
    )
) else (
    echo [OK] Tep .env da ton tai, giu nguyen cau hinh hien tai.
)

:: 4. Cai dat thu vien Node.js trong server/
echo.
echo [Buoc 2/5] Cai dat cac goi thu vien Node.js trong thu muc server\...
pushd server
call npm install --no-audit --no-fund
if errorlevel 1 (
    popd
    echo [LOI] Cai dat npm trong server\ that bai!
    goto :END_FAIL
)
popd
echo [OK] Da cai dat xong thu vien Node.js!

:: 5. Tao moi truong ao Python va cai thu vien Judge Engine
echo.
echo [Buoc 3/5] Thiet lap moi truong ao Python cho May cham ^(judge_engine\venv^)...
if not exist "judge_engine\venv\Scripts\python.exe" (
    python -m venv "judge_engine\venv"
    if errorlevel 1 (
        echo [LOI] Khong the tao moi truong ao Python judge_engine\venv!
        goto :END_FAIL
    )
)
"judge_engine\venv\Scripts\pip.exe" install --quiet -r "judge_engine\requirements.txt"
if errorlevel 1 (
    echo [LOI] Cai dat thu vien Python trong judge_engine\requirements.txt that bai!
    goto :END_FAIL
)
echo [OK] Da cai dat xong Judge Engine ^(FastAPI + Uvicorn^)!

:: 6. Khoi tao CSDL SQL Server StemRoboticDB_V2 (neu co sqlcmd)
echo.
echo [Buoc 4/5] Kiem tra va khoi tao CSDL SQL Server ^(StemRoboticDB_V2^)...
where sqlcmd >nul 2>&1
if errorlevel 1 (
    echo [CANH BAO] Khong tim thay cong cu sqlcmd tren may tinh.
    echo            Vui long mo SQL Server Management Studio ^(SSMS^), mo tep:
    echo            "%~dp0database_schema.sql" va nhan Execute ^(F5^) de tao CSDL.
) else (
    sqlcmd -S "localhost\SQLEXPRESS" -E -d "StemRoboticDB_V2" -Q "SET NOCOUNT ON; IF OBJECT_ID('dbo.NguoiDung','U') IS NOT NULL SELECT 1 ELSE RAISERROR('MISSING',16,1)" >nul 2>&1
    if errorlevel 1 (
        echo [INFO] Dang chay database_schema.sql de khoi tao CSDL StemRoboticDB_V2...
        sqlcmd -S "localhost\SQLEXPRESS" -E -i "database_schema.sql"
        if errorlevel 1 (
            echo [CANH BAO] Khong the chay sqlcmd tu dong voi localhost\SQLEXPRESS.
            echo            Hay kiem tra dich vu SQL Server ^(SQLEXPRESS^) da bat chua,
            echo            hoac mo database_schema.sql trong SSMS va nhan Execute ^(F5^).
        ) else (
            echo [OK] Da tao thanh cong CSDL StemRoboticDB_V2!
        )
    ) else (
        echo [OK] CSDL StemRoboticDB_V2 da ton tai va san sang.
    )
)

:: 7. Nap du lieu mau (lo trinh, hoc lieu, du an, TestCase, tai khoan mau)
echo.
echo [Buoc 5/5] Dang nap du lieu mau he thong ^(seed_full_curriculum va seed_team_data^)...
node "server\seed_full_curriculum.js"
if errorlevel 1 (
    echo [CANH BAO] Khong the nap seed_full_curriculum.js. Kiem tra lai cau hinh ket noi SQL Server trong tep .env!
)
node "server\seed_team_data.js"
if errorlevel 1 (
    echo [CANH BAO] Khong the nap seed_team_data.js. Kiem tra lai cau hinh ket noi SQL Server trong tep .env!
)
node "server\scripts\migrate_v41_requirements.js"
if errorlevel 1 (
    echo [CANH BAO] Khong the chay migrate_v41_requirements.js ^(chuan hoa ma AD.00 / GV.01 / HS.XXXXX^).
)

echo.
echo ========================================================================
echo        CAI DAT HOAN TAT!
echo   - Nhan dup tep "Start_STEM_Robotic.bat" de mo trang web http://localhost
echo   - Hoac nhan dup "Tao_Icon_Desktop.bat" de tao loi tat ngoai Desktop.
echo ========================================================================
echo.
if /I not "%~1"=="--no-pause" pause
exit /b 0

:END_FAIL
echo.
echo [THAT BAI] Qua trinh cai dat gap loi. Vui long kiem tra thong bao phia tren.
if /I not "%~1"=="--no-pause" pause
exit /b 1
