#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Presses one of the PC's own shortcut keys, as if on the keyboard. Only these keys are accepted.
key := A_Args.Length ? A_Args[1] : ""
if !(key = "F14" || key = "F15" || key = "F16")
    ExitApp 2
SendLevel 1   ; without this, the user's own shortcut script ignores the key
SendEvent "{" key " down}"
Sleep 40
SendEvent "{" key " up}"
