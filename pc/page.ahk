; The page inside a browser's window, the way Windows describes it to programs that read the screen aloud
; (UI Automation). AutoHotkey has no names for these functions, only their numbers.

Reader() {
    static reader := ComObject("{FF48DBA4-60EF-4201-AA87-54103EEF594E}", "{30CBE57D-D9D0-452A-AB13-7AC5AC4825EE}")
    return reader
}

; The first answer is often empty, because the browser only begins to describe its page when someone asks.
PageOf(window) {
    static NAME := 30005, IS_A := 30003, DOCUMENT := 50030
    kind := Buffer(24, 0), NumPut("UShort", 3, kind), NumPut("Int", DOCUMENT, kind, 8)
    ComCall(23, Reader(), "Int", IS_A, "Ptr", kind, "Ptr*", &found := 0)   ; CreatePropertyCondition
    isPage := ComValue(13, found)
    ComCall(6, Reader(), "Ptr", window, "Ptr*", &found := 0)    ; ElementFromHandle
    whole := ComValue(13, found)
    ComCall(5, whole, "Int", 4, "Ptr", isPage, "Ptr*", &found := 0)        ; FindFirst, in everything inside it
    return found ? ComValue(13, found) : 0
}

AddressOf(page) => TextIn(page, 30045, 10)                      ; its value, as it is now

; Everything on the page, in order, as {kind, name, class, part}. All in one go, because asking for each of
; hundreds of parts would take seconds. `whole` adds what is usually left out, such as the texts inside a link.
PartsOf(page, whole := false) {
    ComCall(20, Reader(), "Ptr*", &found := 0)                  ; CreateCacheRequest
    wanted := ComValue(13, found)
    for property in [30003, 30005, 30012]                       ; the kind, the name and the class
        ComCall(3, wanted, "Int", property)
    if whole {
        ComCall(17, Reader(), "Ptr*", &found := 0)              ; RawViewCondition
        ComCall(9, wanted, "Ptr", ComValue(13, found))         ; TreeFilter
    }
    ComCall(21, Reader(), "Ptr*", &found := 0)                  ; CreateTrueCondition
    ComCall(8, page, "Int", 4, "Ptr", ComValue(13, found), "Ptr", wanted, "Ptr*", &found := 0)    ; FindAllBuildCache
    if !found
        return []
    all := ComValue(13, found), parts := []
    ComCall(3, all, "Int*", &count := 0)
    loop count {
        ComCall(4, all, "Int", A_Index - 1, "Ptr*", &found := 0)
        part := ComValue(13, found)
        parts.Push({kind: TextIn(part, 30003, 12), name: TextIn(part, 30005, 12), class: TextIn(part, 30012, 12), part: part})
    }
    return parts
}

; The page of a window with everything on it, as {page, parts}. Or 0, such as while the browser builds it anew.
ReadPage(window, whole := false) {
    try {
        page := PageOf(window)
        return page ? {page: page, parts: PartsOf(page, whole)} : 0
    } catch
        return 0
}

; One property of a part: 10 asks for it now, 12 takes it from what came with PartsOf.
TextIn(part, property, how) {
    value := Buffer(24, 0)
    ComCall(how, part, "Int", property, "Ptr", value)
    kind := NumGet(value, "UShort")
    found := kind = 8 ? StrGet(NumGet(value, 8, "Ptr"), "UTF-16") : kind = 3 ? NumGet(value, 8, "Int") : ""
    DllCall("oleaut32\VariantClear", "Ptr", value)
    return found
}

; Presses a button on the page, also when the window is behind others. The mouse stays where it is.
Press(part) {
    if !part
        return false
    try {
        ComCall(16, part, "Int", 10000, "Ptr*", &found := 0)    ; GetCurrentPattern: Invoke
        if found
            ComCall(3, ComObjQuery(ComValue(13, found), "{FB377FBE-8EA6-46D5-9C73-6499642D3059}"))
        return found != 0
    } catch
        return false                                           ; it is gone from the page
}
