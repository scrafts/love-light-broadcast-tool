Option Explicit
On Error Resume Next

Sub Fail(code)
    WScript.StdOut.WriteLine "__LLBT_CONTROL_ERROR__|" & code
    WScript.Quit 1
End Sub

Sub CheckError(code)
    If Err.Number <> 0 Then Fail code
End Sub

If WScript.Arguments.Count < 3 Or WScript.Arguments.Count > 5 Then Fail "INVALID_ARGUMENTS"

Dim action, filePath, slideIndex, requestedSectionId
Dim requestedSlideId
action = WScript.Arguments(0)
filePath = WScript.Arguments(1)
slideIndex = CLng(WScript.Arguments(2))
CheckError "INVALID_ARGUMENTS"
requestedSectionId = ""
If WScript.Arguments.Count >= 4 Then requestedSectionId = WScript.Arguments(3)
requestedSlideId = 0
If WScript.Arguments.Count = 5 Then requestedSlideId = CLng(WScript.Arguments(4))
CheckError "INVALID_ARGUMENTS"

Select Case action
    Case "open", "status", "content", "start", "previous", "next", "goto", "slide", "section", "end"
    Case Else
        Fail "INVALID_ARGUMENTS"
End Select

Dim ppt, target, presentation, showWindow, documentWindow
Set ppt = Nothing
Set target = Nothing
Set showWindow = Nothing
Set documentWindow = Nothing

Set ppt = GetObject(, "PowerPoint.Application")
Err.Clear
If ppt Is Nothing Then
    If action <> "open" Then
        ' Office may not publish its running object until it loses focus.
        ' PowerPoint is a multi-use automation server: when its process exists,
        ' CreateObject attaches to that server without opening a presentation.
        Dim runningProcesses
        Set runningProcesses = GetObject("winmgmts:root\cimv2").ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name='POWERPNT.EXE'")
        If Err.Number <> 0 Then Fail "NOT_RUNNING"
        If runningProcesses.Count = 0 Then Fail "NOT_RUNNING"
    End If
    Set ppt = CreateObject("PowerPoint.Application")
    CheckError "CREATE_POWERPOINT"
End If

' Match the full path, never the active window: several decks may be open.
For Each presentation In ppt.Presentations
    If StrComp(presentation.FullName, filePath, 1) = 0 Then
        Set target = presentation
        Exit For
    End If
Next
CheckError "READ_STATE"

If target Is Nothing Then
    If action <> "open" Then Fail "NOT_OPEN"
    ppt.Visible = True
    Set target = ppt.Presentations.Open(filePath, False, False, True)
    CheckError "OPEN_FILE"
End If

Dim slideCount, currentSlide, showFlag, nextSlide
slideCount = target.Slides.Count
CheckError "READ_STATE"
If slideCount = 0 And action <> "open" And action <> "status" And action <> "content" And action <> "section" Then Fail "EMPTY_PRESENTATION"

Dim sectionCount, sectionIndex, sectionIds(), sectionNames(), sectionStarts(), sectionSizes(), matchedSection
Dim sectionVisible(), sectionFirstVisible(), visibilityIndex
sectionCount = target.SectionProperties.Count
CheckError "READ_SECTIONS"
ReDim sectionIds(sectionCount), sectionNames(sectionCount), sectionStarts(sectionCount), sectionSizes(sectionCount)
ReDim sectionVisible(sectionCount), sectionFirstVisible(sectionCount)
matchedSection = 0
For sectionIndex = 1 To sectionCount
    sectionIds(sectionIndex) = CStr(target.SectionProperties.SectionID(sectionIndex))
    sectionNames(sectionIndex) = CStr(target.SectionProperties.Name(sectionIndex))
    sectionStarts(sectionIndex) = target.SectionProperties.FirstSlide(sectionIndex)
    sectionSizes(sectionIndex) = target.SectionProperties.SlidesCount(sectionIndex)
    CheckError "READ_SECTIONS"
    sectionVisible(sectionIndex) = 0
    If sectionSizes(sectionIndex) > 0 Then
        For visibilityIndex = sectionStarts(sectionIndex) To sectionStarts(sectionIndex) + sectionSizes(sectionIndex) - 1
            If Not target.Slides(visibilityIndex).SlideShowTransition.Hidden Then
                sectionVisible(sectionIndex) = 1
                sectionFirstVisible(sectionIndex) = visibilityIndex
                Exit For
            End If
        Next
        CheckError "READ_SECTIONS"
    End If
    If StrComp(sectionIds(sectionIndex), requestedSectionId, 1) = 0 Then matchedSection = sectionIndex
Next

' Resolve the section again at command time; stored slide numbers may have changed.
If action = "section" Then
    If matchedSection = 0 Then Fail "MISSING_SECTION"
    If sectionSizes(matchedSection) = 0 Then Fail "EMPTY_SECTION"
    If sectionVisible(matchedSection) = 0 Then Fail "HIDDEN_SECTION"
    slideIndex = sectionFirstVisible(matchedSection)
    action = "goto"
End If
If action = "slide" Then
    slideIndex = target.Slides.FindBySlideID(requestedSlideId).SlideIndex
    CheckError "MISSING_SLIDE"
    action = "goto"
End If

