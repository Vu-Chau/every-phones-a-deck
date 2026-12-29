#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Presses F14, the user's own shortcut for Dota 2, and checks that the game came to the front.
; Exit codes: 0 = done, 1 = it stayed in the background, 3 = the game isn't open.
game := "ahk_exe dota2.exe"
if !WinExist(game)
    ExitApp 3
SendLevel 1   ; without this, the user's own shortcut script ignores the key
SendEvent "{F14 down}"
Sleep 40
SendEvent "{F14 up}"
ExitApp WinWaitActive(game, , 2) ? 0 : 1
