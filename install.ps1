# Installs Folkbranch on Windows, with no Docker and nothing else set up first. Safe to run again.
#   irm https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.ps1 | iex
# Another port or folder: set $env:FOLKBRANCH_PORT or $env:FOLKBRANCH_DIR first.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$NodeVersion = '24.22.2'
$Dir = if ($env:FOLKBRANCH_DIR) { $env:FOLKBRANCH_DIR } else { Join-Path $HOME 'folkbranch' }
$Port = if ($env:FOLKBRANCH_PORT) { $env:FOLKBRANCH_PORT } else { '3000' }
# Releases ship one Windows build, for Intel and AMD (x64). Windows 11 on ARM runs it through its own emulation: the
# app's native parts and Node, which this fetches as x64 too. Whether that works on this computer is tried before anything
# is replaced, and said plainly when it does not.
$OnArm = ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') -or ($env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')
$Arch = 'x64'
$Url = if ($env:FOLKBRANCH_BUNDLE) { $env:FOLKBRANCH_BUNDLE } else { "https://github.com/danarkhipov/folkbranch/releases/latest/download/folkbranch-win32-$Arch.zip" }

# True when this Node starts, is new enough and loads the app's native parts, from inside that folder.
function Node-Fits($Node, $Folder) {
  Push-Location $Folder
  try {
    & $Node -e "if (+process.versions.node.split('.')[0] < 24) process.exit(1); new (require('better-sqlite3'))(':memory:').close(); require('sharp')" 2>$null
    return $LASTEXITCODE -eq 0
  } catch { return $false } finally { Pop-Location }
}

if (Test-Path (Join-Path $Dir 'docker-compose.yml')) {
  if (-not (Test-Path (Join-Path $Dir '.local'))) { throw "$Dir holds a Docker install. To move: download a full copy under Settings, install into another folder, and restore it there." }
}
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
Set-Location $Dir

