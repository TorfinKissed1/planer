# Кладёт на рабочий стол ярлык «white-dev планер» на start.bat со значком планера.
$root = Split-Path $PSScriptRoot -Parent
$desktop = [Environment]::GetFolderPath('Desktop')
$final = Join-Path $desktop 'white-dev планер.lnk'
# WScript.Shell портит кириллицу в имени ярлыка, если системная кодировка не русская: сохраняем латиницей и переименовываем.
$temp = Join-Path $desktop 'white-dev-planer.lnk'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($temp)
$link.TargetPath = Join-Path $root 'start.bat'
$link.WorkingDirectory = $root
$link.IconLocation = (Join-Path $root 'public\img\icon.ico') + ',0'
$link.WindowStyle = 7
$link.Description = 'Локальный планер: проекты, оплаты, отклики, отчёты'
$link.Save()
Move-Item -LiteralPath $temp -Destination $final -Force
Write-Output "Ярлык создан: $final"
