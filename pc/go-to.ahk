#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Presses the user's own shortcut for a program and checks that it came to the front.
; Exit codes: 0 = done, 1 = it stayed in the background, 2 = not on the list, 3 = it isn't open.
programs := Map("remote", ["F13", "ahk_exe mstsc.exe"], "dota", ["F14", "ahk_exe dota2.exe"])
name := A_Args.Length ? A_Args[1] : ""
if !programs.Has(name)
    ExitApp 2
key := programs[name][1], window := programs[name][2]
if !WinExist(window)
    ExitApp 3
SendLevel 1   ; without this, the user's own shortcut script ignores the key
SendEvent "{" key " down}"
Sleep 40
SendEvent "{" key " up}"
ExitApp WinWaitActive(window, , 2) ? 0 : 1
