[CmdletBinding()]
param([switch]$WithBrowser)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Test-Path ".venv\Scripts\python.exe")) {
    $python = $null
    if (Get-Command uv -ErrorAction SilentlyContinue) {
        $python = & uv python find --no-python-downloads 2>$null
        if ($LASTEXITCODE -ne 0) { $python = $null }
    }
    if (-not $python -and (Get-Command py -ErrorAction SilentlyContinue)) {
        $python = & py -3 -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -ne 0) { $python = $null }
    }
    if (-not $python -and (Get-Command python -ErrorAction SilentlyContinue)) {
        $python = & python -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -ne 0) { $python = $null }
    }
    if (-not $python) { throw "Python 3.9+ not found. Install Python or provide it via uv, then run setup.ps1 again." }
    & $python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw "Cannot create .venv" }
}

$requirements = if ($WithBrowser) { "requirements-browser.txt" } else { "requirements.txt" }
if (Get-Command uv -ErrorAction SilentlyContinue) {
    & uv pip install --python ".venv\Scripts\python.exe" -r $requirements
} else {
    & ".\.venv\Scripts\python.exe" -m pip install -r $requirements
}
if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed" }
& ".\.venv\Scripts\python.exe" -m unittest discover -s tests -v
if ($LASTEXITCODE -ne 0) { throw "Offline tests failed" }
Write-Host "Setup complete. Existing sources.json was preserved."
Write-Host "Run: .\run.ps1 -Source cooponline-system -MaxPerSource 3"
if ($WithBrowser) {
    Write-Host "Browser sources use installed Microsoft Edge (sources.json: browser_channel=msedge). No personal browser profile is used."
}
