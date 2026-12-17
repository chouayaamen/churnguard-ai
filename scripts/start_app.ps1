param(
    [switch]$NoBrowser
)

# Starts the ChurnGuard AI API (FastAPI) and React frontend (Vite) locally and keeps
# them running until you press Ctrl+C (or stop this PowerShell process).
# Usage:  .\scripts\start_app.ps1
# Logs:   %LOCALAPPDATA%\Temp\opencode\churnguard_*.log

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$python = Join-Path $projectRoot ".venv\Scripts\python.exe"
$frontendDir = Join-Path $projectRoot "frontend"
$logDir = Join-Path $env:LOCALAPPDATA "Temp\opencode"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Test-Listening([int]$Port) {
    try {
        $connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop
        return $null -ne $connection
    } catch {
        return $false
    }
}

$apiProcess = $null
$viteProcess = $null

try {
    if (-not (Test-Listening 8000)) {
        Write-Host "Starting FastAPI on http://127.0.0.1:8000 ..."
        $apiProcess = Start-Process -FilePath $python `
            -ArgumentList "-m", "uvicorn", "churnguard.api.main:app", "--host", "127.0.0.1", "--port", "8000" `
            -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logDir "churnguard_api.out.log") `
            -RedirectStandardError (Join-Path $logDir "churnguard_api.err.log")
        $apiReady = $false
        for ($i = 0; $i -lt 80; $i++) {
            Start-Sleep -Milliseconds 500
            $body = curl.exe -s --max-time 2 "http://127.0.0.1:8000/health" 2>$null
            if ($LASTEXITCODE -eq 0 -and $body) { $apiReady = $true; break }
        }
        if (-not $apiReady) {
            throw "FastAPI did not become ready. Check $logDir\churnguard_api.err.log"
        }
    } else {
        Write-Host "FastAPI is already running on port 8000."
    }

    if (-not (Test-Listening 5173)) {
        if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
            Write-Host "Installing frontend dependencies (first run)..."
            Push-Location $frontendDir
            npm install
            Pop-Location
        }
        Write-Host "Starting React frontend on http://localhost:5173 ..."
        $viteProcess = Start-Process -FilePath "npm.cmd" `
            -ArgumentList "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173" `
            -WorkingDirectory $frontendDir -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logDir "churnguard_frontend.out.log") `
            -RedirectStandardError (Join-Path $logDir "churnguard_frontend.err.log")
        $frontendReady = $false
        for ($i = 0; $i -lt 80; $i++) {
            Start-Sleep -Milliseconds 500
            $code = curl.exe -s -o NUL -w "%{http_code}" --max-time 2 "http://127.0.0.1:5173/" 2>$null
            if ($code -eq "200") { $frontendReady = $true; break }
        }
        if (-not $frontendReady) {
            throw "Frontend did not become ready. Check $logDir\churnguard_frontend.err.log"
        }
    } else {
        Write-Host "Frontend is already running on port 5173."
    }

    Write-Host ""
    Write-Host "ChurnGuard AI is running:" -ForegroundColor Green
    Write-Host "  App:      http://localhost:5173"
    Write-Host "  API docs: http://127.0.0.1:8000/docs"
    Write-Host ""
    Write-Host "Keep this window open. Press Ctrl+C to stop both servers."
    if (-not $NoBrowser) { Start-Process "http://localhost:5173" }

    while ($true) { Start-Sleep -Seconds 3600 }
} finally {
    foreach ($process in @($viteProcess, $apiProcess)) {
        if ($null -ne $process) {
            try {
                if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
            } catch { }
        }
    }
}
