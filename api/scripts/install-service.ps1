# Cria (ou recria) a tarefa "Salao API" no Agendador de Tarefas do Windows:
# sobe a API ao entrar no Windows, em segundo plano e sem janela, sem precisar do VS Code.
# Rodar uma vez:  powershell -ExecutionPolicy Bypass -File api\scripts\install-service.ps1

$name = 'Salao API'
$script = Join-Path $PSScriptRoot 'run-api.ps1'

# conhost --headless: roda o PowerShell sem abrir janela.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' `
  -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description 'API do app do salão (silguedes). Ver api\scripts\run-api.ps1.' -Force | Out-Null
Write-Output "Tarefa '$name' criada."
