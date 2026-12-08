# Opens Polyglot Storyteller in its own window.
# Starts the local server in the background if it is not already running, then opens the app in
# Microsoft Edge app mode (no tabs or address bar). The desktop shortcut runs this script.

$ErrorActionPreference = 'Stop'
$port = 5199   # Keep this fixed: the library and API key are stored per address.
$url = "http://localhost:$port/"
$project = Split-Path -Parent $PSScriptRoot

function Test-App {
    try {
        Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 | Out-Null
        return $true
    } catch {
        return $false
    }
}

if (-not (Test-App)) {
    Start-Process -FilePath 'cmd.exe' `
        -ArgumentList "/c npx vite --port $port --strictPort --bypass-lock" `
        -WorkingDirectory $project -WindowStyle Hidden
    $deadline = (Get-Date).AddSeconds(40)
    while (-not (Test-App)) {
        if ((Get-Date) -gt $deadline) {
            Add-Type -AssemblyName PresentationFramework
            [System.Windows.MessageBox]::Show(
                "The Storyteller server did not start within 40 seconds.`n`nOpen a terminal in`n$project`nand run: npm run dev",
                'Storyteller') | Out-Null
            exit 1
        }
        Start-Sleep -Milliseconds 400
    }
}

$edge = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($edge) {
    Start-Process -FilePath $edge -ArgumentList "--app=$url"
} else {
    Start-Process $url
}
