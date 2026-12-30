#Requires AutoHotkey v2.0
; Shared by the scripts here: looks up the microphones and speakers Windows knows.

AudioDevices() => ComObject("{BCDE0395-E52F-467C-8E3D-C4579291692E}", "{A95664D2-9614-4F35-A746-DE8DB63617E6}")

; All that are plugged in and enabled
ActiveMicrophones() => ActiveDevices(1)
ActiveSpeakers() => ActiveDevices(0)

ActiveDevices(kind) {   ; 0 = speakers, 1 = microphones
    list := []
    ComCall(3, AudioDevices(), "Int", kind, "UInt", 1, "Ptr*", &p := 0)   ; the last 1 = active
    found := ComValue(13, p)
    ComCall(3, found, "UInt*", &count := 0)
    loop count {
        ComCall(4, found, "UInt", A_Index - 1, "Ptr*", &d := 0)
        list.Push(ComValue(13, d))
    }
    return list
}

; role: 0 and 1 = normal use, 2 = calls. Returns "" when there is none.
DefaultMicrophoneId(role) => DefaultDeviceId(1, role)
DefaultDeviceId(kind, role) {
    try {
        ComCall(4, AudioDevices(), "Int", kind, "Int", role, "Ptr*", &d := 0)
        return DeviceId(ComValue(13, d))
    }
    return ""
}

; Microsoft doesn't document this part. Common sound-switching tools use the same call.
SetDefault(id, role) {
    policy := ComObject("{870AF99C-171D-4F9E-AF0D-E63DF40C2BC9}", "{F8679F50-850A-41CF-9C72-430F290290C8}")
    ComCall(13, policy, "WStr", id, "Int", role)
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
    ComCall(15, VolumeOf(device), "Int*", &muted := 0)
    return muted
}

SetMuted(device, muted) => ComCall(14, VolumeOf(device), "Int", muted, "Ptr", 0)

VolumeOf(device) {
    iid := Buffer(16)
    DllCall("ole32\CLSIDFromString", "Str", "{5CDF2C82-841E-4546-9722-0CF74078229A}", "Ptr", iid)
    ComCall(3, device, "Ptr", iid, "UInt", 23, "Ptr", 0, "Ptr*", &v := 0)
    return ComValue(13, v)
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
