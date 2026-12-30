#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include programs.ahk
; Brings a program to the front. It only starts one that isn't open when "start" comes after the name.
; Exit codes: 0 = done, 1 = it stayed in the background, 2 = not on the list, 3 = it isn't open, or
; with "start": it isn't on this PC, 4 = it is starting, and that takes longer than this script waits.
name := A_Args.Length ? A_Args[1] : ""
if !Programs.Has(name)
    ExitApp 2
if !WindowOf(name) {
    if !(A_Args.Length > 1 && A_Args[2] = "start")
        ExitApp 3
    if Programs[name].HasProp("website") {
        ids := AppsNamed(Programs[name].website)
        if !ids.Length
            ExitApp 3
        start := "shell:AppsFolder\" LastUsed(ids)
    } else
        start := Programs[name].start
    game := start ~= "^steam:"                  ; Steam starts it, and starts itself first if needed
    if (game && !RegRead("HKCR\steam\shell\open\command", , ""))
        ExitApp 3
    try
        Run start
    catch
        ExitApp 3
    if game
        ExitApp 4
    latest := A_TickCount + 6000
    while !WindowOf(name) {
        if (A_TickCount > latest)
            ExitApp 1
        Sleep 100
    }
}
window := WindowOf(name)
WinActivate window
ExitApp WinWaitActive(window, , 2) ? 0 : 1
