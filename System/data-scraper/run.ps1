[CmdletBinding()]
param(
    [string]$Source,
    [ValidateRange(1, 10000)][int]$MaxPerSource = 3,
    [ValidateRange(1, 10000)][int]$MaxProducts = 12,
    [switch]$ListSources,
    [ValidateRange(1, 100)][int]$MaxCategories = 3,
    [ValidateRange(1, 100)][int]$MaxListingPages = 3,
    [switch]$DiscoverCategories,
    [string]$Output,
    [switch]$Resume
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Test-Path ".venv\Scripts\python.exe")) {
    throw "Run .\setup.ps1 -WithBrowser first."
}
$scraperArgs = @("scrape_products.py", "--config", "sources.json")
if ($ListSources) {
    $scraperArgs += "--list-sources"
} else {
    $scraperArgs += @("--max-per-source", "$MaxPerSource", "--max-products", "$MaxProducts")
    $scraperArgs += @("--max-categories", "$MaxCategories", "--max-listing-pages", "$MaxListingPages")
    if ($DiscoverCategories) { $scraperArgs += "--discover-categories" }
    if ($Output) { $scraperArgs += @("--output", $Output) }
    if ($Resume) {
        if (-not $Output) { throw "-Resume requires the original -Output path." }
        $scraperArgs += "--resume"
    }
    if ($Source) { $scraperArgs += @("--source", $Source) }
}
& ".\.venv\Scripts\python.exe" @scraperArgs
exit $LASTEXITCODE
