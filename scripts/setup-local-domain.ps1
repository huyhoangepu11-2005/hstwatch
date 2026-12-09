# ============================================================
# HSTWATCH — THIẾT LẬP TÊN MIỀN NỘI BỘ HSTWATCH.local (1 CHẠM)
# Chạy PowerShell với quyền Administrator:
#   powershell -ExecutionPolicy Bypass -File .\scripts\setup-local-domain.ps1
# ============================================================

$ErrorActionPreference = "Stop"

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "Vui long mo PowerShell bang 'Run as Administrator' roi chay lai script nay!" -ForegroundColor Red
  exit 1
}

$hostsPath = "$env:SystemRoot\System32\drivers\etc\hosts"
$markerStart = "# >>> HSTWATCH LOCAL DOMAINS >>>"
$markerEnd   = "# <<< HSTWATCH LOCAL DOMAINS <<<"

$block = @"
$markerStart
127.0.0.1 hstwatch.local
127.0.0.1 www.hstwatch.local
127.0.0.1 admin.hstwatch.local
$markerEnd
"@

$content = Get-Content -Path $hostsPath -Raw
if ($content -match [regex]::Escape($markerStart)) {
  $pattern = "(?s)" + [regex]::Escape($markerStart) + ".*?" + [regex]::Escape($markerEnd)
  $updated = [regex]::Replace($content, $pattern, $block)
  Set-Content -Path $hostsPath -Value $updated -Encoding ASCII
  Write-Host "Da cap nhat ten mien HSTWATCH.local va admin.hstwatch.local trong Windows hosts!" -ForegroundColor Green
} else {
  Add-Content -Path $hostsPath -Value "`r`n$block"
  Write-Host "Da dang ky thanh cong ten mien HSTWATCH.local vao Windows hosts!" -ForegroundColor Green
}

ipconfig /flushdns | Out-Null

Write-Host ""
Write-Host "Truy cap ngay tren trinh duyet:" -ForegroundColor Cyan
Write-Host "  - Trang Khach hang (HTTP) : http://HSTWATCH.local:5001"
Write-Host "  - Trang Khach hang (HTTPS): https://HSTWATCH.local:5443"
Write-Host "  - Cong Quan tri   (HTTP)  : http://admin.HSTWATCH.local:5002"
Write-Host "  - Cong Quan tri   (HTTPS) : https://admin.HSTWATCH.local:5444"
