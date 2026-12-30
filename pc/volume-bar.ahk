#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
; A small window just above the taskbar with the volume, and the song that plays. Windows has one too, but
; without the song, and only for the keys of a keyboard. Clicks go through it, and it never takes the
; keyboard away from the window in front.
; src/volume-bar.js starts it once, and then writes lines to it. Each text is in base64, "-" is none.
;   colour <background> <text>  such as 1d2a33
;   song <title> <artist>
;   cover <picture>
;   show                    shows it for a moment
; It reads the level from Windows itself, so the bar also moves while someone slides on the phone.
; Stops by itself when the deck is gone, because then nobody holds the other end of its input.
STAYS := 2500                                                     ; milliseconds after the last change
WIDTH := 340, COVER := 60
back := "1D2A33", light := "F1E7D0", dim := "", track := ""
input := DllCall("GetStdHandle", "Int", -10, "Ptr")
rest := "", title := "", artist := "", hasCover := false, hides := 0, level := -1, muted := -1, wide := 0, from := 0, drawn := ""

box := Gui("-Caption +AlwaysOnTop +ToolWindow +E0x08000020", "Phone deck")
box.SetFont("s26", "Segoe MDL2 Assets")
empty := box.AddText("x12 y12 w60 h60 +0x201 Background000000", Chr(0xE8D6))      ; a note, without a cover
picture := box.AddPicture("x12 y12 w60 h60")
box.SetFont("s12 bold", "Segoe UI")
top := box.AddText("x86 y9 w242 h23 +0x4080")                      ; 0x4080 = cut off with dots, and "&" is only a letter
box.SetFont("s10 norm")
under := box.AddText("x86 y31 w242 h20 +0x4080")
box.SetFont("s12", "Segoe MDL2 Assets")
speaker := box.AddText("w22 h20 +0x200")
fill := box.AddText("h6 Background000000")                         ; Windows' own progress bar has a frame
bar := box.AddText("h6 Background000000")
box.SetFont("s10 bold", "Segoe UI")
percent := box.AddText("w50 h20 +0x202")                            ; at the right
WinSetTransparent 248, box                                         ; without this, clicks don't go through
DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", box.Hwnd, "UInt", 33, "Int*", 2, "UInt", 4)     ; round corners on Windows 11
Paint()
SetTimer(Read, 30)

; The other colours lie between the one of the window and the one of its text.
Paint() {
    global dim := Between(45), track := Between(80)
    box.BackColor := back
    for part in [top, under, speaker, percent]
        part.Opt("Background" back), part.SetFont("c" light)
    empty.Opt("Background" Between(92)), empty.SetFont("c" dim)
    bar.Opt("Background" track), fill.Opt("Background" (muted = 1 ? dim : light))
}
Between(share) {                                                  ; how much of the background, in percent
    mixed := ""
    loop 3
        mixed .= Format("{:02x}", Round(("0x" SubStr(back, A_Index * 2 - 1, 2)) * share / 100 + ("0x" SubStr(light, A_Index * 2 - 1, 2)) * (100 - share) / 100))
    return mixed
}

Read() {
    global rest
    loop {
        if !DllCall("PeekNamedPipe", "Ptr", input, "Ptr", 0, "UInt", 0, "Ptr", 0, "UInt*", &waiting := 0, "Ptr", 0)
            ExitApp
        if !waiting
            break
        bytes := Buffer(Min(waiting, 65536))
        if !DllCall("ReadFile", "Ptr", input, "Ptr", bytes, "UInt", bytes.Size, "UInt*", &got := 0, "Ptr", 0)
            ExitApp
        rest .= StrGet(bytes, got, "CP0")
    }
    while at := InStr(rest, "`n") {
        parts := StrSplit(SubStr(rest, 1, at - 1), " "), rest := SubStr(rest, at + 1)
        try
            Do(parts)
    }
    if hides
        Follow()
}

Do(parts) {
    global title, artist, hides, hasCover, back, light, drawn
    switch parts[1] {
        case "colour": back := parts[2], light := parts[3], Paint()
        case "song": title := Text(parts[2]), artist := Text(parts[3])
        case "cover":
            hasCover := false
            if bitmap := Square(Bytes_(parts[2]), Round(COVER * A_ScreenDPI / 96)) {
                picture.Value := "HBITMAP:" bitmap
                hasCover := true
            }
            picture.Visible := hasCover && title != "", empty.Visible := !hasCover && title != ""
            DrawNow()
        case "show":
            wanted := back "`n" title "`n" artist "`n" hasCover
            isNew := !hides || wanted != drawn                    ; not at each step while someone slides
            drawn := wanted, hides := A_TickCount + STAYS
            Follow()                                              ; the level first, then the window
            if isNew
                Arrange()
    }
}

