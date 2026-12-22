# TEMPORARY: saves a small picture of the whole desktop.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$area = [System.Windows.Forms.SystemInformation]::VirtualScreen
$full = New-Object System.Drawing.Bitmap $area.Width, $area.Height
[System.Drawing.Graphics]::FromImage($full).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
$size = New-Object System.Drawing.Size 480, ([int](480 * $area.Height / $area.Width))
(New-Object System.Drawing.Bitmap $full, $size).Save("$PWD\desktop.jpg", [System.Drawing.Imaging.ImageFormat]::Jpeg)