' SlideShowWindow raises an error when this deck has no running show.
Set showWindow = target.SlideShowWindow
Err.Clear
' Exit before reading the current slide: the show may be on its final black screen.
If action = "end" And Not (showWindow Is Nothing) Then
    showWindow.View.Exit
    CheckError "CONTROL_FAILED"
    Set showWindow = Nothing
End If
currentSlide = 1
If slideCount = 0 Then
    currentSlide = 0
ElseIf Not (showWindow Is Nothing) Then
    If showWindow.View.State = 5 Then
        currentSlide = slideCount
    Else
        currentSlide = showWindow.View.Slide.SlideIndex
    End If
    CheckError "READ_STATE"
Else
    If target.Windows.Count > 0 Then
        Set documentWindow = target.Windows(1)
        currentSlide = documentWindow.View.Slide.SlideIndex
        If Err.Number <> 0 Then
            Err.Clear
            currentSlide = documentWindow.Selection.SlideRange(1).SlideIndex
            If Err.Number <> 0 Then
                Err.Clear
                currentSlide = 1
            End If
        End If
    End If
End If

Select Case action
    Case "start"
        If showWindow Is Nothing Then
            ' Manual advancing prevents saved rehearsal timings from taking over.
            target.SlideShowSettings.AdvanceMode = 1
            target.SlideShowSettings.RangeType = 1
            Set showWindow = target.SlideShowSettings.Run
            CheckError "CONTROL_FAILED"
            showWindow.View.GotoSlide currentSlide
            CheckError "CONTROL_FAILED"
        End If
    Case "previous", "next", "goto"
        nextSlide = currentSlide
        If action = "previous" And currentSlide > 1 Then nextSlide = currentSlide - 1
        If action = "next" And currentSlide < slideCount Then nextSlide = currentSlide + 1
        If action = "goto" Then nextSlide = slideIndex
        If nextSlide < 1 Or nextSlide > slideCount Then Fail "INVALID_SLIDE"

        If nextSlide <> currentSlide Then
            If Not (showWindow Is Nothing) Then
                ' Move a whole slide; do not advance animations or exit at the end.
                showWindow.View.GotoSlide nextSlide
            Else
                If documentWindow Is Nothing Then Fail "CONTROL_FAILED"
                documentWindow.ViewType = 9
                documentWindow.View.GotoSlide nextSlide
            End If
            CheckError "CONTROL_FAILED"
            currentSlide = nextSlide
        End If
End Select

showFlag = 0
If Not (showWindow Is Nothing) Then showFlag = 1
' Encode UTF-16 code units as ASCII hex to preserve Korean and special names.
Function EncodeSectionName(value)
    Dim position, encoded
    encoded = ""
    For position = 1 To Len(value)
        encoded = encoded & Right("0000" & Hex(AscW(Mid(value, position, 1)) And &HFFFF&), 4)
    Next
    EncodeSectionName = encoded
End Function

WScript.StdOut.WriteLine "__LLBT_STATE__|" & currentSlide & "|" & slideCount & "|" & showFlag
If slideCount > 0 Then WScript.StdOut.WriteLine "__LLBT_CURRENT_ID__|" & target.Slides(currentSlide).SlideID
WScript.StdOut.WriteLine "__LLBT_SECTIONS__|" & sectionCount
For sectionIndex = 1 To sectionCount
    WScript.StdOut.WriteLine "__LLBT_SECTION__|" & sectionIds(sectionIndex) & "|" & sectionStarts(sectionIndex) & "|" & sectionSizes(sectionIndex) & "|" & EncodeSectionName(sectionNames(sectionIndex)) & "|" & sectionVisible(sectionIndex)
Next

Sub WriteShapeText(shape, slideNumber)
    Dim childIndex, text
    If shape.Type = 6 Then
        For childIndex = 1 To shape.GroupItems.Count
            WriteShapeText shape.GroupItems(childIndex), slideNumber
        Next
    ElseIf shape.HasTextFrame Then
        If shape.TextFrame.HasText Then
            text = shape.TextFrame.TextRange.Text
            WScript.StdOut.WriteLine "__LLBT_SHAPE__|" & slideNumber & "|" & CLng(shape.Left * 100) & "|" & CLng(shape.Top * 100) & "|" & CLng(shape.Width * 100) & "|" & CLng(shape.Height * 100) & "|" & EncodeSectionName(shape.Name) & "|" & EncodeSectionName(text)
        End If
    End If
End Sub

If action = "content" Or action = "open" Then
    Dim contentSlide, contentIndex, shape, hiddenFlag
    WScript.StdOut.WriteLine "__LLBT_SLIDES__|" & slideCount
    For contentIndex = 1 To slideCount
        Set contentSlide = target.Slides(contentIndex)
        hiddenFlag = 0
        If contentSlide.SlideShowTransition.Hidden Then hiddenFlag = 1
        WScript.StdOut.WriteLine "__LLBT_SLIDE__|" & contentIndex & "|" & contentSlide.SlideID & "|" & hiddenFlag
        For Each shape In contentSlide.Shapes
            WriteShapeText shape, contentIndex
        Next
        CheckError "READ_CONTENT"
    Next
End If
' Never save, close a deck, or quit the user's PowerPoint instance here.
