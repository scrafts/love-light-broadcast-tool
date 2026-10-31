param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('Setup', 'Inspect', 'ActivateOther', 'GoTo', 'RenameSection', 'ShiftSection', 'DeleteSection', 'CloseMain', 'Cleanup')]
    [string]$Action,
    [Parameter(Mandatory = $true)]
    [string]$Directory,
    [int]$SlideIndex = 1,
    [switch]$QuitIfEmpty
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$mainPath = Join-Path $Directory 'integration main.pptx'
$otherPath = Join-Path $Directory 'integration other.pptx'
$startedApplication = $false
$ppt = $null
try {
    $ppt = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
} catch {
    if ($Action -eq 'Cleanup') { exit 0 }
    if ($Action -ne 'Setup') { throw }
    $alreadyRunning = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
    $ppt = New-Object -ComObject PowerPoint.Application
    $startedApplication = -not $alreadyRunning
}

function Find-TestPresentation([string]$FilePath) {
    foreach ($presentation in $ppt.Presentations) {
        if ([string]::Equals($presentation.FullName, $FilePath, [StringComparison]::OrdinalIgnoreCase)) {
            return $presentation
        }
    }
    return $null
}

function Read-TestState([string]$FilePath) {
    $presentation = Find-TestPresentation $FilePath
    if ($null -eq $presentation) { return @{ isOpen = $false } }
    $showWindow = $null
    try { $showWindow = $presentation.SlideShowWindow } catch {}
    $currentSlide = if ($null -ne $showWindow) {
        $showWindow.View.Slide.SlideIndex
    } else {
        $presentation.Windows.Item(1).View.Slide.SlideIndex
    }
    return @{
        isOpen = $true
        currentSlide = $currentSlide
        slideCount = $presentation.Slides.Count
        isSlideShow = $null -ne $showWindow
    }
}

try {
    switch ($Action) {
        'Setup' {
            $ppt.Visible = -1
            foreach ($fixture in @(@{ path = $mainPath; count = 4 }, @{ path = $otherPath; count = 2 })) {
                if (Test-Path -LiteralPath $fixture.path) { throw 'Fixture already exists; refusing to overwrite.' }
                $presentation = $ppt.Presentations.Add(-1)
                for ($index = 1; $index -le $fixture.count; $index++) {
                    $slide = $presentation.Slides.Add($index, 12)
                    $label = $slide.Shapes.AddTextbox(1, 60, 100, 600, 200)
                    $label.TextFrame.TextRange.Text = "LLBT integration test - slide $index"
                    $label.TextFrame.TextRange.Font.Size = 36
                }
                if ($fixture.path -eq $mainPath) {
                    $praiseName = ([string][char]0xCC2C) + [char]0xC591
                    $wordName = ([string][char]0xB9D0) + [char]0xC500
                    [void]$presentation.SectionProperties.AddBeforeSlide(1, $praiseName)
                    [void]$presentation.SectionProperties.AddBeforeSlide(3, $wordName)
                    [void]$presentation.SectionProperties.AddSection(2, 'Empty')
                }
                $presentation.SaveAs($fixture.path, 24)
            }
            # Keep a second deck open so the controller must identify its target by path.
            $main = Find-TestPresentation $mainPath
            $main.Close()
            @{ version = $ppt.Version; startedApplication = $startedApplication } | ConvertTo-Json -Compress
        }
        'Inspect' {
            @{ main = (Read-TestState $mainPath); other = (Read-TestState $otherPath) } | ConvertTo-Json -Compress
        }
        'ActivateOther' {
            $other = Find-TestPresentation $otherPath
            $other.Windows.Item(1).Activate()
        }
        'GoTo' {
            $main = Find-TestPresentation $mainPath
            $showWindow = $null
            try { $showWindow = $main.SlideShowWindow } catch {}
            if ($null -ne $showWindow) { $showWindow.View.GotoSlide($SlideIndex) }
            else { $main.Windows.Item(1).View.GotoSlide($SlideIndex) }
        }
        'RenameSection' {
            $main = Find-TestPresentation $mainPath
            $praiseName = ([string][char]0xCC2C) + [char]0xC591
            $main.SectionProperties.Rename(3, $praiseName)
        }
        'ShiftSection' {
            $main = Find-TestPresentation $mainPath
            [void]$main.Slides.Add(1, 12)
        }
        'DeleteSection' {
            $main = Find-TestPresentation $mainPath
            $main.SectionProperties.Delete(3, $false)
        }
        'CloseMain' {
            $main = Find-TestPresentation $mainPath
            if ($null -ne $main) { $main.Saved = -1; $main.Close() }
        }
        'Cleanup' {
            foreach ($filePath in @($mainPath, $otherPath)) {
                $presentation = Find-TestPresentation $filePath
                if ($null -ne $presentation) {
                    try { $presentation.SlideShowWindow.View.Exit() } catch {}
                    $presentation.Saved = -1
                    $presentation.Close()
                }
            }
            if ($QuitIfEmpty -and $ppt.Presentations.Count -eq 0) { $ppt.Quit() }
        }
    }
} finally {
    if ($null -ne $ppt) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) }
}
