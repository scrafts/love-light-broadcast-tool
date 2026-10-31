param(
    [ValidateSet('Info', 'Move', 'Inspect', 'HideSection', 'ShowSlide', 'AddSlide', 'Cleanup')][string]$Action,
    [string]$Directory,
    [string]$FileName,
    [int]$SlideIndex = 1,
    [switch]$QuitIfEmpty
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
try { $ppt = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') }
catch {
    if (Get-Process POWERPNT -ErrorAction SilentlyContinue) { $ppt = New-Object -ComObject PowerPoint.Application }
    elseif ($Action -eq 'Info') { '{"running":false}'; exit 0 }
    elseif ($Action -eq 'Cleanup') { exit 0 }
    else { throw }
}
try {
    if ($Action -eq 'Info') { '{"running":true}'; exit 0 }
    if ([IO.Path]::GetFileName($Directory) -notlike 'llbt-real-worship-*') { throw 'Not a disposable test directory.' }
    if ($Action -eq 'Cleanup') {
        for ($index = $ppt.Presentations.Count; $index -ge 1; $index--) {
            $presentation = $ppt.Presentations.Item($index)
            if ([string]::Equals($presentation.Path, $Directory, [StringComparison]::OrdinalIgnoreCase)) {
                try { $presentation.SlideShowWindow.View.Exit() } catch {}
                $presentation.Saved = -1
                $presentation.Close()
            }
        }
        if ($QuitIfEmpty -and $ppt.Presentations.Count -eq 0) { $ppt.Quit() }
    } else {
        $filePath = Join-Path $Directory $FileName
        foreach ($presentation in $ppt.Presentations) {
            if ([string]::Equals($presentation.FullName, $filePath, [StringComparison]::OrdinalIgnoreCase)) {
                $show = $null
                try { $show = $presentation.SlideShowWindow } catch {}
                if ($Action -eq 'HideSection') {
                    for ($sectionIndex = 1; $sectionIndex -le $presentation.SectionProperties.Count; $sectionIndex++) {
                        $start = $presentation.SectionProperties.FirstSlide($sectionIndex)
                        $count = $presentation.SectionProperties.SlidesCount($sectionIndex)
                        if ($SlideIndex -ge $start -and $SlideIndex -lt ($start + $count)) {
                            for ($index = $start; $index -lt ($start + $count); $index++) {
                                $presentation.Slides.Item($index).SlideShowTransition.Hidden = -1
                            }
                            break
                        }
                    }
                } elseif ($Action -eq 'AddSlide') {
                    [void]$presentation.Slides.Add(1, 12)
                } elseif ($Action -eq 'ShowSlide') {
                    $presentation.Slides.Item($SlideIndex).SlideShowTransition.Hidden = 0
                } elseif ($Action -eq 'Inspect') {
                    $slide = if ($null -ne $show) { $show.View.Slide } else { $presentation.Windows.Item(1).View.Slide }
                    @{ slideId = $slide.SlideID; index = $slide.SlideIndex } | ConvertTo-Json -Compress
                } elseif ($null -ne $show) { $show.View.GotoSlide($SlideIndex) }
                else { $presentation.Windows.Item(1).View.GotoSlide($SlideIndex) }
                exit 0
            }
        }
        throw 'Test presentation is not open.'
    }
} finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) }
