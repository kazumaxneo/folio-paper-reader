Attribute VB_Name = "PaperRadar"
Option Explicit
' Offline, current document only. No startup handlers, file or network access.
Private Const Cite As String = "PaperRadar.Cite."
Private Const Bib As String = "PaperRadar.Bib.1"
Private Const DB As String = "PR1_"
Private Const Seq As String = "PR1_Order"
Private Const First As String = "[[PR:"
Private Const Last As String = "]]"

Public Sub RadarClick(ByVal control As Office.IRibbonControl)
    UpdatePaperRadar
End Sub

Public Function RadarActive() As String
    RadarActive = RadarRefresh(ActiveDocument)
End Function

Public Sub UpdatePaperRadar()
    Dim msg As String
    If Documents.Count = 0 Then Exit Sub
    msg = RadarRefresh(ActiveDocument)
    If Left$(msg, 3) = "OK " Then
        Application.StatusBar = "Paper Radar  " & Mid$(msg, 4)
    Else
        MsgBox msg, vbExclamation, "Paper Radar"
    End If
End Sub

Private Sub Reject(ByVal msg As String)
    Err.Raise vbObjectError + 501, "Paper Radar", msg
End Sub

Private Function ValidKey(ByVal s As String) As Boolean
    ValidKey = Len(s) = 16 And Not (s Like "*[!0-9a-f]*")
End Function

Private Function Stored(ByVal d As Document, ByVal k As String) As String
    On Error Resume Next
    Stored = d.Variables(k).Value
    On Error GoTo 0
End Function

Private Sub SetValue(ByVal d As Document, ByVal k As String, ByVal v As String)
    If Stored(d, k) = "" Then
        If v <> "" Then d.Variables.Add Name:=k, Value:=v
    ElseIf v = "" Then
        d.Variables(k).Delete
    ElseIf Stored(d, k) <> v Then
        d.Variables(k).Value = v
    End If
End Sub

Private Function AllText(ByVal r As Range) As String
    r.TextRetrievalMode.IncludeHiddenText = True
    AllText = r.Text
End Function

Private Function Locate(ByVal r As Range, ByVal literal As String) As Boolean
    With r.Find
        .ClearFormatting
        .Text = literal
        .Forward = True
        .Wrap = wdFindStop
        .Format = False
        .MatchCase = True
        .MatchWholeWord = False
        .MatchWildcards = False
        .MatchSoundsLike = False
        .MatchAllWordForms = False
        Locate = .Execute
    End With
End Function

Private Function ListText(ByVal d As Document, ByVal keys As String) As String
    If Len(keys) = 0 Then Exit Function
    Dim k As Variant, line As String, i As Long, t As String
    t = "References"
    For Each k In Split(keys, ",")
        If Not ValidKey(CStr(k)) Then Reject "Invalid Paper Radar citation ID."
        line = Stored(d, DB & k)
        If line = "" Then Reject "Missing reference data. Restore the original document or insert the citation again."
        i = i + 1
        t = t & vbCr & "[" & i & "] " & line
    Next k
    ListText = t
End Function

Private Function CheckList(ByVal d As Document, ByVal keys As String) As ContentControl
    Dim group As ContentControls, cc As ContentControl, t As String
    ' Word can restore the original markers on Undo while keeping document
    ' variables. A fresh set of markers is sufficient to recreate the list.
    If d.ContentControls.Count = 0 Then Exit Function
    Set group = d.SelectContentControlsByTag(Bib)
    If group Is Nothing Then Exit Function
    If group.Count = 0 Then Exit Function
    If group.Count <> 1 Or keys = "" Then Reject "The Paper Radar reference list is missing or duplicated. Restore it before updating."
    Set cc = group(1)
    If cc.Range.StoryType <> wdMainTextStory Or cc.LockContents Or cc.LockContentControl Then Reject "The reference list is locked or outside the main text."
    t = AllText(cc.Range)
    If Right$(t, 1) = vbCr Then t = Left$(t, Len(t) - 1)
    If t <> ListText(d, keys) Or cc.Range.InlineShapes.Count > 0 Or cc.Range.Fields.Count > 0 Then Reject "Manual changes in the Paper Radar reference list. Move added text outside the list or undo the edits before updating."
    Set CheckList = cc
