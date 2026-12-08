# Publica a API na pasta de produção (npm run publicar). Só vai o que já está no GitHub (origin/evolucao-app):
# mudanças ainda não enviadas ficam de fora.
#   npm run publicar               publica a versão do GitHub
#   npm run publicar -- -Voltar    volta para a versão anterior
#   npm run publicar -- -SoPreparar   monta a versão, sem trocar a que está no ar
# A versão nova é montada com a antiga no ar. Se ela não responder, volta sozinho para a anterior.
param(
  [string]$Prod = (Join-Path $env:USERPROFILE 'salao-producao'),
  [string]$Branch = 'evolucao-app',
  [string]$Task = 'Salao API',
  [switch]$Voltar,
  [switch]$SoPreparar
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$current = Join-Path $Prod 'atual.txt'
$previous = Join-Path $Prod 'anterior.txt'
$versions = Join-Path $Prod 'versoes'
$envFile = Join-Path $Prod '.env.prod'

function Fail([string]$msg) { Write-Host "ERRO: $msg" -ForegroundColor Red; exit 1 }
function Read-Version([string]$file) { if (Test-Path $file) { (Get-Content $file -TotalCount 1).Trim() } else { '' } }
function Invoke-Step([string]$label, [string]$cmd) {
  Write-Host $label
  cmd /c "$cmd >> `"$buildLog`" 2>&1"
  if ($LASTEXITCODE -ne 0) { Get-Content $buildLog -Tail 15; Fail "$label falhou. Nada mudou no ar." }
}

# Para só os processos desta pasta de produção.
function Stop-Api {
  Stop-ScheduledTask $task -ErrorAction SilentlyContinue
  $mine = "$Prod\"
  Get-CimInstance Win32_Process | Where-Object {
    $_.CommandLine -and $_.CommandLine.Contains($mine) -and $_.CommandLine -match 'run-api\.ps1|dist\\(server|migrate)\.js'
  } | Sort-Object { $_.CommandLine -notmatch 'run-api' } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -Confirm:$false -ErrorAction SilentlyContinue
  }
}

# Sobe a versão e confere se é ela mesma respondendo.
function Start-Version([string]$version) {
  Stop-Api
  Set-Content $current $version -Encoding ascii
  Start-ScheduledTask $task
  $port = 3333
  $line = Get-Content $envFile | Where-Object { $_ -match '^PORT=' } | Select-Object -First 1
  if ($line) { $port = [int]($line -replace '[^0-9]', '') }
  foreach ($i in 1..40) {
    Start-Sleep -Seconds 1
    try {
      $null = Invoke-WebRequest -UseBasicParsing "http://localhost:$port/settings" -TimeoutSec 5
      $owner = (Get-NetTCPConnection -LocalPort $port -State Listen | Select-Object -First 1).OwningProcess
      $line = (Get-CimInstance Win32_Process -Filter "ProcessId=$owner").CommandLine
      if ($line -and $line.Contains("\versoes\$version\")) { return $true }
    } catch { }
  }
  return $false
}

if (-not (Test-Path $envFile)) { Fail "Falta $envFile" }
if (-not $SoPreparar) {
  $t = Get-ScheduledTask $task -ErrorAction SilentlyContinue
  if (-not $t -or -not $t.Actions[0].Arguments.Contains("$Prod\run-api.ps1")) {
    Fail "A tarefa '$task' não usa $Prod. Rode com -SoPreparar e depois o install-service.ps1."
  }
}
$old = Read-Version $current

if ($Voltar) {
  $version = Read-Version $previous
  if (-not $version -or -not (Test-Path "$versions\$version\api\dist\server.js")) { Fail 'Não há versão anterior guardada.' }
} else {
  git -C $repo fetch --quiet origin $Branch
  if ($LASTEXITCODE -ne 0) { Fail 'Não consegui falar com o GitHub.' }
  $version = (git -C $repo rev-parse --short=10 "origin/$Branch").Trim()
  Write-Host "Versão: $(git -C $repo log -1 --format='%h %s' $version)"
  if ((git -C $repo status --porcelain) -or (git -C $repo rev-list "origin/$Branch..HEAD")) {
    Write-Host 'Aviso: há mudanças nesta pasta que ainda não estão no GitHub. Elas ficam de fora.' -ForegroundColor Yellow
  }

  New-Item -ItemType Directory -Force $versions, "$Prod\logs", "$Prod\backups" | Out-Null
  $buildLog = "$Prod\logs\publicar.log"
  Set-Content $buildLog "$(Get-Date -Format s) $version" -Encoding utf8
  $dest = "$versions\$version"
  if (-not (Test-Path "$dest\pronta.txt")) {
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force -Confirm:$false }
    $zip = "$versions\$version.zip"
    git -C $repo archive --format=zip -o $zip $version api
    if ($LASTEXITCODE -ne 0) { Fail 'Não consegui copiar o código.' }
    Expand-Archive $zip $dest
    Remove-Item $zip -Confirm:$false
    Invoke-Step 'Instalando dependências' "cd /d `"$dest\api`" && npm ci --no-fund --no-audit"
    Invoke-Step 'Compilando' "cd /d `"$dest\api`" && npm run build"
    Invoke-Step 'Tirando o que só serve para desenvolver' "cd /d `"$dest\api`" && npm prune --omit=dev --no-fund --no-audit"
    Set-Content "$dest\pronta.txt" (Get-Date -Format s) -Encoding ascii
  }
  Copy-Item "$dest\api\scripts\run-api.ps1" "$Prod\run-api.ps1" -Force
  if ($SoPreparar) {
    if (-not $old) { Set-Content $current $version -Encoding ascii }
    Write-Host "Versão $version pronta em $dest"
    exit 0
  }

  # Cópia do banco antes de trocar (as migrações rodam ao subir). Guarda as 10 últimas.
  $dump = "$Prod\backups\$(Get-Date -Format 'yyyy-MM-dd-HHmmss')-$version.sql"
  Write-Host 'Copiando o banco'
  cmd /c "docker exec salao-db pg_dump -U salao salao > `"$dump`""
  if ($LASTEXITCODE -ne 0) { Fail 'A cópia do banco falhou. Nada mudou no ar.' }
  Get-ChildItem "$Prod\backups\*.sql" | Sort-Object Name -Descending | Select-Object -Skip 10 | Remove-Item -Confirm:$false
}

Write-Host "Trocando para $version"
if (-not (Start-Version $version)) {
  Get-Content "$Prod\logs\api.log" -Tail 15 -Encoding utf8
  if ($old -and $old -ne $version) {
    if (Start-Version $old) { Fail "A versão $version não subiu. Voltei para a $old, que está no ar." }
    Fail "A versão $version não subiu, e a $old também não voltou. A API está FORA DO AR."
  }
  Fail "A versão $version não subiu. A API está FORA DO AR."
}
if ($old -and $old -ne $version) { Set-Content $previous $old -Encoding ascii }

# Guarda a atual, a anterior e mais uma.
$keep = @($version, (Read-Version $previous))
Get-ChildItem $versions -Directory | Where-Object { $keep -notcontains $_.Name } | Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 1 | Remove-Item -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue
Write-Host "No ar: $version" -ForegroundColor Green
