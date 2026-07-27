Option Explicit
On Error Resume Next

Dim ppt, target, args, shouldQuitPowerPoint
Set ppt = Nothing
Set target = Nothing
Set args = WScript.Arguments
shouldQuitPowerPoint = False

Sub QuitWithError(stage)
    Dim errorNumber
    errorNumber = Err.Number
    Err.Clear

    If Not (target Is Nothing) Then
        target.Saved = True
        target.Close
    End If
    If Not (ppt Is Nothing) And shouldQuitPowerPoint Then
        ppt.Quit
    End If

    WScript.StdOut.WriteLine "__LLBT_ERROR__" & stage & "|" & CStr(errorNumber)
    WScript.Quit 1
End Sub

Sub CheckError(stage)
    If Err.Number <> 0 Then
        QuitWithError stage
    End If
End Sub

If args.Count < 4 Then
    QuitWithError "INVALID_ARGUMENTS"
End If

Dim targetPath, openingSourceCount, closingNameIndex
Dim closingSectionName, closingSourcePath, hasClosingReplacement
targetPath = args(0)
openingSourceCount = CInt(args(1))
closingNameIndex = openingSourceCount + 2

If openingSourceCount < 0 Or args.Count < closingNameIndex + 2 Then
    QuitWithError "INVALID_ARGUMENTS"
End If

closingSectionName = args(closingNameIndex)
closingSourcePath = args(closingNameIndex + 1)
hasClosingReplacement = (Len(closingSectionName) > 0 And Len(closingSourcePath) > 0)

If openingSourceCount = 0 And Not hasClosingReplacement Then
    QuitWithError "INVALID_ARGUMENTS"
End If

Set ppt = CreateObject("PowerPoint.Application")
CheckError "CREATE_POWERPOINT"
shouldQuitPowerPoint = (ppt.Presentations.Count = 0)
CheckError "READ_OPEN_PRESENTATIONS"
ppt.Visible = True

Set target = ppt.Presentations.Open(targetPath, False, False, False)
CheckError "OPEN_BASE"

Dim totalSections, totalSlides, sectionIndex, slideIndex
Dim sectionName, openingSectionFound, closingSectionFound
totalSections = target.SectionProperties.Count
totalSlides = target.Slides.Count
openingSectionFound = False
closingSectionFound = False
CheckError "READ_SECTIONS"

For sectionIndex = 1 To totalSections
    sectionName = CStr(target.SectionProperties.Name(sectionIndex))
    CheckError "READ_SECTIONS"

    If Len(sectionName) > 0 And IsNumeric(sectionName) Then
        If target.SectionProperties.SlidesCount(sectionIndex) > 0 Then
            openingSectionFound = True
        End If
    End If

    If hasClosingReplacement And StrComp(sectionName, closingSectionName, 1) = 0 Then
        closingSectionFound = True
    End If
Next

If openingSourceCount > 0 And Not openingSectionFound Then
    QuitWithError "NO_SONG_SECTIONS"
End If
If hasClosingReplacement And Not closingSectionFound Then
    QuitWithError "MISSING_CLOSING_SECTION"
End If

For sectionIndex = totalSections To 1 Step -1
    target.SectionProperties.Delete sectionIndex, False
    CheckError "DELETE_SECTIONS"
Next

For slideIndex = totalSlides To 1 Step -1
    target.Slides.Item(slideIndex).Delete
    CheckError "DELETE_SLIDES"
Next

Dim maxFinalSections, finalNames(), finalCounts(), finalSectionCount
Dim sourceIndex, insertedCount
maxFinalSections = openingSourceCount + 1
ReDim finalNames(maxFinalSections)
ReDim finalCounts(maxFinalSections)
finalSectionCount = 0

For sourceIndex = 0 To openingSourceCount - 1
    insertedCount = target.Slides.InsertFromFile(args(sourceIndex + 2), target.Slides.Count)
    CheckError "INSERT_SLIDES"
    If insertedCount <= 0 Then
        QuitWithError "INSERT_SLIDES"
    End If

    finalSectionCount = finalSectionCount + 1
    finalNames(finalSectionCount) = CStr(sourceIndex + 1)
    finalCounts(finalSectionCount) = insertedCount
Next

If hasClosingReplacement Then
    insertedCount = target.Slides.InsertFromFile(closingSourcePath, target.Slides.Count)
    CheckError "INSERT_SLIDES"
    If insertedCount <= 0 Then
        QuitWithError "INSERT_SLIDES"
    End If

    finalSectionCount = finalSectionCount + 1
    finalNames(finalSectionCount) = closingSectionName
    finalCounts(finalSectionCount) = insertedCount
End If

Dim finalSectionStart, sectionResult
finalSectionStart = 1
For sectionIndex = 1 To finalSectionCount
    sectionResult = target.SectionProperties.AddBeforeSlide(finalSectionStart, finalNames(sectionIndex))
    CheckError "REBUILD_SECTIONS"
    finalSectionStart = finalSectionStart + finalCounts(sectionIndex)
Next

target.Save
CheckError "SAVE_RESULT"
target.Close
Set target = Nothing
If shouldQuitPowerPoint Then
    ppt.Quit
End If
Set ppt = Nothing

WScript.StdOut.WriteLine "__LLBT_OK__"
WScript.Quit 0