End Function

' Deliberately process only ordinary body text. Word Range offsets, not string
' offsets, preserve adjacent fields, Unicode characters and character styles.
Private Sub ReadMarkers(ByVal d As Document, ByRef spans As Collection, ByRef labels As Collection)
    Dim a As Range, b As Range, r As Range, v As String, parts As Variant, k As String
    Dim cs As ContentControl, prev As Long
    Set a = d.Content
    Do While Locate(a, First)
        prev = a.Start
        Set b = d.Range(a.End, a.Paragraphs(1).Range.End)
        If Not Locate(b, Last) Then Reject "Incomplete Paper Radar marker. Drop the paper again."
        Set r = d.Range(a.End, b.Start)
        v = AllText(r)
        If Right$(v, 3) <> "|PR" Or InStr(v, First) > 0 Or InStr(v, vbCr) > 0 Or InStr(v, Chr(7)) > 0 Then Reject "Incomplete Paper Radar marker. Drop the paper again."
        parts = Split(Left$(v, Len(v) - 3), "|", 3)
        If UBound(parts) <> 2 Then Reject "Invalid Paper Radar marker."
        k = parts(1)
        If Not ValidKey(k) Or Len(parts(2)) = 0 Or Len(parts(2)) > 12000 Then Reject "Invalid Paper Radar reference."
        Set r = d.Range(prev, b.End)
        If r.Fields.Count > 0 Or r.ContentControls.Count > 0 Or r.InlineShapes.Count > 0 Then Reject "Paste the citation as plain text, outside other fields."
        Set cs = Nothing
        On Error Resume Next
        Set cs = r.ParentContentControl
        On Error GoTo 0
        If Not cs Is Nothing Then Reject "Place citations outside other content controls."
        spans.Add r.Duplicate
        labels.Add v
        If b.End >= d.Content.End - 1 Then Exit Do
        Set a = d.Range(b.End, d.Content.End)
    Loop
End Sub

