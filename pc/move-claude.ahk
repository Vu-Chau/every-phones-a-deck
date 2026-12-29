#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include visibility.ahk
; Moves a Claude call that is still recording from the old microphone to the new default.
; The call keeps its microphone until that one disappears, so this hides the old one for a moment.
; Arguments: part of the new microphone's name, then parts of the others' names.
; Writes one word: idle (no call on an old one), moved, stayed, ended (Claude records nowhere now),
; shared (another program uses the old one too, so nothing was hidden) or hidden (it didn't come back).
OnExit((*) => (ShowAgain(), 0))
target := A_Args[1]
old := ""
for place, part in A_Args
    if (place > 1 && old = "" && ClaudeRecords(part))
        old := part
if (old = "")
    Say("idle")
loop 4 {   ; perhaps it moves by itself
    Sleep 150
    if ClaudeRecords(target)
        Say("moved")
}
for program in Programs(old)
    if (program != "claude.exe" && program != "SystemSettings.exe")   ; the sound settings only show a level
        Say("shared")
try {
    if !HideMicrophone(MicrophoneId(old))
        Say("stayed")
} catch
    Say(ShowAgain() ? "stayed" : "hidden")
loop 12 {
    Sleep 200
    if ClaudeRecords(target)
        break
}
if !ShowAgain()
    Say("hidden")
try
    loop 3
        SetDefault(MicrophoneId(target), A_Index - 1)   ; in case Windows changed it meanwhile
loop 10 {
    if ClaudeRecords(target)
        Say("moved")
    Sleep 200
}
Say(ClaudeRecords(old) ? "stayed" : "ended")

Say(word) {
    FileAppend(word "`n", "*")
    ExitApp
}

ClaudeRecords(part) {
    for program in Programs(part)
        if (program = "claude.exe")
            return true
    return false
}

Programs(part) {
    if Practice
        return PracticePrograms(part)
    try
        return RecordingPrograms(FindMicrophone(part))
    return []   ; it isn't there right now
}

MicrophoneId(part) => Practice ? "practice-" part : DeviceId(FindMicrophone(part))

PracticePrograms(part) {
    situation := EnvGet("DECK_PRACTICE_CASE")
    hiddenOnce := FileExist(Practice "\log.txt") != ""
    onTarget := situation = "moved" && hiddenOnce
    if (situation = "idle" || (part = target) != onTarget)
        return []
    return situation = "shared" ? ["claude.exe", "discord.exe"] : ["claude.exe"]
}