$Temp = Join-Path ([IO.Path]::GetTempPath()) ("folkbranch-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $Temp | Out-Null
try {
  Write-Host 'Getting the app.'
  $Zip = Join-Path $Temp 'bundle.zip'
  if (Test-Path $Url) { Copy-Item $Url $Zip; Copy-Item "$Url.sha256" "$Zip.sha256" }
  else { Invoke-WebRequest $Url -OutFile $Zip; Invoke-WebRequest "$Url.sha256" -OutFile "$Zip.sha256" }
  $Want = ((Get-Content "$Zip.sha256" -Raw).Trim() -split '\s+')[0]
  if ((Get-FileHash $Zip -Algorithm SHA256).Hash.ToLower() -ne $Want.ToLower()) { throw 'The download is damaged: its checksum does not match. Run this again.' }

  $Fresh = -not (Test-Path .env)
  if ($Fresh) {
    # From the system's cryptographic generator, which Get-Random is not. A byte of 248 or more is drawn again, so that
    # each of the 62 characters stays equally likely.
    function Random-Text($n) {
      $Chars = [char[]](48..57 + 65..90 + 97..122)
      $Rng = [Security.Cryptography.RandomNumberGenerator]::Create()
      $Byte = New-Object byte[] 1
      $Text = ''
      while ($Text.Length -lt $n) {
        $Rng.GetBytes($Byte)
        if ($Byte[0] -lt 248) { $Text += $Chars[$Byte[0] % 62] }
      }
      $Rng.Dispose()
      $Text
    }
    @(
      "BETTER_AUTH_URL=http://localhost:$Port",
      "BETTER_AUTH_SECRET=$(Random-Text 48)",
      "SETUP_TOKEN=$(Random-Text 24)",
      "RECOVERY_TOKEN=$(Random-Text 32)",
      "PORT=$Port",
      'BIND=127.0.0.1'
    ) | Set-Content -Encoding ascii .env
    # Only this user reads the keys.
    icacls .env /inheritance:r /grant:r "${env:USERNAME}:F" | Out-Null
  }

  # A version that answers is one that works, whatever happens to the next one.
  if (Test-Path app) {
    try {
      $Now = @{}; Get-Content .env | ForEach-Object { if ($_ -match '^([A-Z_]+)=(.*)$') { $Now[$Matches[1]] = $Matches[2] } }
      if ((Invoke-WebRequest "http://127.0.0.1:$($Now.PORT)/api/health" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200) { Set-Content -Encoding ascii app\.works '' }
    } catch {}
  }

  $Installed = if (Test-Path app\.sha256) { (Get-Content app\.sha256 -Raw).Trim() } else { '' }
  if ($Installed -ne $Want) {
    if (Test-Path app.new) { Remove-Item app.new -Recurse -Force }
    if (Test-Path app.gone) { Remove-Item app.gone -Recurse -Force }
    Expand-Archive $Zip app.new
    $Inner = Get-ChildItem app.new -Directory | Select-Object -First 1
    Set-Content -Encoding ascii (Join-Path $Inner.FullName '.sha256') $Want
    if (-not (Test-Path runtime\node.exe)) {
      $Own = Get-Command node -ErrorAction SilentlyContinue
      $Fits = $Own -and (Node-Fits $Own.Source $Inner.FullName)
      if (-not $Fits) {
        Write-Host "Getting Node $NodeVersion, kept inside this folder."
        $Base = "node-v$NodeVersion-win-$Arch"
        $NodeZip = Join-Path $Temp 'node.zip'
        Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/$Base.zip" -OutFile $NodeZip
        $Sums = (Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt" -UseBasicParsing).Content
        $Line = ($Sums -split "`n") | Where-Object { $_ -match "  $Base\.zip$" }
        if ((Get-FileHash $NodeZip -Algorithm SHA256).Hash.ToLower() -ne ($Line -split '\s+')[0].ToLower()) { throw 'The Node download is damaged: its checksum does not match. Run this again.' }
        Expand-Archive $NodeZip (Join-Path $Temp 'node')
        New-Item -ItemType Directory -Force -Path runtime | Out-Null
        Copy-Item (Join-Path $Temp "node\$Base\node.exe") runtime\node.exe
      }
    }
    if ($OnArm) {
      $Runner = if (Test-Path runtime\node.exe) { (Resolve-Path runtime\node.exe).Path } else { $Own.Source }
      if (-not (Node-Fits $Runner $Inner.FullName)) {
        Remove-Item app.new -Recurse -Force
        throw "This is Windows on ARM. Folkbranch has no ARM build for Windows: it runs the Intel (x64) one through Windows' own emulation, and here it did not start. Windows 11 on ARM has the emulation; Windows 10 on ARM does not run 64-bit Intel programs. No app was put in place and none of yours was touched. Use Docker Desktop instead, whose image has an ARM build (https://docs.docker.com/desktop/setup/install/windows-install/), or run the Linux command inside WSL (wsl --install): https://github.com/danarkhipov/folkbranch#install"
      }
    }
    if (Test-Path folkbranch.cmd) { & .\folkbranch.cmd stop | Out-Null }
    # The version in place is renamed, never removed first: whatever goes wrong below, one that worked is still here.
    if (Test-Path app.failed) { Remove-Item app.failed -Recurse -Force }
    if (Test-Path app) {
      # Two bad versions in a row: app.old still holds the one that worked, and the one that never started goes.
      if ((Test-Path app.old\server.js) -and -not (Test-Path app\.works)) { Rename-Item app app.failed }
      else {
        if (Test-Path app.old) { Remove-Item app.old -Recurse -Force }
        Rename-Item app app.old
      }
    }
    try {
      Move-Item $Inner.FullName app
    } catch {
      if (Test-Path app) { Remove-Item app -Recurse -Force }
      if (Test-Path app.old) { Rename-Item app.old app }
      if (Test-Path folkbranch.cmd) { & .\folkbranch.cmd start | Out-Null }
      throw "The new version could not be put in place, so the previous one was put back. An antivirus that is checking the new files can cause this: run this again. $_"
    }
    Remove-Item app.new -Recurse -Force
    Copy-Item app\folkbranch.ps1 . -Force
    Copy-Item app\folkbranch.cmd . -Force
    Set-Content -Encoding ascii .local ''
  }
  & .\folkbranch.cmd start
  if ($LASTEXITCODE) {
    if (Test-Path app.old) {
      Write-Host "`nThe new version did not start. The previous one is still here, and your data was not moved. To go back:"
      Write-Host "  cd '$($Dir -replace "'", "''")'; .\folkbranch stop; Rename-Item app app.failed; Rename-Item app.old app; Copy-Item app\folkbranch.ps1, app\folkbranch.cmd . -Force; .\folkbranch start"
    }
    exit $LASTEXITCODE
  }
  Set-Content -Encoding ascii app\.works ''
  if (Test-Path app.failed) { Remove-Item app.failed -Recurse -Force }
  if (Test-Path app.old) { Rename-Item app.old app.gone; Remove-Item app.gone -Recurse -Force }
  $Conf = @{}; Get-Content .env | ForEach-Object { if ($_ -match '^([A-Z_]+)=(.*)$') { $Conf[$Matches[1]] = $Matches[2] } }
  if ((& .\folkbranch.cmd doctor) -match '^Users:   0') {
    $Link = "$($Conf.BETTER_AUTH_URL)/setup?code=$($Conf.SETUP_TOKEN)"
    Write-Host "`nReady. Open this address and create your family:`n`n  $Link`n"
    if (-not ($env:FOLKBRANCH_NO_OPEN -or $env:CI)) { Start-Process $Link }
  } else {
    Write-Host "`nRunning at $($Conf.BETTER_AUTH_URL)`n"
  }
  Write-Host "Open it again later:  cd $Dir; .\folkbranch open"
} finally {
  Remove-Item $Temp -Recurse -Force -ErrorAction SilentlyContinue
}
