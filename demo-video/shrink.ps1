# Usage: powershell -File shrink.ps1 <in.mp4> <out-folder> <out-name.mp4>   Re-encodes to a small 720p H.264 file.
param($In,$OutDir,$Name)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Storage.StorageFolder,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Media.Transcoding.MediaTranscoder,Windows.Media.Transcoding,ContentType=WindowsRuntime]
[void][Windows.Media.MediaProperties.MediaEncodingProfile,Windows.Media.MediaProperties,ContentType=WindowsRuntime]
$m=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1}
function Wait-Op($op,$type){$g=($m|Where-Object{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'})[0].MakeGenericMethod($type);$t=$g.Invoke($null,@($op));$t.Wait();$t.Result}
$src=Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path $In).Path)) ([Windows.Storage.StorageFile])
$dir=Wait-Op ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync((Resolve-Path $OutDir).Path)) ([Windows.Storage.StorageFolder])
$dst=Wait-Op ($dir.CreateFileAsync($Name,[Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
$p=[Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4([Windows.Media.MediaProperties.VideoEncodingQuality]::HD720p)
$p.Video.Bitrate=3000000
$r=Wait-Op ((New-Object Windows.Media.Transcoding.MediaTranscoder).PrepareFileTranscodeAsync($src,$dst,$p)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
if(-not $r.CanTranscode){throw "Cannot transcode: $($r.FailureReason)"}
$a=($m|Where-Object{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1'})[0].MakeGenericMethod([double])
$a.Invoke($null,@($r.TranscodeAsync())).Wait()
"done $((Get-Item (Join-Path $OutDir $Name)).Length) bytes"
