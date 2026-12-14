# Usage: powershell -File voice.ps1 <out-folder> [voice name]   Makes one WAV per spoken line.
param($OutDir,$Voice)
Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.GetInstalledVoices()|ForEach-Object{"voice: $($_.VoiceInfo.Name) $($_.VoiceInfo.Culture) $($_.VoiceInfo.Gender)"}
if($Voice){$s.SelectVoice($Voice)}
New-Item -ItemType Directory -Force $OutDir|Out-Null
$lines=[ordered]@{
 '1'='Food prices keep changing. Your money does not stretch.'
 '2'='What should my family buy this week?'
 '3'='Every week, we check prices in Calabar markets.'
 '4'='Then we send one simple tip on WhatsApp. In this example, rice is unusually expensive next to garry. Swap one kilo, and save about fifteen hundred naira.'
 '5'='One tip. You decide.'
 '6'='One free message a week. No app to download. If we are not sure, we do not send a tip.'}
foreach($k in $lines.Keys){$f=Join-Path $OutDir "v$k.wav";$s.SetOutputToWaveFile($f);$s.Speak($lines[$k]);$s.SetOutputToNull()}
