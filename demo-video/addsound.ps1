# Usage: powershell -File addsound.ps1 <in.mp4> <voice.wav> <out-folder> <out-name.mp4>   Adds the voice track and saves a small 720p file.
param($In,$Wav,$OutDir,$Name,[int]$Rate=3000000)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Storage.StorageFolder,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Media.Editing.MediaComposition,Windows.Media.Editing,ContentType=WindowsRuntime]
[void][Windows.Media.Editing.MediaClip,Windows.Media.Editing,ContentType=WindowsRuntime]
[void][Windows.Media.Editing.BackgroundAudioTrack,Windows.Media.Editing,ContentType=WindowsRuntime]
[void][Windows.Media.MediaProperties.MediaEncodingProfile,Windows.Media.MediaProperties,ContentType=WindowsRuntime]
[void][Windows.Media.Transcoding.TranscodeFailureReason,Windows.Media.Transcoding,ContentType=WindowsRuntime]
$m=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1}
function Wait-Op($op,$type){$g=($m|Where-Object{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'})[0].MakeGenericMethod($type);$t=$g.Invoke($null,@($op));$t.Wait();$t.Result}
function Get-WinFile($p){Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path $p).Path)) ([Windows.Storage.StorageFile])}
$v=Wait-Op ([Windows.Media.Editing.MediaClip]::CreateFromFileAsync((Get-WinFile $In))) ([Windows.Media.Editing.MediaClip])
$a=Wait-Op ([Windows.Media.Editing.BackgroundAudioTrack]::CreateFromFileAsync((Get-WinFile $Wav))) ([Windows.Media.Editing.BackgroundAudioTrack])
$c=New-Object Windows.Media.Editing.MediaComposition;
[void][System.Collections.Generic.ICollection[Windows.Media.Editing.MediaClip]].GetMethod('Add').Invoke($c.Clips,@($v))
[void][System.Collections.Generic.ICollection[Windows.Media.Editing.BackgroundAudioTrack]].GetMethod('Add').Invoke($c.BackgroundAudioTracks,@($a))
$dir=Wait-Op ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync((Resolve-Path $OutDir).Path)) ([Windows.Storage.StorageFolder])
$dst=Wait-Op ($dir.CreateFileAsync($Name,[Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
$p=[Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4([Windows.Media.MediaProperties.VideoEncodingQuality]::HD720p);$p.Video.Bitrate=$Rate
$g=($m|Where-Object{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperationWithProgress`2'})[0].MakeGenericMethod([Windows.Media.Transcoding.TranscodeFailureReason],[double])
$t=$g.Invoke($null,@($c.RenderToFileAsync($dst,[Windows.Media.Editing.MediaTrimmingPreference]::Precise,$p)));$t.Wait()
"result: $($t.Result)  bytes: $((Get-Item (Join-Path $OutDir $Name)).Length)"
