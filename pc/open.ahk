#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Brings a program to the front. One that isn't open is started, if it has a second part here.
; Exit codes: 0 = done, 1 = it stayed in the background, 2 = not on the list, 3 = it isn't open.
chrome := A_ProgramFiles "\Google\Chrome\Application\chrome.exe"   ; the full path, as other programs bring their own
ourApp := "Phone deck"   ; the app to change the buttons is an Edge window too, but not the one meant
programs := Map(
    "edge", ["ahk_class Chrome_WidgetWin_1 ahk_exe msedge.exe", "msedge.exe"],
    "chrome", ["ahk_class Chrome_WidgetWin_1 ahk_exe " chrome, '"' chrome '"'],
    "files", ["ahk_class CabinetWClass ahk_exe explorer.exe", "explorer.exe"],
    "remote", ["ahk_exe mstsc.exe"],
    "dota", ["ahk_exe dota2.exe"])
name := A_Args.Length ? A_Args[1] : ""
if !programs.Has(name)
    ExitApp 2
window := programs[name][1]
if !WinExist(window, , ourApp) {
    if (programs[name].Length < 2)
        ExitApp 3
    Run programs[name][2]
    if !WinWait(window, , 4, ourApp)
        ExitApp 1
}
WinActivate
ExitApp WinWaitActive(, , 2) ? 0 : 1