Public Function RadarRefresh(ByVal d As Document) As String
    Dim oldList As ContentControl, cc As ContentControl, r As Range, rr As Range
    Dim spans As New Collection, labels As New Collection, unique As New Collection
    Dim controls As New Collection, nums As New Collection
    Dim i As Long, n As Long, pos As Long, k As String, prev As String, keys As String
    Dim refs As String, txt As String, part As Variant, key As Variant, msg As String
    Dim undo As Object, recording As Boolean, modified As Boolean, wasOn As Boolean, hasCites As Boolean
    On Error GoTo problem
    wasOn = Application.ScreenUpdating
    If d.ReadOnly Or d.ProtectionType <> wdNoProtection Or d.TrackRevisions Or d.Revisions.Count > 0 Then Reject "Use an editable copy without tracked changes or pending revisions."
    prev = Stored(d, Seq)
    Set oldList = CheckList(d, prev)
    For Each cc In d.ContentControls
        If Left$(cc.Tag, Len(Cite)) = Cite Then
            hasCites = True
            If cc.Range.StoryType <> wdMainTextStory Or cc.LockContents Or cc.LockContentControl Or cc.ShowingPlaceholderText Then Reject "A Paper Radar citation is locked, empty or outside the main text."
            k = Mid$(cc.Tag, Len(Cite) + 1)
            If Not ValidKey(k) Or Stored(d, DB & k) = "" Then Reject "Missing Paper Radar data. Insert this paper again from the library."
            txt = AllText(cc.Range)
            If Len(txt) < 3 Or Left$(txt, 1) <> "[" Or Right$(txt, 1) <> "]" Then Reject "A citation number was edited. Restore the original number first."
            If Mid$(txt, 2, Len(txt) - 2) Like "*[!0-9]*" Then Reject "A citation contains extra text. Move the text outside the citation."
        End If
    Next cc
    ReadMarkers d, spans, labels
    If oldList Is Nothing And prev <> "" And (hasCites Or spans.Count = 0) Then Reject "Missing Paper Radar reference list. Restore it before updating."
    If spans.Count = 0 And prev = "" Then Reject "Drag a citation from Paper Radar into the document first."
    Set undo = Application.UndoRecord
    If undo.IsRecordingCustomRecord Then Reject "Wait for the current Word operation to finish."
    undo.StartCustomRecord "Paper Radar"
    recording = True
    Application.ScreenUpdating = False
    For i = spans.Count To 1 Step -1
        Set r = spans(i)
        part = Split(CStr(labels(i)), "|", 3)
        k = part(1)
        pos = r.Start
        r.Text = "[0]"
        modified = True
        Set r = d.Range(pos, pos + 3)
        r.Font.Reset
        r.Font.Hidden = False
        Set cc = d.ContentControls.Add(wdContentControlRichText, r)
        cc.Tag = Cite & k
        cc.Title = "Paper Radar"
        If Stored(d, DB & k) = "" Then SetValue d, DB & k, Left$(part(2), Len(part(2)) - 3)
    Next i
    For Each cc In d.ContentControls
        If Left$(cc.Tag, Len(Cite)) = Cite Then
            pos = controls.Count + 1
            Do While pos > 1
                If controls(pos - 1).Range.Start < cc.Range.Start Then Exit Do
                pos = pos - 1
            Loop
            If pos > controls.Count Then
                controls.Add cc
            Else
                controls.Add cc, Before:=pos
            End If
        End If
    Next cc
    For Each cc In controls
        k = Mid$(cc.Tag, Len(Cite) + 1)
        n = 0
        For i = 1 To unique.Count
            If CStr(unique(i)) = k Then n = i: Exit For
        Next i
        If n = 0 Then
            unique.Add k
            n = unique.Count
            If keys <> "" Then keys = keys & ","
            keys = keys & k
        End If
        nums.Add n
    Next cc
    For i = controls.Count To 1 Step -1
        Set cc = controls(i)
        txt = "[" & CStr(nums(i)) & "]"
        If cc.Range.Text <> txt Then
            cc.Range.Text = txt
            modified = True
        End If
    Next i
    refs = ListText(d, keys)
    If Not oldList Is Nothing Then
        If keys <> prev Or oldList.Range.End < d.Content.End - 2 Then
            pos = oldList.Range.Start - 1
            oldList.Delete True
            modified = True
            If pos > 0 And pos = d.Content.End - 1 Then
                If d.Range(pos - 1, pos).Text = vbCr Then d.Range(pos - 1, pos).Delete
            End If
            Set oldList = Nothing
        End If
    End If
    If oldList Is Nothing And keys <> "" Then
        pos = d.Content.End - 1
        Set r = d.Range(pos, pos)
        r.InsertAfter vbCr & refs
        modified = True
        Set r = d.Range(pos + 1, d.Content.End - 1)
        r.Style = wdStyleNormal
        r.Font.Reset
        r.ParagraphFormat.SpaceBefore = 4
        Set cc = d.ContentControls.Add(wdContentControlRichText, r)
        cc.Tag = Bib
        cc.Title = "Paper Radar References"
        Set rr = cc.Range.Paragraphs(1).Range
        rr.Font.Bold = True
        rr.ParagraphFormat.KeepWithNext = True
        rr.ParagraphFormat.SpaceBefore = 12
    End If
    SetValue d, Seq, keys
    For Each key In Split(prev, ",")
        If InStr("," & keys & ",", "," & key & ",") = 0 Then SetValue d, DB & key, ""
    Next key
    undo.EndCustomRecord
    recording = False
    Application.ScreenUpdating = wasOn
    RadarRefresh = "OK " & controls.Count & " citations / " & unique.Count & " references"
    Exit Function
problem:
    msg = Err.Description
    On Error Resume Next
    If recording Then
        undo.EndCustomRecord
        If modified Then d.Undo 1
    End If
    Application.ScreenUpdating = wasOn
    RadarRefresh = msg
End Function
