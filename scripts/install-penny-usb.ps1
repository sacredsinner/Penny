# Installs the latest Penny Android app on a phone connected by USB (USB debugging on).
# 1. Gets Google's Android platform-tools (adb) once, into %LOCALAPPDATA%\Penny\platform-tools
# 2. Downloads the latest penny.apk from the GitHub release
# 3. Installs it, replacing an older Penny signed with a different key if needed
# 4. Opens Penny on the phone

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$AppId    = 'app.pennytracker.app'
$ApkUrl   = 'https://github.com/sacredsinner/Penny/releases/download/android-latest/penny.apk'
$ToolsUrl = 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip'
$Base     = Join-Path $env:LOCALAPPDATA 'Penny'
$Adb      = Join-Path $Base 'platform-tools\adb.exe'
$Apk      = Join-Path $Base 'penny.apk'
$Log      = Join-Path $Base 'install-log.txt'

function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color; Add-Content -Path $Log -Value $msg }

# Runs adb and returns its combined output as text. adb writes errors to stderr,
# which Windows PowerShell would otherwise turn into a terminating error.
function Invoke-Adb {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { return ((& $Adb @args 2>&1) | ForEach-Object { "$_" }) -join "`n" }
  finally { $ErrorActionPreference = $prev }
}

New-Item -ItemType Directory -Force -Path $Base | Out-Null
Set-Content -Path $Log -Value "Penny USB install $(Get-Date -Format s)"

try {
  # 1. adb
  if (-not (Test-Path $Adb)) {
    Say 'Downloading Android platform-tools from Google...' 'Cyan'
    $zip = Join-Path $env:TEMP 'platform-tools-latest-windows.zip'
    Invoke-WebRequest -Uri $ToolsUrl -OutFile $zip -UseBasicParsing
    Expand-Archive -Path $zip -DestinationPath $Base -Force
    Remove-Item $zip -Force
  }
  Say ("adb: " + ((Invoke-Adb version) -split "`n")[0])

  # 2. APK
  Say 'Downloading the latest penny.apk...' 'Cyan'
  Invoke-WebRequest -Uri $ApkUrl -OutFile $Apk -UseBasicParsing
  Say ("APK size: {0:N1} MB" -f ((Get-Item $Apk).Length / 1MB))

  # 3. Phone
  $null = Invoke-Adb start-server
  $state = ''
  for ($i = 0; $i -lt 30; $i++) {
    $lines = (Invoke-Adb devices) -split "`n" | Select-Object -Skip 1 | Where-Object { $_ -match '\S' }
    if ($lines -match '\sdevice$') { $state = 'device'; break }
    if ($lines -match '\sunauthorized$') {
      if ($state -ne 'unauthorized') { Say 'On your phone: tap ALLOW on "Allow USB debugging?" (tick "Always allow from this computer").' 'Yellow' }
      $state = 'unauthorized'
    } elseif ($state -eq '') {
      Say 'Waiting for the phone... (USB cable connected, USB debugging on)' 'Yellow'
      $state = 'none'
    }
    Start-Sleep -Seconds 2
  }
  if ($state -ne 'device') { throw "Phone not ready (state: $state). Check the cable and the USB debugging prompt, then run this again." }
  $model = (Invoke-Adb shell getprop ro.product.model).Trim()
  $android = (Invoke-Adb shell getprop ro.build.version.release).Trim()
  Say "Phone: $model (Android $android)" 'Green'

  # 4. Install
  Say 'Installing Penny...' 'Cyan'
  $out = Invoke-Adb install -r $Apk
  Add-Content -Path $Log -Value $out
  if ($out -match 'INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match|INSTALL_FAILED_VERSION_DOWNGRADE') {
    Say 'The Penny on your phone was signed with a different key, so it has to be removed first.' 'Yellow'
    Say 'Removing it DELETES the transactions stored on the phone. If you have data there, answer N,' 'Yellow'
    Say 'open Penny > Settings > Back up, then run this script again and restore afterwards.' 'Yellow'
    $answer = Read-Host 'Remove the old Penny and install the new one? (y/N)'
    if ($answer -notmatch '^(y|yes)$') { throw 'Cancelled. Nothing was changed on your phone.' }
    $null = Invoke-Adb uninstall $AppId
    $out = Invoke-Adb install $Apk
    Add-Content -Path $Log -Value $out
  }
  if ($out -notmatch 'Success') { throw "Install failed: $($out.Trim())" }
  Say 'Penny installed.' 'Green'

  $null = Invoke-Adb shell monkey -p $AppId -c android.intent.category.LAUNCHER 1
  Say 'Penny is opening on your phone. Log in, then set up Settings > Auto-forward from your phone.' 'Green'
  Say 'RESULT: SUCCESS' 'Green'
}
catch {
  Say ("ERROR: " + $_.Exception.Message) 'Red'
  Say 'RESULT: FAILED' 'Red'
}
