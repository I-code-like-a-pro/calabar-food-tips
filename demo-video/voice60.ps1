# Usage: powershell -File voice60.ps1 <script.json> <out-folder> <voice name>   Makes one WAV per line.
param($Json,$OutDir,$Voice)
Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;$s.SelectVoice($Voice)
New-Item -ItemType Directory -Force $OutDir|Out-Null
$l=Get-Content $Json -Raw -Encoding UTF8|ConvertFrom-Json
foreach($x in $l){$s.SetOutputToWaveFile((Join-Path $OutDir "v$($x.id).wav"));$s.Speak($x.say);$s.SetOutputToNull()}
