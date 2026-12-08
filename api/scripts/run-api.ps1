# Roda a API sem depender do VS Code (chamado pela tarefa "Salao API" do Agendador do Windows).
# A cada início: compila (npm run build) e sobe o dist/. Se a API cair, espera 5 s e sobe de novo.
# Log em api\logs\api.log (o anterior vira api.old.log quando passa de 5 MB).

$ErrorActionPreference = 'Continue'
$api = Split-Path -Parent $PSScriptRoot
Set-Location $api
$logs = Join-Path $api 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs 'api.log'

function Write-Log([string]$msg) {
  Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm:ss} [run-api] {1}" -f (Get-Date), $msg) -Encoding utf8
}

while ($true) {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) {
    Move-Item $log (Join-Path $logs 'api.old.log') -Force
  }

  # Compila o código atual; se falhar, segue com o dist/ que já existe.
  Write-Log 'compilando'
  cmd /c "npm run build >> `"$log`" 2>&1"
  if ($LASTEXITCODE -ne 0) { Write-Log 'build falhou: usando o dist/ anterior' }

  # Banco em dia antes de subir. Se falhar (ex.: Docker ainda ligando), tenta de novo.
  cmd /c "node --env-file=.env.prod dist\migrate.js >> `"$log`" 2>&1"
  if ($LASTEXITCODE -ne 0) { Write-Log 'migracao falhou: nova tentativa em 5 s'; Start-Sleep -Seconds 5; continue }

  Write-Log 'iniciando a API'
  cmd /c "node --env-file=.env.prod dist\server.js >> `"$log`" 2>&1"
  Write-Log "API parou (código $LASTEXITCODE). Reiniciando em 5 s."
  Start-Sleep -Seconds 5
}
