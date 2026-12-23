<#
  Gera a pasta jogos/ (publicada no site) a partir de jogos-app/ (fonte).

  Uso:  .\jogos-app\build.ps1
  Depois: commit de jogos-app/ e jogos/, e .\deploy.ps1

  O build roda numa copia em C:, porque node_modules dentro do Google Drive
  e lento e sincronizaria milhares de arquivos.
#>
$ErrorActionPreference = 'Stop'
$fonte = $PSScriptRoot
$destino = Join-Path (Split-Path $fonte) 'jogos'
$obra = Join-Path $env:USERPROFILE '.dbtz-build\jogos-app'

function Copy-Espelho($de, $para, $ignorar) {
  robocopy $de $para /MIR /XD $ignorar /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Falha ao copiar $de para $para (robocopy $LASTEXITCODE)" }
}
function Invoke-Npm {
  & npm.cmd @args
  if ($LASTEXITCODE) { throw "npm $args falhou" }
}

Copy-Espelho $fonte $obra @((Join-Path $obra 'node_modules'), (Join-Path $obra 'dist'))
Push-Location $obra
try {
  $marca = Join-Path $obra 'node_modules\.dbtz-lock'
  $lock = (Get-FileHash 'package-lock.json').Hash
  if (-not (Test-Path $marca) -or (Get-Content $marca) -ne $lock) {
    Invoke-Npm ci --no-audit --no-fund
    Set-Content $marca $lock
  }
  Invoke-Npm test
  Invoke-Npm run build
} finally { Pop-Location }
Copy-Espelho (Join-Path $obra 'dist') $destino @()
Write-Host "Pronto: $destino" -ForegroundColor Green
