#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; A notice in the corner of the PC's screen that it shuts down or restarts, with a button to stop that. It
; never takes the keyboard away from the window in front.
;   notice.ahk shut-down <seconds>       counts down
;   notice.ahk restart <seconds>         counts down
;   notice.ahk later <seconds> <when>    says when it shuts down, such as "at 11:30 pm", and goes away again
; Exit codes: 0 = the time is over, 2 = not understood, 5 = someone clicked "Don't".
what := A_Args.Length > 1 ? A_Args[1] : ""
if !(what = "shut-down" || what = "restart" || what = "later" && A_Args.Length = 3) || !IsInteger(A_Args[2])
    ExitApp 2
width := what = "later" ? 420 : 340                    ; "The PC shuts down tomorrow at 11:30 pm" fits on one line
ends := A_TickCount + Max(1, Min(A_Args[2], 120)) * 1000
note := Gui("+AlwaysOnTop +ToolWindow -SysMenu +E0x08000000", "Phone deck")       ; it never comes to the front
note.BackColor := "1D2A33"
note.MarginX := 20, note.MarginY := 16
note.SetFont("s14 cF1E7D0 bold", "Segoe UI")
words := note.AddText("w" width, TextNow())
note.SetFont("s11 norm")
note.AddText("w" width " y+4", what = "later" ? "Someone set that on the phone." : A_Args[2] < 20 ? "You can still stop it here." : "Save your work, or stop it here.")
no := note.AddButton("w" (what = "later" ? width - 120 : width) " h40 y+14", what = "restart" ? "Don't restart" : "Don't shut down")
no.OnEvent("Click", (*) => ExitApp(5))
if (what = "later")
    note.AddButton("w110 h40 x+10", "OK").OnEvent("Click", (*) => ExitApp(0))
note.Show("Hide AutoSize")
DetectHiddenWindows true
WinGetPos(, , &w, &h, note)
MonitorGetWorkArea(MonitorGetPrimary(), , , &right, &bottom)
WinMove(right - w - 24, bottom - h - 24, , , note)
note.Show("NA")
SetTimer(Count, 200)

TextNow() {
    if (what = "later")
        return "The PC shuts down " A_Args[3]
    return "The PC " (what = "restart" ? "restarts" : "shuts down") " in " Max(0, Ceil((ends - A_TickCount) / 1000)) " s"
}

Count() {
    if (A_TickCount >= ends)
        ExitApp 0
    if (words.Value != TextNow())
        words.Value := TextNow()
}
