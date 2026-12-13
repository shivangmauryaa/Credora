# Local Windows OCR. The image stays in memory.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$engine=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]::TryCreateFromUserProfileLanguages()
if(!$engine){exit 1}
if($args[0] -eq 'probe'){Write-Output 'ready'; exit 0}
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Wait-WindowsOperation($Operation,[Type]$Type){
  $task=$asTask.MakeGenericMethod($Type).Invoke($null,@($Operation))
  return $task.GetAwaiter().GetResult()
}
$memory=[IO.MemoryStream]::new()
[Console]::OpenStandardInput().CopyTo($memory)
$stream=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]::new()
$writer=[Windows.Storage.Streams.DataWriter,Windows.Storage.Streams,ContentType=WindowsRuntime]::new($stream)
$writer.WriteBytes($memory.ToArray())
[void](Wait-WindowsOperation $writer.StoreAsync() ([uint32]))
[void]$writer.DetachStream()
$stream.Seek(0)
$decoderType=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$decoder=Wait-WindowsOperation ($decoderType::CreateAsync($stream)) $decoderType
if($decoder.PixelWidth -gt 4096 -or $decoder.PixelHeight -gt 4096){exit 2}
$bitmap=Wait-WindowsOperation ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,[Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore)) ([Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime])
$result=Wait-WindowsOperation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime])
[Console]::Write(($result.Lines | ForEach-Object {$_.Text}) -join [Environment]::NewLine)
