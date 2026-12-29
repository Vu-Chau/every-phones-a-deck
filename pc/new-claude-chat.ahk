#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Opens an empty new chat through Claude's own link and brings the window to the front.
app := "ahk_exe claude.exe"
Run "claude://claude.ai/new"
if !WinWait(app, , 6)
    ExitApp 1
Sleep 300
WinActivate app
ExitApp WinWaitActive(app, , 2) ? 0 : 1
