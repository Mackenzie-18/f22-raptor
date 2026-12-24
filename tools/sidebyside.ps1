# Places a render beside its reference photo at the same height, for review.
# Usage (inline, no script-policy change needed): paste into a PowerShell session as a function, or run -a review/x.png -b C:\...\photo.jpg -out review/cmp.png [-h 700] [-cropA x,y,w,h] [-cropB x,y,w,h]
param([string]$a,[string]$b,[string]$out,[int]$h=700,[string]$cropA='',[string]$cropB='')
Add-Type -AssemblyName System.Drawing
function Get-Pic($p,$c){ $i=[Drawing.Image]::FromFile((Resolve-Path $p)); $r=New-Object Drawing.Rectangle 0,0,$i.Width,$i.Height; if($c){$v=$c.Split(',')|%{[int]$_}; $r=New-Object Drawing.Rectangle $v[0],$v[1],$v[2],$v[3]}; return @{img=$i;rect=$r} }
$picA=Get-Pic $a $cropA; $picB=Get-Pic $b $cropB
$wa=[int]($h*$picA.rect.Width/$picA.rect.Height); $wb=[int]($h*$picB.rect.Width/$picB.rect.Height)
$o=New-Object Drawing.Bitmap ($wa+$wb+10),$h; $g=[Drawing.Graphics]::FromImage($o); $g.InterpolationMode='HighQualityBicubic'; $g.Clear([Drawing.Color]::White)
$g.DrawImage($picA.img,(New-Object Drawing.Rectangle 0,0,$wa,$h),$picA.rect,[Drawing.GraphicsUnit]::Pixel)
$g.DrawImage($picB.img,(New-Object Drawing.Rectangle ($wa+10),0,$wb,$h),$picB.rect,[Drawing.GraphicsUnit]::Pixel)
$g.Dispose(); $o.Save([IO.Path]::Combine((Get-Location).Path,$out)); $o.Dispose(); $picA.img.Dispose(); $picB.img.Dispose(); "saved $out"
