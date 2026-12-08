# Cria (ou recria) a tarefa "Salao API" no Agendador de Tarefas do Windows:
# sobe a API de produção ao entrar no Windows, em segundo plano e sem janela.
# Rodar uma vez, depois da primeira publicação:
#   powershell -ExecutionPolicy Bypass -File api\scripts\install-service.ps1
param([string]$Prod = (Join-Path $env:USERPROFILE 'salao-producao'), [string]$Task = 'Salao API')

$script = Join-Path $Prod 'run-api.ps1'
if (-not (Test-Path $script)) { Write-Output "Não achei $script. Publique antes (npm run publicar)."; exit 1 }

# conhost --headless: roda o PowerShell sem abrir janela.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' `
  -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $Task -Action $action -Trigger $trigger -Settings $settings `
  -Description 'API do app do salão (silguedes), na pasta de produção. Ver run-api.ps1.' -Force -ErrorAction Stop | Out-Null
Write-Output "Tarefa '$Task' criada: $script"