; With a song it is higher. Without one it only has the level.
Arrange() {
    global wide, from
    song := title != ""
    top.Value := title, under.Value := artist
    top.Visible := under.Visible := song
    picture.Visible := song && hasCover, empty.Visible := song && !hasCover
    left := song ? 86 : 16, line := song ? 55 : 12, high := song ? 84 : 44
    speaker.Move(left, line)
    from := left + 28, wide := WIDTH - from - 62
    fill.Move(, line + 7), bar.Move(, line + 7)
    Slide()
    percent.Move(WIDTH - 62, line - 1)
    MonitorGetWorkArea(MonitorGetPrimary(), &x, , &right, &bottom)
    scale := A_ScreenDPI / 96
    box.Show("NA x" Round((x + right - WIDTH * scale) / 2) " y" Round(bottom - (high + 12) * scale) " w" WIDTH " h" high)
    DrawNow(true)
}

; Windows would draw it when it finds the time, up to a second later on a busy PC.
DrawNow(all := false) => DllCall("RedrawWindow", "Ptr", box.Hwnd, "Ptr", 0, "Ptr", 0, "UInt", all ? 0x185 : 0x180)

; The bar is two strips next to each other.
Slide() {
    done := Round(wide * Max(level, 0) / 100)
    fill.Move(from, , done, 6), bar.Move(from + done, , wide - done, 6)
    fill.Redraw(), bar.Redraw()
}

Follow() {
    global level, muted, hides
    if (A_TickCount > hides) {
        hides := 0
        return box.Hide()
    }
    try
        nowLevel := Round(SoundGetVolume()), nowMuted := SoundGetMute()
    catch
        return                                                    ; no speakers right now
    if (nowLevel = level && nowMuted = muted)
        return
    level := nowLevel, muted := nowMuted, hides := A_TickCount + STAYS
    fill.Opt("Background" (muted ? dim : light))
    Slide()
    speaker.Value := Chr(muted ? 0xE74F : 0xE767)
    percent.Value := muted ? "Muted" : level "%"
    DrawNow()
}

Bytes_(base64) {
    if (base64 = "-")
        return ""
    DllCall("crypt32\CryptStringToBinary", "Str", base64, "UInt", 0, "UInt", 1, "Ptr", 0, "UInt*", &size := 0, "Ptr", 0, "Ptr", 0)
    data := Buffer(size)
    return DllCall("crypt32\CryptStringToBinary", "Str", base64, "UInt", 0, "UInt", 1, "Ptr", data, "UInt*", &size, "Ptr", 0, "Ptr", 0) ? data : ""
}
Text(base64) => (data := Bytes_(base64)) ? StrGet(data, data.Size, "UTF-8") : ""

; A picture as a square of this size, with its edges cut off, for a window. Returns 0 when it can't be read.
Square(data, size) {
    static token := 0
    if !data
        return 0
    if !token {
        DllCall("LoadLibrary", "Str", "gdiplus")
        NumPut("UInt", 1, start := Buffer(24, 0))
        DllCall("gdiplus\GdiplusStartup", "Ptr*", &token, "Ptr", start, "Ptr", 0)
    }
    stream := DllCall("shlwapi\SHCreateMemStream", "Ptr", data, "UInt", data.Size, "Ptr")
    DllCall("gdiplus\GdipCreateBitmapFromStream", "Ptr", stream, "Ptr*", &from := 0)
    bitmap := 0
    if from {
        DllCall("gdiplus\GdipGetImageWidth", "Ptr", from, "UInt*", &wide := 0)
        DllCall("gdiplus\GdipGetImageHeight", "Ptr", from, "UInt*", &high := 0)
        side := Min(wide, high)
        DllCall("gdiplus\GdipCreateBitmapFromScan0", "Int", size, "Int", size, "Int", 0, "Int", 0x26200A, "Ptr", 0, "Ptr*", &to := 0)
        DllCall("gdiplus\GdipGetImageGraphicsContext", "Ptr", to, "Ptr*", &pen := 0)
        DllCall("gdiplus\GdipSetInterpolationMode", "Ptr", pen, "Int", 7)
        DllCall("gdiplus\GdipSetPixelOffsetMode", "Ptr", pen, "Int", 2)
        DllCall("gdiplus\GdipDrawImageRectRectI", "Ptr", pen, "Ptr", from, "Int", 0, "Int", 0, "Int", size, "Int", size, "Int", (wide - side) // 2, "Int", (high - side) // 2, "Int", side, "Int", side, "Int", 2, "Ptr", 0, "Ptr", 0, "Ptr", 0)
        DllCall("gdiplus\GdipCreateHBITMAPFromBitmap", "Ptr", to, "Ptr*", &bitmap, "UInt", 0xFF1D2A33)
        DllCall("gdiplus\GdipDeleteGraphics", "Ptr", pen)
        DllCall("gdiplus\GdipDisposeImage", "Ptr", to)
        DllCall("gdiplus\GdipDisposeImage", "Ptr", from)
    }
    ObjRelease(stream)
    return bitmap
}
