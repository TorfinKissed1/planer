# Поднимает сервер планера в фоне, если он ещё не запущен, и открывает планер в браузере.
$port = 4747
$url = "http://127.0.0.1:$port"
$root = Split-Path $PSScriptRoot -Parent

function Test-Planner {
    try {
        return (Invoke-WebRequest "$url/api/data" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200
    } catch {
        return $false
    }
}

function Show-Error([string]$text) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show($text, 'white-dev планер') | Out-Null
}

if (-not (Test-Planner)) {
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $node) {
        Show-Error 'Не найден Node.js. Установите его с nodejs.org (версия LTS) и запустите ярлык снова.'
        exit 1
    }
    New-Item -ItemType Directory -Force (Join-Path $root 'data') | Out-Null
    Start-Process $node -ArgumentList "`"$root\server.js`"" -WorkingDirectory $root -WindowStyle Hidden `
        -RedirectStandardError (Join-Path $root 'data\server.log')
    $ready = $false
    for ($i = 0; $i -lt 20 -and -not $ready; $i++) {
        Start-Sleep -Milliseconds 250
        $ready = Test-Planner
    }
    if (-not $ready) {
        Show-Error 'Сервер планера не запустился. Причина записана в data\server.log.'
        exit 1
    }
}

Start-Process $url
