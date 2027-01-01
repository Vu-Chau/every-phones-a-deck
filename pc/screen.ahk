; Turning the PC's screen off and on. Windows turns it on by itself for the mouse and the keyboard, unless
; pc/keep-off.ahk runs.
ScreenOff() => PostMessage(0x0112, 0xF170, 2, , "Program Manager")   ; SC_MONITORPOWER

WakeScreen() {
    SendMessage(0x0112, 0xF170, -1, , "Program Manager")
    MouseMove 1, 0, 0, "R"      ; some screens only wake when something moves
    MouseMove -1, 0, 0, "R"
}
