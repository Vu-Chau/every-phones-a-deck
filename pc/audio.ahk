#Requires AutoHotkey v2.0
; Shared by the scripts here: looks up the microphones Windows knows.

; Only for the tests: a folder where changes are written down instead of made.
Practice := EnvGet("DECK_PRACTICE")

AudioDevices() => ComObject("{BCDE0395-E52F-467C-8E3D-C4579291692E}", "{A95664D2-9614-4F35-A746-DE8DB63617E6}")

; All microphones that are plugged in and enabled
ActiveMicrophones() {
    list := []
    ComCall(3, AudioDevices(), "Int", 1, "UInt", 1, "Ptr*", &p := 0)   ; 1 = recording, 1 = active
    found := ComValue(13, p)
    ComCall(3, found, "UInt*", &count := 0)
    loop count {
        ComCall(4, found, "UInt", A_Index - 1, "Ptr*", &d := 0)
        list.Push(ComValue(13, d))
    }
    return list
}

; role: 0 and 1 = normal use, 2 = calls. Returns "" when there is none.
DefaultMicrophoneId(role) {
    try {
        ComCall(4, AudioDevices(), "Int", 1, "Int", role, "Ptr*", &d := 0)
        return DeviceId(ComValue(13, d))
    }
    return ""
}

DeviceId(device) {
    ComCall(5, device, "Ptr*", &text := 0)
    id := StrGet(text, "UTF-16")
    DllCall("ole32\CoTaskMemFree", "Ptr", text)
    return id
}

DeviceName(device) {
    ComCall(4, device, "UInt", 0, "Ptr*", &s := 0)                     ; open its properties, read only
    store := ComValue(13, s)
    key := Buffer(20)                                                  ; PKEY_Device_FriendlyName
    DllCall("ole32\CLSIDFromString", "Str", "{A45C254E-DF1C-4EFD-8020-67D146A850E0}", "Ptr", key)
    NumPut("UInt", 14, key, 16)
    value := Buffer(24, 0)
    ComCall(5, store, "Ptr", key, "Ptr", value)
    name := NumGet(value, 0, "UShort") = 31 ? StrGet(NumGet(value, 8, "Ptr"), "UTF-16") : ""
    DllCall("ole32\PropVariantClear", "Ptr", value)
    return name
}

IsMuted(device) {
    iid := Buffer(16)
    DllCall("ole32\CLSIDFromString", "Str", "{5CDF2C82-841E-4546-9722-0CF74078229A}", "Ptr", iid)
    ComCall(3, device, "Ptr", iid, "UInt", 23, "Ptr", 0, "Ptr*", &v := 0)
    ComCall(15, ComValue(13, v), "Int*", &muted := 0)
    return muted
}

; Which of the given name parts the default microphone matches: 1, 2, ... or 0 for none
DefaultMicrophoneNumber(parts) {
    id := DefaultMicrophoneId(0)
    for device in ActiveMicrophones() {
        if (DeviceId(device) != id)
            continue
        name := DeviceName(device)
        for part in parts
            if InStr(name, part)
                return A_Index
    }
    return 0
}

; Programs that are recording from this microphone right now, such as "claude.exe". Only looks.
RecordingPrograms(device) {
    programs := []
    iid := Buffer(16)
    DllCall("ole32\CLSIDFromString", "Str", "{77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F}", "Ptr", iid)
    ComCall(3, device, "Ptr", iid, "UInt", 23, "Ptr", 0, "Ptr*", &m := 0)
    ComCall(5, ComValue(13, m), "Ptr*", &e := 0)
    sessions := ComValue(13, e)
    ComCall(3, sessions, "Int*", &count := 0)
    loop count {
        ComCall(4, sessions, "Int", A_Index - 1, "Ptr*", &c := 0)
        session := ComObjQuery(ComValue(13, c), "{BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D}")
        ComCall(3, session, "Int*", &state := 0)
        if (state != 1)   ; 1 = recording now
            continue
        ComCall(14, session, "UInt*", &pid := 0)
        try
            programs.Push(ProcessGetName(pid))
        catch
            programs.Push("unknown")
    }
    return programs
}

; The first microphone with this part in its name, or "" when it isn't connected
FindMicrophone(part) {
    for device in ActiveMicrophones()
        if InStr(DeviceName(device), part)
            return device
    return ""
}

; Microsoft doesn't document this part. Common sound-switching tools use the same call.
SetDefault(id, role) {
    if Practice
        return FileAppend("default " id "`n", Practice "\log.txt")
    policy := ComObject("{870AF99C-171D-4F9E-AF0D-E63DF40C2BC9}", "{F8679F50-850A-41CF-9C72-430F290290C8}")
    ComCall(13, policy, "WStr", id, "Int", role)
}
