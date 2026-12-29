#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; Small actions that need no answer. Exit code 2 = not on the list.
switch A_Args.Length ? A_Args[1] : "" {
    case "previous": Send "{Media_Prev}"
    case "play": Send "{Media_Play_Pause}"
    case "next": Send "{Media_Next}"
    case "quieter": SoundSetVolume "-5"
    case "louder": SoundSetVolume "+5"
    case "sound": SoundSetMute -1                      ; -1 = the other way round
    case "desktop": ComObject("Shell.Application").ToggleDesktop()
    case "screenshot": Run "ms-screenclip:"
    default: ExitApp 2
}
