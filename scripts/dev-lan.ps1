$ErrorActionPreference = "Stop"

$ip = (Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object {
    $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Docker' -and
    $_.IPAddress -notlike '169.254.*' -and
    $_.IPAddress -notlike '127.*'
  } |
  Sort-Object InterfaceMetric |
  Select-Object -First 1).IPAddress

if (-not $ip) {
  $ip = "localhost"
}

$env:CLIENT_ORIGIN = "http://${ip}:5173,http://localhost:5173"
$env:VITE_SERVER_URL = "http://${ip}:3001"

Write-Host ""
Write-Host "UNO Archive LAN dev mode" -ForegroundColor Yellow
Write-Host "  Desktop URL : http://localhost:5173" -ForegroundColor Cyan
Write-Host "  Phone URL   : http://${ip}:5173" -ForegroundColor Green
Write-Host "  Server URL  : http://${ip}:3001" -ForegroundColor DarkGray
Write-Host ""

npx concurrently -n server,client -c blue,green `
  "npm run dev -w server" `
  "npx vite --host 0.0.0.0 -c client/vite.config.ts client"
