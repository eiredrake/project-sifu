[CmdletBinding()]
param(
    [uri]$PublicUrl = 'https://sifu-dev.foundationsrpg.org',
    [ValidateRange(1, 86400)][int]$BuildTimeoutSeconds = 900,
    [ValidateRange(1, 3600)][int]$DockerTimeoutSeconds = 60,
    [ValidateRange(1, 3600)][int]$ProbeTimeoutSeconds = 10
)

$ErrorActionPreference = 'Stop'
$service = 'project-sifu-dev'
$compose = @('compose', '-f', 'docker-compose.dev.yml')
$buildId = [guid]::NewGuid().ToString()
if ($PublicUrl.Scheme -cne 'https' -or $PublicUrl.AbsolutePath -cne '/') {
    throw 'The public DEV URL must be an HTTPS origin.'
}

<#
.SYNOPSIS
Runs a Docker CLI phase with a hard deadline and streams its progress unless stdout is needed.
#>
function Invoke-DeployDocker {
    param(
        [string]$Phase,
        [string[]]$DockerArguments,
        [int]$TimeoutSeconds,
        [switch]$Capture
    )

    $stopwatch = [Diagnostics.Stopwatch]::StartNew()
    Write-Host "[$Phase] Starting (timeout ${TimeoutSeconds}s)"
    $outputFile = $null
    try {
        $options = @{
            FilePath = 'docker.exe'
            ArgumentList = $DockerArguments
            NoNewWindow = $true
            PassThru = $true
            WorkingDirectory = (Get-Location).ProviderPath
        }
        if ($Capture) {
            $outputFile = [IO.Path]::GetTempFileName()
            $options.RedirectStandardOutput = $outputFile
        }
        $process = Start-Process @options
        $null = $process.Handle
        do {
            $remaining = [Math]::Max(0, $TimeoutSeconds * 1000 - $stopwatch.ElapsedMilliseconds)
            if ($process.WaitForExit([int][Math]::Min(15000, $remaining))) { break }
            $elapsed = $stopwatch.Elapsed.TotalSeconds.ToString('F1')
            if ($stopwatch.Elapsed.TotalSeconds -ge $TimeoutSeconds) {
                # Compose runs as a Docker CLI child. Terminate that tree as well as the wrapper.
                try {
                    $killer = Start-Process -FilePath 'taskkill.exe' -ArgumentList @(
                        '/PID', [string]$process.Id, '/T', '/F'
                    ) -NoNewWindow -PassThru
                    if (!$killer.WaitForExit(2000)) { $killer.Kill() }
                } catch {
                    Write-Warning "[$Phase] Could not terminate the Docker command tree: $_"
                }
                if (!$process.HasExited) {
                    try { $process.Kill() } catch {
                        Write-Warning "[$Phase] Could not terminate the Docker command: $_"
                    }
                }
                throw "[$Phase] Docker command timed out after ${elapsed}s."
            }
            Write-Host "[$Phase] Still running after ${elapsed}s"
        } while ($true)
        $elapsed = $stopwatch.Elapsed.TotalSeconds.ToString('F1')
        if ($process.ExitCode -ne 0) {
            throw "[$Phase] Docker exited with code $($process.ExitCode) after ${elapsed}s."
        }
        Write-Host "[$Phase] Completed in ${elapsed}s"
        if ($Capture) { Get-Content -LiteralPath $outputFile -Raw }
    } finally {
        if ($outputFile) { Remove-Item -LiteralPath $outputFile -ErrorAction SilentlyContinue }
    }
}

<#
.SYNOPSIS
Reports a verification phase and retries while its endpoint is becoming ready.
#>
function Confirm-DeployPhase {
    param([string]$Phase, [scriptblock]$Probe)

    $stopwatch = [Diagnostics.Stopwatch]::StartNew()
    $probeError = $null
    Write-Host "[$Phase] Starting"
    for ($attempt = 1; $attempt -le 15; $attempt++) {
        try {
            & $Probe
            Write-Host "[$Phase] Verified in $($stopwatch.Elapsed.TotalSeconds.ToString('F1'))s"
            return
        } catch {
            $probeError = $_
            Write-Host "[$Phase] Attempt $attempt after $($stopwatch.Elapsed.TotalSeconds.ToString('F1'))s: $_"
            if ($_.Exception.Message -match 'Docker command timed out') { throw }
            if ($attempt -lt 15) { Start-Sleep -Seconds 2 }
        }
    }
    throw "[$Phase] Could not verify build $buildId after $($stopwatch.Elapsed.TotalSeconds.ToString('F1'))s: $probeError"
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    Write-Host "Deploying Sifu DEV build $buildId"
    Invoke-DeployDocker -Phase 'Build image' -TimeoutSeconds $BuildTimeoutSeconds -DockerArguments (
        $compose + @('--progress', 'plain', 'build', '--build-arg', "SIFU_BUILD_ID=$buildId", $service)
    )

    $existing = Invoke-DeployDocker -Phase 'Check existing DEV container' -Capture `
        -TimeoutSeconds $DockerTimeoutSeconds -DockerArguments ($compose + @('ps', '-aq', $service))
    if ($existing) {
        Invoke-DeployDocker -Phase 'Stop DEV container' -TimeoutSeconds $DockerTimeoutSeconds `
            -DockerArguments ($compose + @('stop', '--timeout', '10', $service))
        Invoke-DeployDocker -Phase 'Remove stopped DEV container' -TimeoutSeconds $DockerTimeoutSeconds `
            -DockerArguments ($compose + @('rm', '--force', $service))
    } else {
        Write-Host '[DEV container] First deploy. No existing container to stop or remove.'
    }

    Invoke-DeployDocker -Phase 'Start DEV container' -TimeoutSeconds $DockerTimeoutSeconds `
        -DockerArguments ($compose + @('up', '-d', '--no-deps', '--no-build', $service))

    Confirm-DeployPhase -Phase 'Internal verification' -Probe {
        $internal = Invoke-DeployDocker -Phase 'Read container version' -Capture `
            -TimeoutSeconds $ProbeTimeoutSeconds -DockerArguments (
                $compose + @('exec', '-T', $service, 'wget', '-q', '-O', '-', 'http://127.0.0.1/version.json')
            )
        if (($internal | ConvertFrom-Json).buildId -cne $buildId) {
            throw 'Container is not serving the deployed build ID.'
        }
    }

    Confirm-DeployPhase -Phase 'Public verification' -Probe {
        foreach ($path in @('/version.json', '/', '/index.html', '/sw.js')) {
            $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Uri ([uri]::new($PublicUrl, $path))
            if (($response.Headers['Cache-Control'] -join ',') -notmatch '\bno-cache\b') {
                throw "Public $path lacks Cache-Control: no-cache."
            }
            if ($path -eq '/version.json' -and ($response.Content | ConvertFrom-Json).buildId -cne $buildId) {
                throw 'The public DEV URL is not serving the deployed build ID.'
            }
            if ($path -eq '/sw.js' -and !$response.Content.Contains($buildId)) {
                throw 'The public service worker is not from the deployed build.'
            }
        }
    }

    Write-Host "Verified Sifu DEV build $buildId in the container and at $PublicUrl"
} finally {
    Pop-Location
}
