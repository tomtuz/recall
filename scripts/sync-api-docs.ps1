# scripts/sync-api-docs.ps1 - regenerate the OpenAPI contract (api-spec.json + api-spec.yaml) without a database.
# Usage (from any directory):  pwsh -File scripts/sync-api-docs.ps1 [-Postman]
# The Postman collection is curated by hand (ordered flow + test scripts) and never written here. -Postman (needs
# npx) converts the contract into a second file beside it in .cache, to take changes over from.

[Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSAvoidUsingWriteHost', '', Justification = 'Interactive console script: colored status output.')]
param([switch]$Postman)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-DotnetSdk
Push-Location $RepoRoot
try {
    $work = Join-Path $RepoRoot '.cache\openapi'
    dotnet build Recall.Api --artifacts-path $work
    if ($LASTEXITCODE -ne 0) { throw "API build failed (exit $LASTEXITCODE)." }
    dotnet (Join-Path $work 'bin\Recall.Api\debug\Recall.Api.dll') --export-openapi $RepoRoot
    if ($LASTEXITCODE -ne 0) { throw "OpenAPI export failed (exit $LASTEXITCODE)." }
    Write-Host "api-spec.json / api-spec.yaml regenerated." -ForegroundColor Green

    if ($Postman) {
        $candidate = Join-Path $work 'candidate.postman_collection.json'
        npx --yes openapi-to-postmanv2@6.3.3 -s api-spec.yaml --sync postman/Recall.postman_collection.json -o $candidate --sync-options syncExamples=true
        if ($LASTEXITCODE -ne 0) { throw "Postman conversion failed (exit $LASTEXITCODE)." }
        Write-Host "Take over by hand what fits: $candidate" -ForegroundColor Yellow
    }
}
finally {
    Pop-Location
}
