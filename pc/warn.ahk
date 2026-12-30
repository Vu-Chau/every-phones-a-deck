#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Force
; Says on the PC's screen that it shuts down soon, in the corner and without taking the keyboard away from
; the window in front. Gets the seconds until then. Exit codes: 0 = the time is over, 5 = someone clicked
; "Don't shut down".
seconds := A_Args.Length && IsInteger(A_Args[1]) ? Max(1, Min(A_Args[1], 120)) : 60
ends := A_TickCount + seconds * 1000
note := Gui("+AlwaysOnTop +ToolWindow -SysMenu +E0x08000000", "Phone deck")       ; it never comes to the front
note.BackColor := "1D2A33"
note.MarginX := 20, note.MarginY := 16
note.SetFont("s14 cF1E7D0 bold", "Segoe UI")
words := note.AddText("w300", TextNow())
note.SetFont("s11 norm")
note.AddText("w300 y+4", "Save your work, or stop it here.")
note.AddButton("w300 h40 y+14", "Don't shut down").OnEvent("Click", (*) => ExitApp(5))
note.Show("Hide AutoSize")
DetectHiddenWindows true
WinGetPos(, , &width, &height, note)
MonitorGetWorkArea(MonitorGetPrimary(), , , &right, &bottom)
WinMove(right - width - 24, bottom - height - 24, , , note)
note.Show("NA")
SetTimer(Count, 200)

TextNow() {
    left := Max(0, Ceil((ends - A_TickCount) / 1000))
    return "The PC shuts down in " left " s"
}

Count() {
    if (A_TickCount >= ends)
        ExitApp 0
    if (words.Value != TextNow())
        words.Value := TextNow()
}
