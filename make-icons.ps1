Add-Type -AssemblyName System.Drawing

if (-not (Test-Path "public")) {
  New-Item -ItemType Directory -Path "public" | Out-Null
}

foreach ($s in 180, 192, 512) {
  $bmp = New-Object System.Drawing.Bitmap($s, $s)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::FromArgb(15, 23, 42))

  $p = [int]($s * 0.18)
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(16, 185, 129), [int]($s * 0.07))
  $g.DrawEllipse($pen, $p, $p, $s - 2 * $p, $s - 2 * $p)

  $font = New-Object System.Drawing.Font('Arial', [int]($s * 0.36), [System.Drawing.FontStyle]::Bold)
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = 'Center'
  $sf.LineAlignment = 'Center'
  $g.DrawString('AV', $font, $brush, [System.Drawing.RectangleF]::new(0, 0, $s, $s), $sf)

  $name = if ($s -eq 180) { 'apple-touch-icon.png' } else { "icon-$s.png" }
  $bmp.Save("public\$name", [System.Drawing.Imaging.ImageFormat]::Png)

  $g.Dispose()
  $bmp.Dispose()
}

Write-Host "Icons created in public folder!"
