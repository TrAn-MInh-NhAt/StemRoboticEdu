$Host.UI.RawUI.WindowTitle = "STEM Robotic Edu - Control Panel (Port 80 & 5000)"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# Xác định thư mục gốc dự án theo đường dẫn động của Script
$scriptDir = $PSScriptRoot
if (-not $scriptDir) { $scriptDir = (Get-Item .).FullName }

function Stop-AllServices {
    Write-Host "`n[!] Dang tat Web Server (Port 80/443), May cham (Port 5000) va ngat Link Public..." -ForegroundColor Yellow
    foreach ($p in @($script:sshProc, $script:cfProc, $script:webProc, $script:judgeProc)) {
        if ($p -and !$p.HasExited) {
            cmd /c "taskkill /F /T /PID $($p.Id) >nul 2>&1"
        }
    }
    Get-NetTCPConnection -LocalPort 80, 443, 5000 -ErrorAction SilentlyContinue | ForEach-Object {
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
    Write-Host "[✓] DA DONG SACH CONG 80, 443 & 5000!" -ForegroundColor Green
}

function Test-PublicUrlReady {
    param([string]$Url)
    if (-not $Url) { return $false }
    try {
        $hostName = ([uri]$Url).Host
        # Kiểm tra DNS trực tiếp qua 1.1.1.1 để tránh làm Windows cache lỗi NXDOMAIN quá sớm
        $dnsOk = Resolve-DnsName -Name $hostName -Server "1.1.1.1" -DnsOnly -ErrorAction SilentlyContinue |
                 Where-Object { $_.Type -in @('A', 'AAAA', 'CNAME') }
        if (-not $dnsOk) { return $false }

        ipconfig /flushdns >$null 2>&1
        $code = & curl.exe -s -o NUL -w "%{http_code}" --max-time 6 $Url 2>$null
        if ($code -match "^(200|301|302|304)$") {
            return $true
        }
    } catch {}
    return $false
}

try {
    Clear-Host
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "       STEM ROBOTIC EDU - HE THONG DIEU KHIEN TAP TRUNG   " -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "Thu muc goc: $scriptDir" -ForegroundColor DarkGray

    # Dọn sạch cổng trước khi bật
    Get-NetTCPConnection -LocalPort 80, 443, 5000 -ErrorAction SilentlyContinue | ForEach-Object {
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }

    # 1. Bật đồng thời Judge Engine (Port 5000) & Web Server Node.js (Port 80 & 443)
    Write-Host "`n[1/2] Dang khoi dong Web Server (Port 80/443) & May cham (Port 5000)..." -ForegroundColor Gray
    $pyExe = "python"
    if (Test-Path "$scriptDir\venv\Scripts\python.exe") { 
        $pyExe = "$scriptDir\venv\Scripts\python.exe" 
    } elseif (Test-Path "$scriptDir\judge_engine\venv\Scripts\python.exe") { 
        $pyExe = "$scriptDir\judge_engine\venv\Scripts\python.exe" 
    }
    $script:judgeProc = Start-Process -FilePath $pyExe -ArgumentList "-m uvicorn main:app --host 0.0.0.0 --port 5000" -WorkingDirectory "$scriptDir\judge_engine" -WindowStyle Hidden -PassThru
    $script:webProc = Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory "$scriptDir\server" -WindowStyle Hidden -PassThru

    # Chờ rất nhanh (poll mỗi 250ms, tối đa 6s) để localhost mở được ngay lập tức
    for ($w = 0; $w -lt 24; $w++) {
        Start-Sleep -Milliseconds 250
        $localCode = & curl.exe -s -o NUL -w "%{http_code}" --max-time 1 "http://localhost" 2>$null
        if ($localCode -eq "200") { break }
    }

    Write-Host "`n----------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host " TRANG THAI: LOCALHOST DA SAN SANG (PORT 80, 443 & 5000)" -ForegroundColor Green
    Write-Host " - Link HTTP cuc bo  : http://localhost" -ForegroundColor White
    Write-Host " - Link HTTPS cuc bo : https://localhost" -ForegroundColor White
    Start-Process "http://localhost" -ErrorAction SilentlyContinue

    # 2. Mở nền các kênh Public không chặn thao tác (localhost.run tức thì + Cloudflare)
    Write-Host "`n[2/2] Dang mo kenh Public chay nen (se tu dong bao & copy link khi san sang)..." -ForegroundColor Yellow

    $sshLog = "$env:TEMP\stem_lhr_tunnel.log"
    if (Test-Path $sshLog) { Remove-Item $sshLog -Force -ErrorAction SilentlyContinue }
    if (Get-Command ssh -ErrorAction SilentlyContinue) {
        $script:sshProc = Start-Process -FilePath "ssh" -ArgumentList "-o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -o BatchMode=yes -o ServerAliveInterval=30 -R 80:localhost:80 nokey@localhost.run" -RedirectStandardOutput $sshLog -WindowStyle Hidden -PassThru
    }

    $cfExe = "$scriptDir\cloudflared.exe"
    if (-not (Test-Path $cfExe)) {
        Write-Host "  -> Chua co cloudflared.exe, dang tai tu dong..." -ForegroundColor DarkGray
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile $cfExe -UseBasicParsing -TimeoutSec 60
        } catch {
            Write-Host "  -> Khong tai duoc cloudflared.exe ($($_.Exception.Message))." -ForegroundColor DarkYellow
        }
    }

    $cfLog = "$env:TEMP\stem_cf_tunnel.log"
    if (Test-Path $cfExe) {
        if (Test-Path $cfLog) { Remove-Item $cfLog -Force -ErrorAction SilentlyContinue }
        $script:cfProc = Start-Process -FilePath $cfExe -ArgumentList "tunnel --url http://localhost:80" -WorkingDirectory $scriptDir -RedirectStandardError $cfLog -WindowStyle Hidden -PassThru
    }

    # Kích hoạt Watchdog giám sát toàn bộ tiến trình con + 3 cổng khi bấm [X]
    $pidList = (@($script:judgeProc.Id, $script:webProc.Id, $script:cfProc.Id, $script:sshProc.Id) | Where-Object { $_ }) -join ','
    $watchScript = @"
Wait-Process -Id $PID -ErrorAction SilentlyContinue
foreach (`$id in @($pidList)) {
    cmd /c "taskkill /F /T /PID `$id >nul 2>&1"
}
Get-NetTCPConnection -LocalPort 80, 443, 5000 -ErrorAction SilentlyContinue | ForEach-Object {
    Stop-Process -Id `$_.OwningProcess -Force -ErrorAction SilentlyContinue
}
"@
    $encodedCmd = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($watchScript))
    Start-Process -FilePath "powershell.exe" -ArgumentList "-NoProfile -WindowStyle Hidden -EncodedCommand $encodedCmd" -WindowStyle Hidden

    Write-Host "----------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host ">>> Bam phim [ENTER] hoac dau [X] bat ky luc nao de TAT HE THONG <<<" -ForegroundColor Yellow

    # Vòng lặp chờ không chặn: vừa lắng nghe phím [ENTER], vừa tự thông báo link Public khi sẵn sàng
    $instantUrl = $null
    $instantAnnounced = $false
    $cfUrl = $null
    $cfAnnounced = $false
    $tick = 0
    $userRequestedExit = $false

    while ($true) {
        try {
            if ([Console]::KeyAvailable) {
                $key = [Console]::ReadKey($true)
                if ($key.Key -eq [Console]::Enter) {
                    $userRequestedExit = $true
                    break
                }
            }
        } catch {
            Read-Host | Out-Null
            $userRequestedExit = $true
            break
        }

        # Kiểm tra kênh nhanh localhost.run mỗi ~1s
        if (-not $instantAnnounced -and ($tick % 4 -eq 0) -and (Test-Path $sshLog)) {
            $sshOut = Get-Content $sshLog -Raw -ErrorAction SilentlyContinue
            if ($sshOut -match "(https://[a-zA-Z0-9.-]+\.lhr\.life)") {
                $candUrl = $matches[1]
                if (Test-PublicUrlReady -Url $candUrl) {
                    $instantUrl = $candUrl
                    $instantAnnounced = $true
                    Set-Clipboard -Value $instantUrl -ErrorAction SilentlyContinue
                    Write-Host "`n[✓] Link Public tuc thi (200 OK - Da copy Clipboard): $instantUrl" -ForegroundColor Cyan
                }
            }
        }

        # Kiểm tra kênh Cloudflare mỗi ~3s
        if (-not $cfAnnounced -and ($tick % 12 -eq 0) -and (Test-Path $cfLog)) {
            if (-not $cfUrl) {
                $cfOut = Get-Content $cfLog -Raw -ErrorAction SilentlyContinue
                if ($cfOut -match "(https://[a-zA-Z0-9-]+\.trycloudflare\.com)") {
                    $cfUrl = $matches[1]
                    Write-Host "  -> Da xin ten mien Cloudflare: $cfUrl (dang cho DNS dong bo...)" -ForegroundColor DarkGray
                }
            }
            if ($cfUrl -and (Test-PublicUrlReady -Url $cfUrl)) {
                $cfAnnounced = $true
                Set-Clipboard -Value $cfUrl -ErrorAction SilentlyContinue
                Write-Host "`n[✓] Link Cloudflare da san sang (200 OK - Da copy Clipboard): $cfUrl" -ForegroundColor Green
            }
        }

        if ($instantAnnounced -and ($cfAnnounced -or -not (Test-Path $cfExe))) {
            break
        }

        Start-Sleep -Milliseconds 250
        $tick++
        if ($tick -ge 720) { break }
    }

    if (-not $userRequestedExit) {
        Read-Host | Out-Null
    }
}
finally {
    Stop-AllServices
}
