$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

# Slices source PNGs into card art.
# Each heroine yields 4 "looks" (4 crops/zooms of the same source frame).
# Output: public/art/<heroine>-<1..4>.jpg (600x800, 3:4)
# To replace art later, drop your own file with the same name into public/art/.

$root   = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$outDir = Join-Path $root "public\art"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$all = Get-ChildItem -Path $root -Recurse -Filter *.png |
    Where-Object { $_.FullName -notmatch 'preview-tmp|node_modules' }

function Find-Png([string]$pattern) {
    $hit = $all | Where-Object { $_.Name -like $pattern } | Select-Object -First 1
    if (-not $hit) { throw "Source not found: $pattern" }
    return $hit
}

$map = @(
    @{ id = "raiden";  pattern = "from-PixAI-2084917845742149500*" },
    @{ id = "yume";    pattern = "from-PixAI-2084918234189105182*" },
    @{ id = "fischl";  pattern = "from-PixAI-2084918490398470455*" },
    @{ id = "sucrose"; pattern = "from-PixAI-2084920328516068201*" },
    @{ id = "arle";    pattern = "from-PixAI-2084920669723801787*" },
    @{ id = "iris";    pattern = "from-PixAI-2084921918439018166*" },
    @{ id = "yuki";    pattern = "25970*" },
    @{ id = "backdrop";pattern = "25970*" }
)

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]90)

$TW = 600; $TH = 800
$targetAspect = $TW / $TH

foreach ($item in $map) {
    $file = Find-Png $item.pattern
    $src = [System.Drawing.Image]::FromFile($file.FullName)

    if ($item.id -eq "backdrop") {
        $bw = 900; $bh = 1200
        $bmp = New-Object System.Drawing.Bitmap $bw, $bh
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $ratio = $bw / $bh
        $sideW = [Math]::Min($src.Width, [Math]::Floor($src.Height * $ratio))
        $sideH = [Math]::Floor($sideW / $ratio)
        $sx = [int](($src.Width - $sideW) / 2)
        $sy = [int](($src.Height - $sideH) * 0.35)
        $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $bw, $bh), (New-Object System.Drawing.Rectangle $sx, $sy, $sideW, $sideH), [System.Drawing.GraphicsUnit]::Pixel)
        $dest = Join-Path $outDir "backdrop.jpg"
        $bmp.Save($dest, $codec, $encParams)
        $g.Dispose(); $bmp.Dispose()
        Write-Output ("backdrop -> {0}" -f $dest)
        $src.Dispose()
        continue
    }

    $W = $src.Width; $H = $src.Height
    $baseW = [Math]::Min($W, [Math]::Floor($H * $targetAspect))
    $baseH = [Math]::Floor($baseW / $targetAspect)
    $maxY = $H - $baseH

    $zoomW = [int]($baseW * 0.78)
    $zoomH = [int]($zoomW / $targetAspect)

    $crops = @(
        @{ w = $baseW; h = $baseH; x = [int](($W - $baseW) / 2); y = 0 },
        @{ w = $baseW; h = $baseH; x = [int](($W - $baseW) / 2); y = [int]($maxY * 0.42) },
        @{ w = $baseW; h = $baseH; x = [int](($W - $baseW) / 2); y = [int]($maxY * 0.88) },
        @{ w = $zoomW; h = $zoomH; x = [int](($W - $zoomW) / 2); y = [int]($H * 0.03) }
    )

    for ($i = 0; $i -lt 4; $i++) {
        $c = $crops[$i]
        $bmp = New-Object System.Drawing.Bitmap $TW, $TH
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $TW, $TH), (New-Object System.Drawing.Rectangle $c.x, $c.y, $c.w, $c.h), [System.Drawing.GraphicsUnit]::Pixel)
        $dest = Join-Path $outDir ("{0}-{1}.jpg" -f $item.id, ($i + 1))
        $bmp.Save($dest, $codec, $encParams)
        $g.Dispose(); $bmp.Dispose()
        Write-Output ("{0}-{1} <- {2}" -f $item.id, ($i + 1), $file.Name)
    }
    $src.Dispose()
}

Write-Output "Done."
