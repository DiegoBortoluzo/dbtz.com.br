# Regrava as falas do Sabonete e Pirulito com a voz pt-BR do Windows (so quando mudar frase ou velocidade).
# Corta o silencio das pontas e normaliza o volume.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$pasta = Join-Path $PSScriptRoot 'src\sabonete\audio'
$frases = @{ sabonete = 'Cheira o sabonete!'; pirulito = 'Lambe o pirulito!'; troca = 'Troca de m' + [char]227 + 'o!' }
$ritmos = @{ lento = -1; normal = 1; rapido = 4; turbo = 7 }
$formato = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 22050, 'Sixteen', 'Mono'
$voz = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voz.SelectVoice('Microsoft Maria Desktop')
foreach ($r in $ritmos.Keys) { foreach ($f in $frases.Keys) {
  $mem = New-Object IO.MemoryStream
  $voz.Rate = $ritmos[$r]
  $voz.SetOutputToAudioStream($mem, $formato)
  $voz.Speak($frases[$f])
  $voz.SetOutputToNull()
  $b = $mem.ToArray()
  $a = New-Object 'int16[]' ($b.Length / 2)
  [Buffer]::BlockCopy($b, 0, $a, 0, $a.Length * 2)
  $pico = 1; $ini = -1; $fim = 0
  for ($i = 0; $i -lt $a.Length; $i++) {
    $v = [Math]::Abs([int]$a[$i])
    if ($v -gt $pico) { $pico = $v }
    if ($v -gt 300) { if ($ini -lt 0) { $ini = $i }; $fim = $i }
  }
  if ($ini -lt 0) { throw "Fala vazia: $f $r" }
  $ini = [Math]::Max(0, $ini - 220); $fim = [Math]::Min($a.Length - 1, $fim + 660)
  $n = $fim - $ini + 1; $ganho = 31000 / $pico
  $w = New-Object IO.BinaryWriter ([IO.File]::Create((Join-Path $pasta "$f-$r.wav")))
  $w.Write([Text.Encoding]::ASCII.GetBytes('RIFF')); $w.Write([int](36 + $n * 2))
  $w.Write([Text.Encoding]::ASCII.GetBytes('WAVEfmt ')); $w.Write([int]16); $w.Write([int16]1); $w.Write([int16]1)
  $w.Write([int]22050); $w.Write([int]44100); $w.Write([int16]2); $w.Write([int16]16)
  $w.Write([Text.Encoding]::ASCII.GetBytes('data')); $w.Write([int]($n * 2))
  for ($i = $ini; $i -le $fim; $i++) { $w.Write([int16]($a[$i] * $ganho)) }
  $w.Close()
  '{0}-{1}: {2:N2} s, pico original {3}' -f $f, $r, ($n / 22050), $pico
} }
