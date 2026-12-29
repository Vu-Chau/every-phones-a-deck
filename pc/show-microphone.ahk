#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include visibility.ahk
; Shows a microphone again that was left hidden. The argument is how long to wait first, in ms.
; Exit codes: 0 = nothing is hidden, 1 = it's still hidden.
if A_Args.Length
    Sleep Integer(A_Args[1])
ExitApp ShowAgain() ? 0 : 1
