#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
#Include audio.ahk
; Only looks: writes which programs are recording from the microphones with the given name parts,
; as lines like "1 claude.exe". The number is the place in the given list.
for place, part in A_Args
    try
        for program in RecordingPrograms(FindMicrophone(part))
            FileAppend(place " " program "`n", "*")
