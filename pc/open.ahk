#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Brings a program to the front, or starts it when it isn't open.
; Exit codes: 0 = done, 1 = it stayed in the background, 2 = not on the list.
programs := Map(
    "edge", ["ahk_class Chrome_WidgetWin_1 ahk_exe msedge.exe", "msedge.exe"],
    "files", ["ahk_class CabinetWClass ahk_exe explorer.exe", "explorer.exe"])
name := A_Args.Length ? A_Args[1] : ""
if !programs.Has(name)
    ExitApp 2
window := programs[name][1]
if !WinExist(window) {
    Run programs[name][2]
    if !WinWait(window, , 4)
        ExitApp 1
}
WinActivate
ExitApp WinWaitActive(, , 2) ? 0 : 1
