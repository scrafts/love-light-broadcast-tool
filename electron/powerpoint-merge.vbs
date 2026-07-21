Option Explicit
On Error Resume Next

Dim ppt, target, args
Set ppt = Nothing
Set target = Nothing
Set args = WScript.Arguments

Sub QuitWithError(stage)
    Dim errorNumber
    errorNumber = Err.Number
    Err.Clear

    If Not (target Is Nothing) Then
        target.Saved = True
        target.Close
    End If
    If Not (ppt Is Nothing) Then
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

If openingSourceCount < 1 Or args.Count < closingNameIndex + 2 Then
    QuitWithError "INVALID_ARGUMENTS"
End If

closingSectionName = args(closingNameIndex)
closingSourcePath = args(closingNameIndex + 1)
hasClosingReplacement = (Len(closingSectionName) > 0 And Len(closingSourcePath) > 0)

Set ppt = CreateObject("PowerPoint.Application")
CheckError "CREATE_POWERPOINT"
ppt.Visible = True

Set target = ppt.Presentations.Open(targetPath, False, False, False)
CheckError "OPEN_BASE"

Dim totalSections, totalSlides
totalSections = target.SectionProperties.Count
totalSlides = target.Slides.Count
CheckError "READ_SECTIONS"

Dim sectionNames(), sectionStarts(), sectionCounts()
Dim sectionIsOpening(), sectionIsClosing(), slidesToDelete()
ReDim sectionNames(totalSections)
ReDim sectionStarts(totalSections)
ReDim sectionCounts(totalSections)
ReDim sectionIsOpening(totalSections)
ReDim sectionIsClosing(totalSections)
ReDim slidesToDelete(totalSlides)

Dim sectionIndex, slideIndex, openingSlideCount, closingSectionFound
Dim sectionName, sectionStart, sectionCount, isOpeningSection, isClosingSection
openingSlideCount = 0
closingSectionFound = False

For sectionIndex = 1 To totalSections
    sectionName = CStr(target.SectionProperties.Name(sectionIndex))
    sectionStart = target.SectionProperties.FirstSlide(sectionIndex)
    sectionCount = target.SectionProperties.SlidesCount(sectionIndex)
    CheckError "READ_SECTIONS"

    isOpeningSection = (Len(sectionName) > 0 And IsNumeric(sectionName))
    isClosingSection = (hasClosingReplacement And StrComp(sectionName, closingSectionName, 1) = 0)
    sectionNames(sectionIndex) = sectionName
    sectionStarts(sectionIndex) = sectionStart
    sectionCounts(sectionIndex) = sectionCount
    sectionIsOpening(sectionIndex) = isOpeningSection
    sectionIsClosing(sectionIndex) = isClosingSection

    If isOpeningSection And sectionStart > 0 Then
        For slideIndex = sectionStart To sectionStart + sectionCount - 1
            slidesToDelete(slideIndex) = True
            openingSlideCount = openingSlideCount + 1
        Next
    End If

    If isClosingSection Then
        closingSectionFound = True
        If sectionStart > 0 Then
            For slideIndex = sectionStart To sectionStart + sectionCount - 1
                slidesToDelete(slideIndex) = True
            Next
        End If
    End If
Next

If openingSlideCount = 0 Then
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
    If slidesToDelete(slideIndex) Then
        target.Slides.Item(slideIndex).Delete
        CheckError "DELETE_SLIDES"
    End If
Next

Dim maxFinalSections, finalNames(), finalCounts(), finalSectionCount
Dim currentPosition, sourceIndex, insertedCount, sectionAdded
maxFinalSections = totalSections + openingSourceCount + 1
ReDim finalNames(maxFinalSections)
ReDim finalCounts(maxFinalSections)
finalSectionCount = 0
currentPosition = 1
sectionAdded = False

For sectionIndex = 1 To totalSections
    If sectionIsOpening(sectionIndex) Then
        If Not sectionAdded Then
            For sourceIndex = 0 To openingSourceCount - 1
                insertedCount = target.Slides.InsertFromFile(args(sourceIndex + 2), currentPosition - 1)
                CheckError "INSERT_SLIDES"
                If insertedCount <= 0 Then
                    QuitWithError "INSERT_SLIDES"
                End If
                finalSectionCount = finalSectionCount + 1
                finalNames(finalSectionCount) = CStr(sourceIndex + 1)
                finalCounts(finalSectionCount) = insertedCount
                currentPosition = currentPosition + insertedCount
            Next
            sectionAdded = True
        End If
    ElseIf sectionIsClosing(sectionIndex) Then
        insertedCount = target.Slides.InsertFromFile(closingSourcePath, currentPosition - 1)
        CheckError "INSERT_SLIDES"
        If insertedCount <= 0 Then
            QuitWithError "INSERT_SLIDES"
        End If
        finalSectionCount = finalSectionCount + 1
        finalNames(finalSectionCount) = sectionNames(sectionIndex)
        finalCounts(finalSectionCount) = insertedCount
        currentPosition = currentPosition + insertedCount
    ElseIf sectionStarts(sectionIndex) > 0 And sectionCounts(sectionIndex) > 0 Then
        finalSectionCount = finalSectionCount + 1
        finalNames(finalSectionCount) = sectionNames(sectionIndex)
        finalCounts(finalSectionCount) = sectionCounts(sectionIndex)
        currentPosition = currentPosition + sectionCounts(sectionIndex)
    End If
Next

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
ppt.Quit
Set ppt = Nothing

WScript.StdOut.WriteLine "__LLBT_OK__"
WScript.Quit 0
