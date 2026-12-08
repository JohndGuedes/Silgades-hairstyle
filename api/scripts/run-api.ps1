# Roda a API de produção (chamado pela tarefa "Salao API" do Agendador do Windows).
# Fica na pasta de produção, copiado pelo publicar.ps1: não rode daqui da pasta de desenvolvimento.
# Sobe a versão escrita em atual.txt. Se a API cair, espera 5 s e sobe de novo.
# Log em logs\api.log (o anterior vira api.old.log quando passa de 5 MB).

$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$current = Join-Path $root 'atual.txt'
if (-not (Test-Path $current)) { Write-Output 'Sem atual.txt: publique com "npm run publicar".'; exit 1 }
$logs = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs 'api.log'
$envFile = Join-Path $root '.env.prod'

function Write-Log([string]$msg) {
  Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm:ss} [run-api] {1}" -f (Get-Date), $msg) -Encoding utf8
}

while ($true) {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) {
    Move-Item $log (Join-Path $logs 'api.old.log') -Force
  }
  $version = (Get-Content $current -TotalCount 1).Trim()
  $api = Join-Path $root "versoes\$version\api"
  Set-Location $root

  # Banco em dia antes de subir. Se falhar (ex.: Docker ainda ligando), tenta de novo.
  cmd /c "node `"--env-file=$envFile`" `"$api\dist\migrate.js`" >> `"$log`" 2>&1"
  if ($LASTEXITCODE -ne 0) { Write-Log 'migracao falhou: nova tentativa em 5 s'; Start-Sleep -Seconds 5; continue }

  Write-Log "iniciando a API, versao $version"
  cmd /c "node `"--env-file=$envFile`" `"$api\dist\server.js`" >> `"$log`" 2>&1"
  Write-Log "API parou (codigo $LASTEXITCODE). Reiniciando em 5 s."
  Start-Sleep -Seconds 5
}
