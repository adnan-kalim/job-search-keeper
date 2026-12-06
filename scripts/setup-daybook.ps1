# Installs or updates Daybook for the current Windows user.
# Started by "Set up Daybook.cmd" in the folder above; safe to run again.
# Keep this file ASCII-only: Windows PowerShell 5.1 misreads UTF-8 without a BOM.
$ErrorActionPreference = 'Stop'

$source = Split-Path -Parent $PSScriptRoot
$installDir = Join-Path $env:LOCALAPPDATA 'Daybook'
$launcher = Join-Path $installDir 'scripts\start-daybook.cmd'
$statusUrl = 'http://127.0.0.1:4321/api/gmail/status'

function Find-Node {
  $command = Get-Command node -ErrorAction SilentlyContinue
  if ($command) {
    return $command.Source
  }
  # A Node.js installed a moment ago isn't on this window's PATH yet.
  $installed = Join-Path $env:ProgramFiles 'nodejs\node.exe'
  if (Test-Path $installed) {
    return $installed
  }
  return $null
}

function Test-NodeIsRecent($node) {
  $major = & $node -p "process.versions.node.split('.')[0]"
  return ([int]$major -ge 22)
}

function Test-DaybookRunning {
  try {
    Invoke-WebRequest $statusUrl -UseBasicParsing -TimeoutSec 2 | Out-Null
    return $true
  } catch {
    return $false
  }
}

function New-Shortcut($path) {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = $launcher
  $link.WorkingDirectory = $installDir
  $link.IconLocation = (Join-Path $installDir 'public\daybook.ico') + ',0'
  # Minimized, so the launcher's console window doesn't flash up.
  $link.WindowStyle = 7
  $link.Description = 'Open Daybook'
  $link.Save()
}

function Install-Node {
  $node = Find-Node
  if ($node -and (Test-NodeIsRecent $node)) {
    Write-Host 'Node.js is already installed.'
    return
  }
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Start-Process 'https://nodejs.org/'
    throw 'Daybook needs Node.js. Install the LTS version from the page that just opened, then run Set up Daybook again.'
  }
  Write-Host 'Installing Node.js. Windows may ask for permission; click Yes.'
  winget install --id OpenJS.NodeJS.LTS --exact --silent --accept-source-agreements --accept-package-agreements
  $node = Find-Node
  if (-not $node -or -not (Test-NodeIsRecent $node)) {
    Start-Process 'https://nodejs.org/'
    throw 'Node.js did not install. Install the LTS version from the page that just opened, then run Set up Daybook again.'
  }
  Write-Host 'Node.js is installed.'
}

# The data folder is never copied or deleted, so updating keeps every record.
function Copy-DaybookFiles {
  if ($source -eq $installDir) {
    return
  }
  if (Test-DaybookRunning) {
    throw 'Daybook is open. Close the "Daybook server" window on the taskbar, then run Set up Daybook again.'
  }
  robocopy $source $installDir /MIR /XD data .git node_modules dist /NFL /NDL /NJH /NJS /NP | Out-Null
  # Robocopy exit codes below 8 mean success.
  if ($LASTEXITCODE -ge 8) {
    throw "Copying Daybook's files to $installDir failed (robocopy code $LASTEXITCODE)."
  }
  # Files from a downloaded zip are marked as "from the internet", which makes
  # Windows warn every time the launcher runs.
  Get-ChildItem $installDir -Recurse -File | Unblock-File
  Write-Host "Daybook's files are in $installDir"
}

# Shared Google credentials, so Gmail import needs no Google Cloud setup.
# An existing file is kept: it may be the person's own Google app.
function Copy-GoogleCredentials {
  $credentials = Join-Path $source 'data\google-credentials.json'
  $dataDir = Join-Path $installDir 'data'
  $installedCredentials = Join-Path $dataDir 'google-credentials.json'
  if ((Test-Path $credentials) -and -not (Test-Path $installedCredentials)) {
    New-Item -ItemType Directory -Force $dataDir | Out-Null
    Copy-Item $credentials $installedCredentials
    Write-Host 'Gmail import is ready to connect.'
  }
}

Write-Host ''
Write-Host 'Setting up Daybook' -ForegroundColor Cyan
Write-Host ''

# Show a failure as one plain sentence rather than PowerShell's error dump.
try {
  Install-Node
  Copy-DaybookFiles
  Copy-GoogleCredentials
  New-Shortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Daybook.lnk')
  New-Shortcut (Join-Path ([Environment]::GetFolderPath('Programs')) 'Daybook.lnk')
  Write-Host 'Added Daybook to the desktop and the Start menu.'
} catch {
  Write-Host ''
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}

Write-Host ''
Write-Host 'Starting Daybook...'
& cmd.exe /c "`"$launcher`""
if ($LASTEXITCODE -ne 0) {
  exit 1
}
Write-Host ''
Write-Host 'All done. From now on, open Daybook from its desktop or Start menu icon.' -ForegroundColor Green
Write-Host 'You can delete the downloaded zip and its extracted folder.'
