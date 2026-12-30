; The PC's volume. pc/volume-bar.ahk shows it on the screen.

; Returns 0 = done, 2 = not a level, 3 = no speakers. Ends muting too, like the bar of Windows does.
SetVolume(level) {
    if !(level ~= "^\d{1,3}$" && level <= 100)
        return 2
    return ChangeVolume(level, false)
}

; One step up or down. Louder also ends muting, as on a keyboard. Quieter leaves it.
StepVolume(by) {
    try
        return ChangeVolume(Max(0, Min(Round(SoundGetVolume()) + by, 100)), by < 0 && SoundGetMute())
    return 3
}

ChangeVolume(level, muted) {
    try {
        SoundSetVolume level
        if (SoundGetMute() != muted)
            SoundSetMute muted
        return 0
    }
    return 3
}

ToggleSound() {
    try {
        SoundSetMute -1                                           ; the other way round
        return 0
    }
    return 3
}
