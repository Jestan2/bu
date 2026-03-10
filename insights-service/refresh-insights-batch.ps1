param(
  [string]$BaseUrl = "https://insights-service-1097208953477.us-central1.run.app",
  [int]$PageSize = 80,
  [int]$ScanLimit = 400,
  [int]$PauseMs = 250,
  [int]$MaxItems = 0
)

$ErrorActionPreference = "Stop"

$listUrl = "$BaseUrl/v1/businesses?pageSize=$PageSize&scanLimit=$ScanLimit&rankBy=health_score&rankOrder=desc&paymentFilter=all&actionRequiredOnly=false"
Write-Host "Loading businesses from: $listUrl"
$listResp = Invoke-RestMethod -Uri $listUrl -Method Get
$items = @($listResp.items)

if ($MaxItems -gt 0) {
  $items = $items | Select-Object -First $MaxItems
}

Write-Host "Refreshing $($items.Count) businesses..."
$ok = 0
$failed = 0

foreach ($item in $items) {
  $id = $item.id
  if (-not $id) { continue }
  $refreshUrl = "$BaseUrl/v1/businesses/$id/insights/refresh"
  try {
    Invoke-RestMethod -Uri $refreshUrl -Method Post -ContentType "application/json" -Body "{}" | Out-Null
    $ok += 1
    Write-Host "[OK] $id"
  } catch {
    $failed += 1
    Write-Host "[FAIL] $id -> $($_.Exception.Message)"
  }
  Start-Sleep -Milliseconds $PauseMs
}

Write-Host "Done. success=$ok failed=$failed"
