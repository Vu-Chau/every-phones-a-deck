#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Brings a program to the front, or starts it when it isn't open.
; Exit codes: 0 = done, 1 = it stayed in the background, 2 = not on the list, 3 = it can't be started
; on this PC, 4 = it is starting, and that takes longer than this script waits.
chrome := A_ProgramFiles "\Google\Chrome\Application\chrome.exe"   ; the full path, as other programs bring their own
ourApp := "Phone deck"   ; the app to change the buttons is an Edge window too, but not the one meant
programs := Map(
    "edge", ["ahk_class Chrome_WidgetWin_1 ahk_exe msedge.exe", "msedge.exe"],
    "chrome", ["ahk_class Chrome_WidgetWin_1 ahk_exe " chrome, '"' chrome '"'],
    "files", ["ahk_class CabinetWClass ahk_exe explorer.exe", "explorer.exe"],
    "remote", ["ahk_exe mstsc.exe", "mstsc.exe"],
    "dota", ["ahk_exe dota2.exe", "steam://rungameid/570"])
name := A_Args.Length ? A_Args[1] : ""
if !programs.Has(name)
    ExitApp 2
window := programs[name][1]
if !WinExist(window, , ourApp) {
    start := programs[name][2]
    if (start ~= "^steam:") {                   ; a game: Steam starts it, and starts itself first if needed
        if !RegRead("HKCR\steam\shell\open\command", , "")
            ExitApp 3
        Run start
        ExitApp 4
    }
    Run start
    if !WinWait(window, , 4, ourApp)
        ExitApp 1
}
WinActivate
ExitApp WinWaitActive(, , 2) ? 0 : 1
