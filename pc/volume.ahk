; The PC's volume. Windows only shows its own small window with the bar after a press of a volume key, not
; when a program sets the level. So each change begins with such a press, in the right direction, and then
; sets the exact level. Where the key does nothing, the level is right all the same.

; Returns 0 = done, 2 = not a level, 3 = no speakers.
SetVolume(level) {
    if !(level ~= "^\d{1,3}$" && level <= 100)
        return 2
    try {
        if (level = Round(SoundGetVolume()) && !SoundGetMute())
            return 0
        ChangeVolume(Integer(level), false)
    } catch
        return 3
    return 0
}

; One step of five up or down. Louder also ends muting, as on a keyboard. Quieter leaves it.
StepVolume(by) {
    try
        ChangeVolume(Max(0, Min(Round(SoundGetVolume()) + by, 100)), by < 0 && SoundGetMute())
    catch
        return 3
    return 0
}

ChangeVolume(level, muted) {
    before := SoundGetVolume()
    if PressKey(level < Round(before) ? "{Volume_Down}" : "{Volume_Up}")
        Wait(() => SoundGetVolume() != before, 120)              ; Windows does it a moment later
    SoundSetVolume level
    if (SoundGetMute() != muted)
        SoundSetMute muted
    if (Wait(() => Round(SoundGetVolume()) != level, 30))        ; the key was late
        SoundSetVolume level
}

ToggleSound() {
    try {
        wanted := !SoundGetMute()
        if !(PressKey("{Volume_Mute}") && Wait(() => SoundGetMute() = wanted, 400))
            SoundSetMute wanted
    } catch
        return 3
    return 0
}

; Remote Desktop would send the key to the other PC.
PressKey(key) {
    if WinActive("ahk_class TscShellContainerClass")
        return false
    Send key
    return true
}

; Waits until something is true, at most so many milliseconds. Returns whether it is.
Wait(isTrue, longest) {
    latest := A_TickCount + longest
    while !isTrue() {
        if (A_TickCount > latest)
            return false
        Sleep 5
    }
    return true
}
