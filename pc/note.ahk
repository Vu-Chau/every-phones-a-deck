#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Force
; Shows a small note at the mouse for a moment. A script of its own, so the button on the phone
; doesn't have to wait for it. A newer note takes the place of an older one.
notes := Map("muted", "Microphones muted", "on", "Microphones on")
name := A_Args.Length ? A_Args[1] : ""
if !notes.Has(name)
    ExitApp 2
ToolTip notes[name]
Sleep 1500
