# Stops ChurnGuard AI local servers (FastAPI on 8000, React/Vite on 5173, legacy Streamlit on 8501).
# Usage: .\scripts\stop_app.ps1

$ErrorActionPreference = "SilentlyContinue"

# Stop any hidden keep-alive start_app.ps1 script processes.
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
    Where-Object { $_.CommandLine -like "*start_app.ps1*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

foreach ($port in 8000, 5173, 8501) {
    $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($connection in $connections) {
        try {
            Stop-Process -Id $connection.OwningProcess -Force -ErrorAction Stop
            Write-Host "Stopped process $($connection.OwningProcess) on port $port"
        } catch { }
    }
}

Write-Host "ChurnGuard AI local servers stopped."
