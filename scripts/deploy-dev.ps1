[CmdletBinding()]
param([uri]$PublicUrl = 'https://sifu-dev.foundationsrpg.org')

$ErrorActionPreference = 'Stop'
$service = 'project-sifu-dev'
$compose = @('compose', '-f', 'docker-compose.dev.yml')
$buildId = [guid]::NewGuid().ToString()
if ($PublicUrl.Scheme -cne 'https' -or $PublicUrl.AbsolutePath -cne '/') {
    throw 'The public DEV URL must be an HTTPS origin.'
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    Write-Host "Deploying Sifu DEV build $buildId"
    & docker @compose build --build-arg "SIFU_BUILD_ID=$buildId" $service
    if ($LASTEXITCODE -ne 0) { throw 'Sifu DEV image build failed.' }
    & docker @compose up -d --no-deps --no-build $service
    if ($LASTEXITCODE -ne 0) { throw 'Could not replace the Sifu DEV container.' }

    $verified = $false
    for ($attempt = 0; $attempt -lt 15; $attempt++) {
        try {
            $internal = & docker @compose exec -T $service wget -q -O - http://127.0.0.1/version.json
            if ($LASTEXITCODE -ne 0 -or ($internal | ConvertFrom-Json).buildId -cne $buildId) {
                throw 'Container is not serving the deployed build ID.'
            }
            $metadata = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Uri ([uri]::new($PublicUrl, 'version.json'))
            if (($metadata.Content | ConvertFrom-Json).buildId -cne $buildId) {
                throw 'The public DEV URL is not serving the deployed build ID.'
            }
            if (($metadata.Headers['Cache-Control'] -join ',') -notmatch '\bno-cache\b') {
                throw 'The public version file lacks Cache-Control: no-cache.'
            }
            $verified = $true
            break
        } catch {
            $probeError = $_
            Start-Sleep -Seconds 2
        }
    }
    if (!$verified) { throw "Sifu DEV verification failed for build ${buildId}: $probeError" }
    foreach ($path in @('/', '/index.html', '/sw.js')) {
        $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Uri ([uri]::new($PublicUrl, $path))
        if (($response.Headers['Cache-Control'] -join ',') -notmatch '\bno-cache\b') {
            throw "Public $path lacks Cache-Control: no-cache."
        }
        if ($path -eq '/sw.js' -and !$response.Content.Contains($buildId)) {
            throw 'The public service worker is not from the deployed build.'
        }
    }
    Write-Host "Verified Sifu DEV build $buildId in the container and at $PublicUrl"
} finally {
    Pop-Location
}
