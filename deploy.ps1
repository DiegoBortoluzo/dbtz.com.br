<#
  Deploy do dbtz.com.br para a HostGator (FTPS explícito, via WinSCP).

  Uso:
    .\deploy.ps1            -> simulação: lista o que seria enviado, não envia nada
    .\deploy.ps1 -Enviar    -> envia de verdade

  Credencial: guardada no Gerenciador de Credenciais do Windows (nunca no projeto):
    cmdkey /generic:dbtz-ftp /user:adm@dbtz.com.br /pass

  Regras de segurança:
    - Só sobem arquivos versionados no git (git ls-files). Arquivos ignorados,
      como AuditoriaFolha/amostras (dados reais de clientes) e sorteio/links.txt, nunca sobem.
    - Arquivos internos (fontes Protheus, scripts geradores, documentação, servidor do SeuQR)
      ficam de fora pela lista $Excluir.
    - Nada é apagado no servidor.
#>
param(
  [switch]$Enviar,
  [string]$HostName = 'br308.hostgator.com.br',
  [int]$Porta = 21,
  [string]$PastaRemota = '/public_html/dbtz.com.br',
  [string]$Credencial = 'dbtz-ftp'
)
$ErrorActionPreference = 'Stop'
$raiz = $PSScriptRoot

# Padrões (caminho relativo com /) que nunca sobem
$Excluir = @(
  '.gitignore', '*/.gitignore', '.vscode/*', '.claude/*', 'deploy.ps1', '_rascunhos/*',
  '*.prw', '*.tlpp', '*.md', '*.sql',
  'AuditoriaFolha/amostras/*', 'sorteio/links.txt', 'sorteio/gerar.js',
  'CalendarioObrigacoes/gerar-ics.js', 'Tabela03eSocial/atualizar-tabelas.js',
  'SeuQR/server.js', 'SeuQR/package.json', 'SeuQR/package-lock.json', 'SeuQR/.env*', '*/node_modules/*',
  'CaminhoDoBem/funcao-*.ts', 'jogos-app/*'
)

# ---------- Credencial do Windows ----------
if (-not ('DbtzCred' -as [type])) {
  Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class DbtzCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDENTIAL { public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob;
    public int Persist; public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredRead(string t, int type, int f, out IntPtr c);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr c);
  public static string[] Ler(string alvo) {
    IntPtr p; if (!CredRead(alvo, 1, 0, out p)) return null;
    try { var c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      return new[] { c.UserName, Marshal.PtrToStringUni(c.CredentialBlob, c.CredentialBlobSize / 2) }; }
    finally { CredFree(p); }
  }
}
'@
}
$cred = [DbtzCred]::Ler($Credencial)
if (-not $cred) { throw "Credencial '$Credencial' não encontrada. Rode: cmdkey /generic:$Credencial /user:adm@dbtz.com.br /pass" }

# ---------- Arquivos elegíveis (versionados e não excluídos) ----------
Push-Location $raiz
try { $versionados = git -c core.quotepath=off ls-files } finally { Pop-Location }
$elegiveis = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
foreach ($f in $versionados) {
  $fora = $false
  foreach ($p in $Excluir) { if ($f -like $p) { $fora = $true; break } }
  if (-not $fora -and (Test-Path -LiteralPath (Join-Path $raiz $f))) { [void]$elegiveis.Add($f) }
}
$pendentes = git -C $raiz status --porcelain
if ($pendentes) { Write-Warning "Há alterações não commitadas; o deploy envia os arquivos como estão no disco." }

# ---------- Sessão FTPS ----------
Add-Type -Path (Join-Path ${env:ProgramFiles(x86)} 'WinSCP\WinSCPnet.dll')
$opt = New-Object WinSCP.SessionOptions -Property @{
  Protocol = [WinSCP.Protocol]::Ftp; FtpSecure = [WinSCP.FtpSecure]::Explicit
  HostName = $HostName; PortNumber = $Porta; UserName = $cred[0]; Password = $cred[1]
}
$cred = $null
$sessao = New-Object WinSCP.Session
try {
  $sessao.Open($opt)
  if (-not $sessao.FileExists($PastaRemota)) {
    Write-Host "Pasta remota '$PastaRemota' não existe. Conteúdo da raiz do FTP:" -ForegroundColor Yellow
    $sessao.ListDirectory('/').Files | Where-Object { $_.Name -notin '.', '..' } | ForEach-Object { '  ' + $_.Name }
    return
  }
  $trf = New-Object WinSCP.TransferOptions -Property @{ TransferMode = [WinSCP.TransferMode]::Binary }
  $dif = $sessao.CompareDirectories([WinSCP.SynchronizationMode]::Remote, $raiz, $PastaRemota, $false, $false,
    [WinSCP.SynchronizationCriteria]::Either, $trf)
  $lista = @()
  foreach ($d in $dif) {
    if ($d.Action -ne [WinSCP.SynchronizationAction]::UploadNew -and $d.Action -ne [WinSCP.SynchronizationAction]::UploadUpdate) { continue }
    if ($d.IsDirectory) {
      # Pasta nova: o WinSCP aponta só a pasta; entram todos os arquivos elegíveis dentro dela
      $relDir = $d.Local.FileName.Substring($raiz.Length).TrimStart('\').Replace('\', '/') + '/'
      foreach ($f in $elegiveis) { if ($f.StartsWith($relDir, [StringComparison]::OrdinalIgnoreCase)) { $lista += [pscustomobject]@{ Acao = 'novo'; Arquivo = $f; Dif = $null } } }
      continue
    }
    $rel = $d.Local.FileName.Substring($raiz.Length).TrimStart('\').Replace('\', '/')
    if ($elegiveis.Contains($rel)) { $lista += [pscustomobject]@{ Acao = $(if ($d.Action -eq 'UploadNew') { 'novo' } else { 'atualizado' }); Arquivo = $rel; Dif = $d } }
  }
  if (-not $lista.Count) { Write-Host 'Servidor já está atualizado. Nada a enviar.' -ForegroundColor Green; return }
  $lista | Sort-Object Arquivo | Format-Table Acao, Arquivo -AutoSize | Out-String -Width 200 | Write-Host
  Write-Host "$($lista.Count) arquivo(s) para enviar ($(@($lista | Where-Object Acao -eq 'novo').Count) novos)." -ForegroundColor Cyan
  if (-not $Enviar) { Write-Host 'Simulação: nada foi enviado. Rode com -Enviar para publicar.' -ForegroundColor Yellow; return }

  # Cria pastas remotas que faltam e envia
  foreach ($e in ($lista | Sort-Object Arquivo)) {
    $destino = "$PastaRemota/$($e.Arquivo)"
    $pasta = $destino.Substring(0, $destino.LastIndexOf('/'))
    $partes = $pasta.Substring($PastaRemota.Length).Trim('/').Split('/') | Where-Object { $_ }
    $atual = $PastaRemota
    foreach ($p in $partes) { $atual = "$atual/$p"; if (-not $sessao.FileExists($atual)) { $sessao.CreateDirectory($atual) } }
    $r = $sessao.PutFiles((Join-Path $raiz $e.Arquivo), $destino, $false, $trf)
    $r.Check()
    Write-Host "  enviado: $($e.Arquivo)"
  }
  Write-Host "Deploy concluído: $($lista.Count) arquivo(s)." -ForegroundColor Green
}
finally { $sessao.Dispose() }
